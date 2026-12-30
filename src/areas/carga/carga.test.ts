import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h, type FunctionComponent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';

// Node no lee .tsx: Vite, que ya compila la app, los convierte
const lee = async <T>(ruta: string) => (await runnerImport<T>(ruta, { configFile: false, logLevel: 'error' })).module;
const html = <P extends object>(c: FunctionComponent<P>, p: P) => renderToStaticMarkup(h(c, p)), nada = () => {};

test('FileSlotCard: estado, obligatorio u opcional, y botones según el estado', async () => {
  const { FileSlotCard: C } = await lee<typeof import('./FileSlotCard.tsx')>('./src/areas/carga/FileSlotCard.tsx'), base = { label: 'WIP', accept: '.xlsx', elegir: 'Elegir archivo', onFiles: nada };
  const falta = html(C, { ...base, obligatorio: true, estado: 'faltante' });
  assert.match(falta, /Obligatorio/); assert.match(falta, /yc-badge-warn[^>]*>Faltante|warn[^<]*<?[^>]*>Faltante/); assert.match(falta, /aria-label="Cargar WIP"/); assert.doesNotMatch(falta, /disabled/);
  assert.match(html(C, { ...base, estado: 'cargado' }), /Opcional.*Cargado/s);
  assert.match(html(C, { ...base, estado: 'error' }), /is-error.*Error/s);
  const lee2 = html(C, { ...base, estado: 'validando' }); assert.match(lee2, /aria-busy="true"/); assert.match(lee2, /disabled/);
});

test('ValidationBar: sin obligatorios no deja validar; al terminar muestra las notas', async () => {
  const { ValidationBar: C } = await lee<typeof import('./ValidationBar.tsx')>('./src/areas/carga/ValidationBar.tsx'), base = { faltan: [], notas: [['ok', 'WIP: bien']] as ['ok', string][], onValidar: nada, onVer: nada };
  const falta = html(C, { ...base, estado: 'ok', faltan: ['WIP'] }); assert.match(falta, /<button[^>]*disabled[^>]*>Validar datos/); assert.match(falta, /Carga WIP para continuar/); assert.doesNotMatch(falta, /WIP: bien/);
  const idle = html(C, { ...base, estado: 'idle' }); assert.doesNotMatch(idle, /disabled/); assert.match(idle, /Listo para validar/); assert.doesNotMatch(idle, /WIP: bien/);
  assert.match(html(C, { ...base, estado: 'validando' }), /aria-busy="true"/);
  assert.match(html(C, { ...base, estado: 'ok' }), /Ver la validación completa.*WIP: bien/s);
  const mal = html(C, { ...base, estado: 'error', notas: [['bad', 'WIP: faltan']] }); assert.match(mal, /Con errores.*WIP: faltan/s); assert.doesNotMatch(mal, /Ver la validación completa/);
});

test('WipSummaryPanel: muestra los números que recibe, con y sin vínculos o cuello', async () => {
  const { WipSummaryPanel: C } = await lee<typeof import('./WipSummaryPanel.tsx')>('./src/areas/carga/WipSummaryPanel.tsx'), r = { corte: '', enProceso: 50, terminadas: 7, urgentes: 3, bloqueadas: 0, estaciones: [] };
  const con = html(C, { r: { ...r, conectados: [2, 5], cuello: { station: 'FT', piezas: 20, pct: 0.4, prom: 9.2, resto: 1 } } }); for (const x of [/>50</, /3 con más de 100 h/, /de 5 en los vínculos/, />FT</, /20 piezas, 9 h en promedio/, /Cómo se calcula: Terminadas/]) assert.match(con, x);
  const sin = html(C, { r }); assert.match(sin, /Carga los vínculos/); assert.match(sin, />Ninguno</);
});
