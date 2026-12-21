// Robot del sitio externo: corre en la laptop de planta (la única que alcanza el sitio). Sin servidor ni panel.
// Abre SITIO_URL, hace los pasos grabados con `npm run grabar` y guarda lo que baje en ROBOT_DIR. Al final deja una captura.
import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { chromium } from 'playwright';

const { SITIO_URL, SITIO_USUARIO = '', SITIO_CLAVE = '', ROBOT_DIR = 'trabajo', VER } = process.env;
if (!SITIO_URL) throw new Error('Falta SITIO_URL en robot/.env');
const hora = () => new Date().toLocaleTimeString('es-MX');
await mkdir(ROBOT_DIR, { recursive: true });

const browser = await chromium.launch({ headless: !VER }); // VER=1 abre la ventana para ver qué hace
const context = await browser.newContext({ acceptDownloads: true }), guardando = [];
// cada descarga, de cualquier pestaña o ventana nueva, se guarda sola con la hora delante para no pisar la anterior
const guardar = (d) => guardando.push(d.saveAs(join(ROBOT_DIR, `${Date.now()}-${basename(d.suggestedFilename())}`))
  .then(() => console.log(`${hora()} bajado ${d.suggestedFilename()}`), (e) => console.log(`${hora()} no se guardó ${d.suggestedFilename()}: ${e.message}`)));
context.on('page', (p) => p.on('download', guardar));
const page = await context.newPage();
try {
  const r = await page.goto(SITIO_URL, { timeout: 30e3 });
  console.log(`${hora()} sitio alcanzado · HTTP ${r?.status() ?? '—'} · «${await page.title()}»`);

  // ===== PEGA AQUÍ los pasos que grabó `npm run grabar` (las líneas «await page…», sin el goto inicial) =====
  // Cambia el usuario y la contraseña escritos por SITIO_USUARIO y SITIO_CLAVE, por ejemplo:
  //   await page.getByLabel('Usuario').fill(SITIO_USUARIO);
  //   await page.getByLabel('Contraseña').fill(SITIO_CLAVE);
  //   await page.getByRole('button', { name: 'Entrar' }).click();
  // =====

  await page.waitForTimeout(1e3); // por si el último clic todavía no empieza su descarga
  console.log(`${hora()} listo`);
} catch (e) {
  // solo la primera línea (sin el registro de Playwright) y nunca la contraseña
  const m = String(e.message ?? e).split('\n')[0];
  console.log(`${hora()} error: ${SITIO_CLAVE ? m.split(SITIO_CLAVE).join('***') : m}`);
  process.exitCode = 1;
} finally {
  await page.screenshot({ path: join(ROBOT_DIR, 'ultima.png') }).catch(() => {});
  await Promise.all(guardando); // no cerrar con una descarga a medias
  await browser.close();
}
