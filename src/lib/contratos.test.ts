// Fase 0.5: fija los nombres, tipos y cifras que hoy usa la app (docs/AUDIT_FRONT.md, «Contratos de métricas») con los datos de fixtures/.
// Si una prueba de aquí cambia, cambió un contrato: tiene que ser a propósito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import readXlsx from 'read-excel-file/node';
import { byLabel, classify, ndfStations, top80 } from './fails.ts';
import { parseFile, type Cell } from './files.ts';
import { reconocer } from './ml.ts';
import { by, daily, readTcqs, totals } from './tcqs.ts';
import { metHxh, metNdf, metPareto, metWip, metYield } from './metricas.ts';
import { detalleWip, llegadas, ms, porHora, produccion, readWip, resumenWip, ventanaHoras } from './wip.ts';

const hoja = async (nombre: string) => {
  const [h] = await readXlsx(`fixtures/${nombre}.xlsx`), [headers, ...rows] = h.data as Cell[][];
  return { headers: headers.map(String), rows, tipo: reconocer([{ nombre: h.sheet, filas: h.data as Cell[][] }], []).tipo };
};
const forma = (x: object) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v]));
const tcqs = async () => readTcqs(await parseFile(new File([readFileSync('fixtures/tcqs.csv')], 'tcqs.csv'))).records;
const cuenta = (xs: unknown[]) => xs.reduce((m: Record<string, number>, x) => ({ ...m, [String(x)]: (m[String(x)] ?? 0) + 1 }), {});

test('WIP madre: 200 seriales; repetidas y conflictos cuentan una vez y gana la llegada más reciente', async () => {
  const f = await hoja('wip_madre'), r = readWip(f);
  assert.equal(f.tipo, 'WIP');
  assert.deepEqual([r.filas, r.repetidas, r.bad.length, r.piezas.length, r.terminadas.length, r.ocultas.length], [209, 9, 0, 150, 25, 25]);
  assert.equal(r.corte, '2026-12-01 14:58:00');
  assert.deepEqual(cuenta(r.piezas.map((p) => p.estado)), { 'Línea': 75, Reparación: 25, Hold: 25, Bonpile: 25 });
  const at = (n: string) => r.piezas.find((p) => p.serial === n)!.at;
  assert.deepEqual([at('DEMO0001'), at('DEMO0004'), at('DEMO0009')], ['2026-12-01 07:00:00', '2026-12-01 07:18:00', '2026-12-01 07:48:00']); // repetida, ±3 min, ±30 min
});

test('contrato wip: pieza, detalle y resumen del corte', async () => {
  const r = readWip(await hoja('wip_madre')), s = 'string', n = 'number';
  assert.deepEqual(forma(r.piezas[0]), { serial: s, model: s, mo: s, section: s, station: s, at: s, hours: n, prev: s, line: s, blocked: 'boolean', estado: s });
  assert.deepEqual(forma(detalleWip(r.piezas)[0]), { serial: s, model: s, mo: s, station: s, prev: s, at: s, hours: n, blocked: 'boolean' });
  assert.deepEqual(forma(resumenWip(r)[0]), { estacion: s, modelo: s, piezas: n, bloqueadas: n, horas: n, max: n });
});

test('contrato hxh: avance y terminadas por hora del turno 1', async () => {
  const r = readWip(await hoja('wip_madre')), { cols } = porHora([], ventanaHoras(r.corte, 'T1').ini, 8);
  const p = produccion(llegadas([...r.piezas, ...r.terminadas], cols), cols, r.corte.slice(0, 13));
  assert.deepEqual(forma(p.horas[0]), { hora: 'string', avance: 'number', terminadas: 'number', estado: 'string' });
  assert.deepEqual(p.horas.map((h) => h.avance), [9, 9, 9, 8, 9, 9, 9, 8]);
  assert.deepEqual(p.horas.map((h) => h.terminadas), [1, 1, 1, 2, 1, 1, 1, 2]);
  assert.equal(p.prom, 8.75);
});

test('contratos yield y ndf: campos y cifras', async () => {
  const rs = await tcqs(), n = 'number', T = { input: n, fp: n, ff: n, sp: n, extra: n, fpy: n, final: n, retest: n, recovered: n }, t = totals(rs);
  assert.equal(rs.length, 2); // la tercera fila no cumple INPUT = FIRST_PASS + FIRST_FAIL
  assert.deepEqual(forma(t), T);
  assert.deepEqual(forma(by(rs, (r) => r.group)[0]), { name: 'string', ...T });
  assert.deepEqual(forma(ndfStations(rs)[0]), { name: 'string', ...T, ndf: n, real: n, pend: n });
  assert.deepEqual(daily(rs)[0], { fecha: '2026-12-01', modelo: 'DEMO-A', estacion: 'ICT', entradas: 100, primer_pase: 95, primera_falla: 5, segundo_pase: 9, ordenes: 'MO-DEMO-1' });
  // D1 (docs/AUDIT_FRONT.md): tope del 2do pase por estación, así el total cuadra con el NDF (antes 14 y 94.5 %)
  assert.deepEqual([t.fpy, t.sp, t.extra, t.final], [87.5, 10, 4, 92.5]);
  assert.equal(ndfStations(rs).reduce((a, x) => a + x.ndf, 0), t.sp);
});

