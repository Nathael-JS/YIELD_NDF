// Idioma de la interfaz (ES/EN). La clave es el texto en español tal como está en la app: lo que no esté aquí se queda en español,
// así se traduce por partes sin romper nada. El idioma se guarda en el equipo (store, `idioma`).
// shortcut: textos con datos dentro (conteos, nombres) siguen en español salvo los que se listan aquí; agregar al traducir cada página.
import { useApp } from '../store.ts';
import { EN } from './traducir.ts';

export * from './traducir.ts';

/** Traduce un texto de la app al idioma elegido (hook). */
export function useT() {
  const idioma = useApp((s) => s.idioma);
  return (es: string) => (idioma === 'en' ? EN[es] ?? es : es);
}
