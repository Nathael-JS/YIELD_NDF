import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, ChartCarousel, KpiTile, Select } from '../../components/ui.tsx';
import { ACTION, by, countOrders, pctText, rty, shortDay, toWatch, totals } from '../../lib/tcqs.ts';
import { useData } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useUnidades } from './Ndf.tsx';
import { slides } from './slides.tsx';

import { num as n } from '../../lib/chart.ts';

export default function Inicio() {
  const { records: all, models, from, to } = useData();
  const [model, setModel] = useState(''); // '' = todos los modelos
  const records = model ? all.filter((r) => r.model === model) : all;
  const go = useNavigate(), u = useUnidades(model);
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
  return (
    <>
      <section className="app-hero">
        <span className="app-eyebrow">Proyecto Juliet{model && ` · ${model}`} · {shortDay(from!)} – {shortDay(to!)}</span>
        <h1>FPY de <span className="app-hero-num">{pctText(t.fpy)}%</span> en {n(t.input)} entradas</h1>
        <p>Final Yield {pctText(t.final)} %: {pctText(t.retest)} % se recupera en retest. {watch.length ? `${watch.length === 1 ? 'Una estación pide' : `${watch.length} estaciones piden`} atención.` : 'Todas las estaciones con datos suficientes están en meta.'}</p>
        <div className="yc-row app-hero-actions">
          <Select label="Modelo" value={model} onChange={setModel} options={[{ value: '', label: 'Todos los modelos' }, ...[...new Set(all.map((r) => r.model))].sort()]} />
          <Button variant="primary" onClick={() => go('/yield/estaciones')}>Ver yield por estación</Button>
          <Button onClick={() => go('/yield/carga')}>Cargar otro TCQS</Button>
          {!models && <span className="app-centrar"><Badge tone="warn">Sin filtro de proyecto</Badge></span>}
        </div>
      </section>

      <div className="yc-grid-kpi">
        <KpiTile label={orders ? 'Entradas / órdenes' : 'Entradas'} value={n(t.input)} unit={orders ? ` / ${n(orders)} órdenes` : undefined} />
        <KpiTile label="FPY" value={pctText(t.fpy)} unit="%" onClick={u.abrir('FPY')} />
        <KpiTile label="Final Yield" value={pctText(t.final)} unit="%" />
        <KpiTile label="RTY" value={pctText(rty(st))} unit="%" />
      </div>
      {u.aviso}{u.ventana}

      {watch.length > 0 && (
        <section aria-labelledby="watch">
          <h2 id="watch" className="app-section-title">Dónde mirar primero</h2>
          <div className="app-watch">
            {watch.map((s) => (
              <Link key={s.name} to={{ pathname: '/yield', hash: encodeURIComponent(s.name) }} className="yc-card app-watch-card">
                <span className="app-watch-head"><span className="app-mono">{s.name}</span><Badge tone={s.dx[1]}>{s.dx[0]}</Badge></span>
                <span className="yc-kpi-value">{pctText(s.fpy)}<span className="yc-kpi-unit">% FPY</span></span>
                <span className="app-muted">{n(s.ff)} primeras fallas de {n(s.input)} entradas · Final {pctText(s.final)} %</span>
                <span className="app-muted">{ACTION[s.dx[1] as 'bad' | 'warn']}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="charts">
        <h2 id="charts" className="app-section-title">Gráficas</h2>
        <ChartCarousel key={model} slides={slides(records, 'dia', model || 'todas las estaciones')} />
      </section>
    </>
  );
}