test('contrato pareto: desglose por código y corte de 80 %', async () => {
  const f = await hoja('fallas_etapa_a'), x = f.rows.map((r) => ({ date: '2026-12-01', model: String(r[1]), mo: 'MO-DEMO-1', group: 'FT', tester: '', serial: String(r[0]), code: String(r[5]), desc: String(r[6]) }));
  const filas = byLabel(classify(x, await tcqs()).marked, (m) => m.code), n = 'number';
  assert.deepEqual(forma(filas[0]), { name: 'string', desc: 'string', total: n, est: n, NDF: n, Mezcla: n, Real: n, Pendiente: n, 'Sin TCQS': n });
  assert.deepEqual(filas.map((r) => r.total), [22, 13, 8, 5, 2]);
  assert.equal(top80(filas).length, 3); // D2: con la barra que cruza el 80 %, como la gráfica
});

test('fallas y salidas: traen los casos límite que dice fixtures/README.md; hoy ningún lector las reconoce', async () => {
  const wip = readWip(await hoja('wip_madre')), en = new Map([...wip.piezas, ...wip.terminadas, ...wip.ocultas].map((p) => [p.serial, p]));
  const a = await hoja('fallas_etapa_a'), b = await hoja('salidas_etapa_b'), modelos = new Set([...en.values()].map((p) => p.model)), ordenes = new Set([...en.values()].map((p) => p.mo));
  assert.deepEqual([a.tipo, b.tipo], ['desconocido', 'desconocido']);
  assert.deepEqual([a.rows.length, a.rows.filter((r) => r[7] === true).length, a.rows.filter((r) => r[7] === false).length], [50, 15, 35]);
  assert.deepEqual(a.rows.filter((r) => !modelos.has(String(r[1]))).map((r) => r[0]), ['DEMO0059']);
  assert.deepEqual(a.rows.filter((r) => !ordenes.has(String(r[2]))).map((r) => r[0]), ['DEMO0060']);
  assert.equal(b.rows.length, 80);
  assert.deepEqual(b.rows.filter((r) => String(r[5]) < String(r[4])).map((r) => r[0]), ['DEMO0076', 'DEMO0077']);
  // minutos entre la salida de B y la llegada que dice el WIP madre
  assert.deepEqual(cuenta(b.rows.map((r) => (ms(en.get(String(r[0]))!.at) - ms(String(r[5]))) / 6e4)), { 0: 74, 3: 3, 30: 3 });
  assert.equal([...en.keys()].filter((s) => !b.rows.some((r) => r[0] === s)).length, 120);
});

test('métricas (Fase 4): las mismas cifras de los contratos, y HxH = armado terminado ÷ horas reales de la ventana', async () => {
  const rs = await tcqs(), y = metYield(rs, 0), r = readWip(await hoja('wip_madre')), ps = [...r.piezas, ...r.terminadas];
  assert.deepEqual([y.fpy, y.final, y.ajustado, metYield(rs, 1).ajustado, metNdf(rs).ndf], [87.5, 92.5, 87.5, 92.5, y.sp]);
  assert.ok(Number.isNaN(metYield([], 0).ajustado));
  assert.deepEqual(metWip(resumenWip(r), r.terminadas.length).estados, { 'Línea': 75, Reparación: 25, Hold: 25, Bonpile: 25 });
  const h = metHxh('2026-12-01 14:00', undefined, [], ps);
  assert.deepEqual([h.ventana, h.deWip, h.avance, h.terminadas, h.transcurridas], ['T1', true, 70, 10, 7]);
  assert.equal(h.hxh, 10 / 7);
  assert.deepEqual(metHxh('2026-12-01 09:00', 'T1', [], []).horas.map((x) => x.estado), ['normal', 'normal', 'normal', 'sin', 'sin', 'sin', 'sin', 'sin']); // un solo WIP no se califica, como el Piso
  assert.equal(metHxh('2026-12-02 00:10', 'T2', [], ps).transcurridas, 0); // la ventana aún no empieza
  assert.equal(metHxh('2026-12-01 23:30', 'T2', [], ps).transcurridas, 7.5); // el turno 2 dura 7.5 h, no 8 columnas
  const m = [{ desde: 'A', hacia: 'B', hora: '2026-12-01 08', n: 4 }, { desde: 'WC_KIT_PRESSURE', hacia: 'STOCKIN', hora: '2026-12-01 09', n: 3 }], x = metHxh('2026-12-01 10:00', 'T1', m, ps);
  assert.deepEqual([x.deWip, x.avance, x.terminadas, x.hxh], [false, 7, 3, 1]); // con movimientos, esos
  const f = (serial: string, pn: string) => ({ prueba: '2026-12-01 08:00:00', serial, modelo: 'M', mo: 'O', estacion: 'FT', tester: 'T', linea: 'L', codigo: 'E', descripcion: 'd', rc: '', rcDesc: '', refdes: '', pn, reparada: '' });
  const qc = [...'aaaaaa'].map((_, i) => f(`A${i}`, 'P1')).concat([...'bbb'].map((_, i) => f(`B${i}`, 'P2')), f('C', 'P3'));
  assert.deepEqual([50, 80, 95].map((u) => metPareto(qc, [], u).corte.paretoPn), [1, 2, 3]);
  assert.equal(metPareto([], [], 80).total, 0);
});
