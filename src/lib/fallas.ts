// Reporte de fallas: fallas del QC por P/N (ERROR_ITEM_CODE), descripción (ERROR_DESC), línea y periodo,
// con la tasa contra las entradas del TCQS (mismo día × modelo × estación).
import { facetas } from './facetas.ts';
import { idFalla, type Reparacion } from './reparaciones.ts';
import { periodOf } from './tcqs.ts';
import type { Period } from '../components/ui.tsx';

export interface Falla { fecha: string; linea: string; serial: string; modelo: string; mo: string; pn: string; estacion: string; codigo: string; descripcion: string; id: string;
  refdes: string; tester: string; rc: string; rcDesc: string }
export interface Entrada { fecha: string; modelo: string; estacion: string; entradas: number }

/** Una fila por componente; `id` junta las filas de la misma falla (serial × hora de prueba × código), que cuenta una vez, en el día de su prueba. */
export const deQc = (rs: Reparacion[]): Falla[] => rs.map((x) => ({ fecha: x.prueba.slice(0, 10), linea: x.linea, serial: x.serial, modelo: x.modelo, mo: x.mo,
  pn: x.pn, estacion: x.estacion, codigo: x.codigo, descripcion: x.descripcion || '(sin descripción)', id: idFalla(x),
  refdes: x.refdes, tester: x.tester, rc: x.rc, rcDesc: x.rcDesc }));

/** Categoría del componente por el prefijo del P/N. */
export function categoria(pn: string) {
  const p = pn.toUpperCase();
  if (!p) return 'Sin P/N';
  if (/^(SA|MA|GB)\d|^\d{3}-/.test(p)) return 'Tarjeta o ensamble';
  const tabla: [RegExp, string][] = [[/^RES/, 'Resistor'], [/^CAP/, 'Capacitor'], [/^MTC/, 'Código genérico (MTC)'], [/^(DID|DIO|TRA|Q\d)/, 'Diodo / transistor'],
    [/^(IC|MEM)/, 'IC / memoria'], [/^CON/, 'Conector'], [/^IND/, 'Inductor'], [/^POW/, 'Potencia'], [/^DIS/, 'Discreto'], [/^LED/, 'LED']];
  return tabla.find(([re]) => re.test(p))?.[1] ?? 'Otro';
}

/** Responsabilidad por REASON_DESC: proceso (soldadura, mano de obra, manejo) o parte (componente, material, proveedor).
 * shortcut: por palabras; si salen muchas «Sin clasificar», cambiar a una lista de códigos RC por lado. */
export function responsable(desc: string) {
  const d = desc.toLowerCase();
  if (/sold|workman|termination|mano de obra|manej|handl|proces|ensambl|assembl|insert|polarit|polaridad|bridg|corto|short/.test(d)) return 'Proceso';
  if (/compon|material|proveed|supplier|vendor|\bpart|pieza|defectiv|damaged comp|incoming/.test(d)) return 'Parte';
  return 'Sin clasificar';
}

/** Granularidad según el rango: días hasta un mes, semanas hasta cuatro meses, si no meses. */
export const grano = (desde: string, hasta: string): Period => {
  const d = (Date.parse(hasta) - Date.parse(desde)) / 864e5;
  return d <= 31 ? 'dia' : d <= 120 ? 'semana' : 'mes';
};

const sumaPor = <T>(xs: Falla[], k: (f: Falla) => T) => {
  const m = new Map<T, number>();
  // cuenta fallas distintas, no filas: tres componentes cambiados en la misma falla son una falla
  const ids = new Map<T, Set<string>>();
  for (const f of xs) ids.set(k(f), (ids.get(k(f)) ?? new Set()).add(f.id));
  for (const [key, s] of ids) m.set(key, s.size);
  return [...m].sort((a, b) => b[1] - a[1]);
};

/** Componentes discretos (el «TOP1 discrete P/N» del reporte original): sin tarjetas, ICs, conectores ni códigos genéricos. */
const DISCRETOS = new Set(['Resistor', 'Capacitor', 'Diodo / transistor', 'Inductor', 'Discreto', 'LED']);

const discreto = (pn: string) => DISCRETOS.has(categoria(pn));
/** El valor con más fallas, sin vacíos. */
const principal = (xs: Falla[], k: (f: Falla) => string) => sumaPor(xs, k).find(([v]) => v)?.[0] ?? '';

