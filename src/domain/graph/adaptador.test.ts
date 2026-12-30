import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vistaDe } from './adaptador.ts';
import type { DisjunctiveGraph, ScheduleResult } from './disjunctiveGraph.ts';

const rutas = [{ model: 'R', estaciones: [{ station: 'A', rep: true }, { station: 'B', rep: false }, { station: 'C', rep: false }], retornos: [['R_A', 'B']] as [string, string][], saltos: [['A', 'C']] as [string, string][] }];
const op = (id: string) => ({ id, jobId: id, operationId: 'x', machineId: 'M', duration: 5 });
const g: DisjunctiveGraph = { nodes: [op('a'), op('b')], conjunctiveArcs: [], disjunctiveArcs: [{ id: 'd', a: 'a', b: 'b', machineId: 'M', kind: 'disjunctive' }] };
const r: ScheduleResult = { schemaVersion: 1, mode: 'disjunctive', orientations: { d: 'ba' }, topologicalOrder: ['b', 'a'], makespan: 10, criticalPath: ['b', 'a'], searchMetrics: {} };

test('vistaDe: la misma forma en los dos modos', () => {
  const viejo = vistaDe(rutas), nuevo = vistaDe(rutas, g, r);
  assert.deepEqual([viejo.mode, viejo.nodes.length, viejo.nodes[0].duration, viejo.makespan, viejo.arcs], ['legacy', 3, null, null, [['R|A', 'R|B'], ['R|B', 'R|C'], ['R|A', 'R|C']]]);
  assert.deepEqual([nuevo.mode, nuevo.arcs, nuevo.order, nuevo.makespan], ['disjunctive', [['b', 'a']], ['b', 'a'], 10]);
  assert.deepEqual(Object.keys(viejo).sort(), Object.keys(nuevo).sort());
});

test('vistaDe: sin respuesta o con una que no cuadra, las rutas de siempre', () => {
  const malas = [undefined, { schemaVersion: 1, mode: 'legacy' }, { ...r, schemaVersion: 2 }, { ...r, orientations: {} }, { ...r, orientations: undefined }, { ...r, topologicalOrder: ['b', 'b'] }, { ...r, criticalPath: ['z'] }, { ...r, makespan: null }];
  for (const m of malas) assert.deepEqual(vistaDe(rutas, g, m as ScheduleResult), vistaDe(rutas));
});
