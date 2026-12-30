import type { Ruta } from '../../lib/ruta.ts';
import { estadoOf } from '../../lib/wip.ts';
import type { ConjunctiveArc, DisjunctiveArc, DisjunctiveGraph, OperationNode } from './disjunctiveGraph.ts';

/** Segundos por pieza en una estación, ya entre sus máquinas en paralelo. En SMT, el de la línea va en cada estación de SPI a IPQC.
 * shortcut: dos líneas SMT que comparten nombre de estación cuentan como una; separarlas si una de ellas llega a fijar el total. Con `model`, solo para ese modelo (le gana al general). */
export interface Tiempo { station: string; model?: string; segundos: number }
export interface PiezaWip { serial: string; model: string; mo: string; station: string; at: string }
/** Lo que no entra al grafo, en piezas; `sinOrden`: lotes sin flecha conjuntiva porque ninguna ruta trae su estación junto con otra de su orden. */
export interface Fuera { noLinea: number; sinTiempo: Record<string, number>; sinOrden: number }
export const MAX_FLECHAS = 50000;

/** El WIP como grafo. Un nodo es un lote: las piezas de una orden y modelo en la misma estación, y dura piezas × segundos.
 * Es una capa aparte: no toca las piezas ni las fórmulas de WIP. */
export function construirGrafo(ps: PiezaWip[], tiempos: Tiempo[], rutas: Ruta[]): { graph: DisjunctiveGraph; fuera: Fuera } {
  const clave = (station: string, model = '') => JSON.stringify([station, model]), seg = new Map(tiempos.map((t) => [clave(t.station, t.model), t.segundos]));
  const fuera: Fuera = { noLinea: 0, sinTiempo: {}, sinOrden: 0 }, lotes = new Map<string, OperationNode & { metadata: { piezas: number; series: string[]; llego: string } }>();
  for (const p of ps) {
    if (estadoOf(p.station) !== 'Línea') { fuera.noLinea++; continue; } // en reparación, hold o bonepile no se programa
    const s = seg.get(clave(p.station, p.model)) ?? seg.get(clave(p.station));
    if (s === undefined) { fuera.sinTiempo[p.station] = (fuera.sinTiempo[p.station] ?? 0) + 1; continue; } // sin tiempo no se inventa uno
    const jobId = `${p.mo}|${p.model}`, id = `${jobId}|${p.station}`;
    const n = lotes.get(id) ?? lotes.set(id, { id, jobId, operationId: p.station, machineId: p.station, duration: 0, metadata: { piezas: 0, series: [], llego: p.at } }).get(id)!;
    n.metadata.series.push(p.serial); n.duration = (++n.metadata.piezas * s) / 60;
    if (p.at < n.metadata.llego) n.metadata.llego = p.at;
  }
  const nodes = [...lotes.values()], por = (k: 'jobId' | 'machineId') => { const m = new Map<string, OperationNode[]>(); for (const n of nodes) (m.get(n[k]) ?? m.set(n[k], []).get(n[k])!).push(n); return [...m.values()]; };

  // CONJUNTIVAS: el orden fijo dentro de una orden y modelo, el de su ruta. No se decide nunca.
  // shortcut: el WIP no dice qué ruta sigue cada modelo; se toma la guardada que trae más de sus estaciones. Cambiar cuando cada modelo tenga la suya.
  const conjunctiveArcs: ConjunctiveArc[] = [];
  for (const ns of por('jobId')) if (ns.length > 1) {
    const enRuta = rutas.map((r) => { const at = new Map(r.estaciones.map((e, i) => [e.station, i])); return ns.filter((n) => at.has(n.machineId)).sort((a, b) => at.get(a.machineId)! - at.get(b.machineId)!); })
      .reduce((mejor, x) => (x.length > mejor.length ? x : mejor), [] as OperationNode[]);
    fuera.sinOrden += enRuta.length > 1 ? ns.length - enRuta.length : ns.length;
    enRuta.slice(1).forEach((n, i) => conjunctiveArcs.push({ id: `c${conjunctiveArcs.length}`, from: enRuta[i].id, to: n.id, kind: 'conjunctive' }));
  }

  // DISYUNTIVAS: cada par de lotes que pide la misma estación. No pueden ir a la vez y cuál va primero es lo que decide la búsqueda;
  // aquí salen sin sentido (`orientation`) y al resolver cada una toma uno solo.
  const maquinas = por('machineId'), disjunctiveArcs: DisjunctiveArc[] = [];
  if (maquinas.reduce((t, ns) => t + (ns.length * (ns.length - 1)) / 2, 0) > MAX_FLECHAS) throw new RangeError('Demasiados lotes esperan la misma estación');
  for (const ns of maquinas) ns.forEach((a, i) => { for (const b of ns.slice(i + 1)) disjunctiveArcs.push({ id: `d${disjunctiveArcs.length}`, a: a.id, b: b.id, machineId: a.machineId, kind: 'disjunctive' }); });
  return { graph: { nodes, conjunctiveArcs, disjunctiveArcs }, fuera };
}

/** Tiempos como texto editable: «ESTACION segundos» o «ESTACION MODELO segundos» por renglón. */
export const tiemposATexto = (ts: Tiempo[]) => ts.map((t) => [t.station, t.model, t.segundos].filter((x) => x !== undefined).join(' ')).join('\n');
/** Lee el texto de `tiemposATexto`. Las líneas vacías y las que empiezan con # se ignoran. */
export function textoATiempos(texto: string): { tiempos: Tiempo[]; error: string } {
  const tiempos: Tiempo[] = [], errores: string[] = [], ya = new Set<string>();
  texto.split(/\r?\n/).forEach((linea, i) => {
    const t = linea.trim();
    if (!t || t.startsWith('#')) return;
    const m = /^(\S{1,80})(?:\s+(\S{1,80}))?\s+(\d+(?:\.\d+)?)$/.exec(t), segundos = Number(m?.[3]);
    if (!m || !(segundos > 0 && segundos <= 86400)) return errores.push(`Renglón ${i + 1}: «${t}» (estación, modelo si aplica y segundos por pieza)`);
    const k = `${m[1]} ${m[2] ?? ''}`.trim();
    if (ya.has(k)) return errores.push(`Renglón ${i + 1}: ${k} está repetida`);
    ya.add(k); tiempos.push({ station: m[1], ...(m[2] && { model: m[2] }), segundos });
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
