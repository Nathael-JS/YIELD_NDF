import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horaReal, validate, validateCorte, validateEventos, validateFamilia, validateReparaciones, validateSub, validateTotal, validateVinc, validateVinculos } from './validate.js';

const fila = { fecha: '2026-11-05', modelo: 'SA029400', estacion: 'FT', entradas: 5, primer_pase: 4, primera_falla: 1, segundo_pase: 1 };

test('validate acepta un resumen correcto y rechaza lo demás', () => {
  const ok = { archivo: 'tcqs.csv', sesion: 's1', usuario: 'Usuario de prueba' };
  assert.deepEqual(validate({ ...ok, filas: [fila] }).filas, [fila]);
  assert.match(validate(null).error, /Se esperaba/);
  assert.match(validate({ ...ok, filas: [] }).error, /Entre 1/);
  assert.match(validate({ ...ok, filas: [{ ...fila, fecha: '2026-13-45' }] }).error, /Fila 1/);
  assert.match(validate({ ...ok, filas: [{ ...fila, entradas: -1 }] }).error, /Fila 1/);
  assert.match(validate({ ...ok, filas: [{ ...fila, modelo: "x'; drop table yield_resumen;--".repeat(4) }] }).error, /Fila 1/);
  assert.match(validate({ ...ok, filas: [{ ...fila, entradas: 9 }] }).error, /Fila 1/); // entradas ≠ 1er pase + 1ra falla
  // congruencia: opcional, objeto chico
  assert.equal(validate({ ...ok, filas: [fila] }).congruencia, null);
  assert.deepEqual(validate({ ...ok, filas: [fila], congruencia: { filas: 1 } }).congruencia, { filas: 1 });
  assert.match(validate({ ...ok, filas: [fila], congruencia: [1] }).error, /Congruencia/);
  assert.match(validate({ ...ok, filas: [fila], congruencia: { x: 'a'.repeat(17000) } }).error, /Congruencia/);
});

test('validateCorte: corte AAAA-MM-DD HH:MM, enteros, resumen acotado y sin campos extra', async () => {
  const { validateCorte } = await import('./validate.js');
  const ok = { archivo: ' wip.xlsx ', corte: '2026-11-26 10:15:00', piezas: 3, terminadas: 1, resumen: [{ estacion: 'TEST', modelo: 'M1', piezas: 3, bloqueadas: 0, horas: 2.5, max: 4, serial: 'x' }] };
  const v = validateCorte(ok);
  assert.deepEqual([v.archivo, v.resumen[0].serial, v.resumen[0].horas], ['wip.xlsx', undefined, 2.5]);
  assert.ok(validateCorte({ ...ok, corte: 'ayer' }).error);
  assert.ok(validateCorte({ ...ok, piezas: -1 }).error);
  assert.ok(validateCorte({ ...ok, resumen: [{ estacion: 'T', piezas: 1, bloqueadas: 0, horas: NaN, max: 0 }] }).error);
  assert.ok(validateCorte({ ...ok, archivo: '' }).error);
  const d = validateCorte({ ...ok, detalle: [{ serial: 'S1', model: 'M', mo: 'O', station: 'TEST', prev: 'ASSY', at: '2026-11-27 10:00:00', hours: 2.3, blocked: true, x: 1 }] });
  assert.deepEqual(d.detalle, [{ serial: 'S1', model: 'M', mo: 'O', station: 'TEST', prev: 'ASSY', at: '2026-11-27 10:00:00', hours: 2.3, blocked: true }]);
  assert.deepEqual(validateCorte(ok).detalle, []);
  assert.ok(validateCorte({ ...ok, detalle: [{ serial: '', hours: 1 }] }).error);
  // terminadas: misma forma que el detalle; el tope de 50,000 es entre las dos
  const f = validateCorte({ ...ok, fin: [{ serial: 'S9', model: 'M', mo: 'O', station: 'STOCKIN', at: '2026-11-27 09:00:00', hours: 1 }] });
  assert.deepEqual(f.fin, [{ serial: 'S9', model: 'M', mo: 'O', station: 'STOCKIN', prev: '', at: '2026-11-27 09:00:00', hours: 1, blocked: false }]);
  assert.deepEqual(validateCorte(ok).fin, []);
  assert.ok(validateCorte({ ...ok, fin: [{ serial: 'S9' }] }).error);
  const muchas = Array.from({ length: 25001 }, (_, i) => ({ serial: `S${i}`, hours: 0 }));
  assert.match(validateCorte({ ...ok, detalle: muchas, fin: muchas }).error, /50,000/);
});

