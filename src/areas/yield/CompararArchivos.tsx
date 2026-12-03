// Comparativas entre archivos (0.76): TCQS contra QM (yield) y Defect (DATA ANALYSIS) contra FirstFail (NDF). Mismo orden en las dos:
// filtros → KPIs → barras A y B por estación → lo más notorio → tabla de diferencias. Todo en el equipo.
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge, KpiTile } from '../../components/ui.tsx';
import { BarChart } from '../../components/charts.tsx';
import { cruzarDfan, FILTROY0, filtrarY, readDfan, readQm, validarQm, type FiltroY } from '../../lib/analisis.ts';
import { readFails } from '../../lib/fails.ts';
import { useApp, useData } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { FiltrosY, QuitarFiltros } from '../wip/wipParts.tsx';

const n = (v: number) => v.toLocaleString('es-MX');
const FILAS = 200, BARRAS = 15, NOTORIOS = 5;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Marco({ titulo, sub, vista, falta, children }: { titulo: string; sub: string; vista: ReactNode; falta?: string; children?: ReactNode }) {
  return (
    <>
      <PageHead title={titulo} sub={sub}>{vista}</PageHead>
      {falta ? <p className="yc-card app-empty">{falta} <Link to="/yield/carga">Ir a Carga de datos</Link></p> : children}
    </>
  );
}
function Filtros({ f, set, opciones, activos }: { f: FiltroY; set: (f: FiltroY) => void; opciones: Record<keyof FiltroY, string[]>; activos: number }) {
  return <section className="yc-card app-wip-filters" aria-label="Filtros"><FiltrosY f={f} set={set} opciones={opciones} /><QuitarFiltros n={activos} onClick={() => set(FILTROY0)} /></section>;
}
const Mas = ({ total }: { total: number }) => (total > FILAS ? <p className="app-muted">Se muestran {FILAS} de {n(total)}.</p> : null);

export function TcqsVsQm({ vista }: { vista: ReactNode }) {
  const QM = useApp((s) => s.files.QM), { all } = useData(), [f, setF] = useState(FILTROY0);
  const qm = useMemo(() => QM && readQm(QM), [QM]);
  // las opciones salen de los dos archivos juntos: una orden que solo está en uno también se puede elegir
  const fil = useMemo(() => qm && filtrarY<{ model: string; mo: string; group: string }>([...qm.recs, ...all], f), [qm, all, f]);
  const v = useMemo(() => {
    if (!qm || qm.missing.length || !all.length) return;
    const pasa = (x: { model: string; mo: string; group: string }) => (['model', 'mo', 'group'] as const).every((c) => !f[c].length || f[c].includes(x[c]));
    return validarQm(qm.recs.filter(pasa), all.filter(pasa));
  }, [qm, all, f]);
  const falta = !QM ? 'Carga el QM para compararlo con el TCQS.' : !all.length ? 'Carga el TCQS para compararlo con el QM.' : qm?.missing.length ? `Al QM le faltan columnas: ${qm.missing.join(', ')}.` : undefined;
  const est = v?.porEstacion.slice(0, BARRAS) ?? [];
  return (
    <Marco titulo="Comparativas · TCQS vs QM" sub="Mismo día × orden × estación en los dos archivos: entradas, 1er pase, 1ra falla y 2do pase. Ninguno trae serial." vista={vista} falta={falta}>
      {fil && v && <>
        <Filtros f={f} set={setF} opciones={fil.opciones} activos={fil.activos} />
        {!v.dias.length ? <p className="yc-card app-empty">Sin días en común entre los dos archivos.</p> : <>
          <div className="yc-grid-kpi">
            <KpiTile label="Comparados" value={n(v.comparados)} />
            <KpiTile label="Coinciden" value={pct(v.iguales, v.comparados)} unit="%" />
            <KpiTile label="Solo en TCQS" value={n(v.soloTcqs)} />
            <KpiTile label="Solo en QM" value={n(v.soloQm)} />
          </div>
          {!!est.length && <BarChart title="Entradas por estación" subtitle={`${v.dias[0]} a ${v.dias.at(-1)} · ${est.length < v.porEstacion.length ? `${BARRAS} de ${v.porEstacion.length} estaciones, ` : ''}las de mayor diferencia primero`}
            categories={est.map((e) => e.group)} series={[{ name: 'TCQS', values: est.map((e) => e.tcqs), tone: 'pass' }, { name: 'QM', values: est.map((e) => e.qm), tone: 'second' }]} />}
          <section className="yc-card yc-pad app-sec" aria-labelledby="qm-not">
            <h2 id="qm-not" className="app-h3">Lo más notorio</h2>
            {est.some((e) => e.qm !== e.tcqs) ? <ul>{est.filter((e) => e.qm !== e.tcqs).slice(0, NOTORIOS).map((e) => <li key={e.group}><b>{e.group}</b>: TCQS {n(e.tcqs)} contra QM {n(e.qm)} entradas ({e.qm > e.tcqs ? '+' : ''}{n(e.qm - e.tcqs)} en el QM)</li>)}</ul>
              : <p className="app-muted"><Badge tone="ok">Todo cuadra</Badge> Las entradas por estación coinciden.</p>}
          </section>
          {v.difs.length ? <div className="yc-table-wrap"><table className="yc-table">
            <caption className="app-muted">Diferencias: entradas / 1er pase / 1ra falla / 2do pase</caption>
            <thead><tr><th>Día</th><th>Orden</th><th>Estación</th><th className="num">TCQS</th><th className="num">QM</th></tr></thead>
            <tbody>{v.difs.slice(0, FILAS).map((d) => {
              const [dia, mo, g] = d.clave.split('|'), t = (x?: { input: number; fp: number; ff: number; sp: number }) => (x ? `${n(x.input)} / ${n(x.fp)} / ${n(x.ff)} / ${n(x.sp)}` : '—');
              return <tr key={d.clave}><td>{dia}</td><td className="code" translate="no">{mo}</td><td>{g}</td><td className="num">{t(d.tcqs)}</td><td className="num">{t(d.qm)}</td></tr>;
            })}</tbody>
          </table></div> : <p className="app-muted">Ninguna diferencia con estos filtros.</p>}
          <Mas total={v.difs.length} />
        </>}
      </>}
    </Marco>
  );
}

