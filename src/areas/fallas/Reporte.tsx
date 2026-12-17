// Reporte de fallas (2.8): fallas del DATA ANALYSIS por P/N, descripción (ERROR_DESC), línea y periodo, con la tasa contra el TCQS.
// Los datos vienen de la base (se guardan al cargar el DFAN en esta área); sin base, del archivo cargado en este equipo.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, ParetoChart, PieChart, TrendChart } from '../../components/charts.tsx';
import { Badge, Esqueleto, KpiTile, Select } from '../../components/ui.tsx';
import { readDfan } from '../../lib/analisis.ts';
import { loadFallas, type FallaDb } from '../../lib/db.ts';
import { deDfan, frases, grano, reporte, type Entrada, type Falla, type Reporte } from '../../lib/fallas.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { useApp } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';

const n = (x: number) => x.toLocaleString('es-MX');
const pct = (x?: number) => (x === undefined ? '—' : (Math.round(x * 1000) / 10).toLocaleString('es-MX'));

/** Fallas de la base, o del DFAN cargado si la base no tiene (o no hay conexión). */
export function useFallas() {
  const file = useApp((s) => s.files.DFAN);
  const [db, setDb] = useState<{ filas: FallaDb[]; entradas: Entrada[] } | string>();
  useEffect(() => { loadFallas().then(setDb, (e) => setDb(e.message)); }, [file]);
  const local = useMemo(() => (file ? deDfan(readDfan(file).rows) : []), [file]);
  const base = typeof db === 'object' && db.filas.length ? db : undefined;
  return { fs: (base?.filas ?? local) as Falla[], entradas: base?.entradas ?? [], err: typeof db === 'string' ? db : undefined, cargando: db === undefined, deBase: !!base };
}

