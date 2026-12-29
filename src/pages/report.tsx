// Reporte HTML descargable: un solo archivo con estilos y datos dentro; carrusel y buscador funcionan sin internet.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import appCss from '../styles/app.css?inline';
import tokensCss from '../styles/tokens.css?inline';
import ycCss from '../styles/yc.css?inline';
// la librería que ya usa la app para las imágenes (ChartZoom), dentro del archivo: así baja el PNG sin internet
import htmlToImage from 'html-to-image/dist/html-to-image.js?raw';
import type { Slide } from '../areas/yield/slides.tsx';

// Lo único con JavaScript en el archivo: elegir modelo, mover el carrusel (botones, puntos, ← →) y filtrar la tabla.
const SCRIPT = `(() => {
  // cada modelo es una sección con su propio carrusel; solo se ve la elegida en la lista
  const views = [...document.querySelectorAll('[data-view]')];
  views.forEach((v) => {
    const slides = [...v.querySelectorAll('[data-slide]')], dots = [...v.querySelectorAll('[data-dot]')];
    const kind = v.querySelector('[data-show-kind]'), title = v.querySelector('[data-show-title]'), count = v.querySelector('[data-count]');
    let i = 0;
    function show(k) {
      const dir = k < i ? 'is-prev' : 'is-next';
      i = (k + slides.length) % slides.length;
      slides.forEach((s, j) => { s.hidden = j !== i; s.classList.remove('is-next', 'is-prev'); });
      void slides[i].offsetWidth; slides[i].classList.add(dir);
      dots.forEach((d, j) => { d.classList.toggle('is-on', j === i); d.setAttribute('aria-current', j === i ? 'true' : 'false'); });
      kind.textContent = slides[i].dataset.kind; title.textContent = slides[i].dataset.title; count.textContent = (i + 1) + ' / ' + slides.length;
    }
    // como en la app: arrastrar más de 60 px cambia de gráfica; un clic sin arrastrar avanza o retrocede según el lado
    const track = v.querySelector('.yc-carousel-track');
    let from = null;
    const drag = (x) => { const s = slides[i]; s.classList.toggle('is-dragging', !!x); s.style.transform = x ? 'translateX(' + x + 'px)' : ''; };
    track.onpointerdown = (e) => { from = e.clientX; track.setPointerCapture(e.pointerId); };
    track.onpointermove = (e) => { if (from != null) drag(e.clientX - from); };
    track.onpointerup = (e) => {
      if (from == null) return;
      const d = e.clientX - from, box = track.getBoundingClientRect();
      from = null; drag(0);
      if (Math.abs(d) > 60) show(d < 0 ? i + 1 : i - 1);
      else if (Math.abs(d) < 6) show(e.clientX > box.left + box.width / 2 ? i + 1 : i - 1);
    };
    dots.forEach((d, j) => d.onclick = () => show(j));
    v.querySelector('.yc-carousel').onkeydown = (e) => { if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft') show(i - 1); };
  });
  document.querySelector('[data-model]').onchange = (e) => views.forEach((v) => v.hidden = v.dataset.view !== e.target.value);
  // sin distinguir mayúsculas ni acentos: «critico» encuentra «Crítico»
  const plain = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const rows = [...document.querySelectorAll('tbody tr')];
  document.querySelector('[data-filter]').oninput = (e) => { const q = plain(e.target.value.trim()); rows.forEach((r) => r.hidden = !plain(r.textContent).includes(q)); };
})();`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface ReportView { name: string; kpis: ReactNode; slides: Slide[]; table: ReactNode; ndf?: ReactNode }

