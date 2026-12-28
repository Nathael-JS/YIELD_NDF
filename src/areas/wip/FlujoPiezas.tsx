// Tabla maestra de Flujo y acumulación: por estación, lo que hay ahora y cómo se movió en el turno. `detalle` cambia la columna «Tiempo en la
// estación» por una columna por rango de antigüedad o por hora. El reporte HTML usa `FlowTable` (wipParts.tsx), que no necesita JavaScript.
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
export type Detalle = 'resumen' | 'antiguedad' | 'horas';
/** El flujo del turno: `cols`, solo las horas que ya pasaron; `serie` y `mov`, por fila (`St.id`); sin cortes guardados no hay (`undefined`). */
export interface FlujoHoras { cols: string[]; serie: (id: string) => { v?: number }[]; mov: (id: string, hora: string) => { e: number; s: number } | undefined; claves: string[]; total: { v?: number }[]; avance: number; desf: Set<string> }
type Ver = (titulo: string, ps: Pieza[]) => void;

const partes = (ps: Pieza[]) => NIVELES.map((x) => ({ ...x, ps: ps.filter((p) => x.es(p.hours)) })).filter((x) => x.ps.length);
const Barra = ({ ps }: { ps: Pieza[] }) => <span className="app-db-acum-bar" aria-hidden>{partes(ps).map((x) => <i key={x.k} className={`is-${x.k}`} style={{ flexGrow: x.ps.length }} />)}</span>;
/** ↘ entraron · ↗ salieron, y la diferencia (lo que se acumuló o se liberó). */
const Movio = ({ e, s, neto }: { e: number; s: number; neto?: boolean }) => !e && !s ? <span className="app-muted">0</span> : (
  <span className="app-fp-mv" title={`Entraron ${n(e)}, salieron ${n(s)}`}>
    <span aria-hidden>{e > 0 && <span className="is-in">↘{n(e)}</span>} {s > 0 && <span className="is-out">↗{n(s)}</span>} {neto && <b>{e > s ? `+${n(e - s)}` : e < s ? `−${n(s - e)}` : '='}</b>}</span>
    <span className="yc-sr-only">{`Entraron ${n(e)}, salieron ${n(s)}`}</span>
  </span>
);

/** La proporción en una barra y cada conteo como botón; la barra sola no se lee sin color. */
function Tiempo({ nombre, ps, onVer }: { nombre: string; ps: Pieza[]; onVer: Ver }) {
  return (
    <div className="app-fp-t">
      <Barra ps={ps} />
      <span>{partes(ps).map((x) => <button key={x.k} type="button" className="app-fp-n" aria-label={`${nombre}: ${n(x.ps.length)} piezas, ${x.largo}. Ver seriales`} onClick={() => onVer(`${nombre} · ${x.largo}`, x.ps)}><Muestra k={x.k} />{n(x.ps.length)}</button>)}</span>
    </div>
  );
}

