import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { encabezados, tipo } from './vista.mjs';

test('tipo de columna por muestra', () => {
  assert.equal(tipo(['1', '2.5', '']), 'número');
  assert.equal(tipo(['2026-12-18', '2026-12-19 08:00']), 'fecha');
  assert.equal(tipo(['DEMO', '1']), 'texto');
  assert.equal(tipo(['', null]), 'vacía');
});

test('CSV y JSON: columnas, filas y tipos, sin valores', async () => {
  const d = await mkdtemp(join(tmpdir(), 'vista-'));
  try {
    await writeFile(join(d, 'a.csv'), '\ufeffSERIAL;CANTIDAD;FECHA\nDEMO1;3;2026-12-18\nDEMO2;4;2026-12-19\n\n');
    const c = await encabezados(join(d, 'a.csv'));
    assert.deepEqual(c, { filas: 2, columnas: [{ nombre: 'SERIAL', tipo: 'texto' }, { nombre: 'CANTIDAD', tipo: 'número' }, { nombre: 'FECHA', tipo: 'fecha' }] });
    assert.ok(!JSON.stringify(c).includes('DEMO1'));
    await writeFile(join(d, 'b.json'), JSON.stringify([{ a: 1, b: 'x' }, { a: 2, b: 'y' }]));
    assert.deepEqual(await encabezados(join(d, 'b.json')), { filas: 2, columnas: [{ nombre: 'a', tipo: 'número' }, { nombre: 'b', tipo: 'texto' }] });
    assert.equal(await encabezados(join(d, 'c.pdf')), null);
  } finally { await rm(d, { recursive: true }); }
});
