// Prueba rápida desde la laptop, sin el panel: npm run probar -- <dirección del sitio>
// 1) ¿llega a Line Control? 2) abre la dirección en Chromium y guarda la entrada en ROBOT_DIR/entrada.png para verla aquí mismo.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { url, VISTA } from './pasos.mjs';

const { LINE_CONTROL_URL, ROBOT_DIR = 'trabajo' } = process.env, dir = process.argv[2];
const motivo = (e) => [e.message, e.cause?.code, e.cause?.message].filter(Boolean).join(' · ');

if (!LINE_CONTROL_URL) console.log('Line Control: falta LINE_CONTROL_URL en robot/.env');
else {
  const lc = `${LINE_CONTROL_URL.replace(/\/+$/, '')}/api/robot/worker/vivo`;
  await fetch(lc).then((r) => console.log(`Line Control: ${r.ok ? 'alcanzado' : `respondió ${r.status} (¿la dirección es la de Line Control?)`}`),
    (e) => console.log(`Line Control: NO se alcanza (${motivo(e)}). Revisa la dirección; si la red de planta usa proxy, el robot no pasa por él.`));
}

if (!dir) { console.log('Sitio: falta la dirección → npm run probar -- https://…'); process.exit(1); }
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: VISTA });
  const r = await page.goto(url(dir), { waitUntil: 'load', timeout: 30e3 });
  await mkdir(ROBOT_DIR, { recursive: true });
  const png = join(ROBOT_DIR, 'entrada.png');
  await page.screenshot({ path: png });
  console.log(`Sitio: alcanzado · HTTP ${r?.status() ?? '—'} · «${await page.title()}» · captura en ${png}`);
} catch (e) {
  console.log(`Sitio: NO se alcanza (${String(e.message ?? e).split('\n')[0]})`);
  process.exitCode = 1;
} finally { await browser.close(); }
