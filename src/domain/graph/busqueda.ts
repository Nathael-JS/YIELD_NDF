// Ordenamiento por búsqueda local. Las flechas conjuntivas nunca cambian; solo se voltean las disyuntivas, y cada una tiene siempre un único sentido.
import type { DisjunctiveGraph, OperationNode, Orientation, ScheduleResult } from './disjunctiveGraph.ts';

export const REGLAS = ['SPT', 'FIFO', 'BOTTLENECK'] as const;
export type Regla = (typeof REGLAS)[number];
export interface Opciones { rule?: Regla; maxIterations?: number; maxElapsedMs?: number; /** Una orden: sus lotes van primero en cada estación. */ priority?: string }
/** La orden de un lote: `jobId` es orden|modelo. */
export const ordenDe = (n: { jobId: string }) => n.jobId.split('|')[0];

/** Las flechas que ya obligan un orden: todas las conjuntivas (con su espera) y las disyuntivas con sentido. */
const dirigidas = (g: DisjunctiveGraph): [string, string, number?][] => [
  ...g.conjunctiveArcs.map((c): [string, string, number?] => [c.from, c.to, c.espera]),
  ...g.disjunctiveArcs.flatMap((d): [string, string][] => (d.orientation ? [d.orientation === 'ab' ? [d.a, d.b] : [d.b, d.a]] : [])),
];

/** Orden en que se puede hacer todo. Con un ciclo, falla. */
export function topologicalSort(g: DisjunctiveGraph): string[] {
  const sigue = new Map<string, string[]>(g.nodes.map((n) => [n.id, []])), entran = new Map(g.nodes.map((n) => [n.id, 0]));
  for (const [a, b] of dirigidas(g)) { sigue.get(a)!.push(b); entran.set(b, entran.get(b)! + 1); }
  const out = g.nodes.filter((n) => !entran.get(n.id)).map((n) => n.id);
  for (const a of out) for (const b of sigue.get(a)!) { const k = entran.get(b)! - 1; entran.set(b, k); if (!k) out.push(b); }
  if (out.length < g.nodes.length) throw new Error('El grafo tiene un ciclo');
  return out;
}
export function isAcyclic(g: DisjunctiveGraph) { try { topologicalSort(g); return true; } catch { return false; } }

/** Camino más largo en minutos: cuánto tarda todo y qué operaciones lo deciden. */
export function computeMakespanAndCriticalPath(g: DisjunctiveGraph, topo: string[]) {
  const dura = new Map(g.nodes.map((n) => [n.id, n.duration])), fin = new Map(dura), previo = new Map<string, string>(), sigue = new Map<string, [string, number][]>(topo.map((x) => [x, []]));
  for (const [a, b, espera] of dirigidas(g)) sigue.get(a)!.push([b, espera ?? dura.get(a)!]);
  let ultimo = topo[0];
  for (const a of topo) {
    if (fin.get(a)! > fin.get(ultimo)!) ultimo = a;
    for (const [b, w] of sigue.get(a)!) { const t = fin.get(a)! - dura.get(a)! + w + dura.get(b)!; if (t > fin.get(b)!) { fin.set(b, t); previo.set(b, a); } }
  }
  const criticalPath: string[] = [];
  for (let x: string | undefined = ultimo; x !== undefined; x = previo.get(x)) criticalPath.unshift(x);
  return { makespan: fin.get(ultimo) ?? 0, criticalPath };
}

const cargas = (g: DisjunctiveGraph, k: 'machineId' | 'jobId') => { const m = new Map<string, number>(); for (const n of g.nodes) m.set(n[k], (m.get(n[k]) ?? 0) + n.duration); return m; };

/** Primera solución: siempre la operación que puede empezar antes; si empatan, la regla. SPT: la más corta; FIFO: la que llegó antes;
 * BOTTLENECK: la de la estación con más trabajo. Con `priority`, antes que nada los lotes de esa orden (solo dependen de otros suyos). Todas las flechas siguen ese orden, así que no puede haber ciclos. */
