import { test } from 'node:test';
import assert from 'node:assert/strict';
test('parseFile lee CSV como texto y conserva ceros a la izquierda', async () => {
  const { parseFile } = await import('./files.ts');
  const r = await parseFile(new File(['Serial,,Result\n00123,FT,PASS\n'], 'tcqs.csv'));
  assert.deepEqual(r.headers, ['Serial', 'Columna 2', 'Result']);
  assert.deepEqual(r.rows, [['00123', 'FT', 'PASS']]);
  await assert.rejects(parseFile(new File(['x'], 'a.pdf')), /Formato no soportado/);
  await assert.rejects(parseFile(new File([''], 'a.csv')), /no tiene filas/);
});

test('mergeParsed: columnas por nombre (en otro orden o faltantes) y filas una tras otra', async () => {
  const { mergeParsed } = await import('./files.ts');
  const m = mergeParsed([{ headers: ['DN_NO', 'SO'], rows: [['1', 'a']] }, { headers: ['SO', 'DN_NO', 'X'], rows: [['b', '2', 'x']] }]);
  assert.deepEqual(m, { headers: ['DN_NO', 'SO', 'X'], rows: [['1', 'a', null], ['2', 'b', 'x']] });
});

test('CSV en ML: una sola hoja y la carga respeta el renglón de encabezado que encontró', async () => {
  const { leerHojas, parseFile } = await import('./files.ts');
  const f = new File(['Reporte X\nSerial,Station\n00123,FT\n'], 'datos.csv');
  assert.deepEqual(await leerHojas(f), [{ nombre: 'CSV', filas: [['Reporte X'], ['Serial', 'Station'], ['00123', 'FT']] }]);
  assert.deepEqual((await parseFile(f, { hoja: 'CSV', fila: 1 })).rows, [['00123', 'FT']]);
});

test('.xls del MES (tabla HTML): una hoja, celdas como texto; el .xls binario avisa', async () => {
  const { leerHojas, parseFile } = await import('./files.ts');
  const f = new File([`<table border='2'><tr bgcolor='#418BCA'><th data-v-1="">MO</th><th>MO QTY</th></tr><tr><td>00123</td><td>5&nbsp;</td></tr><tr><td>A&amp;B</td><td></td></tr></table>`], 'export.xls');
  assert.deepEqual(await leerHojas(f), [{ nombre: 'XLS', filas: [['MO', 'MO QTY'], ['00123', '5'], ['A&B', '']] }]);
  assert.deepEqual((await parseFile(f)).rows, [['00123', '5'], ['A&B', '']]);
  await assert.rejects(parseFile(new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])], 'viejo.xls')), /97-2003/);
  const largo = new File([`<head><style>${'x'.repeat(3000)}</style></head><table><tr><td>DESCRIPCI&#211;N</td><td>&#x41;</td></tr></table>`], 'largo.xls');
  assert.deepEqual((await leerHojas(largo))[0].filas, [['DESCRIPCIÓN', 'A']]);
});
