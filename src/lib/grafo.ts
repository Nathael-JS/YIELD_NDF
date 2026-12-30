// Con qué se conecta cada subensamble (2.77): serie → SN_LINK → ensamble del WIP. Es un grafo por niveles (modelo → orden → serie, y de ahí al
// ensamble) guardado en Map: cada salto cuesta lo mismo con cien piezas o con cien mil, así que no hace falta un árbol que se balancee.
import type { Cell } from './files.ts';
import { text, when } from './tcqs.ts';

/** SN_LINK sin un ensamble detrás: la pieza sigue libre. */
const SIN_ENSAMBLE = new Set(['', 'N/A', 'STOCKIN']);
export interface Enlace { serial: string; model: string; mo: string; padre: string; at: string }
/** Las piezas ya usadas en un ensamble, con la serie del ensamble. */
export function enlaces(f: { headers: string[]; rows: unknown[][] }): Enlace[] {
  const [s, m, o, l, t] = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SN_LINK', 'IN_STATION_TIME'].map((h) => f.headers.findIndex((x) => x.toUpperCase() === h)), v = (r: unknown[], i: number) => text((r[i] ?? null) as Cell).trim();
  return f.rows.map((r) => ({ serial: v(r, s), model: v(r, m), mo: v(r, o), padre: v(r, l), at: t < 0 ? '' : when((r[t] ?? null) as Cell) })).filter((x) => x.serial && !SIN_ENSAMBLE.has(x.padre.toUpperCase()));
}

/** Modelos que van juntos en un ensamble: comparten al menos 1 de cada 10 ensambles del que tiene menos (un vínculo mal capturado no los une). */
export function juntos(es: Enlace[]): string[][] {
  const por = new Map<string, Set<string>>(), padres = new Map<string, Set<string>>(), comparten = new Map<string, number>();
  const pon = (m: Map<string, Set<string>>, k: string, v: string) => (m.get(k) ?? m.set(k, new Set()).get(k)!).add(v);
  for (const e of es) { pon(por, e.padre, e.model); pon(padres, e.model, e.padre); }
  for (const ms of por.values()) { const xs = [...ms].sort(); xs.forEach((a, i) => xs.slice(i + 1).forEach((b) => comparten.set(`${a}\u0000${b}`, (comparten.get(`${a}\u0000${b}`) ?? 0) + 1))); }
  const grupos: string[][] = [];
  for (const [k, n] of comparten) {
    const par = k.split('\u0000');
    if (n * 10 < Math.min(...par.map((m) => padres.get(m)!.size))) continue;
    const suyos = grupos.filter((g) => par.some((m) => g.includes(m)));
    for (const g of suyos) grupos.splice(grupos.indexOf(g), 1);
    grupos.push([...new Set([...suyos.flat(), ...par])].sort());
  }
  return grupos.sort((a, b) => a[0].localeCompare(b[0]));
}

/** Una orden de subensamble. `en` y `enMo`: modelos y órdenes de los ensambles que la usan; `embarcadas`: piezas cuyo ensamble ya no viene en el WIP
 * (regla de planta, 30 dic). Un vínculo más nuevo que el WIP no cuenta: ese WIP todavía no podía traerlo.
 * shortcut: un WIP parcial las cuenta de más; distinguirlo cuando el reporte diga qué órdenes trae. */
export interface OrdenSub { mo: string; model: string; usadas: number; enWip: number; en: string[]; enMo: string[]; embarcadas: number; ultima: string }
/** Todas las órdenes de los modelos que traen los vínculos: las del WIP y las que ya no vienen porque sus piezas se usaron. */
export function ordenesSub(es: Enlace[], ps: { serial: string; model: string; mo: string; at?: string }[], modelos: Set<string>): OrdenSub[] {
  const hasta = ps.reduce((a, p) => (p.at && p.at > a ? p.at : a), ''), wip = new Map(ps.map((p) => [p.serial, p])), m = new Map<string, OrdenSub>();
  const get = (model: string, mo: string) => m.get(`${model}|${mo}`) ?? m.set(`${model}|${mo}`, { mo, model, usadas: 0, enWip: 0, en: [], enMo: [], embarcadas: 0, ultima: '' }).get(`${model}|${mo}`)!;
  // el ensamble pudo usarse en otro que sí viene en el WIP; `vistos` corta un vínculo en círculo
  const arriba = new Map(es.map((e) => [e.serial, e.padre])), enPlanta = (s: string | undefined) => { for (const vistos = new Set<string>(); s && !vistos.has(s); s = arriba.get(s)) { if (wip.has(s)) return true; vistos.add(s); } return false; };
  for (const p of wip.values()) if (modelos.has(p.model)) get(p.model, p.mo).enWip++;
  for (const e of es) {
    const o = get(e.model, e.mo), padre = wip.get(e.padre);
    o.usadas++; if (e.at > o.ultima) o.ultima = e.at;
    if (!enPlanta(e.padre) && (!hasta || e.at <= hasta)) o.embarcadas++;
    if (padre) { if (!o.en.includes(padre.model)) o.en.push(padre.model); if (!o.enMo.includes(padre.mo)) o.enMo.push(padre.mo); }
  }
  return [...m.values()].sort((a, b) => a.model.localeCompare(b.model) || a.mo.localeCompare(b.mo));
}
