// ML (experimental): qué tipo de archivo es un Excel y a dónde va. Reglas (las columnas obligatorias de cada lector) + Naive Bayes
// entrenado con los ejemplos que confirman los usuarios. Un ejemplo guarda solo rasgos (palabras de encabezados y formas), nunca valores.
// Lo usan el asistente de Cargar archivos (`revisar`) y la página de ML (`detectar`).
import type { Cell } from './files.ts';
import { FAIL_REQUIRED } from './fails.ts';
import { modelsFrom, REQUIRED, when } from './tcqs.ts';
import { SUBTOTAL_COLUMNAS, SUBTOTAL_REQUIRED } from './empaque.ts';
import { VINC_COLUMNAS, VINC_REQUIRED, WIP_COLUMNAS, WIP_REQUIRED, WIPMO_REQUIRED } from './wip.ts';
import { QC_REQUIRED } from './reparaciones.ts';
import { DFAN_REQUIRED, QM_REQUIRED } from './analisis.ts';
import { col, leerComo, reconocerNueva, sugerir } from './familias.ts';

export const TIPOS = {
  TCQS: { nombre: 'TCQS (yield por estación)', firma: REQUIRED, ruta: '/yield/carga', donde: 'Yield → Cargar archivos' },
  FALLAS: { nombre: 'Primeras fallas (FirstFail)', firma: FAIL_REQUIRED, ruta: '/yield/carga', donde: 'Yield → Cargar archivos (NDF)' },
  WIP: { nombre: 'WIP del MES', firma: WIP_REQUIRED, ruta: '/wip/carga', donde: 'WIP → Cargar archivos' },
  QM: { nombre: 'QM (yield por línea)', firma: QM_REQUIRED, ruta: '/yield/carga', donde: 'Yield → Cargar archivos (QM)' },
  DFAN: { nombre: 'DATA ANALYSIS (fallas analizadas)', firma: DFAN_REQUIRED, ruta: '/yield/carga', donde: 'Yield → Cargar archivos (DATA ANALYSIS)' },
  // resumen por orden del MES (.xls): una fila por MO con piezas por estación; se ve en Piezas
  WIPMO: { nombre: 'WIP por orden (MES)', firma: WIPMO_REQUIRED, ruta: '/wip/carga', donde: 'WIP → Cargar archivos (WIP por orden)' },
  QC: { nombre: 'QC (reparaciones)', firma: QC_REQUIRED, ruta: '/fallas/carga', donde: 'Fallas → Cargar archivos' },
  BOM: { nombre: 'Modelos de Juliet (BOM)', firma: [] as readonly string[], ruta: '/base', donde: 'Base de datos → Modelos' },
  // al final: sus 3 columnas también pueden venir en otro reporte, y en un empate gana el primero
  VINCULOS: { nombre: 'Vínculos de subensambles', firma: VINC_REQUIRED, ruta: '/wip/carga', donde: 'WIP → Cargar archivos (Vínculos)' },
  // después de WIP: un WIP completo también trae estas columnas, y en un empate gana el primero
  SUBTOTAL: { nombre: 'Total de subensambles', firma: SUBTOTAL_REQUIRED, ruta: '/wip/carga', donde: 'WIP → Cargar archivos (Total de subensambles)' },
} as const;
export type Tipo = keyof typeof TIPOS;
export const LISTA = Object.keys(TIPOS) as Tipo[];
/** Columnas opcionales que también usa cada lector: ya significan algo, así que no pueden pasar por otra. */
export const OPCIONALES: Partial<Record<Tipo, readonly string[]>> = { WIP: WIP_COLUMNAS, VINCULOS: VINC_COLUMNAS, SUBTOTAL: SUBTOTAL_COLUMNAS, TCQS: ['REFAIL_QTY', 'FPRATE', 'RETESTRATE', 'FINAL_YIELD_RATE'], DFAN: ['QTY'] };
/** Todo nombre que algún lector conoce: no se sugiere como otra columna. */
export const CONOCIDAS = new Set(LISTA.flatMap((t): readonly string[] => [...TIPOS[t].firma, ...(OPCIONALES[t] ?? [])]));
export interface Hoja { nombre: string; filas: Cell[][] }
export interface Ejemplo { tipo: Tipo; rasgos: string[] }

/** Renglones donde se busca o se elige el encabezado. */
export const RENGLONES = 20;
const MIN = 0.5; // menos que esto en el mejor tipo: «desconocido»

/** Renglón de encabezado: entre los primeros 15, el que tiene más celdas de texto (no números ni fechas). */
export function encabezado(filas: Cell[][]) {
  let mejor = 0, max = -1;
  filas.slice(0, 15).forEach((f, i) => {
    const n = f.filter((c) => typeof c === 'string' && c.trim() && !/^[\d.,\s:/-]+$/.test(c)).length;
    if (n > max) { max = n; mejor = i; }
  });
  return mejor;
}

