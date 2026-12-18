import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cifrar, descifrar, llave } from './cifra.js';

const k = llave(randomBytes(32).toString('base64'));

test('cifra y descifra; cada vez con otro iv', () => {
  const a = cifrar('clave-de-prueba', k), b = cifrar('clave-de-prueba', k);
  assert.notEqual(a, b);
  assert.ok(!a.includes('clave-de-prueba'));
  assert.equal(descifrar(a, k), 'clave-de-prueba');
});

test('un cambio al texto cifrado o otra llave fallan', () => {
  const [iv, tag, datos] = cifrar('clave-de-prueba', k).split('.');
  const otro = Buffer.from(datos, 'base64'); otro[0] ^= 1;
  assert.throws(() => descifrar([iv, tag, otro.toString('base64')].join('.'), k));
  assert.throws(() => descifrar(cifrar('x', k), llave(randomBytes(32).toString('base64'))));
});

test('la llave debe ser de 32 bytes', () => {
  assert.throws(() => llave(''), /32 bytes/);
  assert.throws(() => llave(randomBytes(16).toString('base64')), /32 bytes/);
});
