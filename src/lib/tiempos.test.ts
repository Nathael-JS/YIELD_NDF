import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEMAFORO, turno, TURNOS } from './tiempos.ts';

test('semáforo: cada hora cae en una sola criticidad, también en los bordes', () => {
  const de = (h: number) => SEMAFORO.filter((x) => x.es(h)).map((x) => x.k).join();
  assert.deepEqual([0, 1.99, 2, 19.99, 20, 100, 100.01].map(de), ['ok', 'ok', 'warn', 'warn', 'bad', 'bad', 'urg']);
});

test('turnos: bordes, y el mismo horario que usa el servidor en SQL', () => {
  const t = (h: string) => turno(`2026-12-01 ${h}`);
  assert.deepEqual(['06:59', '07:00', '14:59', '15:00', '22:29', '22:30'].map(t), ['pendiente', 'T1', 'T1', 'T2', 'T2', 'pendiente']);
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, sql = readFileSync(new URL('../../server/index.js', import.meta.url), 'utf8');
  for (const { ini, fin } of Object.values(TURNOS)) assert.ok(sql.includes(`between '${hm(ini)}' and '${hm(fin - 1)}'`), `TURNO_SQL no usa ${hm(ini)}–${hm(fin)}`);
});
