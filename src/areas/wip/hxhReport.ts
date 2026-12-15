// Hora por hora descargable (HTML, sin internet): la tabla por etapa · board · estación y la gráfica de Producción por hora, con
// filtros (etapa, board, estación) y la reproducción hora por hora. Los datos van dentro del archivo; el JavaScript solo redibuja.
// Mismas reglas que la app: estimado = hora sin WIP (corte anterior ± movimientos), naranja; producción contra el promedio.
import { htmlDoc } from '../../pages/report.tsx';
import { terminaArmado } from '../../lib/wip.ts';

export interface HxhDatos {
  titulo: string; sub: string; cols: string[]; conCorte: string[]; hasta: string;
  filas: { stage: string; board: string; st: string; serie: (number | null)[]; e: number[]; s: number[] }[];
  movs: { stage: string; board: string; desde: string; hacia: string; hora: string; n: number }[];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SCRIPT = `(() => {
const terminaArmado = ${terminaArmado}; // la misma regla que la app
const D = JSON.parse(document.getElementById('hxh-datos').textContent), $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), n = (v) => Number(v).toLocaleString('es-MX'), hora = (c) => c.slice(11, 13) + ':00';
const st = { stage: '', board: '', st: '', paso: D.cols.length - 1, play: false, solo: null }; // solo: qué hora animan los bloques (null: todas; -1: ninguna)
const pasa = (x) => (!st.stage || x.stage === st.stage) && (!st.board || x.board === st.board);
function opciones(sel, todas, actual, todos) { const vals = todas.filter(Boolean); sel.innerHTML = '<option value="">' + todos + ' (' + vals.length + ')</option>' + vals.map((v) => '<option' + (v === actual ? ' selected' : '') + '>' + esc(v) + '</option>').join(''); }
// como reproducir() de la app: con corte, real; sin corte, el anterior + entradas − salidas (estimado); después del último, nada
function repro(f) { let ant = null; const ult = f.serie.map((v) => v !== null).lastIndexOf(true);
  return f.serie.map((v, i) => { if (v !== null) return { v: ant = v, est: false }; if (ant === null || i > ult) return { v: null, est: false }; ant = Math.max(0, ant + f.e[i] - f.s[i]); return { v: ant, est: true }; }); }
// bloques que caen y se apilan, como Produccion de la app (24 en la columna más alta); al reproducir, solo caen los de la hora nueva
const bloques = (a, e, i, p, tope) => { if (e === 'sin') return ''; const u = Math.max(1, Math.ceil(tope / 24)), k = Math.min(24, Math.max(a ? 1 : 0, Math.round(a / u)));
  return Array.from({ length: k }, (_, b) => '<i class="app-pr-b" style="' + (st.solo !== null && i !== st.solo ? 'animation:none' : 'animation-delay:' + ((st.solo === null ? i * 70 : 0) + b * 28) + 'ms') + '"></i>').join(''); };
function dibujar() {
  const uniq = (xs) => [...new Set(xs)];
  opciones($('#f-stage'), uniq(D.filas.map((f) => f.stage)), st.stage, 'Todas');
  opciones($('#f-board'), uniq(D.filas.filter((f) => !st.stage || f.stage === st.stage).map((f) => f.board)), st.board, 'Todos');
  opciones($('#f-st'), uniq(D.filas.filter(pasa).map((f) => f.st)), st.st, 'Todas');
  const filas = D.filas.filter((f) => pasa(f) && (!st.st || f.st === st.st)), p = st.paso, ahora = D.cols[p];
  // tabla: grupos etapa · board, una fila por estación; las horas que siguen a la de la reproducción, atenuadas
  let html = '', g = '';
  for (const f of filas) {
    const grupo = f.board ? f.stage + ' · ' + f.board : f.stage, r = repro(f);
    if (grupo !== g) { g = grupo; html += '<tr class="app-wip-sec"><th colspan="' + (D.cols.length + 1) + '">' + esc(grupo) + '</th></tr>'; }
    html += '<tr><td class="code">' + esc(f.st) + '</td>' + r.map((x, i) => '<td class="num app-hh-c' + (x.est ? ' is-est' : '') + (i > p ? ' is-futuro' : '') + (i === p ? ' is-ahora' : '') + '">'
      + (x.v === null ? '<span class="app-muted">·</span>' : n(x.v) + (x.est ? '<small> est.</small>' : ''))
      + (f.e[i] || f.s[i] ? '<small class="app-hh-mv">' + (f.e[i] ? '<span class="is-in">↘' + f.e[i] + '</span>' : '') + (f.s[i] ? '<span class="is-out">↗' + f.s[i] + '</span>' : '') + '</small>' : '') + '</td>').join('') + '</tr>';
  }
  $('#hxh-tabla tbody').innerHTML = html || '<tr><td colspan="' + (D.cols.length + 1) + '" class="app-muted">Ninguna estación con estos filtros.</td></tr>';
  document.querySelectorAll('#hxh-tabla thead th[data-i]').forEach((th) => th.className = 'num' + (+th.dataset.i === p ? ' is-ahora' : '') + (+th.dataset.i > p ? ' is-futuro' : ''));
  // producción por hora (como produccion() de la app), hasta la hora de la reproducción
  const hasta = [D.hasta, ahora].sort()[0], por = D.cols.map(() => ({ a: 0, t: 0 }));
  for (const m of D.movs) { const i = D.cols.indexOf(m.hora); if (i < 0 || !pasa(m) || (st.st && m.hacia !== st.st) || !m.desde || m.desde === m.hacia) continue; por[i].a += m.n; if (terminaArmado(m.desde, m.hacia)) por[i].t += m.n; }
  const con = por.filter((_, i) => D.cols[i] <= hasta), prom = con.length ? con.reduce((s, x) => s + x.a, 0) / con.length : 0, tope = Math.max(1, prom, ...por.map((x) => x.a));
  const estado = (x, i) => D.cols[i] > hasta ? 'sin' : !D.conCorte.includes(D.cols[i]) ? 'est' : !x.a ? 'muerto' : x.a < prom * 0.5 ? 'baja' : x.a > prom * 1.25 ? 'alza' : 'normal';
  const nombre = { alza: 'Alza', normal: 'Normal', baja: 'Baja', muerto: 'Sin movimiento', est: 'Estimado', sin: 'Sin datos' };
  $('#hxh-barras').innerHTML = por.map((x, i) => { const e = estado(x, i); return '<li class="is-' + e + (i === p ? ' is-ahora' : '') + '" title="' + hora(D.cols[i]) + ': ' + (e === 'sin' ? 'sin datos' : n(x.a) + ' piezas avanzaron · ' + nombre[e]) + '">'
    + '<span class="app-mono app-pr-n">' + (e === 'sin' ? '·' : n(x.a)) + '</span><span class="app-pr-col" style="--bloques:24">' + bloques(x.a, e, i, p, tope)
    + (e === 'sin' ? '' : '<b class="app-pr-pm" style="bottom:' + prom / tope * 100 + '%"></b>') + '</span><span class="app-mono app-pr-h">' + hora(D.cols[i]) + '</span></li>'; }).join('');
  const total = con.reduce((s, x) => s + x.a, 0), est = por.filter((x, i) => estado(x, i) === 'est').length, muertas = por.filter((x, i) => estado(x, i) === 'muerto').length;
  $('#hxh-res').innerHTML = '<span><b class="app-mono">' + n(total) + '</b> piezas avanzaron</span><span><i class="app-pr-pm-leg"></i> promedio <b class="app-mono">' + n(Math.round(prom)) + '</b>/h</span>'
    + (muertas ? '<span class="is-muerto">' + muertas + ' sin movimiento</span>' : '') + (est ? '<span class="is-baja">' + est + ' estimadas (sin WIP en esa hora)</span>' : '');
  $('#hxh-hora').textContent = hora(ahora); $('#hxh-rango').value = p; $('#hxh-play').textContent = st.play ? 'Pausa' : p >= D.cols.length - 1 ? 'Repetir' : 'Reproducir';
  st.solo = null; // los filtros vuelven a hacer caer todo
}
let t = 0;
const paso = () => { if (st.paso >= D.cols.length - 1) { st.play = false; clearInterval(t); st.solo = -1; } else st.solo = ++st.paso; dibujar(); };
$('#hxh-play').onclick = () => { st.play = !st.play; clearInterval(t); if (st.play) { if (st.paso >= D.cols.length - 1) st.paso = 0; t = setInterval(paso, 1600); } st.solo = st.play ? st.paso : -1; dibujar(); };
$('#hxh-rango').oninput = (e) => { st.play = false; clearInterval(t); st.paso = +e.target.value; st.solo = st.paso; dibujar(); };
$('#f-stage').onchange = (e) => { st.stage = e.target.value; st.board = ''; st.st = ''; dibujar(); };
$('#f-board').onchange = (e) => { st.board = e.target.value; st.st = ''; dibujar(); };
$('#f-st').onchange = (e) => { st.st = e.target.value; dibujar(); };
$('#f-quitar').onclick = () => { Object.assign(st, { stage: '', board: '', st: '' }); dibujar(); };
dibujar();
})();`;

export function hxhHtml(d: HxhDatos) {
  const hora = (c: string) => `${c.slice(11, 13)}:00`;
  const body = `<main class="app-main app-hxh-doc">
<header class="app-head"><div><span class="app-eyebrow">Line Control · Hora por hora</span><h1>${esc(d.titulo)}</h1><p>${esc(d.sub)}</p></div></header>
<p class="yc-demo-leyenda" role="note">VERSION DEMO DEL SISTEMA "LINE CONTROL", NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.</p>
<section class="yc-card app-wip-filters" aria-label="Filtros">
  <label class="yc-field">Etapa<select class="yc-input" id="f-stage"></select></label>
  <label class="yc-field">Board<select class="yc-input" id="f-board"></select></label>
  <label class="yc-field">Estación<select class="yc-input" id="f-st"></select></label>
  <button type="button" class="yc-btn yc-btn-quiet app-wip-clear" id="f-quitar">Quitar filtros</button>
</section>
<section class="yc-card yc-pad app-rp-ctrl app-hxh-play" aria-label="Reproducir">
  <button type="button" class="yc-btn yc-btn-primary" id="hxh-play">Reproducir</button>
  <label class="yc-field app-rp-hora">Hora <b class="app-mono" id="hxh-hora"></b><input type="range" id="hxh-rango" min="0" max="${d.cols.length - 1}" value="${d.cols.length - 1}"></label>
</section>
<section class="yc-card yc-pad app-pr" aria-label="Producción por hora">
  <header class="app-pr-head"><div><h2 class="app-h3">Producción por hora</h2><p class="app-muted">Piezas que avanzaron de estación en cada hora, según el HxH. Naranja rayado: hora sin WIP cargado (estimado, no se califica).</p></div>
  <ul class="app-pr-leg">${(['alza', 'normal', 'baja', 'muerto', 'est', 'sin'] as const).map((e) => `<li><i class="is-${e}"></i>${{ alza: 'Alza', normal: 'Normal', baja: 'Baja', muerto: 'Sin movimiento', est: 'Estimado', sin: 'Sin datos' }[e]}</li>`).join('')}</ul></header>
  <p class="app-pr-res" id="hxh-res"></p>
  <div class="app-pr-chart"><ol id="hxh-barras"></ol></div>
</section>
<section class="yc-card yc-pad app-hh-sec" aria-label="Piezas por estación y hora">
  <div class="yc-table-wrap"><table class="yc-table app-hh" id="hxh-tabla">
    <thead><tr><th>Estación</th>${d.cols.map((c, i) => `<th class="num" data-i="${i}">${hora(c)}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
  <p class="app-muted">Cada columna es el último WIP cargado en esa hora; «est.» en naranja: no hay WIP en esa hora (corte anterior ± movimientos). Debajo, las piezas que entraron (↘) y salieron (↗).</p>
</section>
<p class="app-muted">Generado el ${esc(new Date().toLocaleString('es-MX'))}. Se abre sin internet.</p>
</main>
<script type="application/json" id="hxh-datos">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>
<style>
.app-hxh-doc { display: grid; gap: var(--space-4); }
.app-hh td.is-est { color: var(--warn-fg); background: color-mix(in srgb, var(--warn-fg) 10%, transparent); }
.app-hh .is-futuro { opacity: .3; } .app-hh .is-ahora { box-shadow: inset 0 0 0 2px var(--brand); }
</style>`;
  return htmlDoc(d.titulo, body, SCRIPT);
}
