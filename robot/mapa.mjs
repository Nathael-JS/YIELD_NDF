// Corre dentro de la página (page.evaluate): el elemento en un punto (clic de la vista en vivo) o el que tiene el foco (texto),
// con un selector para grabarlo como paso. Nunca lee lo escrito en el elemento.
export function objetivo(p) {
  const base = p ? document.elementFromPoint(p[0], p[1]) : document.activeElement;
  const el = base?.closest('input, select, textarea, button, a[href], label, [role=button], [role=tab], [role=menuitem], [role=link], [onclick]') ?? base;
  if (!el || el === document.body || el === document.documentElement) return { selector: '', tipo: '' };
  const tag = el.tagName.toLowerCase(), texto = (el.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const campo = ['input', 'select', 'textarea'].includes(tag);
  let selector = '';
  if (el.id) selector = `#${CSS.escape(el.id)}`;
  else for (const a of ['name', 'formcontrolname', 'placeholder', 'aria-label', 'title']) if (!selector && el.getAttribute(a)) selector = `${tag}[${a}=${JSON.stringify(el.getAttribute(a))}]`;
  if (!selector && !campo && texto) selector = `${tag}:has-text(${JSON.stringify(texto)})`;
  return { selector, tipo: tag === 'input' ? el.type : tag, campo: campo || el.isContentEditable };
}
