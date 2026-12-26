// Stock y ensamble: del Excel de vínculos (hoja «data», una fila por serie) saca cuánto hay, dónde y desde cuándo.
// SHIPPING_SN, SPECIAL_ROUTE, CARTON_NO e IMEI no se leen, y ESTATUS se recalcula con SN_LINK (la columna M no se usa).
import type { Cell } from './files.ts';
import { text } from './tcqs.ts';
import { ms, rumbo, when } from './wip.ts';

/** AQUÍ SE AJUSTA EL REPORTE. */
export const CONFIG = {
  WIP_LIMIT: null as number | null, // límite de piezas: al pasarlo, el titular lo destaca (null = sin límite)
  DIAS_TENDENCIA: 14, // ventana de la gráfica de tendencia, en días
  UMBRAL_DIAS: 3, // antigüedad promedio que dispara la alerta, en días
};
export const ENS_REQUIRED: readonly string[] = ['SERIAL_NUMBER', 'MO_NUMBER', 'MODEL_NAME', 'GROUP_NAME', 'IN_STATION_TIME', 'SN_LINK'];
const PCT_OTROS = 0.02, MAX_CATEGORIAS = 10, OTROS = 'Otros', DIA = 864e5;

export interface FilaEns { serial: string; mo: string; modelo: string; grupo: string; at: string; estatus: 'STOCKIN' | 'ASSY'; /** Días hasta la fecha máxima del archivo; sin fecha válida, null. */ dias: number | null }
export interface Categoria { label: string; stockin: number; assy: number; value: number }

/** Piezas por categoría, de más a menos; las de menos del 2 % y las que pasan de `max` van juntas en «Otros», al final. */
function porCategoria(filas: FilaEns[], de: (f: FilaEns) => string, max = MAX_CATEGORIAS, pct = PCT_OTROS): Categoria[] {
  const m = new Map<string, Categoria>(), de0 = (label: string) => m.get(label) ?? m.set(label, { label, stockin: 0, assy: 0, value: 0 }).get(label)!;
  for (const f of filas) { const c = de0(de(f) || '(sin dato)'); c.value++; c[f.estatus === 'STOCKIN' ? 'stockin' : 'assy']++; }
  const xs = [...m.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const quedan = xs.filter((c, i) => i < max && c.value >= filas.length * pct), resto = xs.filter((c) => !quedan.includes(c));
  if (!resto.length) return quedan;
  return [...quedan, resto.reduce((o, c) => ({ label: OTROS, stockin: o.stockin + c.stockin, assy: o.assy + c.assy, value: o.value + c.value }), { label: OTROS, stockin: 0, assy: 0, value: 0 })];
}

/** Lee el Excel y aplica las reglas: `filas` (limpias, una por SERIAL_NUMBER) y `metricas`. La referencia de tiempo es la fecha máxima del archivo. */
export function ensambles(f: { headers: string[]; rows: Cell[][] }, cfg = CONFIG) {
  const at = Object.fromEntries(ENS_REQUIRED.map((c) => [c, f.headers.findIndex((h) => h.toUpperCase() === c)])), missing = ENS_REQUIRED.filter((c) => at[c] < 0);
  if (missing.length) return { missing, filas: [] as FilaEns[], metricas: undefined };
  const vistas = new Map<string, FilaEns>();
  let sinSerie = 0, repetidas = 0, sinLink = 0, ref = '';
  for (const r of f.rows) {
    const v = (c: string) => text(r[at[c]]).trim(), serial = v('SERIAL_NUMBER'), link = v('SN_LINK').toUpperCase(), cuando = when(r[at.IN_STATION_TIME]);
    if (!serial) { sinSerie++; continue; }
    const fila: FilaEns = { serial, mo: v('MO_NUMBER'), modelo: v('MODEL_NAME'), grupo: v('GROUP_NAME'), at: Number.isNaN(ms(cuando)) ? '' : cuando /* una fecha imposible (mes 13) cuenta como sin fecha */, estatus: link === 'STOCKIN' ? 'STOCKIN' : 'ASSY', dias: null };
    if (fila.at > ref) ref = fila.at;
    const vieja = vistas.get(serial);
    if (vieja) repetidas++;
    if (!vieja || vieja.at < fila.at) vistas.set(serial, fila);
    if (!link || link === 'N/A') sinLink++;
  }
  const filas = [...vistas.values()], con = filas.filter((x) => x.at);
  for (const x of con) x.dias = (ms(ref) - ms(x.at)) / DIA;
  // entradas por día, hacia atrás desde el día de la fecha máxima
  // shortcut: solo cuenta la última entrada de cada serie, así que lo reciente pesa más y tiende a «sube»; para el WIP real de cada día, guardar un total por carga
  const porDia = new Map<string, number>(); for (const x of con) porDia.set(x.at.slice(0, 10), (porDia.get(x.at.slice(0, 10)) ?? 0) + 1);
  const dias = (n: number, salta = 0) => (ref ? Array.from({ length: n }, (_, i) => { const dia = new Date(ms(`${ref.slice(0, 10)} 00:00:00`) - (n - 1 - i + salta) * DIA).toISOString().slice(0, 10); return { dia, n: porDia.get(dia) ?? 0 }; }) : []);
  const suma = (xs: { n: number }[]) => xs.reduce((t, x) => t + x.n, 0), ult7 = suma(dias(7)), prev7 = suma(dias(7, 7));
  const total = filas.length, stockin = filas.filter((x) => x.estatus === 'STOCKIN').length, promedio = con.length ? con.reduce((t, x) => t + x.dias!, 0) / con.length : null;
  return {
    missing, filas,
    metricas: {
      total, stockin, assy: total - stockin, ref, repetidas, sinSerie, sinLink, sinFecha: total - con.length,
      porGrupo: porCategoria(filas, (x) => x.grupo), porMo: porCategoria(filas, (x) => x.mo), porModelo: porCategoria(filas, (x) => x.modelo),
      // la mayor de verdad: con muchas MO chicas, todas caen en «Otros»
      grupoMayor: porCategoria(filas, (x) => x.grupo, 1, 0)[0], moMayor: porCategoria(filas, (x) => x.mo, 1, 0)[0],
      promedio, viejas: [...con].sort((a, b) => b.dias! - a.dias!).slice(0, 5), serie: dias(cfg.DIAS_TENDENCIA), ult7, prev7, rumbo: rumbo(ult7, prev7),
      sobreLimite: cfg.WIP_LIMIT !== null && total > cfg.WIP_LIMIT ? total - cfg.WIP_LIMIT : 0, alertaEdad: promedio !== null && promedio > cfg.UMBRAL_DIAS,
    },
  };
}
