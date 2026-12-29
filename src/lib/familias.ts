// Catálogo de familias de archivo (2.69, tabla familias_archivo): lo que un administrador confirmó. De los reportes que la app ya lee guarda
// con qué otros nombres llegan sus columnas; de una familia nueva (clave X_…), qué columnas trae y cuál es el serial, modelo, orden y fecha.
export const PAPELES = ['serial', 'modelo', 'orden', 'fecha'] as const;
export type Papel = (typeof PAPELES)[number];
export interface ColumnaFamilia { campo: string; nombres: string[]; papel?: Papel }
export interface Familia { clave: string; nombre: string; area: 'yield' | 'wip' | 'fallas'; es_wip_madre: boolean; es_pesada: boolean; columnas: ColumnaFamilia[] }

let familias: Familia[] = [];
/** Las pone la página al leerlas de la base; sin base se quedan las que había (o ninguna: solo los nombres de siempre). */
export const ponerFamilias = (xs: Familia[]) => { familias = xs; };
export const todasFamilias = () => familias;
export const familia = (clave: string) => familias.find((f) => f.clave === clave);
export const esNueva = (clave: string) => clave.startsWith('X_');
/** Nombre de columna para comparar. */
export const col = (h: string) => h.trim().toUpperCase();

/** Encabezados con el nombre que espera la app: uno confirmado se cambia solo si la columna buena no viene. */
export function leerComo(clave: string, headers: string[]): string[] {
  const out = [...headers], hay = new Set(headers.map(col));
  for (const c of familia(clave)?.columnas ?? []) {
    const i = hay.has(col(c.campo)) ? -1 : headers.findIndex((h) => c.nombres.includes(col(h)));
    if (i >= 0) out[i] = c.campo;
  }
  return out;
}

/** La familia nueva que más se parece: con todas sus columnas clave y al menos el 80 % de las demás. */
export function reconocerNueva(headers: string[]): Familia | undefined {
  const hay = new Set(headers.map(col)), parte = (f: Familia) => f.columnas.filter((c) => hay.has(c.campo)).length / f.columnas.length;
  return familias.filter((f) => esNueva(f.clave) && f.columnas.every((c) => !c.papel || hay.has(c.campo)) && parte(f) >= 0.8).sort((a, b) => parte(b) - parte(a))[0];
}

const pares = (s: string) => { const x = s.toLowerCase().replace(/[^a-z0-9]/g, ''); return Array.from({ length: Math.max(0, x.length - 1) }, (_, i) => x.slice(i, i + 2)); };
/** Parecido de dos nombres de columna (Dice por pares de letras), de 0 a 1. */
export function parecido(a: string, b: string) {
  const p = pares(a), q = pares(b), n = p.length + q.length;
  let iguales = 0;
  for (const x of p) { const i = q.indexOf(x); if (i >= 0) { iguales++; q.splice(i, 1); } }
  return n ? (2 * iguales) / n : 0;
}
const PISTAS: Record<Papel, RegExp> = { serial: /serial|serie|(^|[^a-z])sn([^a-z]|$)/i, modelo: /model/i, orden: /orden|order|(^|[^a-z])mo([^a-z]|$)/i, fecha: /fecha|date|time|hora/i };
export const sugerirPapel = (papel: Papel, headers: string[]) => headers.find((h) => PISTAS[papel].test(h)) ?? '';
/** La columna del archivo que más se parece a `campo` o, si ninguna llega a la mitad, la de su mismo papel («SN» para SERIAL_NUMBER).
 * Solo una sugerencia: la confirma el administrador. */
export function sugerir(campo: string, headers: string[]) {
  const [h] = headers.map((x) => [x, parecido(campo, x)] as const).filter(([, p]) => p >= 0.5).sort((a, b) => b[1] - a[1])[0] ?? [], papel = PAPELES.find((p) => PISTAS[p].test(campo));
  return h ?? (papel ? sugerirPapel(papel, headers) : '');
}
