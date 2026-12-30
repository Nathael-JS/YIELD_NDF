import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bonepile, reparacion, agrupar, cambioPorEstacion, cruce, desde, estadoOf, nivel, ordenes, readWip, diaSub, resumenSub, subensambles, stations, urgente, detalleWip, flujoDe, resumenWip, semana, tendencia, turno, ubicar, filtrar, FILTRO0, lugarDe, gruposDe, llegadas, produccion, rangoPiso, enRango, readWipMo } from './wip.ts';
import type { Rec } from './tcqs.ts';

const H = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'TARGET_QTY', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG'];
const row = (sn: string, g: string, at: string, h: number, flag = '0', sec = 'SI') => [sn, 'SA1', 'M1', 10, sec, g, at, h, flag];

test('readWip: sin repetidas, sin terminadas ni empaque, corte = llegada + horas', () => {
  const r = readWip({ headers: H, rows: [
    row('a', 'WC_KIT_PRESSURE', '2026/11/19 06:00:00', 2.2), row('a', 'WC_KIT_PRESSURE', '2026/11/19 06:00:00', 2.2), // fila repetida del MES
    row('b', 'R_WC_KIT_PRESSURE', '2026/11/14 08:00:00', 120.2, '1'), row('c', 'STOCKIN', '2026/11/18 08:00:00', 24.2),
    row('d', 'PACK_CTN', '2026/11/19 08:00:00', 0.2), row('e', 'B28M', '2026/11/19 07:00:00', 1.2, '0', 'SMT'), ['', 'SA1', 'M1', 10, 'SI', 'FT', '', '', '0'],
  ] });
  assert.deepEqual(r.bad, [8]);
  assert.equal(readWip({ headers: H, rows: [row('x', 'FT', '2026/11/19 08:00:00', '0,5' as never)] }).piezas[0].hours, 0.5); // coma decimal
  assert.equal(readWip({ headers: H, rows: [row('x', 'FT', 46345.34374 as never, 0)] }).piezas[0].at, '2026-11-19 08:14:59'); // serial de Excel, al segundo // fila 8 del Excel (con el encabezado)
  assert.deepEqual(r.piezas.map((p) => [p.serial, p.estado, p.blocked]), [['a', 'Línea', false], ['b', 'Reparación', true], ['e', 'Bonpile', false]]);
  assert.deepEqual([r.terminadas.map((p) => p.serial), r.ocultas.map((p) => p.serial)], [['c'], ['d']]);
  assert.equal(r.corte, '2026-11-19 08:12:00');
  const st = stations(r.piezas, [{ date: '2026-11-18', model: 'SA1', mo: 'M1', group: 'WC_KIT_PRESSURE', tester: 't', input: 10, fp: 8, ff: 2, sp: 1 }]);
  assert.deepEqual(st.map((s) => [s.name, s.fpy]), [['B28M', NaN], ['WC_KIT_PRESSURE', 80], ['R_WC_KIT_PRESSURE', NaN]]); // SMT antes que SI
  assert.deepEqual(stations([{ ...r.piezas[0], section: 'ZZ' }, { ...r.piezas[1], section: 'AA' }, { ...r.piezas[2], section: 'ZZ', station: 'X' }], []).map((s) => s.section), ['AA', 'ZZ', 'ZZ']); // secciones desconocidas juntas
  assert.deepEqual(cruce(r.piezas, [{ mo: 'M2' } as Rec]), { soloWip: ['M1'], soloTcqs: ['M2'] });
});

test('criticidad y estados', () => {
  assert.deepEqual([1.9, 2, 19.9, 20, 100].map(nivel), ['ok', 'warn', 'warn', 'bad', 'bad']);
  assert.deepEqual([100, 100.1].map(urgente), [false, true]);
  assert.deepEqual(['HOLD-FT', 'B31M', 'R_ICT', 'REPAIR', 'ICT'].map(estadoOf), ['Hold', 'Bonpile', 'Reparación', 'Reparación', 'Línea']);
});

test('desde: hora, turno (T1 7, T2 15, pendiente 22:30), día y semana desde el lunes', () => {
  const c = '2026-11-19 08:12:00'; // jueves
  assert.deepEqual(['hora', 'turno', 'dia', 'semana', 'todo'].map((v) => desde(c, v as never)),
    ['2026-11-19 07:12:00', '2026-11-19 07:00:00', '2026-11-19 00:00:00', '2026-11-16 00:00:00', '']);
  assert.equal(desde('2026-11-19 03:00:00', 'turno'), '2026-11-18 22:30:00');
  assert.equal(desde('2026-11-19 16:40:00', 'turno'), '2026-11-19 15:00:00');
  assert.equal(desde('2026-11-19 23:10:00', 'turno'), '2026-11-19 22:30:00');
});

