// Reporte de fallas: fallas del QC por P/N (ERROR_ITEM_CODE), descripción (ERROR_DESC), línea y periodo,
// con la tasa contra las entradas del TCQS (mismo día × modelo × estación).
import { idFalla, type Reparacion } from './reparaciones.ts';
import { periodOf } from './tcqs.ts';
import type { Period } from '../components/ui.tsx';

export interface Falla { fecha: string; linea: string; serial: string; modelo: string; mo: string; pn: string; estacion: string; codigo: string; descripcion: string; id: string }
export interface Entrada { fecha: string; modelo: string; estacion: string; entradas: number }

/** Una fila por componente; `id` junta las filas de la misma falla (serial × hora de prueba × código), que cuenta una vez, en el día de su prueba. */
export const deQc = (rs: Reparacion[]): Falla[] => rs.map((x) => ({ fecha: x.prueba.slice(0, 10), linea: x.linea, serial: x.serial, modelo: x.modelo, mo: x.mo,
  pn: x.pn, estacion: x.estacion, codigo: x.codigo, descripcion: x.descripcion || '(sin descripción)', id: idFalla(x) }));

/** Categoría del componente por el prefijo del P/N. */
export function categoria(pn: string) {
  const p = pn.toUpperCase();
  if (!p) return 'Sin P/N';
  if (/^(SA|MA|GB)\d|^\d{3}-/.test(p)) return 'Tarjeta o ensamble';
  const tabla: [RegExp, string][] = [[/^RES/, 'Resistor'], [/^CAP/, 'Capacitor'], [/^MTC/, 'Código genérico (MTC)'], [/^(DID|DIO|TRA|Q\d)/, 'Diodo / transistor'],
    [/^(IC|MEM)/, 'IC / memoria'], [/^CON/, 'Conector'], [/^IND/, 'Inductor'], [/^POW/, 'Potencia'], [/^DIS/, 'Discreto'], [/^LED/, 'LED']];
  return tabla.find(([re]) => re.test(p))?.[1] ?? 'Otro';
}

/** Granularidad según el rango: días hasta un mes, semanas hasta cuatro meses, si no meses. */
export const grano = (desde: string, hasta: string): Period => {
  const d = (Date.parse(hasta) - Date.parse(desde)) / 864e5;
  return d <= 31 ? 'dia' : d <= 120 ? 'semana' : 'mes';
};

const sumaPor = <T>(xs: Falla[], k: (f: Falla) => T) => {
  const m = new Map<T, number>();
  // cuenta fallas distintas, no filas: tres componentes cambiados en la misma falla son una falla
  const ids = new Map<T, Set<string>>();
  for (const f of xs) ids.set(k(f), (ids.get(k(f)) ?? new Set()).add(f.id));
  for (const [key, s] of ids) m.set(key, s.size);
  return [...m].sort((a, b) => b[1] - a[1]);
};
const tope = <T>(m: Map<T, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];

/** Componentes discretos (el «TOP1 discrete P/N» del reporte original): sin tarjetas, ICs, conectores ni códigos genéricos. */
const DISCRETOS = new Set(['Resistor', 'Capacitor', 'Diodo / transistor', 'Inductor', 'Discreto', 'LED']);

