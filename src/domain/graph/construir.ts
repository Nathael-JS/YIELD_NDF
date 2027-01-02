import type { Ruta } from '../../lib/ruta.ts';
import { estadoOf } from '../../lib/wip.ts';
import type { ConjunctiveArc, DisjunctiveArc, DisjunctiveGraph, OperationNode } from './disjunctiveGraph.ts';

/** Segundos por pieza en una estación, ya entre sus máquinas en paralelo. En SMT, el de la línea va en cada estación de SPI a IPQC.
 * Con `model`, solo para ese modelo (le gana al general). `maquina`: las estaciones con el mismo nombre pero otra máquina no se esperan; sin ella, todas son la misma. */
export interface Tiempo { station: string; model?: string; segundos: number; maquina?: string }
export interface PiezaWip { serial: string; model: string; mo: string; station: string; at: string }
/** Lo que no entra al grafo, en piezas (`sinTiempo`: ni su estación ni lo que le falta de su ruta tiene tiempo); `sinOrden`: lotes sin flecha conjuntiva porque ninguna ruta trae su estación junto con otra de su orden. */
export interface Fuera { noLinea: number; sinTiempo: Record<string, number>; sinOrden: number; /** Con la ruta completa pasaba de MAX_FLECHAS: cuenta solo la estación donde está cada pieza. */ soloActual?: boolean }
export const MAX_FLECHAS = 50000;

/** El WIP como grafo; si con las rutas completas salen demasiadas flechas, solo con la estación donde está cada pieza (`fuera.soloActual`).
 * shortcut: el tope cuida la memoria del servidor (unos 340 MB con 50 mil); si se llega seguido, mandar las disyuntivas por estación y no por par. */
export function construirGrafo(ps: PiezaWip[], tiempos: Tiempo[], rutas: Ruta[]) {
  try { return armar(ps, tiempos, rutas); } catch (e) {
    if (!(e instanceof RangeError) || !rutas.some((r) => r.modelos)) throw e;
    const { graph, fuera } = armar(ps, tiempos, rutas.map(({ modelos: _, ...r }) => r));
    return { graph, fuera: { ...fuera, soloActual: true } };
  }
}

/** Un nodo es un lote: las piezas de una orden y modelo que pasan por una estación, y dura piezas × segundos.
 * Si el modelo está en una ruta (`modelos`), el lote recorre todo lo que le falta de ella; si no, solo la estación donde está.
 * shortcut: cada lote recorre la línea principal entera, sin los saltos; quitar las opcionales cuando se sepa qué modelo las salta.
 * Es una capa aparte: no toca las piezas ni las fórmulas de WIP. */
