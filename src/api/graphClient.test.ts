import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGrafoWip, scheduleGraph } from './graphClient.ts';

const g = { nodes: [{ id: 'a', jobId: 'O', operationId: 'FT', machineId: 'FT', duration: 5 }], conjunctiveArcs: [], disjunctiveArcs: [] };
const rutas = [{ model: 'R', estaciones: [{ station: 'A', rep: false }], retornos: [], saltos: [] }], p = { tiempos: [{ station: 'FT', segundos: 60 }] };
const bien = { '/api/wip/rutas': [200, rutas], '/api/wip/graph/disjunctive': [200, { graph: g }], '/api/wip/graph/schedule': [200, { schemaVersion: 1, mode: 'disjunctive', orientations: {}, topologicalOrder: ['a'], makespan: 5, criticalPath: ['a'], searchMetrics: {} }] };

test('graphClient: apagado no pide el grafo, encendido lo usa y si falla vuelve a las rutas', async (t) => {
  let pedidas: string[] = [], hay: Record<string, unknown[]> = bien;
  t.mock.method(globalThis, 'fetch', async (u: string) => { pedidas.push(u); return Response.json(hay[u][1], { status: hay[u][0] as number }); });
  assert.deepEqual([(await loadGrafoWip(p, {}, false)).mode, pedidas], ['legacy', ['/api/wip/rutas']]);
  pedidas = [];
  const v = await loadGrafoWip(p, {}, true); assert.deepEqual([v.mode, v.makespan, pedidas.filter((x) => x.includes('graph')).length], ['disjunctive', 5, 2]);
  hay = { ...bien, '/api/wip/graph/schedule': [422, { error: 'El grafo tiene un ciclo' }] };
  assert.equal((await loadGrafoWip(p, {}, true)).mode, 'legacy');
  await assert.rejects(scheduleGraph(g), (e: Error & { status: number }) => e.status === 422 && /ciclo/.test(e.message));
});
