import { useRef, useState } from 'react';
// Flujo de unidades para piso (sistema de diseño): UnitIcon (ícono de producto con el color del tiempo en la estación, late si hay urgentes)
// y FlowMap (árbol Process Stage → Board → estaciones en el orden de la ruta, con UnitIcon y su conteo). Estilos en yc.css («Flujo de unidades»).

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

export interface FlowStation { station: string; n: number; tone: UnitTone; urgent: number }
export interface FlowBoard { board: string; stations: FlowStation[] }
export interface FlowStage { stage: string; boards: FlowBoard[] }

/** Árbol del flujo: cada etapa es un tronco (número, nombre, estaciones con piezas y total); cada board, una rama con su conteo;
 * cada estación, un chip con su `UnitIcon` que se acomoda a lo ancho, de más a menos piezas. Las etapas, boards y
 * estaciones sin piezas se juntan en una línea al final (su botón las muestra todas, en el orden de la ruta). */
export function FlowMap({ stages, onPick }: { stages: FlowStage[]; onPick?: (stage: string, board: string, station: string) => void }) {
  const suma = (xs: FlowStation[]) => xs.reduce((a, x) => a + x.n, 0);
  const [todas, setTodas] = useState(false);
  const deEtapa = (s: FlowStage) => s.boards.flatMap((b) => b.stations);
  const vacias = stages.flatMap(deEtapa).filter((x) => !x.n).length, etapas0 = stages.filter((s) => !suma(deEtapa(s))).map((s) => s.stage);
  return (
    <>
    <ol className="yc-tree" aria-label="Flujo de unidades por etapa">
      {stages.map((s, i) => {
        const est = deEtapa(s), total = suma(est);
        if (!total && !todas) return null;
        return (
          <li key={s.stage} className={`yc-tree-stage${total ? '' : ' is-empty'}`} aria-label={`${s.stage}: ${total} piezas`}>
            <header>
              <span className="yc-flow-step">{i + 1}</span><h3>{s.stage}</h3>
              <span className="yc-tree-meta">{est.filter((x) => x.n).length} de {est.length} estaciones con piezas</span>
              <b>{total.toLocaleString('es-MX')}</b>
            </header>
            <ul className="yc-tree-boards">
              {s.boards.filter((b) => todas || suma(b.stations)).map((b) => (
                <li key={b.board} className="yc-tree-board">
                  <span className="yc-tree-bname">{b.board || '—'}<small>{suma(b.stations).toLocaleString('es-MX')}</small></span>
                  <ol className="yc-tree-st">{(todas ? b.stations : b.stations.filter((x) => x.n).sort((x, y) => y.n - x.n)).map((st) => (
                    <li key={st.station} className={st.n ? '' : 'is-empty'}>
                      <UnitIcon tone={st.n ? st.tone : 'idle'} n={st.n} urgent={st.urgent > 0}
                        label={`${st.station}: ${st.n} piezas${st.urgent ? `, ${st.urgent} urgentes` : ''}${st.n && onPick ? '. Ver seriales' : ''}`}
                        onClick={st.n && onPick ? () => onPick(s.stage, b.board, st.station) : undefined} />
                      <span className="yc-flow-name">{st.station}</span>
                    </li>
                  ))}
                  </ol>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
    {vacias > 0 && (
      <p className="yc-tree-vacias">
        {!todas && etapas0.length > 0 && <span>{`Etapas sin piezas: ${etapas0.join(', ')}`}</span>}
        <button type="button" className="yc-link" onClick={() => setTodas(!todas)} aria-pressed={todas}>{todas ? 'Solo con piezas' : `Ver las ${vacias} estaciones sin piezas`}</button>
      </p>
    )}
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