/** Forma de un valor: letras → A, dígitos → 9 (rachas juntas), fecha o número. `MT262770000T` → `A9A`, `PALFX98195` → `A9`. */
export function forma(v: Cell): string {
  if (v == null || v === '') return '';
  if (v instanceof Date || (typeof v === 'string' && /^\d{4}[-/]\d{2}[-/]\d{2}/.test(v))) return 'fecha';
  if (typeof v === 'number' || typeof v === 'boolean') return typeof v;
  return v.trim().slice(0, 40).replace(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g, 'A').replace(/\d+/g, '9').replace(/\s+/g, '_').slice(0, 20);
}

/** Rasgos de una tabla: `h:<palabra>` de cada encabezado y `f:<forma>` más común de cada columna (20 valores). */
export function rasgos(headers: string[], filas: Cell[][]) {
  const r = new Set<string>();
  headers.forEach((h, i) => {
    for (const w of h.toLowerCase().split(/[^a-z0-9áéíóúñ]+/)) if (w.length > 1) r.add(`h:${w.slice(0, 30)}`);
    const cuenta = new Map<string, number>();
    for (const f of filas.slice(0, 20)) { const x = forma(f[i] ?? null); if (x) cuenta.set(x, (cuenta.get(x) ?? 0) + 1); }
    const top = [...cuenta].sort((a, b) => b[1] - a[1])[0];
    if (top) r.add(`f:${top[0]}`);
  });
  return [...r].slice(0, 300);
}

/** Reglas: qué parte de la firma (columnas obligatorias) trae el archivo, también con los nombres que confirmó un administrador. El BOM no tiene firma: se reconoce por sus números de modelo. */
export function reglas(headers: string[], filas: Cell[][]): Record<Tipo, number> {
  const hs = new Set(headers.map(col)), parte = (t: Tipo) => { const s = new Set(leerComo(t, headers).map(col)); return TIPOS[t].firma.filter((c) => s.has(c)).length / TIPOS[t].firma.length; };
  const out = Object.fromEntries(LISTA.map((t) => [t, TIPOS[t].firma.length ? parte(t) : 0])) as Record<Tipo, number>;
  // la lista de modelos no trae órdenes: un reporte con MO también trae modelos y no es el BOM (el resumen de WIP del MES salía BOM 90 %)
  if (!hs.has('MO') && !hs.has('MO_NUMBER') && modelsFrom({ headers, rows: filas.slice(0, 200) }).length >= 3) out.BOM = 0.9;
  return out;
}

/** Naive Bayes (Bernoulli, suavizado de Laplace): probabilidad de cada tipo con ejemplos, por la parte de los rasgos del archivo que
 * sus ejemplos ya vieron (cobertura). Con menos del 30 % de cobertura el tipo no cuenta: un archivo nunca visto no se reparte entre los
 * tipos conocidos, y con pocos ejemplos el modelo no se cree de más. */
export const bayes = (ejemplos: Ejemplo[], rs: string[]) => puntua(entrenar(ejemplos), ejemplos.length, rs);

type Modelo = Map<Tipo, { n: number; cuenta: Map<string, number> }>;
function entrenar(ejemplos: Ejemplo[]): Modelo {
  const m: Modelo = new Map();
  for (const e of ejemplos) {
    const t = m.get(e.tipo) ?? { n: 0, cuenta: new Map() };
    t.n++; for (const x of new Set(e.rasgos)) t.cuenta.set(x, (t.cuenta.get(x) ?? 0) + 1);
    m.set(e.tipo, t);
  }
  return m;
}
/** `fuera`: un ejemplo que se descuenta del modelo (para probarlo contra los demás sin volver a entrenar). */
function puntua(m: Modelo, total: number, rs: string[], fuera?: Ejemplo): Partial<Record<Tipo, number>> {
  const sin = new Set(fuera?.rasgos), logs: [Tipo, number, number][] = [];
  if (fuera) total--;
  for (const [t, { n: n0, cuenta }] of m) {
    const yo = fuera?.tipo === t, n = n0 - (yo ? 1 : 0), c = (x: string) => (cuenta.get(x) ?? 0) - (yo && sin.has(x) ? 1 : 0);
    if (n <= 0) continue;
    const cob = rs.filter((x) => c(x) > 0).length / (rs.length || 1);
    if (cob < 0.3) continue;
    let l = Math.log(n / total);
    for (const x of rs) l += Math.log((c(x) + 1) / (n + 2));
    logs.push([t, l, cob]);
  }
  const mx = Math.max(...logs.map(([, l]) => l)), s = logs.reduce((a, [, l]) => a + Math.exp(l - mx), 0);
  return Object.fromEntries(logs.map(([t, l, cob]) => [t, (Math.exp(l - mx) / s) * cob]));
}

