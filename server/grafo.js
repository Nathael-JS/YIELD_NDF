// Grafo disyuntivo de WIP (2.80): decide si contesta el modo nuevo o el de siempre. Las rutas /api/wip/ no pasan por aquí.
import { body, json } from './comun.js';
import { validateGrafo } from './validate.js';

/** Solo con la bandera encendida y un `resolver` que termine bien; si no, legacy.
 * shortcut: todavía no hay búsqueda local, así que hoy siempre es legacy; se conecta en la fase 2 pasando `resolver`. */
export function decidir(grafo, resolver, activa = ['1', 'true'].includes(process.env.ENABLE_DISJUNCTIVE_GRAPH)) {
  if (activa && resolver) try { return { ...resolver(grafo), schemaVersion: 1, mode: 'disjunctive' }; } catch (e) { console.error(e); }
  return { schemaVersion: 1, mode: 'legacy' };
}

/** POST /api/v1/wip/graph: un DisjunctiveGraph (src/domain/graph/disjunctiveGraph.ts) → ScheduleResult, o { schemaVersion, mode: 'legacy' }. */
export async function grafo(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  let v;
  try { v = validateGrafo(await body(req)); } catch (e) { if (!(e instanceof SyntaxError)) throw e; v = { error: 'Se esperaba un objeto JSON' }; }
  return v.error ? json(res, 422, v) : json(res, 200, decidir(v));
}
