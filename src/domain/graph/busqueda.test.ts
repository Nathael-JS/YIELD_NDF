import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildInitialSolution, computeMakespanAndCriticalPath, isAcyclic, localSearch, REGLAS, topologicalSort } from './busqueda.ts';
import { terminaOrden, vistaDe } from './adaptador.ts';
import { construirGrafo, textoATiempos, tiemposATexto, toLegacySimpleGraph } from './construir.ts';
import type { DisjunctiveGraph } from './disjunctiveGraph.ts';

/** Cada trabajo: sus operaciones [máquina, minutos] en orden. */
const taller = (trabajos: [string, number][][]): DisjunctiveGraph => {
  const nodes = trabajos.flatMap((t, j) => t.map(([machineId, duration], k) => ({ id: `${j}${k}`, jobId: `${j}`, operationId: machineId, machineId, duration })));
  return {
    nodes, conjunctiveArcs: trabajos.flatMap((t, j) => t.slice(1).map((_, k) => ({ id: `c${j}${k}`, from: `${j}${k}`, to: `${j}${k + 1}`, kind: 'conjunctive' as const }))),
    disjunctiveArcs: nodes.flatMap((a, i) => nodes.slice(i + 1).filter((b) => b.machineId === a.machineId && b.jobId !== a.jobId).map((b) => ({ id: `d${a.id}-${b.id}`, a: a.id, b: b.id, machineId: a.machineId, kind: 'disjunctive' as const }))),
  };
};
const con = (g: DisjunctiveGraph, sentidos: Record<string, 'ab' | 'ba'>) => ({ ...g, disjunctiveArcs: g.disjunctiveArcs.map((d) => ({ ...d, orientation: sentidos[d.id] })) });
const total = (g: DisjunctiveGraph) => computeMakespanAndCriticalPath(g, topologicalSort(g)).makespan;
/** El mejor total posible, probando todos los sentidos. */
const optimo = (g: DisjunctiveGraph) => { let m = Infinity; for (let x = 0; x < 2 ** g.disjunctiveArcs.length; x++) { const y = con(g, Object.fromEntries(g.disjunctiveArcs.map((d, i) => [d.id, (x >> i) & 1 ? 'ab' : 'ba']))); if (isAcyclic(y)) m = Math.min(m, total(y)); } return m; };

test('un grafo con ciclo no vale; la primera solución de uno bueno es un DAG con cada regla', () => {
  const g = taller([[['A', 3], ['B', 2]], [['B', 4], ['A', 1]]]);
  assert.equal(isAcyclic(con(g, { 'd00-11': 'ba', 'd01-10': 'ab' })), false);
  assert.throws(() => topologicalSort(con(g, { 'd00-11': 'ba', 'd01-10': 'ab' })), /ciclo/);
  assert.throws(() => buildInitialSolution({ ...g, conjunctiveArcs: [...g.conjunctiveArcs, { id: 'x', from: '01', to: '00', kind: 'conjunctive' }] }), /ciclo/);
  for (const r of REGLAS) { const s = buildInitialSolution(g, r); assert.ok(isAcyclic(s) && s.disjunctiveArcs.every((d) => d.orientation)); }
});

test('ruta crítica: el camino más largo por duración', () => {
  const g = con(taller([[['A', 3], ['B', 2]], [['B', 4], ['A', 1]]]), { 'd00-11': 'ab', 'd01-10': 'ba' });
  assert.deepEqual(computeMakespanAndCriticalPath(g, topologicalSort(g)), { makespan: 6, criticalPath: ['10', '01'] });
});

test('la búsqueda mejora un caso conocido hasta su óptimo', async () => {
  const g = taller([[['B', 6], ['A', 2]], [['A', 4], ['B', 3]], [['B', 4], ['A', 2]]]), antes = JSON.stringify(g), r = await localSearch(g);
  assert.deepEqual([r.searchMetrics.initialMakespan, r.makespan, optimo(g)], [15, 13, 13]);
  assert.equal(JSON.stringify(g), antes); // no cambia el que recibe
  assert.equal((await localSearch(g, { maxIterations: 1 })).searchMetrics.iterations, 1);
});

