// Ruta de flujo general (para todos los modelos), como el diagrama de ruta del MES: la línea principal de estaciones en orden,
// la reparación R_ de cada una debajo, los retornos de una reparación a otra estación (líneas verdes) y los saltos (la curva azul).
// Viven en la base (wip_rutas, sembrada con server/semilla/rutas.json); se agregan desde la imagen del MES en Base de datos.
import type { RouteBand, RouteNode, RouteStop } from '../components/flow.tsx';
import { nivel, urgente } from './wip.ts';

export interface Ruta {
  /** Nombre de la ruta (en la base, columna `modelo`): «Final Assy · SA029400». */
  model: string;
  /** Los modelos que la siguen. Sin ellos es general: cuenta las piezas de todos. */
  modelos?: string[];
  /** Línea principal, en orden; `rep`: tiene estación de reparación R_<estación>. */
  estaciones: { station: string; rep: boolean }[];
  /** [reparación, estación]: de esa reparación la pieza puede regresar a esa estación. */
  retornos: [string, string][];
  /** [desde, hasta]: la línea puede saltar de una estación a otra más adelante. */
  saltos: [string, string][];
}

export const esRep = (s: string) => s.startsWith('R_');
const sumar = (xs: [string, string][], x: [string, string]) => { if (!xs.some(([a, b]) => a === x[0] && b === x[1])) xs.push(x); };
/** Estación de la línea a la que pertenece: R_FT y HOLD-FT → FT. */
export const base = (s: string) => s.replace(/^(R_|HOLD-)/, '');

/** Lo que dibuja `RouteMap`: cada estación con sus piezas (los holds HOLD-X cuentan en X) y su reparación,
 * las bandas de etapa y board (`lugar`, la misma ubicación de los filtros) y los retornos y saltos como índices. */
export function mapaDe<P extends { station: string; hours: number; model?: string }>(r: Ruta, ps: P[], lugar: (station: string) => { stage: string; board: string }) {
  const de = new Map<string, P[]>();
  for (const p of ps) if (!r.modelos || r.modelos.includes(p.model ?? '')) { const k = esRep(p.station) ? p.station : base(p.station); (de.get(k) ?? de.set(k, []).get(k)!).push(p); }
  const parada = (station: string): RouteStop => {
    // el color es el de la pieza de en medio, como en «Por etapa y board» (`flujoDe`); las urgentes se cuentan aparte
    const hs = (de.get(station) ?? []).map((p) => p.hours).sort((a, b) => a - b);
    return { station, n: hs.length, tone: hs.length ? nivel(hs[hs.length >> 1]) : 'idle', urgent: hs.filter(urgente).length };
  };
  const nodes: RouteNode[] = r.estaciones.map((e) => ({ ...parada(e.station), ...(e.rep ? { rep: parada(`R_${e.station}`) } : {}) }));
  // una estación fuera de la estructura («Sin etapa») toma la etapa y board de su vecina conocida (antes, o si no, después)
  const conocido = r.estaciones.map((e) => lugar(e.station)), ok = (l: { stage: string }) => l.stage !== 'Sin etapa';
  const lugares = conocido.map((l, i) => (ok(l) ? l : [...conocido.slice(0, i)].reverse().find(ok) ?? conocido.slice(i + 1).find(ok) ?? l));
  const banda = (k: 'stage' | 'board') => r.estaciones.reduce<RouteBand[]>((bs, _e, i) => {
    const label = lugares[i][k], ult = bs.at(-1);
    if (ult && ult.label === label) ult.to = i; else bs.push({ label, from: i, to: i });
    return bs;
  }, []);
  const at = (s: string) => r.estaciones.findIndex((e) => e.station === s);
  const dentro = new Set([...r.estaciones.map((e) => e.station), ...r.estaciones.filter((e) => e.rep).map((e) => `R_${e.station}`)]);
  return {
    nodes, bands: [banda('stage'), banda('board')],
    retornos: r.retornos.map(([a, b]) => [at(base(a)), at(b)] as [number, number]),
    saltos: r.saltos.map(([a, b]) => [at(a), at(b)] as [number, number]),
    piezasDe: (station: string) => de.get(station) ?? [],
    /** piezas del modelo en estaciones que la ruta no tiene (no debería pasar: `armarRuta` las aprende) */
    fuera: [...de].filter(([k]) => !dentro.has(k)).reduce((t, [, xs]) => t + xs.length, 0),
  };
}

