import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESTADOS, porEmpacar, readTotal, SIN_FILTRO, type FiltroSub } from './empaque.ts';
import type { Cell } from './files.ts';

const H = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG', 'SHIP_NO'];
// todo inventado: A y C son SWB; B, MGMT
const ROWS: Cell[][] = [
  ['S1', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/01 08:00:00 ', 648, '0', 'E-1'],
  ['S2', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/01 08:00:00 ', 648, '0', 'E-2'], // sin su MGMT
  ['S3', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/27 10:00:00 ', 22, '0', 'N/A'],
  ['S4', 'SWB', 'C', 'VI', 'STOCKIN_RE', '2026/12/24 04:00:00 ', 100, '0', ''],
  ['S5', 'SWB', 'C', 'E1', 'E2', '2026/12/24 03:00:00 ', 101, '0', 'N/A'],
  ['M1', 'MGMT', 'B', 'VI', 'STOCKIN', '2026/12/01 08:00:00 ', 648, '0', 'E-1'],
  ['M2', 'MGMT', 'B', 'VI', 'STOCKIN', '2026/12/20 08:00:00 ', 192, '0', 'N/A'],
  ['M3', 'MGMT', 'B', 'R_E2', 'E2', '2026/12/02 08:00:00 ', 624, '9', 'N/A'],
  ['M4', 'MGMT', 'B', 'E1', 'E2', '2026/12/28 07:00:00 ', 1, '0', 'N/A'],
  ['M4', 'MGMT', 'B', 'E1', 'E2', '2026/12/28 07:00:00 ', 1, '0', 'N/A'], // repetida
];
const t = readTotal({ headers: H, rows: ROWS }), con = (x: Partial<FiltroSub>) => porEmpacar(t, { ...SIN_FILTRO, ...x });

test('total de subensambles: cada pieza en un solo estado y todas suman el total', () => {
  const e = con({});
  assert.deepEqual(t.missing, []);
  assert.equal(t.corte, '2026-12-28 08:00:00');
  assert.deepEqual([e.total, e.empacadas, e.faltan.length], [9, 3, 6]);
  assert.deepEqual(e.estados, { 'En stock': 3, 'En proceso': 2, 'Con falla': 1 });
  assert.equal(e.empacadas + ESTADOS.reduce((s, k) => s + e.estados[k], 0), e.total);
  assert.equal(e.pares, 1); // 2 SWB y 1 MGMT en stock
  assert.deepEqual(e.viejas.map((p) => p.serial).sort(), ['M2', 'M3', 'S5']); // 100 h justas no cuentan
  assert.deepEqual([t.repetidas, t.dobles, t.conFalla, t.malas], [1, 0, 0, 0]);
  assert.deepEqual(t.incompletos.map((p) => p.serial), ['S2']);
});

test('gráficas, tabla y titular cuentan lo mismo con cualquier filtro', () => {
  const casos: Partial<FiltroSub>[] = [{}, { mo: ['B'] }, { tipo: ['En stock'] }, { prev: ['E1'] }, { station: ['E2'] }, { espera: ['Hasta 24 h'] }, { desde: ['2026-12-20'], hasta: ['2026-12-24'] }, { mo: ['C'], tipo: ['En proceso'] }];
  for (const c of casos) {
    const e = con(c), n = e.faltan.length, elegidas = (gs: { label: string; n: number }[], k: keyof FiltroSub) => gs.filter((g) => !c[k]?.length || c[k]!.includes(g.label)).reduce((s, g) => s + g.n, 0);
    assert.equal(elegidas(e.porOrden, 'mo'), n); assert.equal(elegidas(e.porEstacion, 'station'), n); assert.equal(elegidas(e.porEspera, 'espera'), n);
    const os = e.grupos.flatMap((g) => g.ordenes);
    assert.equal(os.reduce((s, o) => s + o.total, 0), n);
    assert.equal(os.reduce((s, o) => s + e.estaciones.reduce((a, x) => a + (o.n[x] ?? 0), 0), 0), n);
    assert.deepEqual([os.reduce((s, o) => s + o.qty, 0), os.reduce((s, o) => s + o.empacadas, 0)], [e.total, e.empacadas]);
    assert.equal(e.pares, 1); // no depende de los filtros
  }
  assert.deepEqual([con({ mo: ['B'] }).total, con({ mo: ['B'] }).empacadas], [4, 1]);
  assert.deepEqual([con({ tipo: ['Con falla'] }).total, con({ tipo: ['Con falla'] }).faltan.length], [9, 1]); // solo la orden cambia el total
  assert.deepEqual(con({ mo: ['B'] }).porOrden.map((g) => g.label), ['B', 'C', 'A']); // la gráfica conserva sus filas
  assert.deepEqual(con({ desde: ['2026-12-20'], hasta: ['2026-12-24'] }).faltan.map((p) => p.serial).sort(), ['M2', 'S4', 'S5']);
  assert.deepEqual(con({}).estaciones, ['E2', 'E2 (con falla)', 'STOCKIN', 'STOCKIN_RE']);
});

test('lo que no cuadra se avisa: dos SHIP_NO, falla ya empacada, fila sin fecha y columna que falta', () => {
  const x = readTotal({ headers: H, rows: [['S1', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/01 08:00:00', 1, '9', 'E-1'], ['S1', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/01 08:00:00', 1, '9', 'E-2'], ['S2', 'SWB', 'A', 'VI', 'E2', '', 1, '0', 'N/A']] });
  assert.deepEqual([x.dobles, x.conFalla, x.malas, x.piezas.length], [1, 1, 1, 1]);
  assert.equal(porEmpacar(x, SIN_FILTRO).pares, undefined); // un solo modelo
  assert.deepEqual(readTotal({ headers: H.slice(0, 8), rows: [] }).missing, ['SHIP_NO']);
});
