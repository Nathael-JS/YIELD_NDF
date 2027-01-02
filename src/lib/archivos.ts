// Copia en la base del último archivo de cada reporte de Yield y WIP (server/archivos.js): vuelve al iniciar sesión.
// Aparte de store.ts, que la carga solo si quedó una pendiente: sus lectores no entran en la página inicial.
import { DFAN_REQUIRED, QM_REQUIRED } from './analisis.ts';
import { dropArchivo, saveArchivo, type Copiado } from './db.ts';
import { FAIL_REQUIRED } from './fails.ts';
import type { ParsedFile } from './files.ts';
import { dropFile, saveFile } from './saved.ts';
import { TCQS_COLUMNAS } from './tcqs.ts';
import { WIP_COLUMNAS } from './wip.ts';

/** Las columnas que van de cada reporte: las mismas de ARCHIVOS (server/validate.js). El WIP por orden trae una por estación: van todas menos las notas. */
export const COLUMNAS: Record<Copiado, readonly string[] | null> = { TCQS: TCQS_COLUMNAS, FALLAS: FAIL_REQUIRED, QM: QM_REQUIRED, DFAN: [...DFAN_REQUIRED, 'QTY'], WIP: WIP_COLUMNAS, WIPMO: null };
export const esCopiado = (t: string): t is Copiado => Object.hasOwn(COLUMNAS, t);
/** La primera columna de cada nombre, que es la que usan los lectores. */
export function paraCopiar(tipo: Copiado, f: ParsedFile): ParsedFile {
  const cols = COLUMNAS[tipo], hs = f.headers.map((h) => h.trim()), igual = hs.map((h) => h.toUpperCase());
  const van = hs.flatMap((_, i) => (igual.indexOf(igual[i]) === i && (cols ? cols.includes(igual[i]) : igual[i] !== 'NOTE') ? [i] : []));
  return { headers: van.map((i) => hs[i]), rows: f.rows.map((r) => van.map((i) => r[i] ?? null)) };
}

const enCurso: Partial<Record<Copiado, Promise<unknown>>> = {};
/** La guarda y, mientras no llegue, lo deja anotado en este equipo para reintentar al abrir. `vigente`: sigue siendo el archivo cargado. */
export function guardarCopia(tipo: Copiado, f: ParsedFile & { name: string; cargado?: string }, vigente: () => boolean) {
  const va = (async () => {
    await saveFile(`copia:${tipo}`, f.cargado).catch(() => {});
    const r = await saveArchivo({ tipo, nombre: f.name.slice(0, 300), cargado: f.cargado!, ...paraCopiar(tipo, f) });
    if (vigente()) await dropFile(`copia:${tipo}`).catch(() => {});
    return r;
  })();
  enCurso[tipo] = va.catch(() => {});
  return va;
}
/** Espera a la que se esté guardando: si no, llegaría después de borrarla y el archivo volvería. */
export const quitarCopia = async (tipo: Copiado) => { await enCurso[tipo]; await dropFile(`copia:${tipo}`).catch(() => {}); await dropArchivo(tipo); };