function armar(ps: PiezaWip[], tiempos: Tiempo[], rutas: Ruta[]): { graph: DisjunctiveGraph; fuera: Fuera } {
  const clave = (station: string, model = '') => JSON.stringify([station, model]), seg = new Map(tiempos.map((t) => [clave(t.station, t.model), t])), de = (station: string, model: string) => seg.get(clave(station, model)) ?? seg.get(clave(station));
  const suya = new Map<string, string[]>(); // modelo → las estaciones de su ruta
  for (const r of rutas) for (const m of r.modelos ?? []) if (!suya.has(m)) suya.set(m, r.estaciones.map((e) => e.station));
  type Lote = OperationNode & { metadata: { piezas: number; series: string[]; llego: string } };
  const fuera: Fuera = { noLinea: 0, sinTiempo: {}, sinOrden: 0 }, lotes = new Map<string, Lote>(), esperan = new Map<string, { model: string; en: Map<string, PiezaWip[]> }>();
  const lote = (jobId: string, t: Tiempo, piezas: number, xs: PiezaWip[]) => {
    const id = `${jobId}|${t.station}`;
    lotes.set(id, { id, jobId, operationId: t.station, machineId: t.maquina ? `${t.station} · ${t.maquina}` : t.station, duration: (piezas * t.segundos) / 60, metadata: { piezas, series: xs.map((p) => p.serial), llego: xs.reduce((m, p) => (!m || p.at < m ? p.at : m), '') } });
    return lotes.get(id)!;
  };
  for (const p of ps) {
    if (estadoOf(p.station) !== 'Línea') { fuera.noLinea++; continue; } // en reparación, hold o bonepile no se programa
    const ruta = suya.get(p.model) ?? [], faltan = ruta.includes(p.station) ? ruta.slice(ruta.indexOf(p.station)) : [p.station];
    if (!faltan.some((s) => de(s, p.model))) { fuera.sinTiempo[p.station] = (fuera.sinTiempo[p.station] ?? 0) + 1; continue; } // sin tiempo no se inventa uno
    const k = `${p.mo}|${p.model}`, j = esperan.get(k) ?? esperan.set(k, { model: p.model, en: new Map() }).get(k)!;
    (j.en.get(p.station) ?? j.en.set(p.station, []).get(p.station)!).push(p);
  }
  const conjunctiveArcs: ConjunctiveArc[] = [], une = (from: string, to: string, espera?: number) => conjunctiveArcs.push({ id: `c${conjunctiveArcs.length}`, from, to, kind: 'conjunctive', ...(espera !== undefined && { espera }) });
  for (const [jobId, { model, en }] of esperan) {
    const ruta = suya.get(model) ?? [];
    let van = 0, antes: { n: OperationNode; s: number; piezas: number } | undefined, llegan: PiezaWip[] = [];
    for (const station of ruta) {
      const aqui = en.get(station) ?? [], t = de(station, model);
      van += aqui.length; llegan = [...llegan, ...aqui]; en.delete(station);
      if (!van || !t) continue; // todavía nadie, o sin tiempo: pasan a la siguiente
      const s = t.segundos / 60, n = lote(jobId, t, van, llegan);
      // las piezas pasan de una en una: espera a la primera que llega (si acaba antes con las que ya tenía) y a la última
      if (antes) une(antes.n.id, n.id, Math.max(0, antes.s - (van - antes.piezas) * s, antes.n.duration + s - n.duration));
      antes = { n, s, piezas: van }; llegan = [];
    }
    for (const [station, xs] of en) { lote(jobId, de(station, model)!, xs.length, xs); if (ruta.length) fuera.sinOrden++; }
  }
  const nodes: OperationNode[] = [...lotes.values()], por = (k: 'jobId' | 'machineId') => { const m = new Map<string, OperationNode[]>(); for (const n of nodes) (m.get(n[k]) ?? m.set(n[k], []).get(n[k])!).push(n); return [...m.values()]; };

  // CONJUNTIVAS de un modelo que no está en ninguna ruta: se toma la guardada que trae más de sus estaciones. El orden dentro de una orden y modelo no se decide nunca.
  for (const ns of por('jobId')) if (ns.length > 1 && !suya.has(esperan.get(ns[0].jobId)!.model)) {
    const enRuta = rutas.map((r) => { const at = new Map(r.estaciones.map((e, i) => [e.station, i])); return ns.filter((n) => at.has(n.operationId)).sort((a, b) => at.get(a.operationId)! - at.get(b.operationId)!); })
      .reduce((mejor, x) => (x.length > mejor.length ? x : mejor), [] as OperationNode[]);
    fuera.sinOrden += enRuta.length > 1 ? ns.length - enRuta.length : ns.length;
    enRuta.slice(1).forEach((n, i) => une(enRuta[i].id, n.id));
  }

  // DISYUNTIVAS: cada par de lotes que pide la misma estación. No pueden ir a la vez y cuál va primero es lo que decide la búsqueda;
  // aquí salen sin sentido (`orientation`) y al resolver cada una toma uno solo.
  const maquinas = por('machineId'), disjunctiveArcs: DisjunctiveArc[] = [];
  if (maquinas.reduce((t, ns) => t + (ns.length * (ns.length - 1)) / 2, 0) > MAX_FLECHAS) throw new RangeError('Demasiados lotes esperan la misma estación');
  for (const ns of maquinas) ns.forEach((a, i) => { for (const b of ns.slice(i + 1)) disjunctiveArcs.push({ id: `d${disjunctiveArcs.length}`, a: a.id, b: b.id, machineId: a.machineId, kind: 'disjunctive' }); });
  return { graph: { nodes, conjunctiveArcs, disjunctiveArcs }, fuera };
}

/** Tiempos como texto editable: «ESTACION segundos» o «ESTACION MODELO segundos» por renglón, y al final «@máquina» si no es la misma para todos. */
export const tiemposATexto = (ts: Tiempo[]) => ts.map((t) => [t.station, t.model, t.segundos, t.maquina && `@${t.maquina}`].filter((x) => x !== undefined && x !== '').join(' ')).join('\n');
/** Lee el texto de `tiemposATexto`. Las líneas vacías y las que empiezan con # se ignoran. */
export function textoATiempos(texto: string): { tiempos: Tiempo[]; error: string } {
  const tiempos: Tiempo[] = [], errores: string[] = [], ya = new Set<string>();
  texto.split(/\r?\n/).forEach((linea, i) => {
    const t = linea.trim();
    if (!t || t.startsWith('#')) return;
    const m = /^(\S{1,80})(?:\s+(\S{1,80}))?\s+(\d+(?:\.\d+)?)(?:\s+@(\S{1,40}))?$/.exec(t), segundos = Number(m?.[3]);
    if (!m || !(segundos > 0 && segundos <= 86400)) return errores.push(`Renglón ${i + 1}: «${t}» (estación, modelo si aplica, segundos por pieza y @máquina si aplica)`);
    const k = `${m[1]} ${m[2] ?? ''}`.trim();
    if (ya.has(k)) return errores.push(`Renglón ${i + 1}: ${k} está repetida`);
    ya.add(k); tiempos.push({ station: m[1], ...(m[2] && { model: m[2] }), segundos, ...(m[4] && { maquina: m[4] }) });
  });
  if (!tiempos.length && !errores.length) errores.push('Falta al menos un tiempo');
  return { tiempos, error: errores.slice(0, 3).join(' · ') };
}

/** El grafo simple de antes: las mismas uniones, sin sentido ni repetidas. */
export function toLegacySimpleGraph(g: DisjunctiveGraph): { nodes: string[]; edges: [string, string][] } {
  const edges = new Map<string, [string, string]>();
  for (const [a, b] of [...g.conjunctiveArcs.map((c) => [c.from, c.to]), ...g.disjunctiveArcs.map((d) => [d.a, d.b])]) { const e = (a < b ? [a, b] : [b, a]) as [string, string]; edges.set(JSON.stringify(e), e); }
  return { nodes: g.nodes.map((n) => n.id), edges: [...edges.values()] };
}
