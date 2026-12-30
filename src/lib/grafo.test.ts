import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unirVinculos } from './ensambles.ts';
import { facetas } from './facetas.ts';
import { enlaces, juntos, ordenesSub } from './grafo.ts';

const headers = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SN_LINK', 'IN_STATION_TIME'];

test('facetas: cada filtro ofrece lo que existe con los demás, en cualquier orden', () => {
  const xs = [{ m: 'A', o: '1', e: ['X', 'Y'] }, { m: 'A', o: '2', e: ['X'] }, { m: 'B', o: '3', e: [] }], de = (x: (typeof xs)[number], k: 'm' | 'o' | 'e') => x[k], f = { m: [], o: [], e: [] } as Record<'m' | 'o' | 'e', string[]>;
  const r = facetas(xs, ['m', 'o', 'e'], { ...f, o: ['3'] }, de);
  assert.deepEqual([r.opciones, r.activos], [{ m: ['B'], o: ['1', '2', '3'], e: [] }, 1]); // elegir la orden deja solo su modelo; la orden se puede cambiar
  assert.deepEqual(facetas(xs, ['m', 'o', 'e'], { ...f, e: ['Y'] }, de).lista.map((x) => x.o), ['1']); // un campo con varios valores
  assert.deepEqual(facetas(xs, ['m', 'o', 'e'], { ...f, m: ['B'], e: ['X'] }, de).lista, []);
});

test('unirVinculos: SMT se suma a SWB; por serie vale la fecha más reciente, sin importar el orden de carga', () => {
  const swb = { headers, rows: [['S1', 'SWB', 'A', 'E1', '2026-12-01 08:00:00'], ['S2', 'SWB', 'A', 'STOCKIN', '2026-12-01 08:00:00']] }, smt = { headers: headers.map((h) => h.toLowerCase()), rows: [['T1', 'SMT', 'B', 'E9', '2026-12-02 08:00:00']] };
  const nuevo = { headers, rows: [['S2', 'SWB', 'A', 'E1', '2026-12-05 08:00:00']] }, series = (f: { rows: unknown[][] }) => f.rows.map((r) => `${r[0]}>${r[3]}`).sort();
  assert.deepEqual(series(unirVinculos(unirVinculos(swb, smt), nuevo)), ['S1>E1', 'S2>E1', 'T1>E9']);
  assert.deepEqual(series(unirVinculos(nuevo, swb)), ['S1>E1', 'S2>E1']); // el viejo después del nuevo no lo pisa
});

test('grafo: qué modelos van juntos y a qué ensamble llega cada orden', () => {
  const es = enlaces({ headers, rows: [...Array.from({ length: 20 }, (_, i) => [[`S${i}`, 'SWB', 'A', `E${i}`, '2026-12-01 08:00:00'], [`G${i}`, 'MGMT', 'B', `E${i}`, '2026-12-02 08:00:00']]).flat(),
    ...Array.from({ length: 20 }, (_, i) => [`T${i}`, 'TARJETA', 'C', i ? `P${i}` : 'E1', '']), ['Z', 'SWB', 'A', 'N/A', '']] });
  assert.deepEqual(ordenesSub(es.slice(2, 4), [{ serial: 'X', model: 'OTRO', mo: 'X', at: '2026-12-01 12:00:00' }], new Set()).map((o) => [o.mo, o.embarcadas]), [['B', 0], ['A', 1]]); // el vínculo de B es posterior al WIP
  // S→A→P con P en el WIP: S sigue en planta; sin P, o con el vínculo en círculo, embarcada
  const k = (serial: string, padre: string) => ({ serial, model: 'M', mo: serial, padre, at: '' }), emb = (xs: ReturnType<typeof k>[], enWip: string) => ordenesSub(xs, [{ serial: enWip, model: 'PROD', mo: 'P1' }], new Set()).find((o) => o.mo === 'S')!.embarcadas;
  assert.deepEqual([emb([k('S', 'A'), k('A', 'P')], 'P'), emb([k('S', 'A'), k('A', 'P')], 'Z'), emb([k('S', 'A'), k('A', 'S')], 'Z')], [0, 1, 1]);
  // otro nivel: con los vínculos del ensamble (mismo reporte, pedido para TRAY), la cadena sigue sola
  const dos = enlaces({ headers, rows: [['S0', 'SWB', 'A', 'E0', ''], ['E0', 'TRAY', 'T1', 'F0', '']] });
  assert.deepEqual(ordenesSub(dos, [{ serial: 'E0', model: 'TRAY', mo: 'T1' }, { serial: 'F0', model: 'PRODUCTO', mo: 'P1' }], new Set(['SWB', 'TRAY'])).map((o) => [o.model, o.en, o.enMo]), [['SWB', ['TRAY'], ['T1']], ['TRAY', ['PRODUCTO'], ['P1']]]);
  assert.equal(es.length, 60);
  assert.deepEqual(juntos(es), [['MGMT', 'SWB']]); // la tarjeta con un solo vínculo cruzado no se une
  const os = ordenesSub(es, [{ serial: 'E0', model: 'TRAY', mo: 'T1' }, { serial: 'S0', model: 'SWB', mo: 'A' }, { serial: 'N1', model: 'SWB', mo: 'D' }, { serial: 'X', model: 'OTRO', mo: 'X' }], new Set(['SWB', 'MGMT', 'TARJETA']));
  assert.deepEqual(os.map((o) => [o.mo, o.usadas, o.enWip, o.en, o.enMo, o.embarcadas, o.ultima.slice(0, 10)]), [['B', 20, 0, ['TRAY'], ['T1'], 19, '2026-12-02'], ['A', 20, 1, ['TRAY'], ['T1'], 19, '2026-12-01'], ['D', 0, 1, [], [], 0, ''], ['C', 20, 0, [], [], 20, '']]);
});
