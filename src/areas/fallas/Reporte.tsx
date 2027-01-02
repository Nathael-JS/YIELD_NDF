// Reporte de fallas: las fallas del QC por P/N, descripción (ERROR_DESC), línea y periodo, con la tasa contra el TCQS,
// y de la misma fuente RefDes, tester, código RC y tiempo a reparar (2.9).
// Los datos vienen de la base (se guardan al cargar el QC en esta área); sin base, del archivo cargado en este equipo.
import { Fragment, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BarChart, ParetoChart, PieChart, TrendChart } from '../../components/charts.tsx';
import { Badge, ChartCarousel, Esqueleto, KpiTile, MultiSelect, Select, type CarouselSlide } from '../../components/ui.tsx';
import { Cambio, KpiCard } from '../../design-system/index.tsx';
import { OtrasAreas, QuitarFiltros } from '../wip/wipParts.tsx';
import ChartZoom from '../yield/ChartZoom.tsx';
import type { Slide } from '../yield/slides.tsx';
import { num as n } from '../../lib/chart.ts';
import { loadReparaciones, type CambioFallas, type ReparacionDb } from '../../lib/db.ts';
import { cambios, categoria, deQc, frases, grano, opcionesFallas, picos, reporte, type Entrada, type FiltroF, type Reporte } from '../../lib/fallas.ts';
import Papa from 'papaparse';
import { download } from '../../lib/download.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { accionesRep, MAS_DE, readQc, reporteRep, type Reparacion, type ReporteRep } from '../../lib/reparaciones.ts';
import { useApp } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';