/** Todo lo del reporte con las fallas ya filtradas. `entradas`: las del TCQS del mismo rango (se cruzan por día × modelo × estación).
 * `top`: cuántas filas en los «top N»; sin él, los del reporte original (12 posiciones en la gráfica, 20 en la tabla, 15 P/N discretos). */
export function reporte(fs: Falla[], entradas: Entrada[], g: Period, top?: number) {
  const tops = { loc: top ?? 12, hot: top ?? 20, disc: top ?? 15 };
  const unicas = (xs: Falla[]) => new Set(xs.map((f) => f.id)).size, total = unicas(fs);
  const porSerial = sumaPor(fs, (f) => f.serial), repetidos = porSerial.filter(([, n]) => n >= 2);
  const conPn = fs.filter((f) => f.pn), pns = sumaPor(conPn, (f) => f.pn);
  // denominador: entradas de los mismos día × modelo × estación que tienen fallas en el filtro (si un modelo no tuvo fallas ese día, también cuenta)
  const modelos = new Set(fs.map((f) => f.modelo)), estaciones = new Set(fs.map((f) => f.estacion));
  const ent = entradas.filter((e) => modelos.has(e.modelo) && estaciones.has(e.estacion));
  const entTotal = ent.reduce((s, e) => s + e.entradas, 0);
  const per = (iso: string) => periodOf(iso, g);
  const periodos = [...new Map([...fs.map((f) => per(f.fecha)), ...ent.map((e) => per(e.fecha))]).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const enPer = (k: string) => unicas(fs.filter((f) => per(f.fecha)[0] === k));
  const entPer = (k: string) => ent.filter((e) => per(e.fecha)[0] === k).reduce((s, e) => s + e.entradas, 0);
  const cats = sumaPor(fs, (f) => categoria(f.pn));
  /** Matriz filas × columnas con las `n` filas de más fallas. */
  const matriz = (fila: (f: Falla) => string, col: (f: Falla) => string, cols: string[], n = tops.disc) => {
    const filas = sumaPor(fs, fila).filter(([k]) => k).slice(0, n).map(([k]) => k);
    // una sola pasada: fila → columna → ids distintos
    const m = new Map<string, Set<string>>();
    for (const f of fs) { const k = `${fila(f)}\u0000${col(f)}`; m.set(k, (m.get(k) ?? new Set()).add(f.id)); }
    const celdas = filas.map((r) => cols.map((c) => m.get(`${r}\u0000${c}`)?.size ?? 0));
    return { filas, cols, celdas };
  };
  // el modelo con más fallas: su tasa de daño contra el TCQS y la probabilidad de que un serial suyo con falla vuelva a fallar
  const [mt] = sumaPor(fs, (f) => f.modelo), modelo = mt && (() => {
    const xs = fs.filter((f) => f.modelo === mt[0]), e = ent.filter((x) => x.modelo === mt[0]).reduce((s, x) => s + x.entradas, 0);
    const ser = sumaPor(xs, (f) => f.serial), rep = ser.filter(([, n]) => n >= 2).length;
    return { nombre: mt[0], n: mt[1], entradas: e, tasa: e ? mt[1] / e : undefined, seriales: ser.length, repiten: rep, pRepetir: ser.length ? rep / ser.length : 0 };
  })();
  const sinVacio = (xs: [string, number][]) => xs.filter(([k]) => k);
  const lineasP = sinVacio(sumaPor(fs, (f) => f.linea)), lineas = lineasP.map(([k]) => k).slice(0, 12);
  const disc = fs.filter((f) => discreto(f.pn)), discretos = sumaPor(disc, (f) => f.pn), totalDisc = unicas(disc);
  const paretoRefdes = sinVacio(sumaPor(fs, (f) => f.refdes)), paretoTester = sinVacio(sumaPor(fs, (f) => f.tester));
  // registros (fallas × posición): una falla con dos posiciones cuenta en las dos, como en el reporte original
  const regRefdes = paretoRefdes.reduce((s, [, x]) => s + x, 0);
  let acum = 0;
  const tablaRefdes = paretoRefdes.slice(0, tops.hot).map(([refdes, n]) => {
    const xs = fs.filter((f) => f.refdes === refdes);
    acum += n;
    return { refdes, n, share: n / Math.max(1, regRefdes), acum: acum / Math.max(1, regRefdes), pn: principal(xs, (f) => f.pn), tester: principal(xs, (f) => f.tester),
      rc: principal(xs, (f) => f.rc), modelos: new Set(xs.map((f) => f.modelo)).size };
  });
  const tablaPn = discretos.slice(0, tops.disc).map(([pn, n]) => {
    const xs = disc.filter((f) => f.pn === pn);
    return { pn, n, share: n / Math.max(1, totalDisc), seriales: new Set(xs.map((f) => f.serial)).size, lineas: new Set(xs.map((f) => f.linea).filter(Boolean)).size,
      modelo: principal(xs, (f) => f.modelo), categoria: categoria(pn), refdes: principal(xs, (f) => f.refdes), tester: principal(xs, (f) => f.tester),
      rc: principal(xs, (f) => f.rc), descripcion: principal(xs, (f) => f.descripcion) };
  });
  const resp = sumaPor(fs, (f) => responsable(f.rcDesc)), cuantas = (k: string) => resp.find(([x]) => x === k)?.[1] ?? 0;
  const modelosTop = sumaPor(fs, (f) => f.modelo).slice(0, 8).map(([k]) => k), RESP = ['Parte', 'Proceso', 'Sin clasificar'];
  const est = estaciones.size === 1 ? [...estaciones][0] : '';
  // el último periodo está incompleto si el día siguiente al último dato sigue en el mismo periodo (días: nunca)
  const ultimo = [...fs.map((f) => f.fecha), ...ent.map((e) => e.fecha)].sort().at(-1);
  const sig = ultimo && new Date(Date.parse(ultimo) + 864e5).toISOString().slice(0, 10);
  return {
    total, seriales: porSerial.length, repetidos, pns: pns.length, conPn: unicas(conPn),
    entradas: entTotal, tasa: entTotal ? total / entTotal : undefined, topPn: pns[0], cats, modelo, modelos: modelos.size,
    topDiscreto: discretos[0], totalDisc, discretos, estacion: est, tops,
    top1: discretos[0] && (() => { const xs = disc.filter((f) => f.pn === discretos[0][0]); return { modelo: principal(xs, (f) => f.modelo), rc: principal(xs, (f) => f.rc) }; })(),
    cobertura: { refdes: paretoRefdes.length, testers: paretoTester.length, lineas: lineasP.length },
    paretoModelo: sumaPor(fs, (f) => f.modelo), paretoRefdes, paretoTester, regRefdes,
    resp: { parte: cuantas('Parte'), proceso: cuantas('Proceso'), sin: cuantas('Sin clasificar'), procesoTop: principal(fs.filter((f) => responsable(f.rcDesc) === 'Proceso'), (f) => f.rcDesc) },
    respModelo: { cats: modelosTop, series: RESP.map((k) => ({ name: k, values: modelosTop.map((m) => unicas(fs.filter((f) => f.modelo === m && responsable(f.rcDesc) === k))) })) },
    testerSinDato: unicas(fs.filter((f) => !f.tester || f.tester === f.estacion)),
    parcial: !!(sig && per(sig)[0] === per(ultimo)[0]),
    periodos: periodos.map(([k, label]) => ({ k, label, n: enPer(k), ent: entPer(k), tasa: entPer(k) ? enPer(k) / entPer(k) : undefined })),
    paretoPn: pns, paretoDesc: sumaPor(fs, (f) => f.descripcion), paretoLinea: sumaPor(fs, (f) => f.linea || '(sin línea)'),
    discPeriodo: matriz((f) => (discreto(f.pn) ? f.pn : ''), (f) => per(f.fecha)[0], periodos.map(([k]) => k)),
    refdesPeriodo: matriz((f) => f.refdes, (f) => per(f.fecha)[0], periodos.map(([k]) => k)),
    testerPeriodo: matriz((f) => f.tester, (f) => per(f.fecha)[0], periodos.map(([k]) => k)),
    refdesTester: matriz((f) => f.refdes, (f) => f.tester, paretoTester.slice(0, 8).map(([k]) => k)),
    lineaPeriodo: matriz((f) => f.linea, (f) => per(f.fecha)[0], periodos.map(([k]) => k)),
    pnLinea: matriz((f) => f.pn, (f) => f.linea, lineas),
    tablaPn, tablaRefdes,
  };
}
export type Reporte = ReturnType<typeof reporte>;

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('es-MX', { minimumFractionDigits: 1 })} %`;
const pct2 = (x: number) => `${(Math.round(x * 10000) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })} %`;
/** Data analysis summary y acciones: [etiqueta, texto]; los datos van entre ** (se muestran en negritas), con reglas sobre los números (como el reporte original). */
export function frases(r: Reporte) {
  const n = (x: number) => x.toLocaleString('es-MX'), uno = (x: number) => n(Math.round(x * 10) / 10);
  const lista = (xs: [string, number][], k = 3) => xs.slice(0, k).map(([a, x]) => `**${a}** **${n(x)}**`).join(', ');
  const suma = (xs: [string, number][]) => xs.reduce((s, [, x]) => s + x, 0), cubre = (xs: [string, number][], k: number) => pct(suma(xs.slice(0, k)) / Math.max(1, suma(xs)));
  const est = r.estacion || 'la estación', ps = r.periodos.filter((p) => p.n), hi = ps.length > 1 && ps.reduce((a, b) => (b.n > a.n ? b : a)), lo = ps.length > 1 && ps.reduce((a, b) => (b.n < a.n ? b : a));
  const prom = (x: number) => x / Math.max(1, ps.length);
  const resumen: [string, string][] = [
    ['Alcance', `**${n(r.modelos)}** ${r.modelos === 1 ? 'modelo' : 'modelos'}${r.estacion ? ` con registros de **${r.estacion}**` : ''}: **${n(r.total)}** fallas de componente en **${n(r.seriales)}** SN`],
    ['Cobertura', `**${n(r.pns)}** P/N de componente, **${n(r.cobertura.refdes)}** posiciones RefDes, **${n(r.cobertura.testers)}** testers, **${n(r.cobertura.lineas)}** líneas, **${n(r.modelos)}** ${r.modelos === 1 ? 'modelo' : 'modelos'}`],
    ['Concentración por modelo', r.paretoModelo.slice(0, 3).map(([m, x]) => `**${m}** **${n(x)}** (**${pct(x / Math.max(1, r.total))}**)`).join(', ')],
  ];
  if (r.tasa !== undefined) {
    const pt = r.periodos.filter((p) => p.tasa !== undefined), th = pt.length > 1 && pt.reduce((a, b) => (b.tasa! > a.tasa! ? b : a)), tl = pt.length > 1 && pt.reduce((a, b) => (b.tasa! < a.tasa! ? b : a));
    resumen.push([`Tasa de falla ${r.estacion}`.trim(), `**${pct2(r.tasa)}** en el periodo (**${n(r.entradas)}** entradas, **${n(r.total)}** fallas)${th && tl ? `; pico **${th.label}** **${pct2(th.tasa!)}**, mínimo **${tl.label}** **${pct2(tl.tasa!)}**` : ''}`]);
  } else resumen.push(['Tasa de falla', 'sin entradas del TCQS para este filtro']);
  if (r.cats.length) resumen.push(['Categorías', r.cats.slice(0, 3).map(([c, x]) => `**${c}** **${n(x)}** (**${pct(x / r.total)}**)`).join(', ')]);
  if (r.topDiscreto) resumen.push(['TOP1 P/N discreto', `**${r.topDiscreto[0]}** con **${n(r.topDiscreto[1])}** fallas, **${pct(r.topDiscreto[1] / Math.max(1, r.totalDisc))}** de las fallas de discretos; concentrado en **${r.top1!.modelo}**${r.top1!.rc ? `, RC principal **${r.top1!.rc}**` : ''}`]);
  const { parte, proceso, sin, procesoTop } = r.resp;
  if (parte + proceso) resumen.push(['Responsabilidad', `parte **${n(parte)}** contra proceso **${n(proceso)}**, aprox. **${Math.round(100 * parte / (parte + proceso))}:${Math.round(100 * proceso / (parte + proceso))}**${sin ? `; **${n(sin)}** sin clasificar` : ''}${proceso && procesoTop ? `; el proceso lo domina **${procesoTop}**` : ''}`]);
  else if (sin) resumen.push(['Responsabilidad', `**${n(sin)}** fallas sin clasificar: REASON_DESC no dice si es de parte o de proceso`]);
  if (r.paretoRefdes.length) resumen.push(['Posiciones con más fallas', `${lista(r.paretoRefdes)}; el top **${r.tops.hot}** cubre **${cubre(r.paretoRefdes, r.tops.hot)}** de **${n(r.cobertura.refdes)}** posiciones`]);
  if (r.paretoTester.length) resumen.push(['Testers con más fallas', `${lista(r.paretoTester)}; el top **${r.tops.disc}** cubre **${cubre(r.paretoTester, r.tops.disc)}** (**${n(r.cobertura.testers)}** testers en total)`]);
  if (r.repetidos.length) resumen.push(['Fallas repetidas', `**${n(r.repetidos.length)}** SN con 2 o más fallas (**${pct(r.repetidos.length / Math.max(1, r.seriales))}**), máximo **${n(r.repetidos[0][1])}**: verificar que la acción correctiva funcione`]);
  if (hi && lo) resumen.push(['Tendencia', `pico **${hi.label}** con **${n(hi.n)}**, mínimo **${lo.label}** con **${n(lo.n)}**${r.parcial ? `; **${r.periodos.at(-1)!.label}** es un periodo incompleto` : ''}`]);
  const acciones: [string, string][] = [];
  const [rd] = r.paretoRefdes;
  if (rd) acciones.push(['Posición', `**${rd[0]}** tiene **${pct(rd[1] / Math.max(1, r.regRefdes))}** de los registros (**${n(rd[1])}**), la posición con más daño: revisar interferencia del fixture o las puntas y el manejo ahí, con evidencia en foto; meta: de **${uno(prom(rd[1]))}** a ≤ **${uno(prom(rd[1]) / 2)}** por periodo`]);
  if (r.topDiscreto) {
    const cat = categoria(r.topDiscreto[0]), c = r.cats.find(([k]) => k === cat)?.[1] ?? 0;
    acciones.push(['Componente', `**${r.topDiscreto[0]}** con **${n(r.topDiscreto[1])}** fallas (**${pct(r.topDiscreto[1] / Math.max(1, r.totalDisc))}** de los discretos), categoría **${cat}** (**${pct(c / r.total)}**): abrir 8D del P/N y su categoría, reforzar el muestreo visual y de empaque en recibo; meta: de **${uno(prom(r.topDiscreto[1]))}** a ≤ **${uno(prom(r.topDiscreto[1]) * 0.6)}** por periodo`]);
  }
  const [ts] = r.paretoTester;
  if (ts) acciones.push(['Trazabilidad del tester', `**${ts[0]}** es el que más tiene (**${n(ts[1])}**)${r.testerSinDato ? `, pero **${n(r.testerSinDato)}** fallas (**${pct(r.testerSinDato / r.total)}**) tienen el tester vacío o solo «**${est}**»: completar el registro antes de comparar máquinas o programar mantenimiento` : ': compararlo con los demás (calibración, puntas gastadas)'}`]);
  if (r.repetidos.length) acciones.push(['Verificar repetidos', `**${n(r.repetidos.length)}** SN (**${pct(r.repetidos.length / Math.max(1, r.seriales))}**) fallaron 2 o más veces: revisión visual después de reparar, con la causa registrada; no cerrar hasta que baje`]);
  if (r.total - r.conPn > 0) acciones.push(['Registro', `**${n(r.total - r.conPn)}** fallas sin P/N: completarlo antes de ordenar por componente`]);
  if (r.modelo) acciones.push(['Seguimiento', r.modelo.tasa !== undefined
    ? `la tasa de daño de **${r.modelo.nombre}** es **${pct2(r.modelo.tasa)}** (fallas ÷ entradas de **${est}** del modelo); medirla cada semana con la misma definición y comparar 2 semanas antes y después; no mover la meta hasta que se estabilice`
    : `**${pct(r.modelo.pRepetir)}** de los SN de **${r.modelo.nombre}** con falla volvieron a fallar; medirlo cada semana y comparar 2 semanas antes y después`]);
  return { resumen, acciones };
}

/** Qué cambió contra el periodo anterior (mismo largo, mismos filtros): por P/N discreto, posición y tester,
 * los que entran o salen del top y los que más subieron o bajaron en fallas. */
export function cambios(a: Reporte, b: Reporte) {
  const dim = (nombre: string, cur: [string, number][], prev: [string, number][], k: number) => {
    const cm = new Map(cur), pm = new Map(prev), topC = cur.slice(0, k).map(([x]) => x), topP = prev.slice(0, k).map(([x]) => x);
    const mov = [...new Set([...cm.keys(), ...pm.keys()])].map((x): [string, number] => [x, (cm.get(x) ?? 0) - (pm.get(x) ?? 0)]);
    return { nombre, entran: topC.filter((x) => !topP.includes(x)), salen: topP.filter((x) => !topC.includes(x)),
      suben: mov.filter(([, d]) => d > 0).sort((x, y) => y[1] - x[1]).slice(0, 3), bajan: mov.filter(([, d]) => d < 0).sort((x, y) => x[1] - y[1]).slice(0, 3) };
  };
  return [dim('P/N discretos', a.discretos, b.discretos, a.tops.disc), dim('Posiciones (RefDes)', a.paretoRefdes, b.paretoRefdes, a.tops.loc), dim('Testers', a.paretoTester, b.paretoTester, a.tops.loc)];
}

/** Alerta de pico: P/N discretos y posiciones que al menos duplicaron sus fallas contra el periodo anterior (y con 5 o más de diferencia,
 * para que 1 → 2 no cuente). Los 3 que más subieron: [qué, antes, ahora]. */
export function picos(a: Reporte, b: Reporte): [string, number, number][] {
  const prev = new Map([...b.discretos, ...b.paretoRefdes]);
  return [...a.discretos, ...a.paretoRefdes].map(([k, x]): [string, number, number] => [k, prev.get(k) ?? 0, x])
    .filter(([, p, x]) => x >= 2 * p && x - p >= 5).sort((x, y) => y[2] - y[1] - (x[2] - x[1])).slice(0, 3);
}

/** Filtros del Reporte de fallas. `est` y las fechas sin valor son automáticos. */
export interface FiltroF { est?: string; desc?: string; modelo: string; mo: string[]; linea: string; desde: string; hasta: string; rc: string; tester: string; pn?: string; refdes?: string }
const CAMPOSF = ['modelo', 'mo', 'estacion', 'descripcion', 'linea', 'rc', 'tester', 'pn', 'refdes'] as const;
/** Lo que ofrece cada filtro con lo elegido en los demás, como en WIP y Yield; la estación (ICT si hay) y cuántas fallas trae cada descripción. */
export function opcionesFallas(rs: Reparacion[], f: FiltroF) {
  const una = (v?: string) => (v ? [v] : []), de = (x: Reparacion, k: (typeof CAMPOSF)[number]) => x[k];
  const puestos = { modelo: una(f.modelo), mo: f.mo, estacion: [] as string[], descripcion: una(f.desc), linea: una(f.linea), rc: una(f.rc), tester: una(f.tester), pn: una(f.pn), refdes: una(f.refdes) };
  const xs = f.desde || f.hasta ? rs.filter((x) => { const d = x.prueba.slice(0, 10); return (!f.desde || d >= f.desde) && (!f.hasta || d <= f.hasta); }) : rs;
  const todas = facetas(xs, CAMPOSF, puestos, de).opciones, estaciones = todas.estacion, est = f.est ?? (estaciones.includes('ICT') ? 'ICT' : '');
  const con = { ...puestos, estacion: una(est) }, r = facetas(xs, CAMPOSF, con, de), cuenta = new Map<string, number>();
  for (const x of f.desc ? facetas(xs, CAMPOSF, { ...con, descripcion: [] }, de).lista : r.lista) cuenta.set(x.descripcion, (cuenta.get(x.descripcion) ?? 0) + 1);
  // la estación automática no esconde nada: elegir algo que no pasó por ICT la quita sola
  return { est, opciones: f.est === undefined ? todas : r.opciones, descripciones: [...cuenta].filter(([d]) => d).sort((a, b) => b[1] - a[1]) };
}
