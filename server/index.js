// Servidor de Line Control: sirve la app (dist/) y reparte la API. Aquí están los permisos que valen para todas las rutas; cada una, en su archivo:
// sesion.js, cuentas.js, yield.js, fallas.js, wip.js, datos.js, pantallas.js, avisos.js… La base y las transacciones, en base.js; lo común, en comun.js.
// La conexión vive solo aquí (DATABASE_URL en Render), nunca en el navegador. Toda la API de datos exige sesión.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { brotliCompressSync, constants } from 'node:zlib';
import { extname, join, normalize, resolve } from 'node:path';
import { account, current, SECURE, security, sesionesApi } from './sesion.js';
import { accesos, accounts } from './cuentas.js';
import { archivos } from './archivos.js';
import { avisos, chat, feedback, uso } from './avisos.js';
import { db, ready } from './base.js';
import { chatWip } from './chat.js';
import { deError, json } from './comun.js';
import { conexiones } from './conexiones.js';
import { avisoBase, database, health } from './datos.js';
import { eventos, reporte } from './eventos.js';
import { reparaciones } from './fallas.js';
import { familias, mlEjemplos } from './familias.js';
import { grafo } from './grafo.js';
import { ingesta } from './ingesta.js';
import { AREA_METRICA, metricas, parametrosApi } from './metricas.js';
import { modelosMl } from './ml.js';
import { entrarPantalla, pantallas, SOLO_PANTALLA } from './pantallas.js';
import { wip } from './wip.js';
import { backups, cargas, comments, models, resumen } from './yield.js';

const DIST = resolve('dist');
const TYPES = { '.ico': 'image/x-icon', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };

/** Lo que se guarda en segundo plano (2.70): el área que pide y la ruta de siempre que lo valida y lo guarda. */
const INGESTA = { WIP: ['wip', '/api/wip/cortes', wip], SUBTOTAL: ['wip', '/api/wip/total', wip], VINCULOS: ['wip', '/api/wip/enlaces', wip], QC: ['fallas', '/api/reparaciones', reparaciones] };
/** Una familia nueva del catálogo (X_…) va a la historia por serial. */
async function destino(tipo) {
  if (Object.hasOwn(INGESTA, tipo)) return INGESTA[tipo];
  const { rows: [f] } = await db.query(`select area from familias_archivo where clave = $1 and left(clave, 2) = 'X_'`, [tipo]);
  return f && [f.area, `/eventos?tipo=${tipo}`, eventos];
}

