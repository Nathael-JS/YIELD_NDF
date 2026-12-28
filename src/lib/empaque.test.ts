import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparar, conAntes, ESTADOS, porEmpacar, readTotal, relevo, SIN_FILTRO, SUBTOTAL_COLUMNAS, type FiltroSub } from './empaque.ts';
// @ts-expect-error: JS del servidor, sin tipos
import { TOTAL_COLUMNAS } from '../../server/validate.js';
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

// dos cargas: S3 se empaca, S4 sigue, S5 pasa a stock, M3 se repara, M4 ya no viene, S6 es nueva y S1 pierde su SHIP_NO
const quita = (sn: string[]) => ROWS.filter((r) => !sn.includes(String(r[0])));
const DESPUES: Cell[][] = [...quita(['S1', 'S3', 'S5', 'M3', 'M4']),
  ['S1', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/01 08:00:00 ', 672, '0', ''], ['S3', 'SWB', 'A', 'VI', 'STOCKIN', '2026/12/27 10:00:00 ', 46, '0', 'E-9'], ['S5', 'SWB', 'C', 'VI', 'STOCKIN', '2026/12/28 20:00:00 ', 12, '0', 'N/A'],
  ['M3', 'MGMT', 'B', 'E1', 'E2', '2026/12/29 07:00:00 ', 1, '0', 'N/A'], ['S6', 'SWB', 'C', '', 'E1', '2026/12/29 07:30:00 ', 0.5, '3', 'N/A']];
const t2 = readTotal({ headers: H, rows: DESPUES });

test('comparar: cada pieza en un caso y la cuenta cierra en total y por estación', () => {
  const c = comparar(t.piezas, t2.piezas), sn = (ps: { serial: string }[]) => ps.map((p) => p.serial).sort();
  assert.deepEqual([sn(c.empacadas), sn(c.nuevas), sn(c.fuera), sn(c.regresan), sn(c.mov)], [['S3'], ['S6'], ['M4'], ['S1'], ['M3', 'S5']]);
  assert.deepEqual([sn(c.fallas), sn(c.resueltas), c.quietas], [['S6'], ['M3'], 2]); // sin moverse: S4 y M2
  assert.equal(c.antes - c.empacadas.length - c.fuera.length + c.nuevas.length + c.regresan.length, c.ahora);
  for (const e of c.estaciones) assert.equal(e.antes + e.entran.length - e.salen.length, e.ahora, e.e);
  assert.equal(c.estaciones.reduce((s, e) => s + e.ahora, 0), c.ahora);
  assert.equal(c.rutas.reduce((s, r) => s + r.ps.length, 0), c.pasos.length);
  assert.deepEqual(comparar(t.piezas, t.piezas).pasos, []);
});

test('relevo: compara contra lo que había, no acepta uno más viejo y avisa si parece parcial', () => {
  const de = (name: string, rows: Cell[][]) => ({ headers: H, rows, name, loadedAt: '' }), a = de('a', ROWS), b = de('b', DESPUES), ab = relevo(a, b).file;
  assert.equal(relevo(undefined, a).file.antes, undefined);
  assert.equal(ab.antes?.name, 'a');
  assert.equal(relevo(ab, de('b2', DESPUES)).file.antes?.name, 'a'); // mismo corte: corrección
  const c = relevo(ab, de('c', [...DESPUES, ['S7', 'SWB', 'C', '', 'E1', '2026/12/30 07:30:00 ', 0, '0', '']])).file;
  assert.deepEqual([c.antes?.name, c.antes?.antes], ['b', undefined]); // solo dos cargas
  assert.throws(() => relevo(b, a), /más viejo/);
  assert.throws(() => relevo(a, de('x', [])), /no trae piezas/);
  assert.throws(() => relevo(a, { ...a, headers: ['A'] }), /faltan columnas/);
  assert.equal(relevo(a, b).faltan, 0); // 1 de 9
  assert.equal(relevo(a, de('p', DESPUES.slice(-3))).faltan, 7);
});

test('las columnas que acepta el servidor son las que guarda la app', () => assert.deepEqual([...TOTAL_COLUMNAS].sort(), [...SUBTOTAL_COLUMNAS].sort()));

test('conAntes: cada orden con lo que le faltaba; una que ya no viene no se pierde de la suma', () => {
  const sinC = readTotal({ headers: H, rows: DESPUES.filter((r) => r[2] !== 'C') }), g = conAntes(porEmpacar(sinC, SIN_FILTRO).grupos, con({}).grupos), os = g.flatMap((x) => x.ordenes);
  assert.deepEqual(os.map((o) => [o.mo, o.antes, o.total]), [['B', 3, 2], ['A', 1, 1], ['C', 2, 0]]);
  assert.equal(os.reduce((s, o) => s + o.antes, 0), con({}).faltan.length);
});
