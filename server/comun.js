// Lo que comparten las rutas de la API: leer lo que llega, contestar y de quién son los datos que ve cada cuenta.
import { gunzipSync, gzipSync } from 'node:zlib';
import { db } from './base.js';

const LIMIT = 5 * 1024 * 1024;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;

// respuestas grandes (el detalle de un corte, el resumen de Yield) van comprimidas si el navegador lo acepta
export const json = (res, code, body) => {
  const s = JSON.stringify(body), gz = res.gzip && s.length > 2048;
  res.writeHead(code, { 'content-type': 'application/json', vary: 'accept-encoding', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(gz ? gzipSync(s) : s);
};

async function leerCuerpo(req, limit = LIMIT) {
  let size = 0; const parts = [];
  const grande = () => Object.assign(new Error(`Archivo demasiado grande (máx. ${limit / 1024 / 1024} MB)`), { code: 413 });
  for await (const c of req) { size += c.length; if (size > limit) throw grande(); parts.push(c); }
  // cuerpo comprimido (el WIP lo manda en gzip): el tope vale también ya descomprimido, para que un archivo chico no infle la memoria
  if (req.headers['content-encoding'] === 'gzip') {
    try { return JSON.parse(gunzipSync(Buffer.concat(parts), { maxOutputLength: limit }).toString('utf8')); } catch (e) { throw e.code === 'ERR_BUFFER_TOO_LARGE' ? grande() : Object.assign(new SyntaxError('Cuerpo comprimido inválido'), { code: 400 }); }
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export const body = async (req, limit) => { const b = await leerCuerpo(req, limit); if (!b || typeof b !== 'object') throw new SyntaxError('Se esperaba un objeto JSON'); return b; };

/** Dueños cuyos datos ve una cuenta: los suyos, los que le compartieron y los de antes de 0.61 (sin dueño). El administrador, todos (null). */
export async function visibles(s) {
  if (s.pantalla) return [s.usuario]; // una pantalla ve solo a su dueño (ni lo compartido con él ni lo de antes de 0.61)
  if (s.admin) return null;
  const { rows } = await db.query(`select dueno from accesos where lector = $1 and estado = 'dado'`, [s.usuario]);
  return ['', s.usuario, ...rows.map((r) => r.dueno)];
}
export const VE = (i) => `($${i}::text[] is null or dueno = any($${i}))`;
