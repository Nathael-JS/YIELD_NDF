// Conexiones (2.74): qué manda el navegador para saber con qué se cruza un archivo, y cómo se lee la respuesta.
import type { Cell } from './files.ts';
import { text } from './tcqs.ts';

/** Un reporte guardado contra el archivo. `null`: ese reporte no trae el dato. `ejemplos`: serial, lo que dice el archivo y lo que dice el reporte (los guardados no los traen). */
export interface Conexion { clave: string; nombre: string; area: 'wip' | 'yield' | 'fallas'; seriales: number | null; modelos: number | null; ordenes: number | null; dif_modelo: number; dif_orden: number; ejemplos?: [string, string, string][] }
export interface ReporteConexion { archivo: string; seriales: number; modelos: number; ordenes: number; con: Conexion[]; usuario?: string; guardado?: string }

/** Serial, modelo y orden de cada fila, sin repetir. Solo salen esas tres columnas; lo de más de 80 letras no es ninguna de ellas. */
export function clavesDe(headers: string[], rows: Cell[][], cols: string[]) {
  const is = cols.map((c) => (c ? headers.indexOf(c) : -1)), out = new Map<string, string[]>();
  for (const r of rows) {
    const x = is.map((i) => { const v = i < 0 ? '' : text(r[i] ?? null); return v.length > 80 ? '' : v; });
    if (x.some(Boolean)) out.set(x.join('\u0000'), x);
  }
  return [...out.values()];
}

/** % en común: por serial; si no comparten ninguno, por orden y al final por modelo (un modelo en común dice poco). Con nada en común, 0. */
export function similitud(r: ReporteConexion, c: Conexion) {
  const ks = (['seriales', 'ordenes', 'modelos'] as const).filter((k) => r[k] && c[k] !== null), por = ks.find((k) => c[k]) ?? ks[0];
  return por && { por, pct: (c[por]! / r[por]) * 100 };
}
/** De la más a la menos parecida; las que no se cruzan, al final. */
export const ordenadas = (r: ReporteConexion) => r.con.map((c) => ({ ...c, s: similitud(r, c) })).sort((a, b) => (b.s?.pct ?? -1) - (a.s?.pct ?? -1));
