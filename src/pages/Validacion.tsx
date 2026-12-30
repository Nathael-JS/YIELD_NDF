import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useArea } from '../areas.ts';
import { Badge, Button, KpiTile, Select, type Tone } from '../components/ui.tsx';
import { by, congruence, modelKey, pctText, totals } from '../lib/tcqs.ts';
import { loadMetrica, loadReporteSeriales, loadWipHxh, type ReporteSeriales } from '../lib/db.ts';
import { useApp, useData } from '../store.ts';
import { readQm } from '../lib/analisis.ts';
import { readQc, reporteRep } from '../lib/reparaciones.ts';
import { horasDe, metHxh, metNdf, metPareto, metWip, metYield } from '../lib/metricas.ts';
import { resumenWip } from '../lib/wip.ts';
import { ConexionesGuardadas } from './Conexiones.tsx';
import { Comparacion, iguales, type FilaComparada } from './Comparacion.tsx';
import { NeedTcqs, PageHead } from './Layout.tsx';
import { useWip } from '../areas/wip/wipParts.tsx';

import { num as n } from '../lib/chart.ts';
const CHECK: Partial<Record<Tone, string>> = { ok: 'OK', warn: 'Revisar', info: 'Aviso' };

/** Cada área valida lo suyo: Yield el TCQS, WIP su reporte. */
export default function Validacion() {
  const area = useArea();
  if (area.id === 'fallas') return <ValidacionFallas />;
  if (area.id === 'wip') return <><PageHead title="Validación" /><WipCheck empty /><CompararWip /><Seriales /><ConexionesGuardadas /></>;
  return <ValidacionYield />;
}

/** FALLAS: el DATA ANALYSIS trae sus columnas, cuántas filas se usan y cuántas no traen P/N (LOCATION). */
function ValidacionFallas() {
  const qc = useApp((s) => s.files.QC), go = useNavigate();
  const q = useMemo(() => qc && readQc(qc), [qc]);
  const lista = (titulo: string, checks: [Tone, string, string][]) => (
    <section className="yc-card yc-pad app-checks" aria-label={titulo}>
      <h2 className="app-h3">{titulo}</h2>
      <ul>{checks.map(([tone, t, d]) => <li key={t}><Badge tone={tone}>{CHECK[tone]}</Badge><div><b>{t}</b><p className="app-muted">{d}</p></div></li>)}</ul>
    </section>
  );
  const malas = (bad: number[]) => (bad.length ? `No se usan: filas ${bad.slice(0, 15).join(', ')}${bad.length > 15 ? '…' : ''}.` : 'Todas se usan.');
  const faltan = (xs: readonly string[]): [Tone, string, string][] => [['bad', 'Faltan columnas', xs.join(', ')]];
  const rs = q?.rows ?? [], rr = reporteRep(rs), pend = rs.filter((x) => !x.reparada).length, sinRef = rs.filter((x) => !x.refdes).length, sinPn = rs.filter((x) => !x.pn).length;
  return (
    <>
      <PageHead title="Validación" sub="Qué filas del QC se usan en el reporte">
        <Button variant="primary" disabled={!rs.length} onClick={() => go('/fallas')}>Ver reporte</Button>
      </PageHead>
      {!q && <p className="yc-card app-empty">Carga el QC en <Link to="/fallas/carga">Cargar archivos</Link>.</p>}
      {q && <div className="yc-grid-kpi">
        <KpiTile label="Filas del archivo" value={n(qc!.rows.length)} />
        <KpiTile label="Fallas" value={n(rr.total)} sub={`${n(rr.reparadas)} reparadas · ${n(rs.length)} filas por componente`} />
        <KpiTile label="Estaciones" value={n(new Set(rs.map((x) => x.estacion)).size)} />
      </div>}
      {q && lista('QC', q.missing.length ? faltan(q.missing) : [
        [q.bad.length ? 'warn' : 'ok', `${n(q.bad.length)} filas sin serial, hora de prueba o estación`, malas(q.bad)],
        [sinPn ? 'info' : 'ok', `${n(sinPn)} fallas sin P/N`, 'ERROR_ITEM_CODE vacío o N/A: cuentan en el total, pero no en el Pareto por P/N.'],
        [pend ? 'info' : 'ok', `${n(pend)} sin reparación`, 'REPAIR_TIME vacío (o antes de la prueba): cuentan como pendientes.'],
        [sinRef ? 'info' : 'ok', `${n(sinRef)} sin RefDes`, 'LOCATION_CODE vacío o N/A: no entran al Pareto por RefDes.'],
        ['ok', 'Sin datos personales ni de proveedor', 'No se guardan REPAIRER, SUPPLIER, DATE_CODE ni LOT_CODE.'],
      ])}
      {rs.length > 0 && <Comparacion clave={`${qc!.name}|${qc!.loadedAt}`} pedir={async () => {
        const s = await loadMetrica<ReturnType<typeof metPareto>>('pareto', { archivo: qc!.name.slice(0, 300) }), m = metPareto(rs, [], s.parametros.umbral_pareto);
        if (!s.total) throw Object.assign(new Error(), { status: 404 });
        return [['Fallas', m.total, s.total], ['Seriales', m.seriales, s.seriales], [`P/N que juntan el ${s.parametros.umbral_pareto} %`, m.corte.paretoPn, s.corte.paretoPn],
          ['P/N idénticos', m.paretoPn.length, iguales(m.paretoPn, s.paretoPn)], ['RefDes idénticos', m.paretoRefdes.length, iguales(m.paretoRefdes, s.paretoRefdes)]];
      }} />}
    </>
  );
}

