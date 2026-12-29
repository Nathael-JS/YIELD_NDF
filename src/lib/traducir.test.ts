import assert from 'node:assert/strict';
import { test } from 'node:test';

// el módulo envuelve confirm y alert del navegador al cargarse
Object.assign(globalThis, { window: { confirm: () => true, alert: () => {} } });
const { aIngles } = await import('./traducir.ts');

test('la descripción de una gráfica se traduce por partes, sin tocar los datos', () => {
  assert.equal(aIngles('Fallas por periodo: 14 dic Fallas 16; 15 dic Fallas 0'), 'Failures by period: Dec 14 Failures 16; Dec 15 Failures 0');
  assert.equal(aIngles('Por categoría: Conector 80 (50 %), RES-1 3 (2 %)'), 'By category: Connector 80 (50 %), RES-1 3 (2 %)');
  assert.equal(aIngles('Entradas vs. primeras fallas por estación: Estaciones ICT (1,751, 113), VI (9, 1)'), 'Inputs vs. first fails by station: Stations ICT (1,751, 113), VI (9, 1)');
});

test('una frase del diccionario con «: » gana a la regla de las gráficas', () => {
  assert.equal(aIngles('Notificaciones: hay una versión nueva (7)'), 'Notifications: there is a new version (7)');
  assert.equal(aIngles('R_ICT: 56 piezas con 20 h o más, 27 urgentes'), 'R_ICT: 56 units at 20 h or more, 27 urgent');
});
