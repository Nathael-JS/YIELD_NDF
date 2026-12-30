import assert from 'node:assert/strict';
import test from 'node:test';
import { clavesDe, ordenadas, similitud, type Conexion } from './conexiones.ts';

test('clavesDe: solo las tres columnas elegidas, sin repetir ni filas vacías', () => {
  const rows = [['S1', 'M', 'privado', 7], ['S1', 'M', 'otro', 7], ['', '', 'x', null], ['x'.repeat(81), 'M', '', 7]];
  assert.deepEqual(clavesDe(['SN', 'MODEL', 'CLIENTE', 'MO'], rows, ['SN', 'MODEL', 'MO']), [['S1', 'M', '7'], ['', 'M', '7']]);
  assert.deepEqual(clavesDe(['SN'], [['S1']], ['', '', '']), []);
});

test('similitud: por serial; sin él, por orden y luego por modelo', () => {
  const c = (clave: string, seriales: number | null, ordenes: number | null, modelos: number | null): Conexion => ({ clave, nombre: clave, area: 'wip', seriales, ordenes, modelos, dif_modelo: 0, dif_orden: 0 });
  const r = { archivo: 'a', seriales: 10, ordenes: 4, modelos: 2, con: [c('TCQS', null, 2, 2), c('WIP', 8, 4, 2), c('QC', 0, 0, 1), c('Y', 0, 0, 0), c('X', null, null, null)] };
  assert.deepEqual(ordenadas(r).map((x) => [x.clave, x.s?.por, x.s?.pct]), [['WIP', 'seriales', 80], ['TCQS', 'ordenes', 50], ['QC', 'modelos', 50], ['Y', 'seriales', 0], // sin seriales en común no es «sin conexión»
     ['X', undefined, undefined]]);
  assert.deepEqual(similitud({ ...r, seriales: 0, ordenes: 0 }, r.con[2]), { por: 'modelos', pct: 50 });
});
