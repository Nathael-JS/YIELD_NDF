// TCQS: una fila por fecha × modelo × orden × estación (GROUP_NAME) × tester (STATION_NAME).
// Fórmulas verificadas contra FPRATE, RETESTRATE y FINAL_YIELD_RATE del propio archivo y contra la
// «Guía de interpretación – YieldRateSFC y RetestRate» (fórmulas 1–4, 6, 10 y 11; reglas de lectura 2 y 4).
import type { Cell, ParsedFile } from './files.ts';

/** Texto de una celda, sin espacios a los lados (vacía si no hay valor). Aquí y no en files.ts: importar files.ts
 * trae las librerías de Excel y CSV a la carga inicial de la app. */
export const text = (v: Cell) => (v == null ? '' : String(v).trim());

export const REQUIRED = ['WORK_DATE', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'STATION_NAME', 'INPUT_QTY', 'FIRST_PASS_QTY', 'FIRST_FAIL_QTY', 'SECOND_PASS_QTY'] as const;
/** Las que usa la app: las obligatorias y las que solo comprueban las fórmulas (congruence). */
export const TCQS_COLUMNAS: readonly string[] = [...REQUIRED, 'FAIL_QTY', 'REFAIL_QTY', 'FPRATE', 'RETESTRATE', 'FINAL_YIELD_RATE'];
// las cambia un administrador (Base de datos); llegan con la sesión (/api/me) y se aplican con setMetas
export let META_FPY = 95;
export let MIN_SAMPLE = 10; // menos entradas que esto no basta para juzgar una estación
export let META_WIP = 0; // tope de piezas en proceso (0 = sin tope): banda en la tendencia del Histórico de WIP
export const setMetas = (m?: { fpy: number; min: number; wip?: number }) => { if (m) { META_FPY = m.fpy; MIN_SAMPLE = m.min; META_WIP = m.wip ?? 0; } };

/** `fail`: FAIL_QTY (falló también el retest → reparación); no viene en lo leído de la base. */
export interface Rec { date: string; model: string; mo: string; group: string; tester: string; input: number; fp: number; ff: number; sp: number; fail?: number }

export const qty = (v: Cell) => { const n = Number(text(v)); return Number.isFinite(n) && n >= 0 ? n : NaN; };
/** Una celda con fecha → texto ISO: fecha de Excel, su número de serie (de 2000 a 2099: otro número no es fecha) o texto con «-» o «/». El único lector de fechas. */
function iso(v: Cell) {
  if (typeof v === 'number' && v >= 36526 && v < 73051) v = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400) * 1000); // al segundo: la fracción del día no es exacta
  return v instanceof Date ? v.toISOString().slice(0, 19).replace('T', ' ') : text(v).replace(/^(\d{4})[-/](\d{2})[-/](\d{2})/, '$1-$2-$3');
}
/** El día: 20261105 (WORK_DATE, texto o número) o cualquier fecha, con hora o sin ella → 2026-11-05. Una que no existe (mes 13) queda vacía: la fila es inválida. */
export function day(v: Cell) {
  const s = iso(v).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), d = /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
  return Number.isNaN(Date.parse(d)) ? '' : d;
}
/** Fecha y hora → «2026-05-21 14:58:21» (hora de planta, sin zona); sin hora, vacía. */
export function when(v: Cell) {
  const m = iso(v).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/);
  return m && day(m[1]) ? `${m[1]} ${m[2]}${m[3] ?? ':00'}` : '';
}

/** Filas válidas; `bad` son números de fila del archivo (contando el encabezado) con fecha, modelo, estación o
 * cantidades inválidas, o que rompen la fórmula 1 de la guía: INPUT = FIRST_PASS + FIRST_FAIL. */
