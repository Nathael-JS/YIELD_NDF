import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destino } from './mapa.mjs';

test('destino: solo rutas dentro del sitio', () => {
  const base = 'http://sitio.prueba:8080/app/';
  assert.equal(destino('#/Login', base), 'http://sitio.prueba:8080/app/#/Login');
  assert.equal(destino('', base), base);
  assert.equal(destino('/otra', base), 'http://sitio.prueba:8080/otra');
  for (const r of ['http://otro.prueba/', '//otro.prueba/x', 'javascript:alert(1)', 'http://sitio.prueba:9090/']) assert.throws(() => destino(r, base), /sale del sitio/);
});
