// Mapa del sitio sin datos: de una pantalla salen solo sus controles (tipo, texto visible y un selector), nunca lo escrito en ellos.
// Sirve para programar sitio.mjs sin que nadie fuera de la planta vea el sitio.

/** La dirección a explorar: la ruta (p. ej. «#/Login») dentro de SITIO_URL; cualquier otra dirección se rechaza. */
export function destino(ruta, base) {
  const b = new URL(base), u = new URL(ruta, b);
  if (u.origin !== b.origin) throw new Error('La ruta sale del sitio');
  return u.href;
}

/** Corre dentro de la página (page.evaluate): controles visibles, máximo 300. De los campos solo su etiqueta, no su contenido. */
export function controles() {
  const campo = (el) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName);
  const limpio = (s) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const selector = (el) => {
    const tag = el.tagName.toLowerCase();
    if (el.id) return `#${CSS.escape(el.id)}`;
    for (const a of ['name', 'formcontrolname', 'placeholder', 'aria-label']) if (el.getAttribute(a)) return `${tag}[${a}=${JSON.stringify(el.getAttribute(a))}]`;
    return campo(el) ? '' : `${tag}:has-text(${JSON.stringify(limpio(el.innerText))})`;
  };
  // la etiqueta sin los controles que tenga adentro (si no, un select anidado aportaría sus opciones)
  const etiqueta = (l) => { if (!l) return ''; const c = l.cloneNode(true); c.querySelectorAll('input, select, textarea').forEach((x) => x.remove()); return c.textContent; };
  const texto = (el) => limpio(etiqueta(el.labels?.[0]) || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || (campo(el) ? '' : el.innerText));
  return [...document.querySelectorAll('input, select, textarea, button, a[href], [role=button], [role=tab], [role=menuitem], [role=link]')]
    .filter((el) => el.type !== 'hidden' && (el.offsetParent !== null || el.type === 'file'))
    .slice(0, 300)
    .map((el) => ({ tipo: el.tagName === 'INPUT' ? `input:${el.type}` : el.getAttribute('role') || el.tagName.toLowerCase(), texto: texto(el), selector: selector(el) }));
}
