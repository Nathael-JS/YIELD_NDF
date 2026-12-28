// Flujo por estación de la página Piezas: una sola tabla. La línea de tiempo cambia la columna «Tiempo en la estación» (barra por criticidad)
// por una columna por rango, con mapa de calor. El reporte HTML usa `FlowTable` (wipParts.tsx), que no necesita JavaScript.
import { Fragment, useMemo, useState } from 'react';
import { Badge } from '../../components/ui.tsx';
import { atasco, nivel, RANGOS, urgente, type Pieza } from '../../lib/wip.ts';
import { pctText } from '../../lib/tcqs.ts';
import { dur, Hours, n, NOMBRE, TONE, UnitTable, type St } from './wipParts.tsx';

const MAX_UNITS = 100; // piezas por estación a la vista (las más antiguas primero)
/** Las cuatro criticidades de planta, sin traslaparse: suman las piezas de la estación. */
const NIVELES = [
  { k: 'ok', corto: '< 2 h', largo: 'menos de 2 h', es: (h: number) => nivel(h) === 'ok' }, { k: 'warn', corto: '2–20 h', largo: 'de 2 a 20 h', es: (h: number) => nivel(h) === 'warn' },
  { k: 'bad', corto: '20–100 h', largo: 'de 20 a 100 h', es: (h: number) => nivel(h) === 'bad' && !urgente(h) }, { k: 'urg', corto: '> 100 h, urgente', largo: 'más de 100 h', es: urgente },
] as const;
const Muestra = ({ k }: { k: string }) => <span className="app-db-acum-bar" aria-hidden><i className={`is-${k}`} /></span>;
export const LeyendaTiempo = () => <ul className="app-wip-ley app-fp-ley" aria-label="Color por tiempo en la estación">{NIVELES.map((x) => <li key={x.k}><Muestra k={x.k} /><span>{x.corto}</span></li>)}</ul>;

const enRango = (ps: Pieza[], i: number) => ps.filter((p) => p.hours >= (i ? RANGOS[i - 1][1] : 0) && p.hours < RANGOS[i][1]);
/** Color del rango por su límite de arriba (el mismo semáforo). */
const tono = (i: number) => nivel(Math.min(RANGOS[i][1], 1e6) - 1e-9);
type Ver = (titulo: string, ps: Pieza[]) => void;

/** La proporción en una barra y cada conteo como botón; la barra sola no se lee sin color. */
function Tiempo({ nombre, ps, onVer }: { nombre: string; ps: Pieza[]; onVer: Ver }) {
  const xs = NIVELES.map((x) => ({ ...x, ps: ps.filter((p) => x.es(p.hours)) })).filter((x) => x.ps.length);
  return (
    <div className="app-fp-t">
      <span className="app-db-acum-bar" aria-hidden>{xs.map((x) => <i key={x.k} className={`is-${x.k}`} style={{ flexGrow: x.ps.length }} />)}</span>
      <span>{xs.map((x) => <button key={x.k} type="button" className="app-fp-n" aria-label={`${nombre}: ${n(x.ps.length)} piezas, ${x.largo}. Ver seriales`} onClick={() => onVer(`${nombre} · ${x.largo}`, x.ps)}><Muestra k={x.k} />{n(x.ps.length)}</button>)}</span>
    </div>
  );
}

