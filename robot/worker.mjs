// Robot de Line Control: cada minuto pregunta al servidor qué tareas hay, corre las que tocan en un Chromium sin ventana
// (entrar → pasos de la tarea → salir) y anota cada corrida con sus pasos; entre tanto atiende la vista en vivo del panel. Una a la vez: no hay dos navegadores con la misma cuenta.
// shortcut: un solo robot (una laptop); con dos o más, cada corrida necesitaría un candado en el servidor.
// Sin storageState: cada corrida entra y sale, así no queda una sesión del sitio guardada en disco.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { chromium } from 'playwright';
import { toca } from './horario.mjs';
import { objetivo } from './mapa.mjs';
import { ejecutar, url, VISTA } from './pasos.mjs';
import { encabezados } from './vista.mjs';

const { LINE_CONTROL_URL: URL_LC, SITIO_USUARIO, SITIO_CLAVE, ROBOT_DIR = 'trabajo' } = process.env;
if (!URL_LC) throw new Error('Falta LINE_CONTROL_URL en robot/.env');
// la credencial del sitio vive solo aquí (robot/.env): nunca va al servidor
const CRED = SITIO_USUARIO && SITIO_CLAVE ? { usuario: SITIO_USUARIO, clave: SITIO_CLAVE } : null;
const INICIO = new Date().toISOString(), PLAYWRIGHT = createRequire(import.meta.url)('playwright/package.json').version;
// el token del vínculo: lo da el servidor la primera vez y se queda en la laptop (fuera del repositorio)
const ARCHIVO_TOKEN = join(ROBOT_DIR, '.token');
let token = (await readFile(ARCHIVO_TOKEN, 'utf8').catch(() => '')).trim();
async function vincular() {
  const r = await fetch(`${URL_LC}/api/robot/worker/vincular`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Line Control respondió ${r.status}`);
  token = (await r.json()).token;
  await mkdir(ROBOT_DIR, { recursive: true });
  await writeFile(ARCHIVO_TOKEN, token, { mode: 0o600 });
  console.log(`${hora()} robot vinculado a ${URL_LC}`);
}
const api = async (init, ruta = '') => {
  if (!token) await vincular();
  const r = await fetch(`${URL_LC}/api/robot/worker${ruta}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
  if (r.status === 401) { token = ''; await rm(ARCHIVO_TOKEN, { force: true }); } // lo desvincularon: pide otro en la siguiente vuelta
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Line Control respondió ${r.status}`);
  return r.json();
};
const latido = (corriendo = null) => api({ method: 'POST', body: JSON.stringify({ latido: { inicio: INICIO, playwright: PLAYWRIGHT, chromium: existsSync(chromium.executablePath()), corriendo } }) });
const hora = () => new Date().toLocaleTimeString('es-MX');
/** «us***@dominio.com»: así va la cuenta a la bitácora. */
export const enmascarar = (u) => { const [a, d] = u.split('@'); return `${a.slice(0, 2)}***${d ? `@${d}` : ''}`; };

/** Un intento: entrar → pasos de la tarea → salir (los pasos que se arman en Robot), cada uno con su duración. Si falla, la captura y la URL (sin parámetros) quedan en failures/ de la laptop. */
async function intento(t, pasos, sesion) {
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
    const ctx = { ...CRED, dir };
    if (!t.pasos?.length) throw new Error('La tarea no tiene pasos: ármalos en Line Control → Robot');
    await paso('login', () => ejecutar(page, sesion?.entrar ?? [], ctx));
    try { archivo = await paso(t.tipo, () => ejecutar(page, t.pasos, ctx)); }
    catch (e) { await evidencia(e); throw e; }
    finally { await paso('logout', () => ejecutar(page, sesion?.salir ?? [], ctx)).catch(() => {}); } // cerrar sesión aunque falle el paso; si falla, queda en los pasos
    return { archivo };
  } catch (e) { await evidencia(e); throw e; } finally { await browser?.close(); }
}

async function correr(t, sesion) {
  const inicio = new Date().toISOString(), pasos = [];
  let r = null, error = null, intentos = 0;
  await latido(t.id).catch(() => {});
  try {
    // reintentos: cada uno con un navegador nuevo (sin esperas fijas: Playwright espera solo a cada selector)
    for (intentos = 1; ; intentos++) {
      try { r = await intento(t, pasos, sesion); error = null; break; }
      catch (e) { error = e; pasos.push({ paso: 'reintento', ok: false, ms: 0 }); if (intentos > (t.reintentos ?? 2)) break; }
    }
    if (error) pasos.pop(); // el último «reintento» no ocurrió
  } catch (e) { error = e; }
  // el detalle va a la bitácora: sin la contraseña aunque el sitio la repita en un mensaje
  const msg = error ? String(error.message ?? error) : '', detalle = msg.split(CRED.clave).join('***');
  let datos = null, vista = null;
  if (r?.archivo) { datos = await readFile(r.archivo).catch(() => null); vista = await encabezados(r.archivo).catch(() => null); }
  await api({ method: 'POST', body: JSON.stringify({ tarea: t.id, inicio, estado: error ? 'error' : 'ok', detalle, intentos, pasos, cuenta: enmascarar(CRED.usuario),
    url: error?.url ?? null, captura: error?.captura ?? null, encabezados: vista,
    archivo: r?.archivo?.split(/[\\/]/).pop() ?? null, bytes: datos?.length ?? null, sha256: datos ? createHash('sha256').update(datos).digest('hex') : null }) });
  await latido().catch(() => {});
  console.log(`${hora()} ${t.nombre}: ${error ? `error tras ${intentos} intento(s) (${detalle})` : 'ok'}`);
}

/** Una orden del panel sobre la página en vivo; graba el paso equivalente (sin el texto de los campos de contraseña). */
async function aplicar(page, o, grabar) {
  if (o.tipo === 'clic') {
    const x = await page.evaluate(objetivo, [o.x, o.y]);
    if (x.tipo === 'file') return x.selector && grabar({ accion: 'subir', selector: x.selector, valor: '' }); // no abre el selector de archivos: solo se graba
    await page.mouse.click(o.x, o.y);
    if (x.selector) grabar({ accion: 'clic', selector: x.selector, valor: '' });
  } else if (o.tipo === 'texto') {
    await page.keyboard.type(o.texto);
    const x = await page.evaluate(objetivo, null);
    if (x.selector && x.campo) grabar(x.tipo === 'password' ? { accion: 'clave', selector: x.selector, valor: '' } : { accion: 'escribir', selector: x.selector, valor: o.texto });
  } else if (o.tipo === 'cred') {
    // la credencial guardada se escribe aquí: la contraseña nunca pasa por el panel
    const x = await page.evaluate(objetivo, null);
    if (!CRED) throw new Error('Falta SITIO_USUARIO o SITIO_CLAVE en robot/.env');
    await page.locator('*:focus').fill(o.campo === 'usuario' ? CRED.usuario : CRED.clave);
    if (x.selector) grabar({ accion: o.campo, selector: x.selector, valor: '' });
  } else if (o.tipo === 'tecla') { await page.keyboard.press(o.tecla); grabar({ accion: 'tecla', selector: '', valor: o.tecla }); }
  else if (o.tipo === 'rueda') await page.mouse.wheel(0, o.dy);
  else if (o.tipo === 'ir') { await page.goto(url(o.url), { waitUntil: 'load' }); grabar({ accion: 'ir', selector: '', valor: o.url }); }
}

/** Vista en vivo: un Chromium que el panel ve (un cuadro JPEG cada ~0.5 s) y maneja con órdenes, mientras se graban los pasos.
 * Mientras dura, las tareas esperan (el robot hace una cosa a la vez). */
async function enVivo({ id, url: dir, sesion: conSesion }, sesion) {
  let browser, page, error = null;
  const grabados = [], carpeta = join(ROBOT_DIR, 'vivo');
  const grabar = (p) => grabados.length < 40 && grabados.push(p);
  try {
    await mkdir(carpeta, { recursive: true });
    page = await (await (browser = await chromium.launch()).newContext({ viewport: VISTA, acceptDownloads: true })).newPage();
    // un clic que baja un archivo se graba como «descargar»; el archivo se queda en vivo/ de la laptop
    page.on('download', (d) => { const u = grabados.at(-1); if (u?.accion === 'clic') u.accion = 'descargar'; d.saveAs(join(carpeta, `${Date.now()}-${basename(d.suggestedFilename())}`)).catch(() => {}); });
    if (conSesion && !CRED) throw new Error('Falta SITIO_USUARIO o SITIO_CLAVE en robot/.env');
    if (conSesion) await ejecutar(page, sesion?.entrar ?? [], { ...CRED, dir: carpeta });
    if (dir) { await page.goto(url(dir), { waitUntil: 'load', timeout: 30e3 }); grabar({ accion: 'ir', selector: '', valor: url(dir) }); }
    console.log(`${hora()} vista en vivo abierta`);
    for (;;) {
      // a veces la captura se traba mientras la página navega: se salta ese cuadro en vez de cerrar la vista
      const cuadro = await page.screenshot({ type: 'jpeg', quality: 50, timeout: 5e3 }).then((b) => b.toString('base64'), () => null);
      const r = await api({ method: 'POST', body: JSON.stringify({ id, cuadro, url: page.url().split('?')[0], titulo: await page.title().catch(() => ''), grabados }) }, '/vivo');
      if (r.cerrar) break;
      for (const o of r.ordenes) await aplicar(page, o, grabar).catch((e) => console.log(`${hora()} orden ${o.tipo}: ${e.message}`));
      if (!r.ordenes.length) await new Promise((res) => setTimeout(res, 400));
    }
  } catch (e) { error = String(e.message ?? e); } finally {
    if (conSesion && CRED) await ejecutar(page, sesion?.salir ?? [], { ...CRED, dir: carpeta }).catch(() => {});
    await browser?.close();
    if (error && CRED) error = error.split(CRED.clave).join('***'); // sin la contraseña aunque el sitio la repita
    await api({ method: 'POST', body: JSON.stringify({ id, fin: true, error }) }, '/vivo').catch(() => {});
    console.log(`${hora()} vista en vivo cerrada${error ? ` (${error})` : ''}`);
  }
}

async function ciclo() {
  await latido();
  const { tareas, sesion } = await api();
  const tocan = tareas.filter((t) => toca(t));
  if (tocan.length && !CRED) return console.log(`${hora()} hay tareas pero falta SITIO_USUARIO o SITIO_CLAVE en robot/.env`);
  for (const t of tocan) await correr(t, sesion).catch((e) => console.log(`${hora()} ${t.nombre}: no se anotó la corrida (${e.message})`));
}

console.log(`${hora()} robot en marcha contra ${URL_LC} (Playwright ${PLAYWRIGHT})`);
// las tareas cada minuto; entre tanto, cada 3 s, si alguien abrió la vista en vivo
for (let ultimo = 0; ;) {
  if (Date.now() - ultimo >= 60e3) { ultimo = Date.now(); await ciclo().catch((e) => console.log(`${hora()} ${e.message}`)); }
  const v = await api(undefined, '/vivo').catch(() => null);
  if (v?.vivo) await enVivo(v.vivo, v.sesion);
  else await new Promise((r) => setTimeout(r, 3e3));
}
