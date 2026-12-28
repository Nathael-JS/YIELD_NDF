// Lo que falta por empacar: filtros, resumen, cambios contra la carga anterior, gráficas y tabla por orden y estación. La dibujan la página
// (PorEmpacar.tsx) y el HTML descargable (src/informe/subensambles.tsx), para que digan lo mismo: por eso no toca el store ni la ruta.
import { Fragment, useMemo } from 'react';
import { Button, KpiTile, MultiSelect, useCuenta } from '../../components/ui.tsx';
import { num as n } from '../../lib/chart.ts';
import { CAMPOS_SUB, conAntes, ESTADOS, porEmpacar, SIN_FILTRO, type EstadoSub, type FiltroSub, type PiezaSub, type Total } from '../../lib/empaque.ts';
import CambiosSub from './CambiosSub.tsx';
import MatrizSub, { type VerSub } from './MatrizSub.tsx';

const ROTULOS: [keyof FiltroSub, string][] = [['mo', 'Órdenes'], ['tipo', 'Estado'], ['prev', 'Viene de'], ['station', 'Estación'], ['espera', 'Cuánto llevan esperando'], ['desde', 'Llegó desde'], ['hasta', 'Hasta']];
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

export default function VistaSub({ file, t, antes, f, setF, onVer }: { file: { name: string; loadedAt: string }; t: Total; antes?: Total; f: FiltroSub; setF: (f: FiltroSub) => void; onVer: (v: VerSub) => void }) {
  const d = useMemo(() => porEmpacar(t, f), [t, f]), grupos = useMemo(() => (antes ? conAntes(d.grupos, porEmpacar(antes, f).grupos) : d.grupos), [d, antes, f]);
  const cuenta = useCuenta(d.faltan.length), set = (x: Partial<FiltroSub>) => setF({ ...f, ...x });
  const ops = useMemo(() => { const u = (k: 'mo' | 'prev') => [...new Set(t.piezas.filter((p) => k === 'mo' || !p.ship).map((p) => p[k]))].filter(Boolean).sort(); return { mo: u('mo'), prev: u('prev') }; }, [t]);
  const activos = CAMPOS_SUB.filter((k) => f[k].length).length, otros = activos > (f.mo.length ? 1 : 0), faltan = d.faltan.length;
  const abre = (titulo: string, ps: PiezaSub[]) => (ps.length ? () => onVer({ titulo, ps }) : undefined), de = (e: EstadoSub) => abre(e, d.faltan.filter((p) => p.tipo === e));
  const parte = (gs: { label: string; n: number; partes: Record<EstadoSub, number> }[]) => { const total = gs.reduce((s, g) => s + g.n, 0); return gs.map((g) => ({ ...g, sub: `${pct(g.n, total)} de lo que falta` })); };
  const avisos = [t.repetidas && `${n(t.repetidas)} filas repetidas`, t.malas && `${n(t.malas)} filas sin serie, estación o fecha (no se cuentan)`, t.dobles && `${n(t.dobles)} series con más de un SHIP_NO`, t.conFalla && `${n(t.conFalla)} empacadas con falla`].filter((x) => !!x);
  return (
    <>
      <section className="yc-card app-wip-filters" aria-label="Filtros">
        <MultiSelect label="Órdenes" todos="Todas" value={f.mo} options={ops.mo} onChange={(mo) => set({ mo })} />
        <MultiSelect label="Estado" value={f.tipo} options={[...ESTADOS]} onChange={(tipo) => set({ tipo })} />
        <MultiSelect label="Viene de" todos="Todas" value={f.prev} options={ops.prev} onChange={(prev) => set({ prev })} />
        <label className="yc-field">Llegó desde<input className="yc-input" type="date" value={f.desde[0] ?? ''} max={f.hasta[0]} onChange={(e) => set({ desde: e.target.value ? [e.target.value] : [] })} /></label>
        <label className="yc-field">Hasta<input className="yc-input" type="date" value={f.hasta[0] ?? ''} min={f.desde[0]} onChange={(e) => set({ hasta: e.target.value ? [e.target.value] : [] })} /></label>
        {activos > 0 && <Button variant="quiet" className="app-wip-clear" onClick={() => setF(SIN_FILTRO)}><span>Quitar filtros</span>{` (${activos})`}</Button>}
      </section>
      {/* en papel no salen los filtros: se dice con cuáles se imprimió */}
      {activos > 0 && <p className="app-pe-f">{ROTULOS.filter(([k]) => f[k].length).map(([k, l]) => <span key={k}><b>{l}</b>{': '}{f[k].map((v, i) => <Fragment key={v}>{i > 0 && ', '}<span>{v}</span></Fragment>)}</span>)}</p>}
      <section className="yc-card yc-pad app-pe-hero" aria-label="Resumen">
        <div><p className="yc-kpi-label">{otros ? 'Por empacar, con estos filtros' : 'Por empacar'}</p><strong aria-hidden>{n(cuenta)}</strong><span className="yc-sr-only" role="status">{n(faltan)}</span></div>
        <div>
          <p><b>{`${n(d.empacadas)} de ${n(d.total)} empacadas`}</b> <span>{`(${pct(d.empacadas, d.total)})`}</span>{d.empacadas > 0 && <> <button type="button" className="yc-link" onClick={abre('Empacadas', d.suyas.filter((p) => p.ship))}>Ver series</button></>}</p>
          {faltan > 0 && <Barra partes={d.estados} />}
          <ul className="app-wip-ley">{ESTADOS.map((e) => <li key={e}><span className="app-db-acum-bar" aria-hidden><i className={TONO[e]} /></span><span>{e}</span> <b>{n(d.estados[e])}</b></li>)}</ul>
          <p className="app-muted"><span>{`Datos al ${t.corte.slice(0, 16)}`}</span>{' · '}<span>{file.name}</span>{file.loadedAt && <>{' · '}<span>{`cargado ${file.loadedAt}`}</span></>}{avisos.map((a) => <span key={a}>{' · '}<span>{a}</span></span>)}</p>
        </div>
      </section>
      <div className="yc-grid-kpi">
        <KpiTile label="En stock" value={n(d.estados['En stock'])} sub="listas para empacar" onClick={de('En stock')} />
        {d.pares !== undefined && <KpiTile label="Pares posibles" value={n(d.pares)} sub="con el stock de todas las órdenes" />}
        <KpiTile label="Con falla" value={n(d.estados['Con falla'])} sub="ERROR_FLAG ≠ 0" onClick={de('Con falla')} />
        <KpiTile label="Más de 100 h" value={n(d.viejas.length)} sub={`${pct(d.viejas.length, faltan)} de lo que falta`} onClick={abre('Más de 100 h', d.viejas)} />
      </div>
      {antes && otros && <p className="app-muted" role="status">Los cambios contra la carga anterior solo usan el filtro de órdenes; los demás filtros no los cambian.</p>}
      {antes ? <CambiosSub antes={antes} ahora={t} mo={f.mo} onVer={onVer} /> : <p className="app-muted">Es la primera carga: al subir el siguiente archivo aparece aquí qué cambió.</p>}
      <div className="app-pe-tres">
        <Grafica id="pe-mo" titulo="Por orden" elegidas={f.mo} onElegir={(mo) => set({ mo })} filas={d.porOrden.map((g) => ({ ...g, sub: `${g.model} · ${pct(g.empacadas, g.qty)} empacado` }))} />
        <Grafica id="pe-est" titulo="Dónde están" elegidas={f.station} onElegir={(station) => set({ station })} filas={parte(d.porEstacion)} />
        <Grafica id="pe-esp" titulo="Cuánto llevan esperando" elegidas={f.espera} onElegir={(espera) => set({ espera })} filas={parte(d.porEspera)} />
      </div>
      <MatrizSub d={{ ...d, grupos }} extra="empaque" onVer={onVer} />
      {t.incompletos.length > 0 && <p className="app-muted"><span>{`${n(t.incompletos.length)} piezas ya empacadas sin la del otro modelo`}</span> <Button variant="quiet" onClick={() => onVer({ titulo: 'Empaques incompletos', ps: t.incompletos })}>Ver series</Button></p>}
    </>
  );
}
