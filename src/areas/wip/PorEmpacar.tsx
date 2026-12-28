// Subensambles por empacar: con el archivo total cargado, cuánto falta, en qué estado, dónde y desde cuándo. Las cuentas están en
// `src/lib/empaque.ts`; los filtros, en la dirección después de «#», para compartir la vista.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, KpiTile, MultiSelect, useCuenta } from '../../components/ui.tsx';
import type { SubDia } from '../../lib/db.ts';
import { CAMPOS_SUB, ESTADOS, porEmpacar, readTotal, SIN_FILTRO, type EstadoSub, type FiltroSub, type PiezaSub } from '../../lib/empaque.ts';
import { useFiltroUrl } from '../../lib/filtro.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp, type LoadedFile } from '../../store.ts';
import { conIngles } from '../../lib/i18n.ts';
import { download } from '../../lib/download.ts';
import CambiosSub from './CambiosSub.tsx';
import MatrizSub, { type VerSub } from './MatrizSub.tsx';
import SubHistorial from './SubHistorial.tsx';
import { n, QuitarFiltros, Seriales } from './wipParts.tsx';

const TONO: Record<EstadoSub, string> = { 'En stock': 'is-stock', 'En proceso': 'is-assy', 'Con falla': 'is-bad' };
/** Con una pieza pendiente de 7,000 no dice 100 %. */
const pct = (x: number, de: number) => `${(x < de ? Math.min(99.9, (x / de) * 100) : de ? 100 : 0).toFixed(1)} %`;
const Barra = ({ partes, ancho = 100 }: { partes: Record<EstadoSub, number>; ancho?: number }) => (
  <span className="app-db-acum-bar" aria-hidden style={{ inlineSize: `${ancho}%` }}>{ESTADOS.map((e) => partes[e] > 0 && <i key={e} className={TONO[e]} style={{ flexGrow: partes[e] }} />)}</span>
);

interface Fila { label: string; n: number; partes: Record<EstadoSub, number>; sub: string }
/** Una fila por valor; tocarla deja solo ese valor en toda la página y tocarla otra vez lo quita. */
function Grafica({ id, titulo, filas, elegidas, onElegir }: { id: string; titulo: string; filas: Fila[]; elegidas: string[]; onElegir: (v: string[]) => void }) {
  const mayor = Math.max(...filas.map((f) => f.n));
  return (
    <section className="yc-card yc-pad app-db-acum" aria-labelledby={id}>
      <h2 id={id} className="app-h3">{titulo}</h2>
      {filas.length ? <ol>{filas.map((f) => (
        <li key={f.label}><button type="button" className="app-acum-f" aria-pressed={elegidas.includes(f.label)} onClick={() => onElegir(elegidas.length === 1 && elegidas[0] === f.label ? [] : [f.label])}>
          <span><span className="app-mono">{f.label}</span><small className="app-muted">{f.sub}</small></span>
          <Barra partes={f.partes} ancho={(f.n / mayor) * 100} />
          <b className="app-mono">{n(f.n)}</b>
        </button></li>
      ))}</ol> : <p className="app-muted">Nada con estos filtros.</p>}
    </section>
  );
}

/** El HTML con sus datos dentro (`src/informe/subensambles.tsx`): se compila con la app y solo se baja al pedirlo. */
async function bajarHtml(file: LoadedFile, corte: string) {
  const [{ default: js }, { htmlDoc }] = await Promise.all([import('virtual:informe'), import('../../pages/report.tsx')]);
  const h = htmlDoc('Subensambles por empacar', `<div id="root"></div><script type="application/json" id="datos">${JSON.stringify(file).replace(/</g, '\\u003c')}</script>`, js.replace(/<\/script/gi, '<\\/script'));
  download(`subensambles-${corte.slice(0, 10)}.html`, new Blob([useApp.getState().idioma === 'en' ? conIngles(h) : h], { type: 'text/html' }));
}

