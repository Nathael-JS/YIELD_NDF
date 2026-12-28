import { useRef, useState, type ReactNode } from 'react';
import { useFiltro } from '../lib/filtro.ts';
import { useTip } from './charts.tsx';
import { num } from '../lib/chart.ts';
import { SEMAFORO } from '../lib/tiempos.ts';
// Flujo de unidades para piso (sistema de diseño): UnitIcon (ícono de producto con el color del tiempo en la estación, late si hay urgentes)
// y FlowMap (árbol Process Stage → Board → estaciones con su conteo y el tiempo de sus piezas). Estilos en yc.css («Flujo de unidades»).

/** ok < 2 h · warn < 20 h · bad ≥ 20 h · idle sin piezas. */
export type UnitTone = 'ok' | 'warn' | 'bad' | 'idle';

/** Ícono de producto (caja) con su conteo. Con `onClick` es un botón (abre los seriales). `urgent`: pulso (respeta «reducir movimiento»). */
export function UnitIcon({ tone, n, urgent = false, label, onClick }: { tone: UnitTone; n?: number; urgent?: boolean; label: string; onClick?: () => void }) {
  const body = (
    <>
      <svg viewBox="0 0 24 24" aria-hidden><path d="M4 8l8-4 8 4-8 4-8-4zm0 0v8l8 4 8-4V8M12 12v8" /></svg>
      {n !== undefined && <b>{n.toLocaleString('es-MX')}</b>}
    </>
  );
  const cls = `yc-unit is-${tone}${urgent ? ' is-urgent' : ''}`;
  return onClick
    ? <button type="button" className={cls} onClick={onClick} aria-label={label} title={label}>{body}</button>
    // sin label es decorativo (p. ej. dentro de un botón que ya dice lo mismo)
    : label ? <span className={cls} role="img" aria-label={label} title={label}>{body}</span> : <span className={cls} aria-hidden>{body}</span>;
}

/** `tone`: el de la mitad de sus piezas (una sola pieza vieja no pinta de rojo toda la estación); `seg`: piezas por tiempo (< 2 h, 2–20, 20–100 y > 100);
 * `med` y `max`: horas de la pieza de en medio y de la más vieja. */
export interface FlowStation { station: string; n: number; tone: UnitTone; urgent: number; seg: number[]; med: number; max: number }
export interface FlowBoard { board: string; stations: FlowStation[] }
export interface FlowStage { stage: string; boards: FlowBoard[] }

const TIEMPOS = SEMAFORO.map((x, i) => [x.k, ['Fluye', 'Se acumula', 'Crítica', 'Urgente'][i], x.largo] as const);
const POCAS = 5; // con estas piezas o menos, la estación se atenúa
const suma = (xs: FlowStation[]) => xs.reduce((a, x) => a + x.n, 0), segDe = (xs: FlowStation[]) => TIEMPOS.map((_, i) => xs.reduce((a, x) => a + x.seg[i], 0));
/** Barra partida por el tiempo de las piezas en su estación. */
const Partes = ({ seg }: { seg: number[] }) => (
  <span className="app-db-acum-bar" role="img" aria-label={TIEMPOS.flatMap(([, , l], i) => (seg[i] ? `${num(seg[i])} ${l}` : [])).join(', ') || 'sin piezas'}>
    {TIEMPOS.map(([k], i) => seg[i] > 0 && <i key={k} className={`is-${k}`} style={{ flexGrow: seg[i] }} />)}
  </span>
);
const Chevron = () => <svg className="yc-tree-chev" viewBox="0 0 24 24" aria-hidden><path d="M9 6l6 6-6 6" /></svg>;
/** Contenido que se pliega; cerrado queda fuera del teclado y del lector de pantalla. */
const Plegable = ({ abierto, children }: { abierto: boolean; children: ReactNode }) => <div className="yc-plega" inert={!abierto}><div>{children}</div></div>;
const plano = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');

