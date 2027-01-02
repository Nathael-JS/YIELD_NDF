// Servidor de Line Control en Render: sirve la app (dist/), las cuentas y la API del resumen en Neon.
// La base y las transacciones están en base.js; lo común de las rutas, en comun.js; el área WIP, en wip.js.
// La conexión vive solo aquí (DATABASE_URL en Render), nunca en el navegador. Toda la API de datos exige sesión.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { extname, join, normalize, resolve } from 'node:path';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { checkPassword, checkTotp, cookieOf, hashPassword, HOURS, newSecret, otpUri, sign, verify } from './auth.js';
import { db, METAS, own, PRINCIPAL, purge, ready, tx } from './base.js';
import { body, DAY, deError, json, RUTAS_EDITABLES, VE, visibles } from './comun.js';
import { archivos } from './archivos.js';
import { conexiones } from './conexiones.js';
import { eventos, reporte } from './eventos.js';
import { chatWip } from './chat.js';
import { grafo } from './grafo.js';
import { ingesta } from './ingesta.js';
import { modelosMl, reentrenarSolo, versionMl } from './ml.js';
import { AREA_METRICA, leerQc, leerResumen, metricas, parametrosApi } from './metricas.js';
import { wip } from './wip.js';
import { PAGINAS_USO, validate, validateFamilia, validateFeedback, validateReparaciones } from './validate.js';
import { cambioFallas } from './cambioFallas.js';

