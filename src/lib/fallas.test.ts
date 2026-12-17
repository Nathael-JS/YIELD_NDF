import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoria, deDfan, frases, grano, reporte } from './fallas.ts';
import type { Dfan } from './analisis.ts';

const d = (x: Partial<Dfan>): Dfan => ({ date: '2026-12-01', serial: 'DEMO1', model: 'DEMO-A', mo: 'MO1', group: 'ICT', code: 'T1', desc: 'demo open', location: 'RES000001', qty: 1, line: 'L1', ...x });

test('deDfan agrupa la misma falla y limpia P/N vacío', () => {
  const fs = deDfan([d({}), d({}), d({ location: '(sin location)', serial: 'DEMO2' })]);
  assert.equal(fs.length, 2);
  assert.equal(fs.find((f) => f.serial === 'DEMO1')!.qty, 2);
  assert.equal(fs.find((f) => f.serial === 'DEMO2')!.pn, '');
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
  const fs = deDfan([d({}), d({ serial: 'DEMO1', desc: 'demo short' }), d({ serial: 'DEMO2', date: '2026-12-02', location: 'CAP000001', line: 'L2' })]);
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
