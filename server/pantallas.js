// Pantallas de piso (2.89, antes en index.js): las de cada cuenta y su enlace sin inicio de sesión.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { sign } from './auth.js';
import { db } from './base.js';
import { body, json } from './comun.js';
import { acierto, cookie, intentar, ipDe, SECRET } from './sesion.js';

const VISTAS_PANTALLA = ['piso', 'dashboard', 'horas', 'reproducir', 'graficos', 'comparativas'];
const MAX_PANTALLAS = 8; // cada una pregunta cada 15 s y recarga sus datos al cambiar: con más, conviene pasar a un aviso por WebSocket
export const SOLO_PANTALLA = ['/api/wip/cortes', '/api/wip/hxh', '/api/wip/dias', '/api/wip/flujo', '/api/wip/rutas'];
const huella = (k) => createHash('sha256').update(k).digest();

/** Enlace sin inicio de sesión: la llave del enlace (solo se guarda su huella) abre una sesión de solo lectura de 30 días para esa pantalla. */
export async function entrarPantalla(req, res) {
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
export async function pantallas(req, res, me, url) {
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