test('reporte por orden (sin HOUR): horas hasta la carga, último movimiento y orden de la ruta', () => {
  const H2 = ['SERIAL_NUMBER', 'MO_NUMBER', 'MODEL_NAME', 'SECTION_NAME', 'GROUP_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG'];
  const f = { headers: H2, rows: [
    ['a', '127526', 'SA1', 'SI', 'WC_PRESSURE', 'WC_WATER_FILL', '2026/11/23 08:00:00', '0'],
    ['b', '127526', 'SA1', 'SI', 'WC_WATER_FILL', 'FT', '2026/11/23 09:30:00', '0'],
    ['c', '127526', 'SA1', 'SI', 'FT', 'FATP_VI', '2026/11/21 10:00:00', '0'],
    ['d', '127526', 'SA1', 'SI', 'FATP_VI', 'STOCKIN', '2026/11/22 10:00:00', '0'],
  ] };
  const r = readWip(f, '2026-11-23 10:00:00');
  assert.deepEqual([r.formato, r.fuente, r.ultimo, r.corte], ['por orden', 'carga', '2026-11-23 09:30:00', '2026-11-23 10:00:00']);
  assert.deepEqual(r.piezas.map((p) => [p.serial, p.hours]), [['a', 2], ['b', 0.5], ['c', 48]]);
  // sin hora de carga (archivo guardado antes): hasta el último movimiento
  assert.deepEqual([readWip(f).fuente, readWip(f).piezas[0].hours], ['movimiento', 1.5]);
  // la ruta sale de GROUP_NAME → WIP_GROUP: WC_WATER_FILL → FT → FATP_VI, aunque FT tenga menos piezas
  assert.deepEqual(stations(r.piezas, []).map((s) => s.name), ['WC_WATER_FILL', 'FT', 'FATP_VI']);
  assert.deepEqual(ordenes(r.piezas, r.terminadas, r.ocultas).map((o) => [o.mo, o.n, o.linea, o.terminadas, o.max]), [['127526', 3, 3, 1, 48]]);
});

test('rutas: las estaciones de una misma ruta quedan juntas, la ruta corta primero', () => {
  const P = (s: string, prev: string, station: string) => ({ serial: s, model: 'SA1', mo: 'M', section: 'SI', station, prev, line: '', at: '2026-11-23 08:00:00', hours: 1, blocked: false, estado: 'Línea' as const });
  const ps = [P('a', 'WC_PRESSURE', 'WC_WATER_FILL'), P('b', 'WC_WATER_FILL', 'FT'), P('c', 'FT', 'FATP_VI'), P('d', 'SYS_ASSY_VI', 'J_TAG'), P('e', 'J_TAG', 'ASSY_CHASSIS')];
  assert.deepEqual(stations(ps, []).map((s) => s.name), ['J_TAG', 'ASSY_CHASSIS', 'WC_WATER_FILL', 'FT', 'FATP_VI']);
});

test('WIP general y por orden juntos: las filas sin HOUR se cuentan hasta el corte del general', () => {
  const H3 = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG'];
  const r = readWip({ headers: H3, rows: [['g', 'SA1', 'M1', 'SI', 'FT', '2026/11/19 06:00:00', 2, '0'], ['o', 'SA1', 'M2', 'SI', 'FT', '2026/11/17 08:00:00', null, '0']] });
  assert.equal(r.corte, '2026-11-19 08:00:00');
  assert.deepEqual(r.piezas.map((p) => [p.serial, p.hours]), [['g', 2], ['o', 48]]);
});

test('resumenWip: por estación × modelo, bloqueadas y horas promedio/máxima, de mayor a menor', () => {
  const p = (station: string, model: string, hours: number, blocked = false) => ({ station, model, hours, blocked }) as Parameters<typeof resumenWip>[0]['piezas'][number];
  const r = resumenWip({ piezas: [p('TEST', 'A', 2), p('TEST', 'A', 5, true), p('ASSY', 'A', 1), p('TEST', 'B', 3)] });
  assert.deepEqual(r, [
    { estacion: 'TEST', modelo: 'A', piezas: 2, bloqueadas: 1, horas: 3.5, max: 5 },
    { estacion: 'ASSY', modelo: 'A', piezas: 1, bloqueadas: 0, horas: 1, max: 1 },
    { estacion: 'TEST', modelo: 'B', piezas: 1, bloqueadas: 0, horas: 3, max: 3 },
  ]);
});

test('ubicar: por modelo + estación; si el modelo no está, por la estación sola', () => {
  const pasos = [{ stage: 'SMT/PCBA', board: 'SWB', model: 'M-1', station: 'SPI_B' }, { stage: 'SMT/PCBA', board: 'MGMT', model: 'M-2', station: 'VI' },
    { stage: 'SWB SA', board: 'SWB SA', model: 'SA1', station: 'ASSY_VI' }, { stage: 'SWB SA', board: 'SWB SA', model: 'SA2', station: 'ASSY_VI' }];
  assert.equal(ubicar(pasos, 'SA2', 'ASSY_VI')?.model, 'SA2');
  assert.equal(ubicar(pasos, 'OTRO', 'VI')?.board, 'MGMT');
  assert.equal(ubicar(pasos, 'OTRO', 'NADA'), undefined);
});

test('turno y semana del corte: T1 07:00–15:00, T2 15:00–22:30, pendiente de 22:30 a 07:00; semana ISO', () => {
  assert.deepEqual(['2026-11-27 06:59', '2026-11-27 07:00', '2026-11-27 14:59', '2026-11-27 15:00', '2026-11-27 22:29', '2026-11-27 22:30', '2026-11-28 02:00'].map(turno),
    ['pendiente', 'T1', 'T1', 'T2', 'T2', 'pendiente', 'pendiente']);
  assert.deepEqual(semana('2026-11-27 10:15'), ['2026-W48', 'Sem 48']);
});

test('detalleWip: solo los campos que se guardan, horas a un decimal', () => {
  const p = { serial: 'S1', model: 'M', mo: 'O', section: 'X', station: 'TEST', prev: 'ASSY', line: 'L1', at: '2026-11-27 10:00:00', hours: 2.345, blocked: false, estado: 'Línea' } as const;
  assert.deepEqual(detalleWip([p]), [{ serial: 'S1', model: 'M', mo: 'O', station: 'TEST', prev: 'ASSY', at: '2026-11-27 10:00:00', hours: 2.3, blocked: false }]);
});