/** Texto editable de la ruta (Base de datos):
 *   modelos: M1 M2         ← solo si no es para todos
 *   ASSY_SA_SWB R          ← estación; «R» si tiene reparación
 *   R_ASSY_CHASSIS > ASSY_SA_SWB   ← retorno de reparación
 *   FATP_VI > KANBAN_IN    ← salto de la línea */
export function rutaATexto(r: Ruta) {
  return [
    ...(r.modelos ? [`modelos: ${r.modelos.join(' ')}`] : []),
    ...r.estaciones.map((e) => `${e.station}${e.rep ? ' R' : ''}`),
    ...r.retornos.map(([a, b]) => `${a} > ${b}`),
    ...r.saltos.map(([a, b]) => `${a} > ${b}`),
  ].join('\n');
}

/** Lee el texto de `rutaATexto`. Las líneas vacías y las que empiezan con # se ignoran. */
export function textoARuta(model: string, texto: string): { ruta: Ruta; error: string } {
  const r: Ruta = { model, estaciones: [], retornos: [], saltos: [] }, errores: string[] = [];
  const ok = (s: string) => /^[A-Za-z0-9_.\-/]{1,80}$/.test(s);
  texto.split(/\r?\n/).forEach((linea, i) => {
    const t = linea.trim();
    if (!t || t.startsWith('#')) return;
    const ms = /^modelos:(.*)$/i.exec(t)?.[1].split(/[\s,]+/).filter(Boolean);
    if (ms) { if (ms.length) r.modelos = [...new Set([...(r.modelos ?? []), ...ms])]; else errores.push(`Renglón ${i + 1}: faltan los modelos`); return; }
    const flecha = t.split(/\s*>\s*/);
    if (flecha.length === 2) {
      const [a, b] = flecha;
      if (!ok(a) || !ok(b) || esRep(b)) return errores.push(`Renglón ${i + 1}: «${t}» (es «A > B» y B no es una reparación)`);
      return sumar(esRep(a) ? r.retornos : r.saltos, [a, b]);
    }
    const m = /^(\S+)(\s+R)?$/i.exec(t);
    if (!m || !ok(m[1]) || esRep(m[1])) return errores.push(`Renglón ${i + 1}: «${t}» (una estación por renglón, con «R» si tiene reparación)`);
    if (r.estaciones.some((e) => e.station === m[1])) return errores.push(`Renglón ${i + 1}: ${m[1]} está repetida`);
    r.estaciones.push({ station: m[1], rep: !!m[2] });
  });
  const en = new Set(r.estaciones.map((e) => e.station));
  for (const [a, b] of [...r.retornos, ...r.saltos]) if (!en.has(base(a)) || !en.has(b)) errores.push(`«${a} > ${b}»: ${!en.has(base(a)) ? base(a) : b} no está en la línea`);
  if (!r.estaciones.length) errores.push('La ruta no tiene estaciones');
  return { ruta: r, error: errores.slice(0, 3).join(' · ') };
}

/** Varias rutas en un solo texto: cada una empieza con «ruta: NOMBRE» y sigue como en `textoARuta`. */
export function textoARutas(texto: string): { rutas: Ruta[]; error: string } {
  const [antes, ...partes] = texto.split(/^[ \t]*ruta:/im), errores = antes.split(/\r?\n/).some((l) => l.trim() && !l.trim().startsWith('#')) ? ['Hay renglones antes de la primera «ruta:»'] : [];
  const rutas = partes.map((p) => { const [nombre, ...resto] = p.split(/\r?\n/), { ruta, error } = textoARuta(nombre.trim(), resto.join('\n')); if (!ruta.model) errores.push('Una ruta no tiene nombre'); else if (error) errores.push(`${ruta.model}: ${error}`); return ruta; });
  const repe = (xs: string[]) => xs.find((x, i) => xs.indexOf(x) !== i), r = repe(rutas.map((x) => x.model)), m = repe(rutas.flatMap((x) => x.modelos ?? []));
  if (r) errores.push(`La ruta ${r} está repetida`);
  if (m) errores.push(`${m} está en dos rutas`);
  return { rutas, error: errores.slice(0, 3).join(' · ') };
}