type Orden = { k: string; asc: boolean } | undefined;
/** `base`: las piezas sin los filtros de las tarjetas, para que la estación resaltada no cambie al aislar bloqueadas o urgentes. */
export default function FlujoPiezas({ st, base, tl, open, onOpen, onVer, onBloqueadas }: {
  st: St[]; base: Pieza[]; tl: boolean; open?: string; onOpen: (s: string | undefined) => void; onVer: Ver; onBloqueadas: (s: St) => void;
}) {
  const [orden, setOrden] = useState<Orden>(), conFpy = st.some((s) => Number.isFinite(s.fpy)), peor = useMemo(() => atasco(base), [base]);
  const filas = useMemo(() => st.map((s) => ({ s, rangos: RANGOS.map((_, i) => enRango(s.piezas, i)) })), [st]);
  const todas = st.flatMap((s) => s.piezas), pie = RANGOS.map((_, i) => enRango(todas, i)), mayor = Math.max(1, ...filas.flatMap((f) => f.rangos.map((r) => r.length))), mayorPie = Math.max(1, ...pie.map((r) => r.length));
  const valor = (f: (typeof filas)[number], k: string) => (k === 'n' ? f.s.n : k === 'max' ? f.s.max : k === 'fpy' ? (Number.isFinite(f.s.fpy) ? f.s.fpy : -1) : f.rangos[+k]?.length ?? 0);
  const orden1 = orden && !(orden.k === 'fpy' && !conFpy) && !(!tl && /^\d$/.test(orden.k)) ? orden : undefined; // la columna ordenada ya no está a la vista
  const vis = orden1 ? [...filas].sort((a, b) => (valor(a, orden1.k) - valor(b, orden1.k)) * (orden1.asc ? 1 : -1)) : filas;
  // mayor a menor → menor a mayor → orden del flujo
  const th = (k: string, texto: string, clase = 'num') => (
    <th scope="col" className={clase} aria-sort={orden1?.k === k ? (orden1.asc ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="app-fp-o" onClick={() => setOrden(orden1?.k !== k ? { k, asc: false } : orden1.asc ? undefined : { k, asc: true })}><span>{texto}</span><i aria-hidden>{orden1?.k === k ? (orden1.asc ? '▲' : '▼') : '↕'}</i></button>
    </th>);
  const calor = (xs: Pieza[], i: number, max: number, nombre: string) => (
    <td key={i} className={`app-fp-c is-${tono(i)}`} style={xs.length ? { '--k': `${Math.round(8 + 37 * Math.sqrt(xs.length / max))}%` } as React.CSSProperties : undefined}>
      {xs.length > 0 && <button type="button" aria-label={`${nombre} · ${RANGOS[i][0]}: ${n(xs.length)} piezas. Ver seriales`} onClick={() => onVer(`${nombre} · ${RANGOS[i][0]}`, xs)}>{n(xs.length)}</button>}
    </td>);
  const cols = 4 + (tl ? RANGOS.length : 1) + (conFpy ? 1 : 0);
  return (
    <div className="yc-table-wrap" id="wip-tabla" tabIndex={0} role="region" aria-label="Tabla de flujo por estación">
      <table className="yc-table app-fp">
        <thead><tr>
          <th scope="col">Estación</th>{th('n', 'Piezas')}
          {tl ? RANGOS.map(([l], i) => <Fragment key={l}>{th(String(i), l, `app-fp-h is-${tono(i)}`)}</Fragment>) : <th scope="col">Tiempo en la estación</th>}
          {th('max', 'Más antigua')}{conFpy && th('fpy', 'FPY')}<th scope="col"><span className="yc-sr-only">Piezas de la estación</span></th>
        </tr></thead>
        <tbody>
          {vis.map(({ s, rangos }, i) => (
            <Fragment key={s.id}>
              {!orden1 && s.section !== vis[i - 1]?.s.section && <tr className="app-wip-sec"><th colSpan={cols} scope="colgroup">{s.section}</th></tr>}
              <tr className={[s.id === open && 'is-focus', peor?.station === s.name && 'is-peor'].filter(Boolean).join(' ') || undefined}>
                <td><div className="app-wip-name">
                  <span className="code">{s.name}</span>{orden1 && s.section && <small className="app-muted">{s.section}</small>}
                  {s.estado !== 'Línea' && <Badge tone={TONE[s.estado]}>{NOMBRE[s.estado]}</Badge>}
                  {peor?.station === s.name && <Badge tone="bad" title={peor.cuello ? 'Junta más del 25 % de la línea y espera más de 8 h en promedio' : 'La estación de la línea que suma más horas de espera entre todas sus piezas'}>{peor.cuello ? 'Cuello de botella' : 'Mayor espera acumulada'}</Badge>}
                  {s.cuello && <Badge tone="warn" title="FPY bajo la meta y 10 o más piezas esperando">FPY bajo la meta</Badge>}
                  {s.blocked > 0 && <button type="button" className="app-fp-b" title="Ver solo las bloqueadas" onClick={() => onBloqueadas(s)}>{`${n(s.blocked)} ${s.blocked === 1 ? 'bloqueada' : 'bloqueadas'}`}</button>}
                </div></td>
                <td className="num">{n(s.n)}</td>
                {tl ? rangos.map((xs, k) => calor(xs, k, mayor, s.name)) : <td><Tiempo nombre={s.name} ps={s.piezas} onVer={onVer} /></td>}
                <td className="num"><Hours h={s.max} /></td>
                {conFpy && <td className="num">{Number.isFinite(s.fpy) ? `${pctText(s.fpy)} %` : <span className="app-muted">Sin datos</span>}</td>}
                <td><button type="button" className="yc-btn yc-btn-quiet" aria-expanded={s.id === open} aria-label={`${s.id === open ? 'Ocultar' : 'Ver piezas'} · ${s.name}`} onClick={() => onOpen(s.id === open ? undefined : s.id)}>{s.id === open ? 'Ocultar' : 'Ver piezas'}</button></td>
              </tr>
              {s.id === open && <tr className="app-wip-units"><td colSpan={cols}>
                <UnitTable ps={s.piezas.slice(0, MAX_UNITS)} />
                {s.n > MAX_UNITS && <p className="app-muted">{`Se muestran las ${MAX_UNITS} más antiguas de ${n(s.n)}; filtra por orden o serial para ver otras.`}</p>}
              </td></tr>}
            </Fragment>
          ))}
        </tbody>
        <tfoot><tr>
          <th scope="row">Total</th><td className="num">{n(todas.length)}</td>
          {tl ? pie.map((xs, k) => calor(xs, k, mayorPie, 'Total')) : <td><Tiempo nombre="Total" ps={todas} onVer={onVer} /></td>}
          <td className="num"><Hours h={Math.max(...st.map((s) => s.max))} /></td>{conFpy && <td />}<td />
        </tr></tfoot>
      </table>
    </div>
  );
}
/** «25 d 16 h en ICT»: la pieza que más lleva. */
export const masVieja = (ps: Pieza[]) => { const p = ps.reduce((a, b) => (b.hours > a.hours ? b : a)); return `${dur(p.hours)} en ${p.station}`; };