test('flujoDe: piezas en su etapa/board/estación en el orden de la ruta, tono por la de en medio, urgentes y «Sin etapa»', () => {
  const pasos = [{ stage: 'SMT', board: 'SWB', model: 'M1', station: 'SPI' }, { stage: 'SMT', board: 'SWB', model: 'M1', station: 'AOI' }, { stage: 'SYS', board: 'FA', model: 'M2', station: 'FT' }];
  const ps = [{ model: 'M1', station: 'AOI', hours: 1 }, { model: 'M1', station: 'AOI', hours: 30 }, { model: 'M2', station: 'FT', hours: 150 }, { model: 'X', station: 'RARA', hours: 5 },
    { model: 'M2', station: 'R_FT', hours: 3 }, { model: 'M1', station: 'LINK_CARRIER_B', hours: 0.5 }];
  const { stages, piezasDe } = flujoDe(pasos, ps);
  assert.deepEqual(stages.map((s) => [s.stage, s.boards.map((b) => [b.board, b.stations.map((x) => `${x.station}:${x.n}:${x.tone}:${x.urgent}`)])]), [
    ['SMT', [['SWB', ['SPI:0:idle:0', 'AOI:2:bad:0', 'LINK_CARRIER_B:1:ok:0']]]], ['SYS', [['FA', ['FT:1:bad:1', 'R_FT:1:warn:0']]]], ['Sin etapa', [['', ['RARA:1:warn:0']]]]]);
  assert.equal(piezasDe('SMT', 'SWB', 'AOI').length, 2);
  // una sola pieza vieja no pinta la estación: cuenta la de en medio, y la vieja queda en `seg`, `urgent` y `max`
  const x = flujoDe(pasos, [1, 1.5, 400].map((hours) => ({ model: 'M1', station: 'SPI', hours }))).stages[0].boards[0].stations[0];
  assert.deepEqual([x.tone, x.urgent, x.seg, x.med, x.max], ['ok', 1, [2, 0, 0, 1], 1.5, 400]);
  assert.equal(flujoDe([], ps).stages[0].stage, 'Sin etapa');
});

test('agrupar: por campo de mayor a menor, por rango de tiempo en orden, y serial por horas', () => {
  const p = (serial: string, station: string, prev: string, hours: number) => ({ serial, model: 'M', mo: 'O1', station, prev, hours });
  const ps = [p('A', 'FT', 'ICT', 1), p('B', 'FT', '', 30), p('C', 'ICT', 'AOI', 400)];
  assert.deepEqual(agrupar(ps, 'station').map((g) => [g.label, g.value]), [['FT', 2], ['ICT', 1]]);
  assert.deepEqual(agrupar(ps, 'prev').map((g) => [g.label, g.value]), [['(sin dato)', 1], ['AOI', 1], ['ICT', 1]]);
  assert.deepEqual(agrupar(ps, 'tiempo').filter((g) => g.value).map((g) => g.label), ['< 2 h', '20–48 h', '> 2 sem']);
  assert.equal(agrupar(ps, 'tiempo').length, 8);
  assert.deepEqual(agrupar(ps, 'serial').map((g) => [g.label, g.value]), [['C', 400], ['B', 30], ['A', 1]]);
});

test('tendencia: por turno (sin el pendiente) con el último corte de cada uno, filtro T1/T2, y por semana', () => {
  const c = (corte: string, piezas: number) => ({ corte, piezas, bloqueadas: 0 });
  const cs = [c('2026-11-27 16:00', 30), c('2026-11-27 08:00', 10), c('2026-11-27 14:00', 12), c('2026-11-27 23:00', 99), c('2026-11-20 09:00', 5)];
  assert.deepEqual(tendencia(cs, 'turno').map((x) => [x.label, x.c.piezas]), [['20/11 T1', 5], ['27/11 T1', 12], ['27/11 T2', 30]]);
  assert.deepEqual(tendencia(cs, 'turno', 'T2').map((x) => x.label), ['27/11 T2']);
  assert.deepEqual(tendencia(cs, 'semana').map((x) => [x.label, x.c.piezas]), [['Sem 47', 5], ['Sem 48', 99]]);
});

test('cambioPorEstacion: suma modelos por estación y ordena por el cambio más grande', () => {
  const r = (estacion: string, piezas: number, bloqueadas = 0) => ({ estacion, piezas, bloqueadas });
  const x = cambioPorEstacion([r('FT', 10), r('FT', 5), r('ICT', 4, 1)], [r('FT', 3), r('ICT', 4), r('CTO', 2)]);
  assert.deepEqual(x.map((y) => [y.estacion, y.antes, y.despues, y.cambio]), [['FT', 15, 3, -12], ['CTO', 0, 2, 2], ['ICT', 4, 4, 0]]);
  assert.equal(x[2].bloqAntes, 1);
});