/** Todo lo del reporte con las fallas ya filtradas. `entradas`: las del TCQS del mismo rango (se cruzan por día × modelo × estación). */
export function reporte(fs: Falla[], entradas: Entrada[], g: Period) {
  const unicas = (xs: Falla[]) => new Set(xs.map((f) => f.id)).size, total = unicas(fs);
  const porSerial = sumaPor(fs, (f) => f.serial), repetidos = porSerial.filter(([, n]) => n >= 2);
  const conPn = fs.filter((f) => f.pn), pns = sumaPor(conPn, (f) => f.pn);
  // denominador: entradas de los mismos día × modelo × estación que tienen fallas en el filtro (si un modelo no tuvo fallas ese día, también cuenta)
  const modelos = new Set(fs.map((f) => f.modelo)), estaciones = new Set(fs.map((f) => f.estacion));
  const ent = entradas.filter((e) => modelos.has(e.modelo) && estaciones.has(e.estacion));
  const entTotal = ent.reduce((s, e) => s + e.entradas, 0);
  const per = (iso: string) => periodOf(iso, g);
  const periodos = [...new Map([...fs.map((f) => per(f.fecha)), ...ent.map((e) => per(e.fecha))]).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const enPer = (k: string) => unicas(fs.filter((f) => per(f.fecha)[0] === k));
  const entPer = (k: string) => ent.filter((e) => per(e.fecha)[0] === k).reduce((s, e) => s + e.entradas, 0);
  const cats = sumaPor(fs, (f) => categoria(f.pn));
  /** Matriz filas × columnas con las `n` filas de más fallas. */
  const matriz = (fila: (f: Falla) => string, col: (f: Falla) => string, cols: string[], n = 15) => {
    const filas = sumaPor(fs, fila).filter(([k]) => k).slice(0, n).map(([k]) => k);
    const celdas = filas.map((r) => cols.map((c) => unicas(fs.filter((f) => fila(f) === r && col(f) === c))));
    return { filas, cols, celdas };
  };
  // el modelo con más fallas: su tasa de daño contra el TCQS y la probabilidad de que un serial suyo con falla vuelva a fallar
  const [mt] = sumaPor(fs, (f) => f.modelo), modelo = mt && (() => {
    const xs = fs.filter((f) => f.modelo === mt[0]), e = ent.filter((x) => x.modelo === mt[0]).reduce((s, x) => s + x.entradas, 0);
    const ser = sumaPor(xs, (f) => f.serial), rep = ser.filter(([, n]) => n >= 2).length;
    return { nombre: mt[0], n: mt[1], entradas: e, tasa: e ? mt[1] / e : undefined, seriales: ser.length, repiten: rep, pRepetir: ser.length ? rep / ser.length : 0 };
  })();
  const lineas = sumaPor(fs, (f) => f.linea).filter(([k]) => k).map(([k]) => k).slice(0, 12);
  const tablaPn = pns.slice(0, 15).map(([pn, n]) => {
    const xs = conPn.filter((f) => f.pn === pn), d = new Map<string, number>(), l = new Map<string, number>();
    for (const f of xs) { d.set(f.descripcion, (d.get(f.descripcion) ?? 0) + 1); l.set(f.linea, (l.get(f.linea) ?? 0) + 1); }
    return { pn, n, share: n / Math.max(1, unicas(conPn)), seriales: new Set(xs.map((f) => f.serial)).size, lineas: new Set(xs.map((f) => f.linea).filter(Boolean)).size,
      modelos: new Set(xs.map((f) => f.modelo)).size, categoria: categoria(pn), descripcion: tope(d) ?? '', linea: tope(l) ?? '' };
  });
  return {
    total, seriales: porSerial.length, repetidos, pns: pns.length, conPn: unicas(conPn),
    entradas: entTotal, tasa: entTotal ? total / entTotal : undefined, topPn: pns[0], cats, modelo, modelos: modelos.size,
    topDiscreto: pns.find(([pn]) => DISCRETOS.has(categoria(pn))),
    periodos: periodos.map(([k, label]) => ({ k, label, n: enPer(k), ent: entPer(k), tasa: entPer(k) ? enPer(k) / entPer(k) : undefined })),
    paretoPn: pns, paretoDesc: sumaPor(fs, (f) => f.descripcion), paretoLinea: sumaPor(fs, (f) => f.linea || '(sin línea)'),
    pnPeriodo: matriz((f) => f.pn, (f) => per(f.fecha)[0], periodos.map(([k]) => k)),
    lineaPeriodo: matriz((f) => f.linea, (f) => per(f.fecha)[0], periodos.map(([k]) => k)),
    pnLinea: matriz((f) => f.pn, (f) => f.linea, lineas),
    tablaPn,
  };
}
export type Reporte = ReturnType<typeof reporte>;

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('es-MX')} %`;
/** Resumen y acciones en frases, con reglas sobre los números (como el reporte original). */
export function frases(r: Reporte) {
  const n = (x: number) => x.toLocaleString('es-MX');
  const resumen: string[] = [`${n(r.total)} fallas en ${n(r.seriales)} seriales; ${n(r.pns)} P/N de componente.`];
  if (r.tasa !== undefined) resumen.push(`Tasa de falla ${pct(r.tasa)} (${n(r.total)} de ${n(r.entradas)} entradas del TCQS).`);
  if (r.cats.length) resumen.push(`Categorías: ${r.cats.slice(0, 3).map(([c, x]) => `${c} ${n(x)} (${pct(x / r.total)})`).join(', ')}.`);
  if (r.topPn) resumen.push(`P/N principal: ${r.topPn[0]} con ${n(r.topPn[1])} fallas, ${pct(r.topPn[1] / Math.max(1, r.conPn))} de las que traen P/N.`);
  const top3 = r.paretoLinea.slice(0, 3);
  if (top3.length) resumen.push(`Líneas con más fallas: ${top3.map(([l, x]) => `${l} ${n(x)}`).join(', ')}.`);
  if (r.repetidos.length) resumen.push(`${n(r.repetidos.length)} seriales con 2 o más fallas (${pct(r.repetidos.length / Math.max(1, r.seriales))}); máximo ${n(r.repetidos[0][1])}.`);
  const ps = r.periodos.filter((p) => p.n);
  if (ps.length > 1) { const hi = ps.reduce((a, b) => (b.n > a.n ? b : a)), lo = ps.reduce((a, b) => (b.n < a.n ? b : a)); resumen.push(`Pico en ${hi.label} (${n(hi.n)}), mínimo en ${lo.label} (${n(lo.n)}).`); }
  const acciones: string[] = [];
  if (r.topPn) {
    const prom = r.topPn[1] / Math.max(1, ps.length);
    acciones.push(`P/N ${r.topPn[0]}: abrir 8D y revisar muestreo de entrada; meta: de ${n(Math.round(prom * 10) / 10)} a ≤ ${n(Math.round(prom * 5) / 10)} por periodo.`);
  }
  if (top3[0] && top3[0][0] !== '(sin línea)') acciones.push(`Línea ${top3[0][0]}: revisar fixture y manejo, que concentra ${pct(top3[0][1] / r.total)} de las fallas.`);
  if (r.repetidos.length) acciones.push(`Seriales repetidos: revisión visual después de reparar, con causa registrada; no cerrar hasta que bajen.`);
  if (r.total - r.conPn > 0) acciones.push(`${n(r.total - r.conPn)} fallas sin P/N: completar el registro antes de ordenar por componente.`);
  if (r.tasa !== undefined) acciones.push(`Seguimiento: medir la tasa cada semana con la misma definición y comparar 2 semanas antes y después.`);
  return { resumen, acciones };
}
