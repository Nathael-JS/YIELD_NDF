// WIP (Work in Process): reporte del MES con una fila por pieza y la estación donde está ahora.
// No se estima con el TCQS (no registra la entrada a almacén): se cuenta del archivo y se cruza con el TCQS
// por orden y estación (FPY de la estación junto a las piezas que esperan en ella).
import type { Cell, ParsedFile } from './files.ts';
import type { FlowStage } from '../components/flow.tsx';
import { by, META_FPY, MIN_SAMPLE, periodOf, text, type Rec } from './tcqs.ts';
import { nivel, turno, TURNOS, urgente } from './tiempos.ts';
export { nivel, turno, urgente };
export type { Nivel, Turno } from './tiempos.ts';

export const WIP_REQUIRED = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG'] as const;
/** Opcionales. HOUR: horas en la estación (reporte general); sin ella (reporte por orden) se cuentan hasta la hora de carga.
 * GROUP_NAME: última estación que pasó (de ahí sale el orden de la ruta). LINE_NAME: línea. */
const OPCIONALES = ['HOUR', 'GROUP_NAME', 'LINE_NAME'] as const;
/** Las columnas del WIP que la app usa: al cargar se guarda solo esto en el equipo (de 19, 10). */
export const WIP_COLUMNAS: readonly string[] = [...WIP_REQUIRED, ...OPCIONALES];

/** Línea: en proceso · Hold: retenida · Reparación: R_… o REPAIR · Bonpile: B28M/B30M/B31M (pila de falladas). */
export type Estado = 'Línea' | 'Hold' | 'Reparación' | 'Bonpile';
export interface Pieza {
  serial: string; model: string; mo: string; section: string; station: string;
  /** Estación que acaba de pasar (GROUP_NAME; vacío si el reporte no la trae) y línea. */
  prev: string; line: string;
  /** Llegada a la estación actual, «2026-11-19 08:14:59». */
  at: string; hours: number; blocked: boolean; estado: Estado;
}

