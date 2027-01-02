import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contestar } from './chat.js';
import { validateChat } from './validate.js';

const e = (station, piezas, x = {}) => ({ station, piezas, prom: 9, max: 120, urgentes: 0, bloqueadas: 0, ...x });
const programa = { makespan: 1620, cota: 1620, manda: { station: 'WC', minutos: 1620 }, sinTiempo: 5, critico: [{ station: 'WC', orden: 'MO-1', modelo: 'M', minutos: 60 }, { station: 'WC', orden: 'MO-2', modelo: 'M', minutos: 90 }], criticoTotal: 30, ordenes: ['MO-1', 'MO-2', 'MO-3'] };
const c = { corte: '2026-12-01 14:58:00', enProceso: 50, terminadas: 7, urgentes: 3, bloqueadas: 2, conectados: [2, 5], cuello: { station: 'FT', piezas: 20, pct: 0.4, prom: 9.2, resto: 3 }, estaciones: [e('FT', 20, { urgentes: 3 }), e('ICT', 10, { bloqueadas: 2 }), e('R_FT', 1)] };
const di = (q, x = c) => { const r = contestar(q, x); return [r.tema, r.textos.join(' '), r]; };

test('asistente: cada pregunta se contesta con los números del resumen y su fuente', () => {
  const [t, x, r] = di('¿Por qué FT es cuello de botella?'); assert.equal(t, 'cuello'); assert.match(x, /FT junta 20 piezas, el 40 %.*Esperan 9 h en promedio; en el resto de la línea, 3 h/); assert.equal(r.fuente, 'Reporte WIP, corte 2026-12-01 14:58');
  assert.match(di('¿Por qué ICT es cuello?')[1], /ICT no es el cuello de botella ahora: lo es FT\. ICT tiene 10 piezas/);
  assert.match(di('why is FT the bottleneck', { ...c, cuello: undefined })[1], /Ninguna estación es cuello/);
  const v = di('¿Qué piezas llevan más de 100 h?'); assert.match(v[1], /^3 piezas con más de 100 h/); assert.deepEqual(v[2].tabla.filas, [['FT', '3', '120 h']]);
  assert.deepEqual(di('¿Dónde hay piezas con falla?')[2].tabla.filas, [['ICT', '2', '120 h']]);
  assert.match(di('¿Cómo va el WIP?')[1], /50 piezas en proceso y 7 terminadas.*2 de 5 ensambles/);
  assert.match(di('¿Qué hay en R_FT?')[1], /^R_FT tiene 1 pieza/); // no se confunde con FT
  for (const q of ['¿Cuántas piezas hay en FT?', '¿Qué piezas viejas hay en FT?', '¿Hay fallas en FT.']) assert.match(di(q)[1], /^FT tiene 20 piezas/, q); // de la estación, no del total
  assert.equal(di('¿Qué clima hace?')[0], 'otro'); assert.equal(di('hola', null)[0], 'sin-wip');
});

test('asistente: el programa y la prioridad; una acción se propone, no se ejecuta', () => {
  assert.match(di('Muéstrame el camino crítico')[1], /apagado en el servidor/);
  assert.match(di('camino critico', { ...c, motivo: 'Corte no encontrado' })[1], /No hay programa: Corte no encontrado/);
  const con = { ...c, programa }, [, x, r] = di('Muéstrame el camino crítico', con);
  assert.match(x, /tarda 27 h en terminar.*WC fija el total.*no lo baja.*5 piezas sin tiempo/); assert.match(r.tabla.titulo, /2 de 30 lotes/); assert.deepEqual(r.tabla.filas[1], ['WC', 'MO-2', 'M', '1.5 h']);
  assert.match(di('camino critico', { ...con, programa: { ...programa, makespan: programa.cota + 60, soloActual: true } })[1], /WC es la que más trabajo pendiente tiene.*solo cuenta la estación/);
  const p = di('¿Qué pasa si priorizo la orden mo-3?', con)[2]; assert.deepEqual(p.acciones, [{ tipo: 'priorizar', label: 'Calcular con MO-3 primero', orden: 'MO-3' }]);
  assert.match(di('prioriza MO-9', con)[1], /Escribe la orden/); // no existe en el programa
  const ya = { ...con, prioridad: { orden: 'MO-3', total: [1620, 1620], termina: [600, 120] } };
  assert.match(di('¿Qué pasa si priorizo la orden MO-3?', ya)[1], /MO-3 termina en 2 h; antes, en 10 h\. El total sigue en 27 h/);
  const raro = { ...con, programa: { ...programa, ordenes: ['MO 1', 'MO 1 (B)'] }, prioridad: { ...ya.prioridad, orden: 'MO 1 (B)' } };
  assert.match(di('¿Qué pasa si priorizo la orden MO 1 (B)?', raro)[1], /MO 1 \(B\) termina en 2 h/);
  assert.match(di('¿Qué pasa si priorizo la orden MO-1?', ya)[1], /Puedo volver a calcular/); // el resultado de otra orden no se usa
});

test('validateChat: deja pasar solo lo conocido y rechaza lo que no cuadra', () => {
  assert.deepEqual(validateChat({ pregunta: 'x' }), { pregunta: 'x' });
  const ok = validateChat({ pregunta: 'x', contexto: { ...c, programa, seriales: ['S1'] } }); assert.equal(ok.error, undefined); assert.equal('seriales' in ok.contexto, false);
  assert.equal(validateChat({ pregunta: 'x', contexto: { ...c, programa: { ...programa, critico: [{ ...programa.critico[0], orden: '' }] } } }).error, undefined); // pieza sin orden
  for (const b of [{}, { pregunta: ' ' }, { pregunta: 'x'.repeat(301) }, ...[{}, [], 'x', { ...c, enProceso: '5' }, { ...c, corte: 1 }, { ...c, estaciones: [null] }, { ...c, estaciones: [{ station: 'FT' }] }, { ...c, cuello: null }, { ...c, conectados: [1] },
    { ...c, programa: null }, { ...c, programa: { ...programa, ordenes: [1] } }, { ...c, programa: { ...programa, manda: null } }, { ...c, prioridad: { orden: 'A' } }].map((contexto) => ({ pregunta: 'x', contexto }))]) assert.ok(validateChat(b).error, JSON.stringify(b).slice(0, 90));
});
