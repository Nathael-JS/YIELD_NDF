import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: JS del servidor, sin tipos
import { ARCHIVOS } from '../../server/validate.js';
import { COLUMNAS, paraCopiar } from './archivos.ts';
import { readDfan, readQm } from './analisis.ts';
import { readFails } from './fails.ts';
import { congruence, readTcqs } from './tcqs.ts';
import { readWip, readWipMo } from './wip.ts';

const tipos = Object.keys(COLUMNAS) as (keyof typeof COLUMNAS)[];
test('las columnas que acepta el servidor son las que manda la app', () => {
  assert.deepEqual(Object.keys(ARCHIVOS).sort(), [...tipos].sort());
  for (const t of tipos) assert.deepEqual([...(ARCHIVOS[t].columnas ?? [])].sort(), [...(COLUMNAS[t] ?? [])].sort());
});

test('un archivo que va a la base y vuelve se lee igual, también con fechas de Excel y sin sus columnas de más', () => {
  const at = new Date('2026-12-01T07:30:15Z'), valor: Record<string, unknown> = { WORK_DATE: at, IN_STATION_TIME: at, INPUT_QTY: 10, FIRST_PASS_QTY: 8, FIRST_FAIL_QTY: 2, SECOND_PASS_QTY: 1, FAIL_QTY: 1, REFAIL_QTY: 1, FPRATE: '80%', RETESTRATE: 0.1, FINAL_YIELD_RATE: '90%', TARGET_QTY: 5, QTY: 1, HOUR: 3.5, ERROR_FLAG: 0,
    MO: 'O1', MODEL: 'M1', 'MO QTY': '1,200', FT: '7', NOTE: 'privado' };
  const leer = { TCQS: (f: never) => [readTcqs(f), congruence(f)], FALLAS: readFails, QM: readQm, DFAN: readDfan, WIP: (f: never) => readWip(f, '2026-12-01 10:00:00'), WIPMO: readWipMo };
  for (const t of tipos) {
    const headers = [...(COLUMNAS[t] ?? ['MO', 'MODEL', 'SAP_MODEL_NAME', 'PLAN_CODE', 'MO QTY', 'ON_LINE', 'FT', 'NOTE']), 'EMP_NO', 'MODEL_NAME'], f = { headers, rows: [headers.map((h) => valor[h] ?? `v-${h}`)] } as never;
    const copia = paraCopiar(t, f), vuelta = JSON.parse(JSON.stringify(copia));
    assert.ok(!copia.headers.includes('NOTE') && (t === 'WIPMO' || !copia.headers.includes('EMP_NO')) && new Set(copia.headers).size === copia.headers.length, t);
    const sin = (x: unknown) => JSON.parse(JSON.stringify(x));
    if (t !== 'WIPMO') assert.deepEqual(sin(leer[t](vuelta as never)), sin(leer[t](f)), t);
    else assert.deepEqual(readWipMo(vuelta).map((o) => [o.mo, o.qty]), [['O1', 1200]]);
  }
});
