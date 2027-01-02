// Lo que comparten las rutas de la API: leer lo que llega, contestar y de quién son los datos que ve cada cuenta.
import { gunzipSync, gzipSync } from 'node:zlib';
import { db } from './base.js';

const LIMIT = 5 * 1024 * 1024;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Rutas y tiempos de WIP en modo estático (2.87): se ven y se usan, pero nadie los cambia, ni un administrador. EDITAR_RUTAS=true los vuelve a abrir. */
export const RUTAS_EDITABLES = ['1', 'true'].includes(process.env.EDITAR_RUTAS);
export const ESTATICO = 'Las rutas y los tiempos están en modo estático: por ahora no se cambian';

// los datos no quedan en la caché del navegador (equipos compartidos); las respuestas grandes (el detalle de un corte, el resumen de Yield) van comprimidas si el navegador lo acepta
export const json = (res, code, body) => {
  const s = JSON.stringify(body), gz = res.gzip && s.length > 2048;
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'accept-encoding', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
  res.end(gz ? gzipSync(s) : s);
};

const muyGrande = (limit) => Object.assign(new Error(`Archivo demasiado grande (máx. ${limit / 1024 / 1024} MB)`), { code: 413 });
/** El cuerpo tal como llega (comprimido o no). */
export async function bruto(req, limit) {
  let size = 0; const parts = [];
  for await (const c of req) { size += c.length; if (size > limit) throw muyGrande(limit); parts.push(c); }
  return Buffer.concat(parts);
}
// PostgreSQL no acepta el dato: número que no cabe, fecha que no existe, texto mal formado o con un carácter nulo (también dentro de un JSON)
const DATO_MALO = ['22003', '22007', '22008', '22021', '22P02', '22P05'];
/** Un error de una ruta → [código, respuesta]; lo que no es de quien pide se registra y no se le cuenta. */
export function deError(e) {
  if (e.code === 413 || e instanceof SyntaxError || e instanceof URIError) return [e.code === 413 ? 413 : 400, { error: e.message }]; // JSON o dirección mal formados
  if (DATO_MALO.includes(e.code)) return [400, { error: 'Un dato no es válido: revisa fechas, números y caracteres raros' }];
  if (e.code === 'ERR_INVALID_URL') return [400, { error: 'Dirección inválida' }];
  console.error(e);
  return [500, { error: 'Error del servidor' }];
}

async function leerCuerpo(req, limit = LIMIT) {
  const b = await bruto(req, limit);
  // cuerpo comprimido (el WIP lo manda en gzip): el tope vale también ya descomprimido, para que un archivo chico no infle la memoria
  if (req.headers['content-encoding'] === 'gzip') {
    try { return JSON.parse(gunzipSync(b, { maxOutputLength: limit }).toString('utf8')); } catch (e) { throw e.code === 'ERR_BUFFER_TOO_LARGE' ? muyGrande(limit) : Object.assign(new SyntaxError('Cuerpo comprimido inválido'), { code: 400 }); }
  }
  return JSON.parse(b.toString('utf8'));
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

/** Parámetros de análisis (2.73): los de fábrica y encima los que guardó un administrador. */
export const parametros = async () => ({ umbral_pareto: 80, ventana_dias: 30, peso_ndf: 0, ventana_min: 5, ...(await db.query("select valor from ajustes where clave = 'parametros'")).rows[0]?.valor });