test('validateRuta: estaciones únicas, retornos desde una reparación y saltos dentro de la línea', async () => {
  const { validateRuta } = await import('./validate.js');
  const ok = { model: ' SA1 ', estaciones: [{ station: 'A', rep: true }, { station: 'B' }, { station: 'C', x: 1 }], retornos: [['R_A', 'C']], saltos: [['A', 'C']] };
  assert.deepEqual(validateRuta(ok), { model: 'SA1', estaciones: [{ station: 'A', rep: true }, { station: 'B', rep: false }, { station: 'C', rep: false }], retornos: [['R_A', 'C']], saltos: [['A', 'C']] });
  assert.deepEqual(validateRuta({ ...ok, modelos: ['M1', 'M1', 'M2'] }).modelos, ['M1', 'M2']);
  for (const modelos of [[], 'M1', ['M 1'], [''], [1]]) assert.ok(validateRuta({ ...ok, modelos }).error);
  assert.ok(validateRuta({ ...ok, model: '' }).error);
  assert.ok(validateRuta({ ...ok, estaciones: [{ station: 'A' }, { station: 'A' }] }).error);
  assert.ok(validateRuta({ ...ok, estaciones: [{ station: 'R_A' }] }).error);
  assert.ok(validateRuta({ ...ok, estaciones: [{ station: 'A B' }] }).error);
  assert.ok(validateRuta({ ...ok, retornos: [['A', 'C']] }).error); // un retorno sale de una reparación
  assert.ok(validateRuta({ ...ok, saltos: [['A', 'Z']] }).error); // Z no está en la línea
  assert.ok(validateRuta({ ...ok, saltos: [['R_A', 'C']] }).error);
});

test('validateFeedback: tipo, texto y adjuntos revisados por sus bytes', async () => {
  const { validateFeedback } = await import('./validate.js');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64'), xlsx = Buffer.from([0x50, 0x4b, 3, 4, 9]).toString('base64');
  const ok = validateFeedback({ tipo: 'fallo', texto: ' No abre ', archivos: [{ nombre: 'a.png', datos: png }, { nombre: 'b.xlsx', datos: xlsx }] });
  assert.equal(ok.texto, 'No abre'); assert.deepEqual(ok.archivos.map((a) => a.tipo), ['image/png', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
  assert.match(validateFeedback({ tipo: 'fallo', texto: 'x', archivos: [{ nombre: 'a.png', datos: xlsx }] }).error, /no es un PNG/);
  const macro = Buffer.concat([Buffer.from(xlsx, 'base64'), Buffer.from('xl/vbaProject.bin')]).toString('base64'), viejo = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.from('_VBA_PROJECT', 'utf16le')]).toString('base64');
  for (const a of [{ nombre: 'b.xlsx', datos: macro }, { nombre: 'b.xls', datos: viejo }]) assert.match(validateFeedback({ tipo: 'fallo', texto: 'x', archivos: [a] }).error, /macros/);
  assert.match(validateFeedback({ tipo: 'fallo', texto: 'x', archivos: [{ nombre: 'a.exe', datos: png }] }).error, /solo imágenes/);
  assert.ok(validateFeedback({ tipo: 'otro', texto: 'x' }).error);
  assert.ok(validateFeedback({ tipo: 'feedback', texto: '  ' }).error);
});

