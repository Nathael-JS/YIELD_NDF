// Robot de Line Control: cada minuto pregunta al servidor qué tareas hay, corre las que tocan en un Chromium sin ventana
// (login → descargar o cargar → logout) y anota cada corrida con sus pasos. Una a la vez: no hay dos navegadores con la misma cuenta.
// shortcut: un solo robot (una laptop); con dos o más, cada corrida necesitaría un candado en el servidor.
// Sin storageState: cada corrida entra y sale, así no queda una sesión del sitio guardada en disco.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { descifrar, llave } from '../server/cifra.js';
import { toca } from './horario.mjs';
import { controles } from './mapa.mjs';
import { ejecutar, url } from './pasos.mjs';
import { encabezados } from './vista.mjs';

const { LINE_CONTROL_URL: URL_LC, ROBOT_TOKEN, ROBOT_DIR = 'trabajo' } = process.env;
if (!URL_LC || !ROBOT_TOKEN) throw new Error('Faltan LINE_CONTROL_URL o ROBOT_TOKEN en robot/.env');
const K = llave(); // falla al arrancar si CREDENTIALS_KEY no sirve
const INICIO = new Date().toISOString(), PLAYWRIGHT = createRequire(import.meta.url)('playwright/package.json').version;
const api = async (init) => {
  const r = await fetch(`${URL_LC}/api/robot/worker`, { ...init, headers: { authorization: `Bearer ${ROBOT_TOKEN}`, 'content-type': 'application/json' } });
  if (!r.ok) throw new Error(`Line Control respondió ${r.status}`);
  return r.json();
};
const latido = (corriendo = null) => api({ method: 'POST', body: JSON.stringify({ latido: { inicio: INICIO, playwright: PLAYWRIGHT, chromium: existsSync(chromium.executablePath()), corriendo } }) });
const hora = () => new Date().toLocaleTimeString('es-MX');
/** «us***@dominio.com»: así va la cuenta a la bitácora. */
export const enmascarar = (u) => { const [a, d] = u.split('@'); return `${a.slice(0, 2)}***${d ? `@${d}` : ''}`; };

