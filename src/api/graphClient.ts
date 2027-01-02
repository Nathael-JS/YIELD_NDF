// Cliente de /api/wip/graph/ (server/grafo.js). Los errores llegan como en db.ts: Error con el texto del servidor y `status` (404: la bandera está apagada; 422: datos inválidos).
import { vistaDe, type GrafoVista } from '../domain/graph/adaptador.ts';
import type { Opciones } from '../domain/graph/busqueda.ts';
import type { Fuera, Tiempo } from '../domain/graph/construir.ts';
import type { DisjunctiveGraph, GraphMode, GraphResponse } from '../domain/graph/disjunctiveGraph.ts';
import { call, loadWipCortes, loadWipRutas, postGz } from '../lib/db.ts';

/** `id`: el corte guardado; sin él, el último de la cuenta. `tiempos`: sin ellos, los de la base. */
export interface PedirGrafo { id?: number; tiempos?: Tiempo[] }
export interface GrafoArmado { schemaVersion: 1; mode: 'disjunctive'; corte: { id: number; archivo: string; corte: string }; graph: DisjunctiveGraph; fuera: Fuera }

export const graphHealth = () => call<{ schemaVersion: 1; enabled: boolean; mode: GraphMode }>('/api/wip/graph/health');
export const loadTiempos = () => call<{ tiempos: Tiempo[]; usuario?: string; guardado?: string }>('/api/wip/graph/tiempos');
export const saveTiempos = (tiempos: Tiempo[]) => postGz<{ tiempos: Tiempo[] }>('/api/wip/graph/tiempos', { tiempos });
export const buildGraph = (p: PedirGrafo) => postGz<GrafoArmado>('/api/wip/graph/disjunctive', p);
export const scheduleGraph = (graph: DisjunctiveGraph, o: Opciones = {}) => postGz<GraphResponse>('/api/wip/graph/schedule', { graph, ...o });

/** El grafo para la pantalla. `motivo`: por qué se quedó en las rutas de siempre con la bandera encendida. */
export interface GrafoWip extends GrafoVista { enabled: boolean; motivo?: string; corte?: GrafoArmado['corte']; fuera?: Fuera; metricas?: Record<string, number> }
/** Con la bandera del servidor apagada (de fábrica) no pide nada más; si algo falla, las rutas de siempre. `p`: qué corte; puede tener que averiguarse. */
export async function loadGrafoWip(p: PedirGrafo | (() => Promise<PedirGrafo>) = {}, o?: Opciones): Promise<GrafoWip> {
  const [rutas, enabled] = await Promise.all([loadWipRutas().catch(() => []), graphHealth().then((h) => h.enabled, () => false)]);
  if (!enabled) return { ...vistaDe(rutas), enabled };
  try {
    const { graph, corte, fuera } = await buildGraph(typeof p === 'function' ? await p() : p), r = await scheduleGraph(graph, o), v = vistaDe(rutas, graph, r);
    return { ...v, enabled, corte, fuera, ...(v.mode === 'disjunctive' && r.mode === 'disjunctive' ? { metricas: r.searchMetrics } : { motivo: 'el servidor no pudo ordenar los lotes.' }) };
  } catch (e) { return { ...vistaDe(rutas), enabled, motivo: (e as Error).message }; }
}
/** El programa del WIP cargado: el corte que guardó la cuenta con ese archivo. */
export const loadProgramaWip = (w: { archivo: string; corte: string; usuario?: string }, o?: Opciones) => loadGrafoWip(async () => {
  const c = (await loadWipCortes()).find((x) => x.dueno === w.usuario && x.archivo === w.archivo.slice(0, 300) && x.corte.slice(0, 16) === w.corte.slice(0, 16));
  if (!c) throw new Error('Este WIP todavía no está guardado en el historial.');
  return { id: c.id };
}, o);
/** La estación con más trabajo pendiente, en minutos. */
export function mandaDe(g: Pick<GrafoWip, 'nodes'>) {
  const m = new Map<string, number>();
  for (const x of g.nodes) m.set(x.machineId, (m.get(x.machineId) ?? 0) + (x.duration ?? 0));
  return [...m].sort((a, b) => b[1] - a[1])[0];
}
export const sinTiempoDe = (g: Pick<GrafoWip, 'fuera'>) => Object.values(g.fuera?.sinTiempo ?? {}).reduce((a, b) => a + b, 0);
