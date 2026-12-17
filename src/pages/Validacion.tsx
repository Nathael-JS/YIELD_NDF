import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useArea } from '../areas.ts';
import { Badge, Button, KpiTile, type Tone } from '../components/ui.tsx';
import { by, congruence, modelKey, pctText } from '../lib/tcqs.ts';
import { useApp, useData } from '../store.ts';
import { readDfan, readQm } from '../lib/analisis.ts';
import { deDfan } from '../lib/fallas.ts';
import { readQc } from '../lib/reparaciones.ts';
import { NeedTcqs, PageHead } from './Layout.tsx';
import { useWip } from '../areas/wip/wipParts.tsx';

import { num as n } from '../lib/chart.ts';
const CHECK: Partial<Record<Tone, string>> = { ok: 'OK', warn: 'Revisar', info: 'Aviso' };

/** Cada área valida lo suyo: Yield el TCQS, WIP su reporte. */
export default function Validacion() {
  const area = useArea();
  if (area.id === 'fallas') return <ValidacionFallas />;
  if (area.id === 'wip') return <><PageHead title="Validación · WIP" /><WipCheck empty /></>;
  return <ValidacionYield />;
}

/** FALLAS: el DATA ANALYSIS trae sus columnas, cuántas filas se usan y cuántas no traen P/N (LOCATION). */
function ValidacionFallas() {
  const dfan = useApp((s) => s.files.DFAN), qc = useApp((s) => s.files.QC), go = useNavigate();
  const r = useMemo(() => dfan && readDfan(dfan), [dfan]), fs = useMemo(() => (r ? deDfan(r.rows) : []), [r]);
  const q = useMemo(() => qc && readQc(qc), [qc]);
  const lista = (titulo: string, checks: [Tone, string, string][]) => (
    <section className="yc-card yc-pad app-checks" aria-label={titulo}>
      <h2 className="app-h3">{titulo}</h2>
      <ul>{checks.map(([tone, t, d]) => <li key={t}><Badge tone={tone}>{CHECK[tone]}</Badge><div><b>{t}</b><p className="app-muted">{d}</p></div></li>)}</ul>
    </section>
  );
  const malas = (bad: number[]) => (bad.length ? `No se usan: filas ${bad.slice(0, 15).join(', ')}${bad.length > 15 ? '…' : ''}.` : 'Todas se usan.');
  const faltan = (xs: readonly string[]): [Tone, string, string][] => [['bad', 'Faltan columnas', xs.join(', ')]];
  const sinPn = fs.filter((f) => !f.pn).length, sinLinea = fs.filter((f) => !f.linea).length;
  const rs = q?.rows ?? [], pend = rs.filter((x) => !x.reparada).length, sinRef = rs.filter((x) => !x.refdes).length;
  return (
    <>
      <PageHead title="Validación · Fallas" sub="Qué filas del DATA ANALYSIS y del QC se usan en el Reporte de fallas.">
        <Button variant="primary" disabled={!fs.length && !rs.length} onClick={() => go('/fallas')}>Ver reporte</Button>
      </PageHead>
      {!r && !q && <p className="yc-card app-empty">Carga el DATA ANALYSIS o el QC en <Link to="/fallas/carga">Carga de datos</Link>.</p>}
      {(r || q) && <div className="yc-grid-kpi">
        {r && <KpiTile label="Fallas (DATA ANALYSIS)" value={n(fs.reduce((s, f) => s + f.qty, 0))} />}
        {q && <KpiTile label="Fallas del QC" value={n(rs.length)} sub={`${n(rs.length - pend)} reparadas`} />}
        <KpiTile label="Estaciones" value={n(new Set([...fs.map((f) => f.estacion), ...rs.map((x) => x.estacion)]).size)} />
      </div>}
      {r && lista('DATA ANALYSIS', r.missing.length ? faltan(r.missing) : [
        [r.bad.length ? 'warn' : 'ok', `${n(r.bad.length)} filas sin serial o estación`, malas(r.bad)],
        [sinPn ? 'info' : 'ok', `${n(sinPn)} fallas sin P/N`, 'LOCATION vacío: cuentan en el total, pero no en el Pareto por P/N.'],
        [sinLinea ? 'info' : 'ok', `${n(sinLinea)} fallas sin línea`, 'TEST_LINE vacío o sin la columna: van como «(sin línea)».'],
      ])}
      {q && lista('QC (reparaciones)', q.missing.length ? faltan(q.missing) : [
        [q.bad.length ? 'warn' : 'ok', `${n(q.bad.length)} filas sin serial, hora de prueba o estación`, malas(q.bad)],
        [pend ? 'info' : 'ok', `${n(pend)} sin reparación`, 'REPAIR_TIME vacío (o antes de la prueba): cuentan como pendientes.'],
        [sinRef ? 'info' : 'ok', `${n(sinRef)} sin RefDes`, 'LOCATION_CODE vacío o N/A: no entran al Pareto por RefDes.'],
        ['ok', 'Sin datos personales ni de proveedor', 'No se guardan REPAIRER, SUPPLIER, DATE_CODE ni LOT_CODE.'],
      ])}
    </>
  );
}

