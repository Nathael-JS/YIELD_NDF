// Reporte de fallas descargable en HTML: el mismo cuerpo que la página, sin filtros.
// Con varias partes (todas las estaciones), un índice arriba y una sección por estación.
import { renderToStaticMarkup } from 'react-dom/server';
import type { Reporte } from '../../lib/fallas.ts';
import type { ReporteRep } from '../../lib/reparaciones.ts';
import { htmlDoc } from '../../pages/report.tsx';
import { CuerpoFallas } from './Reporte.tsx';

export interface Parte { titulo?: string; r: Reporte; rr: ReporteRep; sinTasa?: string; ra?: Reporte; rango?: string }

export function fallasHtml({ title, sub, partes }: { title: string; sub: string; partes: Parte[] }) {
  const varias = partes.length > 1, ancla = (i: number) => `est-${i + 1}`;
  const body = renderToStaticMarkup(
    <main className="app-main">
      <header className="app-head"><div><span className="app-eyebrow">Line Control · reporte de fallas</span><h1>{title}</h1><p>{sub}</p></div></header>
      {varias && (
        <nav className="yc-card yc-pad app-sec app-indice" aria-label="Estaciones">
          <h2 className="app-h3">Estaciones</h2>
          <ol>{partes.map((p, i) => <li key={i}><a className="yc-link" href={`#${ancla(i)}`}>{p.titulo}</a> · {p.r.total.toLocaleString('es-MX')} fallas</li>)}</ol>
        </nav>
      )}
      {partes.map((p, i) => (
        <section key={i} id={varias ? ancla(i) : undefined} className={varias ? 'app-parte app-doc-cuerpo' : 'app-doc-cuerpo'}>
          {varias && <h2 className="app-parte-titulo">{p.titulo}</h2>}
          <CuerpoFallas r={p.r} rr={p.rr} sinTasa={p.sinTasa} ra={p.ra} rango={p.rango} />
        </section>
      ))}
    </main>,
  );
  return htmlDoc(title, body);
}
