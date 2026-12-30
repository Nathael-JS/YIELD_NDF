// El asistente en frases (2.79): de cada archivo cargado, qué trae, con cuáles se conecta y qué atender primero.
// Sale de las mismas funciones que usan las pantallas: aquí solo se escriben las frases. No predice nada.
import { cruzarDfan, pareto, readDfan, readQm, validarQm } from './analisis.ts';
import { porEmpacar, readTotal, SIN_FILTRO } from './empaque.ts';
import { classify, readFails } from './fails.ts';
import { enlaces } from './grafo.ts';
import { readQc, reporteRep } from './reparaciones.ts';
import { LIMITES, urgente } from './tiempos.ts';
import { by, META_FPY, pctText, readTcqs, text, toWatch } from './tcqs.ts';
import { cuello, readWip, readWipMo, subensambles, tipoSub } from './wip.ts';
import type { FileType, LoadedFile } from '../store.ts';

type Tono = 'ok' | 'warn' | 'bad' | 'info';
export interface Explica { trae: string; conecta: string[]; atiende: [Tono, string][]; /** La página donde se ve. */ ir: string; /** Filas que no se usan. */ malas: number; /** Ninguna fila se pudo usar. */ vacio?: true; wip?: ResumenWip }
/** Los números de las frases del WIP. `conectados`: ensambles de los vínculos que vienen en el WIP y cuántos hay. */
export interface ResumenWip { corte: string; enProceso: number; terminadas: number; urgentes: number; conectados?: [number, number]; bloqueadas: number; cuello?: { station: string; piezas: number; pct: number; prom: number; resto: number };
  /** Todas las piezas en proceso, por estación. */ estaciones: { station: string; piezas: number; prom: number; max: number; urgentes: number; bloqueadas: number }[] }

const n = (x: number) => x.toLocaleString('es-MX'), de = (uno: string, varios: string) => (x: number) => `${n(x)} ${x === 1 ? uno : varios}`;
const piezas = de('pieza', 'piezas'), ordenes = de('orden', 'órdenes'), modelos = de('modelo', 'modelos'), estaciones = de('estación', 'estaciones'), fallas = de('falla', 'fallas'), ensambles = de('ensamble', 'ensambles'), filas = de('fila', 'filas');
const distintos = <T>(xs: T[], k: (x: T) => string) => new Set(xs.map(k).filter(Boolean));
const dias = (xs: { date: string }[]) => { const d = [...distintos(xs, (x) => x.date)].sort(); return !d.length ? 'sin fecha' : d.length === 1 ? `del ${d[0]}` : `del ${d[0]} al ${d.at(-1)}`; };
const NOMBRE: Record<FileType, string> = { TCQS: 'TCQS', FALLAS: 'Primeras fallas', QM: 'QM', DFAN: 'Data Analysis', WIP: 'WIP', QC: 'QC', WIPMO: 'WIP por orden', VINCULOS: 'Vínculos de subensambles', SUBTOTAL: 'Total de subensambles' };
const IR: Record<FileType, string> = { TCQS: '/yield', FALLAS: '/yield/ndf', QM: '/yield/comparativas', DFAN: '/yield/comparativas', WIP: '/wip', QC: '/fallas', WIPMO: '/wip/piezas', VINCULOS: '/wip/subensambles', SUBTOTAL: '/wip/subensambles' };

function porEstacion(ps: ReturnType<typeof readWip>['piezas']): ResumenWip['estaciones'] {
  const m = new Map<string, ResumenWip['estaciones'][number]>();
  for (const p of ps) {
    const e = m.get(p.station) ?? m.set(p.station, { station: p.station, piezas: 0, prom: 0, max: 0, urgentes: 0, bloqueadas: 0 }).get(p.station)!;
    e.piezas++; e.prom += p.hours; e.max = Math.max(e.max, p.hours); e.urgentes += Number(urgente(p.hours)); e.bloqueadas += Number(p.blocked);
  }
  return [...m.values()].map((e) => ({ ...e, prom: e.prom / e.piezas })).sort((a, b) => b.piezas - a.piezas);
}