export function readTcqs(f: ParsedFile) {
  const at = Object.fromEntries(REQUIRED.map((c) => [c, f.headers.findIndex((h) => h.toUpperCase() === c)])) as Record<(typeof REQUIRED)[number], number>;
  const missing = REQUIRED.filter((c) => at[c] < 0), failAt = f.headers.findIndex((h) => h.toUpperCase() === 'FAIL_QTY');
  const records: Rec[] = [], bad: number[] = [];
  if (missing.length) return { records, missing, bad };
  f.rows.forEach((r, i) => {
    const rec: Rec = {
      date: day(r[at.WORK_DATE]), model: text(r[at.MODEL_NAME]), mo: text(r[at.MO_NUMBER]), group: text(r[at.GROUP_NAME]), tester: text(r[at.STATION_NAME]),
      input: qty(r[at.INPUT_QTY]), fp: qty(r[at.FIRST_PASS_QTY]), ff: qty(r[at.FIRST_FAIL_QTY]), sp: qty(r[at.SECOND_PASS_QTY]),
    };
    if (failAt >= 0) rec.fail = qty(r[failAt]);
    if (!rec.date || !rec.model || !rec.group || [rec.input, rec.fp, rec.ff, rec.sp].some(Number.isNaN) || rec.fp + rec.ff !== rec.input) bad.push(i + 2);
    else records.push(rec);
  });
  return { records, missing, bad };
}

/** Fila que no cuadra: n.º de fila del archivo (con encabezado), qué dice el archivo y qué da la fórmula. */
export interface Mismatch { fila: number; fecha: string; estacion: string; archivo: number; calculado: number }
/** Una comprobación del archivo contra las fórmulas: filas que cuadran, que no, y hasta 10 de ejemplo. */
export interface Check { ok: number; mal: number; ejemplos: Mismatch[] }
/** Congruencia del TCQS con nuestras fórmulas, fila por fila (sin redondeos de más: el archivo da % enteros, se tolera ±0.6 pts).
 * `reportado`: lo que dicen las columnas de % del archivo, ponderado por entradas; `calculado`: nuestras fórmulas. */
export interface Congruencia {
  filas: number;
  campos: Partial<Record<'entradas' | 'segunda_falla' | 'fpy' | 'retest' | 'final', Check>>;
  reportado: { fpy: number; retest: number; final: number };
  calculado: { fpy: number; retest: number; final: number };
}
/** «75%», «75», 0.75 (Excel) → 75. */
const rate = (v: Cell) => { const s = text(v), n = Number(s.replace('%', '')); return !s || !Number.isFinite(n) ? NaN : !s.includes('%') && n <= 1 && typeof v === 'number' ? n * 100 : n; };

export function congruence(f: ParsedFile, keep: (model: string) => boolean = () => true): Congruencia {
  const col = (c: string) => f.headers.findIndex((h) => h.toUpperCase() === c);
  const at = { IN: col('INPUT_QTY'), FP: col('FIRST_PASS_QTY'), FF: col('FIRST_FAIL_QTY'), SP: col('SECOND_PASS_QTY'), RF: col('REFAIL_QTY'),
    FPY: col('FPRATE'), RT: col('RETESTRATE'), FY: col('FINAL_YIELD_RATE'), M: col('MODEL_NAME'), D: col('WORK_DATE'), G: col('GROUP_NAME') };
  const campos: Congruencia['campos'] = {}, sum = { in: 0, fpy: 0, rt: 0, fy: 0 };
  let row: Cell[] = [], fila = 0;
  const mark = (k: keyof Congruencia['campos'], archivo: number, calculado: number, good = Math.abs(archivo - calculado) <= 0.6) => {
    const c = (campos[k] ??= { ok: 0, mal: 0, ejemplos: [] });
    if (good) c.ok++;
    else if (++c.mal <= 10) c.ejemplos.push({ fila, fecha: day(row[at.D]), estacion: text(row[at.G]), archivo, calculado: Math.round(calculado * 10) / 10 });
  };
  const rs: Rec[] = [];
  f.rows.forEach((r, i) => {
    const IN = qty(r[at.IN]), FP = qty(r[at.FP]), FF = qty(r[at.FF]), SP = qty(r[at.SP]);
    row = r; fila = i + 2;
    if (!(IN > 0) || [FP, FF, SP].some(Number.isNaN) || !keep(text(r[at.M]))) return;
    rs.push({ date: '', model: '', mo: '', group: text(r[at.G]), tester: '', input: IN, fp: FP, ff: FF, sp: SP });
    mark('entradas', IN, FP + FF, FP + FF === IN); // fórmula 1
    // 2da falla = 1ra falla que no pasó el retest; un retest de otro día la descuadra (esperado, no es error del archivo)
    if (at.RF >= 0) mark('segunda_falla', qty(r[at.RF]), Math.max(0, FF - SP), qty(r[at.RF]) === Math.max(0, FF - SP));
    const fpy = rate(r[at.FPY]), rt = rate(r[at.RT]), fy = rate(r[at.FY]);
    if (at.FPY >= 0) mark('fpy', fpy, (100 * FP) / IN);
    if (at.RT >= 0) mark('retest', rt, (100 * SP) / IN);
    if (at.FY >= 0) mark('final', fy, Math.min(100, (100 * (FP + SP)) / IN)); // el archivo topa en 100 %
    sum.in += IN; sum.fpy += fpy * IN; sum.rt += rt * IN; sum.fy += fy * IN;
  });
  const t = totals(rs);
  return { filas: rs.length, campos, reportado: { fpy: sum.fpy / sum.in, retest: sum.rt / sum.in, final: sum.fy / sum.in }, calculado: { fpy: t.fpy, retest: t.retest, final: t.final } };
}

