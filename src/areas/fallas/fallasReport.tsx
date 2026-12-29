// Reporte de fallas descargable en HTML: el mismo cuerpo que la página, sin filtros.
// Con varias partes (todas), una sección por estación × modelo y dos listas para ver una a la vez: el archivo no se vuelve
// una lista interminable y al imprimir sale solo la elegida.
import type { CSSProperties } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Reporte } from '../../lib/fallas.ts';
import type { ReporteRep } from '../../lib/reparaciones.ts';
import { htmlDoc } from '../../pages/report.tsx';
import type { CambioFallas } from '../../lib/db.ts';
import { CambioCarga, CuerpoFallas } from './Reporte.tsx';

export interface Parte { titulo?: string; est?: string; modelo?: string; r: Reporte; rr: ReporteRep; sinTasa?: string; ra?: Reporte; rango?: string }

// lo único con JavaScript: mostrar la sección del modelo y la estación elegidos (modelo «» = todos)
const SCRIPT = `(() => {
  const m = document.querySelector('[data-sel-modelo]'), e = document.querySelector('[data-sel-est]'), vacio = document.querySelector('[data-vacio]');
  const partes = [...document.querySelectorAll('[data-parte]')];
  const ver = () => { let hay = false; partes.forEach((p) => { p.hidden = p.dataset.modelo !== m.value || p.dataset.est !== e.value; hay = hay || !p.hidden; }); vacio.hidden = hay; };
  m.onchange = e.onchange = ver;
})();`;
const unicos = (xs: string[]) => [...new Set(xs)];

export function fallasHtml({ title, sub, partes, cambio }: { title: string; sub: string; partes: Parte[]; cambio?: CambioFallas }) {
  const varias = partes.length > 1, primera = partes[0];
  const body = renderToStaticMarkup(
    <main className="app-main" style={{ '--data-fail': 'light-dark(#dc2626, #ef4444)' } as CSSProperties}>{/* rojo, como en la app: en ámbar los números del mapa de calor no se leían */}
      <header className="app-head"><div><span className="app-eyebrow">Line Control · reporte de fallas</span><h1>{title}</h1><p>{sub}</p></div></header>
      {cambio && <CambioCarga c={cambio} />}
      {varias && (
        <div className="app-wip-filters">
          <label className="yc-field">Modelo
            <select className="yc-input yc-select" data-sel-modelo defaultValue={primera.modelo}>
              {unicos(partes.map((p) => p.modelo ?? '')).map((m) => <option key={m} value={m}>{m || 'Todos los modelos'}</option>)}
            </select>
          </label>
          <label className="yc-field">Estación
            <select className="yc-input yc-select" data-sel-est defaultValue={primera.est}>
              {unicos(partes.map((p) => p.est ?? '')).map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
        </div>
      )}
      {varias && <p className="yc-card yc-pad app-muted" data-vacio hidden>Sin fallas con ese modelo en esa estación</p>}
      {partes.map((p, i) => (
        <section key={i} className="app-doc-cuerpo" hidden={i > 0} data-parte={varias ? '' : undefined} data-est={p.est} data-modelo={p.modelo}>
          {varias && <h2 className="app-parte-titulo">{p.titulo}</h2>}
          <CuerpoFallas r={p.r} rr={p.rr} sinTasa={p.sinTasa} ra={p.ra} rango={p.rango} />
        </section>
      ))}
    </main>,
  );
  return htmlDoc(title, body, varias ? SCRIPT : '');
}
