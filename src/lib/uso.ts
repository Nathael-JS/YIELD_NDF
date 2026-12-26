// Uso de la app. Lo que cada quien suele abrir se aprende y se queda en su navegador; a la base solo va el conteo por página, sin usuario.
import { AREAS, type AreaId } from '../areas.ts';

/** Páginas que se cuentan: las del menú de cada área y las que se abren desde otra (`menu: false`). Las secciones (#graficos) son parte de su página. */
export const PAGINAS = AREAS.flatMap((a) => [...a.menu.flatMap((g) => g.items.map((it) => ({ ...it, menu: true }))), ...a.otras.map((it) => ({ ...it, menu: false }))]
  .filter((it) => !it.to.includes('#')).map((it) => ({ area: a.id as AreaId, nombre: a.name, label: it.label, to: it.to, icon: it.icon, menu: it.menu })));

export type Visita = [t: number, pagina: string];
const DIA = 864e5, MAX = 28 * DIA, clave = (usuario: string) => `yc-uso:${usuario}`;

/** Agrega la visita y olvida las de más de 28 días; volver a la misma página en menos de 30 min es la misma visita. */
export const anotar = (vs: Visita[], pagina: string, ahora: number): Visita[] => {
  const xs = vs.filter(([t]) => t <= ahora && ahora - t < MAX);
  return xs.some(([t, p]) => p === pagina && ahora - t < 30 * 6e4) ? xs : [...xs, [ahora, pagina]];
};

/** Lo que se suele abrir a esta hora: páginas visitadas a ±2 h de ahora en 3 días distintos o más de los últimos 28, de más a menos días (empate: la más reciente). */
export function habituales(vs: Visita[], ahora: number, max = 3) {
  const min = (t: number) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); }, m = min(ahora);
  const porPag = new Map<string, { dias: Set<string>; ult: number }>();
  for (const [t, p] of vs) {
    const dif = Math.abs(min(t) - m);
    if (t > ahora || ahora - t >= MAX || Math.min(dif, 1440 - dif) > 120) continue; // 23:30 y 00:30 están a una hora
    const x = porPag.get(p) ?? porPag.set(p, { dias: new Set(), ult: 0 }).get(p)!;
    x.dias.add(new Date(t).toDateString()); x.ult = Math.max(x.ult, t);
  }
  return [...porPag].filter(([, x]) => x.dias.size >= 3).sort(([, a], [, b]) => b.dias.size - a.dias.size || b.ult - a.ult).slice(0, max).map(([pagina, x]) => ({ pagina, dias: x.dias.size }));
}

export function leerVisitas(usuario: string): Visita[] {
  try { const x = JSON.parse(localStorage.getItem(clave(usuario)) ?? '[]'); return Array.isArray(x) ? x.filter((v) => Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'string') : []; } catch { return []; }
}
export function guardarVisita(usuario: string, pagina: string) {
  try { localStorage.setItem(clave(usuario), JSON.stringify(anotar(leerVisitas(usuario), pagina, Date.now()))); } catch { /* sin almacenamiento: no aprende */ }
}