const pct = (x?: number) => (x === undefined ? '—' : (Math.round(x * 1000) / 10).toLocaleString('es-MX', { minimumFractionDigits: 1 }));
const corto = (s: string) => new Date(`${s}T12:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '');
// los comentarios van por gráfica, fechas y filtros; los filtros como código corto (la clave cabe en 200 caracteres)
const huella = (s: string) => { let h = 5381; for (const c of s) h = (h * 33 + c.codePointAt(0)!) >>> 0; return h.toString(36); };
const horasTxt = (h?: number) => (h === undefined ? '—' : h < 1 ? `${Math.round(h * 60)} min` : `${(Math.round(h * 10) / 10).toLocaleString('es-MX')} h`);

/** Fallas del QC de la base, o del QC cargado si la base no tiene (o no hay conexión). */
export function useFallas() {
  const qc = useApp((s) => s.files.QC);
  const [db, setDb] = useState<{ filas: ReparacionDb[]; entradas: Entrada[]; cambio: CambioFallas | null } | string>();
  useEffect(() => { loadReparaciones().then(setDb, (e) => setDb(e.message)); }, [qc]);
  const local = useMemo(() => (qc ? readQc(qc).rows : []), [qc]);
  const base = typeof db === 'object' && db.filas.length ? db : undefined;
  return { rs: (base?.filas ?? local) as Reparacion[], entradas: base?.entradas ?? [], cambio: base?.cambio ?? undefined, err: typeof db === 'string' ? db : undefined, cargando: db === undefined, deBase: !!base };
}

/** «Qué cambió contra la carga anterior»: plegado en una línea con lo principal; abierto, los números y dónde están las fallas nuevas.
 *  Va en la página y en el HTML (sin JavaScript: es un <details>). */
export function CambioCarga({ c }: { c: CambioFallas }) {
  const cuando = new Date(c.subida).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', '');
  // lista con barra delgada: de un vistazo dónde se juntan las nuevas; la primera, en el color de falla y las demás neutras
  const lista = (titulo: string, xs: [string, number][]) => !!xs.length && (
    <div className="yc-table-wrap">
      <table className="yc-table app-cambio-tabla">
        <thead><tr><th>{titulo}</th><th className="num">Nuevas</th></tr></thead>
        <tbody>{xs.map(([k, v]) => (
          <tr key={k}><td>{k}<span className="app-cambio-barra" style={{ width: `${(v / xs[0][1]) * 100}%` }} /></td><td className="num">{n(v)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
  return (
    <details className="app-codes app-cambio">
      <summary>{c.antes ? `Cambio contra la carga anterior · ${n(c.nuevas)} nuevas, ${n(c.reparadas)} reparadas, ${n(c.salieron)} ya no vienen` : 'Cambio contra la carga anterior · primera carga de este rango'}</summary>
      <div className="app-cambio-cuerpo">
        <p className="app-muted">{`${c.archivo} · ${corto(c.desde)} a ${corto(c.hasta)} · ${c.estaciones.join(', ')} · subido el ${cuando} por ${c.usuario}`}</p>
        {!c.antes ? <p className="app-muted">No había fallas guardadas en ese rango y esas estaciones: no hay carga anterior que comparar.</p> : <>
          <div className="yc-grid-kpi">
            <KpiTile label="Fallas en el rango" value={n(c.ahora)} delta={c.ahora - c.antes} good={c.ahora <= c.antes} deltaLabel="vs. carga anterior" />
            <KpiTile label="Nuevas" value={n(c.nuevas)} sub="no venían en la carga anterior" />
            <KpiTile label="Reparadas" value={n(c.reparadas)} sub="pendientes antes, con reparación ahora" />
            <KpiTile label="Ya no vienen" value={n(c.salieron)} sub="estaban en la carga anterior" />
          </div>
          {!!c.nuevas && <div className="app-cambio-listas">{lista('Estación', c.porEstacion)}{lista('Modelo', c.porModelo)}{lista('P/N', c.porPn)}</div>}
        </>}
      </div>
    </details>
  );
}

type KpiTileProps = ComponentProps<typeof KpiTile>;
type F = FiltroF & { top?: string };
const SIN: F = { modelo: '', mo: [], linea: '', desde: '', hasta: '', rc: '', tester: '' };
/** Lo que se filtra con un clic en las tablas del reporte. */
export type Clave = 'pn' | 'refdes' | 'tester' | 'rc' | 'modelo';
/** Filtros conectados (cada uno ofrece lo que dejan los demás): estación (ICT si hay), descripción, modelo, orden, línea, código RC, tester y fechas. `undefined` = el valor automático. */
export function useFiltrosFallas(rs: Reparacion[], entradas: Entrada[]) {
  const [f, setF] = useFiltro<F>('fallas-reporte', SIN);
  const ops = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  const estaciones = ops(rs.map((x) => x.estacion));
  const { est, opciones: op, descripciones } = useMemo(() => opcionesFallas(rs, f), [rs, f]), cuenta = new Map(descripciones);
  // como el HTML: de entrada todas las descripciones de la estación y el modelo
  const desc = f.desc ?? '';
  const fechas = rs.map((x) => x.prueba.slice(0, 10)).sort(), desde = f.desde || fechas[0] || '', hasta = f.hasta || fechas.at(-1) || '';
  // la tasa: entradas del mismo rango; el TCQS no trae línea ni código RC, y por orden y tester no se cruza: con esos filtros no hay tasa
  const parcial = f.mo.length ? 'orden' : f.linea ? 'línea' : f.rc ? 'código RC' : f.tester ? 'tester' : '';
  const q = { est, desc, modelo: f.modelo, mo: f.mo, linea: f.linea, rc: f.rc, tester: f.tester, pn: f.pn ?? '', refdes: f.refdes ?? '', desde, hasta, parcial, inicio: fechas[0] ?? '' };
  // memo: así el reporte (y el del periodo anterior) solo se recalcula cuando cambian los datos o un filtro
  const { reps, filtradas, ent, antes, comparado } = useMemo(() => filtrar(rs, entradas, q),
    [rs, entradas, est, desc, f.modelo, f.mo, f.linea, f.rc, f.tester, f.pn, f.refdes, desde, hasta, parcial, fechas[0]]);
  // para el HTML de todas: los mismos filtros, una estación y un modelo a la vez («» = todos los modelos) y todas sus descripciones.
  // Con un solo modelo, «todos» y ese modelo serían la misma sección
  const mods = ops(rs.map((x) => x.modelo)), modelos = f.modelo ? [f.modelo] : mods.length > 1 ? ['', ...mods] : [''];
  const porEstacion = () => estaciones.flatMap((e) => modelos.map((m) => ({ est: e, modelo: m, ...filtrar(rs, entradas, { ...q, est: e, modelo: m, desc: '' }) })))
    .filter((x) => x.reps.length);
  const set = (p: Partial<F>) => setF({ ...f, ...p });
  // lo elegido sigue a la vista aunque con los demás filtros ya no haya ninguna
  const todos = (xs: string[], v = '', label = 'Todas') => [{ value: '', label }, ...(v && !xs.includes(v) ? [v, ...xs] : xs).map((x) => ({ value: x, label: x }))];
  const activos = [f.modelo, f.mo.length, f.est !== undefined, f.desc, f.linea, f.rc, f.tester, f.top, f.desde, f.hasta, f.pn, f.refdes].filter(Boolean).length;
  const controles = (
    <div className="app-wip-filters">
      <Select label="Modelo" value={f.modelo} onChange={(v) => set({ modelo: v })} options={todos(op.modelo, f.modelo, 'Todos')} />
      <MultiSelect label="Orden" todos="Todas" value={f.mo} options={op.mo} onChange={(mo) => set({ mo })} />
      <Select label="Estación" value={est} onChange={(v) => set({ est: v })} options={todos(op.estacion, est)} />
      <QuitarFiltros n={activos} onClick={() => setF(SIN)} />
      {/* el resto de filtros, plegado: abierto si alguno está puesto */}
      <details className="app-codes app-fallas-mas" open={!!(f.desc || f.linea || f.rc || f.tester || f.top || f.desde || f.hasta || f.pn || f.refdes)}>
        <summary>Más filtros</summary>
        <div className="app-wip-filters">
          <Select label="Descripción (ERROR_DESC)" value={desc} onChange={(v) => set({ desc: v })} options={todos(descripciones.map(([d]) => d), desc).map((o) => (o.value ? { ...o, label: `${o.label.replace(/\\n/g, ' · ')} (${n(cuenta.get(o.value) ?? 0)})` } : o))} />
          <Select label="Línea" value={f.linea} onChange={(v) => set({ linea: v })} options={todos(op.linea, f.linea)} />
          <Select label="Código RC" value={f.rc} onChange={(v) => set({ rc: v })} options={todos(op.rc, f.rc, 'Todos')} />
          <Select label="Tester" value={f.tester} onChange={(v) => set({ tester: v })} options={todos(op.tester, f.tester, 'Todos')} />
          <Select label="Top N" value={f.top ?? ''} onChange={(v) => set({ top: v })} options={[{ value: '', label: 'Como el reporte (12 · 20 · 15)' }, ...['10', '15', '20', '30'].map((x) => ({ value: x, label: x }))]} />
          <label className="yc-field">Desde<input className="yc-input" type="date" value={desde} onChange={(e) => set({ desde: e.target.value })} /></label>
          <label className="yc-field">Hasta<input className="yc-input" type="date" value={hasta} onChange={(e) => set({ hasta: e.target.value })} /></label>
          {/* P/N y posición se eligen con un clic en las tablas del reporte; aquí se quitan */}
          {f.pn && <span className="yc-field">P/N<button type="button" className="yc-btn yc-btn-secondary" onClick={() => set({ pn: '' })} aria-label={`Quitar el filtro de P/N ${f.pn}`}>{f.pn} ✕</button></span>}
          {f.refdes && <span className="yc-field">Posición<button type="button" className="yc-btn yc-btn-secondary" onClick={() => set({ refdes: '' })} aria-label={`Quitar el filtro de posición ${f.refdes}`}>{f.refdes} ✕</button></span>}
        </div>
      </details>
    </div>
  );
  const resto = [f.modelo, f.mo.length > 0 && `orden ${f.mo.join(', ')}`, f.linea && `línea ${f.linea}`, f.rc && `RC ${f.rc}`, f.tester && `tester ${f.tester}`, f.pn && `P/N ${f.pn}`, f.refdes && `posición ${f.refdes}`];
  const alcanceTodas = ['todas las estaciones y modelos (se eligen en el archivo)', 'todas las descripciones', ...resto].filter(Boolean).join(' · ');
  const alcance = [est || 'todas las estaciones', desc.replace(/\\n/g, ' · ') || 'todas las descripciones', ...resto].filter(Boolean).join(' · ');
  const sinTasa = parcial ? `con filtro de ${parcial} no hay tasa: las entradas no se separan así` : undefined;
  return { reps, filtradas, ent, sinTasa, desde, hasta, controles, alcance, g: grano(desde, hasta), top: f.top ? Number(f.top) : undefined, antes, comparado, porEstacion, alcanceTodas, mo: f.mo, soloOrden: (mo: string[]) => setF({ ...SIN, mo, est: '' }), pick: (k: Clave, v: string) => set({ [k]: v }) };
}

type Q = { est: string; desc: string; modelo: string; mo: string[]; linea: string; rc: string; tester: string; pn: string; refdes: string; desde: string; hasta: string; parcial: string; inicio: string };
/** Las fallas con los filtros, sus entradas del TCQS y el periodo anterior del mismo largo (para «qué cambió»). */
function filtrar(rs: Reparacion[], entradas: Entrada[], q: Q) {
  const { est, desc, desde, hasta, inicio } = q;
  const pasa = (x: Reparacion, de: string, a: string) => (!est || x.estacion === est) && (!desc || x.descripcion === desc) && (!q.modelo || x.modelo === q.modelo) && (!q.mo.length || q.mo.includes(x.mo))
    && (!q.linea || x.linea === q.linea) && (!q.rc || x.rc === q.rc) && (!q.tester || x.tester === q.tester)
    && (!q.pn || x.pn === q.pn) && (!q.refdes || x.refdes === q.refdes) && x.prueba.slice(0, 10) >= de && x.prueba.slice(0, 10) <= a;
  const entDe = (de: string, a: string) => (q.parcial ? [] : entradas.filter((e) => e.fecha >= de && e.fecha <= a));
  const reps = rs.filter((x) => pasa(x, desde, hasta));
  // periodo anterior: solo si los datos lo cubren completo
  const dia = (s: string, k: number) => new Date(Date.parse(s) + k * 864e5).toISOString().slice(0, 10);
  const largo = desde && hasta ? Math.round((Date.parse(hasta) - Date.parse(desde)) / 864e5) + 1 : 0;
  const aDesde = largo > 0 ? dia(desde, -largo) : '', aHasta = largo > 0 ? dia(desde, -1) : '';
  const repsAntes = aDesde && aDesde >= inicio ? rs.filter((x) => pasa(x, aDesde, aHasta)) : [];
  const antes = repsAntes.length ? { filtradas: deQc(repsAntes), ent: entDe(aDesde, aHasta), rango: `${corto(aDesde)} – ${corto(aHasta)}` } : undefined;
  const comparado = !aDesde ? '' : antes ? `Comparado con ${antes.rango} (${n(largo)} días antes)`
    : aDesde < inicio ? `Sin comparación: los datos empiezan el ${corto(inicio)} y el periodo anterior (${corto(aDesde)} – ${corto(aHasta)}) no está completo`
    : `Sin fallas del ${corto(aDesde)} al ${corto(aHasta)} para comparar`;
  return { reps, filtradas: deQc(reps), ent: entDe(desde, hasta), antes, comparado };
}

/** Matriz con celdas coloreadas por cantidad (mapa de calor), sin librería. */
function Calor({ titulo, m, fila, cols }: { titulo: string; m: Reporte['lineaPeriodo']; fila: string; cols?: string[] }) {
  if (!m.filas.length || !m.cols.length) return null;
  const max = Math.max(1, ...m.celdas.flat());
  return (
    <section className="yc-card yc-pad app-sec" aria-label={titulo}>
      <h2 className="app-h3">{titulo}</h2>
      <div className="yc-table-wrap">
        <table className="yc-table app-calor">
          <thead><tr><th>{fila}</th>{(cols ?? m.cols).map((c) => <th key={c} className="yc-num">{c}</th>)}<th className="yc-num">Total</th></tr></thead>
          <tbody>{m.filas.map((r, i) => (
            <tr key={r}><th scope="row" className="app-mono">{r}</th>
              {m.celdas[i].map((x, j) => <td key={j} className="yc-num" style={x ? { background: `color-mix(in srgb, var(--data-fail) ${Math.round(10 + 70 * x / max)}%, transparent)` } : undefined}>{x ? n(x) : ''}</td>)}
              <td className="yc-num"><b>{n(m.celdas[i].reduce((s, x) => s + x, 0))}</b></td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

/** Un renglón del summary: etiqueta en su columna y texto con los datos (marcados con **) en negritas. */
const Renglon = ({ k, v }: { k: string; v: string }) => (
  <li><span className="app-sum-k">{k}</span><span>{v.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</span></li>
);

/** El cuerpo del reporte: lo usa la página y el HTML de Descargas. */
/** `carrusel`: en la página todo el reporte va en un carrusel; el HTML descargado lo deja seguido (se imprimen todas). */
/** `ra`/`rango`: el reporte del periodo anterior, para los cambios y la lámina «Qué cambió». */
/** `zoom`: el rango del filtro; con él, cada gráfica del carrusel tiene «Ampliar» (datos, comentarios e imagen). */
/** `pick`: con él, P/N, posición, tester, RC y modelo de las tablas son enlaces que filtran el reporte (solo en la página). */
export function CuerpoFallas({ r, rr, sinTasa, carrusel, ra, rango, zoom, pick }: { r: Reporte; rr: ReporteRep; sinTasa?: string; carrusel?: boolean; ra?: Reporte; rango?: string;
  zoom?: { desde: string; hasta: string; alcance: string }; pick?: (k: Clave, v: string) => void }) {
  const val = (k: Clave, v: string) => (!v ? '—' : pick ? <button type="button" className="yc-link app-pick" onClick={() => pick(k, v)} title={`Filtrar el reporte por ${v}`}>{v}</button> : v);
  const [open, setOpen] = useState<Slide>();
  const { resumen, acciones } = frases(r), labels = r.periodos.map((p) => p.label), datos = (xs: [string, number][]) => xs.map(([label, value]) => ({ label, value }));
  const est = r.estacion ? ` ${r.estacion}` : '';
  // más fallas es peor: el cambio va en rojo si sube
  const dif = (a: number, b?: number) => (b === undefined ? {} : { delta: a - b, good: a <= b, deltaLabel: `vs. ${rango}` });
  const ok = <T,>(x: T | false): x is T => !!x;
  // para «Ampliar»: la tabla de cada gráfica, con su % y % acumulado
  const filas = (que: string, xs: [string, number][]) => {
    const tot = xs.reduce((a, [, v]) => a + v, 0) || 1;
    let acum = 0;
    return { head: [que, 'Fallas', '%', '% acum.'], rows: xs.map(([k, v]) => [k, v, pct(v / tot), pct((acum += v) / tot)]) };
  };
  // responsabilidad sin las series en cero: apartan su lugar y corren cada barra de su modelo. Con una sola, la gráfica no
  // dibuja leyenda, así que su nombre va en el subtítulo
  const resp = r.respModelo.series.map((x, i) => ({ ...x, tone: (['second', 'fail', 'ndf'] as const)[i] })).filter((x) => x.values.some((v) => v > 0));
  const principales = ([
    { id: 'periodo', summary: { head: ['Periodo', 'Fallas'], rows: r.periodos.map((p) => [p.label, p.n]) }, kind: 'Barras', title: "Fallas por periodo", content: <BarChart title="Fallas por periodo" subtitle="Fallas de componente distintas" categories={labels} series={[{ name: 'Fallas', values: r.periodos.map((p) => p.n), tone: 'fail' }]} yLabel="Fallas" /> },
    r.tasa !== undefined && { id: 'tasa', summary: { head: ['Periodo', 'Fallas', 'Entradas', 'Tasa %'], rows: r.periodos.map((p) => [p.label, p.n, p.ent, pct(p.tasa)]) }, kind: 'Línea', title: "Tasa de daño por periodo", content: <TrendChart title="Tasa de daño por periodo" subtitle={`Fallas ÷ entradas${est} del TCQS (mismo día × modelo × estación)`} categories={labels} lines={[{ name: 'Tasa %', values: r.periodos.map((p) => (p.tasa === undefined ? 0 : Math.round(p.tasa * 10000) / 100)), tone: 'fail' }]} yLabel="%" /> },
    r.discretos.length > 0 && { id: 'discretos', summary: filas('P/N', r.discretos), kind: 'Pareto', title: "P/N discretos", content: <ParetoChart title="P/N discretos" subtitle="Resistores, capacitores, diodos, inductores y LEDs" data={datos(r.discretos)} limit={r.tops.disc} /> },
    r.paretoRefdes.length > 0 && { id: 'refdes', summary: filas('RefDes', r.paretoRefdes), kind: 'Pareto', title: `Top ${r.tops.loc} posiciones con falla`, content: <ParetoChart title={`Top ${r.tops.loc} posiciones con falla`} subtitle="LOCATION_CODE (RefDes); sin N/A" data={datos(r.paretoRefdes)} limit={r.tops.loc} /> },
    { id: 'categoria', summary: filas('Categoría', r.cats), kind: 'Pastel', title: "Por categoría", content: <PieChart title="Por categoría" subtitle="Por el prefijo del P/N; una falla con componentes de dos categorías cuenta en las dos" data={datos(r.cats)} max={6} centro="registros" /> },
    r.respModelo.cats.length > 0 && { id: 'responsabilidad', summary: { head: ['Modelo', ...r.respModelo.series.map((x) => x.name)], rows: r.respModelo.cats.map((c, i) => [c, ...r.respModelo.series.map((x) => x.values[i])]) }, kind: 'Barras', title: "Responsabilidad por modelo", content: <BarChart title="Responsabilidad por modelo" subtitle={resp.length === 1 ? `Parte o proceso según REASON_DESC · todas: ${resp[0].name}` : "Parte o proceso según REASON_DESC"} categories={r.respModelo.cats} series={resp} yLabel="Fallas" /> },
  ] as (Slide | false)[]).filter(ok);
  const detalle = ([
    { id: 'pn', summary: filas('P/N', r.paretoPn), kind: 'Pareto', title: "Pareto por P/N", content: <ParetoChart title="Pareto por P/N" subtitle="ERROR_ITEM_CODE del QC; sin las fallas sin P/N" data={datos(r.paretoPn)} limit={15} /> },
    { id: 'tester', summary: filas('Tester', r.paretoTester), kind: 'Pareto', title: "Pareto por tester", content: <ParetoChart title="Pareto por tester" subtitle="TEST_STATION del QC" data={datos(r.paretoTester)} limit={12} /> },
    rr.paretoRc.length > 0 && { id: 'rc', summary: filas('Código RC', rr.paretoRc), kind: 'Pareto', title: "Por código RC", content: <ParetoChart title="Por código RC" subtitle="REASON_CODE: causa o responsabilidad" data={datos(rr.paretoRc)} limit={12} /> },
    { id: 'descripcion', summary: filas('Descripción', r.paretoDesc), kind: 'Pareto', title: "Pareto por descripción", content: <ParetoChart title="Pareto por descripción" subtitle="ERROR_DESC con los filtros de arriba" data={datos(r.paretoDesc)} limit={10} /> },
    { id: 'linea', summary: filas('Línea', r.paretoLinea), kind: 'Pareto', title: "Pareto por línea", content: <ParetoChart title="Pareto por línea" subtitle="TEST_LINE del QC" data={datos(r.paretoLinea)} limit={12} /> },
  ] as (Slide | false)[]).filter(ok);
  const calor = (titulo: string, fila: string, m: Reporte['lineaPeriodo'], cols?: string[]): CarouselSlide | false =>
    m.filas.length > 0 && m.cols.length > 0 && { kind: 'Mapa de calor', title: titulo, content: <Calor titulo={titulo} fila={fila} m={m} cols={cols} /> };
  const calores = [calor(`Top ${r.tops.disc} P/N discretos × periodo`, 'P/N', r.discPeriodo, labels), calor('Posición (RefDes) × periodo', 'RefDes', r.refdesPeriodo, labels),
    calor('Posición × tester', 'RefDes', r.refdesTester), calor('Tester × periodo', 'Tester', r.testerPeriodo, labels)].filter(ok);
  const caloresFin = [calor('Línea × periodo', 'Línea', r.lineaPeriodo, labels), calor('P/N × línea', 'P/N', r.pnLinea)].filter(ok);
  // CSV de la tabla, con los números sin formato (para Excel); solo en la página, el HTML ya es el documento
  const r1 = (x: number) => Math.round(x * 1000) / 10;
  const csv = (nombre: string, filas: (string | number)[][]) => zoom && (
    <button type="button" className="yc-btn yc-btn-secondary" onClick={() => download(`fallas-${nombre}-${zoom.desde}-${zoom.hasta}.csv`,
      new Blob(['\ufeff' + Papa.unparse(filas, { escapeFormulae: true })], { type: 'text/csv' }))}>Exportar CSV</button>
  );
  const tablas = ([
    r.tablaRefdes.length > 0 && { kind: 'Tabla', title: `Top ${r.tops.hot} posiciones con más fallas`, content: (
        <section className="yc-card yc-pad app-sec" aria-label="Posiciones con más fallas">
          <h2 className="app-h3">Top {r.tops.hot} posiciones con más fallas</h2>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>RefDes</th><th className="yc-num">Registros</th><th className="yc-num">%</th><th className="yc-num">% acum.</th><th>P/N principal</th><th>Tester principal</th><th>RC principal</th><th className="yc-num">Modelos</th></tr></thead>
              <tbody>{r.tablaRefdes.map((x) => (
                <tr key={x.refdes}><td className="app-mono">{val('refdes', x.refdes)}</td><td className="yc-num">{n(x.n)}</td><td className="yc-num">{pct(x.share)}</td><td className="yc-num">{pct(x.acum)}</td>
                  <td className="app-mono">{val('pn', x.pn)}</td><td>{val('tester', x.tester)}</td><td>{val('rc', x.rc)}</td><td className="yc-num">{n(x.modelos)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {csv('posiciones', [['RefDes', 'Registros', '%', '% acum.', 'P/N principal', 'Tester principal', 'RC principal', 'Modelos'],
            ...r.tablaRefdes.map((x) => [x.refdes, x.n, r1(x.share), r1(x.acum), x.pn, x.tester, x.rc, x.modelos])])}
        </section>
      ) },
    r.tablaPn.length > 0 && { kind: 'Tabla', title: `Top ${r.tops.disc} P/N discretos`, content: (
        <section className="yc-card yc-pad app-sec" aria-label="P/N discretos">
          <h2 className="app-h3">Top {r.tops.disc} P/N discretos</h2>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>P/N</th><th>Categoría</th><th className="yc-num">Fallas</th><th className="yc-num">% discretos</th><th className="yc-num">Seriales</th><th className="yc-num">Líneas</th><th>Modelo principal</th><th>RefDes principal</th><th>Tester principal</th><th>RC principal</th><th>Descripción principal</th></tr></thead>
              <tbody>{r.tablaPn.map((x) => (
                <tr key={x.pn}><td className="app-mono">{val('pn', x.pn)}</td><td>{x.categoria}</td><td className="yc-num">{n(x.n)}</td><td className="yc-num">{pct(x.share)}</td><td className="yc-num">{n(x.seriales)}</td>
                  <td className="yc-num">{n(x.lineas)}</td><td>{val('modelo', x.modelo)}</td><td className="app-mono">{val('refdes', x.refdes)}</td><td>{val('tester', x.tester)}</td><td>{val('rc', x.rc)}</td><td>{x.descripcion}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {csv('pn', [['P/N', 'Categoría', 'Fallas', '% discretos', 'Seriales', 'Líneas', 'Modelo principal', 'RefDes principal', 'Tester principal', 'RC principal', 'Descripción principal'],
            ...r.tablaPn.map((x) => [x.pn, x.categoria, x.n, r1(x.share), x.seriales, x.lineas, x.modelo, x.refdes, x.tester, x.rc, x.descripcion])])}
        </section>
      ) },
  ] as (CarouselSlide | false)[]).filter(ok);
  // como el reporte original: fallas, P/N, modelo, tasa de daño del modelo, TOP1 discreto y seriales repetidos; abajo, la reparación
  const kpi = {
    fallas: { label: 'Fallas de componente', value: n(r.total), ...dif(r.total, ra?.total), sub: r.tasa !== undefined ? `tasa ${pct(r.tasa)} % de ${n(r.entradas)} entradas del TCQS` : sinTasa ?? 'sin entradas del TCQS en la base' },
    pns: { label: 'P/N de componente', value: n(r.pns), ...dif(r.pns, ra?.pns), sub: `${pct(r.conPn / Math.max(1, r.total))} % de las fallas traen P/N` },
    modelo: { label: 'Modelo', value: <span className="app-kpi-largo">{r.modelo?.nombre ?? '—'}</span>, sub: r.modelo ? `${n(r.modelo.n)} fallas (${pct(r.modelo.n / Math.max(1, r.total))} %)${r.modelos > 1 ? ` · ${n(r.modelos)} modelos` : ''}` : undefined },
    tasa: { label: 'Tasa de daño del modelo', value: pct(r.modelo?.tasa ?? r.modelo?.pRepetir), unit: r.modelo ? '%' : undefined, sub: !r.modelo ? undefined : r.modelo.tasa !== undefined ? `fallas ÷ ${n(r.modelo.entradas)} entradas · repetir: ${pct(r.modelo.pRepetir)} %` : `probabilidad de repetir: ${n(r.modelo.repiten)} de ${n(r.modelo.seriales)} seriales con falla fallaron 2+ veces` },
    top1: { label: 'TOP1 P/N discreto', value: <span className="app-kpi-largo">{r.topDiscreto?.[0] ?? '—'}</span>, sub: r.topDiscreto ? `${n(r.topDiscreto[1])} fallas · ${categoria(r.topDiscreto[0])}` : 'sin resistores, capacitores ni diodos' },
    repetidos: { label: 'SN con fallas repetidas', value: n(r.repetidos.length), ...dif(r.repetidos.length, ra?.repetidos.length), sub: `${pct(r.repetidos.length / Math.max(1, r.seriales))} % de ${n(r.seriales)} seriales${r.repetidos[0] ? ` · máx. ${n(r.repetidos[0][1])}` : ''}` },
    pendientes: { label: 'Sin reparación', value: n(rr.pendientes), sub: `${pct(rr.pendientes / Math.max(1, rr.total))} % de las fallas` },
    mediana: { label: 'Mediana a reparar', value: horasTxt(rr.mediana), sub: 'de la prueba a la reparación' },
    lentas: { label: `Más de ${MAS_DE} h`, value: n(rr.lentas), sub: `${pct(rr.lentas / Math.max(1, rr.reparadas))} % de las reparadas` },
    refdes: { label: 'Con RefDes', value: n(rr.conRefdes), sub: `${pct(rr.conRefdes / Math.max(1, rr.total))} % de las fallas` },
  } satisfies Record<string, KpiTileProps>;
  const tiles = (...xs: (keyof typeof kpi)[]) => <div className="yc-grid-kpi">{xs.map((k) => <KpiTile key={k} {...kpi[k]} />)}</div>;
  // en la página, lo principal en tarjetas arriba del carrusel y el resto en su lámina; el HTML los lleva todos juntos
  const tarjeta = (k: 'fallas' | 'repetidos' | 'pendientes' | 'mediana', x: KpiTileProps = kpi[k], malo = k === 'pendientes' && rr.pendientes > 0) => (
    <KpiCard label={x.label} value={x.value} tone={malo ? 'faults' : undefined}
      hint={<>{x.delta != null && <><Cambio delta={x.delta} good={!!x.good} label={x.deltaLabel!} /> · </>}<span>{x.sub}</span></>} />
  );
  const pk = ra ? picos(r, ra) : [];
  const pico = pk.length > 0 && `${pk.map(([k, p, x]) => `**${k}** **${n(p)} → ${n(x)}**`).join(', ')}: al doble o más contra ${rango}`;
  const resumenSec = (
      <section className="yc-card yc-pad app-sec app-sum" aria-label="Resumen del análisis">
        <h2 className="app-h3">Resumen del análisis</h2>
        <ul>{pico && <Renglon k="Alerta de pico" v={pico} />}{resumen.map(([k, v]) => <Renglon key={k} k={k} v={v} />)}</ul>
        <h2 className="app-h3">Acciones de mejora</h2>
        <p className="app-muted">Por prioridad, con los datos de arriba</p>
        <ul>{acciones.map(([k, v]) => <Renglon key={k} k={k} v={v} />)}{accionesRep(rr).map(([k, v]) => <Renglon key={k} k={k} v={v} />)}</ul>
      </section>
  );
  // uno por renglón y a lo más 5, para que la tabla quepa
  const renglones = (xs: string[]) => (xs.length ? [...xs.slice(0, 5), ...(xs.length > 5 ? [`y ${n(xs.length - 5)} más`] : [])].join('\n') : '—');
  const cambio = ra && (
    <section className="yc-card yc-pad app-sec" aria-label="Qué cambió">
      <h2 className="app-h3">Qué cambió contra {rango}</h2>
      <p className="app-muted">Fallas <b>{n(ra.total)} → {n(r.total)}</b>{ra.tasa !== undefined && r.tasa !== undefined && <> · tasa <b>{pct(ra.tasa)} % → {pct(r.tasa)} %</b></>} · mismo largo y mismos filtros; el top es el de las gráficas</p>
      <div className="yc-table-wrap">
        <table className="yc-table app-lineas">
          <thead><tr><th>Qué</th><th>Entran al top</th><th>Salen del top</th><th>Suben más</th><th>Bajan más</th></tr></thead>
          <tbody>{cambios(r, ra).map((x) => (
            <tr key={x.nombre}><td>{x.nombre}</td><td className="app-mono">{renglones(x.entran)}</td><td className="app-mono">{renglones(x.salen)}</td>
              <td className="app-mono">{renglones(x.suben.map(([k, d]) => `${k} +${n(d)}`))}</td><td className="app-mono">{renglones(x.bajan.map(([k, d]) => `${k} ${n(d)}`))}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
  const lista = (xs: CarouselSlide[]) => xs.map((x) => <Fragment key={x.title}>{x.content}</Fragment>);
  // en la página todo el documento va en un carrusel, una sección a la vez; el HTML descargado lo deja seguido
  const ampliable = (xs: Slide[]) => (!zoom ? xs : xs.map((x) => ({ ...x, content: (
    <div className="app-zoomable">
      {x.content}
      <button type="button" className="yc-btn yc-btn-secondary app-zoom-btn" onClick={() => setOpen(x)} aria-label={`Ampliar: ${x.title}`}>⤢ Ampliar</button>
    </div>
  ) })));
  if (carrusel) return (
    <>
    <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Indicadores">{tarjeta('fallas')}{tarjeta('pendientes')}{tarjeta('mediana')}{tarjeta('repetidos')}</section>
    <div className="app-fallas-car">
      <ChartCarousel key={zoom?.alcance} label="Reporte de fallas" slides={[{ kind: 'Resumen', title: 'Resumen del análisis', content: resumenSec }, { kind: 'Indicadores', title: 'Más indicadores', content: tiles('top1', 'modelo', 'tasa', 'pns', 'lentas', 'refdes') },
        ...(cambio ? [{ kind: 'Comparación', title: 'Qué cambió', content: cambio }] : []), ...ampliable(principales), ...calores, ...tablas, ...ampliable(detalle), ...caloresFin]} />
      {/* comentarios por gráfica y rango de fechas, como en Gráficos de Yield */}
      {open && zoom && <ChartZoom slide={open} origen="Reporte de fallas" range={`${corto(zoom.desde)} – ${corto(zoom.hasta)}`} grafica={`fallas|${open.id}|${zoom.desde}|${zoom.hasta}|${huella(zoom.alcance)}`} onClose={() => setOpen(undefined)} />}
    </div>
    </>
  );
  return (
    <>
      {tiles('fallas', 'pns', 'modelo', 'tasa', 'top1', 'repetidos')}
      {tiles('pendientes', 'mediana', 'lentas', 'refdes')}
      {resumenSec}
      {cambio}
      <div className="app-charts">{lista(principales)}</div>
      {lista(calores)}
      {lista(tablas)}
      <h2 className="app-h3">Más detalle</h2>
      <div className="app-charts">{lista(detalle)}</div>
      {lista(caloresFin)}
    </>
  );
}

export default function ReporteFallas() {
  const { rs, entradas, err, cargando, deBase, cambio } = useFallas();
  const { reps, filtradas, ent, sinTasa, controles, alcance, g, top, antes, comparado, desde, hasta, pick, mo, soloOrden } = useFiltrosFallas(rs, entradas);
  // orden que llega de WIP o Yield: todas sus fallas, en cualquier estación
  const loc = useLocation(), nav = useNavigate(), deOtra = (loc.state as { mo?: string[] } | null)?.mo;
  useEffect(() => { if (deOtra) { soloOrden(deOtra); nav(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]);
  const r = useMemo(() => reporte(filtradas, ent, g, top), [filtradas, ent, g, top]), rr = useMemo(() => reporteRep(reps), [reps]);
  const ra = useMemo(() => antes && reporte(antes.filtradas, antes.ent, g, top), [antes, g, top]);
  return (
    <>
      <PageHead title="Reporte de fallas" sub="Qué componentes fallan, dónde y cuánto tardan en repararse" />
      {err && <p className="app-muted" role="status"><Badge tone="warn">Base</Badge> Sin conexión con la base: {err}. Se usa el archivo cargado.</p>}
      {cargando ? <Esqueleto /> : !rs.length ? <p className="yc-card app-empty">Aún no hay fallas. Carga el QC en <Link to="/fallas/carga">Cargar archivos</Link>.</p> : <>
        <p className="app-muted">{deBase ? 'Datos de la base' : 'Datos del archivo cargado (no están en la base)'} · {alcance}</p>
        {cambio && <CambioCarga c={cambio} />}
        {controles}
        <OtrasAreas mos={mo} />
        {comparado && <p className="app-muted">{comparado}</p>}
        {reps.length ? <CuerpoFallas r={r} rr={rr} sinTasa={sinTasa} carrusel ra={ra} rango={antes?.rango} zoom={{ desde, hasta, alcance }} pick={pick} /> : <p className="yc-card app-empty">Ninguna falla con estos filtros.</p>}
      </>}
    </>
  );
}