/** Calidad (ML5): cada ejemplo se prueba contra los demás (dejar uno fuera), solo con lo aprendido (sin reglas: el ejemplo no guarda
 * las columnas completas). Un ejemplo que el resto no reconoce como su tipo es «dudoso»: o es raro o lo confirmaron mal.
 * `con`: los que usa el modelo, para medir una versión con los mismos ejemplos que otra (2.75); el que ella no vio no se descuenta. */
export function evaluar<E extends Ejemplo>(ejemplos: E[], con: E[] = ejemplos) {
  const m = entrenar(con), vistos = new Set(con), de = entrenar(ejemplos);
  // el único ejemplo de su tipo no se puede probar (sin él, el tipo no existe): no cuenta ni como acierto ni como dudoso
  const filas = ejemplos.filter((e) => de.get(e.tipo)!.n > 1).map((e) => {
    const [t, p] = Object.entries(puntua(m, con.length, e.rasgos, vistos.has(e) ? e : undefined)).sort((a, b) => b[1]! - a[1]!)[0] ?? ['desconocido', 0];
    return { ...e, pred: (p! >= MIN ? t : 'desconocido') as Tipo | 'desconocido', pct: p! };
  });
  return { filas, aciertos: filas.filter((f) => f.pred === f.tipo).length, sinComparar: ejemplos.filter((e) => de.get(e.tipo)!.n < 2) };
}
/** Por familia: precisión (de los que llamó así, cuántos lo eran; null si no llamó así a ninguno) y cobertura (de los que lo son, cuántos reconoció). */
export const porFamilia = (filas: { tipo: Tipo; pred: string }[]) => LISTA.filter((t) => filas.some((f) => f.tipo === t)).map((tipo) => {
  const son = filas.filter((f) => f.tipo === tipo), dijo = filas.filter((f) => f.pred === tipo).length, bien = son.filter((f) => f.pred === tipo).length;
  return { tipo, ejemplos: son.length, precision: dijo ? bien / dijo : null, cobertura: bien / son.length };
});

export interface Lectura { hoja: string; fila: number; headers: string[]; filas: Cell[][]; rasgos: string[] }
export interface Resultado { tipo: Tipo | 'desconocido'; pct: number; lectura: Lectura; puntajes: { tipo: Tipo; reglas: number; bayes?: number; total: number }[] }

/** Una hoja leída con el encabezado en el renglón `fila`. */
export function leerEn(h: Hoja, fila = encabezado(h.filas)): Lectura {
  const headers = (h.filas[fila] ?? []).map((c, k) => (c == null || c === '' ? `Columna ${k + 1}` : String(c).trim())), filas = h.filas.slice(fila + 1);
  return { hoja: h.nombre, fila, headers, filas, rasgos: rasgos(headers, filas) };
}

/** Lee cada hoja (encabezado donde esté) y se queda con la que mejor encaja. Cuenta el mayor entre reglas y lo aprendido (Bayes). */
export function detectar(hojas: Hoja[], ejemplos: Ejemplo[]): Resultado {
  let mejor: Resultado | undefined;
  for (const h of hojas) {
    const lectura = leerEn(h), { headers, filas, rasgos: rs } = lectura, rg = reglas(headers, filas), nb = ejemplos.length ? bayes(ejemplos, rs) : {};
    const puntajes = LISTA.map((t) => {
      const b = nb[t], total = Math.max(rg[t], b ?? 0);
      return { tipo: t, reglas: rg[t], bayes: b, total };
    }).sort((a, b) => b.total - a.total);
    const r: Resultado = { tipo: puntajes[0].total >= MIN ? puntajes[0].tipo : 'desconocido', pct: puntajes[0].total, lectura, puntajes };
    if (!mejor || r.pct > mejor.pct) mejor = r;
  }
  return mejor ?? { tipo: 'desconocido', pct: 0, lectura: { hoja: '', fila: 0, headers: [], filas: [], rasgos: [] }, puntajes: [] };
}

/** Columnas obligatorias de `tipo` que no vienen. */
export const faltan = (tipo: Tipo, headers: string[]) => { const hs = new Set(headers.map((h) => h.trim().toUpperCase())); return TIPOS[tipo].firma.filter((c) => !hs.has(c)); };