/** Un intento: entrar → pasos de la tarea → salir (los pasos que se arman en Robot), cada uno con su duración. Si falla, la captura y la URL (sin parámetros) quedan en failures/ de la laptop. */
async function intento(t, cred, clave, pasos, sesion) {
  const paso = async (nombre, f) => {
    const t0 = Date.now();
    try { const x = await f(); pasos.push({ paso: nombre, ok: true, ms: Date.now() - t0 }); return x; }
    catch (e) { pasos.push({ paso: nombre, ok: false, ms: Date.now() - t0 }); throw e; }
  };
  let browser, page, archivo = null;
  // la evidencia se toma en la pantalla que falló, antes del logout
  const evidencia = async (e) => {
    if (!page || typeof e !== 'object' || e === null || e.captura !== undefined) return;
    e.url = page.url().split(/[?#]/)[0]; e.captura = `${new Date().toISOString().replace(/[:.]/g, '-')}-tarea${t.id}.png`;
    await mkdir(join(ROBOT_DIR, 'failures'), { recursive: true }).then(() => page.screenshot({ path: join(ROBOT_DIR, 'failures', e.captura), fullPage: true })).catch(() => { e.captura = null; });
  };
  try {
    const dir = join(ROBOT_DIR, t.tipo === 'descarga' ? 'descargas' : 'salida', String(t.id));
    await mkdir(dir, { recursive: true });
    browser = await chromium.launch();
    page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    const ctx = { usuario: cred.usuario, clave, dir };
    if (!t.pasos?.length) throw new Error('La tarea no tiene pasos: ármalos en Line Control → Robot');
    await paso('login', () => ejecutar(page, sesion?.entrar ?? [], ctx));
    try { archivo = await paso(t.tipo, () => ejecutar(page, t.pasos, ctx)); }
    catch (e) { await evidencia(e); throw e; }
    finally { await paso('logout', () => ejecutar(page, sesion?.salir ?? [], ctx)).catch(() => {}); } // cerrar sesión aunque falle el paso; si falla, queda en los pasos
    return { archivo };
  } catch (e) { await evidencia(e); throw e; } finally { await browser?.close(); }
}

async function correr(t, cred, sesion) {
  const inicio = new Date().toISOString(), pasos = [];
  let clave = '', r = null, error = null, intentos = 0;
  await latido(t.id).catch(() => {});
  try {
    try { clave = descifrar(cred.cifrada, K); } catch { throw new Error('No se pudo descifrar la credencial: la CREDENTIALS_KEY de la laptop no es la del servidor'); }
    // reintentos: cada uno con un navegador nuevo (sin esperas fijas: Playwright espera solo a cada selector)
    for (intentos = 1; ; intentos++) {
      try { r = await intento(t, cred, clave, pasos, sesion); error = null; break; }
      catch (e) { error = e; pasos.push({ paso: 'reintento', ok: false, ms: 0 }); if (intentos > (t.reintentos ?? 2)) break; }
    }
    if (error) pasos.pop(); // el último «reintento» no ocurrió
  } catch (e) { error = e; }
  // el detalle va a la bitácora: sin la contraseña aunque el sitio la repita en un mensaje
  const msg = error ? String(error.message ?? error) : '', detalle = clave ? msg.split(clave).join('***') : msg;
  let datos = null, vista = null;
  if (r?.archivo) { datos = await readFile(r.archivo).catch(() => null); vista = await encabezados(r.archivo).catch(() => null); }
  await api({ method: 'POST', body: JSON.stringify({ tarea: t.id, inicio, estado: error ? 'error' : 'ok', detalle, intentos, pasos, cuenta: enmascarar(cred.usuario),
    url: error?.url ?? null, captura: error?.captura ?? null, encabezados: vista,
    archivo: r?.archivo?.split(/[\\/]/).pop() ?? null, bytes: datos?.length ?? null, sha256: datos ? createHash('sha256').update(datos).digest('hex') : null }) });
  await latido().catch(() => {});
  console.log(`${hora()} ${t.nombre}: ${error ? `error tras ${intentos} intento(s) (${detalle})` : 'ok'}`);
}

/** Chequeo pedido desde el panel: abre la dirección (con sesión si se pidió) y manda sus controles (sin valores) y una captura de lo visible. */
async function explorar({ url: dir, sesion: conSesion, pedido }, cred, sesion) {
  let browser, page, mapa, clave = '';
  try {
    page = await (browser = await chromium.launch()).newPage({ viewport: { width: 1366, height: 768 } });
    if (conSesion) {
      if (!cred) throw new Error('Falta la credencial del sitio');
      clave = descifrar(cred.cifrada, K);
      await ejecutar(page, sesion?.entrar ?? [], { usuario: cred.usuario, clave, dir: ROBOT_DIR });
    }
    await page.goto(url(dir), { waitUntil: 'load', timeout: 30e3 });
    await page.waitForLoadState('networkidle', { timeout: 10e3 }).catch(() => {}); // un sitio que consulta sin parar nunca queda quieto
    // solo lo visible, en JPEG: la imagen viaja al servidor, que la guarda 24 h
    mapa = { titulo: await page.title(), url: page.url().split('?')[0], elementos: await page.evaluate(controles), captura: (await page.screenshot({ type: 'jpeg', quality: 60 })).toString('base64') };
  } catch (e) { const m = String(e.message ?? e); mapa = { error: clave ? m.split(clave).join('***') : m }; } finally {
    if (conSesion && clave) await ejecutar(page, sesion?.salir ?? [], { usuario: cred.usuario, clave, dir: ROBOT_DIR }).catch(() => {});
    await browser?.close();
  }
  await api({ method: 'POST', body: JSON.stringify({ mapa: { ...mapa, pedido } }) });
  console.log(`${hora()} chequeo de «${dir}»: ${mapa.error ?? `${mapa.elementos.length} controles`}`);
}

async function ciclo() {
  await latido();
  const { tareas, credencial, sesion, explorar: pedido } = await api();
  if (pedido) await explorar(pedido, credencial, sesion).catch((e) => console.log(`${hora()} no se anotó el mapa (${e.message})`));
  const tocan = tareas.filter((t) => toca(t));
  if (tocan.length && !credencial) return console.log(`${hora()} hay tareas pero falta la credencial del sitio (Line Control → Robot)`);
  for (const t of tocan) await correr(t, credencial, sesion).catch((e) => console.log(`${hora()} ${t.nombre}: no se anotó la corrida (${e.message})`));
}

console.log(`${hora()} robot en marcha contra ${URL_LC} (Playwright ${PLAYWRIGHT})`);
for (;;) {
  await ciclo().catch((e) => console.log(`${hora()} ${e.message}`));
  await new Promise((r) => setTimeout(r, 60e3));
}
