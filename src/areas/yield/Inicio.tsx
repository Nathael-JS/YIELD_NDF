import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, ChartCarousel, KpiTile, Select } from '../../components/ui.tsx';
import { BulletList } from '../../components/charts.tsx';
import { ACTION, by, countOrders, META_FPY, pctText, rty, shortDay, toWatch, totals } from '../../lib/tcqs.ts';
import { shortDate, useApp, useData } from '../../store.ts';
import { loadCargas, type Carga } from '../../lib/db.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useUnidades } from './Ndf.tsx';
import { slides } from './slides.tsx';

import { num as n } from '../../lib/chart.ts';
import { useFiltro } from '../../lib/filtro.ts';

export default function Inicio() {
  const { records: all, models, from, to } = useData();
  const [model, setModel] = useFiltro('inicio-modelo', ''), [mo, setMo] = useFiltro('inicio-mo', ''), [filtros, setFiltros] = useState(false); // '' = todos
  const delModelo = model ? all.filter((r) => r.model === model) : all, records = mo ? delModelo.filter((r) => r.mo === mo) : delModelo;
  // como en WIP: a la vista el último archivo guardado en la base (db cambia al guardar una carga)
  const db = useApp((s) => s.db), [ult, setUlt] = useState<Carga>();
  useEffect(() => { loadCargas().then((c) => setUlt(c[0]), () => {}); }, [db]);
  const go = useNavigate(), u = useUnidades(useMemo(() => ({ model: model ? [model] : [], mo: mo ? [mo] : [], group: [] }), [model, mo]));
  if (!all.length) return (
    <>
      <PageHead title="Yield" sub="Carga el TCQS y el Excel de modelos del proyecto para ver yield, fallas y tendencias." />
      <section className="yc-card app-start">
        <h2 className="app-h3">Empieza en tres pasos</h2>
        <ol className="app-muted">
          <li>Carga el TCQS (.csv o .xlsx) y el Excel con los modelos de Juliet.</li>
          <li>Revisa en Validación qué filas y modelos entran.</li>
          <li>Ve el yield por estación, el Pareto y la tendencia.</li>
        </ol>
        <Button variant="primary" onClick={() => go('/yield/carga')}>Cargar archivos</Button>
      </section>
    </>
  );
  const t = totals(records);
  // órdenes distintas (MO_NUMBER); de la base salen solo si se guardaron desde 0.15.1
  const orders = countOrders(records);
  const st = by(records, (r) => r.group).filter((s) => s.input > 0);
  const watch = toWatch(st);
  const verFpy = u.abrir('FPY');
  const dias = by(records, (r) => r.date).sort((a, b) => a.name.localeCompare(b.name));
  const fallas = [...st].sort((a, b) => b.ff - a.ff).slice(0, 5).filter((s) => s.ff > 0), max = fallas[0]?.ff || 1;
  const fecha = `${shortDay(from!)} – ${shortDay(to!)}`;
  return (
    <>
      {/* shortcut: el subtítulo es un solo texto y se queda en español, como la frase de abajo */}
      <PageHead title="Yield" sub={`Proyecto Juliet · ${fecha}${ult ? ` · último archivo: ${ult.archivo} (${shortDate(new Date(ult.guardado_en))}, ${ult.usuario})` : ''}`} />
      {/* simple (0.92): la respuesta en una frase, tres cifras, lo que pide atención y el resto a pedido. shortcut: la frase se queda en español */}
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          <p className="app-db-frase">FPY de <em>{pctText(t.fpy)} %</em> en {n(t.input)} entradas{model && ` de ${model}`}{mo && ` · ${mo}`}{watch.length ? <> y <em className="is-warn">{watch.length === 1 ? 'una estación' : `${watch.length} estaciones`}</em> {watch.length === 1 ? 'pide' : 'piden'} atención</> : <>; todas las estaciones están en meta</>}.</p>
          <p className="app-muted">Final Yield {pctText(t.final)} % · {pctText(t.retest)} % se recupera en retest · meta FPY {META_FPY} %{!models && <> · <Badge tone="warn">Sin filtro de proyecto</Badge></>}</p>
        </div>
        <div className="yc-row">
          <Button aria-expanded={filtros} onClick={() => setFiltros(!filtros)}>Filtros{(model || mo) && <b className="app-db-n">{+!!model + +!!mo}</b>}</Button>
          <Button onClick={() => go('/yield/carga')}>Cargar otro TCQS</Button>
          <Button variant="primary" onClick={() => go('/yield/estaciones')}>Ver yield por estación</Button>
        </div>
      </section>
      {filtros && <section className="yc-card app-db-head" aria-label="Filtros"><Select label="Modelo" value={model} onChange={(v) => { setModel(v); setMo(''); }} options={[{ value: '', label: 'Todos los modelos' }, ...[...new Set(all.map((r) => r.model))].sort()]} />
        <Select label="MO" value={mo} onChange={setMo} options={[{ value: '', label: 'Todas las MO' }, ...[...new Set(delModelo.map((r) => r.mo).filter(Boolean))].sort()]} /></section>}

      <div className="app-db-tres">
        <KpiTile label="FPY" value={pctText(t.fpy)} unit="%" sub={`${n(t.ff)} primeras fallas · ${orders ? `${n(orders)} órdenes` : `${n(t.fp)} al 1er pase`}`} spark={dias.map((d) => d.fpy)} onClick={verFpy} />
        <KpiTile label="Final Yield" value={pctText(t.final)} unit="%" sub={`retest ${pctText(t.retest)} %`} spark={dias.map((d) => d.final)} />
        <KpiTile label="RTY" value={pctText(rty(st))} unit="%" sub={`${st.length} estaciones`} />
      </div>
      {u.aviso}{u.ventana}

      {watch.length > 0 && (
        <section className="yc-card app-db-aten" aria-labelledby="aten-t">
          <h2 id="aten-t" className="app-h3">Pide atención</h2>
          <ul>
            {watch.map((s) => (
              <li key={s.name} className={s.dx[1] === 'bad' ? 'is-bad' : 'is-warn'}><i aria-hidden>{s.dx[1] === 'bad' ? '!' : '↓'}</i>
                <span><strong><span className="app-mono">{s.name}</span> · FPY {pctText(s.fpy)} % · {s.dx[0]}</strong><small>{n(s.ff)} primeras fallas de {n(s.input)} entradas · Final {pctText(s.final)} % · {ACTION[s.dx[1] as 'bad' | 'warn']}</small></span>
                <Link className="yc-link" to={{ pathname: '/yield/estaciones', hash: encodeURIComponent(s.name) }}>Ver estación →</Link></li>
            ))}
          </ul>
        </section>
      )}

      <details className="yc-card app-db-mas">
        <summary><span><b>Gráficas y más cifras</b> · fallas por estación, FPY contra meta y tendencia</span></summary>
        <div className="app-db-mas-body">
          <section className="app-bento-fallas" aria-labelledby="b-ff">
            <header className="app-bento-head"><div><h2 id="b-ff" className="app-h3">Primeras fallas por estación</h2><span className="app-muted">Las {fallas.length} con más fallas</span></div><Badge>{n(t.ff)} en total</Badge></header>
            {fallas.length ? (
              <ul className="app-bars">
                {fallas.map((s) => (
                  <li key={s.name}><Link to={{ pathname: '/yield/estaciones', hash: encodeURIComponent(s.name) }}>
                    <span className="app-mono">{s.name}</span><i><b style={{ width: `${(s.ff / max) * 100}%` }} /></i><strong>{n(s.ff)}</strong>
                  </Link></li>
                ))}
              </ul>
            ) : <p className="yc-empty">Sin primeras fallas en el periodo.</p>}
          </section>
          {/* 0.85: FPY contra meta por estación, de peor a mejor; zona «revisar» hasta 5 puntos bajo la meta */}
          {st.length > 0 && <BulletList title="FPY contra meta, por estación" subtitle={`meta ${META_FPY} % · de peor a mejor`} meta={META_FPY} revisar={META_FPY - 5}
            lo={Math.max(0, Math.min(80, Math.floor(Math.min(META_FPY - 5, ...st.map((s) => s.fpy)) / 10) * 10))} data={[...st].sort((a, b) => a.fpy - b.fpy).slice(0, 10).map((s) => ({ label: s.name, value: +s.fpy.toFixed(1) }))} />}
          <ChartCarousel key={model + mo} slides={slides(records, 'dia', [model, mo].filter(Boolean).join(' · ') || 'todas las estaciones')} />
        </div>
      </details>
    </>
  );
}
