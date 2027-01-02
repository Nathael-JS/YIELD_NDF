// Cuentas y acceso compartido (2.89, antes en index.js).
import { hashPassword } from './auth.js';
import { db, PRINCIPAL, tx } from './base.js';
import { body, json } from './comun.js';
import { AREAS, DEPTOS, strong, WEAK } from './sesion.js';

// Administración de cuentas. Los administradores gestionan usuarios; solo la cuenta principal (super administrador)
// da o quita el rol de administrador, borra cuentas y toca a otros administradores.
export async function accounts(req, res, me) {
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

/** Acceso compartido: un usuario pide ver lo de otro; un administrador lo da o lo quita (también el lector o el dueño lo quitan). */
export async function accesos(req, res, me) {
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
