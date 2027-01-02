// Yield · Resumen: el periodo elegido en cuatro indicadores, sus demás cifras, lo que pide atención, la tabla por estación y la tendencia.
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, KpiTile, PeriodTabs, Select } from '../../components/ui.tsx';
import { Cambio, KpiCard } from '../../design-system/index.tsx';
import { ACTION, alertasY, by, byFpy, countOrders, change, diagnose, dxHint, fromDb, META_FPY, modelKey, pctText, periodOf, periodsOf, plus, readTcqs, rty, shortDay, totals, toWatch, type Grain, type Rec } from '../../lib/tcqs.ts';
import { shortDate, useApp, useData } from '../../store.ts';
import { loadCargas, loadSummary, type Carga } from '../../lib/db.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useUnidades } from './Ndf.tsx';
import { slides } from './slides.tsx';
import { cumple, FILTROY0, filtrarY } from '../../lib/analisis.ts';
import { BarraFiltrosY } from '../wip/wipParts.tsx';
import { useFiltro } from '../../lib/filtro.ts';

export const ALL = 'Todos los modelos';
export const WHOLE = 'todo';
const p1 = (n: number) => (Number.isFinite(n) ? `${n.toFixed(1)} %` : '—');
export const GRAINS = [
  { id: 'dia' as const, label: 'Día', hint: 'Un punto por día' },
  { id: 'semana' as const, label: 'Semana', hint: 'Lunes a domingo' },
  { id: 'mes' as const, label: 'Mes', hint: 'Mes calendario' },
];

