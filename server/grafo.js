// Grafo disyuntivo de WIP (2.81), detrás de ENABLE_DISJUNCTIVE_GRAPH. Las demás rutas de /api/wip/ no pasan por aquí.
import { db } from './base.js';
import { body, ESTATICO, json, RUTAS_EDITABLES, VE, visibles } from './comun.js';
import { validateGrafo, validateProgramar, validateTiempos } from './validate.js';

const MAX = 16 * 1024 * 1024; // 5000 lotes y 50 mil flechas de cada tipo
// Node quita los tipos al cargarlo, como en metricas.js
const lib = async () => ({ ...(await import('../src/domain/graph/construir.ts')), ...(await import('../src/domain/graph/busqueda.ts')) });
const legacy = { schemaVersion: 1, mode: 'legacy' };

/** GET /api/wip/graph/health · GET y POST …/tiempos (los cambia un administrador; van en `ajustes`) ·
 * POST …/disjunctive { id?, tiempos? } → el grafo de un corte guardado, con esos tiempos o los de la base · POST …/schedule { graph, rule?, maxIterations?, maxElapsedMs?, priority? } → ScheduleResult.
 * Con la bandera apagada solo contesta health; las otras son 404, como antes de existir. */
export async function grafo(req, res, me, url) {
  const cual = url.pathname.slice('/api/wip/graph/'.length), enabled = ['1', 'true'].includes(process.env.ENABLE_DISJUNCTIVE_GRAPH);
  if (cual === 'health') return req.method === 'GET' ? json(res, 200, { ...legacy, ...(enabled ? { mode: 'disjunctive' } : {}), enabled }) : json(res, 405, { error: 'Método no permitido' });
  if (!enabled || !['tiempos', 'disjunctive', 'schedule'].includes(cual)) return json(res, 404, { error: 'No encontrado' });
  const guardados = async () => (await db.query("select valor, usuario, guardado from ajustes where clave = 'tiempos'")).rows[0];
  if (cual === 'tiempos' && req.method === 'GET') { const t = await guardados(); return json(res, 200, { tiempos: t?.valor ?? [], usuario: t?.usuario, guardado: t?.guardado }); }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (cual === 'tiempos' && !me.admin) return json(res, 403, { error: 'Solo un administrador cambia los tiempos' });
  if (cual === 'tiempos' && !RUTAS_EDITABLES) return json(res, 403, { error: ESTATICO });
  let b, m;
  try { b = await body(req, MAX); } catch (e) { if (!(e instanceof SyntaxError)) throw e; return json(res, 422, { error: 'Se esperaba un objeto JSON' }); }
  if (cual === 'tiempos') {
    const v = validateTiempos(b ?? {});
    if (v.error) return json(res, 422, v);
    await db.query(`insert into ajustes (clave, valor, usuario) values ('tiempos', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`, [JSON.stringify(v.tiempos), me.usuario]);
    return json(res, 200, { tiempos: v.tiempos });
  }
  try { m = await lib(); } catch (e) { console.error(e); return json(res, 503, { error: 'El grafo necesita Node 22.18 o más nuevo' }); }

  if (cual === 'schedule') {
    const o = validateProgramar(b, m.REGLAS), g = o.error ? o : validateGrafo(b.graph);
    if (g.error) return json(res, 422, g);
    if (!m.isAcyclic(g)) return json(res, 422, { error: 'El grafo tiene un ciclo' });
    if (o.priority && !g.nodes.some((x) => m.ordenDe(x) === o.priority)) return json(res, 422, { error: `La orden ${o.priority} no tiene lotes en este grafo` });
    try { return json(res, 200, await m.localSearch(g, o)); } catch (e) { console.error(e); return json(res, 200, legacy); }
  }
  const tiempos = b.tiempos ?? (await guardados())?.valor;
  if (!tiempos) return json(res, 422, { error: 'Faltan los tiempos por estación: un administrador los guarda en Base de datos' });
  const v = validateTiempos({ ...b, tiempos });
  if (v.error) return json(res, 422, v);
  const { rows: [c] } = await db.query(`select id, archivo, corte, detalle from wip_cortes where ${VE(1)} and case when $2 > 0 then id = $2 else dueno = $3 end order by corte desc, id desc limit 1`, [await visibles(me), v.id, me.usuario]);
  if (!c) return json(res, 404, { error: 'Corte no encontrado' });
  if (!c.detalle.length) return json(res, 422, { error: 'Ese corte ya no tiene sus piezas: elige el último de su turno' });
  const { rows } = await db.query('select ruta from wip_rutas order by modelo');
  let r;
  try { r = m.construirGrafo(c.detalle, v.tiempos, rows.map((x) => x.ruta)); } catch (e) { if (!(e instanceof RangeError)) throw e; return json(res, 422, { error: e.message }); }
  if (!r.graph.nodes.length) return json(res, 422, { error: 'Ninguna pieza en línea está en una estación con tiempo' });
  return json(res, 200, { schemaVersion: 1, mode: 'disjunctive', corte: { id: c.id, archivo: c.archivo, corte: c.corte }, ...r });
}
