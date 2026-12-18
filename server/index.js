// Servidor de Line Control en Render: sirve la app (dist/), las cuentas y la API del resumen en Neon.
// La conexión vive solo aquí (DATABASE_URL en Render), nunca en el navegador. Toda la API de datos exige sesión.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { brotliCompressSync, constants, gunzipSync, gzipSync } from 'node:zlib';
import { extname, join, normalize, resolve } from 'node:path';
import pg from 'pg';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { checkPassword, checkTotp, cookieOf, hashPassword, HOURS, newSecret, otpUri, sign, verify } from './auth.js';
import { aplicarCambios, movimientos, termina } from './hxh.js';
import { motivo, proxima } from '../robot/horario.mjs';
import { limpiar as limpiarPasos, orden as ordenVivo, url as urlWeb } from '../robot/pasos.mjs';
import { validate, validateCorte, validateRuta, validateFeedback, validateReparaciones } from './validate.js';

const DIST = resolve('dist');
const TYPES = { '.ico': 'image/x-icon', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' };
const LIMIT = 5 * 1024 * 1024;

const db = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 }) : null;
// MIGRATION_URL (0.74, opcional): el usuario dueño de las tablas, solo para crearlas y migrarlas al arrancar, vaciar (truncate) y compactar
// (vacuum). DATABASE_URL puede ser entonces un usuario con solo select, insert, update y delete (docs/BASE_DE_DATOS.md, «Dos usuarios»).
const own = process.env.MIGRATION_URL && db ? new pg.Pool({ connectionString: process.env.MIGRATION_URL, max: 1 }) : db;
/** Respaldos vencidos (7 días): se borran al arrancar, al ver Base de datos y en cada uso de respaldos. */
const purge = () => db.query('delete from yield_respaldos where vence < now()');
const ready = own?.query(`create table if not exists yield_resumen (
  fecha date not null, modelo text not null, estacion text not null,
  entradas int not null, primer_pase int not null, primera_falla int not null, segundo_pase int not null,
  archivo text not null, guardado_en timestamptz not null default now(), dueno text not null default '',
  primary key (dueno, fecha, modelo, estacion));
create table if not exists yield_cargas (
  id serial primary key, sesion text not null, usuario text not null, archivo text not null,
  filas int not null, entradas int not null, primer_pase int not null, primera_falla int not null, segundo_pase int not null,
  desde date not null, hasta date not null, guardado_en timestamptz not null default now(), dueno text not null default '');
create table if not exists usuarios (
  id serial primary key, usuario text not null unique, nombre text not null, clave text not null,
  activo boolean not null default false, admin boolean not null default false, creado timestamptz not null default now());
-- debe_cambiar: contraseña temporal (creada por un administrador o desde Render); mfa: secreto TOTP confirmado; mfa_nuevo: en configuración
-- órdenes (MO_NUMBER) de cada día × modelo × estación, separadas por coma: para contar órdenes distintas
alter table yield_resumen add column if not exists ordenes text;
-- qué carga escribió cada fila (la última): borrar o respaldar una carga toca solo lo suyo, aunque otro archivo se llame igual
alter table yield_resumen add column if not exists carga int;
-- congruencia del TCQS con las fórmulas (por campo: filas que cuadran y que no); solo para revisión, no se muestra en la app
alter table yield_cargas add column if not exists congruencia jsonb;
-- respaldos de cargas del historial (al borrar una, o a mano): la carga y sus filas del resumen; vencen a los 7 días
create table if not exists yield_respaldos (
  id serial primary key, motivo text not null, usuario text not null, datos jsonb not null,
  creado timestamptz not null default now(), vence timestamptz not null default now() + interval '7 days');
alter table usuarios add column if not exists debe_cambiar boolean not null default false;
alter table usuarios add column if not exists mfa text;
alter table usuarios add column if not exists mfa_nuevo text;
-- modelos del proyecto (Juliet), sacados del Excel del BOM: filtran el TCQS de todos sin volver a cargar el Excel
create table if not exists yield_modelos (
  modelo text primary key, archivo text not null, usuario text not null, guardado_en timestamptz not null default now());
-- comentarios de una gráfica ampliada (Gráficos); grafica = qué gráfica y con qué rango de fechas
create table if not exists yield_comentarios (
  id serial primary key, grafica text not null, usuario text not null, texto text not null, creado timestamptz not null default now());
create index if not exists yield_comentarios_grafica on yield_comentarios (grafica);
-- WIP: cada corte cargado (resumen por estación × modelo); el mismo archivo con el mismo corte se guarda una vez
create table if not exists wip_cortes (
  id serial primary key, archivo text not null, usuario text not null, corte text not null, piezas int not null, terminadas int not null,
  resumen jsonb not null, subida timestamptz not null default now(), dueno text not null default '',
  constraint wip_cortes_dueno_archivo_corte unique (dueno, archivo, corte));
-- WIP: estructura de flujo (Process Stage → Board → Model → Station) del reporte de yield; vale la más reciente
create table if not exists wip_flujo (id serial primary key, archivo text not null, usuario text not null, pasos jsonb not null, guardado_en timestamptz not null default now());
-- 0.45: las piezas en proceso del corte (serial, modelo, orden, estación, horas…) para el Dashboard sin el archivo
alter table wip_cortes add column if not exists detalle jsonb not null default '[]'::jsonb;
-- 0.53: las terminadas del corte (STOCKIN), con la misma forma que el detalle, para abrirlas desde el Dashboard
alter table wip_cortes add column if not exists fin jsonb not null default '[]'::jsonb;
-- 0.54: ruta de cada modelo (línea principal, reparaciones, retornos y saltos), como el diagrama de ruta del MES
create table if not exists wip_rutas (modelo text primary key, ruta jsonb not null, usuario text not null, guardada timestamptz not null default now());
-- 0.60: HxH, lo que cambió de un corte al siguiente (server/hxh.js): una fila por serial que se movió, entró o salió
create table if not exists wip_hxh (corte text not null, serial text not null, modelo text not null, orden text not null, desde text not null, hacia text not null, llego text not null, dueno text not null default '', primary key (dueno, corte, serial));
create index if not exists wip_hxh_llego on wip_hxh (llego);
-- 2.8: fallas del DATA ANALYSIS. Sin uso desde 2.9 (el QC es el archivo de FALLAS): se queda por los datos ya guardados; borrarla en producción es decisión del usuario
create table if not exists fallas (dueno text not null default '', fecha date not null, linea text not null, serial text not null, modelo text not null,
  mo text not null, pn text not null, estacion text not null, codigo text not null, descripcion text not null, qty int not null, archivo text not null,
  usuario text not null, subida timestamptz not null default now(), primary key (dueno, fecha, serial, estacion, codigo, descripcion, pn));
create index if not exists fallas_fecha on fallas (fecha);
-- 2.9: reparaciones del reporte QC (prueba y reparación de cada falla, con tester, RefDes y código RC); sin quién reparó, proveedor ni lote
create table if not exists reparaciones (dueno text not null default '', prueba timestamp not null, serial text not null, modelo text not null, mo text not null,
  estacion text not null, tester text not null, linea text not null, codigo text not null, descripcion text not null, rc text not null, rc_desc text not null,
  refdes text not null, pn text not null, reparada timestamp, archivo text not null, usuario text not null, subida timestamptz not null default now(),
  primary key (dueno, serial, prueba, codigo, refdes, pn, rc));
create index if not exists reparaciones_prueba on reparaciones (prueba);
-- 2.18: robot del sitio externo (corre en una laptop de planta): tareas con rango horario y su bitácora
create table if not exists robot_tareas (id serial primary key, nombre text not null, tipo text not null check (tipo in ('descarga', 'carga')),
  desde time not null, hasta time not null, cada_min int not null default 60 check (cada_min >= 5), activa boolean not null default true, pedida timestamptz);
create table if not exists robot_corridas (id bigserial primary key, tarea int references robot_tareas on delete set null, nombre text not null, inicio timestamptz not null,
  fin timestamptz not null default now(), estado text not null check (estado in ('ok', 'error')), detalle text not null default '', archivo text, bytes bigint, sha256 text);
create index if not exists robot_corridas_inicio on robot_corridas (inicio);
-- 2.19: días, zona, área (quién la ve) y reintentos por tarea; pasos, intentos, cuenta enmascarada, evidencia y encabezados por corrida; auditoría del panel
alter table robot_tareas add column if not exists dias int[] not null default '{1,2,3,4,5,6,7}';
alter table robot_tareas add column if not exists zona text not null default 'America/Mexico_City';
alter table robot_tareas add column if not exists area text not null default 'yield';
alter table robot_tareas add column if not exists reintentos int not null default 2;
alter table robot_corridas add column if not exists intentos int not null default 1;
alter table robot_corridas add column if not exists pasos jsonb not null default '[]';
alter table robot_corridas add column if not exists cuenta text;
alter table robot_corridas add column if not exists url text;
alter table robot_corridas add column if not exists captura text;
alter table robot_corridas add column if not exists encabezados jsonb;
create table if not exists robot_auditoria (id bigserial primary key, usuario text not null, accion text not null, detalle jsonb not null default '{}', creado timestamptz not null default now());
-- 2.21: los pasos de cada tarea (el «mapeo»: ir, clic, escribir, usuario, clave, esperar, descargar, subir)
alter table robot_tareas add column if not exists pasos jsonb not null default '[]';
-- 2.22: el chequeo con captura se cambió por la vista en vivo (en memoria): fuera la última captura guardada
delete from ajustes where clave = 'robot_mapa';
-- 2.23: la credencial del sitio vive solo en robot/.env de la laptop; el robot entra con el token de su vínculo
drop table if exists robot_credencial;
-- quién puede ver lo de quién: lo pide el lector (pedido) y lo da un administrador (dado)
create table if not exists accesos (dueno text not null, lector text not null, estado text not null default 'pedido', creado timestamptz not null default now(), primary key (dueno, lector));
-- ajustes del sistema (recordatorio de carga…) y avisos a todos (vaciado programado); avisos_limpios: hasta cuándo vació su campana
create table if not exists ajustes (clave text primary key, valor jsonb not null, usuario text not null, guardado timestamptz not null default now());
create table if not exists avisos (id serial primary key, tipo text not null, texto text not null, para timestamptz, autor text not null, creado timestamptz not null default now(), cerrado timestamptz);
alter table usuarios add column if not exists avisos_limpios timestamptz;
-- 2.0: último inicio de sesión de cada cuenta (las sesiones se borran al salir; esto se queda)
alter table usuarios add column if not exists ultimo_ingreso timestamptz;
-- chat «Línea» (0.122.0): un solo canal para todos; se borra solo a los 30 días
create table if not exists chat (id serial primary key, usuario text not null, nombre text not null, texto text not null, creado timestamptz not null default now());
-- caja de comentarios: feedback, recomendaciones y fallos, con imágenes y Excel (2 MB c/u, máx. 3)
create table if not exists comentarios (id serial primary key, usuario text not null, nombre text not null, tipo text not null, texto text not null, estado text not null default 'nuevo', creado timestamptz not null default now());
create table if not exists comentario_archivos (id serial primary key, comentario int not null references comentarios on delete cascade, nombre text not null, tipo text not null, bytes int not null, datos bytea not null, creado timestamptz not null default now());
create index if not exists comentario_archivos_c on comentario_archivos (comentario);
-- respuesta del administrador a un comentario (0.123.0): llega al buzón de quien lo escribió
alter table comentarios add column if not exists respuesta text, add column if not exists respondido timestamptz;
-- 0.61: las consultas ahora van por dueño (cortes) y por fecha sin dueño delante (resumen de Yield, la llave empieza por dueño)
create index if not exists wip_cortes_dueno_corte on wip_cortes (dueno, corte desc);
-- 2.3: HxH y su historial filtran por dueño (acceso compartido) y el vaciado por dueño y corte; sin índice se recorría toda la tabla
create index if not exists wip_hxh_dueno_corte on wip_hxh (dueno, corte);
create index if not exists yield_resumen_fecha on yield_resumen (fecha);
create index if not exists comentarios_usuario on comentarios (usuario, creado desc);
-- 0.63: sesiones en la base (cerrar sesión o restablecer la contraseña las revoca de verdad) e intentos fallidos de entrar
-- (antes en la memoria del servidor: se perdían al reiniciar Render y no se compartían entre instancias)
create table if not exists sesiones (sid text primary key, uid int not null references usuarios on delete cascade, creada timestamptz not null default now(), vence timestamptz not null);
create index if not exists sesiones_uid on sesiones (uid);
create table if not exists intentos (ip text not null, t timestamptz not null default now());
create index if not exists intentos_ip on intentos (ip, t);
-- 0.67: de dónde y cuándo se usa cada sesión (sesiones activas: cada quien cierra las suyas; el administrador, cualquiera)
alter table sesiones add column if not exists ip text;
alter table sesiones add column if not exists agente text;
alter table sesiones add column if not exists ultimo timestamptz not null default now();
-- 0.67: pantallas de piso controladas a distancia (en pruebas): qué vista muestra cada una y un mensaje
create table if not exists pantallas (nombre text primary key, vista text not null default 'dashboard', dueno text, mensaje text not null default '',
  por text not null default '', actualizada timestamptz not null default now(), visto timestamptz);
-- 0.68: quién creó cada pantalla (cualquier cuenta maneja las suyas), filtro de etapa y la huella del enlace sin inicio de sesión;
-- una sesión de pantalla es de solo lectura (sesiones.pantalla)
alter table pantallas add column if not exists creador text;
alter table pantallas add column if not exists etapa text;
-- 0.99: los filtros de Piso de cada pantalla (modelo, MO y estación; varios valores se turnan)
alter table pantallas add column if not exists filtros jsonb;
-- 0.113: HxH · reproducir en la TV: minutos que repite la animación (null: siempre)
alter table pantallas add column if not exists repetir integer;
-- 0.100: meta de piezas por hora de la TV (Piso)
alter table pantallas add column if not exists meta integer;
alter table pantallas add column if not exists clave text;
alter table sesiones add column if not exists pantalla text;
-- 0.105: QR en la TV para verla en el celular: 'enlace' (clave propia de solo lectura, sesión de 12 h) o 'cuenta' (pide iniciar sesión).
-- qr_k va en claro: la TV la muestra en su QR y quien vea la TV ya puede escanearla; se regenera sin tocar la clave de la TV
alter table pantallas add column if not exists qr text;
alter table pantallas add column if not exists qr_k text;
alter table sesiones add column if not exists qr boolean;
-- 0.107: rango aceptable por hora en el Piso (opcional; sin él, la meta ±15 %)
alter table pantallas add column if not exists rango_min integer;
alter table pantallas add column if not exists rango_max integer;
-- 0.71: ML (experimental): ejemplos confirmados (tipo y rasgos: palabras de encabezados y formas, nunca valores) y quién puede usarlo
create table if not exists ml_ejemplos (id serial primary key, tipo text not null, rasgos text[] not null, usuario text not null, creado timestamptz not null default now());
alter table usuarios add column if not exists ml boolean not null default false;
-- 0.74: áreas que usa cada cuenta (las de antes, las tres) y su departamento
alter table usuarios add column if not exists areas text[] not null default '{wip,yield}';
-- 2.5: sin el área Pallets (se borró); las cuentas que la tenían se quedan con las otras
update usuarios set areas = array_remove(areas, 'pallets') where 'pallets' = any(areas);
alter table usuarios add column if not exists depto text;
-- 0.111: la contraseña temporal que da un administrador vence en 1 día (null: no vence)
alter table usuarios add column if not exists clave_vence timestamptz;
-- 0.66: HxH por día (para ver y comparar días y semanas): por dueño y hora, cuántas piezas avanzaron, terminaron y se movieron,
-- y las piezas en proceso del último corte de esa hora. Se suma con cada corte nuevo; el vaciado no la toca
create table if not exists wip_hxh_dias (dueno text not null, hora text not null, avance int not null default 0, terminadas int not null default 0,
  movimientos int not null default 0, en_proceso int, corte text, primary key (dueno, hora));
-- la primera vez se llena con el HxH que ya existe
insert into wip_hxh_dias (dueno, hora, avance, terminadas, movimientos)
  select dueno, h, count(*) filter (where desde <> '' and hacia <> '' and desde <> hacia), count(*) filter (where desde <> '' and desde <> hacia and desde ~ 'WC_KIT_PRESSURE$' and hacia ~ 'STOCKIN|SHIP' and hacia !~ '^HOLD-'), count(*)
  from (select dueno, desde, hacia, left(coalesce(nullif(llego, ''), corte), 13) h from wip_hxh) m
  where not exists (select 1 from wip_hxh_dias) group by 1, 2`)
  // la estructura de flujo (yield W48) y la ruta base viven en la base para todos: se siembran solo si la tabla está vacía
  .then(async () => {
    const semilla = (f) => JSON.parse(readFileSync(new URL(`./semilla/${f}`, import.meta.url), 'utf8'));
    const f = semilla('flujo.json');
    await own.query(`insert into wip_flujo (archivo, usuario, pasos) select $1, 'sistema', $2 where not exists (select 1 from wip_flujo)`, [f.archivo, JSON.stringify(f.pasos)]);
    // 0.58: las rutas se nombran por su última estación antes de STOCKIN
    await own.query(`update wip_rutas set modelo = 'KANBAN_IN', ruta = jsonb_set(ruta, '{model}', '"KANBAN_IN"') where modelo = 'Final Assy · SA029400' and not exists (select 1 from wip_rutas where modelo = 'KANBAN_IN')`);
    // cada ruta de la semilla se pone una sola vez (ajustes.semillas_rutas): si un administrador la quita, no regresa al reiniciar
    const { rows: [hechas] } = await own.query(`select valor from ajustes where clave = 'semillas_rutas'`), ya = new Set(hechas?.valor ?? []);
    const rutas = semilla('rutas.json');
    for (const r of rutas.filter((x) => !ya.has(x.model))) await own.query(`insert into wip_rutas (modelo, ruta, usuario) values ($1, $2, 'sistema') on conflict (modelo) do nothing`, [r.model, JSON.stringify(r)]);
    await own.query(`insert into ajustes (clave, valor, usuario) values ('semillas_rutas', $1, 'sistema') on conflict (clave) do update set valor = excluded.valor`, [JSON.stringify([...new Set([...ya, ...rutas.map((x) => x.model)])])]);
    const { rows: [mt] } = await own.query(`select valor from ajustes where clave = 'metas'`); Object.assign(METAS, mt?.valor);
    // 0.61: el dueño de lo de antes se buscó por el nombre visible; con nombres repetidos pudo quedar con otra cuenta: revisar a mano
    const { rows: rep } = await own.query('select nombre from usuarios group by nombre having count(*) > 1');
    if (rep.length) console.warn(`Nombres repetidos (revisa el dueño de sus cargas viejas): ${rep.map((r) => r.nombre).join(', ')}`);
  })
  // cuenta principal (super administrador) desde el entorno: ADMIN_USER (y ADMIN_PASSWORD si hay que crearla)
  .then(async () => {
    // si la cuenta ya existe (creada desde «Crear cuenta») se activa como administradora y conserva su contraseña
    // cuenta de prueba siempre activa: demo / yield2026 (pública; quitarla cuando se entregue a producción)
    await own.query(`insert into usuarios (usuario, nombre, clave, activo) values ('demo', 'Usuario de prueba', $1, true) on conflict (usuario) do update set activo = true`, [await hashPassword('yield2026')]);
    await own.query(`update usuarios set areas = array_append(areas, 'fallas') where usuario = 'demo' and not 'fallas' = any(areas)`); // la de prueba también ve FALLAS (2.8)
    if (!PRINCIPAL) return console.log('Cuenta principal: falta ADMIN_USER');
    const { rowCount } = await own.query('update usuarios set activo = true, admin = true where usuario = $1', [PRINCIPAL]);
    if (rowCount) return console.log(`Cuenta principal: ${PRINCIPAL} activada como administradora (con su propia contraseña)`);
    if (!process.env.ADMIN_PASSWORD) return console.log(`Cuenta principal: ${PRINCIPAL} no existe; créala desde «Crear cuenta» o pon ADMIN_PASSWORD`);
    // la contraseña de Render es temporal: se pide cambiarla (y configurar el MFA) al primer inicio
    await own.query(`insert into usuarios (usuario, nombre, clave, activo, admin, debe_cambiar) values ($1, $1, $2, true, true, true)`, [PRINCIPAL, await hashPassword(process.env.ADMIN_PASSWORD)]);
    console.log(`Cuenta principal: ${PRINCIPAL} creada; pedirá cambiar la contraseña y configurar el MFA`);
  });
