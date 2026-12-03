// Lectura local de archivos (nada sale del navegador): .xlsx con read-excel-file, .csv/.txt con papaparse.
// El CSV se deja como texto: los seriales con ceros a la izquierda (00123) deben cruzar tal cual.
import Papa from 'papaparse';
import readXlsxFile from 'read-excel-file/browser';

export type Cell = string | number | boolean | Date | null;
export interface ParsedFile { headers: string[]; rows: Cell[][] }

/** El .xlsx se lee en un Web Worker (no congela la página). Si el navegador no puede, falla y se lee en la página. */
function enWorker(file: File): Promise<Cell[][]>;
function enWorker(file: File, todas: true): Promise<{ nombre: string; filas: Cell[][] }[]>;
function enWorker(file: File, todas = false) {
  return new Promise((ok, mal) => {
    if (typeof Worker === 'undefined') return mal(new Error('sin worker'));
    const w = new Worker(new URL('./excel.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ filas?: Cell[][]; hojas?: unknown; error?: string }>) => { w.terminate(); if (e.data.error) mal(new Error(e.data.error)); else ok(todas ? e.data.hojas : e.data.filas ?? []); };
    w.onerror = (e) => { w.terminate(); mal(new Error(e.message)); };
    w.postMessage({ file, todas });
  });
}

const ext = (file: File) => file.name.split('.').pop()?.toLowerCase();
// el reporte de primeras fallas escapa las comillas como \" (no es CSV estándar) y corría columnas en ICT
// los avisos de papaparse (p. ej. delimitador en archivo de una columna) no impiden leer; vacío se reporta en parseFile
const leerCsv = async (file: File) => Papa.parse<string[]>((await file.text()).replaceAll('\\"', '""'), { skipEmptyLines: true }).data as Cell[][];

// el «.xls» que exporta el MES es una tabla HTML; el .xls binario (Excel 97-2003) no se lee
const ent = (c: string) => c.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').trim();
/** Filas de una tabla HTML, como texto (igual que el CSV). shortcut: sin rowspan/colspan, basta para las exportaciones del MES. */
export const leerHtml = (t: string): Cell[][] => [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, tr]) => [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, c]) => ent(c)));
async function leerXls(file: File) {
  const t = await file.text();
  if (!/<table/i.test(t)) throw new Error('Este .xls es de Excel 97-2003: ábrelo en Excel y guárdalo como .xlsx');
  return leerHtml(t);
}

/** Todas las hojas de un .xlsx, tal cual (el renglón de encabezado lo busca quien las usa: ML). Un .csv o el .xls del MES es una sola hoja. */
export async function leerHojas(file: File): Promise<{ nombre: string; filas: Cell[][] }[]> {
  const e = ext(file);
  if (e === 'csv' || e === 'txt') return [{ nombre: 'CSV', filas: await leerCsv(file) }];
  if (e === 'xls') return [{ nombre: 'XLS', filas: await leerXls(file) }];
  if (e !== 'xlsx') throw new Error('Formato no soportado: usa .xlsx, .csv o el .xls del MES');
  return enWorker(file, true).catch(async () => (await readXlsxFile(file)).map((h) => ({ nombre: h.sheet, filas: h.data as Cell[][] })));
}

/** `donde` (de ML): la hoja y el renglón de encabezado; si no, la primera hoja desde el primer renglón. */
export async function parseFile(file: File, donde?: { hoja: string; fila: number }): Promise<ParsedFile> {
  const e = ext(file);
  let table: Cell[][];
  if (donde) {
    table = ((await leerHojas(file)).find((h) => h.nombre === donde.hoja)?.filas ?? []).slice(donde.fila);
  } else if (e === 'xlsx') {
    table = await enWorker(file).catch(async () => ((await readXlsxFile(file))[0]?.data ?? []) as Cell[][]); // sin worker: en la página, como antes
  } else if (e === 'csv' || e === 'txt') {
    table = await leerCsv(file);
  } else if (e === 'xls') {
    table = await leerXls(file);
  } else {
    throw new Error('Formato no soportado: usa .xlsx, .csv o el .xls del MES');
  }
  if (!table.length) throw new Error('El archivo no tiene filas');
  const [head, ...rows] = table;
  return { headers: head.map((h, i) => (h == null || h === '' ? `Columna ${i + 1}` : String(h).trim())), rows };
}

/** Solo las columnas que se usan (por nombre, sin importar mayúsculas): menos memoria y menos espacio guardado en el equipo. */
export function soloColumnas(f: ParsedFile, cols: readonly string[]): ParsedFile {
  const idx = f.headers.map((h, i) => [h, i] as const).filter(([h]) => cols.includes(h.toUpperCase()));
  return { headers: idx.map(([h]) => h), rows: f.rows.map((r) => idx.map(([, i]) => r[i] ?? null)) };
}

/** Une varios archivos del mismo reporte en uno: columnas por nombre (las que falten quedan vacías), filas una tras otra. */
export function mergeParsed(parts: ParsedFile[]): ParsedFile {
  const headers = [...new Set(parts.flatMap((p) => p.headers))];
  return { headers, rows: parts.flatMap((p) => p.rows.map((r) => headers.map((h) => { const i = p.headers.indexOf(h); return i < 0 ? null : r[i] ?? null; }))) };
}
