import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambios, categoria, deQc, frases, grano, opcionesFallas, picos, reporte, responsable } from './fallas.ts';
import type { Reparacion } from './reparaciones.ts';

const d = (x: Partial<Reparacion>): Reparacion => ({ prueba: '2026-12-01 08:00:00', serial: 'DEMO1', modelo: 'DEMO-A', mo: 'MO1', estacion: 'ICT', tester: 'ICT-DEMO-01', linea: 'L1',
  codigo: 'T1', descripcion: 'demo open', rc: 'RC01', rcDesc: '', refdes: 'R101', pn: 'RES000001', reparada: '', ...x });

test('opcionesFallas: cada filtro ofrece lo que dejan los demás; ICT solo si lo hay', () => {
  const rs = [d({}), d({ mo: 'MO2', linea: 'L2', descripcion: 'demo short' }), d({ mo: 'MO3', modelo: 'DEMO-B', estacion: 'FT', linea: 'L3' })];
  const sin = { modelo: '', mo: [], linea: '', desde: '', hasta: '', rc: '', tester: '' };
  const a = opcionesFallas(rs, sin);
  assert.deepEqual([a.est, a.opciones.mo, a.opciones.estacion, a.opciones.modelo], ['ICT', ['MO1', 'MO2', 'MO3'], ['FT', 'ICT'], ['DEMO-A', 'DEMO-B']]); // ICT es automática: no esconde MO3
  assert.deepEqual(opcionesFallas(rs, { ...sin, est: 'ICT' }).opciones.mo, ['MO1', 'MO2']);
  const b = opcionesFallas(rs, { ...sin, mo: ['MO3'] }); // la orden no pasó por ICT: no se queda en cero
  assert.deepEqual([b.est, b.opciones.linea, b.opciones.modelo], ['', ['L3'], ['DEMO-B']]);
  const c = opcionesFallas(rs, { ...sin, est: '', desc: 'demo short' });
  assert.deepEqual([c.opciones.mo, c.descripciones], [['MO2'], [['demo open', 2], ['demo short', 1]]]); // la descripción elegida no quita las otras
  assert.deepEqual(opcionesFallas(rs, { ...sin, desde: '2026-12-02' }).opciones.mo, []);
});

test('deQc: una falla por fila, en el día de la prueba', () => {
  const fs = deQc([d({}), d({ descripcion: '', prueba: '2026-12-02 23:59:00' })]);
  assert.deepEqual(fs.map((f) => [f.fecha, f.id.startsWith('DEMO1'), f.descripcion]), [['2026-12-01', true, 'demo open'], ['2026-12-02', true, '(sin descripción)']]);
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
  const fs = deQc([d({}), d({ serial: 'DEMO1', descripcion: 'demo short', prueba: '2026-12-01 10:00:00' }), d({ serial: 'DEMO2', prueba: '2026-12-02 09:00:00', pn: 'CAP000001', linea: 'L2' })]);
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
  assert.ok(frases(r).resumen[0][1].includes('**3** fallas de componente'));
  assert.equal(grano('2026-12-01', '2026-12-16'), 'dia');
  // la misma falla con dos componentes: una falla, dos P/N
  const r2 = reporte(deQc([d({}), d({ pn: 'CAP000001', refdes: 'C5' })]), [], 'dia');
  assert.equal(r2.total, 1);
  assert.equal(r2.paretoPn.length, 2);
  assert.deepEqual(r2.paretoLinea, [['L1', 1]]);
  // modelo con más fallas: tasa contra el TCQS y probabilidad de repetir; TOP1 discreto sin contar tarjetas ni ICs
  assert.equal(r.modelo!.nombre, 'DEMO-A');
  assert.equal(r.modelo!.tasa, 3 / 150);
  assert.equal(r.modelo!.pRepetir, 1 / 2); // DEMO1 falló 2 veces, DEMO2 una
  const r3 = reporte(deQc([d({ pn: 'IC000001' }), d({ pn: 'CAP000001', prueba: '2026-12-01 09:00:00' }), d({ pn: 'IC000001', prueba: '2026-12-01 10:00:00' })]), [], 'dia');
  assert.deepEqual(r3.topPn, ['IC000001', 2]);
  assert.deepEqual(r3.topDiscreto, ['CAP000001', 1]);
  assert.equal(grano('2026-06-01', '2026-12-16'), 'mes');
});

test('summary: responsabilidad, posiciones, top N y periodo incompleto', () => {
  assert.equal(responsable('Workmanship-Termination'), 'Proceso');
  assert.equal(responsable('Componente dañado de proveedor'), 'Parte');
  assert.equal(responsable('NDF'), 'Sin clasificar');
  const fs = deQc([d({ rcDesc: 'Solder joint' }), d({ serial: 'DEMO2', refdes: 'C5', pn: 'CAP000001', rcDesc: 'Component defect', prueba: '2026-12-02 09:00:00' }),
    d({ serial: 'DEMO3', tester: '', prueba: '2026-12-03 09:00:00' })]);
  const r = reporte(fs, [], 'mes', 1);
  assert.deepEqual([r.resp.proceso, r.resp.parte, r.resp.sin], [1, 1, 1]);
  assert.deepEqual(r.tablaRefdes.map((x) => [x.refdes, x.n, x.pn]), [['R101', 2, 'RES000001']]); // top 1
  assert.equal(r.tablaPn.length, 1);
  assert.equal(r.testerSinDato, 1);
  assert.equal(r.parcial, true); // diciembre con datos hasta el día 3
  assert.equal(reporte(fs, [], 'dia').parcial, false);
  const { resumen, acciones } = frases(r);
  assert.ok(resumen.some(([k, v]) => k === 'Responsabilidad' && v.includes('parte **1** contra proceso **1**')));
  assert.ok(acciones.some(([k]) => k === 'Trazabilidad del tester'));
});

test('cambios: entran, salen, suben y bajan contra el periodo anterior', () => {
  const antes = reporte(deQc([d({ refdes: 'R1' }), d({ serial: 'DEMO2', refdes: 'R1' }), d({ serial: 'DEMO3', refdes: 'R2' })]), [], 'dia', 1);
  const ahora = reporte(deQc([d({ refdes: 'R2' }), d({ serial: 'DEMO2', refdes: 'R2' }), d({ serial: 'DEMO3', refdes: 'R3' })]), [], 'dia', 1);
  const pos = cambios(ahora, antes).find((x) => x.nombre.startsWith('Posiciones'))!;
  assert.deepEqual(pos.entran, ['R2']);
  assert.deepEqual(pos.salen, ['R1']);
  assert.deepEqual(pos.suben, [['R2', 1], ['R3', 1]]);
  assert.deepEqual(pos.bajan, [['R1', -2]]);
});

test('picos: al doble o más y con 5 o más de diferencia', () => {
  const muchas = (refdes: string, k: number) => Array.from({ length: k }, (_, i) => d({ serial: `DEMO${refdes}${i}`, refdes, pn: '' }));
  const antes = reporte(deQc([...muchas('R1', 3), ...muchas('R2', 10)]), [], 'dia');
  const ahora = reporte(deQc([...muchas('R1', 9), ...muchas('R2', 15), ...muchas('R3', 5), ...muchas('R4', 4)]), [], 'dia');
  assert.deepEqual(picos(ahora, antes), [['R1', 3, 9], ['R3', 0, 5]]);
});
