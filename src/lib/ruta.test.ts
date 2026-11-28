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

test('mapaDe: piezas por estación (holds con su estación), reparación debajo, bandas e índices', async () => {
  const { mapaDe } = await import('./ruta.ts');
  const r = textoARuta('M', 'A R\nB\nC R\nR_C > A\nA > C').ruta;
  const ps = [{ station: 'A', hours: 1 }, { station: 'HOLD-A', hours: 30 }, { station: 'R_C', hours: 120 }, { station: 'X', hours: 1 }];
  const m = mapaDe(r, ps, (s) => ({ stage: s === 'C' ? 'S2' : s === 'B' ? 'Sin etapa' : 'S1', board: 'B' })); // B toma la etapa de A
  assert.deepEqual(m.nodes.map((s) => [s.station, s.n, s.tone, s.rep?.n ?? '-']), [['A', 2, 'bad', 0], ['B', 0, 'idle', '-'], ['C', 0, 'idle', 1]]);
  assert.equal(m.nodes[2].rep!.urgent, 1);
  assert.deepEqual(m.bands, [[{ label: 'S1', from: 0, to: 1 }, { label: 'S2', from: 2, to: 2 }], [{ label: 'B', from: 0, to: 2 }]]);
  assert.deepEqual([m.retornos, m.saltos], [[[2, 0]], [[0, 2]]]);
  assert.equal(m.piezasDe('A').length, 2); assert.equal(m.fuera, 1);
});


test('la ruta sembrada en el servidor es válida (21 estaciones, 18 con reparación)', async () => {
  const [r] = JSON.parse((await import('node:fs')).readFileSync(new URL('../../server/semilla/rutas.json', import.meta.url), 'utf8'));
  assert.equal(textoARuta(r.model, rutaATexto(r)).error, '');
  assert.deepEqual([r.estaciones.length, r.estaciones.filter((e: { rep: boolean }) => e.rep).length, r.estaciones[0].station, r.estaciones.at(-1).station], [21, 18, 'ASSY_SA_SWB', 'STOCKIN']);
});

test('OCR: ajustar un nombre leído a la estación conocida más parecida', async () => {
  const { ajustar, distancia } = await import('./ocrRuta.ts');
  const k = ['SYS_ASSY_VI', 'SYS_ASSY_AVI', 'FRONT_PANEL_VI', 'KANBAN_IN', 'FT', 'J_TAG'];
  assert.equal(distancia('SYS_ASSY_W1', 'SYS_ASSY_VI'), 2);
  assert.equal(ajustar('SYS_ASSY_W1', k), 'SYS_ASSY_VI');
  assert.equal(ajustar('FRONT_PANEL_WV1', k), 'FRONT_PANEL_VI');
  assert.equal(ajustar('NUEVA_ESTACION', k), 'NUEVA_ESTACION'); // lejos de todas: se queda como se leyó
  assert.equal(ajustar('FX', k), 'FX'); // corto: a 1 de FT, pero no se ajusta
});
