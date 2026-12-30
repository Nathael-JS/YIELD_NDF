import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explicar } from './explica.ts';
import type { LoadedFile } from '../store.ts';
import { FAIL_REQUIRED } from './fails.ts';
import { DFAN_REQUIRED, QM_REQUIRED } from './analisis.ts';
import { QC_REQUIRED } from './reparaciones.ts';
import { REQUIRED } from './tcqs.ts';
import { SUBTOTAL_REQUIRED } from './empaque.ts';
import { VINC_COLUMNAS, WIPMO_REQUIRED, WIP_COLUMNAS } from './wip.ts';
import { MAS } from './en.ts';

const D = '2026-12-01', T = `${D} 08:00:00`;
/** Un archivo con las columnas del reporte; cada fila dice solo lo que importa. */
const file = (headers: readonly string[], rows: Record<string, string | number>[]): LoadedFile => ({ headers: [...headers], rows: rows.map((r) => headers.map((h) => r[h] ?? null)), name: 'x', loadedAt: '', cargado: '2026-12-08 08:00:00' });
const pieza = (s: string, model: string, mo: string, g: string, hours = 1, flag = '0') => ({ SERIAL_NUMBER: s, MODEL_NAME: model, MO_NUMBER: mo, SECTION_NAME: 'SI', WIP_GROUP: g, IN_STATION_TIME: T, HOUR: hours, ERROR_FLAG: flag });
const wip = file(WIP_COLUMNAS, [pieza('E1', 'TRAY', 'P1', 'FT', 150), pieza('A9', 'SWB', 'A', 'STOCKIN'), pieza('B8', 'MGMT', 'B', 'STOCKIN'), pieza('B9', 'MGMT', 'B', 'STOCKIN'), pieza('B7', 'MGMT', 'B', 'FT', 2, '1')]);
const vinc = file(VINC_COLUMNAS, [['A1', 'SWB', 'A', 'E1'], ['B1', 'MGMT', 'B', 'E1'], ['A2', 'SWB', 'C', 'E2'], ['B2', 'MGMT', 'C', 'E2'], ['A3', 'SWB', 'A', 'N/A']].map(([s, m, o, l]) => ({ SERIAL_NUMBER: s, MODEL_NAME: m, MO_NUMBER: o, SN_LINK: l, IN_STATION_TIME: T })));
const y = (model: string, mo: string, g: string, i: number, ff: number, sp: number) => ({ WORK_DATE: D, MODEL_NAME: model, MO_NUMBER: mo, GROUP_NAME: g, STATION_NAME: 'T1', LINE_NAME: 'L1', INPUT_QTY: i, FIRST_PASS_QTY: i - ff, FIRST_FAIL_QTY: ff, SECOND_PASS_QTY: sp });

test('asistente: WIP y vínculos dicen qué traen, con qué se conectan y qué atender', () => {
  const r = explicar({ WIP: wip, VINCULOS: vinc }, ['WIP', 'VINCULOS', 'WIPMO']);
  assert.deepEqual(Object.keys(r), ['WIP', 'VINCULOS']); // sin archivo no hay frases
  assert.equal(r.WIP!.trae, '2 piezas en proceso y 3 terminadas, de 3 modelos y 3 órdenes, al 2026-12-07 14:00');
  assert.deepEqual(r.WIP!.atiende, [['bad', '1 pieza con más de 100 h en su estación; la que más, 150 h en FT'], ['warn', '1 pieza con falla o bloqueo']]);
  assert.deepEqual(r.WIP!.conecta, ['2 de 3 órdenes también en Vínculos de subensambles', '1 de 2 ensambles de los vínculos en el WIP']);
  assert.equal(r.VINCULOS!.trae, '5 piezas de 2 modelos y 3 órdenes; 4 ya usadas en un ensamble');
  assert.deepEqual(r.VINCULOS!.atiende, [['info', 'El stock de MGMT + SWB alcanza para 1 ensamble; el que menos tiene es SWB']]);
  assert.deepEqual(explicar({ VINCULOS: vinc }, ['VINCULOS']).VINCULOS!.conecta, ['Con ninguno todavía: es el único archivo cargado.']);
});

