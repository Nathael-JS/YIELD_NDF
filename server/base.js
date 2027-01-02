// Conexión a PostgreSQL, sus tablas (se crean y migran al arrancar) y las transacciones. Lo usan index.js, comun.js y cada área (wip.js).
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { hashPassword } from './auth.js';

/** La cuenta principal solo se cambia desde Render: ningún otro administrador puede desactivarla ni quitarle el rol. */
export const PRINCIPAL = process.env.ADMIN_USER?.trim().toLowerCase() || null;
// meta FPY y mínimo de entradas para juzgar una estación (0.73): en memoria, se leen al arrancar y las cambia un administrador
// shortcut: una sola instancia del servidor (Render); con varias, leerlas de la base en cada /api/me
export const METAS = { fpy: 95, min: 10, wip: 0 }; // wip: tope de piezas en proceso (0 = sin tope)

export const db = process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3 }) : null;
// MIGRATION_URL (0.74, opcional): el usuario dueño de las tablas, solo para crearlas y migrarlas al arrancar, vaciar (truncate) y compactar
// (vacuum). DATABASE_URL puede ser entonces un usuario con solo select, insert, update y delete (docs/BASE_DE_DATOS.md, «Dos usuarios»).
export const own = process.env.MIGRATION_URL && db ? new pg.Pool({ connectionString: process.env.MIGRATION_URL, max: 1 }) : db;
/** Respaldos vencidos (7 días): se borran al arrancar, al ver Base de datos y en cada uso de respaldos. */
export const purge = () => db.query("delete from yield_respaldos where vence < now(); delete from uso where dia < current_date - 90; delete from ingesta_trabajos where creado < now() - interval '7 days'");
// sin esto, una conexión que la base cierra (Neon al dormirse, un reinicio) tumba el proceso: el grupo abre otra en la siguiente consulta
for (const p of new Set([db, own])) {
  p?.on('error', (e) => console.error('Conexión en reposo cerrada:', e.message));
  p?.on('connect', (c) => c.on('error', () => {})); // la que está en uso: su consulta ya falla con el error
}
/** Corre `f` en una transacción: se guarda todo o nada. */
export async function tx(f, pool = db) {
  const c = await pool.connect();
  try { await c.query('begin'); const r = await f(c); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}
export const ready = own?.query(`create table if not exists yield_resumen (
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
-- 2.24–2.26: el robot es un script grabado en la laptop y no guarda nada aquí: se borran sus tablas y ajustes viejos
drop table if exists robot_corridas, robot_tareas, robot_auditoria, robot_credencial;
-- quién puede ver lo de quién: lo pide el lector (pedido) y lo da un administrador (dado)
create table if not exists accesos (dueno text not null, lector text not null, estado text not null default 'pedido', creado timestamptz not null default now(), primary key (dueno, lector));
-- ajustes del sistema (recordatorio de carga…) y avisos a todos (vaciado programado); avisos_limpios: hasta cuándo vació su campana
create table if not exists ajustes (clave text primary key, valor jsonb not null, usuario text not null, guardado timestamptz not null default now());
-- (después de crear ajustes: en una base nueva aún no existe)
delete from ajustes where clave in ('robot_mapa', 'robot_login', 'robot_vinculo', 'robot_latido');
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
-- 2.43: visitas por día y página, sin usuario (90 días); lo que cada quien suele abrir se queda en su navegador
create table if not exists uso (dia date not null, pagina text not null, visitas int not null default 1, primary key (dia, pagina));
-- 0.63: sesiones en la base (cerrar sesión o restablecer la contraseña las revoca de verdad) e intentos fallidos de entrar
-- (antes en la memoria del servidor: se perdían al reiniciar Render y no se compartían entre instancias)
create table if not exists sesiones (sid text primary key, uid int not null references usuarios on delete cascade, creada timestamptz not null default now(), vence timestamptz not null);
create index if not exists sesiones_uid on sesiones (uid);
create table if not exists intentos (ip text not null, t timestamptz not null default now());
alter table intentos add column if not exists cuenta text;
alter table intentos add column if not exists id bigserial;
alter table usuarios add column if not exists ultima_ip text;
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
-- 2.75: versiones del clasificador: con qué ejemplos aprende cada una y qué tan bien los reconoce. La que está en uso, en ajustes (ml_modelo)
create table if not exists ml_modelos (id serial primary key, ids integer[] not null, metricas jsonb not null, entro boolean not null, usuario text not null, creado timestamptz not null default now());
-- 2.69: catálogo de familias de archivo: otros nombres de las columnas y familias nuevas (clave X_…), confirmados por un administrador.
-- El WIP madre se dice aquí, no se adivina: solo puede haber uno
create table if not exists familias_archivo (clave text primary key, nombre text not null, area text not null, es_wip_madre boolean not null default false,
  es_pesada boolean not null default false, columnas jsonb not null default '[]', usuario text, guardada timestamptz not null default now());
create unique index if not exists familias_wip_madre on familias_archivo (es_wip_madre) where es_wip_madre;
insert into familias_archivo (clave, nombre, area, es_wip_madre) select 'WIP', 'WIP del MES', 'wip', true where not exists (select 1 from familias_archivo where clave = 'WIP' or es_wip_madre);
-- 2.70: guardados en segundo plano: en qué van y cómo terminaron (sin las filas del archivo). Uno sin terminar al arrancar se cortó con el
-- servidor; si el servidor anterior sigue vivo un momento (al publicar) y sí termina, su resultado se queda
create table if not exists ingesta_trabajos (id uuid primary key, dueno text not null, tipo text not null, codigo int, resultado jsonb, creado timestamptz not null default now(), terminado timestamptz);
update ingesta_trabajos set terminado = now(), codigo = 503, resultado = '{"error": "El servidor se reinició a la mitad: vuelve a cargar el archivo."}' where terminado is null;
-- 2.71: historia por serial: cada entrada, salida o falla con su fuente (la clave de la familia). contra: la hora con la que se compara en su
-- propio archivo (en una fila del WIP que perdió, la que ganó; en una salida, su entrada). Las fallas del QC no se copian: ya están en reparaciones
create table if not exists eventos_serial (dueno text not null, fuente text not null, archivos text[] not null default '{}', serial text not null, modelo text not null, orden text not null, etapa text not null,
  tipo text not null, hora timestamp not null, previa text not null default '', contra timestamp, veces int not null default 1, primary key (dueno, fuente, serial, etapa, tipo, hora));
create index if not exists eventos_serial_serial on eventos_serial (dueno, serial);
-- 2.72: lo que ya no se mueve pasa aquí con npm run archivar (scripts/archivar.mjs), y cada corrida con sus conteos. Una columna nueva en eventos_serial va también aquí
create table if not exists eventos_serial_historico (like eventos_serial including all, archivado timestamptz not null default now());
create table if not exists archivado_corridas (id serial primary key, simulacro boolean not null, dias int not null, hasta timestamp not null, antes int not null, archivadas int not null,
  despues int not null, historico int not null, creada timestamptz not null default now());
-- lo que no cuadra (por minuto: hay archivos sin segundos), siempre al día (es una vista: llegue antes el WIP o el otro archivo). Se compara contra el WIP madre de la misma cuenta.
-- MA016491 y SA016491 son el mismo modelo (modelKey en src/lib/tcqs.ts)
create or replace view conflictos as
with otros as (select dueno, fuente, serial, modelo, orden, etapa, tipo, hora from eventos_serial where fuente <> 'WIP'
    union all select dueno, 'QC', serial, modelo, mo, estacion, 'falla', prueba from reparaciones),
  wip as (select * from eventos_serial where fuente = 'WIP' and contra is null),
  ultimo as (select distinct on (dueno, serial) dueno, serial, modelo, orden from wip order by dueno, serial, hora desc),
  -- la hora del otro archivo contra la del WIP: entrar a la misma estación, o salir de la que el WIP dice que acaba de pasar. Solo cuando cada una es
  -- la más cercana de la otra: si la pieza pasó dos veces, no se compara una visita con la otra.
  -- shortcut: a más de un día se toma como otra visita, no como conflicto; subirlo si aparecen fechas con el día equivocado
  pares as (select w.dueno, o.fuente, w.serial, o.etapa, o.tipo, date_trunc('minute', o.hora) hora, date_trunc('minute', w.hora) wip,
      row_number() over (partition by w.dueno, w.serial, w.etapa, w.hora, o.fuente, o.tipo order by abs(extract(epoch from o.hora - w.hora))) kw,
      row_number() over (partition by w.dueno, w.serial, o.fuente, o.etapa, o.tipo, o.hora order by abs(extract(epoch from o.hora - w.hora))) ko
    from wip w join eventos_serial o on o.dueno = w.dueno and o.serial = w.serial and o.fuente <> 'WIP' and o.hora between w.hora - interval '1 day' and w.hora + interval '1 day'
      and upper(trim(o.etapa)) = upper(trim(case o.tipo when 'entrada' then w.etapa when 'salida' then w.previa end)))
select dueno, 'repetida' tipo, serial, etapa, fuente, veces::text valor, '' wip, 0 minutos from wip where veces > 1
union all select dueno, 'tiempo', serial, etapa, fuente, to_char(hora, 'YYYY-MM-DD HH24:MI'), to_char(contra, 'YYYY-MM-DD HH24:MI'), (extract(epoch from date_trunc('minute', contra) - date_trunc('minute', hora)) / 60)::int from eventos_serial where fuente = 'WIP' and date_trunc('minute', contra) > date_trunc('minute', hora)
union all select dueno, 'tiempo', serial, etapa, fuente, to_char(hora, 'YYYY-MM-DD HH24:MI'), to_char(wip, 'YYYY-MM-DD HH24:MI'), (abs(extract(epoch from wip - hora)) / 60)::int from pares where kw = 1 and ko = 1 and hora <> wip
union all select dueno, 'fechas', serial, etapa, fuente, to_char(hora, 'YYYY-MM-DD HH24:MI'), to_char(contra, 'YYYY-MM-DD HH24:MI'), (extract(epoch from date_trunc('minute', contra) - date_trunc('minute', hora)) / 60)::int from eventos_serial where tipo = 'salida' and date_trunc('minute', contra) > date_trunc('minute', hora)
union all select distinct o.dueno, 'modelo', o.serial, '', o.fuente, o.modelo, u.modelo, 0 from otros o join ultimo u using (dueno, serial)
  where o.modelo <> '' and u.modelo <> '' and regexp_replace(upper(trim(o.modelo)), '^MA(?=[0-9]{6}$)', 'SA') <> regexp_replace(upper(trim(u.modelo)), '^MA(?=[0-9]{6}$)', 'SA')
union all select distinct o.dueno, 'orden', o.serial, '', o.fuente, o.orden, u.orden, 0 from otros o join ultimo u using (dueno, serial)
  where o.orden <> '' and u.orden <> '' and upper(trim(o.orden)) <> upper(trim(u.orden));
-- sin uso desde 2.40 (el asistente es para todos y la página de ML, de administradores)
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
  where not exists (select 1 from wip_hxh_dias) group by 1, 2;
-- 2.32: Subensambles por día (la última carga de cada día), por modelo y orden; sin series
create table if not exists wip_sub_dias (dueno text not null, dia text not null, modelo text not null, orden text not null, stock int not null, proceso int not null, rep int not null,
  hold int not null, consumidas int not null, sin_iniciar int, corte text not null, vinculos text not null, primary key (dueno, dia, modelo, orden));
-- 2.46: total de cada carga de vínculos (Stock y ensamble); corte = la fecha más reciente del archivo; sin series
create table if not exists wip_vinc_cargas (dueno text not null, corte text not null, stockin int not null, assy int not null, primary key (dueno, corte));
-- 2.48: el último total de subensambles de cada cuenta y el anterior, para compararlos; datos = solo las 9 columnas que se usan
create table if not exists wip_totales (dueno text not null, corte text not null, nombre text not null, cargado text not null, datos jsonb not null, primary key (dueno, corte));
-- 2.78: los vínculos de cada cuenta (SMT, SWB y MGMT ya sumados): una fila por cuenta; datos = solo las 6 columnas que se usan
create table if not exists wip_vinculos (dueno text primary key, nombre text not null, cargado text not null, datos jsonb not null);
-- 2.87: el último archivo de cada reporte de Yield y WIP de cada cuenta; con series: se borra con su cuenta (llave foránea)
create table if not exists archivos_cuenta (dueno text not null references usuarios (usuario) on delete cascade, tipo text not null, nombre text not null, cargado text not null, datos jsonb not null,
  guardado timestamptz not null default now(), primary key (dueno, tipo));
-- 2.31: entradas y salidas de reparación por hora (regla: cruceRep en server/hxh.js). null = esa hora es de antes y ya no tiene sus movimientos
alter table wip_hxh_dias add column if not exists rep_in int;
alter table wip_hxh_dias add column if not exists rep_out int;
-- las horas de antes se llenan solo si conservan todos sus movimientos (el vaciado y la retención los borran)
update wip_hxh_dias d set rep_in = x.i, rep_out = x.o from (
  select dueno, h, count(*)::int n, count(*) filter (where desde <> '' and hacia <> '' and hacia ~ '^(HOLD-)?(R_|REPAIR|B[0-9]+M$)' and desde !~ '^(HOLD-)?(R_|REPAIR|B[0-9]+M$)') i,
    count(*) filter (where desde <> '' and hacia <> '' and desde ~ '^(HOLD-)?(R_|REPAIR|B[0-9]+M$)' and hacia !~ '^(HOLD-)?(R_|REPAIR|B[0-9]+M$)') o
  from (select dueno, desde, hacia, left(coalesce(nullif(llego, ''), corte), 13) h from wip_hxh) m group by 1, 2) x
  where d.rep_in is null and d.dueno = x.dueno and d.hora = x.h and d.movimientos = x.n`)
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
    // cuenta de prueba (contraseña pública): solo con DEMO=1; sin ella se desactiva y se cierran sus sesiones
    if (process.env.DEMO === '1') {
      await own.query(`insert into usuarios (usuario, nombre, clave, activo, areas) values ('demo', 'Usuario de prueba', $1, true, '{wip,yield,fallas}') on conflict (usuario) do update set activo = true`, [await hashPassword('yield2026')]);
      console.warn('Cuenta de prueba activa (DEMO=1): su contraseña es pública');
    } else {
      await own.query(`update usuarios set activo = false where usuario = 'demo'`);
      await own.query(`delete from sesiones where uid in (select id from usuarios where usuario = 'demo')`);
    }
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
