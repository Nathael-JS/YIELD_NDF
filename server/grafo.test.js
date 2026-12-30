import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decidir } from './grafo.js';
import { validateGrafo } from './validate.js';

const op = (id, machineId = 'M', x = {}) => ({ id, jobId: id[0], operationId: id, machineId, duration: 5, ...x });
const base = () => ({ nodes: [op('a1'), op('a2', 'N'), op('b1')], conjunctiveArcs: [{ id: 'c1', from: 'a1', to: 'a2', kind: 'conjunctive' }], disjunctiveArcs: [{ id: 'd1', a: 'a1', b: 'b1', machineId: 'M', kind: 'disjunctive' }] });

test('validateGrafo: acepta uno bueno y rechaza cada error', () => {
  const con = (f) => { const g = base(); f(g); return validateGrafo(g); };
  assert.deepEqual(validateGrafo(base()), base());
  for (const [f, error] of [
    [(g) => { g.nodes = []; }, /Entre 1/], [(g) => { delete g.conjunctiveArcs; }, /50000/], [(g) => { g.nodes[0].duration = -1; }, /Operación inválida/], [(g) => { g.nodes[0].duration = '5'; }, /Operación inválida/],
    [(g) => { g.nodes[0].metadata = []; }, /Operación inválida/], [(g) => { g.nodes[0] = null; }, /Operación inválida/], [(g) => { g.nodes.push(op('a1')); }, /repetida/],
    [(g) => { g.conjunctiveArcs[0].to = 'x'; }, /Flecha inválida/], [(g) => { g.conjunctiveArcs[0].to = 'a1'; }, /Flecha inválida/], [(g) => { g.disjunctiveArcs[0] = null; }, /Flecha inválida/],
    [(g) => { g.disjunctiveArcs[0].id = 'c1'; }, /repetida/], [(g) => { g.disjunctiveArcs[0].b = 'a2'; }, /otra máquina/], [(g) => { g.disjunctiveArcs[0].orientation = 'x'; }, /sentido/],
    [(g) => { g.conjunctiveArcs.push({ id: 'c2', from: 'a2', to: 'b1', kind: 'conjunctive' }); g.disjunctiveArcs[0].orientation = 'ba'; }, /ciclo/],
  ]) assert.match(con(f).error, error);
});

test('decidir: disyuntivo solo con la bandera y un resultado; si falla, legacy', (t) => {
  t.mock.method(console, 'error', () => {});
  const legacy = { schemaVersion: 1, mode: 'legacy' }, resolver = () => ({ makespan: 10 });
  assert.deepEqual([decidir(base(), resolver, false), decidir(base(), undefined, true), decidir(base(), () => { throw new Error('x'); }, true), decidir(base(), resolver)], [legacy, legacy, legacy, legacy]);
  assert.deepEqual(decidir(base(), resolver, true), { makespan: 10, schemaVersion: 1, mode: 'disjunctive' });
});