test('filtrar: en cascada etapa → board → modelo → orden → estación, con el orden de la estructura', () => {
  const pasos = [
    { stage: 'SMT', board: 'SWB', model: 'M1', station: 'SPI' }, { stage: 'SMT', board: 'SWB', model: 'M1', station: 'AOI' },
    { stage: 'Sistema', board: 'Final', model: 'M2', station: 'FT' },
  ];
  const ps = [
    { model: 'M1', mo: 'A', station: 'SPI' }, { model: 'M1', mo: 'B', station: 'R_AOI' },
    { model: 'M2', mo: 'C', station: 'FT' }, { model: 'M2', mo: 'C', station: 'KANBAN_IN' }, { model: 'X9', mo: 'D', station: 'ZZ' },
  ];
  assert.deepEqual(lugarDe(pasos, 'M1', 'R_AOI'), { stage: 'SMT', board: 'SWB' }); // la reparación va con su estación
  assert.deepEqual(lugarDe(pasos, 'M2', 'KANBAN_IN'), { stage: 'Sistema', board: 'Final' }); // fuera del reporte: la de su modelo
  const todo = filtrar(ps, pasos, FILTRO0);
  assert.deepEqual(todo.opciones.stage, ['SMT', 'Sistema', 'Sin etapa']);
  assert.equal(todo.ps.length, 5); assert.equal(todo.activos, 0);
  const sis = filtrar(ps, pasos, { ...FILTRO0, stage: ['Sistema'] });
  assert.deepEqual(sis.ps.map((p) => p.station), ['FT', 'KANBAN_IN']);
  assert.deepEqual(sis.opciones.model, ['M2']); assert.deepEqual(sis.opciones.station, ['FT', 'KANBAN_IN']);
  const uno = filtrar(ps, pasos, { ...FILTRO0, model: ['M1'], station: ['R_AOI'] });
  assert.deepEqual(uno.ps.map((p) => p.mo), ['B']); assert.equal(uno.activos, 2);
  assert.deepEqual(filtrar(ps, [], FILTRO0).opciones.stage, ['Sin etapa']);
  assert.deepEqual(filtrar(ps, pasos, { ...FILTRO0, model: ['M1', 'M2'] }).ps.length, ps.filter((p) => ['M1', 'M2'].includes(p.model)).length); // varios valores: cualquiera de ellos // sin estructura todo es «Sin etapa»
});

test('porHora: llegadas por estación en las últimas horas hasta el corte', async () => {
  const { porHora, ventanaHoras } = await import('./wip.ts');
  const ps = [
    { station: 'FT', at: '2026-11-27 09:59:59' }, { station: 'FT', at: '2026-11-27 10:00:00' }, { station: 'FT', at: '2026-11-27 10:20' },
    { station: 'ICT', at: '2026-11-27 07:59:00' }, { station: 'ICT', at: '' }, { station: 'ICT', at: '2026-11-27 11:00:00' },
  ];
  const w = ventanaHoras('2026-11-27 10:30', '8');
  const r = porHora(ps, w.ini + 5 * 36e5, 3); // ventana 08:00–11:00
  assert.deepEqual(r.cols, ['2026-11-27 08', '2026-11-27 09', '2026-11-27 10']);
  assert.deepEqual(r.filas.get('FT')!.horas.map((h) => h.length), [0, 1, 2]);
  assert.deepEqual([r.filas.get('ICT')!.antes, r.filas.get('ICT')!.horas.flat().length], [2, 0]); // 07:59 y sin hora: antes; 11:00 queda fuera
  assert.deepEqual(porHora([], ventanaHoras('2026-11-27 20:10', 'T2').ini, 8).cols, Array.from({ length: 8 }, (_, i) => `2026-11-27 ${15 + i}`));
  assert.equal(porHora([], ventanaHoras('2026-11-27 20:10', 'T1').ini, 8).cols[0], '2026-11-27 07');
});

test('avance: piezas por estación en el último corte de cada hora y el cambio contra el anterior', async () => {
  const { avance } = await import('./wip.ts');
  const cols = ['2026-11-27 07', '2026-11-27 08', '2026-11-27 09', '2026-11-27 10'];
  const a = avance([
    { corte: '2026-11-27 07:05', filas: [{ k: 'FT', piezas: 99 }] }, // otro corte de la misma hora, más viejo: no cuenta
    { corte: '2026-11-27 07:50', filas: [{ k: 'FT', piezas: 15 }, { k: 'FATP_VI', piezas: 17 }] },
    { corte: '2026-11-27 08:10', filas: [{ k: 'FT', piezas: 10 }, { k: 'FATP_VI', piezas: 12 }, { k: 'KANBAN_IN', piezas: 10 }] },
    { corte: '2026-11-27 10:00', filas: [{ k: 'FT', piezas: 4 }, { k: 'FT', piezas: 2 }] }, // dos modelos: se suman
  ], cols);
  assert.deepEqual(a.de('FT'), [{ v: 15, d: undefined }, { v: 10, d: -5 }, { v: undefined, d: undefined }, { v: 6, d: -4 }]);
  assert.deepEqual(a.de('KANBAN_IN').map((x) => x.d), [undefined, 10, undefined, -10]);
  assert.deepEqual(a.total.map((x) => x.v), [32, 32, undefined, 6]);
  assert.equal(a.cambio, -26);
});

test('flujoDe con todas: el flujo se ve completo con filtros (estaciones sin piezas en 0)', async () => {
  const { flujoDe } = await import('./wip.ts');
  const pasos = [{ stage: 'S', board: 'B', model: 'M', station: 'A' }];
  const todas = [{ model: 'M', station: 'A', hours: 1 }, { model: 'M', station: 'EXTRA', hours: 1 }];
  const r = flujoDe(pasos, todas.slice(0, 1), todas);
  assert.deepEqual(r.stages[0].boards[0].stations.map((s) => [s.station, s.n]), [['A', 1], ['EXTRA', 0]]);
});

