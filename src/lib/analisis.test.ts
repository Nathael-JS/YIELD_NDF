import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cruzarDfan, pareto, readDfan, readQm, validarQm } from './analisis.ts';

// datos inventados
const qm = readQm({ headers: ['WORK_DATE', 'LINE_NAME', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'TARGET_QTY', 'INPUT_QTY', 'FIRST_PASS_QTY', 'FIRST_FAIL_QTY', 'SECOND_PASS_QTY'],
  rows: [['20260101', 'L1', 'M', 'O1', 'FT', '9', '10', '9', '1', '1'], ['20260101', 'L2', 'M', 'O1', 'FT', '9', '5', '5', '0', '0'], ['20260101', 'L1', 'M', 'O1', 'ICT', '9', '4', '4', '0', '0'], ['x', '', '', '', '', '', '', '', '', '']] });

test('QM: lee, marca filas malas y se valida contra TCQS por día × orden × estación (suma las líneas)', () => {
  assert.equal(qm.recs.length, 3); assert.deepEqual(qm.bad, [5]);
  const r = (group: string, input: number, fp: number) => ({ date: '2026-01-01', model: 'M', mo: 'O1', group, tester: 't', input, fp, ff: input - fp, sp: input - fp });
  const v = validarQm(qm.recs, [r('FT', 15, 14), r('ICT', 3, 3), { ...r('AOI', 1, 1), date: '2026-01-02' }]);
  assert.equal(v.comparados, 2); assert.equal(v.iguales, 1); assert.equal(v.difs[0].clave, '2026-01-01|O1|ICT'); assert.deepEqual(v.dias, ['2026-01-01']);
});

test('DfAn: cruce por serial + estación y Pareto por código y location', () => {
  const d = readDfan({ headers: ['WORK_DATE', 'SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'TEST_CODE', 'ERROR_DESC', 'LOCATION', 'QTY'],
    rows: [['20260101', 'S1', 'M', 'O1', 'FT', 'E1', 'd', 'U1', '1'], ['20260101', 'S2', 'M', 'O1', 'FT', 'E1', 'd', '', '1'], ['20260101', 'S3', 'M', 'O1', 'ICT', 'E2', 'd', 'U2', '1'], ['20260101', '', 'M', 'O1', 'FT', 'E1', 'd', 'U1', '1']] });
  assert.deepEqual(d.bad, [5]);
  const f = (serial: string, group: string) => ({ date: '2026-01-01', model: 'M', mo: 'O1', group, tester: 't', serial, code: 'c', desc: '' });
  const c = cruzarDfan(d.rows, [f('S1', 'FT'), f('S3', 'FT'), f('S9', 'FT')]);
  assert.deepEqual([c.conFalla.length, c.sinFalla.length, c.sinAnalizar.length], [1, 2, 2]);
  assert.deepEqual(pareto(d.rows, (x) => x.code), [{ name: 'E1', total: 2 }, { name: 'E2', total: 1 }]);
  assert.deepEqual(pareto(d.rows.filter((x) => x.code === 'E1'), (x) => x.location).map((x) => x.name), ['U1', '(sin location)']);
});

test('filtrarY: cascada modelo → orden → estación', async () => {
  const { filtrarY } = await import('./analisis.ts');
  const xs = [{ model: 'M1', mo: 'O1', group: 'FT' }, { model: 'M1', mo: 'O2', group: 'ICT' }, { model: 'M2', mo: 'O3', group: 'FT' }];
  const r = filtrarY(xs, { model: ['M1'], mo: [], group: [] });
  assert.equal(r.lista.length, 2); assert.deepEqual(r.opciones.mo, ['O1', 'O2']); assert.deepEqual(r.opciones.model, ['M1', 'M2']); assert.equal(r.activos, 1);
  assert.equal(filtrarY(xs, { model: ['M1'], mo: ['O9'], group: [] }).lista.length, 0); // orden que no existe: vacío, sin fallar
  // de la base: varias órdenes en la misma fila
  const db = [{ model: 'M1', mo: 'O1,O2', group: 'FT' }, { model: 'M1', mo: 'O3', group: 'FT' }], f = { model: [], mo: ['O2'], group: [] }, { cumple } = await import('./analisis.ts');
  assert.deepEqual([filtrarY(db, f).lista.length, filtrarY(db, f).opciones.mo, db.map(cumple(f))], [1, ['O1', 'O2', 'O3'], [true, false]]);
});

test('validarQm: entradas por estación, la de mayor diferencia primero', () => {
  const r = (group: string, input: number, fp: number) => ({ date: '2026-01-01', model: 'M', mo: 'O1', group, tester: 't', input, fp, ff: input - fp, sp: input - fp });
  const v = validarQm(qm.recs, [r('FT', 15, 14), r('ICT', 3, 3)]);
  assert.deepEqual(v.porEstacion[0], { group: 'ICT', qm: 4, tcqs: 3 });
});

test('cruzarDfan: serial + estación repetido cuenta una vez', () => {
  const d = (serial: string) => ({ date: '2026-01-01', serial, model: 'M', mo: 'O1', group: 'FT', code: 'E1', desc: '', location: 'U1', qty: 1 });
  const f = { date: '2026-01-01', model: 'M', mo: 'O1', group: 'FT', tester: 't', serial: 'S1', code: 'c', desc: '' };
  assert.equal(cruzarDfan([d('S1'), d('S1')], [f]).conFalla.length, 1);
});