/** Números de modelo dentro del texto de las celdas (BOM): 920-9K33R-00MV-GS0, 699-9T363-1300-000, SA029400, MA017863… */
export function modelsFrom(f: ParsedFile) {
  const re = /\b(?:\d{3}-[0-9A-Z]{5}-[0-9A-Z]{4}-[0-9A-Z]{3}|[A-Z]{2}\d{6})\b/g;
  const all = [f.headers, ...f.rows].flat().map((c) => text(c).toUpperCase()).join('\n');
  return [...new Set(all.match(re))];
}

/** El BOM nombra MA016491 lo que el TCQS registra como SA016491 (mismo número de parte): se comparan iguales. */
export const modelKey = (m: string) => m.trim().toUpperCase().replace(/^MA(?=\d{6}$)/, 'SA');

export interface Totals {
  input: number; fp: number; ff: number;
  /** Segundos pases que sí cuentan: nunca más que las primeras fallas de su misma estación. */
  sp: number;
  /** Segundos pases sin su primera falla en el rango (retest de otro día o de una entrada anterior). */
  extra: number;
  fpy: number; final: number; retest: number; recovered: number;
}
/** Entradas 0 = sin dato (NaN), no 0 % (guía, regla 2). */
const pct = (a: number, b: number) => (b ? (a / b) * 100 : NaN);

export function totals(rs: Rec[]): Totals {
  const t = { input: 0, fp: 0, ff: 0, sp: 0 };
  for (const r of rs) { t.input += r.input; t.fp += r.fp; t.ff += r.ff; t.sp += r.sp; }
  // ponderado (guía, fórmula 10), y así FPY + Retest = Final Yield (regla de comprobación). El tope va por estación: los retests
  // de más de una no cubren las fallas de otra, y el total es la suma de sus estaciones (y el NDF)
  const est = new Map<string, { ff: number; sp: number }>();
  for (const r of rs) { const e = est.get(r.group) ?? est.set(r.group, { ff: 0, sp: 0 }).get(r.group)!; e.ff += r.ff; e.sp += r.sp; }
  const sp = [...est.values()].reduce((a, e) => a + Math.min(e.sp, e.ff), 0);
  return {
    ...t, sp, extra: t.sp - sp,
    fpy: pct(t.fp, t.input),
    retest: pct(sp, t.input),
    final: pct(t.fp + sp, t.input),
    // de las que fallaron la primera vez, cuántas pasaron al re-probarlas (guía, fórmula 11)
    recovered: pct(sp, t.ff),
  };
}

/** Totales por grupo (estación, tester, modelo…), en el orden de `sort`. */
export function by(rs: Rec[], key: (r: Rec) => string) {
  const m = new Map<string, Rec[]>();
  for (const r of rs) (m.get(key(r)) ?? m.set(key(r), []).get(key(r))!).push(r);
  return [...m].map(([name, list]) => ({ name, ...totals(list) }));
}

/** Rolled throughput yield: producto del FPY de cada estación con entradas. */
/** Orden de peor a mejor FPY; las estaciones sin dato van al final. */
export const byFpy = (a: Totals, b: Totals) => (Number.isNaN(a.fpy) ? Infinity : a.fpy) - (Number.isNaN(b.fpy) ? Infinity : b.fpy);

