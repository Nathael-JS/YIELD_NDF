// Robot de Line Control: corre en la laptop de planta. Cada 3 s pregunta si un administrador abrió la vista en vivo; si sí,
// abre un Chromium sin ventana, manda lo que ve (un JPEG cada ~0.4 s) y hace los clics, teclas y textos que le mandan desde el panel.
// Abierto, sin token: la credencial del sitio vive solo en robot/.env y nunca va al servidor.
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { chromium } from 'playwright';
import { url, VISTA } from './pasos.mjs';

const { LINE_CONTROL_URL, SITIO_USUARIO, SITIO_CLAVE, ROBOT_DIR = 'trabajo' } = process.env;
const URL_LC = LINE_CONTROL_URL?.replace(/\/+$/, ''); // sin la / del final, que da 404
if (!URL_LC) throw new Error('Falta LINE_CONTROL_URL en robot/.env');
const CRED = SITIO_USUARIO && SITIO_CLAVE ? { usuario: SITIO_USUARIO, clave: SITIO_CLAVE } : null;
const PLAYWRIGHT = createRequire(import.meta.url)('playwright/package.json').version;
const hora = () => new Date().toLocaleTimeString('es-MX');
const api = async (ruta, init) => {
  const r = await fetch(`${URL_LC}/api/robot/worker${ruta}`, { ...init, headers: { 'content-type': 'application/json' } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Line Control respondió ${r.status}`);
  return r.json();
};
// fetch dice solo «fetch failed»: la causa (ENOTFOUND, ECONNREFUSED, certificado…) es lo que sirve para saber qué falla
const motivo = (e) => [e.message, e.cause?.code, e.cause?.message].filter(Boolean).join(' · ');

/** Una orden del panel sobre la página. La contraseña sale de robot/.env y nunca pasa por el panel. */
async function aplicar(page, o) {
  if (o.tipo === 'clic') await page.mouse.click(o.x, o.y);
  else if (o.tipo === 'texto') await page.keyboard.type(o.texto);
  else if (o.tipo === 'tecla') await page.keyboard.press(o.tecla);
  else if (o.tipo === 'rueda') await page.mouse.wheel(0, o.dy);
  else if (o.tipo === 'ir') await page.goto(url(o.url), { waitUntil: 'load' });
  else if (o.tipo === 'cred') {
    if (!CRED) throw new Error('Falta SITIO_USUARIO o SITIO_CLAVE en robot/.env');
    await page.locator('*:focus').fill(o.campo === 'usuario' ? CRED.usuario : CRED.clave);
  }
}

/** Vista en vivo hasta que el panel la cierre. Lo que se baje se queda en vivo/ de la laptop. */
async function enVivo({ id, url: dir }) {
  let browser, error = null;
  try {
    const carpeta = join(ROBOT_DIR, 'vivo');
    await mkdir(carpeta, { recursive: true });
    const page = await (await (browser = await chromium.launch()).newContext({ viewport: VISTA, acceptDownloads: true })).newPage();
    page.on('download', (d) => d.saveAs(join(carpeta, `${Date.now()}-${basename(d.suggestedFilename())}`)).catch(() => {}));
    console.log(`${hora()} vista en vivo: abriendo ${dir.split('?')[0]}`);
    await page.goto(url(dir), { waitUntil: 'load', timeout: 30e3 }); // si no se alcanza, el error llega al panel
    for (;;) {
      // a veces la captura o el título se traban mientras la página navega: se salta ese cuadro en vez de cerrar la vista
      const cuadro = await page.screenshot({ type: 'jpeg', quality: 50, timeout: 5e3 }).then((b) => b.toString('base64'), () => null);
      const r = await api('/vivo', { method: 'POST', body: JSON.stringify({ id, cuadro, url: page.url().split('?')[0], titulo: await page.title().catch(() => '') }) });
      if (r.cerrar) break;
      for (const o of r.ordenes) await aplicar(page, o).catch((e) => console.log(`${hora()} orden ${o.tipo}: ${e.message}`));
      if (!r.ordenes.length) await new Promise((res) => setTimeout(res, 400));
    }
  } catch (e) { error = String(e.message ?? e).split('\n')[0]; } finally { // solo la primera línea: sin el registro de Playwright
    await browser?.close();
    if (error && CRED) error = error.split(CRED.clave).join('***'); // sin la contraseña aunque el sitio la repita
    await api('/vivo', { method: 'POST', body: JSON.stringify({ id, fin: true, error }) }).catch(() => {});
    console.log(`${hora()} vista en vivo cerrada${error ? ` (${error})` : ''}`);
  }
}

console.log(`${hora()} robot en marcha contra ${URL_LC} (Playwright ${PLAYWRIGHT})`);
// cada 3 s, si alguien abrió la vista; el error de conexión se imprime cuando cambia, no cada 3 s
let ultimo = '';
for (;;) {
  const v = await api('/vivo').then((r) => { if (ultimo) console.log(`${hora()} Line Control alcanzado de nuevo`); ultimo = ''; return r; }, (e) => {
    const m = motivo(e);
    if (m !== ultimo) console.log(`${hora()} no se alcanza Line Control (${URL_LC}): ${m}`);
    ultimo = m;
    return null;
  });
  if (v?.vivo) await enVivo(v.vivo);
  else await new Promise((r) => setTimeout(r, 3e3));
}