test('validateReparaciones acepta el QC y rechaza horas inválidas o repetidas', () => {
  const r = { prueba: '2026-12-01 08:00:00', reparada: '2026-12-02 08:00:00', serial: 'DEMO0001', modelo: 'DEMO-A', mo: 'MO1', estacion: 'ICT', tester: 'ICT-DEMO-01', linea: 'L1',
    codigo: 'T1', descripcion: 'demo open', rc: 'RC01', rcDesc: 'Dañado', refdes: 'R101', pn: 'RES000001' };
  assert.equal(validateReparaciones({ archivo: 'qc.csv', filas: [r, { ...r, reparada: '', serial: 'DEMO0002' }] }).filas[1].reparada, null);
  assert.match(validateReparaciones({ archivo: 'qc.csv', filas: [r, r] }).error, /repetida/);
  assert.match(validateReparaciones({ archivo: 'qc.csv', filas: [{ ...r, reparada: '2026-11-30 08:00:00' }] }).error, /Reparación 1/);
  assert.match(validateReparaciones({ archivo: 'qc.csv', filas: [{ ...r, prueba: '2026-12-01' }] }).error, /Reparación 1/);
});

test('validateSub: acepta el resumen, quita campos de más y rechaza repetidos, negativos y fechas malas', () => {
  const f = { modelo: 'SWB', orden: 'A', stock: 1, proceso: 0, rep: 0, hold: 0, consumidas: 2, sin_iniciar: null }, b = { corte: '2026-12-26 10:00', vinculos: '2026-12-26 09:00', filas: [f] };
  assert.deepEqual(validateSub({ ...b, filas: [{ ...f, serial: 'X' }] }), b);
  for (const mal of [null, { ...b, corte: '26/12/2026' }, { ...b, filas: [] }, { ...b, filas: [f, f] }, { ...b, filas: [{ ...f, stock: -1 }] }, { ...b, filas: [{ ...f, modelo: '' }] }]) assert.ok(validateSub(mal).error);
});

test('validateVinc: guarda solo el total; rechaza fechas malas o futuras y totales vacíos', () => {
  const b = { corte: '2026-12-26 16:30', stockin: 3, assy: 0 }, ya = Date.parse('2026-12-26T18:00:00Z');
  assert.deepEqual(validateVinc({ ...b, serial: 'X' }, ya), b);
  for (const mal of [null, { ...b, corte: '2026-13-45 10:00' }, { ...b, corte: '2062-01-01 00:00' }, { ...b, stockin: -1 }, { ...b, stockin: 0 }, { ...b, assy: 1.5 }]) assert.ok(validateVinc(mal, ya).error);
});

test('validateTotal: solo las columnas que se usan, celdas chicas y fecha no futura', () => {
  const h = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG', 'SHIP_NO'], fila = ['S1', 'SWB', 'A', 'E1', '2026/12/26 08:00:00', 8.5, '0', null];
  const b = { corte: '2026-12-26 16:30', nombre: 'total.xlsx', cargado: '2026-12-26 17:00:00', headers: h, rows: [fila] }, ya = Date.parse('2026-12-26T18:00:00Z');
  assert.deepEqual(validateTotal({ ...b, otro: 1 }, ya), { corte: b.corte, nombre: b.nombre, cargado: b.cargado, datos: { headers: h, rows: [fila] } });
  for (const mal of [null, { ...b, corte: '2062-01-01 00:00' }, { ...b, nombre: '' }, { ...b, cargado: 'ayer' }, { ...b, headers: [...h, 'CUSTOMER'] }, { ...b, headers: h.slice(1) }, { ...b, headers: [...h, 'ship_no'] },
    { ...b, rows: [] }, { ...b, rows: [fila.slice(1)] }, { ...b, rows: [[...fila.slice(1), { x: 1 }]] }, { ...b, rows: [[...fila.slice(1), 'x'.repeat(81)]] }]) assert.ok(validateTotal(mal, ya).error);
});

