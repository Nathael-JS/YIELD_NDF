import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { porEmpacar, readTotal, SIN_FILTRO, SUBTOTAL_COLUMNAS } from './empaque.ts';
import { ensambles } from './ensambles.ts';
import { explicar } from './explica.ts';
import { parseFile } from './files.ts';
import { enlaces, juntos } from './grafo.ts';
import { metHxh, metWip } from './metricas.ts';
import { agrupar, atasco, bonepile, cuello, ordenes, ranks, readWip, readWipMo, resumenSub, resumenWip, rutas, stations, subensambles, VINC_COLUMNAS, WIP_COLUMNAS, WIPMO_REQUIRED } from './wip.ts';
import type { LoadedFile } from '../store.ts';

// Las fórmulas de WIP, congeladas en la 2.82 antes de rediseñar la carga: si una cambia, esta prueba falla.
// ACTUALIZAR_FORMULAS=1 reescribe la referencia: solo cuando el cambio de una fórmula es a propósito.
const REF = new URL('./formulas-wip.json', import.meta.url);
const file = (headers: readonly string[], rows: Record<string, string | number>[]): LoadedFile => ({ headers: [...headers], rows: rows.map((r) => headers.map((h) => r[h] ?? null)), name: 'x', loadedAt: '', cargado: '2026-12-08 08:00:00' });
let x = 11; const az = (n: number) => (x = (x * 48271) % 2147483647) % n, dos = (n: number) => String(n).padStart(2, '0');
const MOD = ['TRAY', 'SWB', 'MGMT'], EST = ['FT', 'FT', 'FT', 'ICT', 'ROUTER', 'STOCKIN', 'STOCKIN', 'R_FT', 'HOLD-FT', 'B28M', 'PACK_CTN', 'SHIP'];
const at = () => `2026-12-${dos(1 + az(6))} ${dos(az(24))}:${dos(az(60))}:00`;
// 240 filas de 200 series: hay repetidas, con falla, de más de 100 h y sin datos
const wip = file(WIP_COLUMNAS, Array.from({ length: 240 }, (_, i) => ({ SERIAL_NUMBER: i === 7 ? '' : `S${i % 200}`, MODEL_NAME: MOD[i % 3], MO_NUMBER: `O${i % 9}`, SECTION_NAME: 'SI', WIP_GROUP: EST[az(EST.length)], IN_STATION_TIME: at(), HOUR: az(160), ERROR_FLAG: az(10) ? '0' : '1' })));
const vinc = file(VINC_COLUMNAS, Array.from({ length: 120 }, (_, i) => ({ SERIAL_NUMBER: `S${i * 3 + 1 + (i % 2)}`, MODEL_NAME: i % 2 ? 'MGMT' : 'SWB', MO_NUMBER: `O${i % 9}`, GROUP_NAME: i % 4 ? 'ASSY' : 'STOCKIN', IN_STATION_TIME: at(), SN_LINK: i % 5 ? `S${Math.floor(i / 2) * 3}` : 'N/A' })));
const total = file(SUBTOTAL_COLUMNAS, Array.from({ length: 90 }, (_, i) => ({ SERIAL_NUMBER: `T${i}`, MODEL_NAME: MOD[1 + (i % 2)], MO_NUMBER: `O${i % 9}`, WIP_GROUP: i % 4 ? 'STOCKIN' : 'FT', GROUP_NAME: 'FT', IN_STATION_TIME: at(), HOUR: az(700), ERROR_FLAG: az(8) ? '0' : '1', SHIP_NO: i % 3 ? '' : `E${i}` })));
const wipmo = file([...WIPMO_REQUIRED, 'FT', 'STOCKIN'], Array.from({ length: 9 }, (_, i) => ({ MO: `O${i}`, MODEL: MOD[i % 3], SAP_MODEL_NAME: MOD[i % 3], PLAN_CODE: 'P', 'MO QTY': 40, ON_LINE: 30, FT: 10 + i, STOCKIN: 5 })));

function formulas(w: LoadedFile) {
  const r = readWip(w, w.cargado), todas = [...r.piezas, ...r.terminadas, ...r.ocultas], linea = r.piezas.filter((p) => p.estado === 'Línea'), sub = subensambles(todas, vinc, readWipMo(wipmo)), c = cuello(linea), resumen = resumenWip(r), movs = r.piezas.map((p) => ({ desde: p.prev, hacia: p.station, hora: p.at.slice(0, 13), n: 1 }));
  return {
    corte: r.corte, enProceso: r.piezas.length, terminadas: r.terminadas.length, ocultas: r.ocultas.length, malas: r.bad, grupos: agrupar(r.piezas, 'station'), urgentes: r.piezas.filter((p) => p.hours > 100).length, bloqueadas: r.piezas.filter((p) => p.blocked).length,
    cuello: c && { ...c, ps: c.ps.length }, atasco: atasco(r.piezas), resumen, metrica: metWip(resumen, r.terminadas.length), hxh: metHxh(r.corte, undefined, movs, r.piezas), ranks: [...ranks(r.piezas)], rutas: rutas(r.piezas), ordenes: ordenes(r.piezas, r.terminadas, r.ocultas), estaciones: stations(r.piezas, []), sub, porDia: resumenSub(sub, true), bonepile: bonepile([{ corte: r.corte, piezas: r.piezas.length, bonepile: [] }]),
    explica: Object.fromEntries(Object.entries(explicar({ WIP: w, VINCULOS: vinc, SUBTOTAL: total, WIPMO: wipmo }, ['WIP', 'VINCULOS', 'SUBTOTAL', 'WIPMO'])).map(([k, { trae, conecta, atiende, ir }]) => [k, { trae, conecta, atiende, ir }])),
  };
}
test('las fórmulas de WIP dan lo mismo que antes del rediseño', async () => {
  const madre = await parseFile(new File([readFileSync(new URL('../../fixtures/wip_madre.xlsx', import.meta.url))], 'wip_madre.xlsx')), t = readTotal(total);
  const hoy = JSON.parse(JSON.stringify({ azar: formulas(wip), madre: formulas({ ...madre, name: 'm', loadedAt: '', cargado: '2026-12-08 08:00:00' }), empaque: porEmpacar(t, SIN_FILTRO), enlaces: enlaces(vinc).length, juntos: juntos(enlaces(vinc)), ensambles: ensambles(vinc) }, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : v)));
  if (process.env.ACTUALIZAR_FORMULAS) writeFileSync(REF, `${JSON.stringify(hoy)}\n`);
  assert.deepEqual(hoy, JSON.parse(readFileSync(REF, 'utf8')));
});
