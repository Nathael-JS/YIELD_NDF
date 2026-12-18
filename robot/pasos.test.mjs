import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ejecutar, limpiar, orden, url } from './pasos.mjs';

test('url: solo http y https', () => {
  assert.equal(url('https://sitio.prueba/x'), 'https://sitio.prueba/x');
  assert.equal(url('#/Login', 'http://sitio.prueba/app/'), 'http://sitio.prueba/app/#/Login');
  for (const x of ['javascript:alert(1)', 'file:///etc/passwd', 'ftp://sitio.prueba/']) assert.throws(() => url(x), /http o https/);
  assert.throws(() => url('http://u:p@sitio.prueba/'), /Sin usuario/);
});

test('limpiar: valida acción, selector, largo e ir', () => {
  assert.deepEqual(limpiar([{ accion: 'clic', selector: ' #ok ' }]), [{ accion: 'clic', selector: '#ok', valor: '' }]);
  assert.throws(() => limpiar([{ accion: 'borrar' }]), /acción inválida/);
  assert.throws(() => limpiar([{ accion: 'clic' }]), /falta el selector/);
  assert.throws(() => limpiar([{ accion: 'ir', valor: 'javascript:x' }]), /http o https/);
  assert.throws(() => limpiar(Array(41).fill({ accion: 'ir', valor: 'http://a' })), /40/);
});

test('ejecutar: llena usuario y clave del contexto y sube el archivo más nuevo', async () => {
  const d = await mkdtemp(join(tmpdir(), 'pasos-')), hechos = [];
  try {
    await writeFile(join(d, 'viejo.csv'), 'a'); await new Promise((r) => setTimeout(r, 20)); await writeFile(join(d, 'nuevo.csv'), 'b');
    const page = { locator: (s) => ({ first: () => ({ fill: async (v) => hechos.push([s, v]), setInputFiles: async (f) => hechos.push([s, f]) }) }) };
    const f = await ejecutar(page, [{ accion: 'usuario', selector: '#u' }, { accion: 'clave', selector: '#c' }, { accion: 'subir', selector: '#f', valor: '' }], { usuario: 'usuario.prueba', clave: 'x', dir: d });
    assert.deepEqual(hechos, [['#u', 'usuario.prueba'], ['#c', 'x'], ['#f', join(d, 'nuevo.csv')]]);
    assert.equal(f, join(d, 'nuevo.csv'));
  } finally { await rm(d, { recursive: true }); }
});

test('orden: solo órdenes válidas de la vista en vivo', () => {
  assert.deepEqual(orden({ tipo: 'clic', x: 10.4, y: 700 }), { tipo: 'clic', x: 10, y: 700 });
  assert.equal(orden({ tipo: 'clic', x: 2000, y: 1 }), null);
  assert.equal(orden({ tipo: 'tecla', tecla: 'Control+A' }), null);
  assert.equal(orden({ tipo: 'ir', url: 'file:///etc/passwd' }), null);
  assert.deepEqual(orden({ tipo: 'cred', campo: 'clave' }), { tipo: 'cred', campo: 'clave' });
  assert.equal(orden({ tipo: 'texto', texto: 'x'.repeat(501) }), null);
  assert.throws(() => limpiar([{ accion: 'tecla', valor: 'F12' }]), /tecla inválida/);
});
