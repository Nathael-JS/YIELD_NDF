import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, KpiTile, PeriodTabs, Segmented, Select } from '../components/ui.tsx';
import { conIngles } from '../lib/i18n.ts';
import { download } from '../lib/download.ts';
import { classify } from '../lib/fails.ts';
import { modelKey, periodOf, periodsOf, shortDay } from '../lib/tcqs.ts';
import { ordenes, stations, urgente } from '../lib/wip.ts';
import { useApp, useData } from '../store.ts';
import { useArea } from '../areas.ts';
import { PageHead } from './Layout.tsx';
import { NdfReport, useFails } from '../areas/yield/Ndf.tsx';
import { criticas, useWip } from '../areas/wip/wipParts.tsx';
import { ALL, GRAINS, view, WHOLE } from '../areas/yield/Yield.tsx';
import { useFallas, useFiltrosFallas } from '../areas/fallas/Reporte.tsx';
import { reporte } from '../lib/fallas.ts';
import { reporteRep } from '../lib/reparaciones.ts';

const slug = (t: string) => t.replace(/\s+/g, '-').toLowerCase();

/** Un botón que genera un archivo: mientras trabaja se desactiva; si falla, dice por qué. */
function useJob() {
  const [busy, setBusy] = useState<string>(), [fail, setFail] = useState<string>();
  const run = (what: string, job: () => Promise<void>) => async () => {
    setBusy(what); setFail(undefined);
    try { await job(); } catch (e) { setFail(`No se pudo generar ${what}: ${e instanceof Error ? e.message : e}`); } finally { setBusy(undefined); }
  };
  return { busy, fail, run };
}

export default function Descargas() {
  const area = useArea(), base = useApp((s) => s.idioma), [idioma, setIdioma] = useState(base), en = idioma === 'en', otro = idioma !== base;
  const sel = <span translate="no"><Segmented label="Idioma del HTML" value={idioma} onChange={setIdioma} options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} /></span>;
  return (
    <>
      <PageHead title={`Descargas · ${area.name}`} sub="Reportes en HTML: se abren sin internet, con buscador, y desde el archivo se imprimen o guardan como PDF. Se generan en este equipo con lo que tienes cargado." />
      {/* simple (0.91): una frase con lo que se descarga y los dos botones; modelo, periodo e idioma a pedido */}
      <div className="app-dl">{area.id === 'yield' ? <YieldCard en={en} otro={otro} idioma={sel} /> : area.id === 'fallas' ? <FallasCard en={en} otro={otro} idioma={sel} /> : <WipCard en={en} otro={otro} idioma={sel} />}</div>
    </>
  );
}


function YieldCard({ en, otro, idioma }: { en: boolean; otro: boolean; idioma: React.ReactNode }) {
  const { records, from, to, models } = useData();
  const period = useApp((s) => s.period), setPeriod = useApp((s) => s.setPeriod);
  const [model, setModel] = useState(ALL), [pick, setPick] = useState<string>();
  const { read: fallas } = useFails(records, models); // primeras fallas (si se cargaron) para la sección NDF
  const { busy, fail, run } = useJob();
  if (!records.length) return <Card title="Yield" empty={<>Carga el TCQS en <Link to="/yield/carga">Carga de datos</Link>.</>} />;

  const rs = model === ALL ? records : records.filter((r) => r.model === model);
  const ps = periodsOf(rs, period);
  const cur = pick === WHOLE ? undefined : ps.find(([k]) => k === pick) ?? ps.at(-1);
  const i = cur ? ps.indexOf(cur) : -1;
  const sub = cur ? `Juliet · ${cur[1]}${i > 0 ? ` · comparado con ${ps[i - 1][1]}` : ''}` : `Juliet · ${shortDay(from!)} – ${shortDay(to!)}`;
  const file = `yield-juliet-${slug(cur?.[1] ?? 'rango')}`, title = `Yield de Juliet · ${cur?.[1] ?? 'todo el rango'}`;
  const inCur = (d: string) => !cur || periodOf(d, period)[0] === cur[0];
  // primeras fallas del mismo modelo y periodo (NDF)
  const failsOf = (m: string) => (fallas && !fallas.missing.length ? fallas.fails.filter((x) => (!models || models.has(modelKey(x.model))) && (m === ALL || x.model === m) && inCur(x.date)) : undefined);

  const html = run('el HTML', async () => {
    const { reportHtml } = await import('./report.tsx');
    // todos los modelos en un solo archivo (el lector elige en la lista); el elegido aquí va primero
    const views = [ALL, ...[...new Set(records.map((r) => r.model))].sort()].map((m) => {
      const mrs = m === ALL ? records : records.filter((r) => r.model === m), keys = periodsOf(mrs, period), at = cur ? keys.findIndex(([k]) => k === cur[0]) : -1;
      const v = view(mrs, period, cur?.[0], at > 0 ? keys[at - 1][0] : undefined, m === ALL ? 'todas las estaciones' : m);
      const pr = mrs.filter((r) => inCur(r.date)), pf = failsOf(m);
      return { name: m, kpis: <>{v.kpiList.map((k) => <KpiTile key={k.label} {...k} />)}</>, slides: v.sl, table: v.table, ndf: <NdfReport recs={pr} marked={pf && classify(pf, pr).marked} />, input: v.t.input };
    }).filter((v) => v.input > 0).sort((a, b) => Number(b.name === model) - Number(a.name === model));
    const h = reportHtml({ title, sub, views });
    download(`${file}.html`, new Blob([en ? conIngles(h) : h], { type: 'text/html' }));
  });

  return (
    <Card title="Yield" what="KPIs, gráficas, estaciones con diagnóstico y NDF; el HTML trae todos los modelos." busy={busy} fail={fail} onHtml={html}
      frase={<>Yield de <em>{cur?.[1] ?? 'todo el rango'}</em>{model !== ALL ? <> · {model}</> : ''}{otro ? (en ? ' · en inglés' : ' · en español') : ''}</>} activos={(model !== ALL ? 1 : 0) + (otro ? 1 : 0)}>
      <PeriodTabs value={period} onChange={setPeriod} options={GRAINS} />
      <Select label="Periodo" value={cur?.[0] ?? WHOLE} onChange={setPick} options={[...[...ps].reverse().map(([value, label]) => ({ value, label })), { value: WHOLE, label: 'Todo el rango' }]} />
      <Select label="Modelo" value={model} onChange={setModel} options={[ALL, ...new Set(records.map((r) => r.model))]} />
      {idioma}
    </Card>
  );
}

