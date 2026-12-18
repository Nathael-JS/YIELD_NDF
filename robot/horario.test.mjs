import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enRango, motivo, proxima, toca } from './horario.mjs';

// 2026-12-18 es viernes; en UTC para que la prueba no dependa de la zona del equipo
const a = (hhmm, dia = '18') => new Date(`2026-12-${dia}T${hhmm}:00Z`);
const Z = 'UTC', TODOS = [1, 2, 3, 4, 5, 6, 7];

test('rango normal y rango que cruza la medianoche', () => {
  assert.equal(enRango('08:00', '17:00', a('08:00'), Z, TODOS), true);
  assert.equal(enRango('08:00', '17:00', a('17:01'), Z, TODOS), false);
  assert.equal(enRango('22:00', '06:00', a('23:30'), Z, TODOS), true);
  assert.equal(enRango('22:00', '06:00', a('05:59'), Z, TODOS), true);
  assert.equal(enRango('22:00', '06:00', a('12:00'), Z, TODOS), false);
});

test('días de la semana y zona horaria', () => {
  assert.equal(enRango('08:00', '17:00', a('09:00'), Z, [1, 2, 3, 4, 5]), true); // viernes
  assert.equal(enRango('08:00', '17:00', a('09:00', '19'), Z, [1, 2, 3, 4, 5]), false); // sábado
  // el turno de noche del viernes sigue el sábado de madrugada
  assert.equal(enRango('22:00', '06:00', a('03:00', '19'), Z, [5]), true);
  // 15:00 UTC = 09:00 en Ciudad de México (UTC-6)
  assert.equal(enRango('08:00', '10:00', a('15:00'), 'America/Mexico_City', TODOS), true);
  assert.equal(enRango('08:00', '10:00', a('09:00'), 'America/Mexico_City', TODOS), false);
});

test('toca: en rango y pasado el intervalo, o pedida después de la última', () => {
  const t = { desde: '08:00', hasta: '17:00', cada_min: 60, zona: Z, dias: TODOS, activa: true };
  assert.equal(toca({ ...t, ultima: null }, a('09:00')), true);
  assert.equal(toca({ ...t, ultima: a('08:30').toISOString() }, a('09:00')), false);
  assert.equal(toca({ ...t, ultima: a('08:00').toISOString() }, a('09:00')), true);
  assert.equal(toca({ ...t, ultima: null }, a('20:00')), false);
  assert.equal(toca({ ...t, activa: false, ultima: null }, a('09:00')), false);
  assert.equal(toca({ ...t, ultima: a('19:00').toISOString(), pedida: a('19:30').toISOString() }, a('20:00')), true);
  assert.equal(toca({ ...t, ultima: a('19:40').toISOString(), pedida: a('19:30').toISOString() }, a('20:00')), false);
});

test('próxima corrida y motivo', () => {
  const t = { desde: '08:00', hasta: '17:00', cada_min: 60, zona: Z, dias: [1, 2, 3, 4, 5], activa: true };
  assert.equal(proxima({ ...t, ultima: a('09:00').toISOString() }, a('09:10')).toISOString(), a('10:00').toISOString());
  assert.equal(proxima({ ...t, ultima: null }, a('18:00')).toISOString(), a('08:00', '21').toISOString()); // viernes tarde → lunes
  assert.equal(proxima({ ...t, activa: false }, a('09:00')), null);
  assert.equal(motivo(t, a('09:00')), '');
  assert.equal(motivo(t, a('18:00')), 'fuera de horario');
  assert.equal(motivo(t, a('09:00', '19')), 'día no permitido');
  assert.equal(motivo({ ...t, activa: false }, a('09:00')), 'pausada');
});
