import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambioFallas } from './cambioFallas.js';

const f = (serial, codigo, pn, reparada = '', estacion = 'ICT', modelo = 'DEMO-A') => ({ serial, prueba: '2026-12-01 08:00:00', codigo, pn, reparada, estacion, modelo });

test('nuevas, reparadas y las que ya no vienen, por falla y no por fila', () => {
  const antes = [f('S1', 'T1', 'RES1'), f('S1', 'T1', 'CAP1'), f('S2', 'T1', 'RES1'), f('S3', 'T7', 'RES1', '2026-12-01 09:00:00')];
  const ahora = [f('S1', 'T1', 'RES1', '2026-12-01 10:00:00'), f('S1', 'T1', 'CAP1', '2026-12-01 10:00:00'), f('S3', 'T7', 'RES1', '2026-12-01 09:00:00'),
    f('S4', 'T2', 'IND1', '', 'FCT', 'DEMO-B'), f('S5', 'T2', 'IND1', '', 'FCT', 'DEMO-B'), f('S5', 'T2', 'RES9', '', 'FCT', 'DEMO-B')];
  const c = cambioFallas(antes, ahora);
  assert.equal(c.antes, 3); assert.equal(c.ahora, 4);
  assert.equal(c.nuevas, 2); assert.equal(c.salieron, 1); assert.equal(c.reparadas, 1);
  assert.deepEqual(c.porEstacion, [['FCT', 2]]); assert.deepEqual(c.porModelo, [['DEMO-B', 2]]);
  assert.deepEqual(c.porPn, [['IND1', 2], ['RES9', 1]]);
});

test('sin carga anterior: todo es nuevo', () => {
  const c = cambioFallas([], [f('S1', 'T1', 'RES1')]);
  assert.equal(c.antes, 0); assert.equal(c.nuevas, 1); assert.equal(c.salieron, 0); assert.equal(c.reparadas, 0);
});

test('una falla con una fila aún sin reparar no cuenta como reparada', () => {
  const c = cambioFallas([f('S1', 'T1', 'RES1'), f('S1', 'T1', 'CAP1')], [f('S1', 'T1', 'RES1', '2026-12-01 10:00:00'), f('S1', 'T1', 'CAP1')]);
  assert.equal(c.reparadas, 0);
});