export function DefectVsFirstFail({ vista }: { vista: ReactNode }) {
  const DF = useApp((s) => s.files.DFAN), FF = useApp((s) => s.files.FALLAS), [f, setF] = useState(FILTROY0);
  const df = useMemo(() => DF && readDfan(DF), [DF]), ff = useMemo(() => FF && readFails(FF), [FF]);
  const ok = df && ff && !df.missing.length && !ff.missing.length;
  const fil = useMemo(() => ok ? filtrarY<{ model: string; mo: string; group: string }>([...df.rows, ...ff.fails], f) : undefined, [ok, df, ff, f]);
  const c = useMemo(() => {
    if (!ok) return;
    const pasa = (x: { model: string; mo: string; group: string }) => (['model', 'mo', 'group'] as const).every((k) => !f[k].length || f[k].includes(x[k]));
    return cruzarDfan(df.rows.filter(pasa), ff.fails.filter(pasa));
  }, [ok, df, ff, f]);
  const falta = !DF ? 'Carga el DATA ANALYSIS (Defect) para compararlo con las primeras fallas.' : !FF ? 'Carga las primeras fallas (FirstFail) para compararlas con el Defect.'
    : df?.missing.length ? `Al Defect le faltan columnas: ${df.missing.join(', ')}.` : ff?.missing.length ? `Al FirstFail le faltan columnas: ${ff.missing.join(', ')}.` : undefined;
  const filas = useMemo(() => c ? [...c.sinFalla.map((x) => ({ ...x, donde: 'Solo en Defect' })), ...c.sinAnalizar.map((x) => ({ ...x, donde: 'Solo en FirstFail' }))] : [], [c]);
  const est = useMemo(() => {
    if (!c) return [];
    const m = new Map<string, { group: string; df: number; ff: number }>(), e = (g: string) => m.get(g) ?? m.set(g, { group: g, df: 0, ff: 0 }).get(g)!;
    for (const x of [...c.conFalla, ...c.sinFalla]) e(x.group).df++;
    for (const x of [...c.conFalla, ...c.sinAnalizar]) e(x.group).ff++; // con su pareja: el mismo serial está en los dos
    return [...m.values()].sort((a, b) => Math.abs(b.df - b.ff) - Math.abs(a.df - a.ff)).slice(0, BARRAS);
  }, [c]);
  const notorios = useMemo(() => { const m = new Map<string, number>(); for (const x of filas) m.set(x.code, (m.get(x.code) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, NOTORIOS); }, [filas]);
  const total = c ? c.conFalla.length + c.sinFalla.length + c.sinAnalizar.length : 0;
  return (
    <Marco titulo="Comparativas · Defect vs FirstFail" sub="Cada serial + estación: si está en los dos archivos, solo en el Defect (analizado sin primera falla) o solo en el FirstFail (sin analizar)." vista={vista} falta={falta}>
      {fil && c && <>
        <Filtros f={f} set={setF} opciones={fil.opciones} activos={fil.activos} />
        <div className="yc-grid-kpi">
          <KpiTile label="Seriales" value={n(total)} />
          <KpiTile label="En los dos" value={pct(c.conFalla.length, total)} unit="%" />
          <KpiTile label="Solo en Defect" value={n(c.sinFalla.length)} />
          <KpiTile label="Solo en FirstFail" value={n(c.sinAnalizar.length)} />
        </div>
        {!!est.length && <BarChart title="Seriales por estación" subtitle="Las de mayor diferencia primero" categories={est.map((e) => e.group)}
          series={[{ name: 'FirstFail', values: est.map((e) => e.ff), tone: 'fail' }, { name: 'Defect', values: est.map((e) => e.df), tone: 'second' }]} />}
        <section className="yc-card yc-pad app-sec" aria-labelledby="df-not">
          <h2 id="df-not" className="app-h3">Lo más notorio</h2>
          {notorios.length ? <ul>{notorios.map(([code, k]) => <li key={code}><span className="app-mono" translate="no">{code}</span>: {n(k)} serial{k === 1 ? '' : 'es'} sin pareja</li>)}</ul>
            : <p className="app-muted"><Badge tone="ok">Todo cuadra</Badge> Cada serial está en los dos archivos.</p>}
        </section>
        {filas.length ? <div className="yc-table-wrap"><table className="yc-table">
          <caption className="app-muted">Seriales sin pareja</caption>
          <thead><tr><th>Serial</th><th>Orden</th><th>Estación</th><th>Código</th><th>Dónde</th></tr></thead>
          <tbody>{filas.slice(0, FILAS).map((x, i) => <tr key={i}><td className="code" translate="no">{x.serial}</td><td className="code" translate="no">{x.mo}</td><td>{x.group}</td>
            <td className="code" translate="no">{x.code.length > 40 ? `${x.code.slice(0, 39)}…` : x.code}</td><td><Badge tone={x.donde === 'Solo en Defect' ? 'info' : 'warn'}>{x.donde}</Badge></td></tr>)}</tbody>
        </table></div> : <p className="app-muted">Ninguna diferencia con estos filtros.</p>}
        <Mas total={filas.length} />
      </>}
    </Marco>
  );
}
