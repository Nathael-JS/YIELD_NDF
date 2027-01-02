import type { Ruta } from '../../lib/ruta.ts';
import { ordenDe } from './busqueda.ts';
import type { DisjunctiveGraph, GraphMode, GraphResponse, OperationNode } from './disjunctiveGraph.ts';

/** Lo único que lee la pantalla, venga de las rutas de siempre o del grafo disyuntivo. En legacy no hay duraciones ni programa: null y vacío. */
export interface GrafoVista {
  mode: GraphMode; nodes: (Omit<OperationNode, 'duration'> & { duration: number | null })[]; /** `espera`: la de la flecha conjuntiva, si trae. */ arcs: [from: string, to: string, espera?: number][];
  order: string[]; makespan: number | null; criticalPath: string[];
}

/** Las rutas guardadas: línea principal y saltos. Los retornos de reparación no entran: harían ciclos (siguen en el mapa de rutas). */
function deRutas(rutas: Ruta[]): GrafoVista {
  const id = (r: Ruta, s: string) => `${r.model}|${s}`;
  return {
    mode: 'legacy', order: [], makespan: null, criticalPath: [],
    nodes: rutas.flatMap((r) => r.estaciones.map(({ station }) => ({ id: id(r, station), jobId: r.model, operationId: station, machineId: station, duration: null }))),
    arcs: rutas.flatMap((r) => [...r.estaciones.slice(1).map((e, i) => [r.estaciones[i].station, e.station]), ...r.saltos].map(([a, b]): [string, string] => [id(r, a), id(r, b)])),
  };
}

/** Un ViewModel único. Sin grafo, sin respuesta o con una que no cuadra con lo que se envió: las rutas de siempre, sin avisar. */
export function vistaDe(rutas: Ruta[], g?: DisjunctiveGraph, r?: GraphResponse): GrafoVista {
  if (!g || r?.mode !== 'disjunctive' || r.schemaVersion !== 1) return deRutas(rutas);
  const { orientations, topologicalOrder: order, criticalPath, makespan } = r, ids = new Set(g.nodes.map((n) => n.id));
  const cuadra = Array.isArray(order) && order.length === ids.size && new Set(order).size === ids.size && order.every((x) => ids.has(x))
    && Array.isArray(criticalPath) && criticalPath.every((x) => ids.has(x)) && Number.isFinite(makespan) && g.disjunctiveArcs.every((d) => ['ab', 'ba'].includes(orientations?.[d.id]));
  if (!cuadra) return deRutas(rutas);
  return {
    mode: 'disjunctive', nodes: g.nodes, order, makespan, criticalPath,
    arcs: [...g.conjunctiveArcs.map((c): [string, string, number?] => (c.espera === undefined ? [c.from, c.to] : [c.from, c.to, c.espera])), ...g.disjunctiveArcs.map((d): [string, string] => (orientations[d.id] === 'ab' ? [d.a, d.b] : [d.b, d.a]))],
  };
}

/** En cuántos minutos termina el último lote de una orden, siguiendo el programa. */
export function terminaOrden(v: Pick<GrafoVista, 'nodes' | 'arcs' | 'order'>, orden: string) {
  const nodo = new Map(v.nodes.map((n) => [n.id, n])), fin = new Map<string, number>(), antes = new Map<string, [string, number][]>(), dura = (id: string) => nodo.get(id)!.duration ?? 0;
  for (const [a, b, espera] of v.arcs) (antes.get(b) ?? antes.set(b, []).get(b)!).push([a, espera ?? dura(a)]);
  let ultimo = 0;
  for (const id of v.order) {
    const n = nodo.get(id)!, t = (antes.get(id) ?? []).reduce((m, [a, w]) => Math.max(m, fin.get(a)! - dura(a) + w), 0) + dura(id);
    fin.set(id, t); if (ordenDe(n) === orden) ultimo = Math.max(ultimo, t);
  }
  return ultimo;
}
