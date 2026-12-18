// El «mapeo»: listas de pasos que arma el administrador en Robot (entrar, salir y los de cada tarea) y que el robot ejecuta.
// Lo usan el servidor (limpiar, al guardar) y el robot (ejecutar). Sin import de Playwright: la página llega por parámetro.
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';

export const ACCIONES = ['ir', 'clic', 'escribir', 'usuario', 'clave', 'esperar', 'descargar', 'subir'];
const CON_SELECTOR = ['clic', 'escribir', 'usuario', 'clave', 'esperar', 'descargar', 'subir'];

/** Dirección http o https; las relativas se resuelven contra `base` si hay. */
export function url(x, base) {
  const u = new URL(x, base || undefined);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Solo direcciones http o https');
  if (u.username || u.password) throw new Error('Sin usuario ni contraseña en la dirección: usa los pasos de sesión');
  return u.href;
}

/** Valida una lista que viene del panel: devuelve la lista limpia o lanza el motivo. */
export function limpiar(pasos) {
  if (!Array.isArray(pasos) || pasos.length > 40) throw new Error('Hasta 40 pasos');
  return pasos.map((p, i) => {
    const accion = p?.accion, selector = String(p?.selector ?? '').trim(), valor = String(p?.valor ?? '').trim();
    if (!ACCIONES.includes(accion)) throw new Error(`Paso ${i + 1}: acción inválida`);
    if (CON_SELECTOR.includes(accion) && !selector) throw new Error(`Paso ${i + 1}: falta el selector`);
    if (selector.length > 300 || valor.length > 500) throw new Error(`Paso ${i + 1}: demasiado largo`);
    if (accion === 'ir') url(valor);
    return { accion, selector, valor };
  });
}

/** El archivo más nuevo de una carpeta (para «subir» sin nombre). */
async function nuevo(dir) {
  const fs = await Promise.all((await readdir(dir)).map(async (f) => ({ f: join(dir, f), t: (await stat(join(dir, f))).mtimeMs })));
  if (!fs.length) throw new Error(`No hay archivos para subir en ${dir}`);
  return fs.sort((a, b) => b.t - a.t)[0].f;
}

/** Ejecuta los pasos en la página. ctx: { usuario, clave, dir }. Devuelve la ruta del último archivo bajado o subido (o null). */
export async function ejecutar(page, pasos, ctx) {
  let archivo = null;
  for (const p of pasos) {
    const el = () => page.locator(p.selector).first();
    if (p.accion === 'ir') await page.goto(url(p.valor), { waitUntil: 'load' });
    else if (p.accion === 'clic') await el().click();
    else if (p.accion === 'escribir') await el().fill(p.valor);
    else if (p.accion === 'usuario') await el().fill(ctx.usuario);
    else if (p.accion === 'clave') await el().fill(ctx.clave);
    else if (p.accion === 'esperar') await el().waitFor();
    else if (p.accion === 'descargar') {
      const [d] = await Promise.all([page.waitForEvent('download'), el().click()]);
      await d.saveAs(archivo = join(ctx.dir, `${Date.now()}-${basename(d.suggestedFilename())}`));
    } else if (p.accion === 'subir') await el().setInputFiles(archivo = p.valor ? join(ctx.dir, basename(p.valor)) : await nuevo(ctx.dir));
  }
  return archivo;
}
