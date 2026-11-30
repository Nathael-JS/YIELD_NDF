import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movimientos } from './hxh.js';

test('movimientos: solo lo que cambió entre dos cortes', () => {
  const p = (serial, station, at) => ({ serial, model: 'M', mo: 'O', station, at });
  const antes = [p('A', 'FT', '07:00'), p('B', 'FT', '07:10'), p('C', 'VI', '06:00'), p('D', 'ICT', '05:00')];
  const ahora = [p('A', 'FT', '07:00'), p('B', 'FATP_VI', '08:30'), p('C', 'VI', '09:00'), p('E', 'SMT', '09:30')];
  assert.deepEqual(movimientos(antes, ahora).map((m) => [m.serial, m.desde, m.hacia, m.llego]), [
    ['B', 'FT', 'FATP_VI', '08:30'], ['C', 'VI', 'VI', '09:00'], ['E', '', 'SMT', '09:30'], ['D', 'ICT', '', ''],
  ]);
});
