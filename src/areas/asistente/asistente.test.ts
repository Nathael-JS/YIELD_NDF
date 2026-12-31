import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import type { GrafoWip } from '../../api/graphClient.ts';
import { compararPrioridad, contextoDe, sugerencias } from './contexto.ts';

const nada = () => {}, r = { corte: '2026-12-01 14:58', enProceso: 50, terminadas: 7, urgentes: 0, bloqueadas: 0, estaciones: [] };
const g: GrafoWip = { enabled: true, mode: 'disjunctive', nodes: [['a', 'MO-1|M', 60], ['b', 'MO-2|N', 90]].map(([id, jobId, duration]) => ({ id, jobId, operationId: 'FT', machineId: 'FT', duration }) as GrafoWip['nodes'][number]), arcs: [['a', 'b']], order: ['a', 'b'], makespan: 150, criticalPath: ['a', 'b'], fuera: { noLinea: 0, sinTiempo: { X: 4 }, sinOrden: 0 }, metricas: { lowerBound: 150 } };

test('contexto: el resumen con el programa, y las sugerencias salen de lo que hay', () => {
  assert.deepEqual(sugerencias(undefined), ['¿Qué puedes contestar?']); assert.deepEqual(sugerencias(contextoDe(r)), ['¿Cómo va el WIP?']);
  const c = contextoDe({ ...r, urgentes: 1, cuello: { station: 'FT', piezas: 20, pct: 0.5, prom: 9, resto: 1 } }, g);
  assert.deepEqual(c.programa, { makespan: 150, cota: 150, manda: { station: 'FT', minutos: 150 }, sinTiempo: 4, criticoTotal: 2, ordenes: ['MO-1', 'MO-2'], critico: [{ station: 'FT', orden: 'MO-1', modelo: 'M', minutos: 60 }, { station: 'FT', orden: 'MO-2', modelo: 'N', minutos: 90 }] });
  assert.deepEqual(sugerencias(c), ['¿Por qué FT es cuello de botella?', 'Muéstrame el camino crítico', '¿Qué pasa si priorizo la orden MO-2?', '¿Qué piezas llevan más de 100 h?', '¿Cómo va el WIP?']);
  assert.deepEqual(contextoDe(r, { ...g, nodes: [{ ...g.nodes[0], jobId: '|M' }, g.nodes[1]] }).programa!.ordenes, ['MO-2']);
  assert.equal(contextoDe(r, { ...g, enabled: false }).programa, undefined); assert.equal(contextoDe(r, { ...g, mode: 'legacy', motivo: 'sin tiempos' }).motivo, 'sin tiempos');
  assert.deepEqual(compararPrioridad('MO-2', g, { ...g, arcs: [['b', 'a']], order: ['b', 'a'] }), { orden: 'MO-2', total: [150, 150], termina: [150, 90] });
});

test('MlAssistantPanel: respuesta con tabla, fuente y acción; ocupado no deja pulsar', async () => {
  const { MlAssistantPanel: P } = (await runnerImport<typeof import('./MlAssistantPanel.tsx')>('./src/areas/asistente/MlAssistantPanel.tsx', { configFile: false, logLevel: 'error' })).module;
  const pinta = (x: object) => renderToStaticMarkup(h(P, { mensajes: [], chips: ['¿Cómo va el WIP?'], ocupado: false, onPreguntar: nada, onAccion: nada, onCerrar: nada, ...x }));
  const vacio = pinta({}); assert.match(vacio, /elige una sugerencia/); assert.match(vacio, /app-ml-chip">¿Cómo va el WIP\?/); assert.match(vacio, /aria-label="Asistente de WIP"/);
  const mensajes = [{ id: 1, mio: true, texto: 'camino' }, { id: 2, mio: false, r: { tema: 'programa', textos: ['Tarda 27 h'], tabla: { titulo: 'Camino crítico', columnas: ['Estación'], filas: [['FT']] }, fuente: 'Reporte WIP', acciones: [{ tipo: 'priorizar', label: 'Calcular con MO-1 primero', orden: 'MO-1' }] } }];
  const con = pinta({ mensajes }); for (const x of [/is-mio.*camino/s, /Tarda 27 h/, /<caption>Camino crítico/, /<td[^>]*>FT/, /Fuente: Reporte WIP/, /<button[^>]*>Calcular con MO-1 primero/]) assert.match(con, x);
  const ocupado = pinta({ mensajes, ocupado: true }); assert.match(ocupado, /<button[^>]*disabled[^>]*>Calcular con MO-1/); assert.match(ocupado, /Calculando/); assert.match(ocupado, /app-ml-chip" disabled/);
});
