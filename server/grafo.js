// Grafo disyuntivo de WIP (2.81), detrás de ENABLE_DISJUNCTIVE_GRAPH. Las demás rutas de /api/wip/ no pasan por aquí.
import { db } from './base.js';
import { body, json, VE, visibles } from './comun.js';
import { validateGrafo, validateProgramar, validateTiempos } from './validate.js';

const MAX = 16 * 1024 * 1024; // 5000 lotes y 50 mil flechas de cada tipo
// Node quita los tipos al cargarlo, como en metricas.js
const lib = async () => ({ ...(await import('../src/domain/graph/construir.ts')), ...(await import('../src/domain/graph/busqueda.ts')) });
const legacy = { schemaVersion: 1, mode: 'legacy' };

/** GET /api/wip/graph/health · POST …/disjunctive { id?, tiempos } → el grafo de un corte guardado · POST …/schedule { graph, rule?, maxIterations?, maxElapsedMs? } → ScheduleResult.
 * Con la bandera apagada solo contesta health; las otras dos son 404, como antes de existir. */
export async function grafo(req, res, me, url) {
  const cual = url.pathname.slice('/api/wip/graph/'.length), enabled = ['1', 'true'].includes(process.env.ENABLE_DISJUNCTIVE_GRAPH);
  if (cual === 'health') return req.method === 'GET' ? json(res, 200, { ...legacy, ...(enabled ? { mode: 'disjunctive' } : {}), enabled }) : json(res, 405, { error: 'Método no permitido' });
  if (!enabled || !['disjunctive', 'schedule'].includes(cual)) return json(res, 404, { error: 'No encontrado' });
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  let b, m;
  try { b = await body(req, MAX); } catch (e) { if (!(e instanceof SyntaxError)) throw e; return json(res, 422, { error: 'Se esperaba un objeto JSON' }); }
  try { m = await lib(); } catch (e) { console.error(e); return json(res, 503, { error: 'El grafo necesita Node 22.18 o más nuevo' }); }

  if (cual === 'schedule') {
    const o = validateProgramar(b, m.REGLAS), g = o.error ? o : validateGrafo(b.graph);
    if (g.error) return json(res, 422, g);
    if (!m.isAcyclic(g)) return json(res, 422, { error: 'El grafo tiene un ciclo' });
    try { return json(res, 200, await m.localSearch(g, o)); } catch (e) { console.error(e); return json(res, 200, legacy); }
  }
  const v = validateTiempos(b);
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