/** Empaque: es WIP, pero no se muestra (así se acordó con planta). */
const OCULTAS = new Set(['FG', 'PACK_CTN', 'PACK_PALT']);
/** Orden del flujo por sección; las que no estén van al final. */
export const SECCIONES = ['INPUT', 'SMT', 'PTH', 'ICT', 'TEST', 'ASSY_2', 'SI'];

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
/** «2026/05/21 14:58:21», fecha de Excel o número de serie de Excel → «2026-05-21 14:58:21» (hora de planta, sin zona). */
export function when(v: Cell) {
  if (v instanceof Date) return stamp(v);
  if (typeof v === 'number') return stamp(new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86400) * 1000)); // al segundo: la fracción del día no es exacta
  const m = text(v).match(/^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] ?? '00'}` : '';
}
export const ms = (s: string) => Date.parse(`${s.replace(' ', 'T')}Z`);

export function estadoOf(g: string): Estado {
  if (g.startsWith('HOLD-')) return 'Hold';
  if (/^B\d+M$/.test(g)) return 'Bonpile';
  return g.startsWith('R_') || g.startsWith('REPAIR') ? 'Reparación' : 'Línea';
}

/** Hora local de la PC como «2026-11-23 10:15:00» (misma forma que las horas del MES).
 * shortcut: supone que la PC está en la zona horaria de planta; si se usa desde otra zona, agregar la zona de planta como ajuste. */
export const local = (d = new Date()) => stamp(new Date(d.getTime() - d.getTimezoneOffset() * 6e4));

/** Piezas en proceso (sin terminadas ni empaque), sin filas repetidas, y la hora del corte.
 * Con HOUR: corte = llegada + horas en la estación. Sin HOUR: corte = `cargado` (hora en que se cargó el archivo) o,
 * si no se sabe, el último movimiento; las horas se cuentan hasta el corte. `ultimo` = el movimiento más reciente. */
export function readWip(f: ParsedFile, cargado?: string) {
  const at = Object.fromEntries([...WIP_REQUIRED, ...OPCIONALES].map((c) => [c, f.headers.findIndex((h) => h.toUpperCase() === c)])) as Record<(typeof WIP_REQUIRED)[number] | (typeof OPCIONALES)[number], number>;
  const missing = WIP_REQUIRED.filter((c) => at[c] < 0);
  const conHoras = at.HOUR >= 0;
  const out = {
    piezas: [] as Pieza[], missing, bad: [] as number[], corte: '', ultimo: '', terminadas: [] as Pieza[], ocultas: [] as Pieza[], // aparte, para contarlas con los mismos filtros
    filas: f.rows.length, repetidas: 0, formato: conHoras ? 'general' as const : 'por orden' as const,
    fuente: conHoras ? 'archivo' as const : cargado ? 'carga' as const : 'movimiento' as const,
  };
  if (missing.length) return out;
  // el reporte del MES repite filas idénticas: una pieza por serial (la llegada más reciente)
  const seen = new Map<string, Pieza>();
  let corte = 0;
  f.rows.forEach((r, i) => {
    // sin HOUR en la fila (reporte por orden, o mezclado con uno general): se cuenta después hasta el corte
    const h = conHoras ? text(r[at.HOUR]) : '';
    const p: Pieza = {
      serial: text(r[at.SERIAL_NUMBER]), model: text(r[at.MODEL_NAME]), mo: text(r[at.MO_NUMBER]),
      section: text(r[at.SECTION_NAME]), station: text(r[at.WIP_GROUP]), at: when(r[at.IN_STATION_TIME]),
      hours: h ? Number(h.replace(',', '.')) : -1, // CSV en español: «20,5»; -1 = falta
      prev: at.GROUP_NAME >= 0 ? text(r[at.GROUP_NAME]) : '', line: at.LINE_NAME >= 0 ? text(r[at.LINE_NAME]) : '',
      blocked: !['', '0'].includes(text(r[at.ERROR_FLAG])), estado: 'Línea',
    };
    if (!p.serial || !p.station || !p.at || !Number.isFinite(p.hours)) { out.bad.push(i + 2); return; }
    if (p.hours >= 0) corte = Math.max(corte, ms(p.at) + p.hours * 36e5);
    if (p.at > out.ultimo) out.ultimo = p.at;
    const old = seen.get(p.serial);
    if (old) out.repetidas++;
    if (!old || old.at < p.at) seen.set(p.serial, { ...p, estado: estadoOf(p.station) });
  });
  // filas sin horas: hasta el corte del reporte general si lo hay; si no, hasta la carga (nunca antes del último movimiento)
  if (!corte) corte = ms(cargado && cargado > out.ultimo ? cargado : out.ultimo);
  for (const p of seen.values()) if (p.hours < 0) p.hours = Math.max(0, (corte - ms(p.at)) / 36e5);
  for (const p of seen.values()) {
    if (/STOCKIN|SHIP/.test(p.station) && !p.station.startsWith('HOLD-')) out.terminadas.push(p); // HOLD-STOCKIN: retenida, no terminada (misma regla que server/hxh.js)
    else if (OCULTAS.has(p.station)) out.ocultas.push(p);
    else out.piezas.push(p);
  }
  out.corte = corte ? stamp(new Date(Math.round(corte / 6e4) * 6e4)) : '';
  return out;
}

/** Lugar de cada estación en la ruta, con lo que el reporte dice que pasó antes (GROUP_NAME → WIP_GROUP): 0 = sin antecesor conocido. */
export function ranks(ps: Pieza[]) {
  const next = new Map<string, Set<string>>();
  for (const p of ps) if (p.prev && p.prev !== p.station) (next.get(p.prev) ?? next.set(p.prev, new Set()).get(p.prev)!).add(p.station);
  const r = new Map<string, number>();
  // camino más largo; con tope para que un retrabajo (ruta que regresa) no gire sin fin
  for (let k = 0, changed = true; changed && k <= next.size; k++) {
    changed = false;
    for (const [a, bs] of next) for (const b of bs) {
      const v = (r.get(a) ?? 0) + 1;
      if (v > (r.get(b) ?? 0) && v <= next.size) { r.set(b, v); changed = true; }
    }
  }
  return r;
}

/** Ruta de cada estación: las estaciones unidas por GROUP_NAME → WIP_GROUP forman una; se numeran de la más corta a la más larga
 * (las cortas suelen ser subensambles que alimentan a la línea principal). Sin GROUP_NAME todas quedan en la 0. */
export function rutas(ps: Pieza[], rank = ranks(ps)) {
  const up = new Map<string, string>(), find = (a: string): string => (up.get(a) ?? a) === a ? a : find(up.get(a)!);
  for (const p of ps) if (p.prev && p.prev !== p.station) up.set(find(p.prev), find(p.station));
  if (!up.size) return () => 0; // reporte general: sin ruta, se ordena por piezas
  const len = new Map<string, number>();
  for (const s of new Set(ps.flatMap((p) => [p.station, p.prev]).filter(Boolean))) len.set(find(s), Math.max(len.get(find(s)) ?? 0, rank.get(s) ?? 0));
  const order = [...len].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([root]) => root);
  return (s: string) => order.indexOf(find(s));
}

/** Por orden: piezas en proceso por estado, terminadas y empaque, y la más antigua. */
export function ordenes(ps: Pieza[], terminadas: Pieza[], ocultas: Pieza[]) {
  const m = new Map<string, { mo: string; model: string; n: number; linea: number; hold: number; rep: number; blocked: number; urgent: number; terminadas: number; ocultas: number; max: number }>();
  const get = (p: Pieza) => m.get(p.mo) ?? m.set(p.mo, { mo: p.mo, model: p.model, n: 0, linea: 0, hold: 0, rep: 0, blocked: 0, urgent: 0, terminadas: 0, ocultas: 0, max: 0 }).get(p.mo)!;
  for (const p of ps) {
    const o = get(p);
    o.n++; o.max = Math.max(o.max, p.hours);
    if (p.estado === 'Línea') o.linea++; else if (p.estado === 'Hold') o.hold++; else o.rep++;
    if (p.blocked) o.blocked++;
    if (urgente(p.hours)) o.urgent++;
  }
  for (const p of terminadas) get(p).terminadas++;
  for (const p of ocultas) get(p).ocultas++;
  return [...m.values()].sort((a, b) => b.n - a.n || a.mo.localeCompare(b.mo));
}

export type Ventana = 'hora' | 'turno' | 'dia' | 'semana' | 'todo';
/** Desde cuándo cuenta la ventana, respecto al corte del archivo: llegaron a su estación desde entonces. */
export function desde(corte: string, v: Ventana) {
  const t = ms(corte), d = new Date(t), h = d.getUTCHours(), day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (v === 'hora') return stamp(new Date(t - 36e5));
  if (v === 'turno') {
    // los de planta (turno()): T1 07:00, T2 15:00; fuera de ellos, el tramo pendiente desde las 22:30 (antes de las 7, del día anterior)
    const t = turno(corte), m = h * 60 + d.getUTCMinutes();
    return stamp(new Date(day + (t === 'T1' ? 7 * 36e5 : t === 'T2' ? 15 * 36e5 : (m >= 22 * 60 + 30 ? 0 : -864e5) + 22.5 * 36e5)));
  }
  if (v === 'dia') return stamp(new Date(day));
  if (v === 'semana') return stamp(new Date(day - ((d.getUTCDay() + 6) % 7) * 864e5)); // desde el lunes, como el resto del proyecto
  return '';
}

const mostCommon = (xs: string[]) => { const c = new Map<string, number>(); for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0][0]; };

/** Por estación, en el orden del flujo: piezas por nivel, la más antigua, bloqueadas y el FPY del TCQS (si la prueba ahí). */
export function stations(ps: Pieza[], recs: Rec[]) {
  const fpy = new Map(by(recs, (r) => r.group).map((s) => [s.name, s.fpy]));
  const m = new Map<string, Pieza[]>();
  for (const p of ps) (m.get(p.station) ?? m.set(p.station, []).get(p.station)!).push(p);
  const sec = (s: string) => (SECCIONES.indexOf(s) + SECCIONES.length + 1) % (SECCIONES.length + 1); // sin sección conocida: al final
  const rank = ranks(ps), rk = (s: string) => rank.get(s) ?? 0, ruta = rutas(ps, rank);
  return [...m].map(([name, list]) => {
    const f = fpy.get(name) ?? NaN;
    return {
      name, id: name, section: mostCommon(list.map((p) => p.section)), n: list.length, estado: list[0].estado,
      ok: list.filter((p) => nivel(p.hours) === 'ok').length, warn: list.filter((p) => nivel(p.hours) === 'warn').length,
      bad: list.filter((p) => nivel(p.hours) === 'bad').length, urgent: list.filter((p) => urgente(p.hours)).length,
      blocked: list.filter((p) => p.blocked).length, max: Math.max(...list.map((p) => p.hours)), fpy: f,
      // se acumulan piezas donde el TCQS dice que la estación falla: cuello de botella probable
      cuello: f < META_FPY && list.length >= MIN_SAMPLE,
      piezas: list.sort((a, b) => b.hours - a.hours),
    };
  }).sort((a, b) => sec(a.section) - sec(b.section) || a.section.localeCompare(b.section) || ruta(a.name) - ruta(b.name) || rk(a.name) - rk(b.name) || b.n - a.n); // secciones nuevas juntas; dentro, ruta por ruta y en su orden
}

/** Órdenes que no cruzan: con piezas en el WIP y sin TCQS, y del TCQS sin piezas en proceso. */
export function cruce(ps: Pieza[], recs: Rec[]) {
  const w = new Set(ps.map((p) => p.mo)), t = new Set(recs.flatMap((r) => r.mo.split(',')).filter(Boolean));
  return { soloWip: [...w].filter((x) => !t.has(x)), soloTcqs: [...t].filter((x) => !w.has(x)) };
}

/** Resumen de un corte para el historial: por estación × modelo, piezas en proceso, bloqueadas y horas (promedio y máxima). Sin seriales. */
export function resumenWip(r: Pick<ReturnType<typeof readWip>, 'piezas'>) {
  const m = new Map<string, { estacion: string; modelo: string; piezas: number; bloqueadas: number; horas: number; max: number }>();
  for (const p of r.piezas) {
    const k = `${p.station}\u0000${p.model}`, x = m.get(k) ?? m.set(k, { estacion: p.station, modelo: p.model, piezas: 0, bloqueadas: 0, horas: 0, max: 0 }).get(k)!;
    x.piezas++; x.bloqueadas += p.blocked ? 1 : 0; x.horas += p.hours; x.max = Math.max(x.max, p.hours);
  }
  return [...m.values()].map((x) => ({ ...x, horas: Math.round((x.horas / x.piezas) * 10) / 10, max: Math.round(x.max * 10) / 10 }))
    .sort((a, b) => b.piezas - a.piezas || a.estacion.localeCompare(b.estacion));
}

/** Estructura de flujo (del reporte de yield de producción): Process Stage → Board → Model → Station, en el orden de la ruta. */
export interface Paso { stage: string; board: string; model: string; station: string }


/** Ubica una estación del WIP en la estructura: por modelo + estación; si el modelo no está, por la estación sola (la primera). */
export const ubicar = (pasos: Paso[], model: string, station: string) =>
  pasos.find((p) => p.model === model && p.station === station) ?? pasos.find((p) => p.station === station);

/** Etapa y board de una pieza: reparación y hold (R_ICT, HOLD-FT) van con su estación; una estación que el reporte de yield no trae
 * va a la etapa y board de su modelo; si tampoco está el modelo, a «Sin etapa». La usan el Dashboard, los filtros y la vista WIP. */
export function lugarDe(pasos: Paso[], model: string, station: string) {
  const u = ubicar(pasos, model, station.replace(/^(R_|HOLD-)/, '')) ?? pasos.find((x) => x.model === model);
  return u ? { stage: u.stage, board: u.board } : { stage: 'Sin etapa', board: '' };
}

/** Filtros del Dashboard y de la vista WIP, en cascada: etapa → board → modelo → orden → estación. Cada uno con varios valores (vacío = todos). */
export interface Filtro { stage: string[]; board: string[]; model: string[]; mo: string[]; station: string[] }
export const CAMPOS = ['stage', 'board', 'model', 'mo', 'station'] as const;
export const FILTRO0: Filtro = { stage: [], board: [], model: [], mo: [], station: [] };
/** Las piezas que pasan el filtro y las opciones de cada campo (salen de las piezas que pasan los campos anteriores),
 * con etapas y boards en el orden de la estructura de flujo. */
export function filtrar<P extends { model: string; mo: string; station: string }>(ps: P[], pasos: Paso[], f: Filtro) {
  const lugares = new Map<string, { stage: string; board: string }>(), lugar = (p: P) => {
    const k = `${p.model}\u0000${p.station}`;
    return lugares.get(k) ?? lugares.set(k, lugarDe(pasos, p.model, p.station)).get(k)!;
  };
  const orden = (k: 'stage' | 'board') => (v: string) => { const i = pasos.findIndex((x) => x[k] === v); return i < 0 ? Infinity : i; };
  let resto = ps.map((p) => ({ p, v: { ...lugar(p), model: p.model, mo: p.mo, station: p.station } }));
  const opciones = {} as Record<keyof Filtro, string[]>;
  for (const k of CAMPOS) {
    const vs = [...new Set(resto.map((x) => x.v[k]))];
    opciones[k] = k === 'stage' || k === 'board' ? vs.filter(Boolean).sort((a, b) => orden(k)(a) - orden(k)(b) || a.localeCompare(b)) : vs.sort();
    if (f[k].length) resto = resto.filter((x) => f[k].includes(x.v[k]));
  }
  return { ps: resto.map((x) => x.p), opciones, activos: CAMPOS.filter((k) => f[k].length).length };
}

/** Semana ISO del corte: [«2026-W48», «Sem 48»]. */
export const semana = (corte: string) => periodOf(corte.slice(0, 10), 'semana');

/** Pieza en proceso tal como se guarda en el corte (para la ventana de seriales y los gráficos sin el archivo). */
export const detalleWip = (ps: Pieza[]) => ps.map((p) => ({ serial: p.serial, model: p.model, mo: p.mo, station: p.station, prev: p.prev, at: p.at, hours: Math.round(p.hours * 10) / 10, blocked: p.blocked }));

/** Flujo del Dashboard: las piezas en su etapa → board → estación (con la estructura de flujo), en el orden de la ruta.
 * Tono de cada estación = el de su pieza de en medio (por horas): la mitad o más lleva ese tiempo. Ver dentro cómo se ubican reparaciones, holds y estaciones fuera del reporte. */
/** `todas`: piezas que solo ubican estaciones (sin contar), para que el flujo se vea completo aunque haya filtros. */
export function flujoDe<P extends { model: string; station: string; hours: number }>(pasos: Paso[], ps: P[], todas: P[] = []) {
  const porClave = new Map<string, P[]>(), clave = (a: string, b: string, c: string) => `${a}\u0000${b}\u0000${c}`;
  const extra: Paso[] = [];
  [...ps, ...todas].forEach((p, i) => {
    // reparación y hold (R_ICT, HOLD-FT) van junto a su estación; una estación que el reporte de yield no trae (LINK_CARRIER_B, KANBAN_IN…)
    // va a la etapa y board de su modelo, después de la ruta; si tampoco está el modelo, a «Sin etapa»
    const lugar = { ...lugarDe(pasos, p.model, p.station), model: '', station: p.station };
    if (!pasos.some((x) => x.stage === lugar.stage && x.board === lugar.board && x.station === lugar.station)
      && !extra.some((x) => x.stage === lugar.stage && x.board === lugar.board && x.station === lugar.station)) extra.push(lugar);
    if (i >= ps.length) return; // de `todas`: ubica la estación, no cuenta
    const k = clave(lugar.stage, lugar.board, lugar.station);
    (porClave.get(k) ?? porClave.set(k, []).get(k)!).push(p);
  });
  const sin = extra.filter((x) => x.stage === 'Sin etapa'), dentro = extra.filter((x) => x.stage !== 'Sin etapa');
  const stages: FlowStage[] = [];
  for (const x of [...pasos, ...dentro, ...sin]) {
    const s = stages.find((y) => y.stage === x.stage) ?? (stages.push({ stage: x.stage, boards: [] }), stages[stages.length - 1]);
    const b = s.boards.find((y) => y.board === x.board) ?? (s.boards.push({ board: x.board, stations: [] }), s.boards[s.boards.length - 1]);
    if (b.stations.some((y) => y.station === x.station)) continue;
    const mias = porClave.get(clave(x.stage, x.board, x.station)) ?? [], hs = mias.map((p) => p.hours).sort((a, b) => a - b), med = hs[hs.length >> 1] ?? 0, urgent = hs.filter(urgente).length;
    b.stations.push({ station: x.station, n: mias.length, tone: hs.length ? nivel(med) : 'idle', urgent, seg: [...(['ok', 'warn', 'bad'] as const).map((k) => hs.filter((h) => nivel(h) === k && !urgente(h)).length), urgent], med, max: hs.at(-1) ?? 0 });
  }
  return { stages, piezasDe: (stage: string, board: string, station: string) => porClave.get(clave(stage, board, station)) ?? [] };
}

/** Dimensiones de los gráficos del Dashboard. */
export type Dim = 'station' | 'model' | 'mo' | 'prev' | 'tiempo' | 'serial';
export const RANGOS: [string, number][] = [['< 2 h', 2], ['2–8 h', 8], ['8–20 h', 20], ['20–48 h', 48], ['2–4 d', 96], ['4–7 d', 168], ['1–2 sem', 336], ['> 2 sem', Infinity]];
/** Grupos para un gráfico: por estación, modelo, orden o última estación (de mayor a menor), por rango de tiempo (en orden)
 * o una pieza por grupo, de la más vieja a la más nueva (serial). `value` = piezas, salvo en serial (horas). */
export function agrupar<P extends { serial: string; model: string; mo: string; station: string; prev: string; hours: number }>(ps: P[], dim: Dim) {
  if (dim === 'serial') return [...ps].sort((a, b) => b.hours - a.hours).map((p) => ({ label: p.serial, value: Math.round(p.hours * 10) / 10, ps: [p] }));
  if (dim === 'tiempo') return RANGOS.map(([label, max], i) => {
    const xs = ps.filter((p) => p.hours < max && p.hours >= (i ? RANGOS[i - 1][1] : 0));
    return { label, value: xs.length, ps: xs };
  });
  const m = new Map<string, P[]>();
  for (const p of ps) { const k = p[dim] || '(sin dato)'; (m.get(k) ?? m.set(k, []).get(k)!).push(p); }
  return [...m].map(([label, xs]) => ({ label, value: xs.length, ps: xs })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/** Histórico: un punto por turno (día + T1/T2) o por semana, con el último corte de cada uno (cómo cerró). Los cortes vienen de más nuevo a más viejo. */
export function tendencia<C extends { corte: string; piezas: number; bloqueadas: number }>(cortes: C[], por: 'turno' | 'semana', solo?: 'T1' | 'T2') {
  const m = new Map<string, { label: string; c: C }>();
  for (const c of [...cortes].sort((a, b) => a.corte.localeCompare(b.corte))) {
    const t = turno(c.corte);
    if (por === 'turno' && (t === 'pendiente' || (solo && t !== solo))) continue; // 22:30–07:00 aún sin definir
    const [k, label] = por === 'semana' ? semana(c.corte) : [`${c.corte.slice(0, 10)} ${t}`, `${+c.corte.slice(8, 10)}/${+c.corte.slice(5, 7)} ${t}`];
    m.set(k, { label, c }); // el último del grupo gana
  }
  return [...m.values()];
}

/** Comparativa de dos cortes: piezas y bloqueadas por estación (sumando modelos), y el cambio; de mayor a menor cambio. */
export function cambioPorEstacion(antes: { estacion: string; piezas: number; bloqueadas: number }[], despues: typeof antes) {
  const m = new Map<string, { estacion: string; antes: number; despues: number; bloqAntes: number; bloqDespues: number }>();
  const add = (r: (typeof antes)[number], cual: 'antes' | 'despues') => {
    const x = m.get(r.estacion) ?? m.set(r.estacion, { estacion: r.estacion, antes: 0, despues: 0, bloqAntes: 0, bloqDespues: 0 }).get(r.estacion)!;
    x[cual] += r.piezas; if (cual === 'antes') x.bloqAntes += r.bloqueadas; else x.bloqDespues += r.bloqueadas;
  };
  antes.forEach((r) => add(r, 'antes')); despues.forEach((r) => add(r, 'despues'));
  return [...m.values()].map((x) => ({ ...x, cambio: x.despues - x.antes })).sort((a, b) => Math.abs(b.cambio) - Math.abs(a.cambio) || a.estacion.localeCompare(b.estacion));
}

/** Ventana de Hora por hora: el turno del día del corte (T1 07:00–15:00, T2 15:00–22:30) o las últimas 8, 12 o 24 horas hasta el corte. */
export type VentanaHoras = 'T1' | 'T2' | '8' | '12' | '24';
export function ventanaHoras(corte: string, v: VentanaHoras) {
  if (v === 'T1' || v === 'T2') return { ini: ms(`${corte.slice(0, 10)} 00:00:00`) + TURNOS[v].ini * 6e4, horas: 8 };
  const horas = Number(v);
  return { ini: Math.ceil(ms(corte) / 36e5) * 36e5 - horas * 36e5, horas };
}

/** Las mismas horas del turno anterior: T1 → T2 del día antes, T2 → T1 del mismo día; 8, 12 o 24 h → las horas justo antes. */
export const colsAnterior = (cols: string[], v: VentanaHoras) => porHora([], ms(`${cols[0]}:00:00`) - (v === 'T1' ? 16 : v === 'T2' ? 8 : cols.length) * 36e5, cols.length).cols;

/** Avance entre cortes: por cada hora, el último corte guardado en ella; por clave (etapa · board · estación), las piezas de ese corte
 * y el cambio contra el corte anterior de la ventana. `filas` ya viene filtrado y con su clave. */
export function avance(cortes: { corte: string; filas: { k: string; piezas: number }[] }[], cols: string[]) {
  const porCol = cols.map((c) => cortes.filter((x) => x.corte.slice(0, 13) === c).sort((a, b) => b.corte.localeCompare(a.corte))[0]);
  const cuenta = porCol.map((c) => c && c.filas.reduce((m, r) => m.set(r.k, (m.get(r.k) ?? 0) + r.piezas), new Map<string, number>()));
  const serie = (xs: (number | undefined)[]) => { let ant: number | undefined; return xs.map((v) => { const d = v === undefined || ant === undefined ? undefined : v - ant; if (v !== undefined) ant = v; return { v, d }; }); };
  const total = serie(cuenta.map((m) => m && [...m.values()].reduce((a, b) => a + b, 0)));
  const hay = total.filter((x) => x.v !== undefined);
  return {
    porCol, total, claves: new Set(cuenta.flatMap((m) => (m ? [...m.keys()] : []))),
    de: (k: string) => serie(cuenta.map((m) => m && (m.get(k) ?? 0))),
    /** del primer al último corte de la ventana */
    cambio: hay.length > 1 ? hay.at(-1)!.v! - hay[0].v! : undefined,
  };
}

/** Armado terminado: de WC_KIT_PRESSURE (o R_WC_KIT_PRESSURE) a STOCKIN. Los demás STOCKIN son paradas antes de otra línea (cambio de serial).
 * Misma regla que `termina` en server/hxh.js. */
export const terminaArmado = (desde: string, hacia: string) => /WC_KIT_PRESSURE$/.test(desde) && /STOCKIN|SHIP/.test(hacia) && !hacia.startsWith('HOLD-');

/** Producción por hora (Dashboard): piezas que avanzaron de una estación a otra en cada hora (HxH, por su hora de llegada)
 * y cuántas de ellas terminaron el armado (terminaArmado). Estado de cada hora contra el promedio de las horas con datos (hasta el último corte):
 * sin movimiento (tiempo muerto) · baja (< 50 %) · normal · alza (> 125 %); después del último corte, sin datos. */
export type EstadoHora = 'muerto' | 'baja' | 'normal' | 'alza' | 'est' | 'sin';
/** `conCorte`: horas con un WIP cargado. Sin corte en esa hora, el valor es estimado (`est`): una pieza que se movió dos veces entre
 * cortes separados cuenta solo su última llegada, así que no se califica (ni tiempo muerto ni baja). */
/** `meta` (piezas por hora, Piso): si se da, cada hora es alza (llegó a la meta) o baja (no llegó) en lugar de compararse contra el promedio. */
export function produccion(movs: { desde: string; hacia: string; hora: string; n: number }[], cols: string[], hasta: string, conCorte?: Set<string>, meta?: number) {
  const por = cols.map((hora) => ({ hora, avance: 0, terminadas: 0 }));
  for (const m of movs) {
    const i = cols.indexOf(m.hora);
    if (i < 0 || !m.desde || !m.hacia || m.desde === m.hacia) continue; // entradas, salidas y reingresos no son avance
    por[i].avance += m.n;
    if (terminaArmado(m.desde, m.hacia)) por[i].terminadas += m.n;
  }
  const con = por.filter((p) => p.hora <= hasta), prom = con.length ? con.reduce((t, p) => t + p.avance, 0) / con.length : 0;
  const estado = (p: (typeof por)[number]): EstadoHora => (p.hora > hasta ? 'sin' : conCorte && !conCorte.has(p.hora) ? 'est' : !p.avance ? 'muerto' : meta ? (p.avance >= meta ? 'alza' : 'baja') : p.avance < prom * 0.5 ? 'baja' : p.avance > prom * 1.25 ? 'alza' : 'normal');
  return { horas: por.map((p) => ({ ...p, estado: estado(p) })), prom };
}

/** Qué modelos avanzaron en cada hora, de más a menos (la misma regla de avance que `produccion`). */
export function modelosPorHora(movs: { desde: string; hacia: string; hora: string; n: number; modelo: string }[]) {
  const m = new Map<string, Map<string, number>>();
  for (const x of movs) {
    if (!x.desde || !x.hacia || x.desde === x.hacia) continue;
    const h = m.get(x.hora) ?? m.set(x.hora, new Map()).get(x.hora)!;
    h.set(x.modelo, (h.get(x.modelo) ?? 0) + x.n);
  }
  return new Map([...m].map(([h, por]) => [h, [...por].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))]));
}

/** Rango aceptable por hora en el Piso: el de la pantalla (mínimo y máximo) o, si no hay, la meta ±15 % (sin meta, el promedio ±15 %). */
export function rangoPiso(meta: number | undefined, prom: number, rango?: [number, number]): [number, number] {
  if (rango) return rango;
  const c = meta || prom;
  return [Math.round(c * 0.85), Math.round(c * 1.15)];
}
/** Dónde cae una hora contra el rango. */
export const enRango = (v: number, [lo, hi]: [number, number]) => (v < lo ? 'bajo' : v > hi ? 'alto' : 'ok') as 'bajo' | 'ok' | 'alto';

/** Llegadas del turno desde un solo WIP (sin HxH): cada pieza cuenta una vez en la hora en que llegó a su estación actual,
 * con la forma de un movimiento para `produccion()`. Las que llegaron antes o después de `cols` no cuentan (no se movieron en el turno).
 * shortcut: una pieza que avanzó varias veces en el turno cuenta una sola vez (su última llegada); con dos WIP, el HxH las cuenta todas. */
export function llegadas(ps: Pick<Pieza, 'prev' | 'station' | 'at'>[], cols: string[]) {
  const en = new Set(cols);
  return ps.filter((p) => en.has(p.at.slice(0, 13))).map((p) => ({ desde: p.prev && p.prev !== p.station ? p.prev : 'ENTRADA', hacia: p.station, hora: p.at.slice(0, 13), n: 1 }));
}

/** Comparativas: piezas que avanzaron por hora en dos grupos de días (un día contra otro, o una semana contra otra). Con varios
 * días, el promedio de los días que tienen datos. `horas`: «07», «08»… */
export function comparar(dias: { hora: string; avance: number }[], a: string[], b: string[], horas: string[]) {
  const val = (fs: string[], h: string) => {
    const con = fs.filter((f) => dias.some((d) => d.hora.startsWith(f)));
    return con.length ? Math.round(con.reduce((t, f) => t + dias.filter((d) => d.hora === `${f} ${h}`).reduce((s, d) => s + d.avance, 0), 0) / con.length) : 0;
  };
  return horas.map((h) => ({ h, a: val(a, h), b: val(b, h) }));
}

/** Reproducir: piezas de una estación en cada hora. Con corte en esa hora, el valor real; sin corte, una estimación: el valor de la
 * hora anterior más las que entraron y menos las que salieron según el HxH (`est`). Antes del primer corte y después del último no hay valor. */
export function reproducir(serie: { v?: number }[], movs: ({ e: number; s: number } | undefined)[]) {
  let ant: number | undefined;
  const ultimo = serie.map((x) => x.v !== undefined).lastIndexOf(true); // después del último corte no hay movimientos: no se estima
  return serie.map((x, i) => {
    if (x.v !== undefined) return { v: (ant = x.v), est: false };
    if (ant === undefined || i > ultimo) return { v: undefined, est: false };
    ant = Math.max(0, ant + (movs[i]?.e ?? 0) - (movs[i]?.s ?? 0));
    return { v: ant, est: true };
  });
}

/** Cortes desfasados: se subieron después de otro con un corte más nuevo (cargados fuera de orden). No tienen HxH
 * y Hora por hora solo los muestra si se piden, con aviso. */
export function desfasados<C extends { id: number; corte: string; subida: string }>(cortes: C[]) {
  const out = new Set<number>();
  let max = '';
  for (const c of [...cortes].sort((a, b) => a.subida.localeCompare(b.subida) || a.id - b.id)) { if (c.corte < max) out.add(c.id); else max = c.corte; }
  return out;
}

/** Hora por hora: `horas` horas desde `ini` (ms, ver `ventanaHoras`); por estación, las piezas que llegaron en cada hora y siguen ahí
 * (sale de la hora de llegada, IN_STATION_TIME). `antes`: las que llegaron antes de la ventana. */
export function porHora<P extends { station: string; at: string }>(ps: P[], ini: number, horas = 12) {
  const fin = ini + horas * 36e5;
  const cols = Array.from({ length: horas }, (_, i) => stamp(new Date(ini + i * 36e5)).slice(0, 13)); // «2026-11-27 09»
  const filas = new Map<string, { horas: P[][]; antes: number }>();
  for (const p of ps) {
    const f = filas.get(p.station) ?? filas.set(p.station, { horas: cols.map(() => []), antes: 0 }).get(p.station)!;
    const t = ms(p.at.length === 16 ? `${p.at}:00` : p.at);
    if (!(t >= ini)) f.antes++; // incluye llegadas sin hora
    else if (t < fin) f.horas[Math.floor((t - ini) / 36e5)].push(p);
  }
  return { cols, filas };
}

/** Piso (0.98): los filtros de la TV y los grupos que se turnan: cada valor de los filtros con más de uno (los demás filtran
 * a todos); sin eso, un solo grupo (`undefined`). */
export const CAMPOS_PISO = [['model', 'Modelo', 'Todos'], ['mo', 'MO', 'Todas'], ['station', 'Estación', 'Todas']] as const;
export type CampoPiso = (typeof CAMPOS_PISO)[number][0];
/** Filtros guardados de una TV: quita los valores que ya no vienen en el WIP (si no queda ninguno, los deja: la TV muestra 0). */
export const vigentes = (f: Record<CampoPiso, string[]>, ps: { model: string; mo: string; station: string }[]) =>
  Object.fromEntries(CAMPOS_PISO.map(([k]) => { const hay = f[k].filter((v) => ps.some((p) => p[k] === v)); return [k, hay.length ? hay : f[k]]; })) as Record<CampoPiso, string[]>;

export const gruposDe = (f: Record<CampoPiso, string[]>) => {
  const gs = CAMPOS_PISO.flatMap(([k, label]) => (f[k].length > 1 ? f[k].map((v) => ({ k, label, v })) : []));
  return gs.length ? gs : [undefined];
};

/** Cuello de botella: la estación que más piezas junta, si tiene más del 25 % del WIP y su promedio pasa de 8 h (con 10 piezas o más). */
export function cuello<T extends { station: string; hours: number }>(ps: T[]) {
  if (ps.length < 10) return undefined;
  const g = new Map<string, T[]>();
  for (const p of ps) (g.get(p.station) ?? g.set(p.station, []).get(p.station)!).push(p);
  const [station, xs] = [...g].sort((a, b) => b[1].length - a[1].length)[0];
  const suma = (zs: T[]) => zs.reduce((t, p) => t + p.hours, 0), prom = suma(xs) / xs.length, pct = xs.length / ps.length;
  return pct > 0.25 && prom > 8 ? { station, ps: xs, pct, prom, resto: ps.length > xs.length ? (suma(ps) - suma(xs)) / (ps.length - xs.length) : 0 } : undefined;
}

/** La estación de la línea que más frena: el cuello de botella si lo hay; si no, la que suma más horas de espera entre todas sus piezas (con más de una estación). */
export function atasco<T extends { station: string; hours: number }>(ps: T[]) {
  const linea = ps.filter((p) => estadoOf(p.station) === 'Línea'), h = new Map<string, number>();
  for (const p of linea) h.set(p.station, (h.get(p.station) ?? 0) + p.hours);
  if (h.size < 2) return undefined;
  const c = cuello(linea);
  return { station: c?.station ?? [...h].sort((a, b) => b[1] - a[1])[0][0], cuello: !!c };
}

/** Hora estimada del siguiente corte: el último más lo que suele pasar entre dos (la mediana de los últimos, de 10 min a 4 h). Con menos de tres
 * lapsos así no se estima. `cortes`: del más nuevo al más viejo. */
export function proximoCorte(cortes: { corte: string }[]) {
  const ts = cortes.slice(0, 13).map((c) => ms(c.corte)), gs = ts.slice(1).map((t, i) => ts[i] - t).filter((g) => g >= 6e5 && g <= 4 * 36e5).sort((a, b) => a - b);
  return gs.length < 3 ? undefined : stamp(new Date(ts[0] + gs[gs.length >> 1])).slice(0, 16);
}
/** Piezas que avanzaron de una estación a otra (sin entradas, salidas ni reingresos). */
export const avanzaron = (movs: { desde: string; hacia: string; n: number }[]) => movs.reduce((t, m) => t + (m.desde && m.hacia && m.desde !== m.hacia ? m.n : 0), 0);

/** Sin los cortes parciales de en medio (WIP de una sola orden, aunque sean dos seguidos): menos de la mitad que el mayor de los 3 de antes y que el de los 3 de después. */
export const sinHuecos = <C extends { piezas: number }>(cs: C[]) => {
  const mayor = (xs: C[]) => Math.max(0, ...xs.map((x) => x.piezas));
  return cs.filter((c, i) => c.piezas >= Math.min(mayor(cs.slice(Math.max(0, i - 3), i)), mayor(cs.slice(i + 1, i + 4))) / 2);
};
/** ¿Sube, baja o sigue igual? El último valor contra el promedio de los 6 anteriores (o los que haya); menos de 5 % es estable. */
export function rumboWip(vs: number[]) {
  const antes = vs.slice(-7, -1), prom = antes.reduce((a, b) => a + b, 0) / antes.length;
  return rumbo(vs.at(-1)!, prom);
}
export function rumbo(ahora: number, antes: number): 'sube' | 'baja' | 'estable' | undefined {
  if (!antes) return undefined; // sin anteriores (NaN) o todos en 0
  const x = ahora / antes - 1;
  return x >= 0.05 ? 'sube' : x <= -0.05 ? 'baja' : 'estable';
}

/** Qué turno es un corte (fecha + turno); el de noche cruza la medianoche: antes de las 07:00 cuenta con la fecha del día anterior. */
export const claveTurno = (corte: string) => { const t = turno(corte); return (t === 'pendiente' && corte.slice(11, 13) < '07' ? stamp(new Date(ms(corte) - 864e5)) : corte).slice(0, 10) + t; };

/** WIP contra otro corte (el último del turno anterior): total de antes, cambio y las estaciones que más subieron y bajaron. */
export function contra(ahora: { station: string }[], antes: { station: string; piezas: number }[]) {
  const m = new Map<string, number>();
  for (const r of antes) m.set(r.station, (m.get(r.station) ?? 0) - r.piezas);
  for (const p of ahora) m.set(p.station, (m.get(p.station) ?? 0) + 1);
  const ds = [...m].filter(([, d]) => d).sort((a, b) => b[1] - a[1]), total = antes.reduce((t, r) => t + r.piezas, 0);
  return { antes: total, cambio: ahora.length - total, sube: ds.filter(([, d]) => d > 0).slice(0, 3), baja: ds.filter(([, d]) => d < 0).reverse().slice(0, 3) };
}

/** «Actualizar» en Carga: contra el WIP anterior, solo las piezas nuevas o que cambiaron (estación, modelo, orden, anterior, llegada,
 * retenida, o pasaron de en proceso a terminadas) y los seriales que ya no están. El tiempo en la estación no cuenta: el servidor lo suma. */
type Fila = ReturnType<typeof detalleWip>[number];
export function cambiosWip(antes: { detalle: Fila[]; fin: Fila[] }, ahora: { detalle: Fila[]; fin: Fila[] }) {
  const k = (p: Fila, l: string) => [l, p.model, p.mo, p.station, p.prev, p.at, p.blocked].join('\u0000'), m = new Map<string, string>();
  antes.detalle.forEach((p) => m.set(p.serial, k(p, 'd'))); antes.fin.forEach((p) => m.set(p.serial, k(p, 'f')));
  const hay = new Set([...ahora.detalle, ...ahora.fin].map((p) => p.serial));
  return { detalle: ahora.detalle.filter((p) => m.get(p.serial) !== k(p, 'd')), fin: ahora.fin.filter((p) => m.get(p.serial) !== k(p, 'f')), quitar: [...m.keys()].filter((s) => !hay.has(s)) };
}

/** WIP por orden del MES (.xls): una fila por MO con sus piezas en cada estación. Lo que no es estación son estas columnas. */
export const WIPMO_REQUIRED: readonly string[] = ['MO', 'MODEL', 'SAP_MODEL_NAME', 'PLAN_CODE', 'MO QTY', 'ON_LINE'];
const NO_ESTACION = new Set([...WIPMO_REQUIRED, 'JOB_QTY', 'VERSION', 'NOTE', 'TOTAL_GOOD_QTY', 'TOTAL_HOLD_QTY', 'Total', 'SubTotal', 'Not input QTY']);
export function readWipMo(f: { headers: string[]; rows: unknown[][] }) {
  const col = (h: string) => f.headers.indexOf(h), txt = (r: unknown[], h: string) => String(r[col(h)] ?? '').trim();
  const num = (r: unknown[], j: number) => Number(String(r[j] ?? '').replace(/,/g, '')) || 0, nh = (r: unknown[], h: string) => (col(h) < 0 ? 0 : num(r, col(h)));
  const est = f.headers.map((h, j) => [h, j] as const).filter(([h]) => h && !NO_ESTACION.has(h));
  // la fila de totales del final no trae modelo
  return f.rows.filter((r) => txt(r, 'MO') && txt(r, 'MODEL')).map((r) => ({
    mo: txt(r, 'MO'), model: txt(r, 'MODEL'), qty: nh(r, 'MO QTY'), buenas: nh(r, 'TOTAL_GOOD_QTY'), hold: nh(r, 'TOTAL_HOLD_QTY'), sinIniciar: nh(r, 'Not input QTY'),
    estaciones: est.map(([estacion, j]) => ({ estacion, n: num(r, j) })).filter((x) => x.n > 0),
  }));
}

/** Vínculos de subensambles (MES): cada serie ya usada y el ensamble donde quedó (SN_LINK). SWB y MGMT de un mismo ensamble comparten SN_LINK. */
export const VINC_REQUIRED: readonly string[] = ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'];
/** Las que se guardan en el equipo: con las opcionales sale «Stock y ensamble» (ensambles.ts). */
export const VINC_COLUMNAS: readonly string[] = [...VINC_REQUIRED, 'MO_NUMBER', 'GROUP_NAME', 'IN_STATION_TIME'];
/** Terminada con ERROR_FLAG distinto de 0: está en stock, pero no se puede usar; va en su propia columna, con las retenidas. */
export const CON_FALLA = ' (con falla)';
export type TipoSub = 'proceso' | 'rep' | 'hold' | 'stock';
export const tipoSub = (e: string): TipoSub => (e.startsWith('HOLD-') || e.endsWith(CON_FALLA) ? 'hold' : /STOCKIN|SHIP/.test(e) ? 'stock' : estadoOf(e) === 'Línea' ? 'proceso' : 'rep');

/** Las estaciones de `ps` en el orden de la ruta de `todas`, cada R_ y HOLD- junto a su estación; el stock, al final. */
export function columnasSub(todas: Pieza[], ps: Pieza[]) {
  const rank = ranks(todas), base = (e: string) => e.replace(CON_FALLA, '').replace(/^(HOLD-|R_)+/, ''), lugar = (e: string) => (tipoSub(e) === 'stock' ? Infinity : rank.get(base(e)) ?? 0);
  return [...new Set(ps.map((p) => p.station))].sort((a, b) => (lugar(a) === lugar(b) ? 0 : lugar(a) - lugar(b)) || base(a).localeCompare(base(b)) || a.length - b.length);
}

/** Subensambles sin consumir, por modelo → orden × estación. Los modelos salen de los vínculos; del WIP se quitan las series ya vinculadas.
 * Del WIP por orden (opcional): cantidad y «Not input QTY», que trae las órdenes que aún no tienen series. `mos`: solo esas órdenes (vacío = todas). */
export function subensambles(ps: Pieza[], vinc: { headers: string[]; rows: unknown[][] }, os: ReturnType<typeof readWipMo> = [], mos: string[] = []) {
  const col = (h: string) => vinc.headers.findIndex((x) => x.toUpperCase() === h), txt = (r: unknown[], h: string) => String(r[col(h)] ?? '').trim();
  const modelos = new Set(vinc.rows.map((r) => txt(r, 'MODEL_NAME')).filter(Boolean));
  const consumidos = new Set(vinc.rows.filter((r) => !['', 'N/A', 'STOCKIN'].includes(txt(r, 'SN_LINK').toUpperCase())).map((r) => txt(r, 'SERIAL_NUMBER')));
  const m = new Map<string, { mo: string; model: string; qty?: number; sinIniciar: number; total: number; n: Record<string, number> }>();
  const get = (model: string, mo: string) => m.get(`${model}|${mo}`) ?? m.set(`${model}|${mo}`, { mo, model, sinIniciar: 0, total: 0, n: {} }).get(`${model}|${mo}`)!;
  const en = (mo: string) => !mos.length || mos.includes(mo);
  const todas = ps.filter((p) => modelos.has(p.model)).map((p) => (p.blocked && tipoSub(p.station) === 'stock' ? { ...p, station: p.station + CON_FALLA } : p)), suyas = todas.filter((p) => en(p.mo)), libres = suyas.filter((p) => !consumidos.has(p.serial));
  for (const p of libres) { const o = get(p.model, p.mo); o.n[p.station] = (o.n[p.station] ?? 0) + 1; o.total++; }
  for (const x of os) {
    if (!modelos.has(x.model) || !en(x.mo) || (!x.sinIniciar && !m.has(`${x.model}|${x.mo}`))) continue;
    const o = get(x.model, x.mo); o.total += x.sinIniciar - o.sinIniciar; o.qty = x.qty; o.sinIniciar = x.sinIniciar; // orden repetida: cuenta una vez
  }
  const estaciones = columnasSub(todas, libres);
  const grupos = [...modelos].sort().map((model) => ({ model, ordenes: [...m.values()].filter((o) => o.model === model).sort((a, b) => a.mo.localeCompare(b.mo)) })).filter((g) => g.ordenes.length);
  const cuenta = (t: TipoSub, model?: string) => libres.filter((p) => tipoSub(p.station) === t && (!model || p.model === model)).length;
  return {
    grupos, estaciones, libres, enWip: todas.length, consumidas: suyas.length - libres.length, usadas: suyas.filter((p) => consumidos.has(p.serial)),
    stock: cuenta('stock'), rep: cuenta('rep'), hold: cuenta('hold'), proceso: cuenta('proceso'),
    /** Un ensamble lleva una pieza de cada modelo: manda el que tiene menos en stock. Con más de dos modelos no se sabe cuáles van juntos;
     * con órdenes elegidas tampoco se calcula: la pieza del otro modelo puede ser de otra orden. */
    posibles: modelos.size === 2 && !mos.length ? Math.min(...[...modelos].map((x) => cuenta('stock', x))) : undefined,
  };
}

/** Resumen de Subensambles para guardar por día: una fila por modelo y orden, sin series. `sin_iniciar` null = no había WIP por orden. */
export type FilaSub = { modelo: string; orden: string; stock: number; proceso: number; rep: number; hold: number; consumidas: number; sin_iniciar: number | null };
export function resumenSub(d: Pick<ReturnType<typeof subensambles>, 'grupos' | 'usadas'>, conMo: boolean) {
  const m = new Map<string, FilaSub>();
  const get = (modelo: string, orden: string) => m.get(`${modelo}|${orden}`) ?? m.set(`${modelo}|${orden}`, { modelo, orden, stock: 0, proceso: 0, rep: 0, hold: 0, consumidas: 0, sin_iniciar: conMo ? 0 : null }).get(`${modelo}|${orden}`)!;
  for (const g of d.grupos) for (const o of g.ordenes) {
    const x = get(g.model, o.mo);
    if (conMo) x.sin_iniciar = o.sinIniciar;
    for (const [e, k] of Object.entries(o.n)) x[tipoSub(e)] += k;
  }
  for (const p of d.usadas) get(p.model, p.mo).consumidas++;
  return [...m.values()];
}

/** Un día guardado contra el día guardado anterior, por modelo y orden. Las órdenes que ya no vienen salen en 0. */
export function diaSub<T extends FilaSub & { dia: string }>(filas: T[], dia: string) {
  const antes = filas.reduce((m, f) => (f.dia < dia && f.dia > m ? f.dia : m), ''), k = (f: FilaSub) => `${f.modelo}|${f.orden}`;
  const hoy = new Map(filas.filter((f) => f.dia === dia).map((f) => [k(f), f])), ayer = new Map(filas.filter((f) => antes && f.dia === antes).map((f) => [k(f), f]));
  const ordenes = [...new Map([...ayer, ...hoy]).values()].map((f) => ({ modelo: f.modelo, orden: f.orden, hoy: hoy.get(k(f)), ayer: ayer.get(k(f)) }))
    .sort((a, b) => a.modelo.localeCompare(b.modelo) || a.orden.localeCompare(b.orden));
  return { antes, ordenes };
}

/** Bonepile por día, de lo más viejo a lo más nuevo: piezas por modelo en [B28M, B30M, otras]. De cada día vale el último corte; se salta el que trae
 * menos de la mitad de piezas que el mayor de ese día (un WIP de una sola orden no es todo el piso). */
export function bonepile(cortes: { corte: string; piezas: number; bonepile: { estacion: string; modelo: string; piezas: number }[] }[]) {
  const dias = new Map<string, typeof cortes>();
  for (const c of cortes) { const d = c.corte.slice(0, 10); dias.set(d, [...(dias.get(d) ?? []), c]); }
  return [...dias].sort(([a], [b]) => a.localeCompare(b)).map(([dia, cs]) => {
    const mayor = Math.max(...cs.map((c) => c.piezas)), c = cs.filter((x) => x.piezas * 2 >= mayor).reduce((a, b) => (b.corte > a.corte ? b : a)), modelos: Record<string, number[]> = {};
    for (const x of c.bonepile) (modelos[x.modelo] ??= [0, 0, 0])[x.estacion === 'B28M' ? 0 : x.estacion === 'B30M' ? 1 : 2] += x.piezas;
    return { dia, corte: c.corte, piezas: c.piezas, modelos };
  });
}

/** Entradas y salidas de reparación por día o por semana, de lo más viejo a lo más nuevo. `falta`: hay horas de antes de 2.31 cuyos movimientos
 * ya se vaciaron, así que el total está incompleto. */
export function reparacion(dias: { hora: string; movimientos: number; rep_in: number | null; rep_out: number | null }[], por: 'dia' | 'semana') {
  const m = new Map<string, { k: string; label: string; entradas: number; salidas: number; falta: boolean }>();
  for (const d of dias) {
    if (!d.movimientos) continue;
    const f = d.hora.slice(0, 10), [k, label] = por === 'dia' ? [f, `${f.slice(8)}/${f.slice(5, 7)}`] : semana(f);
    const x = m.get(k) ?? m.set(k, { k, label, entradas: 0, salidas: 0, falta: false }).get(k)!;
    x.entradas += d.rep_in ?? 0; x.salidas += d.rep_out ?? 0; x.falta ||= d.rep_in === null;
  }
  return [...m.values()].sort((a, b) => a.k.localeCompare(b.k));
}