test('al azar: siempre un DAG completo, entre el óptimo y la primera solución', async () => {
  let x = 7; const az = (n: number) => (x = (x * 48271) % 2147483647) % n;
  for (let k = 0; k < 40; k++) {
    const g = taller([0, 1, 2].map(() => ['A', 'B', 'C'].map((m) => [m, az(9)] as [string, number]).sort(() => az(3) - 1))), r = await localSearch(g, { rule: REGLAS[k % 3] }), y = con(g, r.orientations);
    assert.ok(isAcyclic(y)); assert.equal(total(y), r.makespan);
    assert.ok(r.makespan <= r.searchMetrics.initialMakespan && r.makespan >= optimo(g) && r.makespan >= r.searchMetrics.lowerBound);
    const lugar = new Map(r.topologicalOrder.map((id, i) => [id, i])); assert.ok(g.disjunctiveArcs.every((d) => (r.orientations[d.id] === 'ab') === (lugar.get(d.a)! < lugar.get(d.b)!)));
  }
});

test('construirGrafo: lotes, orden de la ruta, choques por estación y lo que queda fuera', () => {
  const p = (serial: string, mo: string, station: string, at = '2026-12-01 08:00:00', model = 'M1') => ({ serial, model, mo, station, at });
  const ruta = { model: 'R', estaciones: ['SPI', 'ICT', 'FT'].map((station) => ({ station, rep: false })), retornos: [], saltos: [] };
  const { graph: g, fuera } = construirGrafo([p('1', 'O1', 'FT'), p('2', 'O1', 'ICT', '2026-12-01 09:00:00'), p('3', 'O1', 'ICT', '2026-12-01 07:00:00'), p('4', 'O2', 'ICT', undefined, 'M2'), p('5', 'O1', 'R_ICT'), p('6', 'O1', 'OTRA'), p('7', 'O1', 'LIBRE')],
    [{ station: 'ICT', segundos: 60 }, { station: 'ICT', model: 'M2', segundos: 30 }, { station: 'FT', segundos: 120 }, { station: 'LIBRE', segundos: 60 }], [ruta]);
  assert.deepEqual(g.nodes.map((n) => [n.id, n.duration]), [['O1|M1|FT', 2], ['O1|M1|ICT', 2], ['O1|M1|LIBRE', 1], ['O2|M2|ICT', 0.5]]);
  assert.deepEqual(g.nodes[1].metadata, { piezas: 2, series: ['2', '3'], llego: '2026-12-01 07:00:00' });
  assert.deepEqual([g.conjunctiveArcs.map((c) => [c.from, c.to]), g.disjunctiveArcs.map((d) => [d.a, d.b, d.orientation])], [[['O1|M1|ICT', 'O1|M1|FT']], [['O1|M1|ICT', 'O2|M2|ICT', undefined]]]);
  assert.deepEqual(fuera, { noLinea: 1, sinTiempo: { OTRA: 1 }, sinOrden: 1 });
  assert.deepEqual(toLegacySimpleGraph(g).edges, [['O1|M1|FT', 'O1|M1|ICT'], ['O1|M1|ICT', 'O2|M2|ICT']]);
  assert.throws(() => construirGrafo(Array.from({ length: 400 }, (_, i) => p(`${i}`, `O${i}`, 'FT')), [{ station: 'FT', segundos: 1 }], []), /Demasiados lotes/);
});