type Orden = { k: string; asc: boolean } | undefined;
/** `base`: las piezas sin los filtros de las tarjetas, para que la estación resaltada no cambie al aislar bloqueadas o urgentes. */
export default function FlujoPiezas({ st, base, detalle, flujo, open, onOpen, onVer, onBloqueadas }: {
  st: St[]; base: Pieza[]; detalle: Detalle; flujo?: FlujoHoras; open?: string; onOpen: (s: string | undefined) => void; onVer: Ver; onBloqueadas: (s: St) => void;
}) {
  const [orden, setOrden] = useState<Orden>(), [cerrados, setCerrados] = useState<string[]>([]), conFpy = st.some((s) => Number.isFinite(s.fpy)), peor = useMemo(() => atasco(base), [base]);
  const tl = detalle === 'antiguedad', horas = detalle === 'horas' ? flujo?.cols ?? [] : [];
  const suma = (ids: string[]) => ids.reduce((t, id) => { for (const c of flujo?.cols ?? []) { const m = flujo!.mov(id, c); t.e += m?.e ?? 0; t.s += m?.s ?? 0; } return t; }, { e: 0, s: 0 });
  const filas = st.map((s) => ({ s, rangos: RANGOS.map((_, i) => enRango(s.piezas, i)), serie: flujo?.serie(s.id) ?? [], mv: suma([s.id]) }));
  const todas = st.flatMap((s) => s.piezas), pie = RANGOS.map((_, i) => enRango(todas, i)), mayor = Math.max(1, ...filas.flatMap((f) => f.rangos.map((r) => r.length))), mayorPie = Math.max(1, ...pie.map((r) => r.length));
  const topeH = Math.max(1, ...filas.flatMap((f) => f.serie.map((x) => x.v ?? 0)));
  const valor = (f: (typeof filas)[number], k: string) => (k === 'n' ? f.s.n : k === 'max' ? f.s.max : k === 'bloq' ? f.s.blocked : k === 'flujo' ? f.mv.e - f.mv.s : k === 'fpy' ? (Number.isFinite(f.s.fpy) ? f.s.fpy : -1) : f.rangos[+k]?.length ?? 0);
  const orden1 = orden && !(orden.k === 'fpy' && !conFpy) && !(orden.k === 'flujo' && !flujo) && !(!tl && /^\d$/.test(orden.k)) ? orden : undefined; // la columna ordenada ya no está a la vista
  const vis = orden1 ? [...filas].sort((a, b) => (valor(a, orden1.k) - valor(b, orden1.k)) * (orden1.asc ? 1 : -1)) : filas;
  // mayor a menor → menor a mayor → orden del flujo
  const th = (k: string, texto: string, clase = 'num', title?: string) => (
    <th scope="col" className={clase} title={title} aria-sort={orden1?.k === k ? (orden1.asc ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="app-fp-o" onClick={() => setOrden(orden1?.k !== k ? { k, asc: false } : orden1.asc ? undefined : { k, asc: true })}><span>{texto}</span><i aria-hidden>{orden1?.k === k ? (orden1.asc ? '▲' : '▼') : '↕'}</i></button>
    </th>);
  const calor = (xs: Pieza[], i: number, max: number, nombre: string) => (
    <td key={i} className={`app-fp-c is-${tono(i)}`} style={xs.length ? { '--k': `${Math.round(8 + 37 * Math.sqrt(xs.length / max))}%` } as React.CSSProperties : undefined}>
      {xs.length > 0 && <button type="button" aria-label={`${nombre} · ${RANGOS[i][0]}: ${n(xs.length)} piezas. Ver seriales`} onClick={() => onVer(`${nombre} · ${RANGOS[i][0]}`, xs)}>{n(xs.length)}</button>}
    </td>);
  // hora con corte: sus piezas (0 incluido); sin corte, rayada
  const celdaHora = (c: string, v: number | undefined, m?: { e: number; s: number }) => (
    <td key={c} className={`num app-fp-hh${v === undefined ? ' is-sin' : ''}`} style={v ? { '--hh': `${Math.round((v / topeH) * 40)}%` } as React.CSSProperties : undefined}>
      {v === undefined ? <span className="yc-sr-only">sin corte</span> : n(v)}{m && (m.e > 0 || m.s > 0) && <Movio {...m} />}
    </td>);
  const cols = 5 + (tl ? RANGOS.length : horas.length || 1) + (flujo ? 1 : 0) + (conFpy ? 1 : 0);
  const alternar = (g: string) => setCerrados(cerrados.includes(g) ? cerrados.filter((x) => x !== g) : [...cerrados, g]);
  const sin = !base.length ? <span className="app-muted">—</span> : undefined; // sin el detalle de sus piezas no se sabe cuántas ni desde cuándo
  const piezas = (ps: Pieza[]) => <td className="num">{sin ?? <>{n(ps.length)}{detalle !== 'resumen' && <Barra ps={ps} />}</>}</td>;
  /** Totales de un grupo (etapa · board), en su encabezado. */
  const grupo = (g: string) => {
    const fs = filas.filter((f) => f.s.section === g), ps = fs.flatMap((f) => f.s.piezas), ab = !cerrados.includes(g), bloq = ps.filter((p) => p.blocked).length;
    return (
      <tr className="app-wip-sec app-fp-g-t">
        <th scope="rowgroup"><button type="button" className="app-hh-grupo" aria-expanded={ab} onClick={() => alternar(g)}><span aria-hidden>{ab ? '▾' : '▸'}</span> <span>{g || 'Sin sección'}</span> <small>{`${n(fs.length)} ${fs.length === 1 ? 'estación' : 'estaciones'}`}</small></button></th>
        {piezas(ps)}
        {tl ? RANGOS.map(([l], i) => <td key={l} className="app-fp-c">{n(fs.reduce((t, f) => t + f.rangos[i].length, 0))}</td>)
          : horas.length ? horas.map((c, i) => <td key={c} className="num">{fs[0].serie[i]?.v === undefined ? '' : n(fs.reduce((t, f) => t + (f.serie[i]?.v ?? 0), 0))}</td>) : <td><Barra ps={ps} /></td>}
        <td className="num">{ps.length > 0 && <Hours h={Math.max(...fs.map((f) => f.s.max))} />}</td><td className="num">{bloq > 0 && n(bloq)}</td>
        {flujo && <td className="num"><Movio {...suma(flujo.claves.filter((k) => k.startsWith(`${g}|`)))} neto /></td>}{conFpy && <td />}<td />
      </tr>
    );
  };
  return (
    <div className="yc-table-wrap" id="wip-tabla" tabIndex={0} role="region" aria-label="Tabla de flujo por estación">
      <table className="yc-table app-fp">
        <thead><tr>
          <th scope="col">Estación</th>{th('n', 'Piezas ahora')}
          {tl ? RANGOS.map(([l], i) => <Fragment key={l}>{th(String(i), l, `app-fp-h is-${tono(i)}`)}</Fragment>)
            : horas.length ? horas.map((c) => <th key={c} scope="col" className="num" title={flujo!.desf.has(c) ? 'Corte desfasado: cargado fuera de orden, no corresponde al HxH actual' : `${c.slice(11, 13)}:00 a ${c.slice(11, 13)}:59`}>{`${flujo!.desf.has(c) ? '⚠ ' : ''}${c.slice(11, 13)}:00`}</th>) : <th scope="col">Tiempo en la estación</th>}
          {th('max', 'Más antigua')}{th('bloq', 'Bloqueadas')}{flujo && th('flujo', 'Flujo del turno', 'num', '↘ entraron · ↗ salieron en las horas elegidas; al final, la diferencia')}{conFpy && th('fpy', 'FPY')}<th scope="col"><span className="yc-sr-only">Piezas de la estación</span></th>
        </tr></thead>
        <tbody>
          {vis.map(({ s, rangos, serie, mv }, i) => (
            <Fragment key={s.id}>
              {!orden1 && s.section !== vis[i - 1]?.s.section && grupo(s.section)}
              {(orden1 || !cerrados.includes(s.section)) && <tr className={[s.id === open && 'is-focus', peor?.station === s.name && 'is-peor'].filter(Boolean).join(' ') || undefined}>
                <td><div className="app-wip-name">
                  <span className="code">{s.name}</span>{orden1 && s.section && <small className="app-muted">{s.section}</small>}
                  {s.estado !== 'Línea' && <Badge tone={TONE[s.estado]}>{NOMBRE[s.estado]}</Badge>}
                  {peor?.station === s.name && <Badge tone="bad" title={peor.cuello ? 'Junta más del 25 % de la línea y espera más de 8 h en promedio' : 'La estación de la línea que suma más horas de espera entre todas sus piezas'}>{peor.cuello ? 'Cuello de botella' : 'Mayor espera acumulada'}</Badge>}
                  {s.cuello && <Badge tone="warn" title="FPY bajo la meta y 10 o más piezas esperando">FPY bajo la meta</Badge>}
                </div></td>
                {piezas(s.piezas)}
                {tl ? rangos.map((xs, k) => calor(xs, k, mayor, s.name)) : horas.length ? horas.map((c, k) => celdaHora(c, serie[k]?.v, flujo!.mov(s.id, c))) : <td><Tiempo nombre={s.name} ps={s.piezas} onVer={onVer} /></td>}
                <td className="num">{s.n > 0 && <Hours h={s.max} />}</td>
                <td className="num">{s.blocked > 0 ? <button type="button" className="app-fp-b" title="Ver solo las bloqueadas" aria-label={`${s.name}: ${n(s.blocked)} ${s.blocked === 1 ? 'bloqueada' : 'bloqueadas'}. Ver solo las bloqueadas`} onClick={() => onBloqueadas(s)}>{n(s.blocked)}</button> : sin ?? <span className="app-muted">0</span>}</td>
                {flujo && <td className="num"><Movio {...mv} neto /></td>}
                {conFpy && <td className="num">{Number.isFinite(s.fpy) ? `${pctText(s.fpy)} %` : <span className="app-muted">Sin datos</span>}</td>}
                <td>{s.n > 0 && <button type="button" className="yc-btn yc-btn-quiet" aria-expanded={s.id === open} aria-label={`${s.id === open ? 'Ocultar' : 'Ver piezas'} · ${s.name}`} onClick={() => onOpen(s.id === open ? undefined : s.id)}>{s.id === open ? 'Ocultar' : 'Ver piezas'}</button>}</td>
              </tr>}
              {s.id === open && s.n > 0 && (orden1 || !cerrados.includes(s.section)) && <tr className="app-wip-units"><td colSpan={cols}>
                <UnitTable ps={s.piezas.slice(0, MAX_UNITS)} />
                {s.n > MAX_UNITS && <p className="app-muted">{`Se muestran las ${MAX_UNITS} más antiguas de ${n(s.n)}; filtra por orden o serial para ver otras.`}</p>}
              </td></tr>}
            </Fragment>
          ))}
        </tbody>
        <tfoot><tr>
          <th scope="row">Total</th>{piezas(todas)}
          {tl ? pie.map((xs, k) => calor(xs, k, mayorPie, 'Total')) : horas.length ? horas.map((c, k) => <td key={c} className={`num${flujo!.total[k]?.v === undefined ? ' app-fp-hh is-sin' : ''}`}>{flujo!.total[k]?.v === undefined ? <span className="yc-sr-only">sin corte</span> : n(flujo!.total[k].v!)}</td>) : <td><Tiempo nombre="Total" ps={todas} onVer={onVer} /></td>}
          <td className="num">{todas.length > 0 && <Hours h={Math.max(...st.map((s) => s.max))} />}</td><td className="num">{sin ?? n(todas.filter((p) => p.blocked).length)}</td>
          {flujo && <td className="num" title="Piezas que pasaron de una estación a otra">{`${n(flujo.avance)} avanzaron`}</td>}{conFpy && <td />}<td />
        </tr></tfoot>
      </table>
    </div>
  );
}
/** «25 d 16 h en ICT»: la pieza que más lleva. */
export const masVieja = (ps: Pieza[]) => { const p = ps.reduce((a, b) => (b.hours > a.hours ? b : a)); return `${dur(p.hours)} en ${p.station}`; };