/** Un archivo con todos los modelos; se ve el primero de `views` y se cambia con la lista «Modelo». */
export function reportHtml({ title, sub, views }: { title: string; sub: string; views: ReportView[] }) {
  const body = renderToStaticMarkup(
    <main className="app-main">
      <header className="app-head">
        <div><span className="app-eyebrow">Line Control · reporte</span><h1>{title}</h1><p>{sub}</p></div>
        <div className="yc-row">
          <label className="yc-field">Modelo
            <select className="yc-input yc-select" data-model defaultValue={views[0]?.name}>
              {views.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </select>
          </label>
          <label className="yc-field">Buscar estación<input className="yc-input" data-filter placeholder="FT, J_TAG, Crítico…" /></label>
        </div>
      </header>
      {views.map(({ name, kpis, slides, table, ndf }, n) => (
        <section key={name} className="app-view" data-view={name} hidden={n > 0} aria-label={name}>
          <div className="yc-grid-kpi">{kpis}</div>
          <section className="yc-carousel" aria-roledescription="carrusel" aria-label="Gráficas: arrastra, haz clic a un lado o usa ← →" tabIndex={0}>
            <header className="yc-carousel-head">
              <div><span className="yc-carousel-kind" data-show-kind>{slides[0]?.kind}</span><h2 className="yc-carousel-title" data-show-title>{slides[0]?.title}</h2></div>
              <div className="yc-carousel-ctrl">
                <span className="yc-carousel-hint" aria-hidden>Arrastra o haz clic a un lado</span>
                <span className="yc-carousel-count" aria-live="polite" data-count>1 / {slides.length}</span>
              </div>
            </header>
            <div className="yc-carousel-track">
              {slides.map((s, k) => <div key={s.id} className="yc-carousel-body" data-slide data-kind={s.kind} data-title={s.title} hidden={k > 0}>{s.content}</div>)}
            </div>
            <div className="yc-carousel-dots">
              {slides.map((s, k) => <button key={s.id} type="button" className={`yc-dot${k ? '' : ' is-on'}`} aria-label={s.title} data-dot />)}
            </div>
          </section>
          {table}
          {ndf}
        </section>
      ))}
      <p className="app-muted">Generado el {new Date().toLocaleString('es-MX')} · Fórmulas según la guía YieldRateSFC y RetestRate.</p>
    </main>,
  );
  return htmlDoc(title, body, SCRIPT);
}

/** Un archivo HTML con los estilos de la app dentro: se abre sin internet. */
// «Descargar imagen»: un PNG de lo que se ve (la sección elegida), sin listas ni botones. Chromium no dibuja lienzos de más
// de ~32 000 px de alto: en reportes muy largos baja la escala
const PNG = `document.querySelector('[data-png]').onclick = async (ev) => {
  const b = ev.currentTarget, m = document.querySelector('.app-main');
  b.disabled = true;
  try {
    const url = await htmlToImage.toPng(m, { backgroundColor: '#fff', style: { margin: '0' }, pixelRatio: Math.min(2, 30000 / m.scrollHeight),
      filter: (n) => !(n instanceof Element && n.matches('select, input, .app-wip-filters, .yc-field, .yc-carousel-dots')) });
    const a = document.createElement('a');
    a.href = url; a.download = (document.title.replace(/[^\\w-]+/g, '-').toLowerCase() || 'reporte') + '.png'; a.click();
  } catch (e) { alert('No se pudo crear la imagen: ' + (e && e.message || e)); } finally { b.disabled = false; }
};`;

export const htmlDoc = (title: string, body: string, script = '') => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>${tokensCss}${ycCss}${appCss}
/* las gráficas del archivo se dibujan a 800 px (sin JavaScript no se miden): más ancho agrandaría el texto */
.app-main { max-width: 1120px; }
/* una gráfica por fila: a dos columnas, el dibujo de 800 px se encoge a ~460 y el texto de los ejes baja a ~6 px.
   En bloque y no en cuadrícula: al imprimir, Chromium dibuja encima lo que sigue a una cuadrícula partida entre hojas */
.app-charts, .app-doc-cuerpo { display: block; }
.app-charts > * + *, .app-doc-cuerpo > * + * { margin-top: var(--space-6); }
.app-doc-cuerpo[hidden], [data-vacio][hidden] { display: none; }
.app-doc-ley { margin: var(--space-4) max(var(--space-4), calc((100% - 1120px) / 2)) 0; }
/* al imprimir el HTML: fondo blanco, sin botones ni buscadores, y sin cortar tarjetas ni filas entre páginas */
@media print {
  :root { color-scheme: light; } body { min-height: 0; background: #fff; } .app-main { padding-bottom: 0; } /* sin una última hoja en blanco */
  button, input, select, .yc-carousel-dots, [data-filter], .app-wip-filters, .app-hxh-play { display: none !important; }
  .yc-card, tr, figure { break-inside: avoid; } .yc-carousel [data-slide][hidden] { display: block !important; }
  /* el papel lleva los colores de barras y mapas de calor, y sin animaciones: al imprimir empiezan de cero y la gráfica sale vacía */
  *, ::before, ::after { print-color-adjust: exact; -webkit-print-color-adjust: exact; animation: none !important; transition: none !important; }
  [role="img"] polyline:not(.is-dash) { stroke-dashoffset: 0 !important; }
  /* todas las láminas salen seguidas, cada una con su título; en bloque, por lo mismo de arriba */
  .yc-carousel-head { display: none; } .app-view:not([hidden]) { display: block; } .app-view > * + *, .yc-carousel-body + .yc-carousel-body { margin-top: var(--space-4); }
  /* en papel no hay barra para desplazar: las tablas anchas se ajustan a la hoja en vez de cortarse */
  .yc-table-wrap { overflow: visible; } .yc-table { font-size: 10px; line-height: 14px; }
  .yc-table th, .yc-table td { padding: 4px 6px; white-space: normal; }
}</style></head>
<body><div class="app-doc-ley"><button type="button" class="yc-btn yc-btn-secondary" onclick="print()">Guardar como PDF</button> <button type="button" class="yc-btn yc-btn-secondary" data-png>Descargar imagen</button></div>${body.includes('yc-demo-leyenda') ? body : `<p class="yc-demo-leyenda app-doc-ley" role="note">VERSION DEMO DEL SISTEMA &quot;LINE CONTROL&quot;, NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.</p>${body}`}<script>${htmlToImage}
${PNG}
document.querySelectorAll('.yc-table-wrap').forEach((t) => { t.tabIndex = 0; }); // las tablas anchas se deslizan también con el teclado</script>${script && `<script>${script}</script>`}</body></html>`;
