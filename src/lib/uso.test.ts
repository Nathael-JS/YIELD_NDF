import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AREAS } from '../areas.ts';
import { anotar, habituales, PAGINAS, type Visita } from './uso.ts';
// @ts-expect-error: el servidor es JavaScript sin tipos
import { PAGINAS_USO } from '../../server/validate.js';

const en = (dia: number, h: number, m = 0) => new Date(2026, 10, dia, h, m).getTime();

test('habituales: a esta hora, en 3 días o más', () => {
  const vs: Visita[] = [2, 3, 4, 5].flatMap((d): Visita[] => [[en(d, 7, 30), '/wip/carga'], [en(d, 14), '/yield/ndf']]);
  vs.push([en(3, 8), '/wip/horas'], [en(4, 8), '/wip/horas'], [en(4, 8, 40), '/wip/horas']); // dos días: aún no es costumbre
  assert.deepEqual(habituales(vs, en(6, 8)), [{ pagina: '/wip/carga', dias: 4 }]);
  assert.deepEqual(habituales(vs, en(6, 13)), [{ pagina: '/yield/ndf', dias: 4 }]);
  assert.deepEqual(habituales(vs, en(6, 20)), []);
  assert.deepEqual(habituales(vs, en(6, 8) + 40 * 864e5), []); // ya pasó más de un mes
  const noche: Visita[] = [2, 3, 4].map((d) => [en(d, 23, 30), '/wip/horas']);
  assert.equal(habituales(noche, en(6, 0, 30))[0]?.pagina, '/wip/horas'); // el turno cruza la medianoche
});

test('anotar: una visita por media hora y nada de hace más de 28 días', () => {
  const a = anotar([[en(1, 8), '/wip']], '/wip', en(1, 8, 20));
  assert.equal(a.length, 1);
  assert.equal(anotar(a, '/wip', en(1, 9)).length, 2);
  assert.deepEqual(anotar(a, '/yield', en(1, 8) + 30 * 864e5).map((v) => v[1]), ['/yield']);
});

test('el servidor cuenta las mismas páginas que tiene la app', () => {
  assert.deepEqual([...PAGINAS_USO].sort(), PAGINAS.map((p) => p.to).sort());
});

test('buscador: cada página fuera del menú tiene un grupo que existe (sin él no saldría)', () => {
  for (const a of AREAS) for (const it of a.otras) assert.ok(a.menu.some((g) => g.titulo === it.grupo), it.to);
});
