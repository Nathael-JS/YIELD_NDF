// Gráficos del WIP (módulo propio, antes en el Dashboard): con el último corte y los mismos filtros, por estación, modelo, orden,
// última estación, tiempo en la estación o serial. Un carrusel que cambia solo (con su contador y pausa) entre las barras (Pareto),
// el pastel, el reparto al 100 % y los datos; un clic en una barra, una rebanada o «Ver» abre los seriales.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, ParetoChart, PieChart, ShareChart } from '../../components/charts.tsx';
import { Ampliable, Badge, Button, ChartCarousel, Segmented, type CarouselSlide } from '../../components/ui.tsx';
import { agrupar, filtrar, nivel, RANGOS, type Dim, type Filtro } from '../../lib/wip.ts';
import type { FiltrosPiso } from '../../lib/db.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useDatos, type P } from './Dashboard.tsx';
import { FILTRO0, Filtros, Hours, n, QuitarFiltros, Seriales } from './wipParts.tsx';
import { useFiltro } from '../../lib/filtro.ts';

const DIMS: { value: Dim; label: string }[] = [{ value: 'station', label: 'Estación' }, { value: 'model', label: 'Modelo' }, { value: 'mo', label: 'Orden' },
  { value: 'prev', label: 'Última estación' }, { value: 'tiempo', label: 'Tiempo en estación' }, { value: 'serial', label: 'Serial' }];
const CICLO = 8000; // ms por gráfica
// piezas por antigüedad en su estación: [< 2 h, < 20 h, ≥ 20 h] (las barras del semáforo)
const partes = (ps: P[]): [number, number, number] => { const c: [number, number, number] = [0, 0, 0]; for (const p of ps) c[['ok', 'warn', 'bad'].indexOf(nivel(p.hours))]++; return c; };

