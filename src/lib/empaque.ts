// Subensambles por empacar: del reporte «total» (una fila por pieza, con SHIP_NO si ya se empacó) sale cuánto falta, en qué estado y dónde.
// El Excel no trae fórmulas: cada cifra es una definición propia, con su equivalente en Excel en docs/subensambles/DATA_MODEL.md.
import type { Cell, ParsedFile } from './files.ts';
import { text } from './tcqs.ts';
import { columnasSub, CON_FALLA, readWip, urgente, type Pieza } from './wip.ts';

export const SUBTOTAL_REQUIRED: readonly string[] = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG', 'SHIP_NO'];
/** Las que se guardan en el equipo (9 de 18). */
export const SUBTOTAL_COLUMNAS: readonly string[] = [...SUBTOTAL_REQUIRED, 'GROUP_NAME'];

/** Lo que falta por empacar cae en uno de estos tres; con falla manda sobre dónde esté. */
export const ESTADOS = ['En stock', 'En proceso', 'Con falla'] as const;
export type EstadoSub = (typeof ESTADOS)[number];
export interface PiezaSub extends Pieza { /** Vacío: falta por empacar. */ ship: string; tipo: EstadoSub }

/** Horas en la estación; el corte de 100 h es el mismo de «urgente» en toda la app. */
export const ESPERAS: readonly [string, number][] = [['Hasta 24 h', 24], ['24 a 100 h', 100], ['100 a 500 h', 500], ['Más de 500 h', Infinity]];
const espera = (h: number) => ESPERAS.find(([, max]) => h <= max)![0];

export const CAMPOS_SUB = ['mo', 'tipo', 'prev', 'station', 'espera', 'desde', 'hasta'] as const;
export type FiltroSub = Record<(typeof CAMPOS_SUB)[number], string[]>;
export const SIN_FILTRO: FiltroSub = { mo: [], tipo: [], prev: [], station: [], espera: [], desde: [], hasta: [] };

export type Total = ReturnType<typeof readTotal>;
export function readTotal(f: ParsedFile) {
  // el lector del WIP pide SECTION_NAME, que este reporte no trae ni se usa aquí: entra vacía
  const w = readWip({ headers: [...f.headers, 'SECTION_NAME'], rows: f.rows }), col = (h: string) => f.headers.findIndex((x) => x.toUpperCase() === h);
  const sn = col('SERIAL_NUMBER'), sh = col('SHIP_NO'), ships = new Map<string, Set<string>>();
  const ship = (v: Cell) => { const s = text(v); return s.toUpperCase() === 'N/A' ? '' : s; };
  for (const r of f.rows) { const s = ship(r[sh]), k = text(r[sn]); if (s) (ships.get(k) ?? ships.set(k, new Set()).get(k)!).add(s); }
  const piezas = [...w.piezas, ...w.terminadas, ...w.ocultas].map((p): PiezaSub => ({ ...p, ship: [...(ships.get(p.serial) ?? [])][0] ?? '',
    tipo: p.blocked ? 'Con falla' : p.station.startsWith('STOCKIN') ? 'En stock' : 'En proceso' }));
  const modelos = [...new Set(piezas.map((p) => p.model))].sort(), porShip = new Map<string, PiezaSub[]>();
  for (const p of piezas) if (p.ship) { const x = porShip.get(p.ship); if (x) x.push(p); else porShip.set(p.ship, [p]); }
  return {
    piezas, modelos, corte: w.corte, missing: SUBTOTAL_REQUIRED.filter((h) => col(h) < 0),
    // lo que no cuadra, para avisar
    malas: w.bad.length, repetidas: w.repetidas, dobles: [...ships.values()].filter((s) => s.size > 1).length, conFalla: piezas.filter((p) => p.ship && p.blocked).length,
    /** Empaques a los que les falta la pieza de un modelo; con más de dos modelos no se sabe cuáles van juntos. */
    incompletos: modelos.length === 2 ? [...porShip.values()].filter((ps) => new Set(ps.map((p) => p.model)).size < 2).flat() : [],
  };
}

