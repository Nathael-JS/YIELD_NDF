// Reparaciones (2.9): el reporte QC trae prueba y reparación en la misma fila, con tester, RefDes y código RC.
// No se guarda quién reparó (número de empleado), ni proveedor, date code o lote.
import type { Cell, ParsedFile } from './files.ts';
import { text } from './tcqs.ts';

export const QC_REQUIRED = ['SERIAL_NUMBER', 'MO_NUMBER', 'MODEL_NAME', 'TEST_TIME', 'TEST_CODE', 'TEST_STATION', 'TEST_GROUP', 'TEST_LINE', 'REPAIR_TIME',
  'REASON_CODE', 'REASON_DESC', 'ERROR_ITEM_CODE', 'LOCATION_CODE', 'ERROR_DESC'] as const;

export interface Reparacion { prueba: string; serial: string; modelo: string; mo: string; estacion: string; tester: string; linea: string; codigo: string;
  descripcion: string; rc: string; rcDesc: string; refdes: string; pn: string; reparada: string }

/** «2026-12-01 07:47:27» (texto) o fecha de Excel → «2026-12-01 07:47:27»; si no, ''. */
export function hora(v: Cell) {
  if (v instanceof Date) return v.toISOString().slice(0, 19).replace('T', ' ');
  const m = text(v).trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/);
  return m ? `${m[1]} ${m[2]}${m[3] ?? ':00'}` : '';
}
const corta = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const sinNa = (s: string) => (/^(N\/?A|NA|-)$/i.test(s.trim()) ? '' : s);

/** Filas del QC → reparaciones, una por serial × prueba × código × RefDes × P/N × RC (las repetidas se quitan). `bad`: filas sin serial, hora o estación. */
export function readQc(f: ParsedFile) {
  const at = Object.fromEntries(QC_REQUIRED.map((c) => [c, f.headers.findIndex((h) => h.trim().toUpperCase() === c)])) as Record<(typeof QC_REQUIRED)[number], number>;
  const missing = QC_REQUIRED.filter((c) => at[c] < 0), bad: number[] = [], m = new Map<string, Reparacion>();
  if (missing.length) return { rows: [] as Reparacion[], missing, bad };
  f.rows.forEach((r, i) => {
    const t = (c: (typeof QC_REQUIRED)[number], n = 80) => corta(text(r[at[c]]), n);
    const x: Reparacion = { prueba: hora(r[at.TEST_TIME]), serial: t('SERIAL_NUMBER'), modelo: t('MODEL_NAME'), mo: t('MO_NUMBER'), estacion: t('TEST_GROUP'),
      tester: t('TEST_STATION'), linea: t('TEST_LINE'), codigo: t('TEST_CODE', 120), descripcion: t('ERROR_DESC', 300), rc: t('REASON_CODE'), rcDesc: t('REASON_DESC', 200),
      refdes: sinNa(t('LOCATION_CODE')), pn: sinNa(t('ERROR_ITEM_CODE')), reparada: hora(r[at.REPAIR_TIME]) };
    if (!x.serial || !x.prueba || !x.estacion) { bad.push(i + 2); return; }
    if (x.reparada && x.reparada < x.prueba) x.reparada = ''; // una reparación antes de su prueba no cuenta
    m.set([x.serial, x.prueba, x.codigo, x.refdes, x.pn, x.rc].join('\u0000'), x);
  });
  return { rows: [...m.values()], missing, bad };
}

/** La misma falla (serial × hora de prueba × código) viene en una fila por componente cambiado. */
export const idFalla = (x: Reparacion) => [x.serial, x.prueba, x.codigo].join('\u0000');
/** Fallas distintas por valor (no filas). */
const cuenta = (xs: Reparacion[], k: (x: Reparacion) => string) => {
  const m = new Map<string, Set<string>>();
  for (const x of xs) { const v = k(x); if (v) m.set(v, (m.get(v) ?? new Set()).add(idFalla(x))); }
  return [...m].map(([v, s]): [string, number] => [v, s.size]).sort((a, b) => b[1] - a[1]);
};
const unicas = (xs: Reparacion[]) => new Set(xs.map(idFalla)).size;
const horas = (x: Reparacion) => (Date.parse(x.reparada.replace(' ', 'T')) - Date.parse(x.prueba.replace(' ', 'T'))) / 36e5;
export const MAS_DE = 72; // horas: reparación lenta