test('desfasados: los que se subieron después de un corte más nuevo', async () => {
  const { desfasados } = await import('./wip.ts');
  const c = (id: number, corte: string, subida: string) => ({ id, corte, subida });
  assert.deepEqual([...desfasados([c(1, '2026-11-30 07:10', 'a'), c(2, '2026-11-30 10:11', 'b'), c(3, '2026-11-30 08:00', 'c'), c(4, '2026-11-30 11:00', 'd')])], [3]);
});

test('reproducir: real con corte, estimado sin corte (anterior + entradas − salidas)', async () => {
  const { reproducir } = await import('./wip.ts');
  const r = reproducir([{}, { v: 15 }, {}, {}, { v: 6 }], [undefined, { e: 9, s: 9 }, { e: 1, s: 5 }, { e: 0, s: 20 }, undefined]);
  assert.deepEqual(r, [{ v: undefined, est: false }, { v: 15, est: false }, { v: 11, est: true }, { v: 0, est: true }, { v: 6, est: false }]);
  assert.deepEqual(reproducir([{ v: 3 }, {}], [undefined, { e: 1, s: 0 }]), [{ v: 3, est: false }, { v: undefined, est: false }]); // después del último corte, nada
});

test('produccion: avance por hora, terminadas y estado contra el promedio', async () => {
  const { produccion } = await import('./wip.ts');
  const cols = ['2026-11-30 07', '2026-11-30 08', '2026-11-30 09', '2026-11-30 10', '2026-11-30 11'];
  const m = (hora: string, desde: string, hacia: string, n: number) => ({ hora, desde, hacia, n, modelo: 'M' });
  const r = produccion([m(cols[0], 'FT', 'VI', 100), m(cols[0], 'WC_KIT_PRESSURE', 'STOCKIN', 20), m(cols[0], 'VI', 'STOCKIN', 5), m(cols[1], 'FT', 'VI', 30), m(cols[3], 'FT', 'VI', 60),
    m(cols[3], '', 'SMT', 500), m(cols[3], 'VI', 'VI', 9), m(cols[3], 'VI', '', 9)], cols, cols[3]);
  assert.equal(r.prom, 53.75); // (125 + 30 + 0 + 60) / 4 horas con datos; VI → STOCKIN avanza pero no termina el armado
  assert.deepEqual(r.horas.map((h) => [h.avance, h.terminadas, h.estado]), [[125, 20, 'alza'], [30, 0, 'normal'], [0, 0, 'muerto'], [60, 0, 'normal'], [0, 0, 'sin']]);
  // sin WIP cargado en las 08 y 09: estimadas, sin calificar
  assert.deepEqual(produccion([], cols, cols[3], new Set([cols[0], cols[3]])).horas.map((h) => h.estado), ['muerto', 'est', 'est', 'muerto', 'sin']);
  // con meta (Piso): llegó o no a la meta, sin importar el promedio
  assert.deepEqual(produccion([m(cols[0], 'FT', 'VI', 40), m(cols[1], 'FT', 'VI', 39)], cols, cols[3], undefined, 40).horas.map((h) => h.estado), ['alza', 'baja', 'muerto', 'muerto', 'sin']);
});

test('vigentes: quita de los filtros guardados lo que ya no viene en el WIP', async () => {
  const { vigentes } = await import('./wip.ts');
  const ps = [{ model: 'A', mo: 'MO-1', station: 'FT' }];
  assert.deepEqual(vigentes({ model: [], mo: ['MO-1', 'MO-9'], station: ['ICT'] }, ps), { model: [], mo: ['MO-1'], station: ['ICT'] }); // ICT: no queda ninguno, se deja
});

test('comparar: día contra día y promedio de los días con datos de una semana', async () => {
  const { comparar } = await import('./wip.ts');
  const d = [{ hora: '2026-11-30 07', avance: 10 }, { hora: '2026-11-30 08', avance: 30 }, { hora: '2026-11-29 07', avance: 6 }, { hora: '2026-11-28 07', avance: 2 }];
  assert.deepEqual(comparar(d, ['2026-11-30'], ['2026-11-29'], ['07', '08']), [{ h: '07', a: 10, b: 6 }, { h: '08', a: 30, b: 0 }]);
  assert.deepEqual(comparar(d, ['2026-11-28', '2026-11-29', '2026-11-27'], ['2026-11-30'], ['07']), [{ h: '07', a: 4, b: 10 }]); // 27 sin datos: no cuenta
});

test('Piso: grupos que se turnan', () => {
  assert.deepEqual(gruposDe({ model: [], mo: ['A'], station: [] }), [undefined]); // un solo valor solo filtra
  assert.deepEqual(gruposDe({ model: ['M'], mo: ['A', 'B'], station: ['X', 'Y'] }).map((g) => g && `${g.k}:${g.v}`), ['mo:A', 'mo:B', 'station:X', 'station:Y']);
});

test('cuello: la estación que junta más del 25 % del WIP y pasa de 8 h en promedio', async () => {
  const { cuello } = await import('./wip.ts');
  const p = (station: string, hours: number) => ({ station, hours });
  const ps = [...Array(4).fill(p('FT', 20)), ...Array(8).fill(p('ICT', 2))];
  assert.equal(cuello(ps), undefined); // ICT junta más (8 de 12) pero va rápida: sin aviso
  assert.equal(cuello([...ps, ...Array(6).fill(p('FT', 20))])?.station, 'FT'); // 10 de 18 piezas, 20 h
  assert.equal(cuello(Array(9).fill(p('FT', 20))), undefined); // menos de 10 piezas: no avisa
});