test('construirGrafo con la ruta del modelo: recorre lo que le falta y las piezas pasan de una en una', () => {
  const p = (serial: string, mo: string, station: string, model = 'M1') => ({ serial, model, mo, station, at: '2026-12-01 08:00:00' });
  const ruta = { model: 'R', modelos: ['M1'], estaciones: ['SPI', 'SIN', 'ICT', 'FT'].map((station) => ({ station, rep: false })), retornos: [], saltos: [] };
  const t = [{ station: 'SPI', segundos: 60 }, { station: 'ICT', segundos: 60, maquina: 'A' }, { station: 'ICT', model: 'M2', segundos: 60, maquina: 'B' }, { station: 'FT', segundos: 120 }];
  const { graph: g, fuera } = construirGrafo([p('1', 'O1', 'SPI'), p('2', 'O1', 'SPI'), p('3', 'O1', 'SIN'), p('4', 'O1', 'OTRA'), p('5', 'O2', 'ICT', 'M2')], t, [ruta]);
  // la del paso sin tiempo llega a ICT con las de SPI; M2 no está en la ruta: solo donde está, y su ICT es otra máquina
  assert.deepEqual(g.nodes.map((n) => [n.id, n.machineId, n.duration]), [['O1|M1|SPI', 'SPI', 2], ['O1|M1|ICT', 'ICT · A', 3], ['O1|M1|FT', 'FT', 6], ['O2|M2|ICT', 'ICT · B', 1]]);
  assert.deepEqual(g.conjunctiveArcs.map((c) => [c.from, c.to, c.espera]), [['O1|M1|SPI', 'O1|M1|ICT', 0], ['O1|M1|ICT', 'O1|M1|FT', 1]]);
  assert.deepEqual([g.disjunctiveArcs.length, fuera], [0, { noLinea: 0, sinTiempo: { OTRA: 1 }, sinOrden: 0 }]);
  const s = buildInitialSolution(g); assert.equal(total(s), 7); // ICT 0-3, FT 1-7: no espera al lote entero
});

test('construirGrafo: con demasiadas flechas en la ruta completa, solo la estación donde está y lo dice', () => {
  const E = Array.from({ length: 20 }, (_, i) => `S${i}`), { graph: g, fuera } = construirGrafo(Array.from({ length: 72 }, (_, i) => ({ serial: `${i}`, model: 'M', mo: `O${i}`, station: 'S0', at: '' })), E.map((station) => ({ station, segundos: 60 })),
    [{ model: 'R', modelos: ['M'], estaciones: E.map((station) => ({ station, rep: false })), retornos: [], saltos: [] }]);
  assert.deepEqual([g.nodes.length, g.disjunctiveArcs.length, fuera.soloActual], [72, 2556, true]);
});

test('textoATiempos / tiemposATexto: ida y vuelta y errores claros', () => {
  const { tiempos, error } = textoATiempos('FT 60\n# comentario\n\n ICT  M-1\t45.5 \nICT 50');
  assert.deepEqual([error, tiempos], ['', [{ station: 'FT', segundos: 60 }, { station: 'ICT', model: 'M-1', segundos: 45.5 }, { station: 'ICT', segundos: 50 }]]);
  assert.equal(tiemposATexto(tiempos), 'FT 60\nICT M-1 45.5\nICT 50');
  const conMaquina = 'ICT M-1 45.5 @SWB\nICT 50'; assert.equal(tiemposATexto(textoATiempos(conMaquina).tiempos), conMaquina);
  for (const [t, e] of [['FT', /Renglón 1/], ['FT 0', /Renglón 1/], ['FT 1,5', /Renglón 1/], ['FT 90000', /Renglón 1/], ['FT 1\nFT 2', /Renglón 2: FT está repetida/], ['', /Falta/]] as const) assert.match(textoATiempos(t).error, e);
});

test('prioridad: los lotes de la orden van primero en cada estación, sin ciclos, y termina antes o igual', async () => {
  let x = 7; const az = (n: number) => (x = (x * 48271) % 2147483647) % n;
  for (let k = 0; k < 40; k++) {
    const g = taller([0, 1, 2, 3].map(() => ['A', 'B', 'C'].map((m) => [m, 1 + az(9)] as [string, number]).sort(() => az(3) - 1))), base = await localSearch(g), r = await localSearch(g, { priority: '2' });
    assert.ok(isAcyclic(con(g, r.orientations)));
    for (const d of g.disjunctiveArcs) if (d.a[0] === '2' || d.b[0] === '2') assert.equal(r.orientations[d.id], d.a[0] === '2' ? 'ab' : 'ba');
    const v = vistaDe([], g, r), suya = g.nodes.filter((n) => n.jobId === '2').reduce((s, n) => s + n.duration, 0);
    assert.equal(terminaOrden(v, '2'), suya); assert.ok(suya <= terminaOrden(vistaDe([], g, base), '2'));
  }
  const g = taller([[['A', 3]], [['A', 1]]]); assert.deepEqual((await localSearch(g, { priority: 'nadie' })).orientations, (await localSearch(g)).orientations);
});
