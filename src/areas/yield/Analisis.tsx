// DATA ANALYSIS y QM: QM contra TCQS (día × orden × estación), DfAn contra FirstFail (serial + estación) y Pareto de 2do nivel
// (código de prueba → location) de lo analizado. Todo en el equipo, con lo que esté cargado.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, KpiTile, Segmented } from '../../components/ui.tsx';
import { ParetoChart } from '../../components/charts.tsx';
import { cruzarDfan, pareto, readDfan, readQm, validarQm } from '../../lib/analisis.ts';
import { readFails } from '../../lib/fails.ts';
import { useApp, useData } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';

const n = (v: number) => v.toLocaleString('es-MX');
const TOP = 20, FILAS = 200;
const tot = (t?: { input: number; fp: number; ff: number; sp: number }) => (t ? `${n(t.input)} / ${n(t.fp)} / ${n(t.ff)} / ${n(t.sp)}` : '—');
const Falta = ({ cols }: { cols: string[] }) => <p className="app-empty"><Badge tone="bad">Faltan columnas</Badge> <span className="app-mono">{cols.join(', ')}</span></p>;

export default function Analisis() {
  const QM = useApp((s) => s.files.QM), DFAN = useApp((s) => s.files.DFAN), FALLAS = useApp((s) => s.files.FALLAS), { all } = useData();
  const qm = useMemo(() => QM && readQm(QM), [QM]), df = useMemo(() => DFAN && readDfan(DFAN), [DFAN]), ff = useMemo(() => FALLAS && readFails(FALLAS), [FALLAS]);
  const v = useMemo(() => qm && !qm.missing.length && all.length ? validarQm(qm.recs, all) : undefined, [qm, all]);
  const [cuales, setCuales] = useState('todas'), [code, setCode] = useState<string>(), [nivel2, setNivel2] = useState('location');
  const cruce = useMemo(() => df && ff && !df.missing.length && !ff.missing.length ? cruzarDfan(df.rows, ff.fails) : undefined, [df, ff]);
  const base = df && !df.missing.length ? (cruce && cuales === 'con' ? cruce.conFalla : df.rows) : [];
  const codes = useMemo(() => pareto(base, (x) => x.code), [base]), lvl2 = useMemo(() => code ? pareto(base.filter((x) => x.code === code), (x) => (nivel2 === 'location' ? x.location : x.desc || '(sin descripción)')) : [], [base, code, nivel2]);

  return (
    <>
      <PageHead title="Análisis · QM y DfAn" sub="QM contra el TCQS y DATA ANALYSIS contra las primeras fallas, con el Pareto de 2do nivel. Se carga en Yield → Carga de datos (.xlsx o .csv)." />
      {!QM && !DFAN && <p className="yc-card app-empty">Carga el QM o el DATA ANALYSIS en <Link to="/yield/carga">Carga de datos</Link>.</p>}

      {qm && <section className="yc-card yc-pad app-sec" aria-labelledby="an-qm">
        <h2 id="an-qm" className="app-h3">QM contra TCQS</h2>
        {qm.missing.length ? <Falta cols={qm.missing} /> : !all.length ? <p className="app-muted">Carga el TCQS para validarlo ({n(qm.recs.length)} filas de QM leídas).</p> : v && <>
          <p className="app-muted">Por día × orden × estación (suma de líneas y testers), solo en los días de los dos archivos: {v.dias.length ? `${v.dias[0]} a ${v.dias.at(-1)}` : 'ninguno en común'}.{qm.bad.length ? ` ${n(qm.bad.length)} filas inválidas no se usan.` : ''}</p>
          <div className="yc-grid-kpi">
            <KpiTile label="Comparados" value={n(v.comparados)} />
            <KpiTile label="Coinciden" value={v.comparados ? Math.round((v.iguales / v.comparados) * 100) : 0} unit="%" />
            <KpiTile label="Solo en QM" value={n(v.soloQm)} />
            <KpiTile label="Solo en TCQS" value={n(v.soloTcqs)} />
          </div>
          {!!v.difs.length && <div className="yc-table-wrap"><table className="yc-table">
            <caption className="app-muted">Diferencias (entradas / 1er pase / 1ra falla / 2do pase){v.difs.length > FILAS ? ` · ${FILAS} de ${n(v.difs.length)}` : ''}</caption>
            <thead><tr><th>Día</th><th>Orden</th><th>Estación</th><th className="num">QM</th><th className="num">TCQS</th></tr></thead>
            <tbody>{v.difs.slice(0, FILAS).map((d) => { const [dia, mo, g] = d.clave.split('|'); return <tr key={d.clave}><td>{dia}</td><td className="code" translate="no">{mo}</td><td>{g}</td><td className="num">{tot(d.qm)}</td><td className="num">{tot(d.tcqs)}</td></tr>; })}</tbody>
          </table></div>}
        </>}
      </section>}

      {df && <section className="yc-card yc-pad app-sec" aria-labelledby="an-df">
        <h2 id="an-df" className="app-h3">DATA ANALYSIS</h2>
        {df.missing.length ? <Falta cols={df.missing} /> : <>
          {cruce ? <div className="yc-grid-kpi">
            <KpiTile label="Unidades analizadas" value={n(df.rows.length)} />
            <KpiTile label="Con su 1ra falla" value={n(cruce.conFalla.length)} />
            <KpiTile label="Sin 1ra falla en FirstFail" value={n(cruce.sinFalla.length)} />
            <KpiTile label="1ras fallas sin analizar" value={n(cruce.sinAnalizar.length)} />
          </div> : <p className="app-muted">{n(df.rows.length)} unidades analizadas. Carga las primeras fallas (FirstFail) para cruzarlas por serial + estación.</p>}
          {df.bad.length > 0 && <p className="app-muted">{n(df.bad.length)} filas sin serial o estación no se usan.</p>}
          {cruce && <Segmented label="Unidades" value={cuales} onChange={(x) => { setCuales(x); setCode(undefined); }} options={[{ value: 'todas', label: 'Todas' }, { value: 'con', label: 'Con su 1ra falla' }]} />}
          <Segmented label="2do nivel" value={nivel2} onChange={setNivel2} options={[{ value: 'location', label: 'Location' }, { value: 'desc', label: 'Descripción del error' }]} />
          {codes.length ? <div className="app-ndf-charts">
            <ParetoChart title="Unidades analizadas por código" level={1} limit={TOP} picked={code} onPick={(c) => setCode(c === code ? undefined : c)}
              subtitle={`1er nivel${codes.length > TOP ? ` · ${TOP} de ${codes.length} códigos` : ''} · clic en una barra para ver su 2do nivel`} data={codes.map((c) => ({ label: c.name, value: c.total }))} />
            {code && <ParetoChart title={`${nivel2 === 'location' ? 'Locations' : 'Descripciones'} de ${code}`} level={2} limit={TOP} subtitle="2do nivel" data={lvl2.map((c) => ({ label: c.name, value: c.total }))} />}
          </div> : <p className="app-muted">Sin unidades para el Pareto.</p>}
        </>}
      </section>}
    </>
  );
}