/** Lo del bloque «Reparaciones» con las filas ya filtradas. */
export function reporteRep(rs: Reparacion[]) {
  // una falla está reparada si alguna de sus filas tiene reparación; su tiempo, la primera
  const porFalla = new Map<string, Reparacion>();
  for (const x of rs) { const ya = porFalla.get(idFalla(x)); if (!ya || (x.reparada && (!ya.reparada || x.reparada < ya.reparada))) porFalla.set(idFalla(x), x); }
  const fallas = [...porFalla.values()], hechas = fallas.filter((x) => x.reparada), hs = hechas.map(horas).sort((a, b) => a - b);
  const testers = cuenta(rs, (x) => x.tester).slice(0, 8).map(([k]) => k), refdes = cuenta(rs, (x) => x.refdes).slice(0, 15).map(([k]) => k);
  const celdas = refdes.map((r) => testers.map((t) => unicas(rs.filter((x) => x.refdes === r && x.tester === t))));
  return {
    total: fallas.length, reparadas: hechas.length, pendientes: fallas.length - hechas.length, conRefdes: unicas(rs.filter((x) => x.refdes)),
    mediana: hs.length ? hs[Math.floor(hs.length / 2)] : undefined, lentas: hs.filter((h) => h > MAS_DE).length,
    paretoRefdes: cuenta(rs, (x) => x.refdes), paretoTester: cuenta(rs, (x) => x.tester), paretoRc: cuenta(rs, (x) => (x.rc ? `${x.rc} ${x.rcDesc}`.trim() : '')),
    refdesTester: { filas: refdes, cols: testers, celdas },
    /** Por P/N: la RefDes y el tester con más fallas (columnas de «P/N principales»). */
    porPn: Object.fromEntries([...new Set(rs.map((x) => x.pn).filter(Boolean))].map((pn) => {
      const xs = rs.filter((x) => x.pn === pn);
      return [pn, { refdes: cuenta(xs, (x) => x.refdes)[0]?.[0] ?? '', tester: cuenta(xs, (x) => x.tester)[0]?.[0] ?? '' }];
    })) as Record<string, { refdes: string; tester: string }>,
  };
}
export type ReporteRep = ReturnType<typeof reporteRep>;

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('es-MX')} %`;
/** Acciones por reglas, como las del bloque de fallas. */
export function accionesRep(r: ReporteRep) {
  const n = (x: number) => x.toLocaleString('es-MX'), a: string[] = [];
  const [rd] = r.paretoRefdes, [ts] = r.paretoTester;
  if (rd && rd[1] / r.total >= 0.1) a.push(`RefDes ${rd[0]} concentra ${pct(rd[1] / r.total)} de las fallas del QC: revisar huella, pines del fixture y proceso en esa posición.`);
  if (ts && r.paretoTester.length > 1 && ts[1] / r.total >= 1.5 / r.paretoTester.length) a.push(`Tester ${ts[0]} tiene ${pct(ts[1] / r.total)} de las fallas: compararlo con los otros (calibración, pines gastados).`);
  if (r.pendientes) a.push(`${n(r.pendientes)} fallas sin reparación registrada: revisar si siguen en reparación o salieron sin cerrar.`);
  if (r.lentas) a.push(`${n(r.lentas)} reparaciones tardaron más de ${MAS_DE} h desde la prueba: revisar la espera en reparación.`);
  if (r.total - r.conRefdes > 0) a.push(`${n(r.total - r.conRefdes)} sin RefDes (N/A o vacío): pedir que se registre la posición.`);
  return a;
}