function ValidacionYield() {
  const { read, bom, models, all, records, from, to } = useData();
  const go = useNavigate();
  const db = useApp((s) => s.db), file = useApp((s) => s.files.TCQS);
  // estimado «real»: nuestras fórmulas sobre las filas de Juliet, contra lo que dicen las columnas de % del archivo.
  // El detalle fila por fila se guarda con la carga en la base; aquí solo el resultado. Una vez por archivo, no por pintada.
  const estimate = useMemo(() => file && congruence(file, (m) => !models || models.has(modelKey(m))), [file, models]);
  // el WIP se valida aparte: no espera al TCQS
  if (!read) return <><PageHead title="Validación" /><NeedTcqs /></>;
  if (read.missing.length) return (
    <>
      <PageHead title="Validación" />
      <p className="yc-card app-empty"><Badge tone="bad">Faltan columnas</Badge> El TCQS no trae <span className="app-mono">{read.missing.join(', ')}</span>. Revisa que sea el reporte de yield por estación.</p>
    </>
  );
  const byModel = by(all, (r) => r.model).sort((a, b) => b.input - a.input);
  const noInput = records.filter((r) => r.input === 0).length;
  const { extra } = totals(records);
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
      <PageHead title="Validación" sub="Qué filas del TCQS se usan y qué modelos son de Juliet">
        <Button variant="primary" disabled={!records.length} onClick={() => go('/yield')}>Ver yield</Button>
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
      {file && records.length > 0 && <Comparacion clave={db?.[0] === 'info' ? '' : `${file.name}|${file.loadedAt}|${records.length}|${db?.[1]}`} pedir={async () => {
        // lo abierto del historial no es un archivo guardado: se compara el rango completo
        const q = { desde: from!, hasta: to!, ...(file.name.startsWith('Base ·') ? {} : { archivo: file.name }) };
        const [s, sn] = await Promise.all([loadMetrica<ReturnType<typeof metYield>>('yield', q), loadMetrica<ReturnType<typeof metNdf>>('ndf', q)]), y = metYield(records, s.parametros.peso_ndf);
        if (!s.estaciones.length) throw Object.assign(new Error(), { status: 404 });
        return [['Entradas', y.input, s.input], ['FPY', y.fpy, s.fpy, '%'], ['Final Yield', y.final, s.final, '%'], ['RTY', y.rty, s.rty, '%'], ['NDF', metNdf(records).ndf, sn.ndf],
          ...(s.parametros.peso_ndf ? [['Yield ajustado', y.ajustado, s.ajustado, '%'] as FilaComparada] : []), ['Estaciones idénticas', y.estaciones.length, iguales(y.estaciones, s.estaciones)]];
      }} />}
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
/** El WIP cargado: su resumen y su HxH, contra los del mismo corte en la base. */
function CompararWip() {
  const { file, read } = useWip(), usuario = useApp((s) => s.cuenta.usuario);
  if (!file || !read || read.missing.length || !read.piezas.length) return null;
  return <Comparacion clave={`${file.name}|${file.loadedAt}`} pedir={async () => {
    const q = { archivo: file.name.slice(0, 300), corte: read.corte.slice(0, 16) };
    const [s, sh] = await Promise.all([loadMetrica<ReturnType<typeof metWip<ReturnType<typeof resumenWip>[number]>>>('wip', q), loadMetrica<ReturnType<typeof metHxh>>('hxh', q)]);
    const { cols } = horasDe(sh.corte), w = metWip(resumenWip(read), read.terminadas.length), h = metHxh(sh.corte, undefined, await loadWipHxh(cols[0], cols.at(-1)!, usuario, sh.corte), [...read.piezas, ...read.terminadas]);
    const sin = (xs: typeof h.horas) => xs.map(({ hora, avance, terminadas }) => ({ hora, avance, terminadas }));
    return [['En proceso', w.piezas, s.piezas], ['Terminadas', w.terminadas, s.terminadas], ['Bloqueadas', w.bloqueadas, s.bloqueadas], ['Reparación', w.estados.Reparación, s.estados.Reparación], ['Hold', w.estados.Hold, s.estados.Hold], ['Bonepile', w.estados.Bonpile, s.estados.Bonpile],
      ['Estación × modelo idénticos', w.resumen.length, iguales(w.resumen, s.resumen)], ['Avance del turno', h.avance, sh.avance], ['Armado terminado', h.terminadas, sh.terminadas], ['HxH: terminadas por hora', h.hxh, sh.hxh], ['Horas idénticas', h.horas.length, iguales(sin(h.horas), sin(sh.horas))]];
  }} />;
}

function WipCheck({ empty }: { empty?: boolean }) {
  const { file, read, mine } = useWip();
  const go = useNavigate();
  if (!file || !read) return empty ? <p className="yc-card app-empty">Carga el reporte WIP en <Link to="/wip/carga">Cargar archivos</Link>.</p> : null;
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


/** QM (0.76): se lee junto al TCQS; la comparación fila por fila está en Comparar periodos → TCQS vs QM. */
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

const CONFLICTO: Record<keyof ReporteSeriales['tipos'], [Tone, string, string]> = {
  fechas: ['bad', 'salen antes de entrar', 'La fecha de salida es anterior a la de entrada en la misma fila.'],
  tiempo: ['warn', 'horas que no coinciden', 'El mismo movimiento con dos horas. Vale la más reciente y la otra se conserva.'],
  similar: ['info', 'horas parecidas', 'Posible discrepancia: la diferencia cabe en la ventana. Vale la más reciente.'],
  modelo: ['warn', 'con otro modelo que en el WIP', 'El archivo le pone a la pieza un modelo distinto al del WIP.'],
  orden: ['warn', 'con otra orden que en el WIP', 'El archivo le pone a la pieza una orden distinta a la del WIP.'],
  repetida: ['info', 'repetidas en el WIP', 'La misma fila viene más de una vez: cuenta una.'],
};
const TIPOS_CONFLICTO = Object.keys(CONFLICTO) as (keyof typeof CONFLICTO)[];

/** Historia por serial (2.71, administrador): qué no cuadra entre el WIP y los demás archivos. */
function Seriales() {
  const admin = useApp((s) => s.admin), [ventana, setVentana] = useState(''), [r, setR] = useState<ReporteSeriales>(), [error, setError] = useState<string>();
  useEffect(() => {
    if (!admin) return;
    let vale = true;
    loadReporteSeriales(ventana).then((x) => { if (vale) { setR(x); setError(undefined); } }, (e) => { if (vale) setError(e.message); });
    return () => { vale = false; };
  }, [admin, ventana]);
  if (!admin) return null;
  const wip = r?.fuentes.find((f) => f.clave === 'WIP')?.seriales ?? 0, otras = r?.fuentes.filter((f) => f.clave !== 'WIP') ?? [], hay = TIPOS_CONFLICTO.filter((t) => r?.tipos[t]);
  return (
    <section className="yc-card yc-pad app-checks app-sec" aria-labelledby="seriales">
      <h2 id="seriales" className="app-h3">Historia por serial</h2>
      <p className="app-muted">Compara el WIP con el QC y las familias nuevas de la misma cuenta. Solo lo ven los administradores.</p>
      {error ? <p role="alert"><Badge tone="bad">Base</Badge> {error}</p> : !r ? <p className="app-muted">Leyendo…</p> : <>
        {!r.escribe && <p><Badge tone="info">Aviso</Badge> Este servidor es de pruebas: no guarda la historia por serial.</p>}
        {!wip ? <p>Todavía no hay seriales del WIP: se guardan al cargar el siguiente.</p> : <>
          <Select label="Horas parecidas: hasta" value={ventana || String(r.ventana)} onChange={setVentana} options={[...new Set([5, 10, 15, 30, 60, r.ventana])].sort((a, b) => a - b).map(String).map((m) => ({ value: m, label: `${m} min` }))} />
          <ul>
            {!hay.length && <li><Badge tone="ok">OK</Badge><div><strong>Nada que revisar</strong><p className="app-muted">Los archivos coinciden con el WIP.</p></div></li>}
            {hay.map((t) => { const [tono, titulo, texto] = CONFLICTO[t], { n: total, filas } = r.tipos[t]!, tiempo = t === 'tiempo' || t === 'similar'; return (
              <li key={t}><Badge tone={tono}>{CHECK[tono] ?? 'Error'}</Badge><div><strong>{`${n(total)} ${titulo}`}</strong><p className="app-muted">{texto}</p>
                <details className="app-ml-rasgos"><summary>{total > filas.length ? `Ver ${n(filas.length)} de ${n(total)}` : 'Ver seriales'}</summary>
                  <div className="yc-table-wrap" tabIndex={0} role="region" aria-label={titulo}><table className="yc-table">
                    <thead><tr><th>Serial</th><th>Archivo</th>{t !== 'modelo' && t !== 'orden' && <th>Estación</th>}{t === 'repetida' ? <th className="num">Veces</th> : <><th>{t === 'fechas' ? 'Salida' : 'Dice'}</th><th>{t === 'fechas' ? 'Entrada' : 'El WIP dice'}</th></>}{(tiempo || t === 'fechas') && <th className="num">Minutos</th>}</tr></thead>
                    <tbody>{filas.map((f, i) => (
                      <tr key={i}><td className="code">{f.serial}</td><td>{f.fuente}</td>{t !== 'modelo' && t !== 'orden' && <td className="code">{f.etapa}</td>}
                        {t === 'repetida' ? <td className="num">{f.valor}</td> : <><td className="code">{f.valor}</td><td className="code">{f.wip}</td></>}{(tiempo || t === 'fechas') && <td className="num">{n(f.minutos)}</td>}</tr>
                    ))}</tbody>
                  </table></div>
                </details></div></li>
            ); })}
          </ul>
          {otras.length > 0 && <div className="yc-table-wrap app-sec" tabIndex={0} role="region" aria-label="Seriales por archivo"><table className="yc-table">
            <thead><tr><th>Archivo</th><th className="num">Seriales</th><th className="num">También en el WIP</th><th className="num">Sin WIP</th><th className="num">Del WIP que no trae</th></tr></thead>
            <tbody>{otras.map((f) => <tr key={f.clave}><td>{f.nombre}</td><td className="num">{n(f.seriales)}</td><td className="num">{n(f.en_wip)}</td><td className="num">{n(f.seriales - f.en_wip)}</td><td className="num">{n(f.faltan)}</td></tr>)}</tbody>
          </table></div>}
        </>}
      </>}
    </section>
  );
}
