// Lo que comparten el servidor y el robot para la vista en vivo: direcciones válidas y órdenes del panel.
export const TECLAS = ['Enter', 'Tab', 'Escape', 'Backspace', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'];
export const VISTA = { width: 1366, height: 768 }; // tamaño fijo del navegador del robot: el panel escala los clics a esto

/** Dirección http o https; las relativas se resuelven contra `base` si hay. */
export function url(x, base) {
  const u = new URL(x, base || undefined);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Solo direcciones http o https');
  if (u.username || u.password) throw new Error('Sin usuario ni contraseña en la dirección: usa «Escribir usuario» y «Escribir contraseña»');
  return u.href;
}

/** Una orden de la vista en vivo (clic, texto, tecla, rueda, credencial o dirección), validada; null si no sirve. */
export function orden(o) {
  const x = Number(o?.x), y = Number(o?.y), dy = Number(o?.dy);
  if (o?.tipo === 'clic' && x >= 0 && x <= VISTA.width && y >= 0 && y <= VISTA.height) return { tipo: 'clic', x: Math.round(x), y: Math.round(y) };
  if (o?.tipo === 'texto' && typeof o.texto === 'string' && o.texto && o.texto.length <= 500) return { tipo: 'texto', texto: o.texto };
  if (o?.tipo === 'tecla' && TECLAS.includes(o.tecla)) return { tipo: 'tecla', tecla: o.tecla };
  if (o?.tipo === 'rueda' && Math.abs(dy) <= 3000) return { tipo: 'rueda', dy: Math.round(dy) };
  if (o?.tipo === 'cred' && ['usuario', 'clave'].includes(o.campo)) return { tipo: 'cred', campo: o.campo };
  if (o?.tipo === 'ir') { try { return { tipo: 'ir', url: url(String(o.url ?? '')) }; } catch { return null; } }
  return null;
}
