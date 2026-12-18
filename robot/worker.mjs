// Robot de Line Control: cada minuto pregunta al servidor qué tareas hay, corre las que tocan en un Chromium sin ventana
// (login → descargar o cargar → logout) y anota cada corrida. Una a la vez: no hay dos navegadores con la misma cuenta.
// shortcut: un solo robot (una laptop); con dos o más, cada corrida necesitaría un candado en el servidor.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { descifrar, llave } from '../server/cifra.js';
import { toca } from './horario.mjs';
import * as sitio from './sitio.mjs';

const { LINE_CONTROL_URL: URL_LC, ROBOT_TOKEN, ROBOT_DIR = 'trabajo' } = process.env;
if (!URL_LC || !ROBOT_TOKEN || !process.env.SITIO_URL) throw new Error('Faltan LINE_CONTROL_URL, ROBOT_TOKEN o SITIO_URL en robot/.env');
const K = llave(); // falla al arrancar si CREDENTIALS_KEY no sirve
const api = async (init) => {
  const r = await fetch(`${URL_LC}/api/robot/worker`, { ...init, headers: { authorization: `Bearer ${ROBOT_TOKEN}`, 'content-type': 'application/json' } });
  if (!r.ok) throw new Error(`Line Control respondió ${r.status}`);
  return r.json();
};
const hora = () => new Date().toLocaleTimeString('es-MX');

async function correr(t, cred) {
  const inicio = new Date().toISOString();
  // todo dentro del try: cualquier falla (llave distinta, sin Chromium, sin disco) queda anotada y la tarea no se repite cada minuto
  let clave = '', browser, archivo = null, datos = null, error = null;
  try {
    try { clave = descifrar(cred.cifrada, K); } catch { throw new Error('No se pudo descifrar la credencial: la CREDENTIALS_KEY de la laptop no es la del servidor'); }
    const dir = join(ROBOT_DIR, t.tipo === 'descarga' ? 'descargas' : 'salida', String(t.id));
    await mkdir(dir, { recursive: true });
    browser = await chromium.launch();
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    await sitio.login(page, { usuario: cred.usuario, clave });
    try { archivo = await (t.tipo === 'descarga' ? sitio.descargar : sitio.cargar)(page, t, dir); }
    finally { await sitio.logout(page).catch(() => {}); } // cerrar sesión aunque falle el paso
    datos = archivo ? await readFile(archivo) : null;
  } catch (e) { error = e; } finally { await browser?.close(); }
  // el detalle va a la bitácora: sin la contraseña aunque el sitio la repita en un mensaje
  const msg = error ? String(error.message ?? error) : '', detalle = clave ? msg.split(clave).join('***') : msg;
  await api({ method: 'POST', body: JSON.stringify({ tarea: t.id, inicio, estado: error ? 'error' : 'ok', detalle,
    archivo: archivo?.split(/[\\/]/).pop() ?? null, bytes: datos?.length ?? null, sha256: datos ? createHash('sha256').update(datos).digest('hex') : null }) });
  console.log(`${hora()} ${t.nombre}: ${error ? `error (${detalle})` : 'ok'}`);
}

async function ciclo() {
  const { tareas, credencial } = await api();
  const tocan = tareas.filter((t) => toca(t));
  if (tocan.length && !credencial) return console.log(`${hora()} hay tareas pero falta la credencial del sitio (Line Control → Robot)`);
  for (const t of tocan) await correr(t, credencial).catch((e) => console.log(`${hora()} ${t.nombre}: no se anotó la corrida (${e.message})`));
}

console.log(`${hora()} robot en marcha contra ${URL_LC}`);
for (;;) {
  await ciclo().catch((e) => console.log(`${hora()} ${e.message}`));
  await new Promise((r) => setTimeout(r, 60e3));
}