export function buildInitialSolution(g: DisjunctiveGraph, rule: Regla = 'SPT', priority?: string): DisjunctiveGraph {
  const carga = cargas(g, 'machineId'), llego = (n: OperationNode) => String(n.metadata?.llego ?? '');
  const antes = (a: OperationNode, b: OperationNode) => (rule === 'FIFO' ? (llego(a) < llego(b) ? -1 : llego(a) > llego(b) ? 1 : 0) : rule === 'BOTTLENECK' ? carga.get(b.machineId)! - carga.get(a.machineId)! : 0) || a.duration - b.duration || (a.id < b.id ? -1 : 1);
  const faltan = new Map(g.nodes.map((n) => [n.id, 0])), sigue = new Map<string, [string, number?][]>(g.nodes.map((n) => [n.id, []])), listo = new Map(g.nodes.map((n) => [n.id, 0])), libre = new Map<string, number>(), lugar = new Map<string, number>(), nodo = new Map(g.nodes.map((n) => [n.id, n]));
  for (const c of g.conjunctiveArcs) { sigue.get(c.from)!.push([c.to, c.espera]); faltan.set(c.to, faltan.get(c.to)! + 1); }
  const lista = g.nodes.filter((n) => !faltan.get(n.id)), inicio = (n: OperationNode) => Math.max(listo.get(n.id)!, libre.get(n.machineId) ?? 0);
  while (lista.length) {
    let k = 0;
    for (let i = 1; i < lista.length; i++) { const d = Number(ordenDe(lista[k]) === priority) - Number(ordenDe(lista[i]) === priority) || inicio(lista[i]) - inicio(lista[k]); if (d < 0 || (!d && antes(lista[i], lista[k]) < 0)) k = i; }
    const [n] = lista.splice(k, 1), empieza = inicio(n), fin = empieza + n.duration;
    lugar.set(n.id, lugar.size); libre.set(n.machineId, fin);
    for (const [b, espera] of sigue.get(n.id)!) { listo.set(b, Math.max(listo.get(b)!, empieza + (espera ?? n.duration))); faltan.set(b, faltan.get(b)! - 1); if (!faltan.get(b)) lista.push(nodo.get(b)!); }
  }
  if (lugar.size < g.nodes.length) throw new Error('El grafo tiene un ciclo');
  return { ...g, disjunctiveArcs: g.disjunctiveArcs.map((d) => ({ ...d, orientation: lugar.get(d.a)! < lugar.get(d.b)! ? 'ab' : 'ba' })) };
}

/** Mejora la primera solución volteando flechas disyuntivas de la ruta crítica (voltear otra no puede acortar el total). Acepta solo si no hace un ciclo
 * y el total baja. Para sin mejoras, al llegar a la cota inferior o al límite de vueltas o de tiempo. Cede el paso cada 25 ms: el servidor atiende a los demás.
 * shortcut: solo baja (sin recocido), así que puede quedarse en un óptimo local; agregarlo si `makespan` queda lejos de `lowerBound`. */
export async function localSearch(g: DisjunctiveGraph, { rule = 'SPT', maxIterations = 1000, maxElapsedMs = 5000, priority }: Opciones = {}): Promise<ScheduleResult> {
  const t0 = performance.now(), actual = buildInitialSolution(g, rule, priority), arcs = actual.disjunctiveArcs, voltea = (o?: Orientation): Orientation => (o === 'ab' ? 'ba' : 'ab');
  const par = (a: string, b: string) => JSON.stringify(a < b ? [a, b] : [b, a]), suyos = new Set(g.nodes.filter((n) => ordenDe(n) === priority).map((n) => n.id));
  // las que ponen a la orden con prioridad antes que otra no se voltean
  const entre = new Map(arcs.filter((d) => suyos.has(d.a) === suyos.has(d.b)).map((d) => [par(d.a, d.b), d]));
  let topo = topologicalSort(actual), mejor = computeMakespanAndCriticalPath(actual, topo), iterations = 0, accepted = 0, sigue = true, cede = t0;
  const initialMakespan = mejor.makespan, lowerBound = Math.max(...cargas(g, 'machineId').values()), quedan = () => iterations < maxIterations && performance.now() - t0 < maxElapsedMs;
  while (sigue && mejor.makespan > lowerBound + 1e-9 && quedan()) {
    sigue = false;
    for (let i = 1; i < mejor.criticalPath.length && quedan(); i++) {
      const d = entre.get(par(mejor.criticalPath[i - 1], mejor.criticalPath[i]));
      if (!d) continue; // conjuntiva o de la prioridad: no se toca
      iterations++; d.orientation = voltea(d.orientation);
      if (performance.now() - cede > 25) { await new Promise((r) => setTimeout(r)); cede = performance.now(); }
      if (isAcyclic(actual)) {
        const otro = topologicalSort(actual), r = computeMakespanAndCriticalPath(actual, otro);
        if (r.makespan < mejor.makespan - 1e-9) { topo = otro; mejor = r; accepted++; sigue = true; break; }
      }
      d.orientation = voltea(d.orientation);
    }
  }
  return {
    schemaVersion: 1, mode: 'disjunctive', orientations: Object.fromEntries(arcs.map((d) => [d.id, d.orientation!])), topologicalOrder: topo, ...mejor,
    searchMetrics: { initialMakespan, lowerBound, iterations, accepted, elapsedMs: Math.round(performance.now() - t0) },
  };
}
