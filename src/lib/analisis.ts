// DATA ANALYSIS y QM (punto 3 de MEJORAS): se leen en el equipo, nada va a la base.
// QM: yield por día × línea × orden × estación (como el TCQS, sin tester): se valida contra el TCQS por día × orden × estación.
// DfAn (DATA ANALYSIS): una fila por unidad analizada con su código de prueba y su location: se cruza con el FirstFail por serial
// + estación y da el Pareto de 2do nivel (código → location).
import type { ParsedFile } from './files.ts';
import { day, text, type Rec } from './tcqs.ts';
import type { Fail } from './fails.ts';

export const QM_REQUIRED = ['WORK_DATE', 'LINE_NAME', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'TARGET_QTY', 'INPUT_QTY', 'FIRST_PASS_QTY', 'FIRST_FAIL_QTY', 'SECOND_PASS_QTY'] as const;
export const DFAN_REQUIRED = ['WORK_DATE', 'SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'TEST_CODE', 'ERROR_DESC', 'LOCATION'] as const;

const cols = <C extends string>(f: ParsedFile, req: readonly C[]) => {
  const at = Object.fromEntries(req.map((c) => [c, f.headers.findIndex((h) => h.trim().toUpperCase() === c)])) as Record<C, number>;
  return { at, missing: req.filter((c) => at[c] < 0) };
};
const qty = (v: unknown) => { const n = Number(text(v as never)); return Number.isFinite(n) && n >= 0 ? n : NaN; };

export interface QmRec { date: string; line: string; model: string; mo: string; group: string; input: number; fp: number; ff: number; sp: number }
/** `bad`: filas del archivo (con encabezado) sin fecha/orden/estación o con cantidades inválidas. */
export function readQm(f: ParsedFile) {
  const { at, missing } = cols(f, QM_REQUIRED), recs: QmRec[] = [], bad: number[] = [];
  if (missing.length) return { recs, missing, bad };
  f.rows.forEach((r, i) => {
    const x: QmRec = { date: day(r[at.WORK_DATE]), line: text(r[at.LINE_NAME]), model: text(r[at.MODEL_NAME]), mo: text(r[at.MO_NUMBER]), group: text(r[at.GROUP_NAME]),
      input: qty(r[at.INPUT_QTY]), fp: qty(r[at.FIRST_PASS_QTY]), ff: qty(r[at.FIRST_FAIL_QTY]), sp: qty(r[at.SECOND_PASS_QTY]) };
    if (!x.date || !x.mo || !x.group || [x.input, x.fp, x.ff, x.sp].some(Number.isNaN)) bad.push(i + 2); else recs.push(x);
  });
  return { recs, missing, bad };
}

export interface Dfan { date: string; serial: string; model: string; mo: string; group: string; code: string; desc: string; location: string; qty: number; line: string }
export function readDfan(f: ParsedFile) {
  const { at, missing } = cols(f, DFAN_REQUIRED), rows: Dfan[] = [], bad: number[] = [], q = f.headers.findIndex((h) => h.trim().toUpperCase() === 'QTY'), ln = f.headers.findIndex((h) => h.trim().toUpperCase() === 'TEST_LINE'); // línea: opcional (Reporte de fallas)
  if (missing.length) return { rows, missing, bad };
  f.rows.forEach((r, i) => {
    const n = q < 0 ? 1 : qty(r[q]);
    const x: Dfan = { date: day(r[at.WORK_DATE]), serial: text(r[at.SERIAL_NUMBER]).trim(), model: text(r[at.MODEL_NAME]), mo: text(r[at.MO_NUMBER]), group: text(r[at.GROUP_NAME]),
      code: text(r[at.TEST_CODE]).trim() || '(sin código)', desc: text(r[at.ERROR_DESC]), location: text(r[at.LOCATION]).trim() || '(sin location)', qty: Number.isNaN(n) ? 1 : n, line: ln < 0 ? '' : text(r[ln]).trim() };
    if (!x.serial || !x.group) bad.push(i + 2); else rows.push(x);
  });
  return { rows, missing, bad };
}

type Tot = { input: number; fp: number; ff: number; sp: number };
const k3 = (x: { date: string; mo: string; group: string }) => `${x.date}|${x.mo}|${x.group}`;
function suma<T extends Tot & { date: string; mo: string; group: string }>(xs: T[]) {
  const m = new Map<string, Tot>();
  for (const x of xs) { const a = m.get(k3(x)) ?? m.set(k3(x), { input: 0, fp: 0, ff: 0, sp: 0 }).get(k3(x))!; a.input += x.input; a.fp += x.fp; a.ff += x.ff; a.sp += x.sp; }
  return m;
}
/** QM contra TCQS por día × orden × estación, solo en los días que traen los dos. */
export function validarQm(qm: QmRec[], tcqs: Rec[]) {
  const dias = new Set(tcqs.map((r) => r.date)), q = suma(qm.filter((r) => dias.has(r.date))), qd = new Set(qm.map((r) => r.date)), t = suma(tcqs.filter((r) => qd.has(r.date)));
  const difs: { clave: string; qm?: Tot; tcqs?: Tot }[] = [];
  let iguales = 0;
  for (const k of new Set([...q.keys(), ...t.keys()])) {
    const a = q.get(k), b = t.get(k);
    if (a && b && a.input === b.input && a.fp === b.fp && a.ff === b.ff && a.sp === b.sp) iguales++; else difs.push({ clave: k, qm: a, tcqs: b });
  }
  // entradas por estación en los días comunes: lo que dibuja la gráfica de Comparativas
  const est = new Map<string, { group: string; qm: number; tcqs: number }>();
  for (const [m, lado] of [[q, 'qm'], [t, 'tcqs']] as const) for (const [k, v] of m) {
    const g = k.split('|')[2], e = est.get(g) ?? est.set(g, { group: g, qm: 0, tcqs: 0 }).get(g)!; e[lado] += v.input;
  }
  const porEstacion = [...est.values()].sort((a, b) => Math.abs(b.qm - b.tcqs) - Math.abs(a.qm - a.tcqs));
  return { porEstacion, comparados: iguales + difs.length, iguales, difs, soloQm: difs.filter((d) => !d.tcqs).length, soloTcqs: difs.filter((d) => !d.qm).length, dias: [...qd].filter((d) => dias.has(d)).sort() };
}

/** DfAn contra FirstFail por serial + estación: analizadas con su primera falla, analizadas sin ella y primeras fallas sin analizar. */
export function cruzarDfan(df: Dfan[], fails: Fail[]) {
  const k = (x: { serial: string; group: string }) => `${x.serial}|${x.group}`;
  const unico = <T extends { serial: string; group: string }>(xs: T[]) => [...new Map(xs.map((x) => [k(x), x])).values()]; // un serial + estación, una vez
  const d = unico(df), f = unico(fails), ff = new Set(f.map(k)), da = new Set(d.map(k));
  return { conFalla: d.filter((x) => ff.has(k(x))), sinFalla: d.filter((x) => !ff.has(k(x))), sinAnalizar: f.filter((x) => !da.has(k(x))) };
}

/** Pareto: total (QTY) por etiqueta, de mayor a menor. */
export function pareto<T extends { qty: number }>(xs: T[], label: (x: T) => string) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(label(x), (m.get(label(x)) ?? 0) + x.qty);
  return [...m].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total);
}

/** Filtro de Yield como el de WIP: modelo → orden → estación, varios valores cada uno; cada campo ofrece lo que dejan los anteriores. */
export interface FiltroY { model: string[]; mo: string[]; group: string[] }
export const FILTROY0: FiltroY = { model: [], mo: [], group: [] };
const CAMPOSY = ['model', 'mo', 'group'] as const;
export function filtrarY<T extends { model: string; mo: string; group: string }>(xs: T[], f: FiltroY) {
  const opciones = {} as Record<keyof FiltroY, string[]>;
  let lista = xs;
  for (const c of CAMPOSY) {
    opciones[c] = [...new Set(lista.map((x) => x[c]))].filter(Boolean).sort();
    if (f[c].length) lista = lista.filter((x) => f[c].includes(x[c]));
  }
  return { lista, opciones, activos: CAMPOSY.filter((c) => f[c].length).length };
}
/** ¿La fila pasa el filtro? (todos los campos con algo elegido) */
export const cumple = (f: FiltroY) => (x: { model: string; mo: string; group: string }) => CAMPOSY.every((c) => !f[c].length || f[c].includes(x[c]));