const DIST = resolve('dist');
const TYPES = { '.ico': 'image/x-icon', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' };

// sin SESSION_SECRET (Render la genera) las sesiones duran hasta que se reinicie el servidor
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
const SECURE = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
// la pantalla de piso usa su propia cookie: abrir su enlace en el navegador de una cuenta no la reemplaza ni la cierra
const cookie = (value, maxAge, nombre = 'yc_sesion') => `${nombre}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`;
const NOPE = 'Usuario o contraseña incorrectos'; // nunca decir cuál de los dos falló

/** Sesión válida de una cuenta que sigue activa (se mira en la base cada vez: desactivar o quitar el rol vale al instante). */
async function current(req) {
  // la página de la TV avisa con x-yc-pantalla; el resto de la app solo mira la sesión de la cuenta
  const tv = !!req.headers['x-yc-pantalla'], s = verify((tv && cookieOf(req, 'yc_pantalla')) || cookieOf(req, 'yc_sesion'), SECRET);
  if (!s) return null;
  // la sesión tiene que seguir en la base: cerrar sesión o restablecer la contraseña la borra
  const { rows: [u] } = await db.query(`select u.usuario, u.activo, u.admin, u.debe_cambiar, u.mfa, u.areas, u.depto, x.pantalla, x.qr from usuarios u join sesiones x on x.uid = u.id
    where u.id = $1 and x.sid = $2 and x.vence > now() and (u.clave_vence is null or u.clave_vence > now())`, [s.uid, s.sid]);
  if (!u?.activo) return null;
  if (tv && !u.pantalla) return null; // la página de la TV nunca usa la sesión de una cuenta (sin su enlace, lo pide)
  // sesión de pantalla (enlace sin inicio de sesión): solo lectura del WIP de su dueño, nunca administrador (lo filtra api())
  if (u.pantalla) return { ...s, usuario: u.usuario, admin: false, principal: false, mfa: false, limitado: false, pantalla: u.pantalla, qr: !!u.qr };
  // última actividad, como mucho una escritura por minuto por sesión (no se espera: no frena la petición)
  db.query(`update sesiones set ultimo = now() where sid = $1 and ultimo < now() - interval '1 minute'`, [s.sid]).catch(() => {});
  // mientras falte cambiar la contraseña temporal o (si administra) configurar el MFA, solo puede usar /api/seguridad
  const debeCambiar = u.debe_cambiar, mfaPendiente = u.admin && !u.mfa;
  return { ...s, usuario: u.usuario, admin: u.admin, areas: u.admin ? AREAS : u.areas, depto: u.depto, principal: u.usuario === PRINCIPAL, mfa: !!u.mfa, debeCambiar, mfaPendiente, limitado: debeCambiar || mfaPendiente };
}

/** Reporte de fallas (2.9): las fallas del QC con su reparación y, para la tasa, las entradas del TCQS guardado (mismo día × modelo × estación).
 * Recargar reemplaza lo de la cuenta en el rango y las estaciones del archivo. shortcut: GET devuelve todo de una vez; si pasa de ~100 mil filas, filtrar por fechas en SQL. */
async function reparaciones(req, res, s, url) {
  if (req.method === 'GET') {
    const ve = await visibles(s);
    // Historial: por archivo, contado en la base (antes bajaban todas las filas solo para contarlas)
    if (url.searchParams.has('resumen')) {
      const { rows } = await db.query(`select archivo, dueno, count(*)::int filas, count(reparada)::int reparadas, to_char(min(prueba), 'YYYY-MM-DD') desde,
        to_char(max(prueba), 'YYYY-MM-DD') hasta from reparaciones where ${VE(1)} group by archivo, dueno order by max(prueba) desc`, [ve]);
      return json(res, 200, { archivos: rows });
    }
    const { filas, entradas } = await leerQc(ve);
    // el cambio de la última carga de las cuentas visibles (se guarda al subir; clave fallas_cambio:<dueño>)
    const { rows: [ult] } = await db.query(`select valor from ajustes where clave like 'fallas_cambio:%' and ($1::text[] is null or substr(clave, 15) = any($1))
      order by guardado desc limit 1`, [ve]);
    return json(res, 200, { filas, entradas, cambio: ult?.valor ?? null });
  }
  if (req.method === 'POST') {
    const v = validateReparaciones(await body(req, 32 * 1024 * 1024)); // 50 mil filas del QC pasan de 16 MB sin comprimir
    if (v.error) return json(res, 400, v);
    const horas = v.filas.map((f) => f.prueba).sort(), estaciones = [...new Set(v.filas.map((f) => f.estacion))];
    const cambio = await tx(async (c) => {
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`qc:${s.usuario}`]); // el mismo QC dos veces a la vez: en fila
      // lo que había en el rango y las estaciones que se reemplazan: la carga anterior, para «qué cambió»
      const { rows: viejas } = await c.query(`select to_char(prueba, 'YYYY-MM-DD HH24:MI:SS') prueba, serial, codigo, pn, estacion, modelo, reparada is not null reparada
        from reparaciones where dueno = $1 and prueba between $2 and $3 and estacion = any($4)`, [s.usuario, horas[0], horas.at(-1), estaciones]);
      const cambio = { ...cambioFallas(viejas, v.filas), archivo: v.archivo, desde: horas[0].slice(0, 10), hasta: horas.at(-1).slice(0, 10), estaciones, subida: new Date().toISOString(), usuario: s.nombre };
      await c.query(`delete from reparaciones where dueno = $1 and prueba between $2 and $3 and estacion = any($4)`, [s.usuario, horas[0], horas.at(-1), estaciones]);
      await c.query(`insert into reparaciones (dueno, prueba, serial, modelo, mo, estacion, tester, linea, codigo, descripcion, rc, rc_desc, refdes, pn, reparada, archivo, usuario)
        select $1, x.prueba::timestamp, x.serial, x.modelo, x.mo, x.estacion, x.tester, x.linea, x.codigo, x.descripcion, x.rc, x.rc_desc, x.refdes, x.pn, x.reparada::timestamp, $3, $4
        from jsonb_to_recordset($2) x(prueba text, serial text, modelo text, mo text, estacion text, tester text, linea text, codigo text, descripcion text, rc text, rc_desc text,
          refdes text, pn text, reparada text)`, [s.usuario, JSON.stringify(v.filas), v.archivo, s.nombre]);
      await c.query(`insert into ajustes (clave, valor, usuario) values ($1, $2, $3) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`,
        [`fallas_cambio:${s.usuario}`, JSON.stringify(cambio), s.usuario]);
      return cambio;
    });
    return json(res, 200, { filas: v.filas.length, cambio });
  }
  if (req.method === 'DELETE') {
    const archivo = url.searchParams.get('archivo') ?? '', dueno = url.searchParams.get('dueno') ?? '';
    const r = await db.query(`delete from reparaciones where archivo = $1 and dueno = $2 and ($3 or dueno = $4)`, [archivo, dueno, !!s.admin, s.usuario]);
    return json(res, 200, { borradas: r.rowCount });
  }
  return json(res, 405, { error: 'Método no permitido' });
}

const AREAS = ['wip', 'yield', 'fallas'], DEPTOS = ['Calidad', 'Producto', 'Pruebas', 'IT', 'Producción'];
const me = (s) => ({ metas: METAS, rutasEditables: RUTAS_EDITABLES, areas: s.areas, depto: s.depto, nombre: s.nombre, usuario: s.usuario, sesion: s.sid, admin: s.admin, principal: s.principal, mfa: s.mfa, debeCambiar: s.debeCambiar, mfaPendiente: s.mfaPendiente });
const strong = (c) => typeof c === 'string' && c.length >= 12 && c.length <= 200;
const WEAK = 'La contraseña debe tener al menos 12 caracteres';