export default function Yield() {
  const { records, models, from, to } = useData();
  const period = useApp((s) => s.period), setPeriod = useApp((s) => s.setPeriod);
  const loc = useLocation(), nav = useNavigate();
  const desde = (loc.state as { mo?: string | string[] } | null)?.mo; // orden elegida en el buscador (Ctrl K), en WIP o en Fallas
  const [f, setF] = useFiltro('yield', FILTROY0);
  // por loc.key: elegir la misma orden otra vez vuelve a filtrar; se borra el estado para que recargar no la reponga
  useEffect(() => { if (desde) { setF({ ...FILTROY0, mo: [desde].flat() }); nav(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]);
  const [pick, setPick] = useState<string>(); // clave del periodo; sin elegir = el último con datos
  // a la vista, el último archivo guardado en la base (db cambia al guardar una carga)
  const db = useApp((s) => s.db), [ult, setUlt] = useState<Carga>();
  useEffect(() => { loadCargas().then((c) => setUlt(c[0]), () => {}); }, [db]);
  // las unidades de Yield son las primeras fallas (FirstFail) del periodo elegido
  const u = useUnidades(f);
  const fil = useMemo(() => filtrarY(records, f), [records, f]);
  // alertas de datos: el último día del periodo contra los 30 anteriores, del archivo y de la base (si no responde, solo del archivo)
  const [base, setBase] = useState<Rec[]>([]);
  const dia = useMemo(() => {
    const ps = periodsOf(fil.lista, period), k = pick === WHOLE ? undefined : ps.find(([x]) => x === pick)?.[0] ?? ps.at(-1)?.[0];
    return fil.lista.reduce((m, r) => (r.date > m && (!k || periodOf(r.date, period)[0] === k) ? r.date : m), '');
  }, [fil, period, pick]);
  useEffect(() => {
    if (!dia) return;
    let vivo = true;
    loadSummary(plus(dia, -30), plus(dia, -1)).then((x) => { if (vivo) setBase(readTcqs(fromDb(x)).records); }, () => { if (vivo) setBase([]); });
    return () => { vivo = false; };
  }, [dia]);
  const alertas = useMemo(() => {
    if (!dia || f.mo.length) return []; // una orden termina y deja de venir: no es una alerta
    const ini = plus(dia, -30), delArchivo = new Set(records.map((r) => r.date));
    const antes = [...records, ...base.filter((r) => !delArchivo.has(r.date) && (!models || models.has(modelKey(r.model))))].filter((r) => r.date >= ini && r.date < dia && cumple(f)(r));
    return alertasY(fil.lista.filter((r) => r.date === dia), antes);
  }, [dia, base, records, models, fil, f]);
  // estación elegida en «Pide atención» (/yield#FT): se resalta y se lleva a la vista
  const focus = decodeURIComponent(loc.hash.slice(1));
  useEffect(() => {
    if (focus) document.querySelector(`[data-station="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: 'center' });
  }, [focus, loc.key]);
  if (!records.length) return (
    <>
      <PageHead title="Resumen" sub="Carga el TCQS y la lista de modelos para empezar" />
      <section className="yc-card app-start">
        <h2 className="app-h3">Empieza en tres pasos</h2>
        <ol className="app-muted">
          <li>Carga el TCQS (.csv o .xlsx) y el Excel con los modelos de Juliet.</li>
          <li>Revisa en Validación qué filas y modelos entran.</li>
          <li>Ve el yield por estación, el Pareto y la tendencia.</li>
        </ol>
        <Button variant="primary" onClick={() => nav('/yield/carga')}>Cargar archivos</Button>
      </section>
    </>
  );

  const rs = fil.lista;
  const ps = periodsOf(rs, period);
  const cur = pick === WHOLE ? undefined : ps.find(([k]) => k === pick) ?? ps.at(-1);
  const i = cur ? ps.indexOf(cur) : -1;
  const { t, sl, kpiList, table, scope, st } = view(rs, period, cur?.[0], ps[i - 1]?.[0], [...f.model, ...f.mo, ...f.group].join(', ') || 'todas las estaciones', focus);
  const chart = (id: string) => sl.find((s) => s.id === id)?.content;
  const sub = cur ? `Juliet · ${cur[1]}${i > 0 ? ` · comparado con ${ps[i - 1][1]}` : ''}` : `Juliet · ${shortDay(from!)} – ${shortDay(to!)}`;
  const abre = (label: string) => u.abrir(label, (f) => !cur || periodOf(f.date, period)[0] === cur[0]);
  // los tres rendimientos van en tarjetas grandes; lo demás, en la franja
  const grandes = ['FPY', 'Final Yield', 'RTY'], hay = st.some((x) => x.input);
  // malas: estaciones bajo meta (crítico o posible falsa falla)
  const malas = st.filter((s) => diagnose(s)[1] !== 'ok' && diagnose(s)[1] !== 'neutral').length, watch = toWatch(st), caidas = alertas.filter((a) => a.tipo === 'cae' && !watch.some((w) => w.name === a.name)), faltan = alertas.filter((a) => a.tipo === 'falta').map((a) => a.name), cayo = (name: string) => alertas.find((a) => a.name === name && a.tipo === 'cae');
  return (
    <>
      <PageHead title="Resumen" sub={sub}>
        <PeriodTabs value={period} onChange={setPeriod} options={GRAINS} />
        <Select label="Periodo" value={cur?.[0] ?? WHOLE} onChange={setPick} options={[...[...ps].reverse().map(([value, label]) => ({ value, label })), { value: WHOLE, label: 'Todo el rango' }]} />
      </PageHead>
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          {(ult || !models) && <p className="app-muted">{ult && <span>{`Último archivo: ${ult.archivo} (${shortDate(new Date(ult.guardado_en))}, ${ult.usuario})`}</span>} {!models && <Badge tone="warn">Sin filtro de proyecto</Badge>}</p>}
          {f.mo.length > 0 && fil.lista.some((r) => r.mo.includes(',')) && <p className="app-muted" role="status"><Badge tone="info">Orden</Badge> Estos datos de la base juntan varias órdenes por día, modelo y estación: las cifras incluyen a las que pasaron con la elegida.</p>}
          {(fil.activos > 0 || db) && <p className="app-muted" role="status">{fil.activos ? 'Con filtros' : ''}{fil.activos && db ? ' · ' : ''}{db ? <><Badge tone={db[0]}>Historial</Badge> {db[1]} {db[0] === 'ok' && <Link to="/yield/historial">Ver historial</Link>}</> : null}</p>}
        </div>
        <div className="yc-row"><Link className="yc-btn yc-btn-secondary" to="/yield/descargas">Descargar reporte</Link></div>
      </section>
      <BarraFiltrosY f={f} set={setF} opciones={fil.opciones} activos={fil.activos} />
      {!hay ? <p className="yc-card app-empty">No hay entradas con estos filtros</p> : <>
        <section className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-label="Indicadores">
          {kpiList.filter((k) => grandes.includes(k.label)).map((k) => (
            <KpiCard key={k.label} label={k.label} value={`${k.value} %`} tone={k.label !== 'FPY' ? undefined : t.fpy < META_FPY ? 'faults' : 'yield'} onClick={abre(k.label)}
              hint={<>{k.label === 'FPY' && <><span>{`Meta ${META_FPY} %`}</span>{k.delta != null && ' · '}</>}{k.delta != null && <Cambio delta={k.delta} unit={k.deltaUnit} good={k.good} label="vs. periodo anterior" />}</>} />
          ))}
          <KpiCard label="Estaciones bajo meta" value={malas} tone={malas ? 'faults' : 'yield'} hint={`de ${st.length} con entradas`} />
        </section>
        <div className="app-kpi-franja"><div className="yc-grid-kpi">{kpiList.filter((k) => !grandes.includes(k.label)).map((k) => <KpiTile key={k.label} {...k} onClick={abre(k.label)} />)}</div></div>
      </>}
      {u.aviso}{u.ventana}
      {watch.length + caidas.length + faltan.length > 0 && (
        <section className="yc-card app-db-aten" aria-labelledby="aten-t">
          <h2 id="aten-t" className="app-h3">Pide atención</h2>
          <ul>
            {watch.map((s) => (
              <li key={s.name} className={s.dx[1] === 'bad' ? 'is-bad' : 'is-warn'}><i aria-hidden>{s.dx[1] === 'bad' ? '!' : '↓'}</i>
                <span><strong><span className="app-mono">{s.name}</span> · FPY {pctText(s.fpy)} % · {s.dx[0]}</strong><small>{s.ff.toLocaleString('es-MX')} primeras fallas de {s.input.toLocaleString('es-MX')} entradas · Final {pctText(s.final)} % · {ACTION[s.dx[1] as 'bad' | 'warn']}</small>{cayo(s.name) && <small>{`El ${shortDay(dia)} bajó a ${pctText(cayo(s.name)!.fpy)} %; lo habitual es ${pctText(cayo(s.name)!.habitual)} %`}</small>}</span>
                <Link className="yc-link" to={{ hash: encodeURIComponent(s.name) }}>Ver estación →</Link></li>
            ))}
            {caidas.map((a) => (
              <li key={a.name} className="is-warn"><i aria-hidden>↓</i>
                <span><strong><span className="app-mono">{a.name}</span> <span>{`bajó a ${pctText(a.fpy)} % de FPY el ${shortDay(dia)}`}</span></strong><small>{`Lo habitual es ${pctText(a.habitual)} % (sus últimos ${a.dias} días) · ${a.ff.toLocaleString('es-MX')} primeras fallas de ${a.input.toLocaleString('es-MX')} entradas`}</small></span>
                <Link className="yc-link" to={{ hash: encodeURIComponent(a.name) }}>Ver estación →</Link></li>
            ))}
            {/* en una sola fila: un TCQS de temprano deja a muchas sin entradas */}
            {faltan.length > 0 && (
              <li className="is-info"><i aria-hidden>i</i>
                <span><strong>{faltan.length === 1 ? `1 estación no trae entradas el ${shortDay(dia)}` : `${faltan.length} estaciones no traen entradas el ${shortDay(dia)}`}</strong>
                  <small className="app-mono">{faltan.slice(0, 8).join(', ')}{faltan.length > 8 && ` +${faltan.length - 8}`}</small><small>Traían datos los últimos 5 días: no han corrido o el TCQS viene incompleto</small></span>
                <Link className="yc-link" to="/yield/carga">Cargar TCQS →</Link></li>
            )}
          </ul>
        </section>
      )}
      {chart('estaciones')}
      {table}
      <div className="app-charts">{slides(rs, period, scope).find((s) => s.id === 'tendencia')?.content}{chart('pareto')}</div>
    </>
  );
}

/** KPIs, gráficas y tabla de unas filas (un modelo o todos) en un periodo, comparado con el anterior. */
export function view(rs: Rec[], period: Grain, key: string | undefined, prevKey: string | undefined, scope: string, focus = '') {
  const inPeriod = (k: string) => rs.filter((r) => periodOf(r.date, period)[0] === k);
  const now = key ? inPeriod(key) : rs;
  const prevRs = prevKey ? inPeriod(prevKey) : undefined;
  const t = totals(now), st = by(now, (r) => r.group).sort(byFpy);
  // RTY va aparte de totals(): sale del FPY de cada estación
  const cmp = { ...t, rty: rty(st) }, prev = prevRs && { ...totals(prevRs), rty: rty(by(prevRs, (r) => r.group)) };
  const sl = slides(now, period, scope);
  // ▲/▼ contra el periodo anterior; `worse` = el cambio es malo si sube (retest)
  const kpiData = (label: string, key: 'input' | 'fpy' | 'final' | 'retest' | 'recovered' | 'rty', worse = false) => {
    const d = change(cmp, prev, key), pct = key !== 'input';
    return { label, value: pct ? pctText(cmp[key]) : t.input.toLocaleString('es-MX'), unit: pct ? '%' : undefined,
      delta: d, deltaUnit: pct ? ' pts' : '', good: d == null || !pct || (worse ? d <= 0 : d >= 0) };
  };
  // órdenes distintas (MO_NUMBER) del periodo; de la base salen solo si se guardaron desde 0.15.1
  const orders = countOrders(now);
  const kpiList = [{ ...kpiData(orders ? 'Entradas / órdenes' : 'Entradas', 'input'), unit: orders ? ` / ${orders.toLocaleString('es-MX')} órdenes` : undefined }, kpiData('FPY', 'fpy'), kpiData('Final Yield', 'final'),
    kpiData('A retest', 'retest', true), kpiData('Recuperado en retest', 'recovered', true), kpiData('RTY', 'rty'),
    // NDF = 2do pase (falló y pasó al re-probar sin reparación), sumado por estación como en la página NDF; % sobre las primeras fallas
    { label: 'NDF', value: t.sp.toLocaleString('es-MX'), unit: ` · ${pctText(t.recovered)} % de 1ra falla`, delta: undefined, deltaUnit: '', good: true }];
  const table = (
    <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Por estación">
      <table className="yc-table">
        <thead><tr><th>Estación</th><th className="num">Entradas</th><th className="num">1ra falla</th><th className="num">FPY</th><th className="num">Final Yield</th><th className="num">Retest</th><th>Diagnóstico</th></tr></thead>
        <tbody>
          {st.map((s) => {
            const [text, tone] = diagnose(s);
            return (
              <tr key={s.name} data-station={s.name} className={s.name === focus ? 'is-focus' : undefined} aria-current={s.name === focus || undefined}>
                <td className="code">{s.name}</td>
                <td className="num">{s.input.toLocaleString('es-MX')}</td>
                <td className="num">{s.ff.toLocaleString('es-MX')}</td>
                <td className="num">{p1(s.fpy)}</td>
                <td className="num">{p1(s.final)}</td>
                <td className="num">{p1(s.retest)}</td>
                <td><Badge tone={tone} title={dxHint(text)}>{text}</Badge></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return { t, st, sl, kpiList, table, scope };
}
