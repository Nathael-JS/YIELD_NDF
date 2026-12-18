// Vista previa sin datos: de un archivo descargado solo salen los nombres de columna, el número de filas y el tipo de cada
// columna (número, fecha, texto o vacía). Ningún valor real sale de la laptop.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import readXlsxFile from 'read-excel-file/node';

const MAX = 20 * 1024 * 1024; // xlsx y json se leen completos: arriba de esto no hay vista previa
const MUESTRA = 200;

/** Tipo de una columna por una muestra de sus valores. */
export function tipo(xs) {
  const v = xs.filter((x) => x !== null && x !== undefined && String(x).trim() !== '');
  if (!v.length) return 'vacía';
  if (v.every((x) => typeof x === 'number' || /^-?\d+([.,]\d+)?$/.test(String(x).trim()))) return 'número';
  if (v.every((x) => x instanceof Date || /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$|^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(String(x).trim()))) return 'fecha';
  return 'texto';
}

const forma = (cols, filas, muestra) => ({ filas, columnas: cols.map((c, i) => ({ nombre: String(c ?? '').slice(0, 100), tipo: tipo(muestra.map((r) => r[i])) })).slice(0, 200) });

/** Separador de un CSV por su primera línea. */
const separador = (l) => [',', ';', '\t', '|'].reduce((a, b) => (l.split(b).length > l.split(a).length ? b : a));

/** { filas, columnas: [{ nombre, tipo }] } o null si el formato no tiene vista previa. */
export async function encabezados(archivo) {
  const ext = archivo.split('.').pop().toLowerCase();
  if (ext === 'csv' || ext === 'txt') {
    // línea por línea: no se carga el archivo completo. shortcut: no entiende saltos de línea dentro de comillas
    let cols = null, sep = ',', filas = 0; const muestra = [];
    for await (const l of createInterface({ input: createReadStream(archivo, 'utf8'), crlfDelay: Infinity })) {
      if (!cols) { sep = separador(l); cols = l.replace(/^\ufeff/, '').split(sep).map((x) => x.replace(/^"|"$/g, '')); continue; }
      if (!l.trim()) continue;
      filas++;
      if (muestra.length < MUESTRA) muestra.push(l.split(sep).map((x) => x.replace(/^"|"$/g, '')));
    }
    return cols && forma(cols, filas, muestra);
  }
  if (!['xlsx', 'json'].includes(ext) || (await stat(archivo)).size > MAX) return null;
  if (ext === 'xlsx') {
    const [hoja] = await readXlsxFile(archivo);
    const [cols, ...rs] = hoja?.data ?? [];
    return cols ? forma(cols, rs.length, rs.slice(0, MUESTRA)) : null;
  }
  if (ext === 'json') {
    const d = JSON.parse(await readFile(archivo, 'utf8')), rs = Array.isArray(d) ? d : null;
    if (!rs?.length || typeof rs[0] !== 'object') return null;
    const cols = Object.keys(rs[0]);
    return forma(cols, rs.length, rs.slice(0, MUESTRA).map((r) => cols.map((c) => r[c])));
  }
  return null;
}
