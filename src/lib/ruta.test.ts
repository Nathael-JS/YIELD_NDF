import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rutaATexto, textoARuta } from './ruta.ts';

test('textoARuta / rutaATexto: ida y vuelta, retornos y saltos, errores claros', () => {
  const { ruta, error } = textoARuta('M', 'A R\nB\n# comentario\n\nC R\nR_C > A\nA > C');
  assert.equal(error, '');
  assert.deepEqual(ruta.estaciones, [{ station: 'A', rep: true }, { station: 'B', rep: false }, { station: 'C', rep: true }]);
  assert.deepEqual(ruta.retornos, [['R_C', 'A']]); assert.deepEqual(ruta.saltos, [['A', 'C']]);
  assert.equal(rutaATexto(ruta), 'A R\nB\nC R\nR_C > A\nA > C');
  assert.match(textoARuta('M', 'A\nA').error, /repetida/);
  assert.match(textoARuta('M', 'A\nR_X > A').error, /X no está/);
  assert.match(textoARuta('M', 'A\nA > R_A').error, /reparación/);
  assert.match(textoARuta('M', '').error, /no tiene estaciones/);
});

test('ruta con modelos: ida y vuelta, varias en un texto y el mapa solo cuenta los suyos', async () => {
  const { mapaDe, textoARutas } = await import('./ruta.ts');
  const r = textoARuta('M', 'modelos: M1, M2\nA\nB').ruta;
  assert.deepEqual([r.modelos, rutaATexto(r)], [['M1', 'M2'], 'modelos: M1 M2\nA\nB']);
  assert.match(textoARuta('M', 'modelos:\nA').error, /faltan los modelos/);
  const mapa = mapaDe(r, [{ station: 'A', hours: 1, model: 'M1' }, { station: 'A', hours: 1, model: 'M9' }], () => ({ stage: 'S', board: 'B' }));
  assert.deepEqual([mapa.nodes[0].n, mapa.fuera], [1, 0]);
  const t = textoARutas('# nota\r\nruta: UNO\r\nmodelos: M1\r\nA\r\n\r\nruta: DOS\r\nB');
  assert.deepEqual([t.error, t.rutas.map((x) => [x.model, x.modelos, x.estaciones.length])], ['', [['UNO', ['M1'], 1], ['DOS', undefined, 1]]]);
  for (const [x, e] of [['A\nruta: U\nA', /antes de la primera/], ['ruta:\nA', /no tiene nombre/], ['ruta: U\nA A', /U: Renglón/], ['ruta: U\nA\nruta: U\nB', /U está repetida/], ['ruta: U\nmodelos: M\nA\nruta: V\nmodelos: M\nB', /M está en dos rutas/]] as const) assert.match(textoARutas(x).error, e);
});

test('mapaDe: piezas por estación (holds con su estación), reparación debajo, bandas e índices', async () => {
  const { mapaDe } = await import('./ruta.ts');
  const r = textoARuta('M', 'A R\nB\nC R\nR_C > A\nA > C').ruta;
  const ps = [{ station: 'A', hours: 1 }, { station: 'HOLD-A', hours: 30 }, { station: 'R_C', hours: 120 }, { station: 'X', hours: 1 }];
  const m = mapaDe(r, ps, (s) => ({ stage: s === 'C' ? 'S2' : s === 'B' ? 'Sin etapa' : 'S1', board: 'B' })); // B toma la etapa de A
  assert.deepEqual(m.nodes.map((s) => [s.station, s.n, s.tone, s.rep?.n ?? '-']), [['A', 2, 'bad', 0], ['B', 0, 'idle', '-'], ['C', 0, 'idle', 1]]);
  assert.equal(m.nodes[2].rep!.urgent, 1);
  assert.deepEqual(m.bands, [[{ label: 'S1', from: 0, to: 1 }, { label: 'S2', from: 2, to: 2 }], [{ label: 'B', from: 0, to: 2 }]]);
  assert.deepEqual([m.retornos, m.saltos], [[[2, 0]], [[0, 2]]]);
  // el color lo da la pieza de en medio: una sola vieja no pinta la estación, pero sí se cuenta como urgente
  const una = mapaDe(r, [1, 1, 120].map((hours) => ({ station: 'B', hours })), () => ({ stage: 'S', board: 'B' })).nodes[1];
  assert.deepEqual([una.tone, una.urgent], ['ok', 1]);
  assert.equal(m.piezasDe('A').length, 2); assert.equal(m.fuera, 1);
});


