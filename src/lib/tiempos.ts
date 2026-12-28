// Los cortes de tiempo de la planta, en un solo lugar: colores por horas en la estación y horario de los turnos.
// Las frases sueltas («más de 100 h») y sus traducciones (en.ts) van escritas: si cambia un corte, buscar «100 h» y «20 h».
// El servidor repite el horario en `TURNO_SQL` (server/index.js); tiempos.test.ts avisa si dejan de coincidir.

/** Horas en la estación: verde antes de `ok`, naranja antes de `warn`, rojo desde ahí; urgente pasando de `urgente`. */
export const LIMITES = { ok: 2, warn: 20, urgente: 100 };
export type Nivel = 'ok' | 'warn' | 'bad';
export const nivel = (h: number): Nivel => (h < LIMITES.ok ? 'ok' : h < LIMITES.warn ? 'warn' : 'bad');
export const urgente = (h: number) => h > LIMITES.urgente;

const { ok, warn, urgente: urg } = LIMITES;
/** Las cuatro criticidades, sin traslaparse; `k` es también la clase de color (`is-ok`…). */
export const SEMAFORO = [
  { k: 'ok', corto: `< ${ok} h`, largo: `menos de ${ok} h`, es: (h: number) => nivel(h) === 'ok' },
  { k: 'warn', corto: `${ok}–${warn} h`, largo: `${ok} a ${warn} h`, es: (h: number) => nivel(h) === 'warn' },
  { k: 'bad', corto: `${warn}–${urg} h`, largo: `${warn} a ${urg} h`, es: (h: number) => nivel(h) === 'bad' && !urgente(h) },
  { k: 'urg', corto: `> ${urg} h, urgente`, largo: `más de ${urg} h`, es: urgente },
] as const;

/** Turnos en minutos del día; de 22:30 a 07:00 queda pendiente de definir. */
export const TURNOS = {
  T1: { ini: 7 * 60, fin: 15 * 60, corto: 'Turno 1 · 7–15', largo: 'Turno 1 · 07:00–15:00' },
  T2: { ini: 15 * 60, fin: 22 * 60 + 30, corto: 'Turno 2 · 15–22:30', largo: 'Turno 2 · 15:00–22:30' },
} as const;
export type Turno = keyof typeof TURNOS | 'pendiente';
/** Turno de un corte («2026-11-27 10:15»). */
export function turno(corte: string): Turno {
  const m = +corte.slice(11, 13) * 60 + +corte.slice(14, 16);
  return m >= TURNOS.T1.ini && m < TURNOS.T1.fin ? 'T1' : m >= TURNOS.T2.ini && m < TURNOS.T2.fin ? 'T2' : 'pendiente';
}
