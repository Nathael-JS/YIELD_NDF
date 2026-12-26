import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarCambios, cruceRep, movimientos, termina } from './hxh.js';
import { cambiosWip, terminaArmado } from '../src/lib/wip.ts';

test('movimientos: solo lo que cambió entre dos cortes', () => {
  const p = (serial, station, at) => ({ serial, model: 'M', mo: 'O', station, at });
  const antes = [p('A', 'FT', '07:00'), p('B', 'FT', '07:10'), p('C', 'VI', '06:00'), p('D', 'ICT', '05:00')];
  const ahora = [p('A', 'FT', '07:00'), p('B', 'FATP_VI', '08:30'), p('C', 'VI', '09:00'), p('E', 'SMT', '09:30')];
  assert.deepEqual(movimientos(antes, ahora).map((m) => [m.serial, m.desde, m.hacia, m.llego]), [
    ['B', 'FT', 'FATP_VI', '08:30'], ['C', 'VI', 'VI', '09:00'], ['E', '', 'SMT', '09:30'], ['D', 'ICT', '', ''],
  ]);
});

test('Actualizar: solo lo que cambió y el servidor arma el corte completo', () => {
  const p = (serial, station, at, hours, extra = {}) => ({ serial, model: 'M', mo: 'O1', station, prev: '', at, hours, blocked: false, ...extra });
  const antes = { corte: '2026-01-01 08:00', detalle: [p('DEMO1', 'A', '2026-01-01 07:00', 1), p('DEMO2', 'A', '2026-01-01 06:00', 2), p('DEMO3', 'B', '2026-01-01 07:30', 0.5)], fin: [] };
  const ahora = { corte: '2026-01-01 10:00', detalle: [p('DEMO1', 'A', '2026-01-01 07:00', 3), p('DEMO2', 'B', '2026-01-01 09:00', 1), p('DEMO4', 'A', '2026-01-01 09:30', 0.5)], fin: [p('DEMO3', 'PACK', '2026-01-01 09:45', 0.3)] };
  const c = cambiosWip(antes, ahora);
  assert.deepEqual(c.detalle.map((x) => x.serial), ['DEMO2', 'DEMO4']); // DEMO1 solo cambió su tiempo
  assert.deepEqual(c.fin.map((x) => x.serial), ['DEMO3']);
  assert.deepEqual(c.quitar, []);
  const r = aplicarCambios(antes, { corte: ahora.corte, ...c }, c.quitar);
  const orden = (xs) => [...xs].sort((a, b) => a.serial.localeCompare(b.serial));
  assert.deepEqual(orden(r.detalle), orden(ahora.detalle));
  assert.deepEqual(r.fin, ahora.fin);
  // el que salió del reporte se quita
  const sin = cambiosWip(ahora, { detalle: ahora.detalle.slice(1), fin: ahora.fin });
  assert.deepEqual(sin.quitar, ['DEMO1']);
  assert.equal(aplicarCambios({ ...ahora }, { corte: ahora.corte, detalle: [], fin: [] }, sin.quitar).detalle.length, 2);
});

test('terminadas: solo el armado (WC_KIT_PRESSURE → STOCKIN), sin paradas ni retenidas', () => {
  const t = (desde, hacia) => termina({ desde, hacia });
  assert.equal(t('WC_KIT_PRESSURE', 'STOCKIN'), true);
  assert.equal(t('R_WC_KIT_PRESSURE', 'STOCKIN'), true);
  assert.equal(t('VI', 'STOCKIN'), false); // parada antes de otra línea (cambio de serial)
  assert.equal(t('STOCKIN-KANBAN_IN', 'STOCKIN-KANBAN_OUT'), false); // pase a CTO / CUST
  assert.equal(t('WC_KIT_PRESSURE', 'HOLD-STOCKIN'), false);
  assert.equal(t('', 'STOCKIN'), false); // serial nuevo: no es avance
  // la app (Dashboard, reporte descargable) usa la misma regla que el servidor
  for (const [d, h] of [['WC_KIT_PRESSURE', 'STOCKIN'], ['R_WC_KIT_PRESSURE', 'STOCKIN'], ['VI', 'STOCKIN'], ['STOCKIN-KANBAN_IN', 'STOCKIN-KANBAN_OUT'], ['WC_KIT_PRESSURE', 'HOLD-STOCKIN'], ['WC_KIT_PRESSURE', 'SHIP']]) assert.equal(terminaArmado(d, h), t(d, h), `${d} → ${h}`);
});

test('cruceRep: entradas y salidas de reparación; pasar de una reparación a otra, o quedar retenida ahí, no cuenta', () => {
  const c = (desde, hacia) => cruceRep({ desde, hacia });
  assert.deepEqual([c('FT', 'R_FT'), c('FT', 'B28M'), c('R_FT', 'FT'), c('REPAIR', 'VI')], [1, 1, -1, -1]);
  assert.deepEqual([c('R_FT', 'B30M'), c('R_FT', 'HOLD-R_FT'), c('FT', 'VI'), c('', 'R_FT'), c('R_FT', '')], [0, 0, 0, 0, 0]);
});