type F = { est?: string; desc?: string; modelo: string; linea: string; desde: string; hasta: string };
/** Filtros del reporte: estación (ICT si hay), descripción (la más frecuente), modelo, línea y fechas. `undefined` = el valor automático. */
export function useFiltrosFallas(fs: Falla[], entradas: Entrada[]) {
  const [f, setF] = useFiltro<F>('fallas-reporte', { modelo: '', linea: '', desde: '', hasta: '' });
  const ops = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
  const estaciones = ops(fs.map((x) => x.estacion));
  const est = f.est ?? (estaciones.includes('ICT') ? 'ICT' : '');
  const enEst = fs.filter((x) => !est || x.estacion === est);
  const cuenta = new Map<string, number>();
  for (const x of enEst) cuenta.set(x.descripcion, (cuenta.get(x.descripcion) ?? 0) + x.qty);
  const descs = [...cuenta].sort((a, b) => b[1] - a[1]).map(([d]) => d);
  const desc = f.desc ?? descs[0] ?? '';
  const fechas = fs.map((x) => x.fecha).sort(), desde = f.desde || fechas[0] || '', hasta = f.hasta || fechas.at(-1) || '';
  const filtradas = enEst.filter((x) => (!desc || x.descripcion === desc) && (!f.modelo || x.modelo === f.modelo) && (!f.linea || x.linea === f.linea) && x.fecha >= desde && x.fecha <= hasta);
  const set = (p: Partial<F>) => setF({ ...f, ...p });
  const todos = (xs: string[], label = 'Todas') => [{ value: '', label }, ...xs.map((x) => ({ value: x, label: x }))];
  const controles = (
    <div className="app-wip-filters">
      <Select label="Estación" value={est} onChange={(v) => set({ est: v, desc: undefined })} options={todos(estaciones)} />
      <Select label="Descripción (ERROR_DESC)" value={desc} onChange={(v) => set({ desc: v })} options={todos(descs).map((o) => (o.value ? { ...o, label: `${o.label} (${n(cuenta.get(o.value)!)})` } : o))} />
      <Select label="Modelo" value={f.modelo} onChange={(v) => set({ modelo: v })} options={todos(ops(fs.map((x) => x.modelo)), 'Todos')} />
      <Select label="Línea" value={f.linea} onChange={(v) => set({ linea: v })} options={todos(ops(fs.map((x) => x.linea)))} />
      <label className="yc-field">Desde<input className="yc-input" type="date" value={desde} onChange={(e) => set({ desde: e.target.value })} /></label>
      <label className="yc-field">Hasta<input className="yc-input" type="date" value={hasta} onChange={(e) => set({ hasta: e.target.value })} /></label>
    </div>
  );
  const alcance = [est || 'todas las estaciones', desc || 'todas las descripciones', f.modelo, f.linea && `línea ${f.linea}`].filter(Boolean).join(' · ');
  // la tasa: entradas del mismo rango; el TCQS no trae línea, así que con una línea elegida no hay tasa
  const ent = f.linea ? [] : entradas.filter((e) => e.fecha >= desde && e.fecha <= hasta);
  const sinTasa = f.linea ? 'el TCQS no trae línea: quita el filtro de línea para ver la tasa' : undefined;
  return { filtradas, ent, sinTasa, desde, hasta, controles, alcance, g: grano(desde, hasta) };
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
export function CuerpoFallas({ r, sinTasa }: { r: Reporte; sinTasa?: string }) {
  const { resumen, acciones } = frases(r), labels = r.periodos.map((p) => p.label);
  return (
    <>
      <div className="yc-grid-kpi">
        <KpiTile label="Fallas" value={n(r.total)} />
        <KpiTile label="Tasa de falla" value={pct(r.tasa)} unit={r.tasa === undefined ? undefined : '%'} sub={r.entradas ? `de ${n(r.entradas)} entradas del TCQS` : sinTasa ?? 'sin entradas del TCQS en la base'} />
        <KpiTile label="Seriales" value={n(r.seriales)} sub={`${n(r.repetidos.length)} con 2 o más fallas`} />
        <KpiTile label="P/N de componente" value={n(r.pns)} sub={`${pct(r.conPn / Math.max(1, r.total))} % de las fallas traen P/N`} />
      </div>
      <section className="yc-card yc-pad app-sec" aria-label="Resumen y acciones">
        <h2 className="app-h3">Resumen</h2>
        <ul>{resumen.map((x) => <li key={x}>{x}</li>)}</ul>
        <h2 className="app-h3">Acciones sugeridas</h2>
        <ul>{acciones.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <div className="app-charts">
        <BarChart title="Fallas por periodo" categories={labels} series={[{ name: 'Fallas', values: r.periodos.map((p) => p.n), tone: 'fail' }]} yLabel="Fallas" />
        {r.tasa !== undefined && <TrendChart title="Tasa de falla por periodo" subtitle="Fallas ÷ entradas del TCQS (mismo día × modelo × estación)" categories={labels} lines={[{ name: 'Tasa %', values: r.periodos.map((p) => (p.tasa === undefined ? 0 : Math.round(p.tasa * 10000) / 100)), tone: 'fail' }]} yLabel="%" />}
        <ParetoChart title="Pareto por P/N" subtitle="LOCATION del DATA ANALYSIS; sin las fallas sin P/N" data={r.paretoPn.map(([label, value]) => ({ label, value }))} limit={15} />
        <PieChart title="Por categoría" subtitle="Por el prefijo del P/N" data={r.cats.map(([label, value]) => ({ label, value }))} max={6} />
        <ParetoChart title="Pareto por descripción" subtitle="ERROR_DESC con los filtros de arriba" data={r.paretoDesc.map(([label, value]) => ({ label, value }))} limit={10} />
        <ParetoChart title="Pareto por línea" subtitle="TEST_LINE del DATA ANALYSIS" data={r.paretoLinea.map(([label, value]) => ({ label, value }))} limit={12} />
      </div>
      <Calor titulo="P/N × periodo" fila="P/N" m={r.pnPeriodo} cols={labels} />
      <Calor titulo="Línea × periodo" fila="Línea" m={r.lineaPeriodo} cols={labels} />
      <Calor titulo="P/N × línea" fila="P/N" m={r.pnLinea} />
      {r.tablaPn.length > 0 && (
        <section className="yc-card yc-pad app-sec" aria-label="P/N principales">
          <h2 className="app-h3">P/N principales</h2>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>P/N</th><th>Categoría</th><th className="yc-num">Fallas</th><th className="yc-num">% con P/N</th><th className="yc-num">Seriales</th><th className="yc-num">Líneas</th><th className="yc-num">Modelos</th><th>Descripción principal</th><th>Línea principal</th></tr></thead>
              <tbody>{r.tablaPn.map((x) => (
                <tr key={x.pn}><td className="app-mono">{x.pn}</td><td>{x.categoria}</td><td className="yc-num">{n(x.n)}</td><td className="yc-num">{pct(x.share)}</td><td className="yc-num">{n(x.seriales)}</td>
                  <td className="yc-num">{n(x.lineas)}</td><td className="yc-num">{n(x.modelos)}</td><td>{x.descripcion}</td><td>{x.linea}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export default function ReporteFallas() {
  const { fs, entradas, err, cargando, deBase } = useFallas();
  const { filtradas, ent, sinTasa, controles, alcance, g } = useFiltrosFallas(fs, entradas);
  const r = useMemo(() => reporte(filtradas, ent, g), [filtradas, ent, g]);
  return (
    <>
      <PageHead title="Reporte de fallas" sub="Fallas del DATA ANALYSIS por P/N (LOCATION), descripción (ERROR_DESC), línea y periodo. La tasa usa las entradas del TCQS guardadas en la base para el mismo día, modelo y estación." />
      {err && <p className="app-muted" role="status"><Badge tone="warn">Base</Badge> Sin conexión con la base: {err}. Se usa el archivo cargado.</p>}
      {cargando ? <Esqueleto /> : !fs.length ? <p className="yc-card app-empty">Aún no hay fallas. Carga el DATA ANALYSIS en <Link to="/fallas/carga">Carga de datos</Link>.</p> : <>
        <p className="app-muted">{deBase ? 'Datos de la base' : 'Datos del archivo cargado (no están en la base)'} · {alcance}</p>
        {controles}
        {filtradas.length ? <CuerpoFallas r={r} sinTasa={sinTasa} /> : <p className="yc-card app-empty">Ninguna falla con estos filtros.</p>}
      </>}
    </>
  );
}
