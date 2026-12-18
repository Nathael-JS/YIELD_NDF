// Reporte de fallas descargable en HTML: el mismo cuerpo que la página, sin filtros.
import { renderToStaticMarkup } from 'react-dom/server';
import type { Reporte } from '../../lib/fallas.ts';
import type { ReporteRep } from '../../lib/reparaciones.ts';
import { htmlDoc } from '../../pages/report.tsx';
import { CuerpoFallas } from './Reporte.tsx';

export function fallasHtml({ title, sub, r, rr, sinTasa, ra, rango }: { title: string; sub: string; r: Reporte; rr: ReporteRep; sinTasa?: string; ra?: Reporte; rango?: string }) {
  const body = renderToStaticMarkup(
    <main className="app-main">
      <header className="app-head"><div><span className="app-eyebrow">Line Control · reporte de fallas</span><h1>{title}</h1><p>{sub}</p></div></header>
      <CuerpoFallas r={r} rr={rr} sinTasa={sinTasa} ra={ra} rango={rango} />
    </main>,
  );
  return htmlDoc(title, body);
}
