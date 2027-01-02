// Sesión y cuenta propia (2.89, antes en index.js): iniciar y cerrar sesión, el límite de intentos, la contraseña, el MFA y las sesiones abiertas.
import { randomBytes, randomUUID } from 'node:crypto';
import { checkPassword, checkTotp, cookieOf, hashPassword, HOURS, newSecret, otpUri, sign, verify } from './auth.js';
import { db, METAS, PRINCIPAL } from './base.js';
import { body, json, RUTAS_EDITABLES } from './comun.js';

// sin SESSION_SECRET (Render la genera) las sesiones duran hasta que se reinicie el servidor
export const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
export const SECURE = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
// la pantalla de piso usa su propia cookie: abrir su enlace en el navegador de una cuenta no la reemplaza ni la cierra
export const cookie = (value, maxAge, nombre = 'yc_sesion') => `${nombre}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`;
const NOPE = 'Usuario o contraseña incorrectos'; // nunca decir cuál de los dos falló
export const AREAS = ['wip', 'yield', 'fallas'], DEPTOS = ['Calidad', 'Producto', 'Pruebas', 'IT', 'Producción'];

/** Sesión válida de una cuenta que sigue activa (se mira en la base cada vez: desactivar o quitar el rol vale al instante). */
export async function current(req) {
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

const me = (s) => ({ metas: METAS, rutasEditables: RUTAS_EDITABLES, areas: s.areas, depto: s.depto, nombre: s.nombre, usuario: s.usuario, sesion: s.sid, admin: s.admin, principal: s.principal, mfa: s.mfa, debeCambiar: s.debeCambiar, mfaPendiente: s.mfaPendiente });
export const strong = (c) => typeof c === 'string' && c.length >= 12 && c.length <= 200;
export const WEAK = 'La contraseña debe tener al menos 12 caracteres';

export async function security(req, res, s, path) {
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

/** Intentos fallidos en 15 min (en la base: valen tras reiniciar y entre instancias). Por cuenta, porque la IP de x-forwarded-for la puede
 * inventar quien ataca; por IP, con más margen: toda la planta puede salir por la misma. */
export const ipDe = (req) => req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
const MAX_FALLOS = { cuenta: 10, ip: 50 };

/** Anota el intento ANTES de comprobarlo (muchos a la vez no se saltan el límite) y devuelve su id, o null si ya no se permite.
 * Desde la dirección de su último ingreso solo cuenta el límite por IP: así nadie bloquea desde fuera una cuenta ajena. */
export async function intentar(ip, cuenta = null) {
  const { rows: [{ id }] } = await db.query('insert into intentos (ip, cuenta) values ($1, $2) returning id', [ip, cuenta]);
  const { rows: [n] } = await db.query(`select count(*) filter (where ip = $1)::int ip, count(*) filter (where cuenta = $2)::int cuenta,
    exists (select 1 from usuarios where usuario = $2 and ultima_ip = $1) conocida from intentos where t > now() - interval '15 minutes'`, [ip, cuenta]);
  if (n.ip <= MAX_FALLOS.ip && (n.conocida || n.cuenta <= MAX_FALLOS.cuenta)) return id;
  await acierto(id); // un intento bloqueado no alarga el bloqueo
  return null;
}

/** El intento no fue un fallo: se quita. De paso se borran los de hace más de un día. */
export const acierto = (id) => db.query(`delete from intentos where id = $1 or t < now() - interval '1 day'`, [id]);

export async function account(req, res, path) {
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

/** Sesiones activas: las propias (cada quien) o todas (administrador), con IP, navegador y última actividad; cerrar una la borra. */
export async function sesionesApi(req, res, me) {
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