/** Árbol del flujo: etapas y boards que se pliegan (se recuerda en la pestaña) y, en cada uno, sus estaciones de más a menos piezas: el número
 * primero, el nombre después y una marca por el tiempo que llevan sus piezas. Arriba, fijos: totales, leyenda, buscador y expandir o colapsar todo.
 * Las etapas, boards y estaciones sin piezas se juntan al final (su botón las muestra, en el orden de la ruta). `vista`: al cambiar, el árbol entra
 * de nuevo; `dur`: cómo se escriben las horas. */
export function FlowMap({ stages, vista, dur, onPick }: { stages: FlowStage[]; vista?: string; dur: (h: number) => string; onPick?: (stage: string, board: string, station: string) => void }) {
  const tip = useTip(), [todas, setTodas] = useState(false), [q, setQ] = useState(''), [cerradas, setCerradas] = useFiltro<string[]>('wip-flujo-cerradas', []);
  const busca = plano(q), deEtapa = (s: FlowStage) => s.boards.flatMap((b) => b.stations), est = stages.flatMap(deEtapa), seg = segDe(est);
  const vacias = est.filter((x) => !x.n).length, etapas0 = stages.filter((s) => !suma(deEtapa(s))).map((s) => s.stage);
  const sale = (x: FlowStation) => (busca ? plano(x.station).includes(busca) : todas || x.n > 0);
  const arbol = stages.map((s, i) => ({ s, i, boards: s.boards.map((b) => ({ b, xs: todas && !busca ? b.stations : b.stations.filter(sale).sort((x, y) => y.n - x.n) })).filter((x) => x.xs.length) })).filter((x) => x.boards.length);
  const abierta = (k: string) => !!busca || !cerradas.includes(k), alternar = (k: string) => setCerradas(cerradas.includes(k) ? cerradas.filter((x) => x !== k) : [...cerradas, k]);
  // `cerradas` se recuerda y puede traer etapas que este corte no tiene
  const hayCerradas = arbol.some(({ s }) => !abierta(s.stage) || (s.boards.length > 1 && s.boards.some((b) => !abierta(`${s.stage}|${b.board}`))));
  const estacion = (stage: string, board: string, x: FlowStation) => {
    const cls = `yc-est is-${x.n ? x.tone : 'idle'}${x.n <= POCAS ? ' is-poca' : ''}`;
    const body = <><i className={`yc-marca is-${x.n ? x.tone : 'idle'}`} aria-hidden /><b>{num(x.n)}</b>{' '}<span>{x.station}</span>{x.urgent > 0 && <em aria-hidden>!</em>}</>;
    if (!x.n) return <span className={cls}>{body}</span>;
    const datos = tip.on(x.station, [['Piezas', num(x.n)], ['La mitad lleva al menos', dur(x.med)], ['La más antigua', dur(x.max)], ...TIEMPOS.flatMap(([k, , l], i): [string, string, string][] => (x.seg[i] ? [[l, num(x.seg[i]), `var(--sem-${k === 'urg' ? 'bad' : k})`]] : []))]);
    return <button type="button" className={cls} {...datos} disabled={!onPick} onClick={() => onPick?.(stage, board, x.station)} aria-haspopup="dialog"
      aria-label={`${num(x.n)} ${x.station}, ${TIEMPOS.find(([k]) => k === x.tone)?.[1].toLowerCase()}. La mitad lleva al menos ${dur(x.med)}; la más antigua, ${dur(x.max)}${x.urgent ? `; ${num(x.urgent)} con más de 100 h` : ''}. Ver seriales`}>{body}</button>;
  };
  return (
    <>
    <div className="yc-tree-bar">
      <p><b>{num(suma(est))}</b> <span>piezas</span> · <b>{stages.length - etapas0.length}</b> <span>etapas</span> · <b>{est.length - vacias}</b> <span>estaciones activas</span></p>
      <input className="yc-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar estación" aria-label="Buscar estación" />
      <button type="button" className="yc-btn yc-btn-quiet" disabled={!!busca || !hayCerradas} onClick={() => setCerradas([])}>Expandir todo</button>
      <button type="button" className="yc-btn yc-btn-quiet" disabled={!!busca || stages.every((s) => cerradas.includes(s.stage))} onClick={() => setCerradas(stages.map((s) => s.stage))}>Colapsar todo</button>
      <ul aria-label="Colores">{TIEMPOS.map(([k, l, t], i) => <li key={k}><i className={`yc-marca is-${k}`} aria-hidden /><b>{num(seg[i])}</b> <span>{l}</span> <small>{t}</small></li>)}</ul>
    </div>
    <p className="yc-sr-only" role="status">{busca ? `${arbol.reduce((a, x) => a + x.boards.reduce((c, y) => c + y.xs.length, 0), 0)} estaciones` : ''}</p>
    {busca && !arbol.length && <p className="app-muted">Ninguna estación con ese nombre.</p>}
    <ol className="yc-tree" key={vista} aria-label="Flujo de unidades por etapa">
      {arbol.map(({ s, i, boards }) => {
        const xs = deEtapa(s), total = suma(xs), on = abierta(s.stage);
        return (
          <li key={s.stage} className={`yc-tree-stage${total ? '' : ' is-empty'}`}>
            <h3><button type="button" className="yc-tree-fila" aria-expanded={on} disabled={!!busca} onClick={() => alternar(s.stage)}>
              <Chevron /><span className="yc-flow-step">{i + 1}</span><span className="yc-tree-name">{s.stage}</span>
              <span className="yc-tree-meta">{xs.filter((x) => x.n).length} de {xs.length} estaciones con piezas</span>
              <Partes seg={segDe(xs)} /><b>{num(total)}</b>
            </button></h3>
            <Plegable abierto={on}><ul className="yc-tree-boards">
              {boards.map(({ b, xs }) => {
                const k = `${s.stage}|${b.board}`, abre = s.boards.length > 1, ver = !abre || abierta(k);
                const nombre = <><span className="yc-tree-name">{b.board || '—'}</span><b>{num(suma(b.stations))}</b></>;
                return (
                  <li key={b.board} className="yc-tree-board">
                    {abre ? <button type="button" className="yc-tree-fila" aria-expanded={ver} disabled={!!busca} onClick={() => alternar(k)}><Chevron />{nombre}</button> : <span className="yc-tree-fila">{nombre}</span>}
                    <Plegable abierto={ver}><ol className="yc-tree-st">{xs.map((x) => <li key={x.station}>{estacion(s.stage, b.board, x)}</li>)}</ol></Plegable>
                  </li>
                );
              })}
            </ul></Plegable>
          </li>
        );
      })}
    </ol>
    {vacias > 0 && !busca && (
      <p className="yc-tree-vacias">
        {!todas && etapas0.length > 0 && <span>{`Etapas sin piezas: ${etapas0.join(', ')}`}</span>}
        <button type="button" className="yc-link" onClick={() => setTodas(!todas)} aria-pressed={todas}>{todas ? 'Solo con piezas' : `Ver las ${vacias} estaciones sin piezas`}</button>
      </p>
    )}
    {tip.el}
    </>
  );
}