test('colsAnterior: T1 contra el T2 de ayer, T2 contra el T1, 8 h contra las 8 de antes', async () => {
  const { colsAnterior, porHora, ventanaHoras } = await import('./wip.ts');
  const cols = (v: 'T1' | 'T2' | '8') => { const w = ventanaHoras('2026-12-07 16:20', v); return porHora([], w.ini, w.horas).cols; };
  assert.deepEqual([colsAnterior(cols('T1'), 'T1')[0], colsAnterior(cols('T1'), 'T1').at(-1)], ['2026-12-06 15', '2026-12-06 22']);
  assert.deepEqual([colsAnterior(cols('T2'), 'T2')[0], colsAnterior(cols('T2'), 'T2').at(-1)], ['2026-12-07 07', '2026-12-07 14']);
  assert.equal(colsAnterior(cols('8'), '8')[0], '2026-12-07 01');
});

test('contra: WIP contra el turno anterior', async () => {
  const { contra } = await import('./wip.ts');
  const r = contra([...Array(5).fill({ station: 'FT' }), { station: 'ICT' }], [{ station: 'FT', piezas: 2 }, { station: 'ICT', piezas: 4 }, { station: 'AOI', piezas: 1 }]);
  assert.equal(r.antes, 7); assert.equal(r.cambio, -1);
  assert.deepEqual(r.sube, [['FT', 3]]); assert.deepEqual(r.baja, [['ICT', -3], ['AOI', -1]]);
});

test('claveTurno: la noche cruza la medianoche', async () => {
  const { claveTurno } = await import('./wip.ts');
  assert.equal(claveTurno('2026-12-08 02:00'), claveTurno('2026-12-07 23:30'));
  assert.notEqual(claveTurno('2026-12-08 07:10'), claveTurno('2026-12-08 02:00'));
  assert.notEqual(claveTurno('2026-12-07 14:50'), claveTurno('2026-12-07 15:10'));
});

test('llegadas: solo las del turno, una por pieza', () => {
  const cols = ['2026-12-08 07', '2026-12-08 08'];
  const r = llegadas([{ prev: 'SMT', station: 'ICT', at: '2026-12-08 07:10:00' }, { prev: '', station: 'INPUT', at: '2026-12-08 08:59:00' }, { prev: 'A', station: 'B', at: '2026-12-07 22:00:00' }], cols);
  assert.deepEqual(r.map((m) => m.hora), ['2026-12-08 07', '2026-12-08 08']);
  assert.deepEqual(produccion(r, cols, '2026-12-08 08').horas.map((h) => h.avance), [1, 1]);
});

test('rangoPiso: el de la pantalla, o la meta (o el promedio) ±15 %', () => {
  assert.deepEqual(rangoPiso(35, 20), [30, 40]);
  assert.deepEqual(rangoPiso(undefined, 20), [17, 23]);
  assert.deepEqual(rangoPiso(35, 20, [28, 45]), [28, 45]);
  assert.deepEqual([29, 30, 40, 41].map((v) => enRango(v, [30, 40])), ['bajo', 'ok', 'ok', 'alto']);
});

test('readWipMo: una fila por orden con sus piezas por estación, sin la fila de totales', () => {
  const headers = ['MO', 'MODEL', 'SAP_MODEL_NAME', 'PLAN_CODE', 'MO QTY', 'ON_LINE', 'FT', 'R_FT', 'TOTAL_GOOD_QTY', 'Total', 'Not input QTY'];
  const os = readWipMo({ headers, rows: [['DEMO1', 'M-1', 'M-1', 'PLAN', '20', '', '12', '1', '30', '33', '7'], ['Total', '', '', '', '', '', '12', '1', '30', '33', '']] });
  assert.deepEqual(os, [{ mo: 'DEMO1', model: 'M-1', qty: 20, buenas: 30, hold: 0, sinIniciar: 7, estaciones: [{ estacion: 'FT', n: 12 }, { estacion: 'R_FT', n: 1 }] }]);
});