/** `dueno` y `etapa`: de quién y qué etapa muestra (pantallas de piso), como el Dashboard. */
export default function GraficosWip({ dueno, etapa, filtros, tabla }: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; tabla?: boolean } = {}) {
  const { d, pasos, fallo } = useDatos(0, dueno), [f, setF] = useFiltro<Filtro>(dueno === undefined ? 'wip-graficos' : null, { ...FILTRO0, ...filtros, stage: etapa ? [etapa] : [] }), [dim, setDim] = useFiltro<Dim>(dueno === undefined ? 'wip-graficos-dim' : null, 'station'), [ver, setVer] = useState<{ titulo: string; ps: P[] }>();
  const filtrado = useMemo(() => filtrar(d?.piezas ?? [], pasos, f), [d, pasos, f]);
  if (d === undefined) return <><PageHead title="Gráficos · WIP" /><p className="app-muted">Cargando el último corte…</p></>;
  if (!d) return (
    <>
      <PageHead title="Gráficos · WIP" />
      <p className="yc-card app-empty">{fallo ? `No se pudo leer el último corte de la base (${fallo}). ` : 'Aún no hay un WIP guardado. '}Carga el reporte en <Link to="/wip/carga">Carga de datos</Link>.</p>
    </>
  );

  const { ps } = filtrado, nombre = DIMS.find((x) => x.value === dim)!.label;
  const gs = agrupar(ps, dim), top = dim === 'tiempo' ? gs : gs.slice(0, 20);
  const abrir = (titulo: string, xs: P[]) => xs.length && setVer({ titulo, ps: xs });
  const pick = (label: string) => { const g = gs.find((x) => x.label === label); if (g) abrir(`${nombre}: ${label}`, g.ps); };
  // filtrar desde el pastel o el reparto: solo las dimensiones que tienen filtro arriba
  // «(sin dato)» es la etiqueta de agrupar, no un valor: filtrar por ella dejaría todo vacío
  const filtrar1 = dim === 'station' || dim === 'model' || dim === 'mo' ? (label: string) => label !== '(sin dato)' && setF({ ...f, [dim]: [label] }) : undefined;
  const sinPrev = dim === 'prev' && ps.length > 0 && ps.every((p) => !p.prev);
  const anim = (c: React.ReactNode) => <div className="app-anim app-gr-slide">{c}</div>;
  const slides: CarouselSlide[] = sinPrev || !ps.length ? [] : [
    { kind: 'Barras', title: dim === 'serial' ? 'Los 20 seriales más viejos' : `Pareto por ${nombre.toLowerCase()}`, content: anim(
      dim === 'tiempo' ? <BarChart title="Piezas por tiempo en la estación" categories={gs.map((g) => g.label)} series={[{ name: 'Piezas', values: gs.map((g) => g.value), tone: 'fail', sem: RANGOS.map(([, h]) => nivel(Math.min(h, 1e6) - 1e-9)) }]} yLabel="Piezas" />
        : dim === 'serial' ? <BarChart horizontal title="Los 20 seriales con más tiempo en su estación" categories={top.map((g) => g.label)} series={[{ name: 'Horas', values: top.map((g) => g.value), tone: 'fail' }]} xLabel="Horas" />
        : <ParetoChart title={`Piezas en proceso por ${nombre.toLowerCase()}`} subtitle={gs.length > 20 ? `Las 20 con más piezas de ${gs.length}` : `${gs.length} en total`} data={gs.map((g) => ({ label: g.label, value: g.value, parts: partes(g.ps) }))} limit={20} onPick={pick} />) },
    // el pastel reparte piezas: por serial (horas) no aplica
    ...(dim === 'serial' ? [] : [{ kind: 'Pastel', title: `Reparto por ${nombre.toLowerCase()}`, content: anim(<PieChart title={`Piezas en proceso por ${nombre.toLowerCase()}`} subtitle="Las 5 con más piezas y el resto" data={gs.map((g) => ({ label: g.label, value: g.value }))} onPick={pick} onFilter={filtrar1} />) },
      { kind: 'Reparto', title: `Reparto al 100 % por ${nombre.toLowerCase()}`, content: anim(<ShareChart title={`Piezas en proceso por ${nombre.toLowerCase()}`} subtitle="Las 5 con más piezas y el resto" data={gs.map((g) => ({ label: g.label, value: g.value }))} onPick={pick} onFilter={filtrar1} />) }]),
    { kind: 'Datos', title: `${nombre}: ${n(gs.length)} ${dim === 'serial' ? 'seriales' : 'grupos'}`, content: (
      <div className="yc-table-wrap app-db-chart-t">
        <table className="yc-table">
          <thead><tr><th>{nombre}</th><th className="num">{dim === 'serial' ? 'Tiempo' : 'Piezas'}</th>{dim !== 'serial' && <th className="num">%</th>}<th /></tr></thead>
          <tbody>{top.map((g) => (
            <tr key={g.label}><td className="code">{g.label}</td>
              <td className="num">{dim === 'serial' ? <Hours h={g.value} /> : n(g.value)}</td>
              {dim !== 'serial' && <td className="num">{Math.round((g.value / ps.length) * 100)}</td>}
              <td>{g.ps.length > 0 && <Button variant="quiet" onClick={() => abrir(`${nombre}: ${g.label}`, g.ps)} aria-label={`Ver seriales de ${g.label}`}>Ver</Button>}</td></tr>
          ))}</tbody>
        </table>
      </div>
    ) },
  ];

  return (
    <>
      {/* en la TV (`tabla`): solo las gráficas, más grandes */}
      {!tabla && <>
      <PageHead title="Gráficos · WIP" sub="El último corte en barras, pastel y datos: cambian solos cada pocos segundos (pausa con el botón del contador). Toca una barra o rebanada para ver sus seriales o filtrar por ella." />
      <section className="yc-card app-wip-filters" aria-label="Filtros">
        <Filtros f={f} set={setF} opciones={filtrado.opciones} conFlujo={pasos.length > 0} />
        <QuitarFiltros n={filtrado.activos + (dim === 'station' ? 0 : 1)} onClick={() => { setF(FILTRO0); setDim('station'); }} />
      </section>
      </>}
      {d.aviso && <p className="app-muted" role="status"><Badge tone="warn">Aviso</Badge> {d.aviso}</p>}
      <section className="yc-card yc-pad app-db-charts" aria-labelledby="gr-t">
        <div className="app-db-charts-head">
          <h2 id="gr-t" className="app-h3">Por {nombre.toLowerCase()} <span className="app-muted">· {n(ps.length)} piezas · corte {d.corte}</span></h2>
          {!tabla && <Segmented label="Por" value={dim} onChange={setDim} options={DIMS} />}
        </div>
        {sinPrev ? <p className="app-empty">Este WIP no trae la estación anterior (columna GROUP_NAME): la trae el reporte WIP por orden. Carga uno para ver este gráfico.</p>
          : !ps.length ? <p className="app-muted">Ninguna pieza con estos filtros.</p>
          : <Ampliable label="los gráficos"><ChartCarousel key={dim} slides={slides} label={`Gráficos por ${nombre.toLowerCase()}`} auto={CICLO} /></Ampliable>}
      </section>
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