/** `sin`: el campo que no se aplica, para que cada gráfica conserve todas sus filas y resalte la elegida. */
export function pasaSub(p: PiezaSub, f: FiltroSub, sin?: keyof FiltroSub) {
  const en = (k: keyof FiltroSub, v: string) => k === sin || !f[k].length || f[k].includes(v), dia = p.at.slice(0, 10);
  return en('mo', p.mo) && en('tipo', p.tipo) && en('prev', p.prev) && en('station', p.station) && en('espera', espera(p.hours)) && (!f.desde[0] || dia >= f.desde[0]) && (!f.hasta[0] || dia <= f.hasta[0]);
}

const grupos = (ps: PiezaSub[], de: (p: PiezaSub) => string) => {
  const m = new Map<string, Record<EstadoSub, number>>();
  for (const p of ps) { const k = de(p), x = m.get(k) ?? m.set(k, { 'En stock': 0, 'En proceso': 0, 'Con falla': 0 }).get(k)!; x[p.tipo]++; }
  return [...m].map(([label, partes]) => ({ label, partes, n: ESTADOS.reduce((s, e) => s + partes[e], 0) })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
};

/** Todo lo que muestra la página, con los mismos filtros. Total y empacadas solo cambian con la orden: los demás filtros describen lo que falta. */
export function porEmpacar({ piezas, modelos }: Total, f: FiltroSub) {
  const pend = piezas.filter((p) => !p.ship), faltan = pend.filter((p) => pasaSub(p, f)), suyas = piezas.filter((p) => !f.mo.length || f.mo.includes(p.mo));
  const m = new Map<string, { mo: string; model: string; qty: number; empacadas: number; total: number; sinIniciar: number; n: Record<string, number> }>();
  const get = (p: PiezaSub) => m.get(`${p.model}|${p.mo}`) ?? m.set(`${p.model}|${p.mo}`, { mo: p.mo, model: p.model, qty: 0, empacadas: 0, total: 0, sinIniciar: 0, n: {} }).get(`${p.model}|${p.mo}`)!;
  for (const p of suyas) { const o = get(p); o.qty++; if (p.ship) o.empacadas++; }
  // una pieza con falla va en su propia columna, junto a su estación
  const libres = faltan.map((p) => (p.blocked ? { ...p, station: p.station + CON_FALLA } : p));
  for (const p of libres) { const o = get(p); o.total++; o.n[p.station] = (o.n[p.station] ?? 0) + 1; }
  const cuenta = (ps: PiezaSub[], t: EstadoSub) => ps.filter((p) => p.tipo === t).length, empacadas = suyas.filter((p) => p.ship).length;
  const avance = new Map<string, { model: string; qty: number; empacadas: number }>();
  for (const p of piezas) { const a = avance.get(p.mo) ?? avance.set(p.mo, { model: p.model, qty: 0, empacadas: 0 }).get(p.mo)!; a.qty++; if (p.ship) a.empacadas++; }
  return {
    faltan, libres, suyas, total: suyas.length, empacadas, estados: Object.fromEntries(ESTADOS.map((t) => [t, cuenta(faltan, t)])) as Record<EstadoSub, number>,
    viejas: faltan.filter((p) => urgente(p.hours)),
    /** Una pieza de cada modelo, de cualquier orden: por eso usa todo el stock y no los filtros. Con otra cantidad de modelos no se calcula. */
    pares: modelos.length === 2 ? Math.min(...modelos.map((x) => cuenta(pend.filter((p) => p.model === x), 'En stock'))) : undefined,
    porOrden: grupos(pend.filter((p) => pasaSub(p, f, 'mo')), (p) => p.mo).map((g) => ({ ...g, ...avance.get(g.label)! })),
    porEstacion: grupos(pend.filter((p) => pasaSub(p, f, 'station')), (p) => p.station),
    porEspera: grupos(pend.filter((p) => pasaSub(p, f, 'espera')), (p) => espera(p.hours)).sort((a, b) => ESPERAS.findIndex(([l]) => l === a.label) - ESPERAS.findIndex(([l]) => l === b.label)),
    estaciones: columnasSub(piezas, libres),
    grupos: modelos.map((model) => ({ model, ordenes: [...m.values()].filter((o) => o.model === model).sort((a, b) => a.mo.localeCompare(b.mo)) })).filter((g) => g.ordenes.length),
  };
}
