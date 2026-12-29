import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accionesRep, QC_REQUIRED, readQc, reporteRep } from './reparaciones.ts';
import { when } from './tcqs.ts';

const fila = (x: Record<string, string> = {}) => QC_REQUIRED.map((c) => ({ SERIAL_NUMBER: 'DEMO0001', MO_NUMBER: 'MO1', MODEL_NAME: 'DEMO-A', TEST_TIME: '2026-12-01 08:00:00',
  TEST_CODE: 'T1', TEST_STATION: 'ICT-DEMO-01', TEST_GROUP: 'ICT', TEST_LINE: 'L1', REPAIR_TIME: '2026-12-02 08:00:00', REASON_CODE: 'RC01', REASON_DESC: 'Dañado',
  ERROR_ITEM_CODE: 'RES000001', LOCATION_CODE: 'R101', ERROR_DESC: 'demo open', ...x }[c] ?? ''));

test('hora lee texto y fechas de Excel', () => {
  assert.equal(when('2026-12-01 07:47'), '2026-12-01 07:47:00');
  assert.equal(when(new Date(Date.UTC(2026, 11, 1, 7, 47, 27))), '2026-12-01 07:47:27');
  assert.equal(when('ayer'), '');
});

test('readQc quita repetidas, N/A y reparaciones antes de la prueba', () => {
  const f = { headers: [...QC_REQUIRED], rows: [fila(), fila(), fila({ SERIAL_NUMBER: 'DEMO0002', LOCATION_CODE: 'N/A', REPAIR_TIME: '2026-11-30 08:00:00' }), fila({ SERIAL_NUMBER: '' })] };
  const r = readQc(f);
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.bad, [5]);
  const d2 = r.rows.find((x) => x.serial === 'DEMO0002')!;
  assert.equal(d2.refdes, '');
  assert.equal(d2.reparada, '');
  assert.deepEqual(readQc({ headers: ['SERIAL_NUMBER'], rows: [] }).missing.length, QC_REQUIRED.length - 1);
});

test('reporteRep: mediana, lentas, Paretos y matriz', () => {
  const { rows } = readQc({ headers: [...QC_REQUIRED], rows: [fila(), fila({ SERIAL_NUMBER: 'DEMO0002', REPAIR_TIME: '2026-12-05 08:00:00', TEST_STATION: 'ICT-DEMO-02' }), fila({ SERIAL_NUMBER: 'DEMO0003', REPAIR_TIME: '' })] });
  const r = reporteRep(rows);
  assert.equal(r.reparadas, 2);
  assert.equal(r.pendientes, 1);
  assert.equal(r.lentas, 1);
  assert.equal(r.mediana, 96);
  assert.deepEqual(r.paretoRefdes, [['R101', 3]]);
  assert.deepEqual(r.refdesTester.celdas, [[2, 1]]);
  assert.ok(accionesRep(r).some(([k]) => k === 'Sin reparación'));
});

test('una falla con varios componentes cuenta una vez', () => {
  const { rows } = readQc({ headers: [...QC_REQUIRED], rows: [fila(), fila({ LOCATION_CODE: 'R102', ERROR_ITEM_CODE: 'RES000002' }), fila({ LOCATION_CODE: 'C5', ERROR_ITEM_CODE: 'CAP000001', REPAIR_TIME: '' })] });
  assert.equal(rows.length, 3);
  const r = reporteRep(rows);
  assert.equal(r.total, 1);
  assert.equal(r.pendientes, 0); // otra fila de la misma falla sí tiene reparación
  assert.equal(r.paretoRefdes.length, 3);
  assert.deepEqual(r.paretoTester, [['ICT-DEMO-01', 1]]);
});
