import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoria, deQc, frases, grano, reporte } from './fallas.ts';
import type { Reparacion } from './reparaciones.ts';

const d = (x: Partial<Reparacion>): Reparacion => ({ prueba: '2026-12-01 08:00:00', serial: 'DEMO1', modelo: 'DEMO-A', mo: 'MO1', estacion: 'ICT', tester: 'ICT-DEMO-01', linea: 'L1',
  codigo: 'T1', descripcion: 'demo open', rc: 'RC01', rcDesc: '', refdes: 'R101', pn: 'RES000001', reparada: '', ...x });

test('deQc: una falla por fila, en el día de la prueba', () => {
  const fs = deQc([d({}), d({ descripcion: '', prueba: '2026-12-02 23:59:00' })]);
  assert.deepEqual(fs.map((f) => [f.fecha, f.qty, f.descripcion]), [['2026-12-01', 1, 'demo open'], ['2026-12-02', 1, '(sin descripción)']]);
});

test('categoria por prefijo', () => {
  assert.equal(categoria('RES001'), 'Resistor');
  assert.equal(categoria('CAP9'), 'Capacitor');
  assert.equal(categoria('MTCJ1'), 'Código genérico (MTC)');
  assert.equal(categoria('SA0123'), 'Tarjeta o ensamble');
  assert.equal(categoria(''), 'Sin P/N');
  assert.equal(categoria('ZZZ'), 'Otro');
});

test('reporte: totales, tasa con entradas del TCQS y repetidos', () => {
  const fs = deQc([d({}), d({ serial: 'DEMO1', descripcion: 'demo short' }), d({ serial: 'DEMO2', prueba: '2026-12-02 09:00:00', pn: 'CAP000001', linea: 'L2' })]);
  const r = reporte(fs, [{ fecha: '2026-12-01', modelo: 'DEMO-A', estacion: 'ICT', entradas: 100 }, { fecha: '2026-12-02', modelo: 'DEMO-A', estacion: 'ICT', entradas: 50 },
    { fecha: '2026-12-01', modelo: 'OTRO', estacion: 'ICT', entradas: 999 }], 'dia');
  assert.equal(r.total, 3);
  assert.equal(r.seriales, 2);
  assert.equal(r.entradas, 150); // el modelo sin fallas no cuenta
  assert.equal(r.tasa, 3 / 150);
  assert.deepEqual(r.repetidos, [['DEMO1', 2]]);
  assert.deepEqual(r.topPn, ['RES000001', 2]);
  assert.deepEqual(r.periodos.map((p) => p.n), [2, 1]);
  assert.equal(r.pnLinea.celdas[0][0], 2);
  assert.ok(frases(r).resumen[0].startsWith('3 fallas'));
  assert.equal(grano('2026-12-01', '2026-12-16'), 'dia');
  assert.equal(grano('2026-06-01', '2026-12-16'), 'mes');
});
