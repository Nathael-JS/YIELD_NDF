import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enRango, toca } from './horario.mjs';

const a = (hhmm) => new Date(`2026-12-18T${hhmm}:00`);

test('rango normal y rango que cruza la medianoche', () => {
  assert.equal(enRango('08:00', '17:00', a('08:00')), true);
  assert.equal(enRango('08:00', '17:00', a('17:01')), false);
  assert.equal(enRango('22:00', '06:00', a('23:30')), true);
  assert.equal(enRango('22:00', '06:00', a('05:59')), true);
  assert.equal(enRango('22:00', '06:00', a('12:00')), false);
});

test('toca: en rango y pasado el intervalo, o pedida después de la última', () => {
  const t = { desde: '08:00', hasta: '17:00', cada_min: 60 };
  assert.equal(toca({ ...t, ultima: null }, a('09:00')), true);
  assert.equal(toca({ ...t, ultima: a('08:30').toISOString() }, a('09:00')), false);
  assert.equal(toca({ ...t, ultima: a('08:00').toISOString() }, a('09:00')), true);
  assert.equal(toca({ ...t, ultima: null }, a('20:00')), false);
  assert.equal(toca({ ...t, ultima: a('19:00').toISOString(), pedida: a('19:30').toISOString() }, a('20:00')), true);
  assert.equal(toca({ ...t, ultima: a('19:40').toISOString(), pedida: a('19:30').toISOString() }, a('20:00')), false);
});