test('subensambles: quita las consumidas y las de otros modelos; stock, reparación y retenidas aparte; lo no iniciado sale del WIP por orden', () => {
  const p = (serial: string, model: string, mo: string, station: string, prev = '') => ({ serial, model, mo, station, prev, section: '', line: '', at: '2026-12-01 08:00:00', hours: 1, blocked: false, estado: estadoOf(station) });
  const ps = [p('S1', 'SWB', 'A', 'STOCKIN'), p('S2', 'SWB', 'A', 'STOCKIN'), p('S3', 'SWB', 'A', 'R_VI'), p('G1', 'MGMT', 'B', 'STOCKIN'), p('G2', 'MGMT', 'B', 'HOLD-STOCKIN'), p('G3', 'MGMT', 'B', 'VI', 'AVI'), p('G4', 'MGMT', 'B', 'AVI'), p('S9', 'SWB', 'A', 'STOCKIN'), p('X1', 'OTRO', 'C', 'VI')];
  const vinc = { headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'], rows: [['S9', 'SWB', 'ENS1'], ['G9', 'MGMT', 'ENS1'], ['S1', 'SWB', 'N/A']] };
  const o = { buenas: 0, hold: 0, estaciones: [] };
  const d = subensambles(ps, vinc, [{ ...o, mo: 'B', model: 'MGMT', qty: 10, sinIniciar: 6 }, { ...o, mo: 'D', model: 'SWB', qty: 5, sinIniciar: 5 }, { ...o, mo: 'E', model: 'SWB', qty: 5, sinIniciar: 0 }, { ...o, mo: 'C', model: 'OTRO', qty: 9, sinIniciar: 9 }]);
  assert.deepEqual([d.enWip, d.consumidas, d.stock, d.rep, d.hold, d.proceso, d.posibles], [8, 1, 3, 1, 1, 2, [{ modelos: ['MGMT', 'SWB'], n: 1 }]]);
  assert.ok(d.estaciones.indexOf('AVI') < d.estaciones.indexOf('VI')); assert.equal(d.estaciones.indexOf('R_VI'), d.estaciones.indexOf('VI') + 1); assert.equal(d.estaciones.at(-1), 'STOCKIN');
  assert.deepEqual(d.grupos.map((g) => [g.model, g.ordenes.map((x) => [x.mo, x.qty, x.sinIniciar, x.total])]), [['MGMT', [['B', 10, 6, 10]]], ['SWB', [['A', undefined, 0, 3], ['D', 5, 5, 5]]]]);
  // las series que abre cada número son tantas como el número
  for (const g of d.grupos) for (const x of g.ordenes) for (const [e, k] of Object.entries(x.n)) assert.equal(d.libres.filter((q) => q.model === g.model && q.mo === x.mo && q.station === e).length, k);
  // orden repetida en el WIP por orden: no infla el total; un tercer modelo que va solo en su ensamble no cambia el par
  const b = { ...o, mo: 'B', model: 'MGMT', qty: 10, sinIniciar: 6 };
  assert.equal(subensambles(ps, vinc, [b, b]).grupos[0].ordenes[0].total, 10);
  assert.deepEqual(subensambles(ps, { ...vinc, rows: [...vinc.rows, ['X9', 'OTRO', 'ENS2']] }).posibles, d.posibles);
  // solo unas órdenes: cuentan esas, sin ensambles posibles; enWip sigue siendo el total (para saber si el WIP trae los modelos)
  const u = subensambles(ps, vinc, [b], ['A']);
  assert.deepEqual([u.grupos.map((g) => g.ordenes.map((x) => x.mo)), u.stock, u.rep, u.hold, u.posibles, u.enWip], [[['A']], d.grupos[1].ordenes[0].n.STOCKIN, 1, 0, [], 8]);
  // en stock con ERROR_FLAG: no está disponible, va con las retenidas en su propia columna
  const f = subensambles(ps.map((x) => (x.serial === 'G1' ? { ...x, blocked: true } : x)), vinc);
  assert.deepEqual([f.stock, f.hold, f.posibles[0].n, f.enWip], [2, 2, 0, 8]); assert.ok(f.estaciones.includes('STOCKIN (con falla)')); assert.equal(f.estaciones.at(-1), 'STOCKIN');
});

test('subensambles: una pieza ya usada que regresó cuenta donde está; solo R_ es reparación', () => {
  const p = (serial: string, station: string, at: string) => ({ serial, model: 'SWB', mo: 'A', station, prev: '', section: '', line: '', at, hours: 1, blocked: false, estado: estadoOf(station) }), t = '2026-12-01 08:00:00';
  const ps = [p('S1', 'R_VI', '2026-12-05 08:00:00'), p('S2', 'B30M', '2026-12-05 08:00:00'), p('S3', 'HOLD-STOCKIN', t), p('S4', 'STOCKIN', '2026-12-05 08:00:00'), p('S5', 'VI', '2026-11-30 08:00:00'), p('S6', 'FG', '2026-12-05 08:00:00')];
  const d = subensambles(ps, { headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SN_LINK', 'IN_STATION_TIME'], rows: ps.map((x) => [x.serial, 'SWB', 'A', 'E', t]) });
  assert.deepEqual([d.rep, d.proceso, d.hold, d.stock, d.consumidas, d.libres.map((x) => x.serial)], [1, 1, 1, 0, 3, ['S1', 'S2', 'S3']]); // S5: el WIP es anterior al vínculo
});

test('reparacion: suma por día y por semana; marca lo incompleto y no inventa días sin movimientos', () => {
  const d = (hora: string, movimientos: number, rep_in: number | null, rep_out: number | null) => ({ hora, movimientos, rep_in, rep_out });
  const ds = [d('2026-12-08 07', 5, 2, 1), d('2026-12-07 08', 9, 3, 0), d('2026-12-07 09', 4, null, null), d('2026-12-09 07', 0, null, null), d('2026-12-14 07', 3, 0, 2)];
  assert.deepEqual(reparacion(ds, 'dia').map((x) => [x.label, x.entradas, x.salidas, x.falta]), [['07/12', 3, 0, true], ['08/12', 2, 1, false], ['14/12', 0, 2, false]]);
  assert.deepEqual(reparacion(ds, 'semana').map((x) => [x.entradas, x.salidas, x.falta]), [[5, 1, true], [0, 2, false]]);
});

test('resumenSub y diaSub: una fila por orden (también las ya consumidas) y el cambio contra el día guardado anterior', () => {
  const p = (serial: string, mo: string, station: string, blocked = false) => ({ serial, model: 'SWB', mo, station, prev: '', section: '', line: '', at: '2026-12-01 08:00:00', hours: 1, blocked, estado: estadoOf(station) });
  const vinc = { headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'], rows: [['S9', 'SWB', 'ENS1']] };
  const fs = resumenSub(subensambles([p('S1', 'A', 'STOCKIN'), p('S2', 'A', 'STOCKIN', true), p('S3', 'A', 'R_VI'), p('S4', 'A', 'VI'), p('S9', 'B', 'STOCKIN')], vinc), false);
  assert.deepEqual(fs, [{ modelo: 'SWB', orden: 'A', stock: 1, proceso: 1, rep: 1, hold: 1, consumidas: 0, sin_iniciar: null }, { modelo: 'SWB', orden: 'B', stock: 0, proceso: 0, rep: 0, hold: 0, consumidas: 1, sin_iniciar: null }]);
  const dias = [{ ...fs[0], dia: '2026-12-01' }, { ...fs[1], dia: '2026-12-03' }, { ...fs[1], orden: 'C', dia: '2026-12-03' }];
  const d = diaSub(dias, '2026-12-03');
  assert.equal(d.antes, '2026-12-01');
  assert.deepEqual(d.ordenes.map((o) => [o.orden, !!o.ayer, !!o.hoy]), [['A', true, false], ['B', false, true], ['C', false, true]]);
  assert.equal(diaSub(dias, '2026-12-01').antes, '');
});

test('bonepile: el último corte de cada día por modelo; un WIP parcial del mismo día no cuenta', () => {
  const c = (corte: string, piezas: number, ...xs: [string, string, number][]) => ({ corte, piezas, bonepile: xs.map(([estacion, modelo, k]) => ({ estacion, modelo, piezas: k })) });
  const ds = bonepile([c('2026-12-08 20:00:00', 10, ['B28M', 'A', 1]), c('2026-12-08 15:00:00', 100, ['B28M', 'A', 4], ['B30M', 'A', 2], ['B31M', 'B', 3]), c('2026-12-08 08:00:00', 90, ['B28M', 'A', 9]), c('2026-12-07 15:00:00', 0)]);
  assert.deepEqual(ds, [{ dia: '2026-12-07', corte: '2026-12-07 15:00:00', piezas: 0, modelos: {} }, { dia: '2026-12-08', corte: '2026-12-08 15:00:00', piezas: 100, modelos: { A: [4, 2, 0], B: [0, 0, 3] } }]);
});

test('rumboWip y sinHuecos: último contra el promedio de los 6 anteriores, sin cortes parciales', async () => {
  const { rumboWip, sinHuecos } = await import('./wip.ts');
  assert.equal(rumboWip([100, 100, 106]), 'sube');
  assert.equal(rumboWip([100, 100, 94]), 'baja');
  assert.equal(rumboWip([900, 100, 100, 100, 100, 100, 100, 102]), 'estable'); // el 900 ya no cuenta
  assert.equal(rumboWip([100]), undefined);
  assert.equal(rumboWip([0, 5]), undefined);
  const v = (xs: number[]) => sinHuecos(xs.map((piezas) => ({ piezas }))).map((x) => x.piezas);
  assert.deepEqual(v([100, 10, 110]), [100, 110]); // un WIP de una orden
  assert.deepEqual(v([500, 40, 45, 510]), [500, 510]); // dos seguidos
  assert.deepEqual(v([100, 40, 42]), [100, 40, 42]); // una baja real se queda
});

test('atasco: el cuello de botella; si no hay, la que suma más horas; nunca una retenida ni con una sola estación', async () => {
  const { atasco } = await import('./wip.ts'), p = (station: string, k: number, hours: number) => Array.from({ length: k }, () => ({ station, hours }));
  assert.deepEqual(atasco([...p('A', 12, 20), ...p('B', 5, 1), ...p('HOLD-A', 50, 500)]), { station: 'A', cuello: true });
  assert.deepEqual(atasco([...p('A', 6, 2), ...p('B', 5, 90), ...p('C', 5, 3), ...p('D', 5, 3), ...p('E', 5, 3)]), { station: 'B', cuello: false });
  assert.equal(atasco([...p('A', 12, 20), ...p('R_A', 12, 20)]), undefined);
});

test('proximoCorte: último + mediana de los lapsos; sin tres lapsos normales no se estima', async () => {
  const { proximoCorte, avanzaron } = await import('./wip.ts'), c = (...xs: string[]) => xs.map((corte) => ({ corte }));
  assert.equal(proximoCorte(c('2026-12-28 07:35', '2026-12-27 22:00', '2026-12-27 21:00', '2026-12-27 20:00', '2026-12-27 18:55')), '2026-12-28 08:35'); // la noche no cuenta
  assert.equal(proximoCorte(c('2026-12-28 07:35', '2026-12-28 06:35')), undefined);
  assert.equal(proximoCorte([]), undefined);
  assert.equal(avanzaron([{ desde: 'A', hacia: 'B', n: 3 }, { desde: '', hacia: 'A', n: 5 }, { desde: 'B', hacia: '', n: 2 }, { desde: 'B', hacia: 'B', n: 9 }]), 3);
});

test('modelosPorHora: suma por modelo solo lo que avanzó y cuadra con produccion', async () => {
  const { modelosPorHora, produccion } = await import('./wip.ts'), h = '2026-12-28 07', x = (desde: string, hacia: string, modelo: string, n: number) => ({ desde, hacia, modelo, n, hora: h });
  const movs = [x('A', 'B', 'M1', 5), x('B', 'C', 'M2', 9), x('C', 'D', 'M1', 6), x('', 'A', 'M1', 50), x('A', 'A', 'M2', 50)];
  assert.deepEqual(modelosPorHora(movs).get(h), [['M1', 11], ['M2', 9]]);
  assert.equal(produccion(movs, [h], h).horas[0].avance, 20);
});
