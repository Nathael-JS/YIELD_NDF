// Lo que el asistente sabe del WIP: un resumen sin seriales. Los números salen de `explicar` y del programa; aquí solo se acomodan.
import { mandaDe, sinTiempoDe, type GrafoWip } from '../../api/graphClient.ts';
import { ordenDe } from '../../domain/graph/busqueda.ts';
import { terminaOrden } from '../../domain/graph/adaptador.ts';
import { post } from '../../lib/db.ts';
import type { ResumenWip } from '../../lib/explica.ts';

export interface Accion { tipo: 'programar' | 'priorizar' | 'ir'; label: string; orden?: string; ir?: string }
export interface Respuesta { tema: string; textos: string[]; tabla?: { titulo?: string; columnas: string[]; filas: string[][] }; fuente?: string; acciones: Accion[] }
/** `total` y `termina`: antes y después de priorizar, en minutos. */
export interface Prioridad { orden: string; total: [number, number]; termina: [number, number] }
export interface Contexto extends ResumenWip {
  /** Por qué no hay programa, con el grafo encendido. */ motivo?: string; prioridad?: Prioridad;
  programa?: { makespan: number; cota: number; manda: { station: string; minutos: number }; sinTiempo: number; soloActual?: boolean; critico: { station: string; orden: string; modelo: string; minutos: number }[]; criticoTotal: number; ordenes: string[] };
}
const VISTOS = 10;

export function contextoDe(r: ResumenWip, g?: GrafoWip, prioridad?: Prioridad): Contexto {
  if (!g?.enabled) return { ...r };
  if (g.mode !== 'disjunctive') return { ...r, motivo: g.motivo ?? 'no se pudo calcular.' };
  const por = new Map(g.nodes.map((x) => [x.id, x])), [station, minutos] = mandaDe(g);
  return { ...r, prioridad, programa: { makespan: g.makespan!, cota: Math.max(0, g.metricas?.lowerBound ?? 0), manda: { station, minutos }, sinTiempo: sinTiempoDe(g), ...(g.fuera?.soloActual && { soloActual: true }), criticoTotal: g.criticalPath.length, ordenes: [...new Set(g.nodes.map(ordenDe))].filter(Boolean),
    critico: g.criticalPath.slice(0, VISTOS).map((id) => { const x = por.get(id)!; return { station: x.machineId, orden: ordenDe(x), modelo: x.jobId.slice(ordenDe(x).length + 1), minutos: x.duration ?? 0 }; }) } };
}
export const compararPrioridad = (orden: string, antes: GrafoWip, despues: GrafoWip): Prioridad => ({ orden, total: [antes.makespan!, despues.makespan!], termina: [terminaOrden(antes, orden), terminaOrden(despues, orden)] });

/** Preguntas a la mano, según lo que trae el WIP. */
export function sugerencias(c?: Contexto): string[] {
  if (!c) return ['¿Qué puedes contestar?'];
  const ultima = c.programa?.critico.filter((x) => x.orden).at(-1)?.orden;
  return [...(c.cuello ? [`¿Por qué ${c.cuello.station} es cuello de botella?`] : []), ...(c.programa ? ['Muéstrame el camino crítico'] : []), ...(ultima ? [`¿Qué pasa si priorizo la orden ${ultima}?`] : []),
    ...(c.urgentes ? ['¿Qué piezas llevan más de 100 h?'] : []), ...(c.bloqueadas ? ['¿Dónde hay piezas con falla?'] : []), '¿Cómo va el WIP?'];
}
export const preguntarMl = (pregunta: string, contexto?: Contexto) => post<Respuesta>('/api/ml/chat', { pregunta, contexto });