/** Las columnas que faltan, cuando vienen con otro nombre casi igual y no hay duda de cuál es: una sola candidata por columna, que la app no use
 * para otra cosa, y con fechas de verdad si es una fecha. Vale solo para esta carga: no se guarda, así que un error no pasa a los demás. */
export function completar(tipo: Tipo, L: Lectura) {
  const headers = leerComo(tipo, L.headers), libres = headers.filter((h) => !CONOCIDAS.has(col(h))), cambios: [string, string][] = [];
  for (const c of faltan(tipo, headers)) {
    const h = sugerir(c, libres), i = headers.indexOf(h);
    if (!h || sugerir(c, libres.filter((x) => x !== h)) || cambios.some(([de]) => de === h) || headers.lastIndexOf(h) !== i) return;
    const vs = L.filas.slice(0, 200).map((f) => f[i] ?? null).filter((v) => v !== null && v !== '');
    if (/TIME|DATE/.test(c) && !(vs.length && vs.every((v) => /^\d{4}-\d{2}-\d{2}/.test(when(v))))) return;
    cambios.push([h, c]);
  }
  const m = new Map(cambios);
  return { lectura: { ...L, headers: headers.map((h) => m.get(h) ?? h) }, cambios };
}

/** Asistente de carga: un archivo al que le faltan columnas de `tipo` en su primer renglón. `propia`: sí las trae, en otra hoja o renglón;
 * `casi`: las trae con otro nombre (completar); `otro`: es otro reporte completo (un QM se parece 89 % a un TCQS: decide la firma completa, no el parecido); si no, a qué se parece más. */
export function revisar(tipo: Tipo, hojas: Hoja[], ejemplos: Ejemplo[]) {
  const rs = hojas.map((h) => detectar([h], ejemplos)), mio = (r: Resultado) => r.puntajes.find((p) => p.tipo === tipo)!;
  const propia = rs.find((r) => mio(r).reglas === 1)?.lectura, propio = Math.max(0, ...rs.map((r) => mio(r).total));
  const otro = rs.flatMap((r) => r.puntajes.filter((p) => p.reglas === 1 && p.tipo !== tipo && (p.tipo !== 'VINCULOS' || propio < 0.8)).map((p) => ({ tipo: p.tipo, donde: { hoja: r.lectura.hoja, fila: r.lectura.fila } })))[0];
  return { propia, otro: propia ? undefined : otro, casi: propia || otro || !TIPOS[tipo].firma.length ? undefined : rs.map((r) => completar(tipo, r.lectura)).find(Boolean), parecido: propio >= MIN ? tipo : detectar(hojas, ejemplos).tipo };
}

/** Qué es un archivo soltado sin decir dónde. La lista de modelos es lo último: un TCQS sin MO_NUMBER también trae modelos.
 * Los vínculos son 3 columnas que también trae un WIP: si casi es otro reporte, es ese (incompleto) y su fila dice qué le falta. */
export function reconocer(hojas: Hoja[], ejemplos: Ejemplo[]) {
  const r = detectar(hojas, ejemplos), otro = (min: number, por: 'total' | 'reglas') => r.puntajes.find((p) => p.tipo !== 'BOM' && p.tipo !== r.tipo && p[por] >= min)?.tipo;
  const tipo = (r.tipo === 'BOM' ? otro(MIN, 'total') : r.tipo === 'VINCULOS' ? otro(0.8, 'reglas') : undefined) ?? r.tipo;
  // una familia nueva tiene que parecerse más que cualquier reporte conocido; su encabezado pudo elegirse a mano, así que se busca en los primeros renglones
  const conocido = Math.max(0, ...r.puntajes.filter((p) => p.tipo !== 'BOM').map((p) => p.reglas));
  const nueva = hojas.flatMap((h) => h.filas.slice(0, RENGLONES).map((f, fila) => ({ h, fila, familia: reconocerNueva(f.map((c) => String(c ?? '')), conocido) }))).find((x) => x.familia);
  return { tipo, familia: nueva?.familia, lectura: nueva && leerEn(nueva.h, nueva.fila), donde: { hoja: r.lectura.hoja, fila: r.lectura.fila } };
}

// «Cargar en…»: el archivo pasa a la página de Carga de su área, que lo lee con su lector de siempre (y guarda el WIP en el historial)
// con la hoja y el renglón de encabezado que encontró ML (la carga normal lee la primera hoja desde el primer renglón)
export interface Donde { hoja: string; fila: number }
let paraCargar: { tipo: string; file: File; donde: Donde } | undefined;
export const enviarACarga = (tipo: string, file: File, donde: Donde) => { paraCargar = { tipo, file, donde }; };
export const tomarParaCargar = (tipo: string) => { if (paraCargar?.tipo !== tipo) return; const x = paraCargar; paraCargar = undefined; return x; };