test('validateVinculos: las 3 columnas obligatorias, ninguna ajena y celdas chicas', () => {
  const h = ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK', 'IN_STATION_TIME'], fila = ['S1', 'SWB', 'T1', '2026-12-01 08:00:00'], b = { nombre: 'v.xlsx', cargado: '2026-12-26 17:00:00', headers: h, rows: [fila] };
  assert.deepEqual(validateVinculos({ ...b, otro: 1 }), { nombre: b.nombre, cargado: b.cargado, datos: { headers: h, rows: [fila] } });
  for (const mal of [null, { ...b, cargado: '' }, { ...b, headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'IN_STATION_TIME'] }, { ...b, headers: [...h.slice(0, 3), 'IMEI'] }, { ...b, rows: [] }, { ...b, rows: [[...fila.slice(1), 'x'.repeat(81)]] }]) assert.ok(validateVinculos(mal).error);
});

test('familia: solo reportes conocidos o nuevas con serial, y ningún nombre en dos columnas', () => {
  const tipos = ['WIP', 'BOM'], c = (campo, nombres = [], papel) => ({ campo, nombres, papel }), f = (x) => validateFamilia({ clave: 'WIP', nombre: 'WIP', area: 'wip', es_pesada: false, columnas: [c('SERIAL_NUMBER', [' sn '])], ...x }, tipos);
  assert.deepEqual(f().columnas, [{ campo: 'SERIAL_NUMBER', nombres: ['SN'] }]);
  for (const x of [{ clave: 'OTRO' }, { clave: 'BOM' }, { clave: 'X_' }, { area: 'pallets' }, { es_pesada: 1 }, { nombre: '' }, { columnas: null }, { columnas: [c('A', ['B']), c('b')] }, { columnas: [c('A', [3])] }, { columnas: [c('A', [], 'otro')] }]) assert.ok(f(x).error, JSON.stringify(x));
  const nueva = { clave: 'X_SALIDAS', columnas: [c('SERIAL', [], 'serial'), c('MODELO', [], 'modelo'), c('FECHA')] };
  assert.equal(f(nueva).error, undefined);
  assert.ok(f({ ...nueva, columnas: nueva.columnas.slice(1) }).error);
  assert.ok(f({ ...nueva, columnas: [c('A'), c('B'), c('C')] }).error); // sin serial
});

test('historia por serial: horas que existen y filas completas', () => {
  assert.deepEqual(['2026-12-01 07:30', '2026-12-01 07:30:15', '2026-02-30 07:30:00', '2026-12-01 25:00:00', '2026-12-01', '', null].map(horaReal), [true, true, false, false, false, false, false]);
  const f = { serial: 'S1', modelo: '', orden: '', etapa: 'FT', entrada: '2026-12-01 07:30:00', salida: '', falla: '' }, v = (x) => validateEventos({ archivo: 'a.xlsx', filas: [{ ...f, ...x }] });
  assert.deepEqual(v({ extra: 'x' }).filas, [f]); // lo que no se pide no pasa
  for (const x of [{ serial: '' }, { entrada: '' }, { salida: 'ayer' }, { modelo: undefined }]) assert.match(v(x).error, /Fila 1/);
  const c = { archivo: 'a', corte: '2026-12-01 08:00', piezas: 0, terminadas: 0, resumen: [] }, o = ['S1', 'M', 'O', 'FT', '2026-12-01 07:00:00', ''];
  assert.deepEqual([validateCorte(c).otras, validateCorte({ ...c, otras: [o] }).otras], [[], [o]]);
  assert.deepEqual(validateCorte({ ...c, otras: [o, [...o.slice(0, 5), 'x'.repeat(81)], ['S2', ...o.slice(1)]] }).otras.map((f) => f[0]), ['S2']); // una mala quita las de su serial, no el corte
});
