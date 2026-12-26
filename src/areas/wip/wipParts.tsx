// Piezas del WIP que comparten la página y el reporte HTML (sin Motion: el HTML se dibuja sin JavaScript).
import type { FiltroY } from '../../lib/analisis.ts';
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, KpiTile, MultiSelect, Segmented } from '../../components/ui.tsx';
import { loadWipCorte, loadWipCortes, loadWipFlujo, type WipDetalle } from '../../lib/db.ts';
import { modelKey, pctText } from '../../lib/tcqs.ts';
import { CAMPOS, cuello, estadoOf, FILTRO0, nivel, readWip, urgente, type Estado, type Filtro, type ordenes, type Paso, type Pieza, type stations } from '../../lib/wip.ts';
import { UnitIcon } from '../../components/flow.tsx';
import { useT } from '../../lib/i18n.ts';
import { useApp, useData } from '../../store.ts';
import { Icon, Ventana } from '../../pages/Layout.tsx';

import { num as n } from '../../lib/chart.ts';
export { n };
/** 45 min · 5.2 h · 6 d 4 h */
export const dur = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1)} h` : `${Math.floor(Math.round(h) / 24)} d ${Math.round(h) % 24} h`);
export const TONE: Record<Estado, 'neutral' | 'warn' | 'bad' | 'info'> = { Línea: 'neutral', Hold: 'warn', Reparación: 'info', Bonpile: 'bad' };
export type St = ReturnType<typeof stations>[number];
export type Orden = ReturnType<typeof ordenes>[number];

/** Horas en la estación con su color; las urgentes (> 100 h) laten. */
export const Hours = ({ h }: { h: number }) => (
  <span className={`app-wip-h${urgente(h) ? ' is-urgent' : ''}`}>
    <UnitIcon tone={nivel(h)} urgent={urgente(h)} label={urgente(h) ? 'Urgente: más de 100 h en la estación' : `${dur(h)} en la estación`} />{dur(h)}
  </span>
);

/** Leyenda con el mismo ícono de producto que la tabla. */
export const Legend = () => (
  <span className="app-wip-legend" aria-label="Tiempo en la estación">
    <UnitIcon tone="ok" label="Menos de 2 h" /> &lt; 2 h <UnitIcon tone="warn" label="Menos de 20 h" /> &lt; 20 h <UnitIcon tone="bad" label="20 h o más" /> 20 h o más
    <UnitIcon tone="bad" urgent label="Urgente: más de 100 h" /> urgente &gt; 100 h
  </span>
);
const NIVEL = { ok: 'menos de 2 h', warn: 'menos de 20 h', bad: '20 h o más' } as const;

/** Paneles de la vista WIP, cada uno con sus unidades. `terminadas`: si se pasan, también ese panel. */
export const kpisOf = (ps: Pieza[], terminadas?: Pieza[]) => {
  const c = (...es: Estado[]) => ps.filter((p) => es.includes(p.estado));
  return [
    { label: 'En proceso', ps }, { label: 'En línea', ps: c('Línea') }, { label: 'Hold', ps: c('Hold') }, { label: 'Reparación y bonpile', ps: c('Reparación', 'Bonpile') },
    { label: 'Bloqueadas', ps: ps.filter((p) => p.blocked) }, { label: 'Urgentes (> 100 h)', ps: ps.filter((p) => urgente(p.hours)) },
    ...(terminadas ? [{ label: 'Terminadas', ps: terminadas }] : []),
  ];
};
/** Con `onPick`, cada panel es un botón que abre sus unidades (en el HTML descargable son solo números). */
// fase 3 del diseño final: 4 paneles que piden atención; En línea, Hold y Terminadas en una línea discreta debajo
const SECUNDARIOS = new Set(['En línea', 'Hold', 'Terminadas']);
export const Kpis = ({ ps, terminadas, onPick }: { ps: Pieza[]; terminadas?: Pieza[]; onPick?: (titulo: string, ps: Pieza[]) => void }) => {
  const ks = kpisOf(ps, terminadas), abre = (k: { label: string; ps: Pieza[] }) => onPick && k.ps.length ? () => onPick(k.label, k.ps) : undefined;
  return (
    <>
      <div className="yc-grid-kpi">{ks.filter((k) => !SECUNDARIOS.has(k.label)).map((k) => <KpiTile key={k.label} label={k.label} value={n(k.ps.length)} onClick={abre(k)} />)}</div>
      <p className="app-kpi-quiet">{ks.filter((k) => SECUNDARIOS.has(k.label)).map((k) => {
        const f = abre(k);
        return f ? <button key={k.label} type="button" onClick={f}>{k.label} <b>{n(k.ps.length)}</b></button> : <span key={k.label}>{k.label} <b>{n(k.ps.length)}</b></span>;
      })}</p>
    </>
  );
};

/** Flujo por estación agrupado por sección. Con `units` la fila se abre con sus piezas (página); sin él es fija (HTML).
 * `onPick`: clic en el ícono de un nivel de tiempo (abre esos seriales). */
export function FlowTable({ st, open, onOpen, units, onPick }: { st: St[]; open?: string; onOpen?: (s: string | undefined) => void; units?: (s: St) => ReactNode; onPick?: (s: St, nivel: 'ok' | 'warn' | 'bad') => void }) {
  const cols = onOpen ? 6 : 5;
  return (
    <div className="yc-table-wrap">
      <table className="yc-table app-wip-table">
        <thead><tr><th>Estación</th><th className="num">Piezas</th><th>Tiempo en la estación</th><th className="num">Más antigua</th><th className="num">FPY (TCQS)</th>{onOpen && <th />}</tr></thead>
        <tbody>
          {st.map((s, i) => (
            <Fragment key={s.id}>
              {s.section !== st[i - 1]?.section && <tr className="app-wip-sec"><th colSpan={cols} scope="colgroup">{s.section}</th></tr>}
              <tr id={`wip-${s.id}`} className={s.id === open ? 'is-focus' : undefined} style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                <td><div className="app-wip-name">
                  <span className="code">{s.name}</span>
                  {s.estado !== 'Línea' && <Badge tone={TONE[s.estado]}>{s.estado}</Badge>}
                  {s.cuello && <Badge tone="bad" title="FPY bajo la meta y 10 o más piezas esperando">Cuello de botella</Badge>}
                  {s.blocked > 0 && <Badge tone="warn">{s.blocked} bloqueada{s.blocked === 1 ? '' : 's'}</Badge>}
                </div></td>
                <td className="num">{n(s.n)}</td>
                <td><span className="app-wip-units-row">
                  {(['ok', 'warn', 'bad'] as const).map((k) => s[k] > 0 && (
                    <UnitIcon key={k} tone={k} n={s[k]} urgent={k === 'bad' && s.urgent > 0} label={`${s.name}: ${s[k]} piezas con ${NIVEL[k]}${k === 'bad' && s.urgent ? `, ${s.urgent} urgentes` : ''}${onPick ? '. Ver seriales' : ''}`}
                      onClick={onPick ? () => onPick(s, k) : undefined} />
                  ))}
                </span></td>
                <td className="num"><Hours h={s.max} />{s.urgent > 0 && <span className="app-muted"> · {s.urgent} urg.</span>}</td>
                <td className="num">{Number.isFinite(s.fpy) ? `${pctText(s.fpy)} %` : '—'}</td>
                {onOpen && <td><button type="button" className="yc-btn yc-btn-quiet" aria-expanded={s.id === open} onClick={() => onOpen(s.id === open ? undefined : s.id)}>{s.id === open ? 'Ocultar' : 'Ver piezas'}</button></td>}
              </tr>
              {s.id === open && units && <tr className="app-wip-units"><td colSpan={cols}>{units(s)}</td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Piezas con su serial, orden, estación y tiempo (más antiguas primero). */
export function UnitTable({ ps, station }: { ps: Pieza[]; station?: boolean }) {
  return (
    <table className="yc-table">
      <thead><tr><th>Serial</th><th>Orden</th><th>Modelo</th>{station && <th>Estación</th>}<th>Llegó</th><th className="num">En la estación</th><th /></tr></thead>
      <tbody>{ps.map((p) => (
        <tr key={p.serial}>
          <td className="code">{p.serial}</td><td className="code">{p.mo}</td><td className="code">{p.model}</td>{station && <td className="code">{p.station}</td>}<td>{p.at.slice(5, 16)}</td>
          <td className="num"><Hours h={p.hours} /></td><td>{p.blocked && <Badge tone="warn">Bloqueada</Badge>}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

/** Por orden: en proceso por estado, terminadas y la más antigua. */
export function OrderTable({ os, onPick }: { os: Orden[]; onPick?: (mo: string) => void }) {
  return (
    <div className="yc-table-wrap">
      <table className="yc-table">
        <thead><tr><th>Orden</th><th>Modelo</th><th className="num">En proceso</th><th className="num">Línea</th><th className="num">Hold</th><th className="num">Rep. y bonpile</th><th className="num">Bloqueadas</th><th className="num">Terminadas</th><th className="num">Más antigua</th>{onPick && <th />}</tr></thead>
        <tbody>{os.map((o) => (
          <tr key={o.mo}>
            <td className="code">{o.mo}</td><td className="code">{o.model}</td><td className="num">{n(o.n)}</td><td className="num">{n(o.linea)}</td><td className="num">{n(o.hold)}</td>
            <td className="num">{n(o.rep)}</td><td className="num">{n(o.blocked)}</td><td className="num">{n(o.terminadas)}</td>
            <td className="num">{o.n ? <Hours h={o.max} /> : '—'}{o.urgent > 0 && <span className="app-muted"> · {o.urgent} urg.</span>}</td>
            {onPick && <td><button type="button" className="yc-btn yc-btn-quiet" onClick={() => onPick(o.mo)}>Ver flujo</button></td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Urgentes (> 100 h) y bloqueadas, las más antiguas primero. */
export const criticas = (ps: Pieza[]) => ps.filter((p) => urgente(p.hours) || p.blocked).sort((a, b) => b.hours - a.hours);

type Leido = Omit<ReturnType<typeof readWip>, 'fuente'> & { fuente: ReturnType<typeof readWip>['fuente'] | 'base'; archivo: string; base?: boolean };
/** El WIP leído y filtrado al proyecto (lo usan la página, Validación y Descargas). Con `conBase`, sin archivo cargado en este
 * equipo se usa el último corte guardado en la base de esta cuenta (piezas y terminadas, sin sección ni línea del MES). */
export function useWip(conBase = false) {
  const file = useApp((s) => s.files.WIP), usuario = useApp((s) => s.cuenta.usuario);
  const { records, models } = useData();
  const [base, setBase] = useState<Leido | null>();
  useEffect(() => {
    if (file || !conBase) return;
    let vivo = true;
    loadWipCortes().then(async (cs) => {
      const c = cs.find((x) => !usuario || x.dueno === usuario);
      const r = c && (await loadWipCorte(c.id, true));
      const pz = (xs: WipDetalle = []) => xs.map((p): Pieza => ({ ...p, section: '', line: '', estado: estadoOf(p.station) }));
      if (vivo) setBase(c && r?.detalle?.length ? { piezas: pz(r.detalle), terminadas: pz(r.fin), ocultas: [], missing: [], bad: [], corte: c.corte, ultimo: r.detalle.reduce((m, p) => (p.at > m ? p.at : m), ''),
        filas: r.detalle.length, repetidas: 0, formato: 'general', fuente: 'base', archivo: c.archivo, base: true } : null);
    }).catch(() => vivo && setBase(null));
    return () => { vivo = false; };
  }, [file, conBase, usuario]);
  const read = useMemo((): Leido | null | undefined => (file ? { ...readWip(file, file.cargado), archivo: file.name } : base), [file, base]);
  const mine = useCallback((l: Pieza[]) => l.filter((p) => !models || models.has(modelKey(p.model))), [models]);
  return { file, read, records, mine };
}

const MAX_FILAS = 2000; // una ventana con más filas se vuelve lenta
/** Lo que muestra la ventana de seriales (una pieza del WIP o del corte guardado). */
type Serial = { serial: string; model: string; mo: string; station: string; hours: number; blocked: boolean };
/** Lista de seriales con su tiempo (ventana). */
export function Seriales({ titulo, ps, onClose }: { titulo: string; ps: Serial[]; onClose: () => void }) {
  return (
    <Ventana titulo={titulo} cuenta={`${n(ps.length)} ${ps.length === 1 ? 'pieza' : 'piezas'}`} onClose={onClose}>
      <div className="yc-table-wrap app-ser-t">
        <table className="yc-table">
          <thead><tr><th>Serial</th><th className="num">Tiempo ahí</th><th>Estación</th><th>Estado</th><th>Modelo</th><th>Orden</th></tr></thead>
          <tbody>{[...ps].sort((a, b) => b.hours - a.hours).slice(0, MAX_FILAS).map((p) => (
            <tr key={p.serial}><td className="code app-ser-sn">{p.serial}</td><td className="num"><Hours h={p.hours} /></td><td className="code">{p.station}</td>
              <td>{p.blocked ? <Badge tone="bad">Bloqueada</Badge> : <Badge tone="neutral">{estadoOf(p.station)}</Badge>}</td><td className="code">{p.model}</td><td className="code">{p.mo}</td></tr>
          ))}</tbody>
        </table>
      </div>
      {ps.length > MAX_FILAS && <p className="app-muted">Se muestran las {n(MAX_FILAS)} con más tiempo de {n(ps.length)}; usa los filtros para ver otras.</p>}
    </Ventana>
  );
}


/** La estructura de flujo guardada en la base (vacía si no hay base o no se ha cargado). */
export function useFlujo() {
  const [pasos, setPasos] = useState<Paso[]>([]);
  useEffect(() => { loadWipFlujo().then((f) => setPasos(f.pasos), () => {}); }, []);
  return pasos;
}

const ETIQUETA: Record<keyof Filtro, [string, string]> = { stage: ['Etapa', 'Todas'], board: ['Board', 'Todos'], model: ['Modelo', 'Todos'], mo: ['Orden', 'Todas'], station: ['Estación', 'Todas'] };
/** Etapa (Process Stage), board, modelo, orden y estación, cada uno con varios valores y su buscador. Al cambiar uno, los que siguen vuelven a «Todos».
 * Sin estructura de flujo no se muestran etapa ni board. */
export function Filtros({ f, set, opciones, conFlujo }: { f: Filtro; set: (f: Filtro) => void; opciones: Record<keyof Filtro, string[]>; conFlujo: boolean }) {
  const t = useT();
  return (
    <>
      {CAMPOS.filter((k) => conFlujo || (k !== 'stage' && k !== 'board')).map((k) => (
        <MultiSelect key={k} label={t(ETIQUETA[k][0])} todos={t(ETIQUETA[k][1])} value={f[k]} options={opciones[k]}
          onChange={(v) => set({ ...f, [k]: v, ...Object.fromEntries(CAMPOS.slice(CAMPOS.indexOf(k) + 1).map((c) => [c, []])) })} />
      ))}
    </>
  );
}
/** Yield (0.76): modelo, orden y estación, como los de WIP sin etapa ni board (esos salen de la estructura de flujo). */
const ETIQUETA_Y: Record<keyof FiltroY, [string, string]> = { model: ['Modelo', 'Todos'], mo: ['Orden', 'Todas'], group: ['Estación', 'Todas'] };
export function FiltrosY({ f, set, opciones }: { f: FiltroY; set: (f: FiltroY) => void; opciones: Record<keyof FiltroY, string[]> }) {
  const t = useT(), ks = Object.keys(ETIQUETA_Y) as (keyof FiltroY)[];
  return <>{ks.map((k, i) => (
    <MultiSelect key={k} label={t(ETIQUETA_Y[k][0])} todos={t(ETIQUETA_Y[k][1])} value={f[k]} options={opciones[k]}
      onChange={(v) => set({ ...f, [k]: v, ...Object.fromEntries(ks.slice(i + 1).map((c) => [c, []])) })} />
  ))}</>;
}
/** Los filtros de Yield en su tarjeta, con «Quitar filtros» (Yield y Comparativas). */
export function BarraFiltrosY({ f, set, opciones, activos }: { f: FiltroY; set: (f: FiltroY) => void; opciones: Record<keyof FiltroY, string[]>; activos: number }) {
  return <section className="yc-card app-wip-filters" aria-label="Filtros"><FiltrosY f={f} set={set} opciones={opciones} /><QuitarFiltros n={activos} onClick={() => set({ model: [], mo: [], group: [] })} /></section>;
}
/** Hora por hora tiene dos vistas, cada una con su dirección: un turno y comparar días. En la TV no salen (nadie toca). */
export function VistasHoras() {
  const path = useLocation().pathname, go = useNavigate();
  return path.startsWith('/wip/') ? <Segmented label="Vista" value={path} onChange={(v) => go(v)} options={[{ value: '/wip/horas', label: 'Un turno' }, { value: '/wip/comparativas', label: 'Comparar días' }]} /> : null;
}
/** Reparación (R_, REPAIR, bonpile) y hold (HOLD-) van en su propio apartado, fuera de la lista de la línea. */
export type Lista = 'linea' | 'aparte';
const aparte = (p: { station: string }) => estadoOf(p.station) !== 'Línea';
export const deLista = <P extends { station: string }>(ps: P[], v: Lista) => ps.filter((p) => aparte(p) === (v === 'aparte'));
export function Apartado({ v, set, ps }: { v: Lista; set: (v: Lista) => void; ps: { station: string }[] }) {
  const k = ps.filter(aparte).length;
  return <Segmented label="Lista" value={v} onChange={set} options={[{ value: 'linea', label: `En línea (${n(ps.length - k)})` }, { value: 'aparte', label: `Reparación y hold (${n(k)})` }]} />;
}
export function QuitarFiltros({ n: k, onClick }: { n: number; onClick: () => void }) { const t = useT(); return k > 0 ? <Button variant="quiet" className="app-wip-clear" onClick={onClick}>{t('Quitar filtros')} ({k})</Button> : null; }
export { FILTRO0 };

/** Aviso arriba (Dashboard y WIP) cuando una estación junta el WIP y va lenta; no se muestra si no hay cuello. */
export function Cuello<T extends { station: string; hours: number }>({ ps, onVer }: { ps: T[]; onVer: (titulo: string, ps: T[]) => void }) {
  const t = useT(), c = useMemo(() => cuello(deLista(ps, 'linea')), [ps]); // hold y reparación no son estaciones de la línea
  if (!c) return null;
  return (
    <section className="yc-card app-cuello" role="status" aria-label={t('Cuello de botella')}>
      <Icon d="M6 3h12M6 21h12M7 3v3l5 6-5 6v3M17 3v3l-5 6 5 6v3" />
      <div>
        <b>{t('Cuello de botella en')} <em>{c.station}</em></b>
        <span className="app-muted">{n(c.ps.length)} {t('piezas esperando')} · {Math.round(c.pct * 100)} % {t('del WIP')} · {dur(c.prom)} {t('en promedio')} ({t('el resto')} {dur(c.resto)})</span>
        <span className="app-cuello-barra" aria-hidden><i style={{ inlineSize: `${c.pct * 100}%` }} /></span>
      </div>
      <Button onClick={() => onVer(`${t('Cuello de botella')} · ${c.station}`, c.ps)}>{t('Ver piezas')}</Button>
    </section>
  );
}
