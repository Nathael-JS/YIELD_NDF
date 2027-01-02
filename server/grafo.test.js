import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateGrafo, validateProgramar, validateTiempos } from './validate.js';

const op = (id, machineId = 'M', x = {}) => ({ id, jobId: id[0], operationId: id, machineId, duration: 5, ...x });
const base = () => ({ nodes: [op('a1'), op('a2', 'N'), op('b1')], conjunctiveArcs: [{ id: 'c1', from: 'a1', to: 'a2', kind: 'conjunctive' }], disjunctiveArcs: [{ id: 'd1', a: 'a1', b: 'b1', machineId: 'M', kind: 'disjunctive' }] });

test('validateGrafo: acepta uno bueno y rechaza cada error', () => {
  const con = (f) => { const g = base(); f(g); return validateGrafo(g); };
  assert.deepEqual(validateGrafo(base()), base());
  for (const [f, error] of [
    [(g) => { g.nodes = []; }, /Entre 1/], [(g) => { delete g.conjunctiveArcs; }, /50000/], [(g) => { g.nodes[0].duration = -1; }, /Operación inválida/], [(g) => { g.nodes[0].duration = '5'; }, /Operación inválida/],
    [(g) => { g.nodes[0].metadata = []; }, /Operación inválida/], [(g) => { g.nodes[0] = null; }, /Operación inválida/], [(g) => { g.nodes.push(op('a1')); }, /repetida/],
    [(g) => { g.conjunctiveArcs[0].to = 'x'; }, /Flecha inválida/], [(g) => { g.conjunctiveArcs[0].to = 'a1'; }, /Flecha inválida/], [(g) => { g.disjunctiveArcs[0] = null; }, /Flecha inválida/],
    [(g) => { g.conjunctiveArcs[0].espera = -1; }, /espera/], [(g) => { g.conjunctiveArcs[0].espera = null; }, /espera/], [(g) => { g.disjunctiveArcs[0].id = 'c1'; }, /repetida/], [(g) => { g.disjunctiveArcs[0].b = 'a2'; }, /otra máquina/], [(g) => { g.disjunctiveArcs[0].orientation = 'x'; }, /sentido/],
  ]) assert.match(con(f).error, error);
});

test('validateTiempos y validateProgramar: lo bueno pasa y lo malo no', () => {
  const t = { station: 'FT', segundos: 60 };
  assert.deepEqual(validateTiempos({ tiempos: [t, { ...t, model: 'M' }] }), { id: 0, tiempos: [t, { ...t, model: 'M' }] });
  assert.ok(!validateTiempos({ tiempos: [{ ...t, maquina: 'L1' }] }).error); for (const maquina of ['', 'L 1', 5, null]) assert.ok(validateTiempos({ tiempos: [{ ...t, maquina }] }).error);
  for (const x of [{}, { tiempos: [] }, { tiempos: [t, t] }, { tiempos: [null] }, ...[0, -1, '60', 90000].map((segundos) => ({ tiempos: [{ ...t, segundos }] })), { tiempos: [{ ...t, model: '' }] }, { id: 1.5, tiempos: [t] }]) assert.ok(validateTiempos(x).error, JSON.stringify(x));
  assert.deepEqual(validateProgramar({ rule: 'SPT', maxElapsedMs: 5000 }, ['SPT']), { rule: 'SPT', maxIterations: undefined, maxElapsedMs: 5000 });
  assert.equal(validateProgramar({ priority: 'MO-1' }, ['SPT']).priority, 'MO-1');
  for (const x of [{ rule: 'X' }, { maxIterations: 0 }, { maxElapsedMs: 5001 }, { maxElapsedMs: null }, { priority: ' ' }, { priority: 5 }, { priority: null }]) assert.ok(validateProgramar(x, ['SPT']).error, JSON.stringify(x));
});