export interface RouteStop { station: string; n: number; tone: UnitTone; urgent: number }
/** Una estación de la línea; `rep`: su reparación (R_…), que se dibuja debajo. */
export interface RouteNode extends RouteStop { rep?: RouteStop }
/** Encabezado que abarca estaciones seguidas (Process Stage o Board): índices `from`–`to` incluidos. */
export interface RouteBand { label: string; from: number; to: number }

/** Mapa de ruta en pasos: una tarjeta por estación en el orden de la ruta, agrupadas por etapa · board, que se acomodan a lo ancho
 * (sin scroll ni líneas cruzadas). La reparación (R_…) va como chip «↩ n» en su tarjeta y dice a qué paso vuelve (`retornos`);
 * `saltos` se marcan como «↷ paso». `retornos` y `saltos` son pares de índices de `nodes` ([reparación de i, estación j] y [desde, hasta]). */
export function RouteMap({ title, nodes, bands = [], retornos = [], saltos = [], onPick }: {
  title: string; nodes: RouteNode[]; bands?: RouteBand[][]; retornos?: [number, number][]; saltos?: [number, number][]; onPick?: (station: string) => void;
}) {
  const desc = (s: RouteStop, rep: boolean) => `${s.station}${rep ? ' (reparación)' : ''}: ${s.n} piezas${s.urgent ? `, ${s.urgent} urgentes` : ''}${s.n && onPick ? '. Ver seriales' : ''}`;
  // dónde se acumula: las 3 paradas con más piezas (llevan a su tarjeta y abren sus seriales)
  const calientes = nodes.flatMap((s, i) => [{ s, i }, ...(s.rep ? [{ s: s.rep, i }] : [])]).filter((x) => x.s.n).sort((a, b) => b.s.n - a.s.n).slice(0, 3);
  const caja = useRef<HTMLDivElement>(null);
  const ir = (i: number, st: string) => { caja.current?.querySelectorAll('.yc-route-card')[i]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); onPick?.(st); };
  // grupos de pasos seguidos con la misma etapa · board (las bandas)
  const lugar = (i: number) => [...new Set(bands.map((row) => row.find((b) => i >= b.from && i <= b.to)?.label).filter(Boolean))].join(' · '); // «SWB SA · SWB SA» → «SWB SA»
  const grupos: { label: string; is: number[] }[] = [];
  nodes.forEach((_, i) => { const l = lugar(i), g = grupos.at(-1); if (g && g.label === l) g.is.push(i); else grupos.push({ label: l, is: [i] }); });
  return (
    <div className="yc-route-wrap">
      {calientes.length > 0 && (
        <p className="yc-route-hot"><span>Dónde se acumula</span>
          {calientes.map(({ s, i }) => <button key={s.station} type="button" onClick={() => ir(i, s.station)} aria-label={`${s.station}: ${s.n} piezas${s.urgent ? `, ${s.urgent} urgentes` : ''}. Ir a la estación y ver seriales`}><UnitIcon tone={s.tone} n={s.n} urgent={s.urgent > 0} label="" />{s.station}</button>)}
        </p>
      )}
      <div className="yc-route" role="group" aria-label={title} ref={caja}>
        <div className="yc-route-groups">
          {grupos.map((g) => (
            <section key={g.is[0]} className="yc-route-group">
              {g.label && <h4 title={g.label}>{g.label}</h4>}
              <ol>
                {g.is.map((i) => {
                  const s = nodes[i], vuelve = retornos.filter(([r]) => r === i).map(([, j]) => j + 1), salta = saltos.filter(([a]) => a === i).map(([, b]) => b + 1);
                  return (
                    <li key={s.station} className={`yc-route-card is-${s.n ? s.tone : 'idle'}${s.n || s.rep?.n ? '' : ' is-empty'}`}>
                      <span className="yc-route-i">{i + 1}</span>
                      <UnitIcon tone={s.n ? s.tone : 'idle'} n={s.n} urgent={s.urgent > 0} label={desc(s, false)} onClick={s.n && onPick ? () => onPick(s.station) : undefined} />
                      <span className="yc-route-name" title={s.station}>{s.station}</span>
                      {(s.rep || salta.length > 0) && <span className="yc-route-extra">
                        {/* la R_ se ve aunque esté vacía (vista previa de Rutas); con urgentes, en rojo lleno */}
                        {s.rep && <button type="button" className={`yc-route-rep${s.rep.n ? '' : ' is-empty'}${s.rep.urgent ? ' is-urgent' : ''}`} disabled={!onPick || !s.rep.n} onClick={() => onPick?.(s.rep!.station)} aria-label={desc(s.rep, true)} title={`${s.rep.station}${s.rep.urgent ? ` · ${s.rep.urgent} urgentes` : ''}${vuelve.length ? ` · vuelve al paso ${vuelve.join(', ')}` : ''}`}>↩ {s.rep.n.toLocaleString('es-MX')}{vuelve.length > 0 && <small>→{vuelve.join(', ')}</small>}</button>}
                        {salta.length > 0 && <small title={`Puede saltar al paso ${salta.join(', ')}`}>↷ {salta.join(', ')}</small>}
                      </span>}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
