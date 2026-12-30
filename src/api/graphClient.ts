// Cliente de /api/wip/graph/ (server/grafo.js). Los errores llegan como en db.ts: Error con el texto del servidor y `status` (404: la bandera está apagada; 422: datos inválidos).
import { vistaDe } from '../domain/graph/adaptador.ts';
import type { Opciones } from '../domain/graph/busqueda.ts';
import type { Fuera, Tiempo } from '../domain/graph/construir.ts';
import type { DisjunctiveGraph, GraphMode, GraphResponse } from '../domain/graph/disjunctiveGraph.ts';
import { call, loadWipRutas, postGz } from '../lib/db.ts';

/** `id`: el corte guardado; sin él, el último de la cuenta. `tiempos`: sin ellos, los de la base. */
export interface PedirGrafo { id?: number; tiempos?: Tiempo[] }
export interface GrafoArmado { schemaVersion: 1; mode: 'disjunctive'; corte: { id: number; archivo: string; corte: string }; graph: DisjunctiveGraph; fuera: Fuera }

export const graphHealth = () => call<{ schemaVersion: 1; enabled: boolean; mode: GraphMode }>('/api/wip/graph/health');
export const loadTiempos = () => call<{ tiempos: Tiempo[]; usuario?: string; guardado?: string }>('/api/wip/graph/tiempos');
export const saveTiempos = (tiempos: Tiempo[]) => postGz<{ tiempos: Tiempo[] }>('/api/wip/graph/tiempos', { tiempos });
export const buildGraph = (p: PedirGrafo) => postGz<GrafoArmado>('/api/wip/graph/disjunctive', p);
export const scheduleGraph = (graph: DisjunctiveGraph, o: Opciones = {}) => postGz<GraphResponse>('/api/wip/graph/schedule', { graph, ...o });

/** El grafo para la pantalla. Con la bandera apagada (de fábrica) no pide nada nuevo; si algo falla, las rutas de siempre. */
export async function loadGrafoWip(p?: PedirGrafo, o?: Opciones, activa = ['1', 'true'].includes(import.meta.env.VITE_ENABLE_DISJUNCTIVE_GRAPH)) {
  const nuevo = async () => { const { graph } = await buildGraph(p!); return [graph, await scheduleGraph(graph, o)] as const; };
  const [rutas, x] = await Promise.all([loadWipRutas(), p && activa ? nuevo().catch(() => undefined) : undefined]);
  return vistaDe(rutas, x?.[0], x?.[1]);
}
