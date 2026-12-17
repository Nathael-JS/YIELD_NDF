// Reporte de fallas: las fallas del QC por P/N, descripción (ERROR_DESC), línea y periodo, con la tasa contra el TCQS,
// y de la misma fuente RefDes, tester, código RC y tiempo a reparar (2.9).
// Los datos vienen de la base (se guardan al cargar el QC en esta área); sin base, del archivo cargado en este equipo.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, ParetoChart, PieChart, TrendChart } from '../../components/charts.tsx';
import { Badge, Esqueleto, KpiTile, Select } from '../../components/ui.tsx';
import { loadReparaciones, type ReparacionDb } from '../../lib/db.ts';
import { categoria, deQc, frases, grano, reporte, type Entrada, type Reporte } from '../../lib/fallas.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { accionesRep, MAS_DE, readQc, reporteRep, type Reparacion, type ReporteRep } from '../../lib/reparaciones.ts';
import { useApp } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';

const n = (x: number) => x.toLocaleString('es-MX');
const pct = (x?: number) => (x === undefined ? '—' : (Math.round(x * 1000) / 10).toLocaleString('es-MX'));
const horasTxt = (h?: number) => (h === undefined ? '—' : h < 1 ? `${Math.round(h * 60)} min` : `${(Math.round(h * 10) / 10).toLocaleString('es-MX')} h`);

/** Fallas del QC de la base, o del QC cargado si la base no tiene (o no hay conexión). */
export function useFallas() {
  const qc = useApp((s) => s.files.QC);
  const [db, setDb] = useState<{ filas: ReparacionDb[]; entradas: Entrada[] } | string>();
  useEffect(() => { loadReparaciones().then(setDb, (e) => setDb(e.message)); }, [qc]);
  const local = useMemo(() => (qc ? readQc(qc).rows : []), [qc]);
  const base = typeof db === 'object' && db.filas.length ? db : undefined;
  return { rs: (base?.filas ?? local) as Reparacion[], entradas: base?.entradas ?? [], err: typeof db === 'string' ? db : undefined, cargando: db === undefined, deBase: !!base };
}

type F = { est?: string; desc?: string; modelo: string; linea: string; desde: string; hasta: string; rc: string; tester: string };
/** Filtros: estación (ICT si hay), descripción (la más frecuente), modelo, línea, código RC, tester y fechas. `undefined` = el valor automático. */
export function useFiltrosFallas(rs: Reparacion[], entradas: Entrada[]) {
  const [f, setF] = useFiltro<F>('fallas-reporte', { modelo: '', linea: '', desde: '', hasta: '', rc: '', tester: '' });
  const ops = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  const estaciones = ops(rs.map((x) => x.estacion));
  const est = f.est ?? (estaciones.includes('ICT') ? 'ICT' : '');
  const enEst = rs.filter((x) => !est || x.estacion === est);
  const cuenta = new Map<string, number>();
  for (const x of enEst) cuenta.set(x.descripcion, (cuenta.get(x.descripcion) ?? 0) + 1);
  const descs = [...cuenta].sort((a, b) => b[1] - a[1]).map(([d]) => d);
  const desc = f.desc ?? descs[0] ?? '';
  const fechas = rs.map((x) => x.prueba.slice(0, 10)).sort(), desde = f.desde || fechas[0] || '', hasta = f.hasta || fechas.at(-1) || '';
  const reps = enEst.filter((x) => (!desc || x.descripcion === desc) && (!f.modelo || x.modelo === f.modelo) && (!f.linea || x.linea === f.linea)
    && (!f.rc || x.rc === f.rc) && (!f.tester || x.tester === f.tester) && x.prueba.slice(0, 10) >= desde && x.prueba.slice(0, 10) <= hasta);
  const set = (p: Partial<F>) => setF({ ...f, ...p });
  const todos = (xs: string[], label = 'Todas') => [{ value: '', label }, ...xs.map((x) => ({ value: x, label: x }))];
  const controles = (
    <div className="app-wip-filters">
      <Select label="Estación" value={est} onChange={(v) => set({ est: v, desc: undefined })} options={todos(estaciones)} />
      <Select label="Descripción (ERROR_DESC)" value={desc} onChange={(v) => set({ desc: v })} options={todos(descs).map((o) => (o.value ? { ...o, label: `${o.label} (${n(cuenta.get(o.value)!)})` } : o))} />
      <Select label="Modelo" value={f.modelo} onChange={(v) => set({ modelo: v })} options={todos(ops(rs.map((x) => x.modelo)), 'Todos')} />
      <Select label="Línea" value={f.linea} onChange={(v) => set({ linea: v })} options={todos(ops(rs.map((x) => x.linea)))} />
      <Select label="Código RC" value={f.rc} onChange={(v) => set({ rc: v })} options={todos(ops(enEst.map((x) => x.rc)), 'Todos')} />
      <Select label="Tester" value={f.tester} onChange={(v) => set({ tester: v })} options={todos(ops(enEst.map((x) => x.tester)), 'Todos')} />
      <label className="yc-field">Desde<input className="yc-input" type="date" value={desde} onChange={(e) => set({ desde: e.target.value })} /></label>
      <label className="yc-field">Hasta<input className="yc-input" type="date" value={hasta} onChange={(e) => set({ hasta: e.target.value })} /></label>
    </div>
  );
  const alcance = [est || 'todas las estaciones', desc || 'todas las descripciones', f.modelo, f.linea && `línea ${f.linea}`, f.rc && `RC ${f.rc}`, f.tester && `tester ${f.tester}`].filter(Boolean).join(' · ');
  // la tasa: entradas del mismo rango; el TCQS no trae línea ni código RC, y por tester no se cruza: con esos filtros no hay tasa
  const parcial = f.linea ? 'línea' : f.rc ? 'código RC' : f.tester ? 'tester' : '';
  const ent = parcial ? [] : entradas.filter((e) => e.fecha >= desde && e.fecha <= hasta);
  const sinTasa = parcial ? `con filtro de ${parcial} no hay tasa: el TCQS no se separa así` : undefined;
  return { reps, filtradas: deQc(reps), ent, sinTasa, desde, hasta, controles, alcance, g: grano(desde, hasta) };
}

