// Último archivo de cada reporte de Yield y WIP (2.87): vuelve al iniciar sesión, en este equipo o en otro, como el total de subensambles.
// Uno por cuenta y reporte; trae series: solo lo lee su dueño, ni un administrador. Llega ya leído y con las columnas que la app usa.
import { db } from './base.js';
import { body, json } from './comun.js';
import { ARCHIVOS, validateArchivo } from './validate.js';

/** GET /api/archivos (qué hay) · GET ?tipo=WIP (el archivo) · POST { tipo, nombre, cargado, headers, rows } · DELETE ?tipo=WIP. Cada tipo pide su área. */
export async function archivos(req, res, me, url) {
  const suyo = (t) => me.areas.includes(ARCHIVOS[t].area), q = url.searchParams.get('tipo');
  if (q !== null && !Object.hasOwn(ARCHIVOS, q)) return json(res, 400, { error: 'Tipo de archivo desconocido' });
  const sinArea = (t) => json(res, 403, { error: `Tu cuenta no tiene el área ${ARCHIVOS[t].area.toUpperCase()}: pídela a un administrador` });
  if (q !== null && !suyo(q)) return sinArea(q);
  if (req.method === 'GET') {
    if (q !== null) return json(res, 200, { archivo: (await db.query('select nombre, cargado, datos from archivos_cuenta where dueno = $1 and tipo = $2', [me.usuario, q])).rows[0] ?? null });
    return json(res, 200, { archivos: (await db.query('select tipo, cargado from archivos_cuenta where dueno = $1 and tipo = any($2)', [me.usuario, Object.keys(ARCHIVOS).filter(suyo)])).rows });
  }
  if (req.method === 'DELETE') {
    if (q === null) return json(res, 400, { error: 'Falta el tipo de archivo' });
    return json(res, 200, { borradas: (await db.query('delete from archivos_cuenta where dueno = $1 and tipo = $2', [me.usuario, q])).rowCount });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const v = validateArchivo(await body(req, 32 * 1024 * 1024));
  if (v.error) return json(res, 400, v);
  if (!suyo(v.tipo)) return sinArea(v.tipo);
  // dos equipos de la misma cuenta: se queda el cargado más tarde, llegue en el orden que llegue
  const { rowCount } = await db.query(`insert into archivos_cuenta as t (dueno, tipo, nombre, cargado, datos) values ($1, $2, $3, $4, $5)
    on conflict (dueno, tipo) do update set nombre = excluded.nombre, cargado = excluded.cargado, datos = excluded.datos, guardado = now() where t.cargado <= excluded.cargado`, [me.usuario, v.tipo, v.nombre, v.cargado, JSON.stringify(v.datos)]);
  return json(res, 200, { antiguo: !rowCount });
}