function ValidacionYield() {
  const { read, bom, models, all, records } = useData();
  const go = useNavigate();
  const db = useApp((s) => s.db), file = useApp((s) => s.files.TCQS);
  // estimado «real»: nuestras fórmulas sobre las filas de Juliet, contra lo que dicen las columnas de % del archivo.
  // El detalle fila por fila se guarda con la carga en la base; aquí solo el resultado. Una vez por archivo, no por pintada.
  const estimate = useMemo(() => file && congruence(file, (m) => !models || models.has(modelKey(m))), [file, models]);
  // el WIP se valida aparte: no espera al TCQS
  if (!read) return <><PageHead title="Validación · Yield" /><NeedTcqs /></>;
  if (read.missing.length) return (
    <>
      <PageHead title="Validación · Yield" />
      <p className="yc-card app-empty"><Badge tone="bad">Faltan columnas</Badge> El TCQS no trae <span className="app-mono">{read.missing.join(', ')}</span>. Revisa que sea el reporte de yield por estación.</p>
    </>
  );
  const byModel = by(all, (r) => r.model).sort((a, b) => b.input - a.input);
  const noInput = records.filter((r) => r.input === 0).length;
  // por estación, que es como se leen las tablas: en el periodo completo se compensan
  const extra = by(records, (r) => r.group).reduce((a, s) => a + s.extra, 0);
  const rawBom = new Set(bom);
  // comprobaciones de la «Guía de interpretación – YieldRateSFC y RetestRate»
  const checks: [Tone, string, string][] = [
    [read.bad.length ? 'warn' : 'ok', `${n(read.bad.length)} filas inválidas`, read.bad.length
      ? `Fecha, modelo o cantidades inválidas, o entradas ≠ 1er pase + 1ra falla (fórmula 1). No se usan: filas ${read.bad.slice(0, 15).join(', ')}${read.bad.length > 15 ? '…' : ''}.`
      : 'Todas cumplen entradas = 1er pase + 1ra falla (fórmula 1).'],
    [noInput ? 'info' : 'ok', `${n(noInput)} filas sin dato`, 'Entradas 0: se muestran como «—», no como 0 % de yield (regla 2).'],
    [extra ? 'warn' : 'ok', `${n(extra)} retests sin su 1ra falla en el rango`, 'Por estación: re-pruebas de unidades que entraron antes del corte o se re-probaron en otro equipo. No suben el yield: el retest nunca cuenta más que las primeras fallas (fórmula 10).'],
  ];
  return (
    <>
      <PageHead title="Validación · Yield" sub="Qué filas del TCQS se pueden usar y qué modelos son del proyecto Juliet.">
        <Button variant="primary" disabled={!records.length} onClick={() => go('/yield/estaciones')}>Ver yield</Button>
      </PageHead>
      {db && <p className="app-muted" role="status"><Badge tone={db[0]}>Base</Badge> {db[1]}</p>}
      <div className="yc-grid-kpi">
        <KpiTile label="Filas del TCQS" value={n(all.length + read.bad.length)} />
        <KpiTile label="Modelos en el BOM" value={models ? n(models.size) : '—'} />
        <KpiTile label="Filas de Juliet" value={n(records.length)} />
      </div>
      {(() => {
        const c = estimate;
        if (!c || !Number.isFinite(c.reportado.fpy)) return null; // lo abierto desde la base no trae columnas de %
        const pts = (a: number, b: number) => { const d = Math.round((a - b) * 10) / 10; return d ? `${d > 0 ? '+' : ''}${d} pts vs. archivo` : 'igual que el archivo'; };
        return (
          <section className="yc-card yc-pad app-sec" aria-labelledby="estimado">
            <h2 id="estimado" className="app-h3">Estimado real</h2>
            <p className="app-muted">Calculado con las fórmulas de la guía sobre {n(c.filas)} filas de Juliet. El archivo reporta FPY {pctText(c.reportado.fpy)} %, retest {pctText(c.reportado.retest)} % y Final {pctText(c.reportado.final)} % (sus columnas, ponderadas por entradas); la diferencia viene de retests de unidades de otro día y del tope de 100 % por fila.</p>
            <div className="yc-grid-kpi">
              {([['FPY', 'fpy'], ['A retest', 'retest'], ['Final Yield', 'final']] as const).map(([label, k]) => (
                <div key={k} className="yc-kpi">
                  <span className="yc-kpi-label">{label}</span>
                  <span className="yc-kpi-value">{pctText(c.calculado[k])}<span className="yc-kpi-unit">%</span></span>
                  <span className="yc-kpi-delta app-muted">{pts(c.calculado[k], c.reportado[k])}</span>
                </div>
              ))}
            </div>
          </section>
        );
      })()}
      <section className="yc-card yc-pad app-checks" aria-label="Comprobaciones">
        <h2 className="app-h3">Comprobaciones</h2>
        <ul>
          {checks.map(([tone, title, text]) => (
            <li key={title}><Badge tone={tone}>{CHECK[tone]}</Badge><div><strong>{title}</strong><p className="app-muted">{text}</p></div></li>
          ))}
          {!models && <li><Badge tone="info">Sin filtro</Badge><div><strong>Sin Excel de modelos</strong><p className="app-muted">Un administrador sube el Excel del BOM en Base de datos para quedarte solo con Juliet. Mientras tanto se usan todos los modelos.</p></div></li>}
        </ul>
      </section>
      <QmCheck />
      <div className="yc-table-wrap">
        <table className="yc-table">
          <thead><tr><th>Modelo</th><th className="num">Filas</th><th className="num">Entradas</th><th>Proyecto</th></tr></thead>
          <tbody>
            {byModel.map((m) => {
              const inJuliet = models?.has(modelKey(m.name));
              return (
                <tr key={m.name}>
                  <td className="code">{m.name}</td>
                  <td className="num">{n(all.filter((r) => r.model === m.name).length)}</td>
                  <td className="num">{n(m.input)}</td>
                  <td>{!models ? <Badge tone="neutral">Sin filtro</Badge>
                    : !inJuliet ? <Badge tone="warn">Fuera del proyecto</Badge>
                    : rawBom.has(m.name.toUpperCase()) ? <Badge tone="ok">Juliet</Badge>
                    : <Badge tone="ok">Juliet · en el BOM como {m.name.replace(/^SA/i, 'MA')}</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Validación del WIP, independiente del TCQS: qué filas se usan, qué formato es y hasta qué hora se cuenta el tiempo. */
function WipCheck({ empty }: { empty?: boolean }) {
  const { file, read, mine } = useWip();
  const go = useNavigate();
  if (!file || !read) return empty ? <p className="yc-card app-empty">Carga el reporte WIP en <Link to="/wip/carga">Carga de datos</Link>.</p> : null;
  if (read.missing.length) return <p className="yc-card app-empty"><Badge tone="bad">WIP · faltan columnas</Badge> {file.name} no trae <span className="app-mono">{read.missing.join(', ')}</span>.</p>;
  const ps = mine(read.piezas), unicas = read.filas - read.bad.length - read.repetidas;
  const checks: [Tone, string, string][] = [
    [read.repetidas ? 'info' : 'ok', `${n(read.repetidas)} filas repetidas`, 'El MES repite filas de la misma pieza: se cuenta una vez, con su llegada más reciente.'],
    [read.bad.length ? 'warn' : 'ok', `${n(read.bad.length)} filas inválidas`, read.bad.length ? `Sin serial, estación u hora; no se usan: filas ${read.bad.slice(0, 15).join(', ')}${read.bad.length > 15 ? '…' : ''}.` : 'Todas traen serial, estación y hora.'],
    [read.fuente === 'movimiento' ? 'warn' : 'ok', `Tiempo contado hasta ${read.corte.slice(0, 16)}`, read.fuente === 'archivo' ? 'El reporte general trae las horas en la estación (HOUR).' : read.fuente === 'carga' ? `Reporte por orden: sin HOUR, las horas se cuentan hasta la carga del archivo. Último movimiento: ${read.ultimo.slice(0, 16)}.` : 'Archivo cargado antes de 0.27: se cuenta hasta el último movimiento. Vuelve a cargarlo para contar hasta la hora de carga.'],
  ];
  return (
    <section className="yc-card yc-pad app-checks" aria-labelledby="wip-check">
      <h2 id="wip-check" className="app-h3">WIP · {file.name} <Badge tone="info">{read.formato === 'por orden' ? 'Reporte por orden' : 'Reporte general'}</Badge></h2>
      <div className="yc-grid-kpi">
        <KpiTile label="Piezas en el archivo" value={n(unicas)} />
        <KpiTile label="En proceso (Juliet)" value={n(ps.length)} />
        <KpiTile label="Terminadas y empaque" value={n(mine(read.terminadas).length + mine(read.ocultas).length)} />
        <KpiTile label="Órdenes" value={n(new Set(ps.map((p) => p.mo)).size)} />
      </div>
      <ul>{checks.map(([tone, title, text]) => <li key={title}><Badge tone={tone}>{CHECK[tone]}</Badge><div><strong>{title}</strong><p className="app-muted">{text}</p></div></li>)}</ul>
      <div className="yc-row"><Button variant="primary" onClick={() => go('/wip/piezas')}>Ver WIP</Button></div>
    </section>
  );
}


/** QM (0.76): se lee junto al TCQS; la comparación fila por fila está en Comparativas → TCQS vs QM. */
function QmCheck() {
  const QM = useApp((s) => s.files.QM), qm = useMemo(() => QM && readQm(QM), [QM]);
  if (!qm) return null;
  return (
    <section className="yc-card yc-pad app-checks" aria-labelledby="qm-check">
      <h2 id="qm-check" className="app-h3">QM · {QM!.name}</h2>
      <ul>
        {qm.missing.length ? <li><Badge tone="bad">Revisar</Badge><div><strong>Faltan columnas</strong><p className="app-muted app-mono">{qm.missing.join(', ')}</p></div></li> : <>
          <li><Badge tone="ok">OK</Badge><div><strong>{n(qm.recs.length)} filas leídas</strong><p className="app-muted">Día × línea × orden × estación. <Link to="/yield/comparativas">Compararlo con el TCQS</Link>.</p></div></li>
          <li><Badge tone={qm.bad.length ? 'warn' : 'ok'}>{qm.bad.length ? 'Revisar' : 'OK'}</Badge><div><strong>{n(qm.bad.length)} filas inválidas</strong><p className="app-muted">{qm.bad.length ? `Sin fecha, orden o estación, o con cantidades inválidas. No se usan: filas ${qm.bad.slice(0, 15).join(', ')}${qm.bad.length > 15 ? '…' : ''}.` : 'Todas traen fecha, orden, estación y cantidades.'}</p></div></li>
        </>}
      </ul>
    </section>
  );
}