/** Matriz con celdas coloreadas por cantidad (mapa de calor), sin librería. */
function Calor({ titulo, m, fila, cols }: { titulo: string; m: Reporte['pnPeriodo']; fila: string; cols?: string[] }) {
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

/** El cuerpo del reporte: lo usa la página y el HTML de Descargas. */
export function CuerpoFallas({ r, rr, sinTasa }: { r: Reporte; rr: ReporteRep; sinTasa?: string }) {
  const { resumen, acciones } = frases(r), labels = r.periodos.map((p) => p.label), datos = (xs: [string, number][]) => xs.map(([label, value]) => ({ label, value }));
  return (
    <>
      {/* como el reporte original: fallas, P/N, modelo, tasa de daño del modelo, TOP1 discreto y seriales repetidos */}
      <div className="yc-grid-kpi">
        <KpiTile label="Fallas de componente" value={n(r.total)} sub={r.tasa !== undefined ? `tasa ${pct(r.tasa)} % de ${n(r.entradas)} entradas del TCQS` : sinTasa ?? 'sin entradas del TCQS en la base'} />
        <KpiTile label="P/N de componente" value={n(r.pns)} sub={`${pct(r.conPn / Math.max(1, r.total))} % de las fallas traen P/N`} />
        <KpiTile label="Modelo" value={r.modelo?.nombre ?? '—'} sub={r.modelo ? `${n(r.modelo.n)} fallas (${pct(r.modelo.n / Math.max(1, r.total))} %)${r.modelos > 1 ? ` · ${n(r.modelos)} modelos` : ''}` : undefined} />
        <KpiTile label="Tasa de daño del modelo" value={pct(r.modelo?.tasa ?? r.modelo?.pRepetir)} unit={r.modelo ? '%' : undefined}
          sub={!r.modelo ? undefined : r.modelo.tasa !== undefined ? `fallas ÷ ${n(r.modelo.entradas)} entradas · repetir: ${pct(r.modelo.pRepetir)} %` : `probabilidad de repetir: ${n(r.modelo.repiten)} de ${n(r.modelo.seriales)} seriales con falla fallaron 2+ veces`} />
        <KpiTile label="TOP1 P/N discreto" value={r.topDiscreto?.[0] ?? '—'} sub={r.topDiscreto ? `${n(r.topDiscreto[1])} fallas · ${categoria(r.topDiscreto[0])}` : 'sin resistores, capacitores ni diodos'} />
        <KpiTile label="SN con fallas repetidas" value={n(r.repetidos.length)} sub={`${pct(r.repetidos.length / Math.max(1, r.seriales))} % de ${n(r.seriales)} seriales${r.repetidos[0] ? ` · máx. ${n(r.repetidos[0][1])}` : ''}`} />
      </div>
      <div className="yc-grid-kpi">
        <KpiTile label="Sin reparación" value={n(rr.pendientes)} sub={`${pct(rr.pendientes / Math.max(1, rr.total))} % de las fallas`} />
        <KpiTile label="Mediana a reparar" value={horasTxt(rr.mediana)} sub="de la prueba a la reparación" />
        <KpiTile label={`Más de ${MAS_DE} h`} value={n(rr.lentas)} sub={`${pct(rr.lentas / Math.max(1, rr.reparadas))} % de las reparadas`} />
        <KpiTile label="Con RefDes" value={n(rr.conRefdes)} sub={`${pct(rr.conRefdes / Math.max(1, rr.total))} % de las fallas`} />
      </div>
      <section className="yc-card yc-pad app-sec" aria-label="Resumen y acciones">
        <h2 className="app-h3">Resumen</h2>
        <ul>{resumen.map((x) => <li key={x}>{x}</li>)}</ul>
        <h2 className="app-h3">Acciones sugeridas</h2>
        <ul>{[...acciones, ...accionesRep(rr)].map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <div className="app-charts">
        <BarChart title="Fallas por periodo" categories={labels} series={[{ name: 'Fallas', values: r.periodos.map((p) => p.n), tone: 'fail' }]} yLabel="Fallas" />
        {r.tasa !== undefined && <TrendChart title="Tasa de falla por periodo" subtitle="Fallas ÷ entradas del TCQS (mismo día × modelo × estación)" categories={labels} lines={[{ name: 'Tasa %', values: r.periodos.map((p) => (p.tasa === undefined ? 0 : Math.round(p.tasa * 10000) / 100)), tone: 'fail' }]} yLabel="%" />}
        <ParetoChart title="Pareto por P/N" subtitle="ERROR_ITEM_CODE del QC; sin las fallas sin P/N" data={datos(r.paretoPn)} limit={15} />
        <PieChart title="Por categoría" subtitle="Por el prefijo del P/N" data={datos(r.cats)} max={6} />
        {rr.paretoRefdes.length > 0 && <ParetoChart title="Pareto por RefDes" subtitle="LOCATION_CODE del QC; sin N/A" data={datos(rr.paretoRefdes)} limit={15} />}
        <ParetoChart title="Pareto por tester" subtitle="TEST_STATION del QC" data={datos(rr.paretoTester)} limit={12} />
        {rr.paretoRc.length > 0 && <ParetoChart title="Por código RC" subtitle="REASON_CODE: causa o responsabilidad" data={datos(rr.paretoRc)} limit={12} />}
        <ParetoChart title="Pareto por descripción" subtitle="ERROR_DESC con los filtros de arriba" data={datos(r.paretoDesc)} limit={10} />
        <ParetoChart title="Pareto por línea" subtitle="TEST_LINE del QC" data={datos(r.paretoLinea)} limit={12} />
      </div>
      <Calor titulo="P/N × periodo" fila="P/N" m={r.pnPeriodo} cols={labels} />
      <Calor titulo="Línea × periodo" fila="Línea" m={r.lineaPeriodo} cols={labels} />
      <Calor titulo="P/N × línea" fila="P/N" m={r.pnLinea} />
      <Calor titulo="RefDes × tester" fila="RefDes" m={rr.refdesTester} />
      {r.tablaPn.length > 0 && (
        <section className="yc-card yc-pad app-sec" aria-label="P/N principales">
          <h2 className="app-h3">P/N principales</h2>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>P/N</th><th>Categoría</th><th className="yc-num">Fallas</th><th className="yc-num">% con P/N</th><th className="yc-num">Seriales</th><th className="yc-num">Líneas</th><th className="yc-num">Modelos</th><th>RefDes principal</th><th>Tester principal</th><th>Descripción principal</th><th>Línea principal</th></tr></thead>
              <tbody>{r.tablaPn.map((x) => (
                <tr key={x.pn}><td className="app-mono">{x.pn}</td><td>{x.categoria}</td><td className="yc-num">{n(x.n)}</td><td className="yc-num">{pct(x.share)}</td><td className="yc-num">{n(x.seriales)}</td>
                  <td className="yc-num">{n(x.lineas)}</td><td className="yc-num">{n(x.modelos)}</td><td className="app-mono">{rr.porPn[x.pn]?.refdes || '—'}</td><td>{rr.porPn[x.pn]?.tester || '—'}</td><td>{x.descripcion}</td><td>{x.linea}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export default function ReporteFallas() {
  const { rs, entradas, err, cargando, deBase } = useFallas();
  const { reps, filtradas, ent, sinTasa, controles, alcance, g } = useFiltrosFallas(rs, entradas);
  const r = useMemo(() => reporte(filtradas, ent, g), [filtradas, ent, g]), rr = useMemo(() => reporteRep(reps), [reps]);
  return (
    <>
      <PageHead title="Reporte de fallas" sub="Fallas del QC por P/N, descripción (ERROR_DESC), línea, RefDes, tester, código RC y periodo, con la tasa contra el TCQS del mismo día, modelo y estación, y el tiempo de la prueba a la reparación." />
      {err && <p className="app-muted" role="status"><Badge tone="warn">Base</Badge> Sin conexión con la base: {err}. Se usa el archivo cargado.</p>}
      {cargando ? <Esqueleto /> : !rs.length ? <p className="yc-card app-empty">Aún no hay fallas. Carga el QC en <Link to="/fallas/carga">Carga de datos</Link>.</p> : <>
        <p className="app-muted">{deBase ? 'Datos de la base' : 'Datos del archivo cargado (no están en la base)'} · {alcance}</p>
        {controles}
        {reps.length ? <CuerpoFallas r={r} rr={rr} sinTasa={sinTasa} /> : <p className="yc-card app-empty">Ninguna falla con estos filtros.</p>}
      </>}
    </>
  );
}