async function api(req, res) {
  if (req.url === '/api/salud') return health(res);
  if (!db) return json(res, 503, { error: 'Base de datos no configurada (falta DATABASE_URL)' });
  try { await ready; } catch (e) { return json(res, 503, { error: avisoBase(e) }); } // el login dice por qué, no «Error del servidor»
  const url = new URL(req.url, 'http://x');
  // un POST de otro sitio no puede mandar JSON sin permiso del navegador: junto con SameSite=Strict, frena CSRF
  if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) return json(res, 415, { error: 'Se esperaba JSON' });
  if (['/api/login', '/api/login/codigo', '/api/logout', '/api/me'].includes(url.pathname)) {
    if (url.pathname !== '/api/me' && req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    return account(req, res, url.pathname);
  }
  if (url.pathname === '/api/pantallas/entrar') return entrarPantalla(req, res);
  const s = await current(req);
  if (!s) return json(res, 401, { error: 'Inicia sesión' });
  // una pantalla sin inicio de sesión solo lee el WIP de su dueño y su propia configuración
  if (s.pantalla && (req.method !== 'GET' || !(SOLO_PANTALLA.includes(url.pathname) || (url.pathname === '/api/pantallas' && url.searchParams.get('nombre') === s.pantalla))))
    return json(res, 403, { error: 'Una pantalla solo puede ver su WIP' });
  if (url.pathname.startsWith('/api/seguridad/')) return req.method === 'POST' ? security(req, res, s, url.pathname) : json(res, 405, { error: 'Método no permitido' });
  if (s.limitado) return json(res, 403, { error: 'Completa la seguridad de tu cuenta', seguridad: true });
  // cada área solo para las cuentas que la tienen (el administrador, todas; la pantalla ya está limitada arriba)
  const area = url.pathname.startsWith('/api/wip/') || url.pathname === '/api/ml/chat' ? 'wip' : ['/api/cargas', '/api/resumen', '/api/respaldos'].includes(url.pathname) ? 'yield' : url.pathname === '/api/reparaciones' ? 'fallas' : url.pathname.startsWith('/api/v1/metrics/') ? AREA_METRICA[url.pathname.slice(16)] : null;
  if (area && !s.pantalla && !s.areas?.includes(area)) return json(res, 403, { error: `Tu cuenta no tiene el área ${area.toUpperCase()}: pídela a un administrador` });
  if (url.pathname === '/api/usuarios') return accounts(req, res, s);
  if (url.pathname === '/api/base') return database(req, res, s);
  if (url.pathname === '/api/modelos') return models(req, res, s);
  if (url.pathname === '/api/comentarios') return comments(req, res, s, url);
  if (url.pathname === '/api/respaldos') return backups(req, res, s, url);
  if (url.pathname === '/api/accesos') return accesos(req, res, s);
  if (url.pathname === '/api/avisos') return avisos(req, res, s);
  if (url.pathname === '/api/chat') return chat(req, res, s, url);
  if (url.pathname === '/api/sesiones') return sesionesApi(req, res, s);
  if (url.pathname === '/api/pantallas') return pantallas(req, res, s, url);
  if (url.pathname === '/api/ml/chat') return chatWip(req, res);
  if (url.pathname === '/api/ml/ejemplos') return mlEjemplos(req, res, s);
  if (url.pathname === '/api/v1/ml/retrain' || url.pathname === '/api/v1/ml/modelos') return modelosMl(req, res, s, url);
  if (url.pathname === '/api/v1/familias') return familias(req, res, s);
  if (url.pathname === '/api/v1/ingest/similarity') return conexiones(req, res, s);
  if (url.pathname === '/api/v1/ingest' || url.pathname.startsWith('/api/v1/jobs/')) return ingesta(req, res, s, url, destino);
  if (url.pathname === '/api/v1/normalize/report') return reporte(req, res, s, url);
  if (url.pathname.startsWith('/api/v1/metrics/')) return metricas(req, res, s, url);
  if (url.pathname === '/api/archivos') return archivos(req, res, s, url);
  if (url.pathname === '/api/v1/parametros') return parametrosApi(req, res, s);
  if (url.pathname === '/api/uso') return uso(req, res, s);
  if (url.pathname === '/api/feedback') return feedback(req, res, s, url);
  if (url.pathname.startsWith('/api/wip/graph/')) return grafo(req, res, s, url);
  if (url.pathname.startsWith('/api/wip/')) return wip(req, res, s, url);
  if (url.pathname === '/api/reparaciones') return reparaciones(req, res, s, url);
  if (req.method === 'GET' && url.pathname === '/api/cargas') return cargas(res, s);
  if (url.pathname === '/api/resumen') return resumen(req, res, s, url);
  json(res, 404, { error: 'No encontrado' });
}

// la página solo carga lo suyo, no se puede incrustar en otro sitio y no filtra la dirección al salir
const HEADERS = {
  // frame-ancestors 'self': solo la propia app se incrusta (vista previa de Pantallas); otros sitios siguen sin poder
  'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
  'x-robots-tag': 'noindex, nofollow', // ni buscadores ni robots de IA (también public/robots.txt)
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'SAMEORIGIN',
  ...(SECURE ? { 'strict-transport-security': 'max-age=31536000' } : {}),
};

/** dist/ no cambia mientras corre el servidor: cada archivo se lee y comprime (Brotli, si es texto) una vez. */
const cache = new Map();
async function servido(target) {
  if (cache.has(target)) return cache.get(target);
  const data = await readFile(target), texto = /\.(html|js|css|svg|json)$/.test(target) && data.length > 1024;
  // calidad 5: casi lo mismo que la 11 y en milisegundos (el núcleo del OCR pesa 4 MB y la 11 tardaría segundos)
  const f = { data, br: texto ? brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : null };
  cache.set(target, f);
  return f;
}

async function file(req, res) {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const full = join(DIST, path);
  // nada fuera de dist/; rutas de la app (/yield, /carga…) devuelven index.html
  const target = full.startsWith(DIST + '/') && extname(full) ? full : join(DIST, 'index.html');
  try {
    const f = await servido(target), br = /\bbr\b/.test(req.headers['accept-encoding'] ?? '') && f.br;
    res.writeHead(200, {
      ...HEADERS, 'content-type': TYPES[extname(target)] ?? 'application/octet-stream', vary: 'accept-encoding',
      // los archivos de assets/ llevan su hash en el nombre: no cambian nunca; index.html se revisa siempre
      'cache-control': target.startsWith(join(DIST, 'assets') + '/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(br ? { 'content-encoding': 'br' } : {}),
    });
    res.end(br || f.data);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}

createServer(async (req, res) => {
  res.gzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  try {
    if (req.url.startsWith('/api/')) await api(req, res);
    else await file(req, res);
  } catch (e) {
    json(res, ...deError(e));
  }
}).listen(process.env.PORT || 3001, process.env.LISTEN_HOST, () => // LISTEN_HOST=127.0.0.1 detrás de Nginx; sin ella, todas las interfaces (Render)
  console.log(`Line Control en el puerto ${process.env.PORT || 3001}${db ? ' con base de datos' : ' sin base de datos'}`));