// sin esto, una base que no responde al arrancar tumba el servidor; así sigue en pie y /api/salud lo explica
ready?.then(purge).catch((e) => console.error('No se pudo preparar la base:', e.message));
// sin SESSION_SECRET (Render la genera) las sesiones duran hasta que se reinicie el servidor
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const SECURE = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
// la pantalla de piso usa su propia cookie: abrir su enlace en el navegador de una cuenta no la reemplaza ni la cierra
const cookie = (value, maxAge, nombre = 'yc_sesion') => `${nombre}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`;
/** La cuenta principal solo se cambia desde Render: ningún otro administrador puede desactivarla ni quitarle el rol. */
const PRINCIPAL = process.env.ADMIN_USER?.trim().toLowerCase() || null;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// respuestas grandes (el detalle de un corte, el resumen de Yield) van comprimidas si el navegador lo acepta
const json = (res, code, body) => {
  const s = JSON.stringify(body), gz = res.gzip && s.length > 2048;
  res.writeHead(code, { 'content-type': 'application/json', vary: 'accept-encoding', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(gz ? gzipSync(s) : s);
};

async function body(req, limit = LIMIT) {
  let size = 0; const parts = [];
  const grande = () => Object.assign(new Error(`Archivo demasiado grande (máx. ${limit / 1024 / 1024} MB)`), { code: 413 });
  for await (const c of req) { size += c.length; if (size > limit) throw grande(); parts.push(c); }
  // cuerpo comprimido (el WIP lo manda en gzip): el tope vale también ya descomprimido, para que un archivo chico no infle la memoria
  if (req.headers['content-encoding'] === 'gzip') {
    try { return JSON.parse(gunzipSync(Buffer.concat(parts), { maxOutputLength: limit }).toString('utf8')); } catch (e) { throw e.code === 'ERR_BUFFER_TOO_LARGE' ? grande() : Object.assign(new SyntaxError('Cuerpo comprimido inválido'), { code: 400 }); }
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

const NOPE = 'Usuario o contraseña incorrectos'; // nunca decir cuál de los dos falló

/** Sesión válida de una cuenta que sigue activa (se mira en la base cada vez: desactivar o quitar el rol vale al instante). */
async function current(req) {
  // la página de la TV avisa con x-yc-pantalla; el resto de la app solo mira la sesión de la cuenta
  const tv = !!req.headers['x-yc-pantalla'], s = verify((tv && cookieOf(req, 'yc_pantalla')) || cookieOf(req, 'yc_sesion'), SECRET);
  if (!s) return null;
  // la sesión tiene que seguir en la base: cerrar sesión o restablecer la contraseña la borra
  const { rows: [u] } = await db.query(`select u.usuario, u.activo, u.admin, u.debe_cambiar, u.mfa, u.ml, u.areas, u.depto, x.pantalla, x.qr from usuarios u join sesiones x on x.uid = u.id
    where u.id = $1 and x.sid = $2 and x.vence > now() and (u.clave_vence is null or u.clave_vence > now())`, [s.uid, s.sid]);
  if (!u?.activo) return null;
  if (tv && !u.pantalla) return null; // la página de la TV nunca usa la sesión de una cuenta (sin su enlace, lo pide)
  // sesión de pantalla (enlace sin inicio de sesión): solo lectura del WIP de su dueño, nunca administrador (lo filtra api())
  if (u.pantalla) return { ...s, usuario: u.usuario, admin: false, principal: false, mfa: false, limitado: false, pantalla: u.pantalla, qr: !!u.qr };
  // última actividad, como mucho una escritura por minuto por sesión (no se espera: no frena la petición)
  db.query(`update sesiones set ultimo = now() where sid = $1 and ultimo < now() - interval '1 minute'`, [s.sid]).catch(() => {});
  // mientras falte cambiar la contraseña temporal o (si administra) configurar el MFA, solo puede usar /api/seguridad
  const debeCambiar = u.debe_cambiar, mfaPendiente = u.admin && !u.mfa;
  return { ...s, usuario: u.usuario, admin: u.admin, ml: u.admin || u.ml, areas: u.admin ? AREAS : u.areas, depto: u.depto, principal: u.usuario === PRINCIPAL, mfa: !!u.mfa, debeCambiar, mfaPendiente, limitado: debeCambiar || mfaPendiente };
}

/** Reporte de fallas (2.9): las fallas del QC con su reparación y, para la tasa, las entradas del TCQS guardado (mismo día × modelo × estación).
 * Recargar reemplaza lo de la cuenta en el rango y las estaciones del archivo. shortcut: GET devuelve todo de una vez; si pasa de ~100 mil filas, filtrar por fechas en SQL. */
async function reparaciones(req, res, s, url) {
  if (req.method === 'GET') {
    const ve = await visibles(s);
    const { rows: filas } = await db.query(`select * from (select distinct on (serial, prueba, codigo, refdes, pn, rc) to_char(prueba, 'YYYY-MM-DD HH24:MI:SS') prueba, serial, modelo, mo,
      estacion, tester, linea, codigo, descripcion, rc, rc_desc "rcDesc", refdes, pn, coalesce(to_char(reparada, 'YYYY-MM-DD HH24:MI:SS'), '') reparada, archivo, dueno
      from reparaciones where ${VE(1)} order by serial, prueba, codigo, refdes, pn, rc, subida desc) x order by prueba`, [ve]);
    // el mismo TCQS cargado por dos: vale la carga más reciente (como /api/resumen)
    const { rows: entradas } = await db.query(`select distinct on (fecha, modelo, estacion) to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas from yield_resumen
      where ${VE(1)} and estacion in (select distinct estacion from reparaciones where ${VE(1)}) order by fecha, modelo, estacion, guardado_en desc`, [ve]);
    return json(res, 200, { filas, entradas });
  }
  if (req.method === 'POST') {
    const v = validateReparaciones(await body(req, 32 * 1024 * 1024)); // 50 mil filas del QC pasan de 16 MB sin comprimir
    if (v.error) return json(res, 400, v);
    const horas = v.filas.map((f) => f.prueba).sort(), estaciones = [...new Set(v.filas.map((f) => f.estacion))];
    const c = await db.connect();
    try {
      await c.query('begin');
      await c.query(`delete from reparaciones where dueno = $1 and prueba between $2 and $3 and estacion = any($4)`, [s.usuario, horas[0], horas.at(-1), estaciones]);
      await c.query(`insert into reparaciones (dueno, prueba, serial, modelo, mo, estacion, tester, linea, codigo, descripcion, rc, rc_desc, refdes, pn, reparada, archivo, usuario)
        select $1, x.prueba::timestamp, x.serial, x.modelo, x.mo, x.estacion, x.tester, x.linea, x.codigo, x.descripcion, x.rc, x.rc_desc, x.refdes, x.pn, x.reparada::timestamp, $3, $4
        from jsonb_to_recordset($2) x(prueba text, serial text, modelo text, mo text, estacion text, tester text, linea text, codigo text, descripcion text, rc text, rc_desc text,
          refdes text, pn text, reparada text)`, [s.usuario, JSON.stringify(v.filas), v.archivo, s.nombre]);
      await c.query('commit');
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
    return json(res, 200, { filas: v.filas.length });
  }
  if (req.method === 'DELETE') {
    const archivo = url.searchParams.get('archivo') ?? '', dueno = url.searchParams.get('dueno') ?? '';
    const r = await db.query(`delete from reparaciones where archivo = $1 and dueno = $2 and ($3 or dueno = $4)`, [archivo, dueno, !!s.admin, s.usuario]);
    return json(res, 200, { borradas: r.rowCount });
  }
  return json(res, 405, { error: 'Método no permitido' });
}

/** Dueños cuyos datos ve una cuenta: los suyos, los que le compartieron y los de antes de 0.61 (sin dueño). El administrador, todos (null). */
async function visibles(s) {
  if (s.pantalla) return [s.usuario]; // una pantalla ve solo a su dueño (ni lo compartido con él ni lo de antes de 0.61)
  if (s.admin) return null;
  const { rows } = await db.query(`select dueno from accesos where lector = $1 and estado = 'dado'`, [s.usuario]);
  return ['', s.usuario, ...rows.map((r) => r.dueno)];
}
/** Turno de un corte en SQL («2026-11-30T1»): T1 07:00–15:00, T2 15:00–22:30, T3 el resto (pendiente). Se guardan las piezas del último de cada uno. */
const TURNO_SQL = (t) => `left(${t}.corte, 10) || case when substr(${t}.corte, 12, 5) between '07:00' and '14:59' then 'T1' when substr(${t}.corte, 12, 5) between '15:00' and '22:29' then 'T2' else 'T3' end`;
// del mismo alcance (entre la mitad y el doble de piezas): un WIP de una orden no vacía las piezas de un total del mismo turno
const PIEZAS = (t) => `(${t}.piezas + ${t}.terminadas)`;
const HAY_OTRO_MAS_NUEVO = `exists (select 1 from wip_cortes y where y.dueno = x.dueno and ${TURNO_SQL('y')} = ${TURNO_SQL('x')} and (y.corte > x.corte or (y.corte = x.corte and y.id > x.id))
  and ${PIEZAS('y')} between ${PIEZAS('x')} / 2 and ${PIEZAS('x')} * 2)`;
/** HxH por día: suma los movimientos de este corte por hora (de su llegada) y anota las piezas en proceso de la hora del corte. */
async function sumarDias(dueno, corte, ms, piezas) {
  const h = new Map();
  for (const m of ms) {
    const k = (m.llego || corte).slice(0, 13), x = h.get(k) ?? h.set(k, { a: 0, t: 0, m: 0 }).get(k);
    x.m++; if (m.desde && m.hacia && m.desde !== m.hacia) { x.a++; if (termina(m)) x.t++; }
  }
  const filas = [...h].map(([hora, x]) => ({ hora, avance: x.a, terminadas: x.t, movimientos: x.m }));
  if (filas.length) await db.query(`insert into wip_hxh_dias (dueno, hora, avance, terminadas, movimientos) select $1, x.* from jsonb_to_recordset($2) x(hora text, avance int, terminadas int, movimientos int)
    on conflict (dueno, hora) do update set avance = wip_hxh_dias.avance + excluded.avance, terminadas = wip_hxh_dias.terminadas + excluded.terminadas, movimientos = wip_hxh_dias.movimientos + excluded.movimientos`, [dueno, JSON.stringify(filas)]);
  await db.query(`insert into wip_hxh_dias (dueno, hora, en_proceso, corte) values ($1, $2, $3, $4)
    on conflict (dueno, hora) do update set en_proceso = excluded.en_proceso, corte = excluded.corte where (wip_hxh_dias.corte is null or wip_hxh_dias.corte <= excluded.corte) and (wip_hxh_dias.en_proceso is null or excluded.en_proceso >= wip_hxh_dias.en_proceso / 2)` /* un WIP de una orden no pisa al total */, [dueno, corte.slice(0, 13), piezas, corte]);
}

const VE = (i) => `($${i}::text[] is null or dueno = any($${i}))`;

// meta FPY y mínimo de entradas para juzgar una estación (0.73): en memoria, se leen al arrancar y las cambia un administrador
// shortcut: una sola instancia del servidor (Render); con varias, leerlas de la base en cada /api/me
const METAS = { fpy: 95, min: 10, wip: 0 }; // wip: tope de piezas en proceso (0 = sin tope)
const AREAS = ['wip', 'yield', 'fallas'], DEPTOS = ['Calidad', 'Producto', 'Pruebas', 'IT', 'Producción'];
const me = (s) => ({ metas: METAS, areas: s.areas, depto: s.depto, nombre: s.nombre, usuario: s.usuario, sesion: s.sid, admin: s.admin, ml: !!s.ml, principal: s.principal, mfa: s.mfa, debeCambiar: s.debeCambiar, mfaPendiente: s.mfaPendiente });
const strong = (c) => typeof c === 'string' && c.length >= 12 && c.length <= 200;
const WEAK = 'La contraseña debe tener al menos 12 caracteres';

async function security(req, res, s, path) {
  const b = await body(req);
  if (path === '/api/seguridad/clave') {
    const { rows: [u] } = await db.query('select clave from usuarios where id = $1', [s.uid]);
    if (!(await checkPassword(String(b.actual ?? ''), u.clave))) return json(res, 400, { error: 'La contraseña actual no es correcta' });
    if (!strong(b.nueva)) return json(res, 400, { error: WEAK });
    if (b.nueva === b.actual) return json(res, 400, { error: 'La nueva contraseña debe ser distinta' });
    await db.query('update usuarios set clave = $2, debe_cambiar = false, clave_vence = null where id = $1', [s.uid, await hashPassword(b.nueva)]);
    await db.query('delete from sesiones where uid = $1 and sid <> $2', [s.uid, s.sid]); // las demás sesiones (otro equipo) se cierran
    return json(res, 200, {});
  }
  if (path === '/api/seguridad/mfa/iniciar') {
    const secreto = newSecret();
    await db.query('update usuarios set mfa_nuevo = $2 where id = $1', [s.uid, secreto]);
    return json(res, 200, { secreto, uri: otpUri(s.usuario, secreto) });
  }
  if (path === '/api/seguridad/mfa/confirmar') {
    const { rows: [u] } = await db.query('select mfa_nuevo from usuarios where id = $1', [s.uid]);
    if (!u.mfa_nuevo || !checkTotp(u.mfa_nuevo, b.codigo)) return json(res, 400, { error: 'Código incorrecto. Revisa la hora del teléfono y usa el código actual.' });
    await db.query('update usuarios set mfa = mfa_nuevo, mfa_nuevo = null where id = $1', [s.uid]);
    return json(res, 200, {});
  }
  return json(res, 404, { error: 'No encontrado' });
}

// Administración de cuentas. Los administradores gestionan usuarios; solo la cuenta principal (super administrador)
// da o quita el rol de administrador, borra cuentas y toca a otros administradores.
async function accounts(req, res, me) {
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  if (req.method === 'GET') {
    const { rows } = await db.query(`select id, usuario, nombre, activo, admin, ml, areas, depto, debe_cambiar, clave_vence, mfa is not null as mfa, creado, ultimo_ingreso, usuario = $1 as principal
      from usuarios order by usuario = $1 desc, activo, creado desc`, [PRINCIPAL]);
    return json(res, 200, { usuarios: rows });
  }
  const b = await body(req);
  if (b.accion === 'crear') {
    const usuario = String(b.usuario ?? '').trim().toLowerCase(), nombre = String(b.nombre ?? '').trim().slice(0, 80) || usuario;
    if (!/^[a-z0-9._@-]{3,80}$/.test(usuario)) return json(res, 400, { error: 'Usuario de 3 a 80 caracteres: letras, números, punto, guion o @' });
    if (!strong(b.clave)) return json(res, 400, { error: WEAK });
    if (b.admin && !me.principal) return json(res, 403, { error: 'Solo el super administrador crea administradores' });
    const r = await db.query(`insert into usuarios (usuario, nombre, clave, activo, admin, debe_cambiar, clave_vence) values ($1, $2, $3, true, $4, true, now() + interval '1 day') on conflict (usuario) do nothing`,
      [usuario, nombre, await hashPassword(b.clave), !!b.admin]);
    return r.rowCount ? json(res, 201, {}) : json(res, 400, { error: 'Ese usuario ya existe' });
  }
  const id = Number(b.id);
  if (!Number.isInteger(id)) return json(res, 400, { error: 'Falta la cuenta' });
  // nadie se quita a sí mismo el acceso ni el rol: evita quedarse sin administradores
  if (id === me.uid) return json(res, 400, { error: 'Tu propia cuenta se cambia en Seguridad' });
  const { rows: [t] } = await db.query('select usuario, admin from usuarios where id = $1', [id]);
  if (!t) return json(res, 404, { error: 'Cuenta no encontrada' });
  if (t.usuario === PRINCIPAL) return json(res, 403, { error: 'La cuenta principal solo se cambia desde Render (ADMIN_USER)' });
  if ((t.admin || b.admin !== undefined || b.accion === 'borrar') && !me.principal) return json(res, 403, { error: 'Solo el super administrador gestiona administradores y borra cuentas' });
  if (b.accion === 'editar') {
    if (b.nombre !== undefined && !String(b.nombre).trim()) return json(res, 400, { error: 'El nombre no puede quedar vacío' });
    if (b.areas !== undefined && !(Array.isArray(b.areas) && b.areas.every((a) => AREAS.includes(a)))) return json(res, 400, { error: 'Áreas inválidas' });
    if (b.depto !== undefined && b.depto !== null && !DEPTOS.includes(b.depto)) return json(res, 400, { error: 'Departamento inválido' });
    await db.query(`update usuarios set nombre = coalesce($2, nombre), activo = coalesce($3, activo), admin = coalesce($4, admin), ml = coalesce($5, ml),
      areas = coalesce($6, areas), depto = case when $7 then $8 else depto end where id = $1`,
      [id, b.nombre === undefined ? null : String(b.nombre).trim().slice(0, 80), typeof b.activo === 'boolean' ? b.activo : null, typeof b.admin === 'boolean' ? b.admin : null, typeof b.ml === 'boolean' ? b.ml : null,
        b.areas === undefined ? null : [...new Set(b.areas)], b.depto !== undefined, b.depto ?? null]);
  } else if (b.accion === 'clave') {
    if (!strong(b.clave)) return json(res, 400, { error: WEAK });
    // temporal (generada): pide cambiarla y vence en 1 día; fija (la escribe el administrador): ni lo uno ni lo otro
    const fija = b.fija === true;
    await db.query(`update usuarios set clave = $2, debe_cambiar = $3, clave_vence = case when $3 then now() + interval '1 day' end where id = $1`, [id, await hashPassword(b.clave), !fija]);
    await db.query('delete from sesiones where uid = $1', [id]); // la contraseña vieja ya no deja ninguna sesión abierta
  } else if (b.accion === 'mfa') {
    await db.query('update usuarios set mfa = null, mfa_nuevo = null where id = $1', [id]);
    await db.query('delete from sesiones where uid = $1', [id]);
  } else if (b.accion === 'borrar') {
    await db.query('delete from usuarios where id = $1', [id]);
  } else return json(res, 400, { error: 'Acción desconocida' });
  return json(res, 200, {});
}

/** ML (experimental): los ejemplos con los que el navegador entrena (cualquiera con acceso los lee y agrega; el administrador borra).
 * Solo rasgos (`h:palabra`, `f:forma`), nunca valores; tope de 5000 ejemplos. */
const ML_TIPOS = ['TCQS', 'FALLAS', 'WIP', 'QM', 'DFAN', 'WIPMO', 'BOM'];
async function mlEjemplos(req, res, me) {
  if (!me.ml) return json(res, 403, { error: 'Sin acceso a ML: pídelo a un administrador' });
  if (req.method === 'GET') {
    const { rows } = await db.query(`select id, tipo, rasgos, creado${me.admin ? ', usuario' : ''} from ml_ejemplos order by id desc limit 5000`); // quién lo enseñó: solo el administrador
    return json(res, 200, { ejemplos: rows });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req);
  if (b.accion === 'borrar') {
    if (!me.admin) return json(res, 403, { error: 'Solo un administrador borra ejemplos' });
    await db.query('delete from ml_ejemplos where id = $1', [Number(b.id) || 0]);
    return json(res, 200, {});
  }
  const rs = Array.isArray(b.rasgos) ? b.rasgos : [];
  if (!ML_TIPOS.includes(b.tipo) || !rs.length || rs.length > 300 || !rs.every((x) => typeof x === 'string' && /^[hf]:[^\s]{1,40}$/.test(x)))
    return json(res, 400, { error: 'Ejemplo inválido' });
  // el mismo archivo confirmado otra vez (mismo tipo, mismos rasgos en cualquier orden) no se guarda: pesaría de más en el modelo
  const { rows: igual } = await db.query('select 1 from ml_ejemplos where tipo = $1 and rasgos @> $2::text[] and rasgos <@ $2::text[] limit 1', [b.tipo, rs]);
  if (igual.length) return json(res, 200, { repetido: true });
  const { rows: [{ n }] } = await db.query('select count(*)::int n from ml_ejemplos');
  if (n >= 5000) return json(res, 400, { error: 'Ya hay 5000 ejemplos: un administrador debe borrar algunos' });
  await db.query('insert into ml_ejemplos (tipo, rasgos, usuario) values ($1, $2, $3)', [b.tipo, rs, me.usuario]);
  return json(res, 201, {});
}

/** Respaldo general: las tablas de datos completas (no las cuentas, sesiones, intentos ni respaldos de 7 días), para guardarlo fuera
 * y cargarlo después de un borrado completo. En orden de carga (las que dependen de otra van después). */
const RESPALDO = ['yield_cargas', 'yield_resumen', 'yield_modelos', 'yield_comentarios',
  'wip_flujo', 'wip_rutas', 'wip_cortes', 'wip_hxh', 'wip_hxh_dias', 'fallas', 'reparaciones', 'accesos', 'ajustes', 'avisos', 'comentarios', 'comentario_archivos', 'ml_ejemplos'];
const CONFIG = ['wip_flujo', 'wip_rutas', 'ajustes', 'accesos', 'ml_ejemplos']; // ml_ejemplos: lo aprendido no se borra con los datos

/** Estado y limpieza de la base (solo administradores; borrar, respaldo general y cargarlo: solo el super administrador). */
async function database(req, res, me) {
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  if (req.method === 'GET' && req.url.includes('respaldo=1')) {
    if (!me.principal) return json(res, 403, { error: 'Solo el super administrador descarga el respaldo general' });
    const tablas = {};
    for (const t of RESPALDO) tablas[t] = (await db.query(`select coalesce(json_agg(x), '[]') r from ${t} x`)).rows[0].r;
    const gz = gzipSync(JSON.stringify({ tipo: 'yield-control-respaldo-general', v: 1, creado: new Date().toISOString(), por: me.usuario, tablas }));
    res.writeHead(200, { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="respaldo-yield-control-${new Date().toISOString().slice(0, 10)}.json.gz"`, 'cache-control': 'no-store' });
    return res.end(gz);
  }
  if (req.method === 'GET') {
    await purge();
    const [{ rows: [g] }, { rows: tablas }, { rows: [r] }] = await Promise.all([
      db.query('select pg_database_size(current_database())::bigint as bytes'),
      // conteo exacto (n_live_tup de pg_stat se actualiza con retraso); son tablas chicas
      db.query(`select t as tabla, (xpath('/row/c/text()', query_to_xml('select count(*) as c from ' || t, false, true, '')))[1]::text::int as filas,
        pg_total_relation_size(t::regclass)::bigint as bytes from unnest(array['yield_resumen', 'yield_cargas', 'yield_respaldos', 'yield_modelos', 'yield_comentarios', 'usuarios', 'wip_cortes', 'wip_hxh', 'wip_hxh_dias', 'wip_flujo', 'wip_rutas', 'fallas', 'reparaciones', 'comentarios', 'comentario_archivos', 'avisos', 'accesos', 'ajustes', 'sesiones', 'intentos']) as t`),
      db.query(`select to_char(min(fecha), 'YYYY-MM-DD') desde, to_char(max(fecha), 'YYYY-MM-DD') hasta, count(*)::int filas from yield_resumen`),
    ]);
    return json(res, 200, { bytes: Number(g.bytes), tablas: tablas.map((t) => ({ ...t, bytes: Number(t.bytes) })), resumen: r });
  }
  if (!me.principal) return json(res, 403, { error: 'Solo el super administrador borra datos' });
  // el respaldo general llega comprimido; descomprimido puede pesar decenas de MB
  // shortcut: todo en memoria (tope 80 MB descomprimido); si la base crece más, cargar por tabla en partes
  const b = await body(req, 80 * 1024 * 1024);
  // borrar una carga va por /api/respaldos (con respaldo automático); un rango del resumen, también respaldado aquí
  if (b.accion === 'borrarRango' && DAY.test(b.desde) && DAY.test(b.hasta)) {
    const { rows: filas } = await db.query(`select to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes
      from yield_resumen where fecha between $1 and $2 order by fecha, modelo, estacion`, [b.desde, b.hasta]);
    if (!filas.length) return json(res, 200, { borradas: 0 });
    const c = await db.connect();
    try {
      await c.query('begin');
      const carga = { archivo: `Rango ${b.desde} a ${b.hasta}`, usuario: me.usuario, desde: b.desde, hasta: b.hasta };
      await c.query(`insert into yield_respaldos (motivo, usuario, datos) values ('borrado', $1, $2)`,
        [me.usuario, { tipo: 'yield-respaldo', v: 1, carga, filas: filas.map(({ ordenes, ...f }) => (ordenes ? { ...f, ordenes } : f)) }]);
      const r = await c.query('delete from yield_resumen where fecha between $1 and $2', [b.desde, b.hasta]);
      await c.query('commit');
      return json(res, 200, { borradas: r.rowCount });
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  // borrado completo: todas las tablas del respaldo general (las cuentas se quedan). Primero se descarga el respaldo
  // cargar: el navegador manda el archivo tal cual (.json.gz): el cuerpo es el respaldo mismo
  if (b.tipo !== undefined) b.accion = 'cargarRespaldo';
  if (b.accion === 'borrarTodo' || b.accion === 'cargarRespaldo') {
    const d = b.accion === 'cargarRespaldo' ? b : null;
    if (d && (d.tipo !== 'yield-control-respaldo-general' || typeof d.tablas !== 'object' || !d.tablas)) return json(res, 400, { error: 'No es un respaldo general de Yield Control' });
    const c = await own.connect(), filas = {}; // truncate: con el usuario dueño
    try {
      await c.query('begin');
      // cargar = reemplazar: se borra todo y se vuelve a poner lo del archivo, en una transacción (si falla, queda como estaba)
      // borrar deja la configuración (estructura de flujo, rutas, ajustes y accesos); cargar reemplaza todo lo del respaldo
      // un respaldo viejo sin alguna tabla (p. ej. ml_ejemplos antes de 0.71) la deja como está
      const ts = d ? RESPALDO.filter((t) => Array.isArray(d.tablas[t])) : RESPALDO.filter((t) => !CONFIG.includes(t));
      await c.query(`truncate ${ts.join(', ')} restart identity`);
      if (d) for (const t of ts) {
        const xs = Array.isArray(d.tablas[t]) ? d.tablas[t] : [];
        if (xs.length) filas[t] = (await c.query(`insert into ${t} select * from json_populate_recordset(null::${t}, $1)`, [JSON.stringify(xs)])).rowCount;
        // los id seriales siguen después del más alto cargado
        const { rows: [seq] } = await c.query(`select pg_get_serial_sequence($1, 'id') s from information_schema.columns where table_name = $1 and column_name = 'id'`, [t]);
        if (seq?.s) await c.query(`select setval($1, coalesce((select max(id) from ${t}), 0) + 1, false)`, [seq.s]);
      }
      await c.query('commit');
      // el respaldo pudo traer otras metas (o ninguna): las de memoria siguen a la base
      const { rows: [mt] } = await db.query(`select valor from ajustes where clave = 'metas'`); Object.assign(METAS, { fpy: 95, min: 10, wip: 0 }, mt?.valor);
      console.log(`${b.accion} por ${me.usuario}:`, filas);
      return json(res, 200, { filas });
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  // limpieza por tabla: solo tablas de datos (la configuración se queda); cascade por los adjuntos de comentarios
  if (b.accion === 'vaciarTablas') {
    const tablas = Array.isArray(b.tablas) ? b.tablas.filter((t) => RESPALDO.includes(t) && !CONFIG.includes(t)) : [];
    if (!tablas.length || tablas.length !== b.tablas.length) return json(res, 400, { error: 'Tablas inválidas' });
    const antes = Number((await db.query('select pg_database_size(current_database()) b')).rows[0].b);
    await own.query(`truncate ${tablas.join(', ')} restart identity cascade`);
    console.log(`Vaciado de tablas por ${me.usuario}:`, tablas.join(', '));
    return json(res, 200, { tablas, antes });
  }
  // compactar: reescribe las tablas para devolver el espacio de lo borrado (borrar solo lo marca como libre)
  if (b.accion === 'compactar') {
    const tam = async () => Number((await db.query('select pg_database_size(current_database()) b')).rows[0].b), antes = await tam();
    for (const t of RESPALDO) await own.query(`vacuum (full, analyze) ${t}`); // fuera de transacción; bloquea cada tabla unos segundos
    return json(res, 200, { antes, despues: await tam() });
  }
  // vaciado completo: deja el último corte WIP de cada usuario (y su HxH) y todo el resumen de Yield
  if (b.accion === 'vaciar') {
    const c = await db.connect();
    try {
      await c.query('begin');
      const n = async (q) => (await c.query(q)).rowCount;
      const r = {
        cortes: await n(`delete from wip_cortes c where exists (select 1 from wip_cortes x where x.dueno = c.dueno and (x.corte > c.corte or (x.corte = c.corte and x.id > c.id)))`),
        hxh: await n(`delete from wip_hxh h where h.corte < coalesce((select max(corte) from wip_cortes c where c.dueno = h.dueno), '9999')`),
        respaldos: await n('delete from yield_respaldos where vence < now()'),
        adjuntos: await n(`delete from comentario_archivos where creado < now() - interval '90 days'`),
      };
      await c.query(`update avisos set cerrado = now() where tipo = 'vaciado' and cerrado is null`);
      await c.query('commit');
      console.log(`Vaciado por ${me.usuario}:`, r);
      return json(res, 200, r);
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  if (b.accion === 'retener' && Number.isInteger(b.dias) && b.dias >= 30) {
    const r = await db.query(`delete from yield_cargas where guardado_en < now() - make_interval(days => $1)`, [b.dias]);
    // HxH: lo mismo para los movimientos del WIP (el corte es texto «AAAA-MM-DD HH:MM»)
    await db.query(`delete from wip_hxh where corte < to_char(now() - make_interval(days => $1), 'YYYY-MM-DD')`, [b.dias]);
    return json(res, 200, { borradas: r.rowCount });
  }
  return json(res, 400, { error: 'Acción o datos inválidos (la retención mínima es de 30 días)' });
}

const MODEL = /^(?:\d{3}-[0-9A-Z]{5}-[0-9A-Z]{4}-[0-9A-Z]{3}|[A-Z]{2}\d{6})$/; // mismo formato que modelsFrom (src/lib/tcqs.ts)

/** Modelos de Juliet: todos los leen; solo un administrador reemplaza la lista (sube el Excel del BOM). */
async function models(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query('select modelo, archivo, usuario, guardado_en from yield_modelos order by modelo');
    return json(res, 200, { modelos: rows.map((r) => r.modelo), archivo: rows[0]?.archivo ?? null, usuario: rows[0]?.usuario ?? null, guardado_en: rows[0]?.guardado_en ?? null });
  }
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador cambia los modelos' });
  const b = await body(req), list = b.modelos;
  if (typeof b.archivo !== 'string' || !b.archivo || b.archivo.length > 200 || !Array.isArray(list) || !list.length || list.length > 5000 || !list.every((m) => typeof m === 'string' && MODEL.test(m)))
    return json(res, 400, { error: 'Lista de modelos inválida' });
  const c = await db.connect();
  try {
    // se reemplaza completa: la lista vieja no se mezcla con la del BOM nuevo
    await c.query('begin');
    await c.query('delete from yield_modelos');
    await c.query('insert into yield_modelos (modelo, archivo, usuario) select distinct unnest($1::text[]), $2, $3', [list, b.archivo, me.usuario]);
    await c.query('commit');
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  return json(res, 200, { guardados: new Set(list).size });
}

/** Comentarios de una gráfica: todos leen y escriben; cada uno firma con su usuario (lo pone el servidor). */
async function comments(req, res, me, url) {
  if (req.method === 'GET') {
    const g = url.searchParams.get('grafica') ?? '';
    if (!g || g.length > 200) return json(res, 400, { error: 'Falta la gráfica' });
    const { rows } = await db.query('select id, usuario, texto, creado from yield_comentarios where grafica = $1 order by creado desc limit 100', [g]);
    return json(res, 200, { comentarios: rows });
  }
  const b = await body(req), texto = typeof b.texto === 'string' ? b.texto.trim() : '';
  if (typeof b.grafica !== 'string' || !b.grafica || b.grafica.length > 200 || !texto || texto.length > 2000) return json(res, 400, { error: 'Comentario vacío o demasiado largo (máx. 2000)' });
  const { rows: [c] } = await db.query('insert into yield_comentarios (grafica, usuario, texto) values ($1, $2, $3) returning id, usuario, texto, creado', [b.grafica, me.usuario, texto]);
  return json(res, 200, c);
}

/** WIP: historial de cortes. */
async function wip(req, res, me, url) {
  if (url.pathname === '/api/wip/rutas') {
    if (req.method === 'GET') {
      const { rows } = await db.query('select ruta, usuario, guardada from wip_rutas order by modelo');
      return json(res, 200, rows.map((r) => ({ ...r.ruta, usuario: r.usuario, guardada: r.guardada })));
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    if (!me.admin) return json(res, 403, { error: 'Solo un administrador cambia las rutas' });
    const b = await body(req);
    // sin estaciones = borrar la guardada (vuelve a valer la base o lo que enseña el WIP)
    if (typeof b?.model === 'string' && Array.isArray(b.estaciones) && !b.estaciones.length) {
      if (!b.model.trim() || b.model.length > 80) return json(res, 400, { error: 'Modelo inválido' });
      await db.query('delete from wip_rutas where modelo = $1', [b.model]);
      return json(res, 200, { borrada: true });
    }
    const v = validateRuta(b);
    if (v.error) return json(res, 400, { error: v.error });
    await db.query(`insert into wip_rutas (modelo, ruta, usuario) values ($1, $2, $3)
      on conflict (modelo) do update set ruta = excluded.ruta, usuario = excluded.usuario, guardada = now()`, [v.model, JSON.stringify(v), me.nombre]);
    return json(res, 200, { guardada: true });
  }
  if (url.pathname === '/api/wip/flujo') {
    // solo lectura: la estructura se siembra al arrancar (server/semilla/flujo.json) y no se vuelve a cargar
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
    const { rows: [f] } = await db.query('select archivo, usuario, pasos, guardado_en from wip_flujo order by id desc limit 1');
    return json(res, 200, f ?? { pasos: [] });
  }
  if (url.pathname === '/api/wip/dias') {
    // HxH por día de un dueño visible (Comparativas y Hora por hora de un día anterior), entre dos fechas
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
    const [desde, hasta] = ['desde', 'hasta'].map((k) => url.searchParams.get(k) ?? '');
    if (![desde, hasta].every((x) => DAY.test(x))) return json(res, 400, { error: 'Fechas inválidas (AAAA-MM-DD)' });
    const { rows } = await db.query(`select dueno, hora, avance, terminadas, movimientos, en_proceso from wip_hxh_dias where ${VE(3)} and ($4::text is null or dueno = $4)
      and left(hora, 10) between $1 and $2 order by dueno, hora`, [desde, hasta, await visibles(me), url.searchParams.get('dueno')]);
    return json(res, 200, { dias: rows });
  }
  if (url.pathname === '/api/wip/hxh') {
    // movimientos agregados por hora (de su llegada; las salidas, a la hora del corte), estación de salida y de llegada y modelo
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
    const [desde, hasta] = ['desde', 'hasta'].map((k) => url.searchParams.get(k) ?? '');
    if (![desde, hasta].every((x) => /^\d{4}-\d{2}-\d{2} \d{2}$/.test(x))) return json(res, 400, { error: 'Rango inválido (AAAA-MM-DD HH)' });
    const { rows } = await db.query(`select desde, hacia, modelo, orden, hora, count(*)::int n from (select *, left(coalesce(nullif(llego, ''), corte), 13) hora from wip_hxh where ${VE(3)} and ($4::text is null or dueno = $4) and ($5::text is null or corte <= $5)) m
      where hora between $1 and $2 group by 1, 2, 3, 4, 5`, [desde, hasta, await visibles(me), url.searchParams.get('dueno'), url.searchParams.get('corte')]);
    return json(res, 200, { movimientos: rows });
  }
  if (url.pathname !== '/api/wip/cortes') return json(res, 404, { error: 'No encontrado' });
  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('id'));
    if (id) {
      // las piezas (seriales) solo cuando se piden (Dashboard); Historial e Histórico usan el resumen
      const { rows: [c] } = await db.query(`select resumen${url.searchParams.get('detalle') ? ', detalle, fin' : ''} from wip_cortes where id = $1 and ${VE(2)}`, [id, await visibles(me)]);
      return c ? json(res, 200, c) : json(res, 404, { error: 'Corte no encontrado' });
    }
    // bloqueadas = suma del resumen (para la tendencia del Histórico)
    const { rows } = await db.query(`select id, archivo, usuario, corte, piezas, terminadas, subida,
      (select coalesce(sum((r->>'bloqueadas')::int), 0) from jsonb_array_elements(resumen) r)::int bloqueadas, dueno from wip_cortes where ${VE(1)} order by corte desc, id desc limit 500`, [await visibles(me)]); // el más reciente por hora del corte, no de subida
    return json(res, 200, { cortes: rows });
  }
  if (req.method === 'POST') {
    const b = await body(req, 12 * 1024 * 1024), v = validateCorte(b); // un WIP total trae ~25 mil piezas (~4 MB)
    if (v.error) return json(res, 400, { error: v.error });
    // «Actualizar»: llegan solo las piezas que cambiaron contra el corte guardado del WIP anterior (`base`); aquí se arma completo.
    // 409 si esa base ya no tiene sus piezas o los conteos no cuadran: el equipo envía entonces el corte completo.
    if (b.base) {
      const q = b.quitar;
      if (typeof b.base.archivo !== 'string' || b.base.archivo.length > 300 || typeof b.base.corte !== 'string' || b.base.corte.length > 20 || !Array.isArray(q) || q.length > 50000 || !q.every((x) => typeof x === 'string' && x.length <= 60)
        || !Array.isArray(b.total) || !b.total.every((x) => Number.isInteger(x) && x >= 0)) return json(res, 400, { error: 'Actualización inválida' });
      const { rows: [base] } = await db.query(`select corte, detalle, fin from wip_cortes where dueno = $1 and archivo = $2 and left(corte, 16) = $3 and jsonb_array_length(detalle) > 0`, [me.usuario, b.base.archivo, b.base.corte.slice(0, 16)]);
      if (!base) return json(res, 409, { error: 'Sin base para actualizar' });
      Object.assign(v, aplicarCambios(base, v, q));
      if (v.detalle.length !== b.total[0] || v.fin.length !== b.total[1] || v.detalle.length + v.fin.length > 50000) return json(res, 409, { error: 'La base no cuadra' });
    }
    const { rows: [c] } = await db.query(`insert into wip_cortes (archivo, usuario, corte, piezas, terminadas, resumen, detalle, fin, dueno) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      on conflict (dueno, archivo, corte) do nothing returning id`, [v.archivo, me.nombre, v.corte, v.piezas, v.terminadas, JSON.stringify(v.resumen), JSON.stringify(v.detalle), JSON.stringify(v.fin), me.usuario]);
    if (!c) return json(res, 200, { id: null, repetido: true });
    // las pantallas con datos de esta cuenta se actualizan solas (en menos de 15 s)
    await db.query('update pantallas set actualizada = now() where coalesce(dueno, creador) = $1', [me.usuario]);
    // HxH: solo si es el corte más reciente, contra el anterior que aún tiene sus piezas. Luego se vacían las piezas de los anteriores
    // que no son el último de su turno (el resumen se queda).
    // shortcut: un corte más viejo que el último se guarda sin HxH; si se cargan desordenados, cargar en orden.
    // un corte más viejo que el último: datos antiguos. Se guarda su resumen (Hora por hora lo muestra como desfasado si se pide);
    // sus piezas no (se ven del archivo cargado, en WIP y Dashboard)
    // todo contra los cortes del mismo dueño: los de otro usuario no se tocan
    const { rows: [despues] } = await db.query('select max(corte) ultimo from wip_cortes where corte > $1 and dueno = $2', [v.corte, me.usuario]);
    if (despues.ultimo) {
      // solo si en su turno ya hay uno más nuevo: el último de un turno pasado se queda con sus piezas (Dashboard por fecha y turno)
      await db.query(`update wip_cortes x set detalle = '[]', fin = '[]' where id = $1 and ${HAY_OTRO_MAS_NUEVO}`, [c.id]);
      await sumarDias(me.usuario, v.corte, [], v.piezas);
      return json(res, 200, { id: c.id, repetido: false, movimientos: null, antiguo: despues.ultimo });
    }
    // solo contra cortes del mismo alcance (entre la mitad y el doble de piezas): un WIP de una orden no se compara con el total
    // ni le vacía sus piezas, y cada alcance conserva las de su último corte
    const n = v.detalle.length + v.fin.length, alcance = `id <> $2 and dueno = $4 and jsonb_array_length(detalle) > 0 and jsonb_array_length(detalle) + jsonb_array_length(fin) between $3 / 2 and $3 * 2`;
    const { rows: [ant] } = await db.query(`select corte, detalle, fin from wip_cortes where corte <= $1 and ${alcance} order by corte desc, id desc limit 1`, [v.corte, c.id, n, me.usuario]);
    let ms = ant ? movimientos([...ant.detalle, ...ant.fin], [...v.detalle, ...v.fin]) : [];
    if (ms.length > 0.5 * n) ms = []; // aun así casi todo «cambia»: no son comparables
    if (ms.length) await db.query(`insert into wip_hxh (corte, serial, modelo, orden, desde, hacia, llego, dueno) select $1, x.*, $3 from jsonb_to_recordset($2) x(serial text, modelo text, orden text, desde text, hacia text, llego text) on conflict do nothing`, [v.corte, JSON.stringify(ms), me.usuario]);
    await sumarDias(me.usuario, v.corte, ms, v.piezas);
    // de los anteriores del mismo alcance, se vacían las piezas de los que no son el último de su turno
    await db.query(`update wip_cortes x set detalle = '[]', fin = '[]' where corte <= $1 and ${alcance} and ${HAY_OTRO_MAS_NUEVO}`, [v.corte, c.id, n, me.usuario]);
    return json(res, 200, { id: c.id, repetido: false, movimientos: ant ? ms.length : null });
  }
  return json(res, 405, { error: 'Método no permitido' });
}

/** Intentos fallidos de entrar por IP: 5 en 15 min bloquean (en la base: valen tras reiniciar y entre instancias). */
const limited = async (ip) => (await db.query(`select count(*)::int n from intentos where ip = $1 and t > now() - interval '15 minutes'`, [ip])).rows[0].n >= 5;
const failed = async (ip) => { await db.query('insert into intentos (ip) values ($1)', [ip]); await db.query(`delete from intentos where t < now() - interval '1 day'`); };

async function account(req, res, path) {
  if (path === '/api/logout') {
    const s = verify(cookieOf(req, 'yc_sesion'), SECRET);
    if (s?.sid) await db.query('delete from sesiones where sid = $1', [s.sid]);
    res.setHeader('set-cookie', cookie('', 0)); return json(res, 200, {});
  }
  if (path === '/api/me') {
    const s = await current(req);
    return s ? json(res, 200, me(s)) : json(res, 401, { error: 'Sesión vencida' });
  }
  const b = await body(req);
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  if (await limited(ip)) return json(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
  let u;
  if (path === '/api/login/codigo') {
    // segundo paso: el ticket prueba que la contraseña ya fue correcta hace menos de 5 min
    const t = verify(b.ticket, SECRET);
    ({ rows: [u] } = t?.paso === 'mfa' ? await db.query('select id, nombre, activo, mfa, clave_vence < now() vencida from usuarios where id = $1', [t.uid]) : { rows: [] });
    if (!u?.activo || !u.mfa) return json(res, 401, { error: 'Vuelve a iniciar sesión' });
    if (!checkTotp(u.mfa, b.codigo)) { await failed(ip); return json(res, 401, { error: 'Código incorrecto' }); }
  } else {
    ({ rows: [u] } = await db.query('select id, nombre, clave, activo, mfa, clave_vence < now() vencida from usuarios where usuario = $1', [String(b.usuario ?? '').trim().toLowerCase()]));
    if (!u || !(await checkPassword(String(b.clave ?? ''), u.clave))) { await failed(ip); return json(res, 401, { error: NOPE }); }
    if (!u.activo) return json(res, 403, { error: 'Tu cuenta está desactivada. Habla con el administrador.' });
    if (u.vencida) return json(res, 403, { error: 'Tu contraseña temporal venció (dura 1 día). Pide una nueva al administrador.' });
    if (u.mfa) return json(res, 200, { paso: 'codigo', ticket: sign({ uid: u.id, paso: 'mfa' }, SECRET, Date.now(), 5 * 60e3) });
  }
  // pudo vencer entre la contraseña y el código
  if (u.vencida) return json(res, 403, { error: 'Tu contraseña temporal venció (dura 1 día). Pide una nueva al administrador.' });
  const sid = randomUUID(), token = sign({ uid: u.id, nombre: u.nombre, sid }, SECRET);
  await db.query(`delete from sesiones where vence < now()`);
  await db.query('update usuarios set ultimo_ingreso = now() where id = $1', [u.id]);
  await db.query(`insert into sesiones (sid, uid, vence, ip, agente) values ($1, $2, now() + make_interval(hours => $3), $4, $5)`, [sid, u.id, HOURS, ip, String(req.headers['user-agent'] ?? '').slice(0, 300)]);
  res.setHeader('set-cookie', cookie(token, HOURS * 3600));
  const s = await current({ headers: { cookie: `yc_sesion=${token}` } });
  return json(res, 200, me(s));
}

/** Diagnóstico sin secretos: ¿hay base y cómo está la cuenta principal? (abrir /api/salud en el navegador) */
async function health(res) {
  if (!db) return json(res, 200, { servidor: true, base: false, aviso: 'Falta DATABASE_URL en Render' });
  try {
    await ready;
    const { rows: [u] } = PRINCIPAL ? await db.query('select activo, admin from usuarios where usuario = $1', [PRINCIPAL]) : { rows: [] };
    const principal = !PRINCIPAL ? 'falta ADMIN_USER' : !u ? 'no existe' : u.activo && u.admin ? 'activa' : 'pendiente';
    return json(res, 200, { servidor: true, base: true, principal, sesionesFijas: !!process.env.SESSION_SECRET });
  } catch (e) {
    return json(res, 200, { servidor: true, base: false, aviso: avisoBase(e) });
  }
}
// 42501 al preparar la base: DATABASE_URL es un usuario limitado y falta MIGRATION_URL (o no es el dueño de las tablas)
const avisoBase = (e) => (e.code === '42501' ? 'Sin permiso para preparar las tablas: falta MIGRATION_URL (el usuario dueño) en Render, o regresa DATABASE_URL al dueño' : `No se pudo conectar a la base: ${e.code ?? 'error'}`);

/** Guarda una carga ya validada: resumen (upsert) + registro en el historial, en una transacción. Devuelve filas guardadas. */
async function store(v, dueno) {
    const col = (k) => v.filas.map((f) => f[k]);
    const sum = (k) => v.filas.reduce((t, f) => t + f[k], 0);
    const dias = col('fecha').sort();
    const c = await db.connect();
    try {
    await c.query('begin');
    // registro de la carga para el historial por sesión (primero: sus filas del resumen llevan su id)
    const { rows: [carga] } = await c.query(`insert into yield_cargas (sesion, usuario, archivo, filas, entradas, primer_pase, primera_falla, segundo_pase, desde, hasta, congruencia, dueno)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [v.sesion, v.usuario, v.archivo, v.filas.length, sum('entradas'), sum('primer_pase'), sum('primera_falla'), sum('segundo_pase'), dias[0], dias.at(-1), v.congruencia, dueno]);
    // la carga más reciente de un mismo día × modelo × estación reemplaza a la anterior
    const r = await c.query(`insert into yield_resumen (fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes, archivo, carga, dueno)
      select f, m, e, i, p, ff, sp, o, $9, $10, $11 from unnest($1::date[], $2::text[], $3::text[], $4::int[], $5::int[], $6::int[], $7::int[], $8::text[]) as t(f, m, e, i, p, ff, sp, o)
      on conflict (dueno, fecha, modelo, estacion) do update set entradas = excluded.entradas, primer_pase = excluded.primer_pase,
        primera_falla = excluded.primera_falla, segundo_pase = excluded.segundo_pase, ordenes = excluded.ordenes, archivo = excluded.archivo, carga = excluded.carga, guardado_en = now()`,
      [col('fecha'), col('modelo'), col('estacion'), col('entradas'), col('primer_pase'), col('primera_falla'), col('segundo_pase'), v.filas.map((f) => f.ordenes ?? null), v.archivo, carga.id, dueno]);
    // en el registro del servidor solo si algo no cuadra (2da falla no cuenta: los retests de otro día la descuadran)
    const mal = Object.entries(v.congruencia?.campos ?? {}).filter(([k, c]) => k !== 'segunda_falla' && c.mal).map(([k, c]) => `${k} ${c.mal}`);
    if (mal.length) console.log(`Congruencia ${v.archivo}: no cuadran ${mal.join(', ')} filas`);
    await c.query('commit');
    return r.rowCount;
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
}

/** La carga `id` con las filas del resumen que siguen siendo suyas (no las pisó otra carga): lo que va en un respaldo.
 * Filas guardadas antes de la columna `carga`: las de su rango y su archivo. */
async function snapshot(id) {
  const { rows: [carga] } = await db.query(`select id, archivo, usuario, dueno, to_char(desde, 'YYYY-MM-DD') desde, to_char(hasta, 'YYYY-MM-DD') hasta, guardado_en, congruencia
    from yield_cargas where id = $1`, [id]);
  if (!carga) return null;
  const { rows: filas } = await db.query(`select to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes
    from yield_resumen where (carga = $1 or (carga is null and fecha between $2 and $3 and archivo = $4)) order by fecha, modelo, estacion`, [carga.id, carga.desde, carga.hasta, carga.archivo]);
  return { tipo: 'yield-respaldo', v: 1, carga, filas: filas.map(({ ordenes, ...f }) => (ordenes ? { ...f, ordenes } : f)) };
}

const MAX_RESPALDOS = 20;
/** Respaldos del historial. Vencen a los 7 días (se purgan en cada consulta). Borrar una carga: solo administradores. */
async function backups(req, res, me, url) {
  await purge();
  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('id'));
    if (id) {
      const { rows: [r] } = await db.query('select datos from yield_respaldos where id = $1 and ($2 or usuario = $3)', [id, me.admin, me.usuario]);
      return r ? json(res, 200, r.datos) : json(res, 404, { error: 'El respaldo ya no existe (vencen a los 7 días)' });
    }
    const { rows } = await db.query(`select id, motivo, usuario, creado, vence, datos->'carga'->>'archivo' archivo, datos->'carga'->>'desde' desde,
      datos->'carga'->>'hasta' hasta, jsonb_array_length(datos->'filas') filas from yield_respaldos where $1 or usuario = $2 order by creado desc`, [me.admin, me.usuario]);
    return json(res, 200, { respaldos: rows });
  }
  const b = await body(req);
  const restore = async (d) => {
    const v = validate({ archivo: d?.carga?.archivo, filas: d?.filas, congruencia: d?.carga?.congruencia, sesion: me.sid, usuario: me.nombre });
    if (v.error) return json(res, 400, { error: `Respaldo inválido: ${v.error}` });
    return json(res, 200, { guardadas: await store(v, me.usuario) });
  };
  if (b.accion === 'cargar') return restore(b.datos); // un respaldo descargado antes
  if (b.accion === 'restaurar' && Number.isInteger(b.id)) {
    const { rows: [r] } = await db.query('select datos from yield_respaldos where id = $1 and ($2 or usuario = $3)', [b.id, me.admin, me.usuario]);
    return r ? restore(r.datos) : json(res, 404, { error: 'El respaldo ya no existe' });
  }
  if ((b.accion === 'crear' || b.accion === 'borrar') && Number.isInteger(b.carga)) {
    if (b.accion === 'borrar' && !me.admin) return json(res, 403, { error: 'Solo un administrador borra registros del historial' });
    // tope para no llenar la base (la cuenta demo es pública): los automáticos de un borrado no cuentan
    const { rows: [{ n }] } = await db.query(`select count(*)::int n from yield_respaldos where usuario = $1 and motivo = 'manual'`, [me.usuario]);
    if (b.accion === 'crear' && n >= MAX_RESPALDOS) return json(res, 429, { error: `Tienes ${MAX_RESPALDOS} respaldos manuales; se liberan al vencer (7 días).` });
    const d = await snapshot(b.carga), vis = await visibles(me);
    if (!d || (vis && !vis.includes(d.carga.dueno))) return json(res, 404, { error: 'Esa carga ya no existe' });
    const c = await db.connect();
    try {
      await c.query('begin');
      // al borrar, primero el respaldo automático: si algo falla no se pierde nada
      const { rows: [r] } = await c.query('insert into yield_respaldos (motivo, usuario, datos) values ($1, $2, $3) returning id, vence', [b.accion === 'borrar' ? 'borrado' : 'manual', me.usuario, d]);
      if (b.accion === 'borrar') {
        await c.query('delete from yield_resumen where (carga = $1 or (carga is null and fecha between $2 and $3 and archivo = $4))', [b.carga, d.carga.desde, d.carga.hasta, d.carga.archivo]);
        await c.query('delete from yield_cargas where id = $1', [b.carga]);
      }
      await c.query('commit');
      return json(res, 200, r);
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  }
  return json(res, 400, { error: 'Acción inválida' });
}

/** Acceso compartido: un usuario pide ver lo de otro; un administrador lo da o lo quita (también el lector o el dueño lo quitan). */
async function accesos(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query(`select dueno, lector, estado, creado from accesos where $1 or dueno = $2 or lector = $2 order by estado, creado desc`, [me.admin, me.usuario]);
    const { rows: usuarios } = await db.query('select usuario, nombre from usuarios where activo order by nombre');
    return json(res, 200, { accesos: rows, usuarios });
  }
  const b = await body(req), dueno = String(b.dueno ?? ''), lector = b.accion === 'pedir' ? me.usuario : String(b.lector ?? '');
  const { rows: [n] } = await db.query('select count(*)::int n from usuarios where usuario = any($1)', [[dueno, lector]]);
  if (!dueno || !lector || dueno === lector || n.n !== 2) return json(res, 400, { error: 'Cuentas inválidas' });
  if (b.accion === 'pedir') await db.query(`insert into accesos (dueno, lector) values ($1, $2) on conflict do nothing`, [dueno, lector]);
  else if (b.accion === 'dar') {
    if (!me.admin) return json(res, 403, { error: 'Solo un administrador da acceso' });
    await db.query(`insert into accesos (dueno, lector, estado) values ($1, $2, 'dado') on conflict (dueno, lector) do update set estado = 'dado'`, [dueno, lector]);
  } else if (b.accion === 'quitar') {
    if (!me.admin && me.usuario !== dueno && me.usuario !== lector) return json(res, 403, { error: 'Sin permiso' });
    await db.query('delete from accesos where dueno = $1 and lector = $2', [dueno, lector]);
  } else return json(res, 400, { error: 'Acción inválida' });
  return json(res, 200, {});
}

/** Sesiones activas: las propias (cada quien) o todas (administrador), con IP, navegador y última actividad; cerrar una la borra. */
async function sesionesApi(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query(`select x.sid, u.usuario, u.nombre, x.ip, x.agente, x.creada, x.ultimo, x.pantalla, x.sid = $3 actual from sesiones x join usuarios u on u.id = x.uid
      where x.vence > now() and ($1 or x.uid = $2) order by x.ultimo desc limit 300`, [me.admin, me.uid, me.sid]);
    return json(res, 200, { sesiones: rows });
  }
  const b = await body(req);
  if (b.accion === 'cerrar' && typeof b.sid === 'string') {
    const r = await db.query('delete from sesiones where sid = $1 and ($2 or uid = $3)', [b.sid, me.admin, me.uid]);
    return r.rowCount ? json(res, 200, {}) : json(res, 404, { error: 'Esa sesión ya no está' });
  }
  if (b.accion === 'cerrarOtras') { await db.query('delete from sesiones where uid = $1 and sid <> $2', [me.uid, me.sid]); return json(res, 200, {}); }
  return json(res, 400, { error: 'Acción inválida' });
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const ZONAS = new Set(Intl.supportedValuesOf('timeZone'));
const ajuste = async (clave) => (await db.query('select valor from ajustes where clave = $1', [clave])).rows[0]?.valor ?? null;
const latidoRobot = () => ajuste('robot_latido');
// Vista en vivo: una a la vez, solo administradores. Los cuadros (pueden traer datos internos) y las órdenes viven en memoria, nunca en la base.
// shortcut: memoria de un solo proceso; con varias instancias del servidor, pasarlo a la base o a una cola
let vivo = null;
const jpeg = (x) => typeof x === 'string' && x.length < 2.5e6 && x.startsWith('/9j/') && /^[A-Za-z0-9+/]+=*$/.test(x);
// se cierra sola si nadie la mira en 60 s o a los 30 min
const vivoVencida = () => vivo && !vivo.fin && (Date.now() - vivo.visto > 60e3 || Date.now() - vivo.desde > 30 * 60e3);
const vivoPublico = () => vivo && { url: vivo.url, sesion: vivo.sesion, por: vivo.por, desde: vivo.desde, hace: vivo.recibido ? Date.now() - vivo.recibido : null, cerrar: vivo.cerrar, fin: vivo.fin, error: vivo.error,
  cuadro: vivo.cuadro, pagina: vivo.pagina, titulo: vivo.titulo, grabados: vivo.grabados };

/** Panel (administrador): GET el estado y el último cuadro; POST abrir (dirección y si entra con sesión), orden (clic, texto, tecla…) o cerrar. */
async function robotVivo(req, res, me) {
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador usa la vista en vivo' });
  if (req.method === 'GET') { if (vivo && !vivo.fin) vivo.visto = Date.now(); return json(res, 200, { vivo: vivoPublico() }); }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req), abierta = vivo && !vivo.fin;
  if (b.accion === 'abrir') {
    if (abierta) return json(res, 409, { error: `Ya hay una vista abierta por ${vivo.por}: ciérrala primero` });
    let dir = '';
    try { if (b.url || !b.sesion) dir = urlWeb(String(b.url ?? '').trim()); } catch (x) { return json(res, 400, { error: /Sin usuario/.test(x.message) ? x.message : 'Escribe una dirección completa que empiece con http:// o https://' }); }
    vivo = { id: randomUUID(), url: dir, sesion: !!b.sesion, por: me.usuario, desde: Date.now(), visto: Date.now(), recibido: 0, cerrar: false, fin: false, error: null, cuadro: null, pagina: '', titulo: '', grabados: [], ordenes: [] };
    await db.query('insert into robot_auditoria (usuario, accion, detalle) values ($1, $2, $3)', [me.usuario, 'abrir vista en vivo', JSON.stringify({ url: dir.split('?')[0], sesion: !!b.sesion })]);
    return json(res, 200, {});
  }
  if (!abierta) return json(res, 409, { error: 'No hay una vista abierta' });
  if (b.accion === 'cerrar') {
    vivo.cerrar = true;
    if (Date.now() - (vivo.recibido || vivo.desde) > 15e3) Object.assign(vivo, { fin: true, cuadro: null }); // el robot no la atiende: se cierra aquí
    await db.query('insert into robot_auditoria (usuario, accion, detalle) values ($1, $2, $3)', [me.usuario, 'cerrar vista en vivo', JSON.stringify({ pasos: vivo.grabados.length })]);
    return json(res, 200, {});
  }
  const o = b.accion === 'orden' && ordenVivo(b.orden);
  if (!o) return json(res, 400, { error: 'Orden inválida' });
  if (vivo.ordenes.length < 50) vivo.ordenes.push(o);
  return json(res, 200, {});
}
const guardarAjuste = (clave, valor, usuario) => db.query(`insert into ajustes (clave, valor, usuario) values ($1, $2, $3)
  on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`, [clave, JSON.stringify(valor), usuario]);
/** Las tareas con su estado (corriendo, en espera, pausada, con falla o fuera de horario y por qué), su último éxito y falla y la próxima corrida. */
async function tareasRobot(areas) {
  const [{ rows }, lat] = await Promise.all([db.query(`select t.id, t.nombre, t.tipo, t.area, to_char(t.desde, 'HH24:MI') desde, to_char(t.hasta, 'HH24:MI') hasta, t.cada_min, t.dias, t.zona,
    t.reintentos, t.pasos, t.activa, t.pedida, (select max(inicio) from robot_corridas c where c.tarea = t.id) ultima,
    (select max(inicio) from robot_corridas c where c.tarea = t.id and estado = 'ok') ultimo_ok, (select max(inicio) from robot_corridas c where c.tarea = t.id and estado = 'error') ultimo_error
    from robot_tareas t where $1::text[] is null or t.area = any($1) order by t.id`, [areas]), latidoRobot()]);
  const vivo = lat && Date.now() - Date.parse(lat.visto) < 150e3, ahora = new Date();
  return rows.map((t) => {
    const m = motivo(t, ahora), falla = t.ultimo_error && (!t.ultimo_ok || t.ultimo_error > t.ultimo_ok);
    const estado = vivo && lat.corriendo === t.id ? 'running' : !t.activa ? 'paused' : falla ? 'failed' : m ? 'skipped' : 'idle';
    return { ...t, estado, motivo: m, proxima: proxima(t, ahora)?.toISOString() ?? null };
  });
}

/** Robot (panel): el administrador ve y cambia todo; el estándar ve solo las tareas de sus áreas, sin horario, vínculo ni detalle interno. */
async function robot(req, res, me, url) {
  const areas = me.admin ? null : me.areas ?? [];
  if (req.method === 'GET') {
    // movimientos con filtros y paginación en el servidor (50 por página)
    const q = url.searchParams, f = { desde: q.get('desde') || null, hasta: q.get('hasta') || null, tarea: Number(q.get('tarea')) || null, estado: ['ok', 'error'].includes(q.get('estado')) ? q.get('estado') : null };
    const pagina = Math.max(0, Number(q.get('pagina')) || 0);
    const [tareas, c, a] = await Promise.all([tareasRobot(areas),
      db.query(`select c.id, c.tarea, c.nombre, c.inicio, c.fin, c.estado, c.intentos, c.pasos, c.archivo, c.bytes, c.sha256, c.encabezados${me.admin ? ', c.detalle, c.cuenta, c.url, c.captura' : ''},
        count(*) over () total from robot_corridas c left join robot_tareas t on t.id = c.tarea
        where ($1::text[] is null or t.area = any($1)) and ($2::date is null or c.inicio >= $2::date) and ($3::date is null or c.inicio < $3::date + 1)
        and ($4::int is null or c.tarea = $4) and ($5::text is null or c.estado = $5) order by c.inicio desc limit 50 offset $6`, [areas, f.desde, f.hasta, f.tarea, f.estado, pagina * 50]),
      me.admin ? db.query(`select id, usuario, accion, detalle, creado from robot_auditoria where ($1::date is null or creado >= $1::date) and ($2::date is null or creado < $2::date + 1)
        order by creado desc limit 200`, [f.desde, f.hasta]) : { rows: [] }]);
    const corridas = c.rows.map(({ total, ...x }) => x), total = Number(c.rows[0]?.total ?? 0);
    if (!me.admin) {
      // el estándar no ve la configuración de rangos ni el motivo interno de las fallas
      const visibles = tareas.map(({ id, nombre, tipo, area, activa, estado, ultimo_ok, ultimo_error, proxima }) => ({ id, nombre, tipo, area, activa, estado, ultimo_ok, ultimo_error, proxima }));
      return json(res, 200, { tareas: visibles, corridas, total, pagina });
    }
    return json(res, 200, { tareas, corridas, total, pagina, auditoria: a.rows, sesion: await ajuste('robot_login'), vinculo: me.admin ? vinculoPublico(await ajuste('robot_vinculo')) : undefined });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador cambia el robot' });
  const b = await body(req, 64 * 1024);
  const auditar = (accion, detalle) => db.query('insert into robot_auditoria (usuario, accion, detalle) values ($1, $2, $3)', [me.usuario, accion, JSON.stringify(detalle)]);
  if (b.accion === 'tarea') {
    const t = b.tarea ?? {}, nombre = String(t.nombre ?? '').trim().slice(0, 80), cada = Number(t.cada_min), rein = Number(t.reintentos ?? 2), id = t.id === undefined ? null : Number(t.id);
    const dias = Array.isArray(t.dias) ? [...new Set(t.dias.map(Number))].sort() : [], zona = t.zona || 'America/Mexico_City';
    if (!nombre || !['descarga', 'carga'].includes(t.tipo) || !HORA.test(t.desde) || !HORA.test(t.hasta) || !Number.isInteger(cada) || cada < 5 || cada > 1440
      || !dias.length || !dias.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) || !ZONAS.has(zona) || !AREAS.includes(t.area) || !Number.isInteger(rein) || rein < 0 || rein > 5
      || (id !== null && !Number.isInteger(id)))
      return json(res, 400, { error: 'Tarea inválida: nombre, tipo, área, desde y hasta (HH:MM), al menos un día, zona horaria, cada cuántos minutos (5 a 1440) y reintentos (0 a 5)' });
    let pasos;
    try { pasos = limpiarPasos(t.pasos ?? []); } catch (e) { return json(res, 400, { error: e.message }); }
    const v = [nombre, t.tipo, t.desde, t.hasta, cada, t.activa !== false, dias, zona, t.area, rein, JSON.stringify(pasos)];
    const r = id !== null ? await db.query('update robot_tareas set nombre = $1, tipo = $2, desde = $3, hasta = $4, cada_min = $5, activa = $6, dias = $7, zona = $8, area = $9, reintentos = $10, pasos = $11 where id = $12 returning id', [...v, id])
      : await db.query('insert into robot_tareas (nombre, tipo, desde, hasta, cada_min, activa, dias, zona, area, reintentos, pasos) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id', v);
    if (!r.rowCount) return json(res, 404, { error: 'Esa tarea ya no está' });
    await auditar(id !== null ? 'editar tarea' : 'crear tarea', { id: r.rows[0].id, nombre, tipo: t.tipo, area: t.area, desde: t.desde, hasta: t.hasta, cada_min: cada, dias, zona, reintentos: rein, activa: t.activa !== false, pasos: pasos.length });
    // solapamiento: no se bloquea (el robot corre una a la vez), pero se avisa
    const { rows: choca } = await db.query(`select nombre from robot_tareas where id <> $1 and activa and tipo = $2 and dias && $3::int[]
      and (case when desde <= hasta then (desde, hasta) overlaps ($4::time, $5::time) else true end)`, [r.rows[0].id, t.tipo, dias, t.desde, t.hasta]);
    return json(res, 200, { aviso: choca.length ? `Se cruza en horario con: ${choca.map((x) => x.nombre).join(', ')}. El robot las corre una tras otra.` : undefined });
  }
  if (['borrar', 'ahora', 'pausar', 'reanudar'].includes(b.accion)) {
    const id = Number(b.id);
    if (!Number.isInteger(id)) return json(res, 400, { error: 'Tarea inválida' });
    const sql = { borrar: 'delete from robot_tareas where id = $1 returning nombre', ahora: 'update robot_tareas set pedida = now() where id = $1 returning nombre',
      pausar: 'update robot_tareas set activa = false where id = $1 returning nombre', reanudar: 'update robot_tareas set activa = true where id = $1 returning nombre' }[b.accion];
    const r = await db.query(sql, [id]);
    if (!r.rowCount) return json(res, 404, { error: 'Esa tarea ya no está' });
    await auditar({ borrar: 'borrar tarea', ahora: 'correr ahora', pausar: 'pausar tarea', reanudar: 'reanudar tarea' }[b.accion], { id, nombre: r.rows[0].nombre });
    return json(res, 200, {});
  }
  if (b.accion === 'sesion') {
    let entrar, salir;
    try { entrar = limpiarPasos(b.entrar ?? []); salir = limpiarPasos(b.salir ?? []); } catch (x) { return json(res, 400, { error: x.message }); }
    await guardarAjuste('robot_login', { entrar, salir }, me.usuario);
    await auditar('cambiar pasos de sesión', { entrar: entrar.length, salir: salir.length });
    return json(res, 200, {});
  }
  if (b.accion === 'aprobar') {
    const { rowCount } = await db.query(`update ajustes set valor = valor || '{"aprobado": true}', usuario = $1, guardado = now() where clave = 'robot_vinculo'`, [me.usuario]);
    if (!rowCount) return json(res, 409, { error: 'No hay un robot por aprobar' });
    await auditar('aprobar robot', {});
    return json(res, 200, {});
  }
  if (b.accion === 'desvincular') {
    await db.query("delete from ajustes where clave = 'robot_vinculo'");
    await auditar('desvincular robot', {});
    return json(res, 200, {});
  }

  return json(res, 400, { error: 'Acción inválida' });
}

/** Salud del robot: el administrador ve todo; el estándar, solo el estado y el conteo de tareas. */
async function saludRobot(res, me) {
  let tareas = [], lat = null, dbOk = 'ok';
  try { [tareas, lat] = await Promise.all([tareasRobot(me.admin ? null : me.areas ?? []), latidoRobot()]); } catch { dbOk = 'error'; }
  const vivo = lat && Date.now() - Date.parse(lat.visto) < 150e3;
  const scheduler = { state: vivo ? 'running' : 'stopped', jobs: { active: tareas.filter((t) => t.activa).length, paused: tareas.filter((t) => !t.activa).length, failed: tareas.filter((t) => t.estado === 'failed').length } };
  const status = dbOk === 'ok' && vivo ? 'ok' : 'degraded';
  if (!me.admin) return json(res, 200, { status, scheduler });
  return json(res, 200, { status, scheduler: { ...scheduler, uptimeSeconds: vivo ? Math.round((Date.now() - Date.parse(lat.inicio)) / 1000) : 0, db: dbOk, lastSeen: lat?.visto ?? null },
    jobs: tareas.map((t) => ({ name: t.nombre, state: t.estado, lastRun: t.ultima, lastResult: t.ultima ? (+t.ultima === +t.ultimo_ok ? 'success' : 'failed') : null, nextRun: t.proxima })),
    browser: lat ? { playwrightVersion: lat.playwright, chromiumAvailable: !!lat.chromium } : null });
}

/** El robot y la vista en vivo (ya con el token revisado). GET: si hay una por abrir, con los pasos de sesión.
 * POST: un cuadro (y lo grabado) a cambio de las órdenes pendientes, o el fin. */
async function robotWorkerVivo(req, res) {
  if (vivoVencida()) vivo.cerrar = true;
  if (req.method === 'GET') {
    // a un solo robot: otro la toma solo si el primero dejó de mandar cuadros 15 s
    if (!vivo || vivo.fin || vivo.cerrar || Date.now() - (vivo.recibido || vivo.tomada || 0) < 15e3) return json(res, 200, { vivo: null });
    vivo.tomada = Date.now();
    return json(res, 200, { vivo: { id: vivo.id, url: vivo.url, sesion: vivo.sesion }, sesion: await ajuste('robot_login') });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req, 3 * 1024 * 1024), txt = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
  // un robot con una vista ya cerrada no alimenta la nueva
  if (!vivo || vivo.fin || b.id !== vivo.id) return json(res, 200, { ordenes: [], cerrar: true });
  if (b.fin) { Object.assign(vivo, { fin: true, cerrar: true, cuadro: null, error: txt(b.error, 500) || null }); return json(res, 200, {}); }
  if (jpeg(b.cuadro)) Object.assign(vivo, { cuadro: b.cuadro, recibido: Date.now(), pagina: txt(b.url, 300).split('?')[0], titulo: txt(b.titulo, 120) });
  try { vivo.grabados = limpiarPasos(b.grabados ?? []); } catch { /* se queda lo último válido */ }
  return json(res, 200, { ordenes: vivo.ordenes.splice(0), cerrar: vivo.cerrar });
}

const vinculoPublico = (v) => v && { desde: v.desde, ip: v.ip, aprobado: !!v.aprobado };
/** Vínculo del robot (sin variables de entorno): el primer robot que lo pide recibe un token al azar; se guarda solo su huella.
 * No entra hasta que un administrador lo aprueba en Robot (con su fecha e IP). Mientras haya uno, nadie más se vincula. */
async function robotVincular(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (await ajuste('robot_vinculo')) return json(res, 409, { error: 'Ya hay un robot vinculado: desvincúlalo en Line Control → Robot' });
  const token = randomBytes(32).toString('base64url');
  await guardarAjuste('robot_vinculo', { huella: huella(token).toString('hex'), desde: new Date().toISOString(), aprobado: false,
    // la última IP de x-forwarded-for la pone el proxy de Render; la primera la puede escribir el cliente
    ip: String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',').pop().trim().slice(0, 45) }, 'robot');
  return json(res, 200, { token });
}

/** El robot de la laptop: entra con el token de su vínculo (no con una cuenta). GET: tareas y pasos de sesión; POST: un latido o una corrida. */
async function robotWorker(req, res, enVivo) {
  const v = await ajuste('robot_vinculo'), dado = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  if (!v?.huella || !dado || !timingSafeEqual(huella(dado), Buffer.from(v.huella, 'hex'))) return json(res, 401, { error: 'Robot sin vincular' });
  if (!v.aprobado) return json(res, 403, { error: 'Robot vinculado sin aprobar: apruébalo en Line Control → Robot' });
  if (enVivo) return robotWorkerVivo(req, res);
  if (req.method === 'GET') {
    const [x, k] = await Promise.all([db.query(`select t.id, t.nombre, t.tipo, to_char(t.desde, 'HH24:MI') desde, to_char(t.hasta, 'HH24:MI') hasta, t.cada_min, t.dias, t.zona, t.reintentos,
      t.pasos, t.activa, t.pedida, (select max(inicio) from robot_corridas c where c.tarea = t.id) ultima from robot_tareas t`), ajuste('robot_login')]);
    return json(res, 200, { tareas: x.rows, sesion: k });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req, 256 * 1024), txt = (x, n) => (typeof x === 'string' ? x.slice(0, n) : null);
  if (b.latido) {
    const l = b.latido, valor = { visto: new Date().toISOString(), inicio: Number.isNaN(Date.parse(l.inicio)) ? new Date().toISOString() : l.inicio,
      playwright: txt(l.playwright, 20), chromium: !!l.chromium, corriendo: Number.isInteger(l.corriendo) ? l.corriendo : null };
    await guardarAjuste('robot_latido', valor, 'robot');
    return json(res, 200, {});
  }
  const id = Number(b.tarea);
  if (!Number.isInteger(id) || !['ok', 'error'].includes(b.estado) || Number.isNaN(Date.parse(b.inicio))) return json(res, 400, { error: 'Corrida inválida' });
  const { rows: [tarea] } = await db.query('update robot_tareas set pedida = null where id = $1 returning nombre', [id]);
  if (!tarea) return json(res, 404, { error: 'Esa tarea ya no está' });
  // solo la forma de lo que viene: pasos (nombre, ok, ms) y encabezados (columnas y tipos, sin valores)
  const pasos = (Array.isArray(b.pasos) ? b.pasos : []).slice(0, 50).map((p) => ({ paso: txt(p?.paso, 20) ?? '?', ok: !!p?.ok, ms: Number.isSafeInteger(p?.ms) ? p.ms : 0 }));
  const enc = b.encabezados && Array.isArray(b.encabezados.columnas) ? { filas: Number.isSafeInteger(b.encabezados.filas) ? b.encabezados.filas : null,
    columnas: b.encabezados.columnas.slice(0, 200).map((c) => ({ nombre: txt(c?.nombre, 100) ?? '', tipo: ['número', 'fecha', 'texto', 'vacía'].includes(c?.tipo) ? c.tipo : 'texto' })) } : null;
  await db.query(`insert into robot_corridas (tarea, nombre, inicio, estado, detalle, archivo, bytes, sha256, intentos, pasos, cuenta, url, captura, encabezados)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [id, tarea.nombre, b.inicio, b.estado, txt(b.detalle, 2000) ?? '', txt(b.archivo, 255), Number.isSafeInteger(b.bytes) ? b.bytes : null, txt(b.sha256, 64),
      Number.isInteger(b.intentos) && b.intentos > 0 ? b.intentos : 1, JSON.stringify(pasos), txt(b.cuenta, 120), txt(b.url, 500), txt(b.captura, 120), enc && JSON.stringify(enc)]);
  return json(res, 200, {});
}

const VISTAS_PANTALLA = ['piso', 'dashboard', 'horas', 'reproducir', 'graficos', 'comparativas'];
const MAX_PANTALLAS = 8; // cada una pregunta cada 15 s y recarga sus datos al cambiar: con más, conviene pasar a un aviso por WebSocket
const SOLO_PANTALLA = ['/api/wip/cortes', '/api/wip/hxh', '/api/wip/dias', '/api/wip/flujo', '/api/wip/rutas'];
const huella = (k) => createHash('sha256').update(k).digest();

/** Enlace sin inicio de sesión: la llave del enlace (solo se guarda su huella) abre una sesión de solo lectura de 30 días para esa pantalla. */
async function entrarPantalla(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req), ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  if (await limited(ip)) return json(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
  // k: la llave de la TV; q: la del QR (celular, 12 h)
  const nombre = typeof b.nombre === 'string' ? b.nombre.toLowerCase() : '', q = typeof b.q === 'string' ? b.q : '', k = q || (typeof b.k === 'string' ? b.k : '');
  const { rows: [p] } = /^[a-z0-9-]{1,60}$/.test(nombre) && k.length >= 30 ? await db.query(`select p.nombre, p.clave, p.qr, p.qr_k, u.id uid from pantallas p join usuarios u on u.usuario = coalesce(p.dueno, p.creador) and u.activo and (u.admin or 'wip' = any(u.areas)) where p.nombre = $1`, [nombre]) : { rows: [] };
  const ok = q ? p?.qr === 'enlace' && p.qr_k && timingSafeEqual(huella(p.qr_k), huella(k)) : p?.clave && timingSafeEqual(Buffer.from(p.clave, 'hex'), huella(k));
  if (!ok) { await failed(ip); return json(res, 401, { error: q ? 'QR inválido o regenerado: escanea el de la pantalla otra vez' : 'Enlace inválido o regenerado: pide uno nuevo' }); }
  const sid = randomUUID(), horas = q ? 12 : 30 * 24;
  await db.query(`insert into sesiones (sid, uid, vence, ip, agente, pantalla, qr) values ($1, $2, now() + make_interval(hours => $3), $4, $5, $6, $7)`, [sid, p.uid, horas, ip, String(req.headers['user-agent'] ?? '').slice(0, 300), p.nombre, !!q]);
  res.setHeader('set-cookie', cookie(sign({ uid: p.uid, nombre: `Pantalla ${p.nombre}`, sid }, SECRET, Date.now(), horas * 36e5), horas * 3600, 'yc_pantalla'));
  return json(res, 200, { nombre: p.nombre });
}
/** Pantallas de piso (en pruebas): la pantalla abre /pantalla/<nombre> con una cuenta y pregunta cada 15 s qué mostrar (y avisa que
 * sigue viva); el administrador elige la vista, de qué usuario y un mensaje. */
async function pantallas(req, res, me, url) {
  // cada cuenta maneja las pantallas que creó (con sus datos); el administrador, todas
  const mias = (alias = '') => `($1 or ${alias}creador = $2)`;
  if (req.method === 'GET') {
    const nombre = url.searchParams.get('nombre')?.toLowerCase();
    if (nombre !== undefined && !/^[a-z0-9-]{1,60}$/.test(nombre)) return json(res, 400, { error: 'Nombre de pantalla inválido' });
    if (nombre) {
      // la pantalla misma (o quien la maneja) pregunta qué mostrar; avisa que sigue en línea
      if (!me.pantalla && !(await db.query(`select 1 from pantallas where nombre = $3 and ${mias()}`, [me.admin, me.usuario, nombre])).rowCount) return json(res, 404, { error: 'Pantalla no encontrada' });
      // un celular (QR) o la vista previa de quien la maneja no marcan la TV como en línea
      const { rows: [p] } = await db.query(`update pantallas set visto = case when $2 then visto else now() end where nombre = $1
        returning nombre, vista, dueno, etapa, filtros, meta, rango_min, rango_max, repetir, mensaje, actualizada, qr, case when qr = 'enlace' then qr_k end qr_k`, [nombre, !!me.qr || !me.pantalla]);
      return p ? json(res, 200, p) : json(res, 404, { error: 'Pantalla no encontrada' });
    }
    const { rows } = await db.query(`select nombre, vista, dueno, etapa, filtros, meta, rango_min, rango_max, repetir, mensaje, por, creador, actualizada, visto, visto > now() - interval '1 minute' en_linea, clave is not null enlace, qr
      from pantallas where ${mias()} order by nombre`, [me.admin, me.usuario]);
    return json(res, 200, { pantallas: rows, maximo: MAX_PANTALLAS });
  }
  if (!me.areas?.includes('wip')) return json(res, 403, { error: 'Las pantallas muestran el WIP: tu cuenta no tiene esa área' }); // si no, el enlace saltaría el permiso
  const b = await body(req), nombre = typeof b.nombre === 'string' ? b.nombre.trim().toLowerCase() : '';
  if (!/^[a-z0-9-]{1,60}$/.test(nombre)) return json(res, 400, { error: 'Nombre de pantalla: letras, números y guiones (máx. 60)' });
  const { rows: [ya] } = await db.query('select creador from pantallas where nombre = $1', [nombre]);
  if (ya && !me.admin && ya.creador !== me.usuario) return json(res, 403, { error: 'Esa pantalla es de otra cuenta' });
  if (b.accion === 'quitar') {
    // eliminar también desconecta la TV (su sesión de pantalla)
    await db.query('delete from sesiones where pantalla = $1', [nombre]); await db.query('delete from pantallas where nombre = $1', [nombre]); return json(res, 200, {});
  }
  if (!ya) {
    if (b.accion !== 'crear') return json(res, 404, { error: 'Pantalla no encontrada' });
    const { rows: [{ n }] } = await db.query('select count(*)::int n from pantallas');
    if (n >= MAX_PANTALLAS) return json(res, 400, { error: `Máximo ${MAX_PANTALLAS} pantallas: elimina una para crear otra` });
    await db.query(`insert into pantallas (nombre, creador, dueno, por) values ($1, $2, $2, $3)`, [nombre, me.usuario, me.nombre]);
    return json(res, 200, {});
  }
  if (b.accion === 'crear') return json(res, 400, { error: 'Ya hay una pantalla con ese nombre' });
  if (b.accion === 'actualizar') { await db.query('update pantallas set actualizada = now() where nombre = $1', [nombre]); return json(res, 200, {}); }
  if (b.accion === 'enlace') {
    // llave nueva: la anterior deja de servir y la TV conectada con ella se desconecta; solo se guarda su huella
    const k = randomBytes(24).toString('base64url');
    await db.query('update pantallas set clave = $2 where nombre = $1', [nombre, huella(k).toString('hex')]);
    await db.query('delete from sesiones where pantalla = $1 and not coalesce(qr, false)', [nombre]); // los celulares del QR siguen
    return json(res, 200, { k });
  }
  if (b.accion === 'qr') {
    // QR en la TV: sin QR, enlace (clave propia; «nuevo» la cambia) o cuenta. Cambiar o quitar la clave desconecta los celulares
    const modo = ['enlace', 'cuenta'].includes(b.modo) ? b.modo : null, nueva = modo === 'enlace' && (b.nuevo || !(await db.query('select qr_k from pantallas where nombre = $1', [nombre])).rows[0]?.qr_k);
    if (modo !== 'enlace' || nueva) await db.query('delete from sesiones where pantalla = $1 and qr', [nombre]);
    await db.query(`update pantallas set qr = $2, qr_k = case when $3 then $4 when $2 = 'enlace' then qr_k end, actualizada = now() where nombre = $1`, [nombre, modo, !!nueva, randomBytes(24).toString('base64url')]);
    return json(res, 200, {});
  }
  if (!VISTAS_PANTALLA.includes(b.vista)) return json(res, 400, { error: 'Vista inválida' });
  // los datos: los propios; el administrador puede elegir los de cualquier cuenta
  const dueno = typeof b.dueno === 'string' && b.dueno && me.admin ? b.dueno.slice(0, 80) : me.usuario;
  // filtros de Piso: solo listas de textos cortos (máx. 50 por campo); lo demás se ignora
  const lista = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'string' && v).slice(0, 50).map((v) => v.slice(0, 120)) : []);
  const f = b.filtros && typeof b.filtros === 'object' ? { model: lista(b.filtros.model), mo: lista(b.filtros.mo), station: lista(b.filtros.station) } : null;
  // rango: los dos o ninguno, y el mínimo abajo del máximo
  const num = (x) => (Number.isInteger(x) && x > 0 && x <= 1e5 ? x : null), rmin = num(b.min), rmax = num(b.max), rango = rmin !== null && rmax !== null && rmin < rmax;
  await db.query(`update pantallas set vista = $2, dueno = $3, mensaje = $4, etapa = $5, por = $6, filtros = $7, meta = $8, rango_min = $9, rango_max = $10, repetir = $11, actualizada = now() where nombre = $1`,
    [nombre, b.vista, dueno, typeof b.mensaje === 'string' ? b.mensaje.trim().slice(0, 300) : '', typeof b.etapa === 'string' && b.etapa ? b.etapa.slice(0, 120) : null, me.nombre, f && (f.model.length || f.mo.length || f.station.length) ? JSON.stringify(f) : null, Number.isInteger(b.meta) && b.meta > 0 && b.meta <= 1e5 ? b.meta : null, rango ? rmin : null, rango ? rmax : null, b.vista === 'reproducir' && Number.isInteger(b.repetir) && b.repetir > 0 && b.repetir <= 1440 ? b.repetir : null]);
  return json(res, 200, {});
}

const RECORDATORIO = { activo: true, minutos: 60 };
/** Chat «Línea»: GET ?desde=<id> trae lo nuevo (los últimos 50 si desde=0); POST { texto } publica. La app pregunta cada 5 s. */
async function chat(req, res, me, url) {
  if (req.method === 'GET') {
    const desde = Math.max(0, Number(url.searchParams.get('desde')) || 0);
    const { rows } = await db.query(`select * from (select id, usuario, nombre, texto, creado from chat where id > $1 and creado > now() - interval '30 days' order by id desc limit 50) x order by id`, [desde]);
    return json(res, 200, { mensajes: rows });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req), texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 500) : '';
  if (!texto) return json(res, 400, { error: 'Escribe un mensaje' });
  await db.query(`delete from chat where creado < now() - interval '30 days'`);
  const { rows: [m] } = await db.query(`insert into chat (usuario, nombre, texto) select usuario, coalesce(nullif(nombre, ''), usuario), $2 from usuarios where usuario = $1 returning id, usuario, nombre, texto, creado`, [me.usuario, texto]);
  return json(res, 200, m);
}

/** Campana y recordatorio: avisos abiertos que la cuenta no ha vaciado, el ajuste del recordatorio y su último WIP cargado.
 * Administrador: programa y cierra avisos y cambia el recordatorio. */
async function avisos(req, res, me) {
  if (req.method === 'GET') {
    const todos = me.admin && new URL(req.url, 'http://x').searchParams.has('todos'); // Cuentas: el administrador ve todos aunque haya vaciado su campana
    const [{ rows: av }, { rows: [aj] }, { rows: [u] }, { rows: resp }] = await Promise.all([
      db.query(`select a.id, a.tipo, a.texto, a.para, a.autor, a.creado from avisos a, usuarios u where u.usuario = $1 and a.cerrado is null and (a.tipo <> 'aviso' or a.para > now())
        and ($2 or a.creado > coalesce(u.avisos_limpios, '-infinity')) order by a.creado desc limit 20`, [me.usuario, todos]),
      db.query(`select valor from ajustes where clave = 'recordatorio'`),
      db.query('select max(subida) ultimo from wip_cortes where dueno = $1', [me.usuario]),
      // buzón: respuestas a sus comentarios de los últimos 30 días
      db.query(`select id, texto, respuesta, respondido, estado from comentarios where usuario = $1 and respondido > now() - interval '30 days' order by respondido desc limit 10`, [me.usuario]),
    ]);
    return json(res, 200, { avisos: av, recordatorio: { ...RECORDATORIO, ...aj?.valor }, ultimo: u.ultimo, respuestas: resp });
  }
  const b = await body(req);
  if (b.accion === 'limpiar') { await db.query('update usuarios set avisos_limpios = now() where usuario = $1', [me.usuario]); return json(res, 200, {}); }
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  if (b.accion === 'recordatorio') {
    if (typeof b.activo !== 'boolean' || !Number.isInteger(b.minutos) || b.minutos < 15 || b.minutos > 480) return json(res, 400, { error: 'Minutos entre 15 y 480' });
    await db.query(`insert into ajustes (clave, valor, usuario) values ('recordatorio', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`,
      [{ activo: b.activo, minutos: b.minutos }, me.usuario]);
    return json(res, 200, {});
  }
  if (b.accion === 'metas') {
    const wip = b.wip ?? 0;
    if (typeof b.fpy !== 'number' || !(b.fpy >= 50 && b.fpy <= 100) || !Number.isInteger(b.min) || b.min < 1 || b.min > 1000 || !Number.isInteger(wip) || wip < 0 || wip > 1e6) return json(res, 400, { error: 'Meta FPY entre 50 y 100 %, mínimo de entradas entre 1 y 1000 y tope de WIP de 0 (sin tope) a 1,000,000' });
    const v = { fpy: Math.round(b.fpy * 10) / 10, min: b.min, wip };
    await db.query(`insert into ajustes (clave, valor, usuario) values ('metas', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`, [v, me.usuario]);
    Object.assign(METAS, v); console.log(`Metas por ${me.usuario}:`, v);
    return json(res, 200, v);
  }
  if (b.accion === 'vaciado') {
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 500) : '', para = Date.parse(b.para);
    if (!texto || !Number.isFinite(para)) return json(res, 400, { error: 'Falta el texto o la fecha del vaciado' });
    const { rows: [a] } = await db.query(`insert into avisos (tipo, texto, para, autor) values ('vaciado', $1, $2, $3) returning id`, [texto, new Date(para), me.nombre]);
    return json(res, 200, a);
  }
  // 2.0: aviso general con día de salida (deja de verse ese día) y limpiar todos los avisos generales
  if (b.accion === 'aviso') {
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 500) : '', para = Date.parse(b.para);
    if (!texto || !(para > Date.now())) return json(res, 400, { error: 'Falta el texto o el día de salida (debe ser futuro)' });
    const { rows: [a] } = await db.query(`insert into avisos (tipo, texto, para, autor) values ('aviso', $1, $2, $3) returning id`, [texto, new Date(para), me.nombre]);
    return json(res, 200, a);
  }
  if (b.accion === 'limpiarAvisos') { const r = await db.query(`update avisos set cerrado = now() where tipo = 'aviso' and cerrado is null`); return json(res, 200, { cerrados: r.rowCount }); }
  if (b.accion === 'cerrar' && Number.isInteger(b.id)) { await db.query('update avisos set cerrado = now() where id = $1', [b.id]); return json(res, 200, {}); }
  return json(res, 400, { error: 'Acción inválida' });
}

/** Caja de comentarios. Cada quien ve los suyos; el administrador, todos (y les cambia el estado o los borra). */
async function feedback(req, res, me, url) {
  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('archivo'));
    if (id) {
      const { rows: [a] } = await db.query(`select a.nombre, a.tipo, a.datos from comentario_archivos a join comentarios c on c.id = a.comentario where a.id = $1 and ($2 or c.usuario = $3)`, [id, me.admin, me.usuario]);
      if (!a) return json(res, 404, { error: 'Archivo no encontrado' });
      // las imágenes se ven en la página; lo demás se descarga. El nombre va codificado (sin comillas ni saltos que rompan la cabecera)
      res.writeHead(200, { 'content-type': a.tipo, 'content-disposition': `${a.tipo.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
        'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" });
      return res.end(a.datos);
    }
    const { rows } = await db.query(`select c.id, c.usuario, c.nombre, c.tipo, c.texto, c.estado, c.creado, c.respuesta, c.respondido,
      coalesce((select json_agg(json_build_object('id', a.id, 'nombre', a.nombre, 'tipo', a.tipo, 'bytes', a.bytes) order by a.id) from comentario_archivos a where a.comentario = c.id), '[]') archivos
      from comentarios c where $1 or c.usuario = $2 order by c.creado desc limit 200`, [me.admin, me.usuario]);
    return json(res, 200, { comentarios: rows });
  }
  const b = await body(req, 9 * 1024 * 1024); // 3 archivos de 2 MB en base64
  if (b.accion === 'estado' || b.accion === 'borrar' || b.accion === 'responder') {
    if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
    if (!Number.isInteger(b.id)) return json(res, 400, { error: 'Falta el comentario' });
    if (b.accion === 'responder') {
      const r = typeof b.respuesta === 'string' ? b.respuesta.trim().slice(0, 2000) : '';
      if (!r) return json(res, 400, { error: 'Escribe la respuesta' });
      await db.query(`update comentarios set respuesta = $2, respondido = now(), estado = case when estado = 'nuevo' then 'visto' else estado end where id = $1`, [b.id, r]);
    } else if (b.accion === 'borrar') await db.query('delete from comentarios where id = $1', [b.id]);
    else if (['nuevo', 'visto', 'resuelto'].includes(b.estado)) await db.query('update comentarios set estado = $2 where id = $1', [b.id, b.estado]);
    else return json(res, 400, { error: 'Estado inválido' });
    return json(res, 200, {});
  }
  const v = validateFeedback(b);
  if (v.error) return json(res, 400, { error: v.error });
  // tope por cuenta para no llenar la base (hay cuentas compartidas): 20 comentarios al día y 30 MB de adjuntos guardados
  const { rows: [t] } = await db.query(`select (select count(*) from comentarios where usuario = $1 and creado > now() - interval '1 day')::int n,
    (select coalesce(sum(a.bytes), 0) from comentario_archivos a join comentarios c on c.id = a.comentario where c.usuario = $1)::bigint b`, [me.usuario]);
  if (t.n >= 20 || Number(t.b) + v.archivos.reduce((s, a) => s + a.datos.length, 0) > 30 * 1024 * 1024) return json(res, 429, { error: 'Llegaste al tope de comentarios (20 al día, 30 MB de archivos). Intenta mañana o pide a un administrador que libere espacio.' });
  const c = await db.connect();
  try {
    await c.query('begin');
    const { rows: [n] } = await c.query('insert into comentarios (usuario, nombre, tipo, texto) values ($1, $2, $3, $4) returning id', [me.usuario, me.nombre, v.tipo, v.texto]);
    for (const a of v.archivos) await c.query('insert into comentario_archivos (comentario, nombre, tipo, bytes, datos) values ($1, $2, $3, $4, $5)', [n.id, a.nombre, a.tipo, a.datos.length, a.datos]);
    await c.query('commit');
    return json(res, 200, n);
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}

async function api(req, res) {
  if (req.url === '/api/salud') return health(res);
  if (!db) return json(res, 503, { error: 'Base de datos no configurada (falta DATABASE_URL)' });
  try { await ready; } catch (e) { return json(res, 503, { error: avisoBase(e) }); } // el login dice por qué, no «Error del servidor»
  const url = new URL(req.url, 'http://x');
  // un POST de otro sitio no puede mandar JSON sin permiso del navegador: junto con SameSite=Strict, frena CSRF
  if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Se esperaba JSON' });
  if (['/api/login', '/api/login/codigo', '/api/logout', '/api/me'].includes(url.pathname)) {
    if (url.pathname !== '/api/me' && req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    return account(req, res, url.pathname);
  }
  if (url.pathname === '/api/pantallas/entrar') return entrarPantalla(req, res);
  if (url.pathname === '/api/robot/worker/vincular') return robotVincular(req, res);
  if (url.pathname === '/api/robot/worker' || url.pathname === '/api/robot/worker/vivo') return robotWorker(req, res, url.pathname.endsWith('/vivo'));
  const s = await current(req);
  if (!s) return json(res, 401, { error: 'Inicia sesión' });
  // una pantalla sin inicio de sesión solo lee el WIP de su dueño y su propia configuración
  if (s.pantalla && (req.method !== 'GET' || !(SOLO_PANTALLA.includes(url.pathname) || (url.pathname === '/api/pantallas' && url.searchParams.get('nombre') === s.pantalla))))
    return json(res, 403, { error: 'Una pantalla solo puede ver su WIP' });
  if (url.pathname.startsWith('/api/seguridad/')) return req.method === 'POST' ? security(req, res, s, url.pathname) : json(res, 405, { error: 'Método no permitido' });
  if (s.limitado) return json(res, 403, { error: 'Completa la seguridad de tu cuenta', seguridad: true });
  // cada área solo para las cuentas que la tienen (el administrador, todas; la pantalla ya está limitada arriba)
  const area = url.pathname.startsWith('/api/wip/') ? 'wip' : ['/api/cargas', '/api/resumen', '/api/respaldos'].includes(url.pathname) ? 'yield' : url.pathname === '/api/reparaciones' ? 'fallas' : null;
  if (area && !s.pantalla && !s.areas?.includes(area)) return json(res, 403, { error: `Tu cuenta no tiene el área ${area.toUpperCase()}: pídela a un administrador` });
  if (url.pathname === '/api/usuarios') return accounts(req, res, s);
  if (url.pathname === '/api/base') return database(req, res, s);
  if (url.pathname === '/api/modelos') return models(req, res, s);
  if (url.pathname === '/api/comentarios') return comments(req, res, s, url);
  if (url.pathname === '/api/respaldos') return backups(req, res, s, url);
  if (url.pathname === '/api/accesos') return accesos(req, res, s);
  if (url.pathname === '/api/avisos') return avisos(req, res, s);
  if (url.pathname === '/api/chat') return chat(req, res, s, url);
  if (url.pathname === '/api/sesiones') return sesionesApi(req, res, s);
  if (url.pathname === '/api/robot') return robot(req, res, s, url);
  if (url.pathname === '/api/robot/vivo') return robotVivo(req, res, s);
  if (url.pathname === '/api/health/scheduler') return req.method === 'GET' ? saludRobot(res, s) : json(res, 405, { error: 'Método no permitido' });
  if (url.pathname === '/api/pantallas') return pantallas(req, res, s, url);
  if (url.pathname === '/api/ml/ejemplos') return mlEjemplos(req, res, s);
  if (url.pathname === '/api/feedback') return feedback(req, res, s, url);
  if (url.pathname.startsWith('/api/wip/')) return wip(req, res, s, url);
  if (url.pathname === '/api/reparaciones') return reparaciones(req, res, s, url);
  if (req.method === 'GET' && url.pathname === '/api/cargas') {
    const { rows } = await db.query(`select id, sesion, usuario, archivo, filas, entradas, primer_pase, primera_falla, segundo_pase,
      to_char(desde, 'YYYY-MM-DD') desde, to_char(hasta, 'YYYY-MM-DD') hasta, guardado_en, congruencia, dueno from yield_cargas where ${VE(1)} order by guardado_en desc limit 200`, [await visibles(s)]);
    return json(res, 200, { cargas: rows });
  }
  if (url.pathname !== '/api/resumen') return json(res, 404, { error: 'No encontrado' });
  if (req.method === 'GET') {
    // ?desde=&hasta= opcionales (las de una carga del historial)
    const desde = url.searchParams.get('desde') ?? '0001-01-01', hasta = url.searchParams.get('hasta') ?? '9999-12-31';
    if (!DAY.test(desde) || !DAY.test(hasta)) return json(res, 400, { error: 'Fechas inválidas' });
    // varios dueños con el mismo día × modelo × estación (el mismo TCQS cargado por dos): vale la carga más reciente, no la suma
    const { rows } = await db.query(`select distinct on (fecha, modelo, estacion) to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, coalesce(ordenes, '') ordenes
      from yield_resumen where fecha between $1 and $2 and ${VE(3)} order by fecha, modelo, estacion, guardado_en desc`, [desde, hasta, await visibles(s)]);
    return json(res, 200, { filas: rows });
  }
  if (req.method === 'POST') {
    const v = validate({ ...(await body(req)), sesion: s.sid, usuario: s.nombre }); // quién y en qué sesión lo pone el servidor
    if (v.error) return json(res, 400, { error: v.error });
    return json(res, 200, { guardadas: await store(v, s.usuario) });
  }
  json(res, 405, { error: 'Método no permitido' });
}

// la página solo carga lo suyo, no se puede incrustar en otro sitio y no filtra la dirección al salir
const HEADERS = {
  // frame-ancestors 'self': solo la propia app se incrusta (vista previa de Pantallas); otros sitios siguen sin poder
  'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'SAMEORIGIN',
  ...(SECURE ? { 'strict-transport-security': 'max-age=31536000' } : {}),
};

/** dist/ no cambia mientras corre el servidor: cada archivo se lee y comprime (Brotli, si es texto) una vez. */
const cache = new Map();
async function servido(target) {
  if (cache.has(target)) return cache.get(target);
  const data = await readFile(target), texto = /\.(html|js|css|svg|json)$/.test(target) && data.length > 1024;
  // calidad 5: casi lo mismo que la 11 y en milisegundos (el núcleo del OCR pesa 4 MB y la 11 tardaría segundos)
  const f = { data, br: texto ? brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : null };
  cache.set(target, f);
  return f;
}

async function file(req, res) {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const full = join(DIST, path);
  // nada fuera de dist/; rutas de la app (/yield, /carga…) devuelven index.html
  const target = full.startsWith(DIST + '/') && extname(full) ? full : join(DIST, 'index.html');
  try {
    const f = await servido(target), br = /\bbr\b/.test(req.headers['accept-encoding'] ?? '') && f.br;
    res.writeHead(200, {
      ...HEADERS, 'content-type': TYPES[extname(target)] ?? 'application/octet-stream', vary: 'accept-encoding',
      // los archivos de assets/ llevan su hash en el nombre: no cambian nunca; index.html se revisa siempre
      'cache-control': target.startsWith(join(DIST, 'assets') + '/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(br ? { 'content-encoding': 'br' } : {}),
    });
    res.end(br || f.data);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}

createServer(async (req, res) => {
  res.gzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  try {
    if (req.url.startsWith('/api/')) await api(req, res);
    else await file(req, res);
  } catch (e) {
    json(res, e.code === 413 ? 413 : e instanceof SyntaxError ? 400 : 500, { error: e.code === 413 || e instanceof SyntaxError ? e.message : 'Error del servidor' });
    if (e.code !== 413 && !(e instanceof SyntaxError)) console.error(e);
  }
}).listen(process.env.PORT || 3001, process.env.LISTEN_HOST, () => // LISTEN_HOST=127.0.0.1 detrás de Nginx; sin ella, todas las interfaces (Render)
  console.log(`Line Control en el puerto ${process.env.PORT || 3001}${db ? ' con base de datos' : ' sin base de datos'}`));
