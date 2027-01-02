// Grafo disyuntivo de WIP: cada operación es un nodo; las flechas conjuntivas son el orden fijo de su trabajo y las disyuntivas unen
// dos operaciones que piden la misma máquina (cuál va primero es lo que se decide). Lo arma construir.ts, lo resuelve busqueda.ts y el servidor lo valida en validateGrafo (server/validate.js).
export interface OperationNode { id: string; jobId: string; operationId: string; machineId: string; /** Minutos. */ duration: number; metadata?: Record<string, unknown> }
/** `espera`: minutos desde que empieza `from` hasta que puede empezar `to` (las piezas pasan de una en una, no el lote entero). Sin ella, `to` espera a que termine `from`. */
export interface ConjunctiveArc { id: string; from: string; to: string; kind: 'conjunctive'; espera?: number }
/** «ab»: `a` va antes que `b`. */
export type Orientation = 'ab' | 'ba';
export interface DisjunctiveArc { id: string; a: string; b: string; machineId: string; kind: 'disjunctive'; orientation?: Orientation }
export interface DisjunctiveGraph { nodes: OperationNode[]; conjunctiveArcs: ConjunctiveArc[]; disjunctiveArcs: DisjunctiveArc[] }

export type GraphMode = 'legacy' | 'disjunctive';
export interface ScheduleResult {
  schemaVersion: 1; mode: 'disjunctive';
  /** Por id de flecha disyuntiva. */
  orientations: Record<string, Orientation>;
  topologicalOrder: string[]; makespan: number; criticalPath: string[]; searchMetrics: Record<string, number>;
}
/** Lo que contesta POST /api/wip/graph/schedule: con «legacy» la pantalla sigue con las rutas de siempre. */
export type GraphResponse = ScheduleResult | { schemaVersion: 1; mode: 'legacy' };
