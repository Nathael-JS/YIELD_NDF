// Los pasos del sitio externo. Es lo único que depende del sitio: se programa cuando se tenga el flujo (selectores de cada pantalla).
// Nunca escribas aquí usuarios, contraseñas ni la dirección del sitio: llegan por parámetro y por .env.
const falta = (paso) => { throw new Error(`Falta programar «${paso}» en robot/sitio.mjs`); };

/** Entra con la cuenta. `cred.clave` ya viene descifrada: no la pongas en mensajes de error ni en consola. */
export async function login(page, cred) {
  await page.goto(process.env.SITIO_URL);
  falta('login'); // p. ej.: await page.fill('#usuario', cred.usuario); await page.fill('#clave', cred.clave); await page.click('button[type=submit]');
}

/** Llega a la opción de la tarea y baja el archivo; devuelve la ruta donde quedó (dentro de `dir`).
 * Idempotencia: si el archivo de ese periodo ya está en `dir`, devuelve esa ruta sin volver a bajarlo. Sin esperas fijas: usa las de Playwright. */
export async function descargar(page, tarea, dir) {
  falta(`descarga «${tarea.nombre}»`);
  // p. ej.: const [d] = await Promise.all([page.waitForEvent('download'), page.click('text=Exportar')]);
  //         const f = `${dir}/${Date.now()}-${d.suggestedFilename()}`; await d.saveAs(f); return f;
}

/** Sube los archivos de `dir` (la carpeta salida/ de la tarea); devuelve la ruta del que subió, o null si no había nada. */
export async function cargar(page, tarea, dir) {
  falta(`carga «${tarea.nombre}»`);
  // p. ej.: await page.setInputFiles('input[type=file]', archivo); await page.click('text=Cargar');
}

export async function logout(page) {
  falta('logout');
}
