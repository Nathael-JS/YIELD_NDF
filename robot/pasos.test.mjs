import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orden, url } from './pasos.mjs';

test('url: solo http y https', () => {
  assert.equal(url('https://sitio.prueba/x'), 'https://sitio.prueba/x');
  assert.equal(url('#/Login', 'http://sitio.prueba/app/'), 'http://sitio.prueba/app/#/Login');
  for (const x of ['javascript:alert(1)', 'file:///etc/passwd', 'ftp://sitio.prueba/']) assert.throws(() => url(x), /http o https/);
  assert.throws(() => url('http://u:p@sitio.prueba/'), /Sin usuario/);
});

test('orden: solo órdenes válidas de la vista en vivo', () => {
  assert.deepEqual(orden({ tipo: 'clic', x: 10.4, y: 700 }), { tipo: 'clic', x: 10, y: 700 });
  assert.equal(orden({ tipo: 'clic', x: 2000, y: 1 }), null);
  assert.equal(orden({ tipo: 'tecla', tecla: 'Control+A' }), null);
  assert.equal(orden({ tipo: 'ir', url: 'file:///etc/passwd' }), null);
  assert.deepEqual(orden({ tipo: 'cred', campo: 'clave' }), { tipo: 'cred', campo: 'clave' });
  assert.equal(orden({ tipo: 'texto', texto: 'x'.repeat(501) }), null);
});