/** `esDe`: los modelos del proyecto (los mismos que filtran Yield). Solo se leen los archivos que hacen falta, una vez cada uno. */
export function explicar(files: Partial<Record<FileType, LoadedFile>>, tipos: FileType[], esDe: (modelo: string) => boolean = () => true): Partial<Record<FileType, Explica>> {
  const una = <T>(t: FileType, leer: (f: LoadedFile) => T) => { let v: T | undefined; return () => (files[t] ? v ??= leer(files[t]) : undefined); };
  const wip = una('WIP', (f) => { const r = readWip(f, f.cargado); return { ...r, todas: [...r.piezas, ...r.terminadas, ...r.ocultas] }; }), wipmo = una('WIPMO', readWipMo), total = una('SUBTOTAL', readTotal);
  const vinc = una('VINCULOS', (f) => { const c = (h: string) => f.headers.findIndex((x) => x.toUpperCase() === h), [m, o] = [c('MODEL_NAME'), c('MO_NUMBER')]; return { es: enlaces(f), filas: f.rows.map((r) => ({ model: text(r[m]), mo: text(r[o] ?? null) })) }; });
  const tcqs = una('TCQS', (f) => { const r = readTcqs(f); return { bad: r.bad, todos: r.records, xs: r.records.filter((x) => esDe(x.model)) }; }), ff = una('FALLAS', (f) => { const r = readFails(f); return { bad: r.bad, todas: r.fails, xs: r.fails.filter((x) => esDe(x.model)) }; });
  // QM y Data Analysis van completos, sin la lista de modelos: así los compara Comparar periodos
  const qm = una('QM', (f) => { const r = readQm(f); return { bad: r.bad, xs: r.recs }; }), dfan = una('DFAN', (f) => { const r = readDfan(f); return { bad: r.bad, xs: r.rows }; }), qc = una('QC', readQc);
  const conMo: Record<FileType, () => { mo: string }[] | undefined> = { WIP: () => wip()?.todas, WIPMO: wipmo, VINCULOS: () => vinc()?.filas, SUBTOTAL: () => total()?.piezas, TCQS: () => tcqs()?.xs, FALLAS: () => ff()?.xs, QM: () => qm()?.xs, DFAN: () => dfan()?.xs, QC: () => qc()?.rows };
  const mos = Object.fromEntries((Object.keys(conMo) as FileType[]).map((t) => [t, una(t, () => distintos(conMo[t]()!, (x) => x.mo))])) as Record<FileType, () => Set<string> | undefined>;

  /** Ensambles de los vínculos que vienen en el WIP, y cuántos hay. */
  const conectados = (): [number, number] => { const padres = distintos(vinc()!.es, (x) => x.padre), hay = distintos(wip()!.todas, (p) => p.serial); return [[...padres].filter((p) => hay.has(p)).length, padres.size]; };

  /** Con cada uno de los otros archivos cargados: cuántas de sus órdenes vienen también ahí; los vínculos y el WIP, además, por ensamble. */
  const conecta = (t: FileType) => {
    const suyas = mos[t]()!, otros = (Object.keys(NOMBRE) as FileType[]).filter((o) => o !== t && files[o]), out: string[] = [], nada: string[] = [];
    if (!otros.length) return ['Con ninguno todavía: es el único archivo cargado.'];
    for (const o of otros) {
      const k = [...suyas].filter((m) => mos[o]()!.has(m)).length;
      if (k) out.push(`${n(k)} de ${ordenes(suyas.size)} también en ${NOMBRE[o]}`);
      let e = 0;
      if ((t === 'VINCULOS' && o === 'WIP') || (t === 'WIP' && o === 'VINCULOS')) {
        let hay = 0; [e, hay] = conectados();
        if (e) out.push(`${n(e)} de ${ensambles(hay)} de los vínculos en el WIP`);
      }
      if (!k && !e) nada.push(NOMBRE[o]);
    }
    return nada.length ? [...out, `Sin órdenes en común con ${nada.join(', ')}`] : out;
  };

  const hacer: Record<FileType, () => Omit<Explica, 'conecta' | 'ir' | 'malas'> & { malas?: number }> = {
    WIP: () => {
      const r = wip()!, ps = r.piezas, urg = ps.filter((p) => urgente(p.hours)), c = cuello(ps.filter((p) => p.estado === 'Línea')), bloq = ps.filter((p) => p.blocked).length, a: [Tono, string][] = [];
      if (urg.length) { const v = urg.reduce((x, p) => (p.hours > x.hours ? p : x)); a.push(['bad', `${piezas(urg.length)} con más de ${LIMITES.urgente} h en su estación; la que más, ${n(Math.round(v.hours))} h en ${v.station}`]); }
      if (c) a.push(['warn', `Cuello de botella en ${c.station}: ${piezas(c.ps.length)}, ${n(Math.round(c.prom))} h en promedio`]);
      if (bloq) a.push(['warn', `${piezas(bloq)} con falla o bloqueo`]);
      return { trae: `${piezas(ps.length)} en proceso y ${n(r.terminadas.length)} terminadas, de ${modelos(distintos(r.todas, (p) => p.model).size)} y ${ordenes(mos.WIP()!.size)}, al ${r.corte.slice(0, 16)}`, atiende: a, malas: r.bad.length,
        wip: { corte: r.corte || r.ultimo, enProceso: ps.length, terminadas: r.terminadas.length, urgentes: urg.length, bloqueadas: bloq, estaciones: porEstacion(ps), ...(vinc() && { conectados: conectados() }), ...(c && { cuello: { station: c.station, piezas: c.ps.length, pct: c.pct, prom: c.prom, resto: c.resto } }) } };
    },
    WIPMO: () => {
      const os = wipmo()!, hold = os.reduce((s, o) => s + o.hold, 0), sin = os.filter((o) => o.sinIniciar > 0), a: [Tono, string][] = [];
      if (hold) { const m = os.reduce((x, o) => (o.hold > x.hold ? o : x)); a.push(['warn', `${piezas(hold)} en hold; la orden con más es ${m.mo}, con ${n(m.hold)}`]); }
      if (sin.length) a.push(['info', `${piezas(sin.reduce((s, o) => s + o.sinIniciar, 0))} sin iniciar en ${ordenes(sin.length)}`]);
      return { trae: `${ordenes(mos.WIPMO()!.size)} de ${modelos(distintos(os, (o) => o.model).size)}, con ${piezas(os.reduce((s, o) => s + o.qty, 0))} pedidas`, atiende: a };
    },
    VINCULOS: () => {
      const v = vinc()!, w = wip(), a: [Tono, string][] = [];
      if (!w) a.push(['info', 'Carga el WIP para saber cuántos ensambles se pueden armar']);
      else if (!w.terminadas.length) a.push(['warn', 'El WIP cargado no trae piezas terminadas: el stock sale en cero']);
      else {
        const d = subensambles(w.todas, files.VINCULOS!), stock = (m: string) => d.libres.filter((p) => p.model === m && tipoSub(p.station) === 'stock').length;
        for (const g of d.posibles) { const m = g.modelos.reduce((x, y) => (stock(y) < stock(x) ? y : x)); a.push([g.n ? 'info' : 'warn', `El stock de ${g.modelos.join(' + ')} alcanza para ${ensambles(g.n)}; el que menos tiene es ${m}`]); }
        if (d.hold) a.push(['warn', `${piezas(d.hold)} de subensamble con hold o falla`]);
        if (d.rep) a.push(['warn', `${piezas(d.rep)} de subensamble en reparación`]);
      }
      return { trae: `${piezas(v.filas.length)} de ${modelos(distintos(v.filas, (x) => x.model).size)} y ${ordenes(mos.VINCULOS()!.size)}; ${n(v.es.length)} ya usadas en un ensamble`, atiende: a };
    },
    SUBTOTAL: () => {
      const t = total()!, e = porEmpacar(t, SIN_FILTRO), a: [Tono, string][] = [];
      if (e.viejas.length) a.push(['bad', `${piezas(e.viejas.length)} sin empacar con más de ${LIMITES.urgente} h en su estación`]);
      if (e.estados['Con falla']) a.push(['warn', `${piezas(e.estados['Con falla'])} sin empacar con falla`]);
      return { trae: `${piezas(e.total)} de ${modelos(t.modelos.length)} y ${ordenes(mos.SUBTOTAL()!.size)}; ${n(e.empacadas)} ya empacadas, al ${t.corte.slice(0, 16)}`, atiende: a, malas: t.malas };
    },
    TCQS: () => {
      const { xs, bad } = tcqs()!, st = by(xs, (r) => r.group);
      return { trae: `${n(xs.reduce((s, r) => s + r.input, 0))} entradas en ${estaciones(st.length)} y ${ordenes(mos.TCQS()!.size)}, ${dias(xs)}`, malas: bad.length,
        atiende: toWatch(st).map((s): [Tono, string] => [s.dx[1] as Tono, `${s.name} con FPY de ${pctText(s.fpy)} %, meta ${META_FPY} %: ${s.dx[1] === 'bad' ? 'falla real, revisar la estación' : 'se recupera en retest, revisar fixture o tester'}`]) };
    },
    FALLAS: () => {
      const { xs, bad } = ff()!, a: [Tono, string][] = [], t = tcqs(), [e] = pareto(xs.map((x) => ({ ...x, qty: 1 })), (x) => x.group), [c] = pareto(xs.filter((x) => x.code).map((x) => ({ ...x, qty: 1 })), (x) => x.code);
      if (e) a.push(['warn', `${e.name} junta ${n(e.total)} de ${fallas(xs.length)}${c ? `; el código más repetido es ${c.name}` : ''}`]);
      if (!t) a.push(['info', 'Carga el TCQS para separar las falsas fallas (NDF)']);
      else { const ndf = classify(xs, t.xs).marked.filter((x) => x.estado === 'NDF').length; if (ndf) a.push(['info', `${fallas(ndf)} NDF: pasaron al volver a probarlas`]); }
      return { trae: `${fallas(xs.length)} de primera prueba en ${estaciones(distintos(xs, (x) => x.group).size)}, ${dias(xs)}`, atiende: a, malas: bad.length };
    },
    QM: () => {
      const { xs, bad } = qm()!, t = tcqs(), v = t && validarQm(xs, t.todos);
      return { trae: `${n(xs.reduce((s, r) => s + r.input, 0))} entradas en ${de('línea', 'líneas')(distintos(xs, (x) => x.line).size)} y ${estaciones(distintos(xs, (x) => x.group).size)}, ${dias(xs)}`, malas: bad.length,
        atiende: !v ? [['info', 'Carga el TCQS para validarlo']] : !v.comparados ? [['warn', 'No tiene días en común con el TCQS: no se puede validar']] : v.difs.length ? [['warn', `${n(v.difs.length)} de ${n(v.comparados)} datos no cuadran con el TCQS`]] : [] };
    },
    DFAN: () => {
      const { xs, bad } = dfan()!, f = ff(), a: [Tono, string][] = [], [l] = pareto(xs.filter((x) => x.location !== '(sin location)'), (x) => x.location);
      if (l) a.push(['warn', `La posición con más fallas es ${l.name}, con ${n(l.total)}`]);
      if (f) { const s = cruzarDfan(xs, f.todas).sinAnalizar.length; if (s) a.push(['info', `${fallas(s)} de primera prueba sin analizar`]); }
      return { trae: `${piezas(distintos(xs, (x) => x.serial).size)} analizadas en ${estaciones(distintos(xs, (x) => x.group).size)}, ${dias(xs)}`, atiende: a, malas: bad.length };
    },
    QC: () => {
      const { rows, bad } = qc()!, r = reporteRep(rows), a: [Tono, string][] = [], [x] = r.paretoRefdes;
      if (r.pendientes) a.push(['bad', `${fallas(r.pendientes)} sin reparación registrada`]);
      if (x) a.push(['warn', `El componente que más falla es ${x[0]}, con ${n(x[1])}`]);
      return { trae: `${fallas(r.total)} de ${piezas(distintos(rows, (y) => y.serial).size)} en ${estaciones(distintos(rows, (y) => y.estacion).size)}, ${dias(rows.map((y) => ({ date: y.prueba.slice(0, 10) })))}`, atiende: a, malas: bad.length };
    },
  };
  return Object.fromEntries(tipos.filter((t) => files[t]).map((t) => {
    const { malas = 0, atiende, trae, wip: w } = hacer[t]();
    // sin nada que usar no se dice «nada urgente»
    if (!conMo[t]()!.length) return [t, { trae, conecta: [], ir: IR[t], malas, vacio: true, atiende: [['warn', 'Ninguna fila se pudo usar: revisa que sea el archivo correcto y que sus modelos sean del proyecto']] } satisfies Explica];
    return [t, { trae, conecta: conecta(t), ir: IR[t], malas, ...(w && { wip: w }), atiende: malas ? [...atiende, ['warn', `${filas(malas)} sin usar, con datos que faltan o no cuadran`]] : atiende } satisfies Explica];
  }));
}