test('las rutas sembradas en el servidor son válidas y se llaman por su última estación (KANBAN_IN, VI, ICT, CHK_PALT)', async () => {
  const rs = JSON.parse((await import('node:fs')).readFileSync(new URL('../../server/semilla/rutas.json', import.meta.url), 'utf8'));
  const { nombreDe } = await import('./ocrRuta.ts');
  for (const r of rs) { assert.equal(textoARuta(r.model, rutaATexto(r)).error, ''); assert.equal(r.model, nombreDe(r)); }
  const rep = (r: { estaciones: { rep: boolean }[] }) => r.estaciones.filter((e) => e.rep).length;
  assert.deepEqual(rs.map((r: { estaciones: unknown[]; saltos: unknown[] }) => [r.estaciones.length, rep(r as never), r.saltos.length]), [[21, 18, 1], [14, 12, 4], [25, 21, 3], [20, 17, 4]]);
});

test('OCR: ajustar un nombre leído a la estación conocida más parecida', async () => {
  const { ajustar, distancia } = await import('./ocrRuta.ts');
  const k = ['SYS_ASSY_VI', 'SYS_ASSY_AVI', 'FRONT_PANEL_VI', 'KANBAN_IN', 'FT', 'J_TAG'];
  assert.equal(distancia('SYS_ASSY_W1', 'SYS_ASSY_VI'), 2);
  assert.equal(ajustar('SYS_ASSY_W1', k), 'SYS_ASSY_VI');
  assert.equal(ajustar('FRONT_PANEL_WV1', k), 'FRONT_PANEL_VI');
  assert.equal(ajustar('NUEVA_ESTACION', k), 'NUEVA_ESTACION'); // lejos de todas: se queda como se leyó
  assert.equal(ajustar('FX', k), 'FT'); // corto y dudoso: a 1 de FT (y de nada más)
  assert.equal(ajustar('V1', ['VI1', 'VI', 'VI2']), 'V1'); // empate VI1 / VI sin contexto
  assert.equal(ajustar('V1', ['VI1', 'VI', 'VI2'], ['VI1']), 'VI1');
  const smt = ['AOI1_B', 'AOI2_B', 'AOI1_T', 'AOI2_T'];
  assert.equal(ajustar('AOI_T', smt), 'AOI_T'); // empate AOI1_T / AOI2_T sin contexto: se queda y se marca
  assert.equal(ajustar('AOI_T', smt, ['AOI1_T']), 'AOI1_T'); // después de SPI_T viene AOI1_T
  assert.equal(ajustar('AOHM_B', smt, ['AOI1_B']), 'AOI1_B');
});

test('validar: las imágenes de una ruta guardada coinciden (con un salto entre imágenes) y la de SMT es nueva', async () => {
  const { validar, nombreDe } = await import('./ocrRuta.ts');
  const g = textoARuta('KANBAN_IN', 'A R\nB R\nC R\nD\nKANBAN_IN R\nSTOCKIN\nR_C > A\nB > KANBAN_IN').ruta;
  g.retornos.push(['R_KANBAN_IN', 'C']); // cruza de imagen: no se ve
  const fr = (archivo: string, t: string, extra = {}) => ({ archivo, ruta: textoARuta('', t).ruta, ...extra });
  const smt = 'SMTLOADING\nSPI_B R\nAOI1_B R\nAOI2_B R\nVI R\nSTOCKIN\nAOI1_B > AOI2_B';
  const r = validar([fr('9', smt), fr('10', 'D\nKANBAN_IN R\nSTOCKIN', { entradas: ['KANBAN_IN'] }), fr('11', 'A R\nB R\nC R\nR_C > A', { salidas: ['B'] }), fr('12', smt)], [g]);
  assert.equal(r.length, 2);
  const [n, k] = [r.find((x) => x.estado === 'nueva')!, r.find((x) => x.nombre === 'KANBAN_IN')!];
  assert.deepEqual([n.nombre, n.archivos, n.ruta.saltos], ['VI', ['9', '12'], [['AOI1_B', 'AOI2_B']]]);
  assert.equal(k.estado, 'coincide'); assert.deepEqual(k.archivos, ['10', '11']); assert.deepEqual(k.diferencias, []);
  assert.equal(k.notas.length, 1); // R_KANBAN_IN > C no se ve
  assert.ok(k.ruta.saltos.some(([a, b]) => a === 'B' && b === 'KANBAN_IN')); // salto armado entre las dos imágenes
  // una diferencia: C sin reparación y una estación nueva
  const c = validar([fr('x', 'A R\nB R\nC\nE\nD\nKANBAN_IN R\nSTOCKIN')], [g])[0];
  assert.equal(c.estado, 'cambia'); assert.deepEqual(c.diferencias, ['Nueva en la imagen: E', 'C: ya no tiene reparación']);
  assert.equal(nombreDe(textoARuta('', 'A\nZ').ruta), 'Z');
});