/** Porcentaje con un decimal; «—» cuando no hay entradas. */
export const pctText = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '—');

export const rty = (stations: Totals[]) => stations.filter((s) => s.input > 0).reduce((p, s) => (p * s.fpy) / 100, 1) * 100;

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
/** Explicación al pasar el mouse sobre un diagnóstico. */
export const dxHint = (dx: string) => (dx === 'Datos insuficientes' ? `Los datos tomados del archivo Excel no son suficientes para un muestreo completo (menos de ${MIN_SAMPLE} entradas).` : undefined);
export function diagnose(t: Totals): [string, Tone] {
  if (!t.input) return ['Sin dato', 'neutral'];
  if (t.input < MIN_SAMPLE) return ['Datos insuficientes', 'neutral'];
  if (t.fpy >= META_FPY) return ['OK', 'ok'];
  if (t.final >= META_FPY) return ['Posible falsa falla', 'warn']; // se recupera en retest sin reparar: revisar fixture/tester
  return ['Crítico', 'bad'];
}

export type Grain = 'dia' | 'semana' | 'mes';
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const shortDay = (iso: string) => `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1]}`;

/** Clave ordenable y etiqueta del periodo de una fecha ISO. Semanas ISO (lunes a domingo). */
export function periodOf(iso: string, g: Grain): [string, string] {
  if (g === 'dia') return [iso, shortDay(iso)];
  if (g === 'mes') return [iso.slice(0, 7), `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`];
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // jueves de esa semana
  const y = d.getUTCFullYear(), w = 1 + Math.floor((d.getTime() - Date.UTC(y, 0, 1)) / 864e5 / 7);
  return [`${y}-W${String(w).padStart(2, '0')}`, `Sem ${w}`];
}

/** Periodos con datos, en orden: [clave, etiqueta]. */
export function periodsOf(rs: Rec[], g: Grain) {
  return [...new Map(rs.map((r) => periodOf(r.date, g)))].sort(([a], [b]) => (a < b ? -1 : 1));
}

/** Cambio contra el periodo anterior, a un decimal; sin cambio si falta dato o alguno de los dos
 * periodos tiene muy pocas entradas (guía, regla 1: con poco volumen el porcentaje no es estable). */
type WithInput<K extends string> = { input: number } & Record<K, number>;
export function change<K extends string>(cur: WithInput<K>, prev: WithInput<K> | undefined, key: K) {
  if (!prev || cur.input < MIN_SAMPLE || prev.input < MIN_SAMPLE) return undefined;
  const d = cur[key] - prev[key];
  return Number.isFinite(d) ? Math.round(d * 10) / 10 : undefined;
}

export const ACTION = { bad: 'Falla real del proceso: revisar la estación.', warn: 'Se recupera en retest sin reparar: revisar fixture, puntas o tester.' };

/** Hasta 3 estaciones a revisar: primero las críticas, luego las posibles falsas fallas; dentro, peor FPY primero. */
export function toWatch<T extends Totals>(stations: T[]) {
  return stations.filter((s) => s.input > 0).map((s) => ({ ...s, dx: diagnose(s) })).filter((s) => s.dx[1] === 'bad' || s.dx[1] === 'warn')
    .sort((a, b) => (a.dx[1] === b.dx[1] ? byFpy(a, b) : a.dx[1] === 'bad' ? -1 : 1)).slice(0, 3);
}

export interface AlertaY { name: string; tipo: 'cae' | 'falta'; /** FPY del día y el habitual (`falta`: NaN el del día). */ fpy: number; habitual: number; input: number; ff: number; dias: number }
/** Alertas de datos: cada estación del día contra sus propios 14 días anteriores con muestra (no contra la meta).
 * `cae`: su FPY bajó 2 pts o más y más de 3 desviaciones (la mayor entre la del azar con esas entradas y la que ya tenía de un día a otro),
 * con 3 fallas o más. `falta`: trajo entradas en los últimos 5 días y hoy ninguna. Con menos de 5 días de historia no se dice nada. */
