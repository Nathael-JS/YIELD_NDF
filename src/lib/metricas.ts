// Fase 4 (2.73): las métricas que contesta /api/v1/metrics/*. No hay fórmulas nuevas aquí: arma las de tcqs, fails, wip y fallas, y lo usan
// igual el servidor (server/metricas.js, con lo guardado en la base) y el navegador (con el archivo), para compararlos en Validación.
import { ndfStations, top80 } from './fails.ts';
import { deQc, grano, reporte, type Entrada } from './fallas.ts';
import type { Reparacion } from './reparaciones.ts';
import { by, fromDb, readTcqs, rty, totals, type DbRow, type Rec } from './tcqs.ts';
import { TURNOS } from './tiempos.ts';
import { estadoOf, llegadas, ms, porHora, produccion, turno, ventanaHoras, type Pieza, type VentanaHoras } from './wip.ts';

/** `umbral_pareto` %; `ventana_dias`: el rango si no se piden fechas; `peso_ndf` 0–1; `ventana_min`: hasta cuándo dos horas son parecidas. */
export interface Parametros { umbral_pareto: number; ventana_dias: number; peso_ndf: number; ventana_min: number }

/** Las filas guardadas de Yield, leídas como el TCQS (lo que hacen las pantallas con el historial). */
export const deBase = (rows: DbRow[]) => readTcqs(fromDb(rows)).records;
const suma = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

/** `ajustado`: el NDF cuenta como pase según su peso (0 = FPY, 1 = Final Yield). Campo aparte: no cambia ningún yield. */
export function metYield(rs: Rec[], peso: number) {
  const t = totals(rs), estaciones = by(rs, (r) => r.group);
  return { ...t, rty: rty(estaciones), ajustado: t.input ? ((t.fp + peso * t.sp) / t.input) * 100 : NaN, estaciones };
}

/** `real` y `pend` necesitan FAIL_QTY, que no se guarda en la base: desde ahí quedan en NaN (null en JSON). */
export function metNdf(rs: Rec[]) { const estaciones = ndfStations(rs); return { ndf: suma(estaciones.map((e) => e.ndf)), ff: suma(estaciones.map((e) => e.ff)), estaciones }; }

/** De un corte, desde su resumen por estación × modelo (lo conserva aunque ya no tenga sus piezas). */
export function metWip<R extends { estacion: string; piezas: number; bloqueadas: number }>(resumen: R[], terminadas: number) {
  const estados = { 'Línea': 0, Reparación: 0, Hold: 0, Bonpile: 0 };
  for (const r of resumen) estados[estadoOf(r.estacion)] += r.piezas;
  return { piezas: suma(resumen.map((r) => r.piezas)), bloqueadas: suma(resumen.map((r) => r.bloqueadas)), terminadas, estados, resumen };
}

/** Las horas que abarca la ventana de un corte; sin ventana, su turno (o las últimas 12 h), como el Piso. */
export function horasDe(corte: string, ventana?: VentanaHoras) {
  const t = turno(corte), v = ventana ?? (t === 'pendiente' ? '12' : t), { ini, horas } = ventanaHoras(corte, v);
  return { v, ini, fin: v === 'T2' ? ini + (TURNOS.T2.fin - TURNOS.T2.ini) * 6e4 : ini + horas * 36e5, cols: porHora([], ini, horas).cols };
}

/** Con movimientos entre cortes, esos; con un solo WIP, las piezas que llegaron en la ventana (`deWip`), como el Piso.
 * `hxh` = armado terminado ÷ horas transcurridas de la ventana hasta el corte. `avance` (piezas que cambiaron de estación) sigue igual. */
export function metHxh(corte: string, ventana: VentanaHoras | undefined, movs: { desde: string; hacia: string; hora: string; n: number }[], ps: Pick<Pieza, 'prev' | 'station' | 'at'>[], conCorte?: Set<string>) {
  const { v, ini, fin, cols } = horasDe(corte, ventana), hasta = corte.slice(0, 13), deWip = !produccion(movs, cols, hasta).horas.some((h) => h.avance);
  const p = produccion(deWip ? llegadas(ps, cols) : movs, cols, hasta, deWip ? undefined : conCorte), transcurridas = Math.max(0, Math.min(fin, ms(corte)) - ini) / 36e5;
  const avance = suma(p.horas.map((h) => h.avance)), terminadas = suma(p.horas.map((h) => h.terminadas));
  // de un solo WIP una hora vacía no es tiempo muerto (esas piezas pudieron seguir de largo): no se califica
  const horas = deWip ? p.horas.map((h) => (h.estado === 'sin' ? h : { ...h, estado: 'normal' as const })) : p.horas;
  return { ventana: v, deWip, ...p, horas, avance, terminadas, transcurridas, hxh: transcurridas ? terminadas / transcurridas : NaN };
}

/** `corte`: cuántas barras de cada Pareto juntan el umbral, con la que lo cruza. */
export function metPareto(filas: Reparacion[], entradas: Entrada[], umbral: number) {
  const fs = deQc(filas), dias = fs.map((f) => f.fecha).sort(), r = reporte(fs, entradas, fs.length ? grano(dias[0], dias.at(-1)!) : 'dia');
  const { total, seriales, tasa, periodos, paretoPn, paretoRefdes, paretoTester, paretoModelo, paretoDesc, paretoLinea } = r, paretos = { paretoPn, paretoRefdes, paretoTester, paretoModelo, paretoDesc, paretoLinea };
  const cuantas = (xs: [string, number][]) => top80(xs.map(([, n]) => ({ total: n })), umbral / 100).length;
  return { total, seriales, entradas: r.entradas, tasa, periodos, ...paretos, corte: Object.fromEntries(Object.entries(paretos).map(([k, xs]) => [k, cuantas(xs)])) as Record<keyof typeof paretos, number> };
}
