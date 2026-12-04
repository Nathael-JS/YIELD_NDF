import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChartCarousel } from '../../components/ui.tsx';
import { by, shortDay, totals } from '../../lib/tcqs.ts';
import { num as n } from '../../lib/chart.ts';
import { useData } from '../../store.ts';
import ChartZoom from './ChartZoom.tsx';
import { NeedTcqs, PageHead } from '../../pages/Layout.tsx';
import { slides, type Slide } from './slides.tsx';

/** Cambio de vista animado por el navegador (View Transitions). Sin soporte o con «reducir movimiento», cambia al instante. */
function morph(update: () => void, after = () => {}) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { update(); after(); return; }
  document.startViewTransition(update).finished.finally(after);
}

export default function Graficos() {
  const { records, from, to } = useData();
  const [open, setOpen] = useState<Slide>();
  const cards = useRef<Record<string, HTMLDivElement | null>>({});
  const list = records.length ? slides(records, 'dia', 'todas las estaciones') : [];
  // la tarjeta y la gráfica del panel comparten nombre de transición: el navegador anima una hacia la otra
  const name = (id: string, on: boolean) => { const el = cards.current[id]; if (el) el.style.viewTransitionName = on ? 'yc-zoom' : ''; };
  const zoomIn = (s: Slide) => { name(s.id, true); morph(() => { name(s.id, false); flushSync(() => setOpen(s)); }); };
  const zoomOut = () => { if (!open) return; const id = open.id; morph(() => { flushSync(() => setOpen(undefined)); name(id, true); }, () => name(id, false)); };
  // frase (0.93): cuánto de las primeras fallas juntan las dos estaciones con más (lo que dice el Pareto)
  const ff = totals(records).ff, top = by(records, (r) => r.group).sort((a, b) => b.ff - a.ff).slice(0, 2).filter((x) => x.ff > 0);
  const junta = top.reduce((a, x) => a + x.ff, 0);
  return (
    <>
      <PageHead title="Gráficos" sub="Pareto · Barras · Líneas · Histograma · Dispersión, con los datos de Juliet. «Ampliar» abre la gráfica con sus datos y comentarios." />
      {/* simple (0.93): lo que dicen las gráficas en una frase. shortcut: la frase se queda en español */}
      {list.length > 0 && (
        <section className="app-db-hola" aria-label="Resumen">
          <div>
            <p className="app-db-frase">{ff && top.length ? <>{top.map((x) => x.name).join(' y ')} {top.length > 1 ? 'juntan' : 'tiene'} <em className="is-warn">el {Math.round((junta / ff) * 100)} %</em> de las {n(ff)} primeras fallas.</> : <>Sin primeras fallas del {shortDay(from!)} al {shortDay(to!)}.</>}</p>
            <p className="app-muted">{list.length} gráficas · {shortDay(from!)} – {shortDay(to!)} · arrastra o usa las flechas para pasar de una a otra</p>
          </div>
        </section>
      )}
      {list.length ? (
        // una gráfica a la vez, a la escala de la pantalla; «Ampliar» sigue abriendo datos y comentarios
        <div className="app-graficos">
          <ChartCarousel label="Gráficos" slides={list.map((s) => ({ ...s, content: (
            <div ref={(el) => { cards.current[s.id] = el; }} className="app-zoomable">
              {s.content}
              <button type="button" className="yc-btn yc-btn-secondary app-zoom-btn" onClick={() => zoomIn(s)} aria-label={`Ampliar: ${s.title}`}>⤢ Ampliar</button>
            </div>
          ) }))} />
        </div>
      ) : <NeedTcqs />}
      {/* los comentarios van por gráfica y rango de fechas: con otro TCQS son otros datos */}
      {open && <ChartZoom slide={open} range={`${shortDay(from!)} – ${shortDay(to!)}`} grafica={`${open.id}|${from}|${to}`} onClose={zoomOut} />}
    </>
  );
}