async function security(req, res, s, path) {
  const b = await body(req);
  if (path === '/api/seguridad/clave' || path === '/api/seguridad/mfa/iniciar') {
    // una sesión abierta no basta para cambiar la contraseña ni el MFA: quien la tome podría dejar fuera a su dueño
    const intento = await intentar(ipDe(req), `seg:${s.uid}`);
    if (!intento) return json(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
    const { rows: [u] } = await db.query('select clave from usuarios where id = $1', [s.uid]);
    if (!(await checkPassword(String(b.actual ?? ''), u.clave))) return json(res, 400, { error: 'La contraseña actual no es correcta' });
    await acierto(intento);
  }
  if (path === '/api/seguridad/clave') {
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
    const { rows } = await db.query(`select id, usuario, nombre, activo, admin, areas, depto, debe_cambiar, clave_vence, mfa is not null as mfa, creado, ultimo_ingreso, usuario = $1 as principal
      from usuarios order by usuario = $1 desc, activo, creado desc`, [PRINCIPAL]);
    return json(res, 200, { usuarios: rows });
  }
  const b = await body(req);
  if (b.accion === 'crear') {
    const usuario = String(b.usuario ?? '').trim().toLowerCase(), nombre = String(b.nombre ?? '').trim().slice(0, 80) || usuario;
    if (!/^[a-z0-9._@-]{3,80}$/.test(usuario)) return json(res, 400, { error: 'Usuario de 3 a 80 caracteres: letras, números, punto, guion o @' });
    if (!strong(b.clave)) return json(res, 400, { error: WEAK });
    if (b.admin && !me.principal) return json(res, 403, { error: 'Solo el super administrador crea administradores' });
    // si el usuario fue de una cuenta ya borrada, la nueva no hereda lo que se compartía con ella
    const r = await db.query(`with n as (insert into usuarios (usuario, nombre, clave, activo, admin, debe_cambiar, clave_vence)
        values ($1, $2, $3, true, $4, true, now() + interval '1 day') on conflict (usuario) do nothing returning usuario),
      x as (delete from accesos using n where estado = 'dado' and n.usuario in (dueno, lector))
      select usuario from n`,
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
    await db.query(`update usuarios set nombre = coalesce($2, nombre), activo = coalesce($3, activo), admin = coalesce($4, admin),
      areas = coalesce($5, areas), depto = case when $6 then $7 else depto end where id = $1`,
      [id, b.nombre === undefined ? null : String(b.nombre).trim().slice(0, 80), typeof b.activo === 'boolean' ? b.activo : null, typeof b.admin === 'boolean' ? b.admin : null,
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
    // lo que trae series se va con la cuenta, todo o nada: otra con el mismo nombre no lo hereda (archivos_cuenta cae por su llave foránea)
    await tx(async (c) => { for (const q of ['wip_vinculos where dueno = $1', 'wip_totales where dueno = $1', 'usuarios where usuario = $1']) await c.query(`delete from ${q}`, [t.usuario]); });
  } else return json(res, 400, { error: 'Acción desconocida' });
  return json(res, 200, {});
}

/** ML (experimental): los ejemplos con los que el navegador entrena (cualquiera con acceso los lee y agrega; el administrador borra).
 * Solo rasgos (`h:palabra`, `f:forma`), nunca valores; tope de 5000 ejemplos. */
const ML_TIPOS = ['TCQS', 'FALLAS', 'WIP', 'QM', 'DFAN', 'WIPMO', 'BOM', 'QC', 'VINCULOS', 'SUBTOTAL'];
async function mlEjemplos(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query(`select id, tipo, rasgos, creado${me.admin ? ', usuario' : ''} from ml_ejemplos order by id desc limit 5000`); // quién lo enseñó: solo el administrador
    return json(res, 200, { ejemplos: rows, version: await versionMl() });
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
  // el asistente aprende de las cargas correctas de cualquier cuenta; enseñar a mano (confirmar o corregir) es del administrador
  const auto = b.auto === true;
  if (!auto && !me.admin) return json(res, 403, { error: 'Solo un administrador enseña a mano' });
  // de una carga basta con que sus columnas ya se conozcan: la forma de los datos cambia cada día y llenaría la tabla
  const conocido = auto ? rs.filter((x) => x.startsWith('h:')) : rs;
  // el mismo archivo confirmado otra vez (mismo tipo, mismos rasgos en cualquier orden) no se guarda: pesaría de más en el modelo
  const { rows: igual } = await db.query('select 1 from ml_ejemplos where tipo = $1 and rasgos @> $2::text[] and ($3 or rasgos <@ $2::text[]) limit 1', [b.tipo, conocido, auto]);
  if (igual.length) return json(res, 200, { repetido: true });
  const { rows: [{ n }] } = await db.query('select count(*)::int n from ml_ejemplos');
  if (n >= 5000) return json(res, 400, { error: 'Ya hay 5000 ejemplos: un administrador debe borrar algunos' });
  await db.query('insert into ml_ejemplos (tipo, rasgos, usuario) values ($1, $2, $3)', [b.tipo, rs, me.usuario]);
  reentrenarSolo().catch((e) => console.error(e)); // sin esperar: la carga ya terminó
  return json(res, 201, {});
}

/** Catálogo de familias de archivo (2.69): nombres de columnas, nunca datos. Lo leen todos; solo un administrador confirma, cambia o borra. */
async function familias(req, res, me) {
  if (req.method === 'GET') return json(res, 200, { familias: (await db.query('select clave, nombre, area, es_wip_madre, es_pesada, columnas from familias_archivo order by nombre')).rows });
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador confirma las columnas de un archivo' });
  const b = await body(req);
  if (b.accion === 'borrar') {
    // de un reporte que la app ya lee solo se olvidan sus nombres (la fila dice cuál es el WIP madre)
    const clave = String(b.clave);
    if (clave.startsWith('X_')) await tx(async (c) => { for (const q of ['familias_archivo where clave', 'eventos_serial where fuente', 'eventos_serial_historico where fuente']) await c.query(`delete from ${q} = $1`, [clave]); });
    else await db.query(`update familias_archivo set columnas = '[]' where clave = $1`, [clave]);
    return json(res, 200, {});
  }
  const v = validateFamilia(b, ML_TIPOS);
  if (v.error) return json(res, 400, { error: v.error });
  await db.query(`insert into familias_archivo (clave, nombre, area, es_pesada, columnas, usuario) values ($1, $2, $3, $4, $5, $6)
    on conflict (clave) do update set nombre = excluded.nombre, area = excluded.area, es_pesada = excluded.es_pesada, columnas = excluded.columnas, usuario = excluded.usuario, guardada = now()`,
    [v.clave, v.nombre, v.area, v.es_pesada, JSON.stringify(v.columnas), me.usuario]);
  return json(res, 200, {});
}

/** Uso de las páginas: cada visita suma uno a su página y día, sin guardar quién; el administrador ve los últimos 30 días. */
async function uso(req, res, me) {
  if (req.method === 'POST') {
    const { pagina } = await body(req);
    if (!PAGINAS_USO.has(pagina) || !me.areas?.includes(pagina.split('/')[1])) return json(res, 400, { error: 'Página desconocida' });
    await db.query(`insert into uso (dia, pagina) values ((now() at time zone 'America/Mexico_City')::date, $1) on conflict (dia, pagina) do update set visitas = uso.visitas + 1`, [pagina]);
    return json(res, 200, {});
  }
  if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  const [{ rows }, { rows: [d] }] = await Promise.all([
    db.query(`select pagina, sum(visitas)::int visitas from uso where dia > (now() at time zone 'America/Mexico_City')::date - 30 group by pagina`),
    db.query(`select to_char(min(dia), 'YYYY-MM-DD') desde, coalesce((now() at time zone 'America/Mexico_City')::date - min(dia), 0)::int dias from uso`),
  ]);
  return json(res, 200, { paginas: rows, ...d });
}

/** Respaldo general: las tablas de datos completas (no las cuentas, sesiones, intentos ni respaldos de 7 días), para guardarlo fuera
 * y cargarlo después de un borrado completo. En orden de carga (las que dependen de otra van después). */
const RESPALDO = ['yield_cargas', 'yield_resumen', 'yield_modelos', 'yield_comentarios',
  'wip_flujo', 'wip_rutas', 'wip_cortes', 'wip_hxh', 'wip_hxh_dias', 'wip_sub_dias', 'wip_vinc_cargas', 'wip_totales', 'wip_vinculos', 'fallas', 'reparaciones', 'accesos', 'ajustes', 'avisos', 'comentarios', 'comentario_archivos', 'ml_ejemplos', 'ml_modelos', 'familias_archivo'];
// la historia por serial (2.71) crece con cada carga y no cabría al restaurar: no va en el respaldo, y borrar todo no la toca. Se vacía por tabla
// los archivos de cada cuenta (2.87) tampoco: son copias que se vuelven a cargar, y su llave foránea pide que la cuenta exista. Borrar todo sí los quita
const APARTE = ['eventos_serial', 'archivos_cuenta'];
const CONFIG = ['wip_flujo', 'wip_rutas', 'ajustes', 'accesos', 'ml_ejemplos', 'ml_modelos', 'familias_archivo']; // lo aprendido y lo confirmado no se borran con los datos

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
        pg_total_relation_size(t::regclass)::bigint as bytes from unnest(array['yield_resumen', 'yield_cargas', 'yield_respaldos', 'yield_modelos', 'yield_comentarios', 'usuarios', 'wip_cortes', 'wip_hxh', 'wip_hxh_dias', 'wip_sub_dias', 'wip_vinc_cargas', 'wip_totales', 'wip_vinculos', 'archivos_cuenta', 'eventos_serial', 'wip_flujo', 'wip_rutas', 'fallas', 'reparaciones', 'comentarios', 'comentario_archivos', 'avisos', 'accesos', 'ajustes', 'sesiones', 'intentos']) as t`),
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
    const borradas = await tx(async (c) => {
      const carga = { archivo: `Rango ${b.desde} a ${b.hasta}`, usuario: me.usuario, desde: b.desde, hasta: b.hasta };
      await c.query(`insert into yield_respaldos (motivo, usuario, datos) values ('borrado', $1, $2)`,
        [me.usuario, { tipo: 'yield-respaldo', v: 1, carga, filas: filas.map(({ ordenes, ...f }) => (ordenes ? { ...f, ordenes } : f)) }]);
      return (await c.query('delete from yield_resumen where fecha between $1 and $2', [b.desde, b.hasta])).rowCount;
    });
    return json(res, 200, { borradas });
  }
  // borrado completo: todas las tablas del respaldo general (las cuentas se quedan). Primero se descarga el respaldo
  // cargar: el navegador manda el archivo tal cual (.json.gz): el cuerpo es el respaldo mismo
  if (b.tipo !== undefined) b.accion = 'cargarRespaldo';
  if (b.accion === 'borrarTodo' || b.accion === 'cargarRespaldo') {
    const d = b.accion === 'cargarRespaldo' ? b : null;
    if (d && (d.tipo !== 'yield-control-respaldo-general' || typeof d.tablas !== 'object' || !d.tablas)) return json(res, 400, { error: 'No es un respaldo general de Yield Control' });
    const filas = {};
    await tx(async (c) => {
      // cargar = reemplazar: se borra todo y se vuelve a poner lo del archivo, en una transacción (si falla, queda como estaba)
      // borrar deja la configuración (estructura de flujo, rutas, ajustes y accesos); cargar reemplaza todo lo del respaldo
      // un respaldo viejo sin alguna tabla (p. ej. ml_ejemplos antes de 0.71) la deja como está
      const ts = d ? RESPALDO.filter((t) => Array.isArray(d.tablas[t])) : RESPALDO.filter((t) => !CONFIG.includes(t));
      // con otros ejemplos, las versiones del clasificador de ahora apuntarían a los que no son (respaldo anterior a 2.75): se van también
      const sobran = ts.includes('ml_ejemplos') && !ts.includes('ml_modelos') ? ', ml_modelos' : '';
      await c.query(`truncate ${ts.join(', ')}, ingesta_trabajos${d ? '' : ', archivos_cuenta'}${sobran} restart identity`);
      if (d) for (const t of ts) {
        const xs = Array.isArray(d.tablas[t]) ? d.tablas[t] : [];
        if (xs.length) filas[t] = (await c.query(`insert into ${t} select * from json_populate_recordset(null::${t}, $1)`, [JSON.stringify(xs)])).rowCount;
        // los id seriales siguen después del más alto cargado
        const { rows: [seq] } = await c.query(`select pg_get_serial_sequence($1, 'id') s from information_schema.columns where table_name = $1 and column_name = 'id'`, [t]);
        if (seq?.s) await c.query(`select setval($1, coalesce((select max(id) from ${t}), 0) + 1, false)`, [seq.s]);
      }
    }, own); // truncate: con el usuario dueño
    // el respaldo pudo traer otras metas (o ninguna): las de memoria siguen a la base
    const { rows: [mt] } = await db.query(`select valor from ajustes where clave = 'metas'`); Object.assign(METAS, { fpy: 95, min: 10, wip: 0 }, mt?.valor);
    console.log(`${b.accion} por ${me.usuario}:`, filas);
    return json(res, 200, { filas });
  }
  // limpieza por tabla: solo tablas de datos (la configuración se queda); cascade por los adjuntos de comentarios
  if (b.accion === 'vaciarTablas') {
    const tablas = Array.isArray(b.tablas) ? b.tablas.filter((t) => [...RESPALDO, ...APARTE].includes(t) && !CONFIG.includes(t)) : [];
    if (!tablas.length || tablas.length !== b.tablas.length) return json(res, 400, { error: 'Tablas inválidas' });
    const antes = Number((await db.query('select pg_database_size(current_database()) b')).rows[0].b);
    await own.query(`truncate ${tablas.join(', ')} restart identity cascade`);
    console.log(`Vaciado de tablas por ${me.usuario}:`, tablas.join(', '));
    return json(res, 200, { tablas, antes });
  }
  // compactar: reescribe las tablas para devolver el espacio de lo borrado (borrar solo lo marca como libre)
  if (b.accion === 'compactar') {
    const tam = async () => Number((await db.query('select pg_database_size(current_database()) b')).rows[0].b), antes = await tam();
    for (const t of [...RESPALDO, ...APARTE]) await own.query(`vacuum (full, analyze) ${t}`); // fuera de transacción; bloquea cada tabla unos segundos
    return json(res, 200, { antes, despues: await tam() });
  }
  // vaciado completo: deja el último corte WIP de cada usuario (y su HxH) y todo el resumen de Yield
  if (b.accion === 'vaciar') {
    const r = await tx(async (c) => {
      const n = async (q) => (await c.query(q)).rowCount;
      const borrado = {
        cortes: await n(`delete from wip_cortes c where exists (select 1 from wip_cortes x where x.dueno = c.dueno and (x.corte > c.corte or (x.corte = c.corte and x.id > c.id)))`),
        hxh: await n(`delete from wip_hxh h where h.corte < coalesce((select max(corte) from wip_cortes c where c.dueno = h.dueno), '9999')`),
        respaldos: await n('delete from yield_respaldos where vence < now()'),
        adjuntos: await n(`delete from comentario_archivos where creado < now() - interval '90 days'`),
      };
      await c.query(`update avisos set cerrado = now() where tipo = 'vaciado' and cerrado is null`);
      return borrado;
    });
    console.log(`Vaciado por ${me.usuario}:`, r);
    return json(res, 200, r);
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
  // se reemplaza completa: la lista vieja no se mezcla con la del BOM nuevo
  await tx(async (c) => {
    await c.query('delete from yield_modelos');
    await c.query('insert into yield_modelos (modelo, archivo, usuario) select distinct unnest($1::text[]), $2, $3', [list, b.archivo, me.usuario]);
  });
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

/** Intentos fallidos en 15 min (en la base: valen tras reiniciar y entre instancias). Por cuenta, porque la IP de x-forwarded-for la puede
 * inventar quien ataca; por IP, con más margen: toda la planta puede salir por la misma. */
const ipDe = (req) => req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
const MAX_FALLOS = { cuenta: 10, ip: 50 };
/** Anota el intento ANTES de comprobarlo (muchos a la vez no se saltan el límite) y devuelve su id, o null si ya no se permite.
 * Desde la dirección de su último ingreso solo cuenta el límite por IP: así nadie bloquea desde fuera una cuenta ajena. */
async function intentar(ip, cuenta = null) {
  const { rows: [{ id }] } = await db.query('insert into intentos (ip, cuenta) values ($1, $2) returning id', [ip, cuenta]);
  const { rows: [n] } = await db.query(`select count(*) filter (where ip = $1)::int ip, count(*) filter (where cuenta = $2)::int cuenta,
    exists (select 1 from usuarios where usuario = $2 and ultima_ip = $1) conocida from intentos where t > now() - interval '15 minutes'`, [ip, cuenta]);
  if (n.ip <= MAX_FALLOS.ip && (n.conocida || n.cuenta <= MAX_FALLOS.cuenta)) return id;
  await acierto(id); // un intento bloqueado no alarga el bloqueo
  return null;
}
/** El intento no fue un fallo: se quita. De paso se borran los de hace más de un día. */
const acierto = (id) => db.query(`delete from intentos where id = $1 or t < now() - interval '1 day'`, [id]);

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
  const ip = ipDe(req);
  // el segundo paso cuenta contra la misma cuenta que el primero; sin «:», lo escrito no puede imitar las claves internas (id:5, seg:5)
  const ticket = path === '/api/login/codigo' ? verify(b.ticket, SECRET) : null, cuenta = (ticket ? `id:${ticket.uid}` : String(b.usuario ?? '').trim().toLowerCase().replaceAll(':', '')).slice(0, 80);
  if (path === '/api/login/codigo' && ticket?.paso !== 'mfa') return json(res, 401, { error: 'Vuelve a iniciar sesión' });
  const intento = await intentar(ip, cuenta);
  if (!intento) return json(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
  let u;
  if (path === '/api/login/codigo') {
    // segundo paso: el ticket prueba que la contraseña ya fue correcta hace menos de 5 min
    ({ rows: [u] } = await db.query('select id, nombre, activo, mfa, clave_vence < now() vencida from usuarios where id = $1', [ticket.uid]));
    if (!u?.activo || !u.mfa) return json(res, 401, { error: 'Vuelve a iniciar sesión' });
    if (!checkTotp(u.mfa, b.codigo)) return json(res, 401, { error: 'Código incorrecto' });
    await acierto(intento);
  } else {
    ({ rows: [u] } = await db.query('select id, nombre, clave, activo, mfa, clave_vence < now() vencida from usuarios where usuario = $1', [String(b.usuario ?? '').trim().toLowerCase()]));
    if (!u || !(await checkPassword(String(b.clave ?? ''), u.clave))) return json(res, 401, { error: NOPE });
    await acierto(intento);
    if (!u.activo) return json(res, 403, { error: 'Tu cuenta está desactivada. Habla con el administrador.' });
    if (u.vencida) return json(res, 403, { error: 'Tu contraseña temporal venció (dura 1 día). Pide una nueva al administrador.' });
    if (u.mfa) return json(res, 200, { paso: 'codigo', ticket: sign({ uid: u.id, paso: 'mfa' }, SECRET, Date.now(), 5 * 60e3) });
  }
  // pudo vencer entre la contraseña y el código
  if (u.vencida) return json(res, 403, { error: 'Tu contraseña temporal venció (dura 1 día). Pide una nueva al administrador.' });
  const sid = randomUUID(), token = sign({ uid: u.id, nombre: u.nombre, sid }, SECRET);
  await db.query(`delete from sesiones where vence < now()`);
  await db.query('update usuarios set ultimo_ingreso = now(), ultima_ip = $2 where id = $1', [u.id, ip]);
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
  return tx(async (c) => {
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
    return r.rowCount;
  });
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
    const guardado = await tx(async (c) => {
      // al borrar, primero el respaldo automático: si algo falla no se pierde nada
      const { rows: [r] } = await c.query('insert into yield_respaldos (motivo, usuario, datos) values ($1, $2, $3) returning id, vence', [b.accion === 'borrar' ? 'borrado' : 'manual', me.usuario, d]);
      if (b.accion === 'borrar') {
        await c.query('delete from yield_resumen where (carga = $1 or (carga is null and fecha between $2 and $3 and archivo = $4))', [b.carga, d.carga.desde, d.carga.hasta, d.carga.archivo]);
        await c.query('delete from yield_cargas where id = $1', [b.carga]);
      }
      return r;
    });
    return json(res, 200, guardado);
  }
  return json(res, 400, { error: 'Acción inválida' });
}

/** Acceso compartido: un usuario pide ver lo de otro; un administrador lo da o lo quita (también el lector o el dueño lo quitan). */
async function accesos(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query(`select dueno, lector, estado, creado from accesos where $1 or dueno = $2 or lector = $2 order by estado, creado desc`, [me.admin, me.usuario]);
    // la lista completa, solo al administrador; a los demás, los nombres de las cuentas con las que ya comparten o que les piden acceso.
    // un pedido propio sin aprobar no muestra el nombre: así no se averigua de quién es una cuenta
    const conocidas = [me.usuario, ...rows.flatMap((r) => (r.estado === 'dado' || r.dueno === me.usuario ? [r.dueno, r.lector] : []))];
    const { rows: usuarios } = await db.query('select usuario, nombre from usuarios where ($1 and activo) or usuario = any($2) order by nombre', [me.admin, conocidas]);
    return json(res, 200, { accesos: rows, usuarios });
  }
  const b = await body(req), dueno = String(b.dueno ?? '').trim(), lector = b.accion === 'pedir' ? me.usuario : String(b.lector ?? '');
  if (!dueno || !lector || dueno === lector || dueno.length > 80) return json(res, 400, { error: 'Cuentas inválidas' });
  if (b.accion === 'pedir') {
    // el pedido se guarda y se contesta igual exista o no la cuenta: la respuesta no dice qué usuarios hay. Quien lo aprueba sí lo ve
    const { rows: [n] } = await db.query(`select count(*)::int n from accesos where lector = $1 and estado = 'pedido' and dueno <> $2`, [lector, dueno]);
    if (n.n >= 20) return json(res, 429, { error: 'Ya tienes 20 pedidos sin respuesta. Cancela alguno para pedir otro.' });
    await db.query(`insert into accesos (dueno, lector) values ($1, $2) on conflict do nothing`, [dueno, lector]);
  }
  else if (b.accion === 'dar') {
    if (!me.admin) return json(res, 403, { error: 'Solo un administrador da acceso' });
    const { rows: [n] } = await db.query('select count(*)::int n from usuarios where usuario = any($1)', [[dueno, lector]]);
    if (n.n !== 2) return json(res, 400, { error: 'No hay una cuenta con ese usuario' });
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

const VISTAS_PANTALLA = ['piso', 'dashboard', 'horas', 'reproducir', 'graficos', 'comparativas'];
const MAX_PANTALLAS = 8; // cada una pregunta cada 15 s y recarga sus datos al cambiar: con más, conviene pasar a un aviso por WebSocket
const SOLO_PANTALLA = ['/api/wip/cortes', '/api/wip/hxh', '/api/wip/dias', '/api/wip/flujo', '/api/wip/rutas'];
const huella = (k) => createHash('sha256').update(k).digest();

/** Enlace sin inicio de sesión: la llave del enlace (solo se guarda su huella) abre una sesión de solo lectura de 30 días para esa pantalla. */
async function entrarPantalla(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req), ip = ipDe(req);
  const intento = await intentar(ip);
  if (!intento) return json(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
  // k: la llave de la TV; q: la del QR (celular, 12 h)
  const nombre = typeof b.nombre === 'string' ? b.nombre.toLowerCase() : '', q = typeof b.q === 'string' ? b.q : '', k = q || (typeof b.k === 'string' ? b.k : '');
  const { rows: [p] } = /^[a-z0-9-]{1,60}$/.test(nombre) && k.length >= 30 ? await db.query(`select p.nombre, p.clave, p.qr, p.qr_k, u.id uid from pantallas p join usuarios u on u.usuario = coalesce(p.dueno, p.creador) and u.activo and (u.admin or 'wip' = any(u.areas)) where p.nombre = $1`, [nombre]) : { rows: [] };
  const ok = q ? p?.qr === 'enlace' && p.qr_k && timingSafeEqual(huella(p.qr_k), huella(k)) : p?.clave && timingSafeEqual(Buffer.from(p.clave, 'hex'), huella(k));
  if (!ok) return json(res, 401, { error: q ? 'QR inválido o regenerado: escanea el de la pantalla otra vez' : 'Enlace inválido o regenerado: pide uno nuevo' });
  await acierto(intento);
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
  const guardado = await tx(async (c) => {
    const { rows: [n] } = await c.query('insert into comentarios (usuario, nombre, tipo, texto) values ($1, $2, $3, $4) returning id', [me.usuario, me.nombre, v.tipo, v.texto]);
    for (const a of v.archivos) await c.query('insert into comentario_archivos (comentario, nombre, tipo, bytes, datos) values ($1, $2, $3, $4, $5)', [n.id, a.nombre, a.tipo, a.datos.length, a.datos]);
    return n;
  });
  return json(res, 200, guardado);
}

/** Lo que se guarda en segundo plano (2.70): el área que pide y la ruta de siempre que lo valida y lo guarda. */
const INGESTA = { WIP: ['wip', '/api/wip/cortes', wip], SUBTOTAL: ['wip', '/api/wip/total', wip], VINCULOS: ['wip', '/api/wip/enlaces', wip], QC: ['fallas', '/api/reparaciones', reparaciones] };
/** Una familia nueva del catálogo (X_…) va a la historia por serial. */
async function destino(tipo) {
  if (Object.hasOwn(INGESTA, tipo)) return INGESTA[tipo];
  const { rows: [f] } = await db.query(`select area from familias_archivo where clave = $1 and left(clave, 2) = 'X_'`, [tipo]);
  return f && [f.area, `/eventos?tipo=${tipo}`, eventos];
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
  const s = await current(req);
  if (!s) return json(res, 401, { error: 'Inicia sesión' });
  // una pantalla sin inicio de sesión solo lee el WIP de su dueño y su propia configuración
  if (s.pantalla && (req.method !== 'GET' || !(SOLO_PANTALLA.includes(url.pathname) || (url.pathname === '/api/pantallas' && url.searchParams.get('nombre') === s.pantalla))))
    return json(res, 403, { error: 'Una pantalla solo puede ver su WIP' });
  if (url.pathname.startsWith('/api/seguridad/')) return req.method === 'POST' ? security(req, res, s, url.pathname) : json(res, 405, { error: 'Método no permitido' });
  if (s.limitado) return json(res, 403, { error: 'Completa la seguridad de tu cuenta', seguridad: true });
  // cada área solo para las cuentas que la tienen (el administrador, todas; la pantalla ya está limitada arriba)
  const area = url.pathname.startsWith('/api/wip/') || url.pathname === '/api/ml/chat' ? 'wip' : ['/api/cargas', '/api/resumen', '/api/respaldos'].includes(url.pathname) ? 'yield' : url.pathname === '/api/reparaciones' ? 'fallas' : url.pathname.startsWith('/api/v1/metrics/') ? AREA_METRICA[url.pathname.slice(16)] : null;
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
  if (url.pathname === '/api/pantallas') return pantallas(req, res, s, url);
  if (url.pathname === '/api/ml/chat') return chatWip(req, res);
  if (url.pathname === '/api/ml/ejemplos') return mlEjemplos(req, res, s);
  if (url.pathname === '/api/v1/ml/retrain' || url.pathname === '/api/v1/ml/modelos') return modelosMl(req, res, s, url);
  if (url.pathname === '/api/v1/familias') return familias(req, res, s);
  if (url.pathname === '/api/v1/ingest/similarity') return conexiones(req, res, s);
  if (url.pathname === '/api/v1/ingest' || url.pathname.startsWith('/api/v1/jobs/')) return ingesta(req, res, s, url, destino);
  if (url.pathname === '/api/v1/normalize/report') return reporte(req, res, s, url);
  if (url.pathname.startsWith('/api/v1/metrics/')) return metricas(req, res, s, url);
  if (url.pathname === '/api/archivos') return archivos(req, res, s, url);
  if (url.pathname === '/api/v1/parametros') return parametrosApi(req, res, s);
  if (url.pathname === '/api/uso') return uso(req, res, s);
  if (url.pathname === '/api/feedback') return feedback(req, res, s, url);
  if (url.pathname.startsWith('/api/wip/graph/')) return grafo(req, res, s, url);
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
    return json(res, 200, { filas: await leerResumen(desde, hasta, await visibles(s)) });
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
    json(res, ...deError(e));
  }
}).listen(process.env.PORT || 3001, process.env.LISTEN_HOST, () => // LISTEN_HOST=127.0.0.1 detrás de Nginx; sin ella, todas las interfaces (Render)
  console.log(`Line Control en el puerto ${process.env.PORT || 3001}${db ? ' con base de datos' : ' sin base de datos'}`));