function WipCard({ en, otro, idioma }: { en: boolean; otro: boolean; idioma: React.ReactNode }) {
  const { read, records, mine } = useWip(true);
  const [model, setModel] = useState(''), [mo, setMo] = useState('');
  const { busy, fail, run } = useJob();
  if (!read || read.missing.length) return <Card title="WIP" empty={<>Carga el reporte WIP en <Link to="/wip/carga">Carga de datos</Link>.</>} />;

  const all = mine(read.piezas), keep = (p: { model: string; mo: string }) => (!model || p.model === model) && (!mo || p.mo === mo);
  const ps = all.filter(keep), st = stations(ps, records), crit = criticas(ps);
  const os = ordenes(ps, mine(read.terminadas).filter(keep), mine(read.ocultas).filter(keep));
  const scope = [model || 'todos los modelos', mo && `orden ${mo}`].filter(Boolean).join(' · ');
  const title = `WIP de Juliet · ${scope}`, name = `wip-${slug(mo || model || 'juliet')}-${read.corte.slice(0, 10)}`;
  const sub = `Tiempo contado hasta ${read.corte.slice(0, 16)} · último movimiento ${read.ultimo.slice(0, 16)} · ${read.archivo}`;
  const nota = 'En STOCKIN y empaque (FG, PACK_CTN, PACK_PALT) no cuentan como piezas en proceso. Semáforo: verde < 2 h, naranja < 20 h, rojo desde 20 h; urgente pasando de 100 h.';

  const html = run('el HTML', async () => {
    const { wipHtml } = await import('../areas/wip/wipReport.tsx');
    const h = wipHtml({ title, sub, ps, st, criticas: crit, os, nota });
    download(`${name}.html`, new Blob([en ? conIngles(h) : h], { type: 'text/html' }));
  });
  return (
    <Card title="WIP" what={`Resumen y semáforo, flujo por estación, urgentes y bloqueadas (${crit.length}), y por orden.`} busy={busy} fail={fail} onHtml={html}
      frase={<>WIP del {read.corte.slice(8, 10)}/{read.corte.slice(5, 7)} a las {read.corte.slice(11, 16)} con <em className={ps.some((p) => urgente(p.hours)) ? 'is-warn' : undefined}>{ps.length.toLocaleString('es-MX')} piezas</em>{model || mo ? <> · {scope}</> : ''}{otro ? (en ? ' · en inglés' : ' · en español') : ''}</>} activos={(model ? 1 : 0) + (mo ? 1 : 0) + (otro ? 1 : 0)}>
      <Select label="Modelo" value={model} onChange={(v) => { setModel(v); setMo(''); }} options={[{ value: '', label: 'Todos' }, ...[...new Set(all.map((p) => p.model))].sort()]} />
      <Select label="Orden" value={mo} onChange={setMo} options={[{ value: '', label: 'Todas' }, ...[...new Set(all.filter((p) => !model || p.model === model).map((p) => p.mo))].sort()]} />
      {idioma}
    </Card>
  );
}

