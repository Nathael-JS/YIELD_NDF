// Datos inventados: encabezados de los reportes, sin valores reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bayes, completar, detectar, encabezado, evaluar, faltan, forma, leerEn, porFamilia, rasgos, reconocer, revisar, TIPOS, type Ejemplo, type Tipo } from './ml.ts';

const wip = [['Reporte WIP', null], [], ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG'], ['DEMO00001', 'DEMO-1', 'MO-A', 'FT', 'FT', '2026-12-02 08:00', 0]];

test('encabezado aunque no esté en el primer renglón, y formas sin valores', () => {
  assert.equal(encabezado(wip), 2);
  assert.equal(forma('MT262770000T'), 'A9A');
  assert.equal(forma('PALFX98195'), 'A9');
  assert.equal(forma('2026-12-02 08:00'), 'fecha');
  assert.ok(!rasgos(wip[2] as string[], [wip[3]]).some((r) => r.includes('DEMO')), 'no guarda valores');
});

test('reglas: un WIP en la tercera fila de la segunda hoja', () => {
  const r = detectar([{ nombre: 'Portada', filas: [['Hola']] }, { nombre: 'data', filas: wip }], []);
  assert.equal(r.tipo, 'WIP'); assert.equal(r.lectura.hoja, 'data'); assert.equal(r.pct, 1);
});

test('desconocido si no se parece a nada', () => {
  assert.equal(detectar([{ nombre: 'x', filas: [['Nombre', 'Teléfono'], ['Ana', '555']] }], []).tipo, 'desconocido');
});

test('Bayes aprende un WIP con columnas renombradas, y no reparte lo nunca visto', () => {
  const ren = [['Serial', 'Modelo', 'Orden', 'Estacion actual', 'Grupo WIP', 'Hora de entrada'], ['DEMO1', 'DEMO-1', 'MO-A', 'FT', 'FT', '2026-12-02 08:00']];
  const ej: Ejemplo[] = [
    ...[0, 1, 2].map(() => ({ tipo: 'WIP' as const, rasgos: rasgos(ren[0] as string[], [ren[1]]) })),
    ...[0, 1].map(() => ({ tipo: 'FALLAS' as const, rasgos: ['h:error', 'h:code', 'h:desc', 'h:serial', 'f:A9'] })),
  ];
  const r = detectar([{ nombre: 'h', filas: ren }], ej);
  assert.equal(r.tipo, 'WIP'); assert.ok(r.pct >= 0.5);
  assert.deepEqual(bayes(ej, ['h:telefono', 'h:direccion', 'f:9']), {});
});

test('calidad: cada ejemplo contra los demás; el mal confirmado sale dudoso', () => {
  const w = ['h:serial', 'h:model', 'h:wip', 'h:group', 'f:A9'], f = ['h:error', 'h:code', 'h:desc', 'f:A9'];
  const ej: Ejemplo[] = [...[0, 1, 2].map(() => ({ tipo: 'WIP' as const, rasgos: w })), ...[0, 1].map(() => ({ tipo: 'FALLAS' as const, rasgos: f })), { tipo: 'FALLAS', rasgos: w }];
  const r = evaluar(ej);
  assert.equal(r.aciertos, 5);
  assert.equal(r.filas[5].pred, 'WIP'); // confirmado como FALLAS, pero se parece a los WIP
  assert.equal(evaluar([...ej, { tipo: 'BOM', rasgos: ['h:part'] }]).sinComparar.length, 1); // el único BOM no sale dudoso
});

test('versiones: dos modelos se miden con los mismos ejemplos, y precisión y cobertura por familia', () => {
  const w = ['h:serial', 'h:model', 'h:wip', 'f:A9'], f = ['h:error', 'h:code', 'f:A9'], ej: Ejemplo[] = [...[0, 1, 2].map(() => ({ tipo: 'WIP' as const, rasgos: w })), ...[0, 1].map(() => ({ tipo: 'FALLAS' as const, rasgos: f }))];
  assert.equal(evaluar(ej).aciertos, 5);
  const viejo = evaluar(ej, ej.slice(0, 3)); // el de antes solo conoce los WIP: las fallas también cuentan en su contra
  assert.deepEqual([viejo.filas.length, viejo.aciertos], [5, 3]);
  const mal: Ejemplo[] = [...ej, ...[0, 1, 2, 3].map(() => ({ tipo: 'FALLAS' as const, rasgos: w }))]; // cuatro WIP confirmados como fallas
  assert.ok(evaluar(mal, ej).filas.slice(0, 3).every((x) => x.pred === 'WIP') && evaluar(mal).filas.slice(0, 3).every((x) => x.pred !== 'WIP'));
  assert.deepEqual(porFamilia([{ tipo: 'WIP', pred: 'WIP' }, { tipo: 'WIP', pred: 'FALLAS' }, { tipo: 'FALLAS', pred: 'FALLAS' }, { tipo: 'QC', pred: 'desconocido' }]),
    [{ tipo: 'FALLAS', ejemplos: 1, precision: 0.5, cobertura: 1 }, { tipo: 'WIP', ejemplos: 2, precision: 1, cobertura: 0.5 }, { tipo: 'QC', ejemplos: 1, precision: null, cobertura: 0 }]);
});

test('BOM: una lista de modelos sí; un reporte con órdenes (MO) que también trae modelos, es WIP por orden', () => {
  const mods = ['AB123456', 'CD234567', 'EF345678']; // inventados
  assert.equal(detectar([{ nombre: 'h', filas: [['Modelo'], ...mods.map((m) => [m])] }], []).tipo, 'BOM');
  assert.equal(detectar([{ nombre: 'h', filas: [['MO', 'MODEL', 'SAP_MODEL_NAME', 'PLAN_CODE', 'MO QTY', 'ON_LINE'], ...mods.map((m, i) => [`MO${i}`, m, m, 'P', '5', '1'])] }], []).tipo, 'WIPMO');
  assert.equal(detectar([{ nombre: 'h', filas: [['MO', 'MODEL', 'QTY'], ...mods.map((m, i) => [`MO${i}`, m, '5'])] }], []).tipo, 'desconocido'); // MO y MODEL solos no bastan // el resumen por orden del MES
});

test('asistente: otra hoja o renglón, otro reporte, o qué columnas faltan', () => {
  const hoja = (t: Tipo, sin = 0) => { const h = TIPOS[t].firma.slice(sin); return { nombre: t, filas: [[...h], h.map(() => 'X1')] }; };
  assert.deepEqual(faltan('WIP', TIPOS.WIP.firma.map((c) => ` ${c.toLowerCase()} `)), []);
  const r = revisar('WIP', [{ nombre: 'Portada', filas: [['Hola']] }, { nombre: 'data', filas: wip }], []);
  assert.deepEqual([r.propia?.hoja, r.propia?.fila, r.otro], ['data', 2, undefined]);
  // cada reporte completo en la casilla de cualquier otro (un QM trae casi todo el TCQS)
  const ts = (Object.keys(TIPOS) as Tipo[]).filter((t) => t !== 'BOM');
  for (const a of ts) for (const b of ts) if (a !== b) { const x = revisar(b, [hoja(a)], []); assert.ok(x.propia || x.otro?.tipo === a, `${a} en la casilla de ${b}: ${x.otro?.tipo}`); }
  // al correcto le falta una columna: no se manda a otro lado
  for (const t of ts.filter((x) => x !== 'VINCULOS')) { const x = revisar(t, [hoja(t, 1)], []); assert.deepEqual([x.propia, x.otro, x.parecido], [undefined, undefined, t]); }
  for (const t of ts) assert.equal(reconocer([hoja(t)], []).tipo, t);
  // un reporte al que le falta una columna y trae SN_LINK no es el de vínculos
  for (const t of ts.filter((x) => x !== 'VINCULOS' && x !== 'WIPMO')) {
    const h = [...TIPOS[t].firma.filter((c) => c !== 'MO_NUMBER'), 'SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'].filter((c, i, xs) => xs.indexOf(c) === i);
    assert.equal(reconocer([{ nombre: 'h', filas: [h, h.map(() => 'X1')] }], []).tipo, t);
  }
  // sin MO_NUMBER y con modelos parece la lista de modelos, pero es un TCQS incompleto
  const sinMo = TIPOS.TCQS.firma.filter((c) => c !== 'MO_NUMBER');
  assert.equal(reconocer([{ nombre: 'h', filas: [[...sinMo], ...['AB123456', 'CD234567', 'EF345678'].map((m) => sinMo.map((c) => (c === 'MODEL_NAME' ? m : '1')))] }], []).tipo, 'TCQS');
  assert.equal(revisar('TCQS', [{ nombre: 'h', filas: [['Nombre'], ['Ana']] }], []).parecido, 'desconocido');
});

test('familias: nombres confirmados, familia nueva y sugerencias', async () => {
  const { leerComo, ponerFamilias, sugerir, sugerirPapel } = await import('./familias.ts');
  const h = ['SN', 'Model Name', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG'], hojas = [{ nombre: 'x', filas: [h, wip[3]] }];
  const sal = ['serial', 'modelo', 'orden_modelo', 'etapa', 'fecha_entrada', 'fecha_salida'], fila = ['DEMO0001', 'DEMO-A', 'MO-DEMO-1', 'B', '2026-12-01 06:00:00', '2026-12-01 07:00:00'];
  assert.notEqual(detectar(hojas, []).pct, 1);
  assert.equal(reconocer([{ nombre: 'y', filas: [sal, fila] }], []).familia, undefined);
  const base = { es_wip_madre: false, es_pesada: false, area: 'wip' as const };
  ponerFamilias([{ ...base, clave: 'WIP', nombre: 'WIP', columnas: [{ campo: 'SERIAL_NUMBER', nombres: ['SN'] }, { campo: 'MODEL_NAME', nombres: ['MODEL NAME'] }] },
    { ...base, clave: 'X_SALIDAS', nombre: 'Salidas', columnas: sal.map((c, i) => ({ campo: c.toUpperCase(), nombres: [], ...(i ? {} : { papel: 'serial' as const }) })) }]);
  try {
    assert.deepEqual(faltan('WIP', leerComo('WIP', h)), []);
    assert.equal(detectar(hojas, []).pct, 1);
    assert.equal(leerComo('WIP', ['SERIAL_NUMBER', 'SN'])[1], 'SN'); // si la buena viene, la otra no se toca
    const r = (cols: string[]) => reconocer([{ nombre: 'y', filas: [cols, fila] }], []).familia?.clave;
    assert.deepEqual([r(sal), r(sal.slice(0, 5)), r(sal.slice(1)), r(sal.slice(0, 3))], ['X_SALIDAS', 'X_SALIDAS', undefined, undefined]); // sin serial o con menos del 80 %, no
    assert.equal(reconocer(hojas, []).familia, undefined);
    // una familia chica no se queda con un WIP al que le falta una columna, ni con archivos que solo la contienen
    ponerFamilias([{ ...base, clave: 'X_CHICA', nombre: 'Chica', columnas: ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER'].map((campo, i) => ({ campo, nombres: [], ...(i ? {} : { papel: 'serial' as const }) })) }]);
    const mutilado = (wip[2] as string[]).map((x) => (x === 'ERROR_FLAG' ? 'FLAG2' : x)), q = (cols: string[], antes: string[][] = []) => reconocer([{ nombre: 'z', filas: [...antes, cols, wip[3]] }], []).familia?.clave;
    assert.deepEqual([q(mutilado), q(['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'A', 'B', 'C']), q(['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER'], [['Título']])], [undefined, undefined, 'X_CHICA']);
  } finally { ponerFamilias([]); }
  assert.equal(sugerir('SERIAL_NUMBER', ['Model', 'Serial Number']), 'Serial Number');
  assert.equal(sugerir('SERIAL_NUMBER', ['Model', 'SN']), 'SN');
  assert.equal(sugerir('ERROR_FLAG', ['Model']), '');
  assert.deepEqual([sugerir('IN_STATION_TIME', ['OUT_STATION_TIME']), sugerir('WIP_GROUP', ['ASSY_GROUP']), sugerir('SERIAL_NUMBER', ['SN', 'Serie padre'])], ['', '', '']); // sin una clara, que la elijan
  assert.deepEqual((['serial', 'modelo', 'orden', 'etapa', 'entrada', 'salida', 'falla'] as const).map((p) => sugerirPapel(p, sal)), ['serial', 'modelo', 'orden_modelo', 'etapa', 'fecha_entrada', 'fecha_salida', '']);
  assert.deepEqual((['etapa', 'entrada', 'salida', 'falla'] as const).map((p) => sugerirPapel(p, ['STATION_NAME', 'IN_STATION_TIME', 'OUT_TIME', 'tipo_falla', 'fecha_falla'])), ['STATION_NAME', 'IN_STATION_TIME', 'OUT_TIME', 'fecha_falla']);
});

test('familia nueva → filas de la historia por serial', async () => {
  const { eventosDe } = await import('./familias.ts');
  const f = { clave: 'X_S', nombre: 'S', area: 'wip' as const, es_wip_madre: false, es_pesada: false, columnas: ([['SN', 'serial'], ['IN', 'entrada'], ['OUT', 'salida'], ['NOTA', undefined]] as const).map(([campo, papel]) => ({ campo, nombres: [], papel })) };
  const r = eventosDe(f, ['nota', 'sn', 'in', 'out'], [['x', 'A1', '2026-12-01 07:00', '2026-12-01'], ['x', '', '2026-12-01 07:00', ''], ['x', 'A2', 'ayer', '2026-12-02 00:00:00'], ['x', 'A3', '2026-12-01 24:00:00', ''], ['x', 'A'.repeat(81), '2026-12-01 07:00', '']]);
  assert.deepEqual([r.filas.map((x) => [x.serial, x.entrada, x.salida, x.modelo]), r.malas], [[['A1', '2026-12-01 07:00:00', '', '']], 4]); // «out» solo trae días: no cuenta
});

test('completar: columnas con otro nombre casi igual, solo si no hay duda', () => {
  const con = (hs: string[], fecha = '2026-12-02 08:00') => { const x = completar('WIP', leerEn({ nombre: 'data', filas: [hs, hs.map((h) => (/TIME/i.test(h) ? fecha : 'X1'))] }, 0)); return x && { headers: x.lectura.headers, cambios: x.cambios }; };
  const [, , bien] = wip as string[][], cambia = (de: string, ...a: string[]) => bien.flatMap((h) => (h === de ? a : [h]));
  assert.deepEqual(con(cambia('MODEL_NAME', 'Model Name')), { headers: bien, cambios: [['Model Name', 'MODEL_NAME']] });
  assert.equal(con(cambia('IN_STATION_TIME', 'In Station Time'), 'pendiente'), undefined); // no son fechas
  assert.equal(con(cambia('IN_STATION_TIME', 'OUT_STATION_TIME')), undefined); // se parece, pero es otra cosa
  assert.equal(con(cambia('MODEL_NAME', 'Model Name', 'Model-Name')), undefined); // dos candidatas
  assert.equal(con(cambia('MODEL_NAME')), undefined); // no viene
});
