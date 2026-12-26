import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, ensambles, porCarga } from './ensambles.ts';
import type { Cell } from './files.ts';

const headers = ['SERIAL_NUMBER', 'MO_NUMBER', 'MODEL_NAME', 'GROUP_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'SN_LINK', 'ESTATUS'];
const f = (sn: string, dia: string, link: string, grupo = 'ICT', mo = 'MO1'): Cell[] => [sn, mo, 'M1', grupo, 'FT', dia, link, 'MAL']; // ESTATUS del Excel: se ignora
const de = (rows: Cell[][], cfg = CONFIG) => ensambles({ headers, rows }, cfg).metricas!;

test('ensambles: ESTATUS desde SN_LINK, una fila por serie (la más reciente) y días hasta la fecha máxima', () => {
  const { filas, metricas: m } = ensambles({ headers, rows: [
    f('A', '2026-01-01 08:00:00', 'STOCKIN'), f('A', '2026-01-09 08:00:00', 'LINK1'), f('A', '2026-01-05 08:00:00', 'STOCKIN'),
    f('B', '2026-01-10 08:00:00', ' stockin '), f('C', '2026-01-04 08:00:00', 'STOCKIN', 'VI'), f('D', '', 'N/A'), f('', '2026-01-10 08:00:00', 'STOCKIN'),
  ] });
  assert.deepEqual(filas.map((x) => [x.serial, x.estatus, x.dias]), [['A', 'ASSY', 1], ['B', 'STOCKIN', 0], ['C', 'STOCKIN', 6], ['D', 'ASSY', null]]);
  assert.deepEqual([m!.total, m!.stockin, m!.assy, m!.repetidas, m!.sinSerie, m!.sinFecha, m!.sinLink], [4, 2, 2, 2, 1, 1, 1]);
  assert.deepEqual(m!.viejas.map((x) => x.serial), ['C', 'A', 'B']);
  assert.equal(m!.promedio, 7 / 3);
  assert.deepEqual(m!.porGrupo, [{ label: 'ICT', stockin: 1, assy: 2, value: 3 }, { label: 'VI', stockin: 1, assy: 0, value: 1 }]);
});

test('ensambles: tendencia de 14 días, 7 contra 7, límite y umbral', () => {
  const rows = Array.from({ length: 14 }, (_, i) => Array.from({ length: i < 7 ? 1 : 2 }, (_, j) => f(`S${i}-${j}`, `2026-03-${String(i + 1).padStart(2, '0')} 10:00:00`, 'STOCKIN'))).flat();
  const m = de(rows);
  assert.deepEqual([m.serie.length, m.serie[0], m.serie[13]], [14, { dia: '2026-03-01', n: 1 }, { dia: '2026-03-14', n: 2 }]);
  assert.deepEqual([m.ult7, m.prev7, m.rumbo, m.sobreLimite, m.alertaEdad], [14, 7, 'sube', 0, true]);
  const c = de(rows, { WIP_LIMIT: 20, DIAS_TENDENCIA: 5, UMBRAL_DIAS: 30 });
  assert.deepEqual([c.serie.length, c.sobreLimite, c.alertaEdad], [5, 1, false]);
  assert.equal(de([f('A', '2026-03-01 10:00:00', 'X')]).rumbo, undefined); // sin periodo anterior
});

test('ensambles: «Otros» junta lo que pasa de 10 y lo de menos del 2 %', () => {
  const m = de([...Array.from({ length: 24 }, (_, i) => f(`a${i}`, '2026-01-01 08:00:00', 'STOCKIN', 'ICT', `MO${String(i % 12).padStart(2, '0')}`)), ...Array.from({ length: 80 }, (_, i) => f(`b${i}`, '2026-01-01 08:00:00', 'L', 'ICT', 'MO-G')), f('z', '2026-01-01 08:00:00', 'L', 'VI', 'MO-G')]);
  assert.deepEqual(m.porMo.map((x) => [x.label, x.value]), [['MO-G', 81], ['Otros', 24]]); // las 12 chicas (2 de 105 cada una) no llegan al 2 %
  assert.deepEqual(m.porGrupo.map((g) => [g.label, g.value]), [['ICT', 104], ['Otros', 1]]);
  const p = de(Array.from({ length: 24 }, (_, i) => f(`a${i}`, '2026-01-01 08:00:00', 'STOCKIN', 'ICT', `MO${String(i % 12).padStart(2, '0')}`)));
  const muchas = de(Array.from({ length: 200 }, (_, i) => f(`c${i}`, '2026-01-01 08:00:00', 'L', 'ICT', `MO${Math.min(i, 198)}`)));
  assert.deepEqual([muchas.porMo.map((x) => x.label), muchas.moMayor.label, muchas.moMayor.value], [['Otros'], 'MO198', 2]); // todas chicas: la mayor se sabe igual
  assert.deepEqual([p.porMo.length, p.porMo.at(-1)!.label, p.porMo.at(-1)!.value], [11, 'Otros', 4]);
});

test('ensambles: sin columnas lo dice; sin filas no falla', () => {
  assert.deepEqual(ensambles({ headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'], rows: [] }).missing, ['MO_NUMBER', 'GROUP_NAME', 'IN_STATION_TIME']);
  const m = de([]);
  assert.deepEqual([m.total, m.promedio, m.serie, m.rumbo], [0, null, [], undefined]);
});

test('ensambles: una fecha imposible cuenta como sin fecha y no rompe el reporte', () => {
  const m = de([f('A', '2026-03-01 10:00:00', 'STOCKIN'), f('B', '2026-13-45 10:00:00', 'L')]);
  assert.deepEqual([m.total, m.sinFecha, m.ref, m.promedio], [2, 1, '2026-03-01 10:00:00', 0]);
});

test('porCarga: un total por día, sin tapar el completo con uno parcial, y el archivo que se ve al final', () => {
  const c = (corte: string, n: number) => ({ corte, stockin: n, assy: 0 }), hoy = { ref: '2026-03-20 10:00:00', total: 110 };
  assert.equal(porCarga([], hoy), undefined);
  assert.equal(porCarga([c('2026-03-20 09:00', 90), c('2026-03-01 09:00', 90), c('2026-03-21 09:00', 90)], hoy), undefined); // mismo día, fuera de la ventana y posterior
  const r = porCarga([c('2026-03-18 15:00', 20), c('2026-03-18 08:00', 100), c('2026-03-19 08:00', 90), c('2026-03-19 16:00', 100)], hoy)!;
  assert.deepEqual([r.serie, r.rumbo, r.parcial], [[{ dia: '2026-03-18', piezas: 100 }, { dia: '2026-03-19', piezas: 100 }, { dia: '2026-03-20', piezas: 110 }], 'sube', false]);
  assert.equal(porCarga([c('2026-03-19 08:00', 100), c('2026-03-19 10:00', 60), c('2026-03-19 12:00', 35)], hoy)!.serie[0].piezas, 60); // cada vez más chicos: contra el mayor del día
  const p = porCarga([c('2026-03-18 08:00', 100), c('2026-03-19 08:00', 100)], { ...hoy, total: 40 })!;
  assert.deepEqual([p.parcial, p.previo, p.rumbo, p.serie.length], [true, 100, undefined, 2]);
});