function FallasCard({ en, otro, idioma }: { en: boolean; otro: boolean; idioma: React.ReactNode }) {
  const { rs, entradas, cambio } = useFallas(), { filtradas, reps, ent, sinTasa, controles, alcance, desde, hasta, g, top, antes, porEstacion, alcanceTodas } = useFiltrosFallas(rs, entradas);
  const { busy, fail, run } = useJob();
  const [cuales, setCuales] = useState<'una' | 'todas'>('una');
  const todas = cuales === 'todas', sub = todas ? alcanceTodas : alcance;
  if (!rs.length) return <Card title="Fallas" empty={<>Carga el QC en <Link to="/fallas/carga">Carga de datos</Link>.</>} />;
  const title = `Reporte de fallas · ${shortDay(desde)} – ${shortDay(hasta)}`;
  const html = run('el HTML', async () => {
    const { fallasHtml } = await import('../areas/fallas/fallasReport.tsx');
    const parte = (x: { filtradas: typeof filtradas; reps: typeof reps; ent: typeof ent; antes: typeof antes }, titulo?: string) => ({ titulo, r: reporte(x.filtradas, x.ent, g, top), rr: reporteRep(x.reps), sinTasa,
      ra: x.antes && reporte(x.antes.filtradas, x.antes.ent, g, top), rango: x.antes?.rango });
    const partes = todas ? porEstacion().map((x) => ({ ...parte(x, `${x.est} · ${x.modelo || 'todos los modelos'}`), est: x.est, modelo: x.modelo })) : [parte({ filtradas, reps, ent, antes })];
    if (!partes.length) throw new Error('ninguna estación tiene fallas con estos filtros');
    const h = fallasHtml({ title, sub, partes, cambio });
    download(`fallas-${slug(sub).slice(0, 60)}-${hasta}.html`, new Blob([en ? conIngles(h) : h], { type: 'text/html' }));
  });
  return (
    <Card title="Fallas" what="KPIs, resumen y acciones, Paretos por P/N, RefDes, tester, código RC, descripción y línea, categorías, mapas de calor, P/N principales y tiempos de reparación. Con los mismos filtros del Reporte de fallas." busy={busy} fail={fail} onHtml={html}
      frase={<>Fallas de <em>{sub}</em>{todas ? '' : ` · ${new Set(filtradas.map((f) => f.id)).size.toLocaleString('es-MX')} fallas`}{otro ? (en ? ' · en inglés' : ' · en español') : ''}</>} activos={(otro ? 1 : 0) + (todas ? 1 : 0)}>
      <Segmented label="Estaciones" value={cuales} onChange={setCuales} options={[{ value: 'una', label: 'La del filtro' }, { value: 'todas', label: 'Todas, eligiendo modelo y estación en el archivo' }]} />
      {controles}
      {idioma}
    </Card>
  );
}

function Card({ title, what, empty, busy, fail, onHtml, children, frase, activos = 0, htmlLabel = 'Descargar HTML' }: {
  title: string; what?: string; empty?: React.ReactNode; busy?: string; fail?: string; htmlLabel?: string; frase?: React.ReactNode; activos?: number;
  onHtml?: () => void; children?: React.ReactNode;
}) {
  const [abrir, setAbrir] = useState(false);
  return (
    <section className="yc-card app-dl-card" aria-labelledby={`dl-${title}`}>
      <header><h2 id={`dl-${title}`} className="app-h3">{title}</h2></header>
      {empty ? <p className="app-muted">{empty}</p> : (
        <>
          {frase && <p className="app-db-frase app-dl-frase">{frase}</p>}
          <p className="app-muted">{what}</p>
          <div className="yc-row">
            <Button variant="primary" onClick={onHtml} disabled={!!busy}>{busy === 'el HTML' ? 'Generando…' : htmlLabel}</Button>
            {children && <Button variant="quiet" aria-expanded={abrir} onClick={() => setAbrir(!abrir)}>Qué incluir{activos > 0 && <b className="app-db-n">{activos}</b>}</Button>}
          </div>
          {children && abrir && <div className="app-dl-filters">{children}</div>}
          {fail && <p className="app-muted" role="alert"><Badge tone="bad">Error</Badge> {fail}</p>}
        </>
      )}
    </section>
  );
}
