import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGrafoWip, scheduleGraph } from './graphClient.ts';

const g = { nodes: [{ id: 'a', jobId: 'O', operationId: 'FT', machineId: 'FT', duration: 5 }], conjunctiveArcs: [], disjunctiveArcs: [] };
const rutas = [{ model: 'R', estaciones: [{ station: 'A', rep: false }], retornos: [], saltos: [] }], p = { tiempos: [{ station: 'FT', segundos: 60 }] };
const bien: Record<string, unknown[]> = { '/api/wip/graph/health': [200, { enabled: true }], '/api/wip/rutas': [200, rutas], '/api/wip/graph/disjunctive': [200, { graph: g }], '/api/wip/graph/schedule': [200, { schemaVersion: 1, mode: 'disjunctive', orientations: {}, topologicalOrder: ['a'], makespan: 5, criticalPath: ['a'], searchMetrics: {} }] };

test('graphClient: apagado no pide el grafo, encendido lo usa y si falla vuelve a las rutas y dice por qué', async (t) => {
  let pedidas: string[] = [], hay: typeof bien = { ...bien, '/api/wip/graph/health': [200, { enabled: false }] };
  t.mock.method(globalThis, 'fetch', async (u: string) => { pedidas.push(u); return Response.json(hay[u][1], { status: hay[u][0] as number }); });
  const off = await loadGrafoWip(p); assert.deepEqual([off.mode, off.enabled, off.motivo, pedidas], ['legacy', false, undefined, ['/api/wip/rutas', '/api/wip/graph/health']]);
  hay = bien;
  const v = await loadGrafoWip(async () => p); assert.deepEqual([v.mode, v.makespan, v.motivo], ['disjunctive', 5, undefined]);
  const sin = await loadGrafoWip(async () => { throw new Error('sin corte'); }); assert.deepEqual([sin.mode, sin.motivo], ['legacy', 'sin corte']);
  hay = { ...bien, '/api/wip/graph/schedule': [200, { schemaVersion: 1, mode: 'legacy' }] }; assert.match((await loadGrafoWip(p)).motivo!, /no pudo/);
  hay = { ...bien, '/api/wip/graph/schedule': [422, { error: 'El grafo tiene un ciclo' }] };
  const mal = await loadGrafoWip(p); assert.deepEqual([mal.mode, mal.motivo], ['legacy', 'El grafo tiene un ciclo']);
  await assert.rejects(scheduleGraph(g), (e: Error & { status: number }) => e.status === 422 && /ciclo/.test(e.message));
});