export default function PorEmpacar({ file, dias, err }: { file: LoadedFile; dias?: SubDia[]; err?: string }) {
  const t = useMemo(() => readTotal(file), [file]), antes = useMemo(() => file.antes && readTotal(file.antes), [file]), [f, setF] = useFiltroUrl(CAMPOS_SUB), d = useMemo(() => porEmpacar(t, f), [t, f]);
  const [ver, setVer] = useState<VerSub>(), [html, setHtml] = useState<'busy' | 'mal'>(), cuenta = useCuenta(d.faltan.length), set = (x: Partial<FiltroSub>) => setF({ ...f, ...x });
  const ops = useMemo(() => { const u = (k: 'mo' | 'prev') => [...new Set(t.piezas.filter((p) => k === 'mo' || !p.ship).map((p) => p[k]))].filter(Boolean).sort(); return { mo: u('mo'), prev: u('prev') }; }, [t]);
  const carga = <Link to="/wip/carga">Cargar archivos</Link>, head = <PageHead title="Subensambles" sub="Lo que falta por empacar, por orden y estación">
    {t.piezas.length > 0 && !t.missing.length && <Button variant="secondary" loading={html === 'busy'} onClick={() => { setHtml('busy'); bajarHtml(file, t.corte).then(() => setHtml(undefined), () => setHtml('mal')); }}>Descargar HTML</Button>}
    <Link className="yc-btn yc-btn-secondary" to="/wip/ensambles">Stock y ensamble</Link></PageHead>;
  if (t.missing.length || !t.piezas.length) return <>{head}<p className="yc-card app-empty"><span>{t.missing.length ? `Al archivo le faltan columnas: ${t.missing.join(', ')}` : 'El archivo no trae piezas con serie, estación y fecha'}</span>. Revísalo en {carga}.</p></>;
  const activos = CAMPOS_SUB.filter((k) => f[k].length).length, otros = activos > (f.mo.length ? 1 : 0), faltan = d.faltan.length;
  const abre = (titulo: string, ps: PiezaSub[]) => (ps.length ? () => setVer({ titulo, ps }) : undefined), de = (e: EstadoSub) => abre(e, d.faltan.filter((p) => p.tipo === e));
  const parte = (gs: { label: string; n: number; partes: Record<EstadoSub, number> }[]) => { const total = gs.reduce((s, g) => s + g.n, 0); return gs.map((g) => ({ ...g, sub: `${pct(g.n, total)} de lo que falta` })); };
  const avisos = [t.repetidas && `${n(t.repetidas)} filas repetidas`, t.malas && `${n(t.malas)} filas sin serie, estación o fecha (no se cuentan)`, t.dobles && `${n(t.dobles)} series con más de un SHIP_NO`, t.conFalla && `${n(t.conFalla)} empacadas con falla`].filter((x) => !!x);
  return (
    <div className="app-pe">
      {head}
      {html === 'mal' && <p className="app-muted" role="alert">No se pudo generar el HTML. Revisa la conexión y vuelve a intentarlo.</p>}
      <section className="yc-card app-wip-filters" aria-label="Filtros">
        <MultiSelect label="Órdenes" todos="Todas" value={f.mo} options={ops.mo} onChange={(mo) => set({ mo })} />
        <MultiSelect label="Estado" value={f.tipo} options={[...ESTADOS]} onChange={(tipo) => set({ tipo })} />
        <MultiSelect label="Viene de" todos="Todas" value={f.prev} options={ops.prev} onChange={(prev) => set({ prev })} />
        <label className="yc-field">Llegó desde<input className="yc-input" type="date" value={f.desde[0] ?? ''} max={f.hasta[0]} onChange={(e) => set({ desde: e.target.value ? [e.target.value] : [] })} /></label>
        <label className="yc-field">Hasta<input className="yc-input" type="date" value={f.hasta[0] ?? ''} min={f.desde[0]} onChange={(e) => set({ hasta: e.target.value ? [e.target.value] : [] })} /></label>
        <QuitarFiltros n={activos} onClick={() => setF(SIN_FILTRO)} />
      </section>
      <section className="yc-card yc-pad app-pe-hero" aria-label="Resumen">
        <div><p className="yc-kpi-label">{otros ? 'Por empacar, con estos filtros' : 'Por empacar'}</p><strong aria-hidden>{n(cuenta)}</strong><span className="yc-sr-only" role="status">{n(faltan)}</span></div>
        <div>
          <p><b>{`${n(d.empacadas)} de ${n(d.total)} empacadas`}</b> <span>{`(${pct(d.empacadas, d.total)})`}</span>{d.empacadas > 0 && <> <button type="button" className="yc-link" onClick={abre('Empacadas', d.suyas.filter((p) => p.ship))}>Ver series</button></>}</p>
          {faltan > 0 && <Barra partes={d.estados} />}
          <ul className="app-wip-ley">{ESTADOS.map((e) => <li key={e}><span className="app-db-acum-bar" aria-hidden><i className={TONO[e]} /></span><span>{e}</span> <b>{n(d.estados[e])}</b></li>)}</ul>
          <p className="app-muted"><span>{`Datos al ${t.corte.slice(0, 16)}`}</span>{' · '}<span>{file.name}</span>{' · '}<span>{`cargado ${file.loadedAt}`}</span>{avisos.map((a) => <span key={a}>{' · '}<span>{a}</span></span>)}</p>
        </div>
      </section>
      <div className="yc-grid-kpi">
        <KpiTile label="En stock" value={n(d.estados['En stock'])} sub="listas para empacar" onClick={de('En stock')} />
        {d.pares !== undefined && <KpiTile label="Pares posibles" value={n(d.pares)} sub="con el stock de todas las órdenes" />}
        <KpiTile label="Con falla" value={n(d.estados['Con falla'])} sub="ERROR_FLAG ≠ 0" onClick={de('Con falla')} />
        <KpiTile label="Más de 100 h" value={n(d.viejas.length)} sub={`${pct(d.viejas.length, faltan)} de lo que falta`} onClick={abre('Más de 100 h', d.viejas)} />
      </div>
      {antes && otros && <p className="app-muted" role="status">Los cambios contra la carga anterior solo usan el filtro de órdenes; los demás filtros no los cambian.</p>}
      {antes ? <CambiosSub antes={antes} ahora={t} mo={f.mo} onVer={setVer} /> : <p className="app-muted">Es la primera carga: al subir el siguiente archivo aparece aquí qué cambió.</p>}
      <div className="app-pe-tres">
        <Grafica id="pe-mo" titulo="Por orden" elegidas={f.mo} onElegir={(mo) => set({ mo })} filas={d.porOrden.map((g) => ({ ...g, sub: `${g.model} · ${pct(g.empacadas, g.qty)} empacado` }))} />
        <Grafica id="pe-est" titulo="Dónde están" elegidas={f.station} onElegir={(station) => set({ station })} filas={parte(d.porEstacion)} />
        <Grafica id="pe-esp" titulo="Cuánto llevan esperando" elegidas={f.espera} onElegir={(espera) => set({ espera })} filas={parte(d.porEspera)} />
      </div>
      <MatrizSub d={d} extra="empaque" onVer={setVer} />
      {t.incompletos.length > 0 && <p className="app-muted"><span>{`${n(t.incompletos.length)} piezas ya empacadas sin la del otro modelo`}</span> <Button variant="quiet" onClick={() => setVer({ titulo: 'Empaques incompletos', ps: t.incompletos })}>Ver series</Button></p>}
      <SubHistorial todas={dias} err={err} mos={f.mo} />
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </div>
  );
}
