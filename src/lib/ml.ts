// ML (experimental): qué tipo de archivo es un Excel y a dónde va. Reglas (las columnas obligatorias de cada lector) + Naive Bayes
// entrenado con los ejemplos que confirman los usuarios. Un ejemplo guarda solo rasgos (palabras de encabezados y formas), nunca valores.
// Sin Pallets (por decisión: SFC y tabla de piso quedan fuera).
import type { Cell } from './files.ts';
import { FAIL_REQUIRED } from './fails.ts';
import { modelsFrom, REQUIRED } from './tcqs.ts';
import { WIP_REQUIRED } from './wip.ts';

export const TIPOS = {
  TCQS: { nombre: 'TCQS (yield por estación)', firma: REQUIRED, ruta: '/yield/carga', donde: 'Yield → Carga de datos' },
  FALLAS: { nombre: 'Primeras fallas (FirstFail)', firma: FAIL_REQUIRED, ruta: '/yield/carga', donde: 'Yield → Carga de datos (NDF)' },
  WIP: { nombre: 'WIP del MES', firma: WIP_REQUIRED, ruta: '/wip/carga', donde: 'WIP → Carga de datos' },
  BOM: { nombre: 'Modelos de Juliet (BOM)', firma: [] as readonly string[], ruta: '/base', donde: 'Base de datos → Modelos' },
} as const;
export type Tipo = keyof typeof TIPOS;
export const LISTA = Object.keys(TIPOS) as Tipo[];
export interface Hoja { nombre: string; filas: Cell[][] }
export interface Ejemplo { tipo: Tipo; rasgos: string[] }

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

/** Reglas: qué parte de la firma (columnas obligatorias) trae el archivo. El BOM no tiene firma: se reconoce por sus números de modelo. */
export function reglas(headers: string[], filas: Cell[][]): Record<Tipo, number> {
  const hs = new Set(headers.map((h) => h.trim().toUpperCase()));
  const out = Object.fromEntries(LISTA.map((t) => [t, TIPOS[t].firma.length ? TIPOS[t].firma.filter((c) => hs.has(c)).length / TIPOS[t].firma.length : 0])) as Record<Tipo, number>;
  if (modelsFrom({ headers, rows: filas.slice(0, 200) }).length >= 3) out.BOM = 0.9;
  return out;
}

/** Naive Bayes (Bernoulli, suavizado de Laplace): probabilidad de cada tipo con ejemplos, por la parte de los rasgos del archivo que
 * sus ejemplos ya vieron (cobertura). Con menos del 30 % de cobertura el tipo no cuenta: un archivo nunca visto no se reparte entre los
 * tipos conocidos, y con pocos ejemplos el modelo no se cree de más. */
export function bayes(ejemplos: Ejemplo[], rs: string[]): Partial<Record<Tipo, number>> {
  const por = new Map<Tipo, Ejemplo[]>();
  for (const e of ejemplos) por.set(e.tipo, [...(por.get(e.tipo) ?? []), e]);
  const logs: [Tipo, number, number][] = [];
  for (const [t, es] of por) {
    const cuenta = new Map<string, number>();
    for (const e of es) for (const x of new Set(e.rasgos)) cuenta.set(x, (cuenta.get(x) ?? 0) + 1);
    const cob = rs.filter((x) => cuenta.has(x)).length / (rs.length || 1);
    if (cob < 0.3) continue;
    let l = Math.log(es.length / ejemplos.length);
    for (const x of rs) l += Math.log(((cuenta.get(x) ?? 0) + 1) / (es.length + 2));
    logs.push([t, l, cob]);
  }
  const m = Math.max(...logs.map(([, l]) => l)), s = logs.reduce((a, [, l]) => a + Math.exp(l - m), 0);
  return Object.fromEntries(logs.map(([t, l, cob]) => [t, (Math.exp(l - m) / s) * cob]));
}

export interface Lectura { hoja: string; fila: number; headers: string[]; filas: Cell[][]; rasgos: string[] }
export interface Resultado { tipo: Tipo | 'desconocido'; pct: number; lectura: Lectura; puntajes: { tipo: Tipo; reglas: number; bayes?: number; total: number }[] }

/** Lee cada hoja (encabezado donde esté) y se queda con la que mejor encaja. Cuenta el mayor entre reglas y lo aprendido (Bayes). */
export function detectar(hojas: Hoja[], ejemplos: Ejemplo[]): Resultado {
  let mejor: Resultado | undefined;
  for (const h of hojas) {
    const i = encabezado(h.filas), headers = (h.filas[i] ?? []).map((c, k) => (c == null || c === '' ? `Columna ${k + 1}` : String(c).trim()));
    const filas = h.filas.slice(i + 1), rs = rasgos(headers, filas), rg = reglas(headers, filas), nb = ejemplos.length ? bayes(ejemplos, rs) : {};
    const puntajes = LISTA.map((t) => {
      const b = nb[t], total = Math.max(rg[t], b ?? 0);
      return { tipo: t, reglas: rg[t], bayes: b, total };
    }).sort((a, b) => b.total - a.total);
    const r: Resultado = { tipo: puntajes[0].total >= MIN ? puntajes[0].tipo : 'desconocido', pct: puntajes[0].total, lectura: { hoja: h.nombre, fila: i, headers, filas, rasgos: rs }, puntajes };
    if (!mejor || r.pct > mejor.pct) mejor = r;
  }
  return mejor ?? { tipo: 'desconocido', pct: 0, lectura: { hoja: '', fila: 0, headers: [], filas: [], rasgos: [] }, puntajes: [] };
}

// «Cargar en…»: el archivo pasa a la página de Carga de su área, que lo lee con su lector de siempre (y guarda el WIP en el historial)
// con la hoja y el renglón de encabezado que encontró ML (la carga normal lee la primera hoja desde el primer renglón)
export interface Donde { hoja: string; fila: number }
let paraCargar: { tipo: string; file: File; donde: Donde } | undefined;
export const enviarACarga = (tipo: string, file: File, donde: Donde) => { paraCargar = { tipo, file, donde }; };
export const tomarParaCargar = (tipo: string) => { if (paraCargar?.tipo !== tipo) return; const x = paraCargar; paraCargar = undefined; return x; };