export function alertasY(dia: Rec[], antes: Rec[]): AlertaY[] {
  const hoy = new Map(by(dia, (r) => r.group).map((s) => [s.name, s])), ult5 = [...new Set(antes.filter((r) => r.input > 0).map((r) => r.date))].sort().slice(-5), out: AlertaY[] = [];
  if (!dia.some((r) => r.input > 0) || ult5.length < 5) return out;
  for (const name of new Set(antes.map((r) => r.group))) {
    const dias = by(antes.filter((r) => r.group === name), (r) => r.date).filter((d) => d.input > 0), buenos = dias.filter((d) => d.input >= MIN_SAMPLE).sort((a, b) => (a.name < b.name ? -1 : 1)).slice(-14), h = hoy.get(name);
    const suma = buenos.reduce((t, d) => ({ i: t.i + d.input, fp: t.fp + d.fp }), { i: 0, fp: 0 }), p = pct(suma.fp, suma.i);
    if (!h?.input) { if (ult5.every((d) => dias.some((x) => x.name === d))) out.push({ name, tipo: 'falta', fpy: NaN, habitual: p, input: 0, ff: 0, dias: ult5.length }); continue; }
    if (h.input < MIN_SAMPLE || buenos.length < 5 || h.ff < 3) continue;
    const media = buenos.reduce((t, d) => t + d.fpy, 0) / buenos.length, entreDias = Math.sqrt(buenos.reduce((t, d) => t + (d.fpy - media) ** 2, 0) / (buenos.length - 1));
    if (p - h.fpy >= Math.max(2, 3 * entreDias, 3 * Math.sqrt((p * (100 - p)) / h.input))) out.push({ name, tipo: 'cae', fpy: h.fpy, habitual: p, input: h.input, ff: h.ff, dias: buenos.length });
  }
  return out.sort((a, b) => (a.tipo === b.tipo ? (b.habitual - b.fpy) - (a.habitual - a.fpy) || a.name.localeCompare(b.name) : a.tipo === 'cae' ? -1 : 1));
}

/** Fila de la tabla yield_resumen en Neon: conteos por día × modelo × estación (los % se calculan al leer). */
/** `ordenes`: MO_NUMBER del grupo separados por coma (las filas viejas no lo traen). */
export interface DbRow { fecha: string; modelo: string; estacion: string; entradas: number; primer_pase: number; primera_falla: number; segundo_pase: number; ordenes?: string }

export function daily(rs: Rec[]): DbRow[] {
  const m = new Map<string, DbRow>();
  for (const r of rs) {
    const k = `${r.date}|${r.model}|${r.group}`;
    const d = m.get(k) ?? m.set(k, { fecha: r.date, modelo: r.model, estacion: r.group, entradas: 0, primer_pase: 0, primera_falla: 0, segundo_pase: 0, ordenes: '' }).get(k)!;
    d.entradas += r.input; d.primer_pase += r.fp; d.primera_falla += r.ff; d.segundo_pase += r.sp;
    if (r.mo && !d.ordenes!.split(',').includes(r.mo)) d.ordenes = d.ordenes ? `${d.ordenes},${r.mo}` : r.mo;
  }
  return [...m.values()];
}

/** El histórico de Neon con forma de TCQS, para que todas las pantallas lo lean igual. */
/** Órdenes distintas detrás de las filas (lo leído de la base trae varias por fila, separadas por coma). */
export const countOrders = (rs: Rec[]) => new Set(rs.flatMap((r) => r.mo.split(',')).filter(Boolean)).size;

export function fromDb(rows: DbRow[]): ParsedFile {
  return {
    headers: [...REQUIRED],
    rows: rows.map((r) => [r.fecha, r.modelo, r.ordenes ?? '', r.estacion, '', r.entradas, r.primer_pase, r.primera_falla, r.segundo_pase]),
  };
}

export const plus = (iso: string, days: number) => new Date(Date.parse(iso) + days * 864e5).toISOString().slice(0, 10);
/** Comparativas: el rango elegido y el anterior. Semana: lunes a sábado (sin domingo) contra la semana anterior. */
export function ranges(day: string, mode: 'dia' | 'semana'): [[string, string], [string, string]] {
  if (mode === 'dia') return [[day, day], [plus(day, -1), plus(day, -1)]];
  const mon = plus(day, -((new Date(day).getUTCDay() + 6) % 7));
  return [[mon, plus(mon, 5)], [plus(mon, -7), plus(mon, -2)]];
}