test('asistente: Yield usa solo los modelos del proyecto y cuenta lo que no se usó', () => {
  const tcqs = file(REQUIRED, [y('M', 'A', 'FT', 100, 20, 0), y('M', 'A', 'ICT', 100, 10, 10), y('OTRO', 'Z', 'FT', 100, 90, 0), { ...y('M', 'A', 'FT', 5, 1, 0), WORK_DATE: '' }]);
  const r = explicar({ TCQS: tcqs, QM: file(QM_REQUIRED, [y('M', 'A', 'FT', 99, 20, 0), y('M', 'A', 'ICT', 100, 10, 10)]) }, ['TCQS', 'QM'], (m) => m === 'M');
  assert.equal(r.TCQS!.trae, `200 entradas en 2 estaciones y 1 orden, del ${D}`);
  assert.deepEqual(r.TCQS!.atiende.map(([t, x]) => [t, x.slice(0, 20)]), [['bad', 'FT con FPY de 80.0 %'], ['warn', 'ICT con FPY de 90.0 '], ['warn', '1 fila sin usar, con']]);
  assert.deepEqual(r.QM!.atiende, [['warn', '2 de 3 datos no cuadran con el TCQS']]);
  assert.deepEqual(r.QM!.conecta, ['1 de 1 orden también en TCQS']);
  // QM contra TCQS con todos los modelos, como Comparar periodos: la diferencia de un modelo ajeno también cuenta
  const ajeno = explicar({ TCQS: tcqs, QM: file(QM_REQUIRED, [y('OTRO', 'Z', 'FT', 99, 90, 0)]) }, ['QM'], (m) => m === 'M').QM!;
  assert.deepEqual(ajeno.atiende, [['warn', '3 de 3 datos no cuadran con el TCQS']]);
  assert.match(explicar({ TCQS: tcqs }, ['TCQS'], () => false).TCQS!.atiende[0][1], /^Ninguna fila se pudo usar/);
});

test('asistente: los nueve reportes, con filas y vacíos', () => {
  const s = { SERIAL_NUMBER: 'S1', MODEL_NAME: 'M', MO_NUMBER: 'A', GROUP_NAME: 'FT', STATION_NAME: 'T1', ERROR_CODE: 'E5', IN_STATION_TIME: T, WORK_DATE: D, TEST_CODE: 'E5', LOCATION: 'U1', TEST_TIME: T, TEST_GROUP: 'FT', LOCATION_CODE: 'U1' };
  const files = { WIP: wip, VINCULOS: vinc, TCQS: file(REQUIRED, [y('M', 'A', 'FT', 100, 20, 0)]), QM: file(QM_REQUIRED, [y('M', 'A', 'FT', 100, 20, 0)]), FALLAS: file(FAIL_REQUIRED, [s]), DFAN: file(DFAN_REQUIRED, [s]), QC: file(QC_REQUIRED, [s]),
    WIPMO: file([...WIPMO_REQUIRED, 'TOTAL_HOLD_QTY', 'Not input QTY'], [{ MO: 'A', MODEL: 'M', 'MO QTY': 50, TOTAL_HOLD_QTY: 3, 'Not input QTY': 7 }]), SUBTOTAL: file(SUBTOTAL_REQUIRED, [pieza('S1', 'SWB', 'A', 'STOCKIN', 200), { ...pieza('S2', 'SWB', 'A', 'STOCKIN'), SHIP_NO: 'N1' }]) };
  const tipos = Object.keys(files) as (keyof typeof files)[], r = explicar(files, tipos);
  assert.deepEqual([r.QC!.atiende, r.DFAN!.atiende, r.WIPMO!.atiende, r.SUBTOTAL!.atiende, r.FALLAS!.atiende], [
    [['bad', '1 falla sin reparación registrada'], ['warn', 'El componente que más falla es U1, con 1']], [['warn', 'La posición con más fallas es U1, con 1']],
    [['warn', '3 piezas en hold; la orden con más es A, con 3'], ['info', '7 piezas sin iniciar en 1 orden']], [['bad', '1 pieza sin empacar con más de 100 h en su estación']],
    [['warn', 'FT junta 1 de 1 falla; el código más repetido es E5']]]);
  assert.equal(r.SUBTOTAL!.trae, '2 piezas de 1 modelo y 1 orden; 1 ya empacadas, al 2026-12-09 16:00');
  // toda frase tiene su inglés
  const pat = Object.keys(MAS).map((k) => new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{#\}/g, '[\\d.,]+').replace(/\{\}/g, '.*?')}$`));
  for (const e of Object.values(r)) for (const x of [e.trae, ...e.conecta, ...e.atiende.map((a) => a[1])]) assert.ok(pat.some((p) => p.test(x)), x);
  // sin una sola fila no truena
  const vacios = Object.values(explicar(Object.fromEntries(tipos.map((t) => [t, { ...files[t], rows: [] }])), tipos));
  assert.deepEqual([vacios.length, vacios.every((e) => e.atiende[0][0] === 'warn')], [9, true]);
});