test('validar: una ruta nueva en dos imágenes se junta (arco entre imágenes) y de dos capturas vale la menos dudosa', async () => {
  const { validar } = await import('./ocrRuta.ts');
  const fr = (archivo: string, t: string, extra = {}) => ({ archivo, ruta: textoARuta('', t).ruta, ...extra });
  const r = validar([fr('b', 'P\nQ R\nSTOCKIN', { entradas: ['Q'] }), fr('a', 'L\nM R\nN', { salidas: ['M'] })], []);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].nombre, r[0].archivos, r[0].ruta.estaciones.map((e) => e.station), r[0].ruta.saltos], ['Q', ['a', 'b'], ['L', 'M', 'N', 'P', 'Q', 'STOCKIN'], [['M', 'Q']]]);
  const d = validar([fr('9', 'S\nAOHM_B\nT\nSTOCKIN', { dudas: 1 }), fr('12', 'S\nAOI1_B\nT\nSTOCKIN', { dudas: 0 })], []);
  assert.deepEqual([d.length, d[0].ruta.estaciones[1].station], [1, 'AOI1_B']);
});

test('validar: ruta nueva en 3 imágenes (encadenada en orden) y no se cruza con otra', async () => {
  const { validar } = await import('./ocrRuta.ts');
  const fr = (archivo: string, t: string, extra = {}) => ({ archivo, ruta: textoARuta('', t).ruta, ...extra });
  const r = validar([fr('1', 'A\nB', { salidas: ['B'] }), fr('2', 'C\nD', { entradas: ['C'], salidas: ['D'] }), fr('3', 'E\nSTOCKIN', { entradas: ['E'] })], []);
  assert.deepEqual([r.length, r[0].archivos, r[0].nombre], [1, ['1', '2', '3'], 'E']);
  assert.deepEqual(r[0].ruta.saltos, [['B', 'C'], ['D', 'E']]);
});

test('validar: dos rutas nuevas de dos imágenes cada una se emparejan por la firma del borde, con dos saltos entre imágenes', async () => {
  const { validar } = await import('./ocrRuta.ts');
  const fr = (archivo: string, t: string, extra = {}) => ({ archivo, ruta: textoARuta('', t).ruta, ...extra });
  const r = validar([
    fr('13', 'X\nY\nICT\nSTOCKIN', { entradas: ['Y'], izq: '2·3', der: '1·0' }),
    fr('14', 'SMTLOADING\nA\nB', { salidas: ['B'], izq: '1·0', der: '3·3' }),
    fr('15', 'FAI\nPACK_PALT\nCHK_PALT\nSTOCKIN', { entradas: ['FAI', 'PACK_PALT'], izq: '3·0', der: '1·0' }),
    fr('16', 'KANBAN_OUT\nP\nPACK_CTN_WEIGHT\nOOBA', { salidas: ['PACK_CTN_WEIGHT', 'OOBA'], izq: '1·0', der: '3·0' }),
  ], []);
  assert.deepEqual(r.map((x) => [x.nombre, x.archivos]), [['ICT', ['14', '13']], ['CHK_PALT', ['16', '15']]]);
  assert.deepEqual(r[1].ruta.saltos, [['PACK_CTN_WEIGHT', 'FAI'], ['OOBA', 'PACK_PALT']]); // varios de cada lado: en orden, con nota
  assert.ok(r[1].notas.some((x) => x.startsWith('Varios saltos')));
  assert.deepEqual(r[0].notas, ['3 retornos cruzan de una imagen a otra y no se leen: agrégalos a mano.']);
});
