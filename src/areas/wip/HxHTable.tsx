// Hora por hora · Reproducir: la tabla estación × hora como línea de tiempo. Las horas que ya pasaron llevan mapa de calor, la hora en curso
// se llena contando y las que siguen se ven tenues. Todo se anima con CSS (transform y opacity); los datos llegan ya listos de `useHoras`.
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Segmented, useCuenta } from '../../components/ui.tsx';
import { reproducir } from '../../lib/wip.ts';
import { Icon } from '../../pages/Layout.tsx';
import type { FilaRepro } from './Reproducir.tsx';
import { n } from './wipParts.tsx';

type Mov = { e: number; s: number } | undefined;
type Hora = { v?: number; est: boolean };
const VEL = [{ value: '1', label: '1×' }, { value: '2', label: '2×' }, { value: '4', label: '4×' }];
const PASO = 1800; // ms por hora a 1×
const hora = (c: string) => `${c.slice(11, 13)}:00`;

const Cuenta = ({ v, desde }: { v: number; desde: number }) => <>{n(useCuenta(v, 600, desde))}</>;

/** Una celda. Solo recibe valores simples: al avanzar una hora solo se vuelven a dibujar la que termina y la que empieza. */
const HeatmapCell = memo(function HeatmapCell({ v, desde, est, calor, cuando, anima }: { v?: number; desde: number; est: boolean; calor: number; cuando: 'ya' | 'ahora' | 'aun'; anima: boolean }) {
  return (
    <td className={`num app-hx-c is-${cuando}${est ? ' is-est' : ''}${v ? '' : ' is-nada'}${anima ? ' is-anima' : ''}`} style={{ '--hh': calor } as CSSProperties}>
      <span>{v === undefined ? '·' : anima ? <Cuenta v={v} desde={desde} /> : n(v)}</span>
    </td>
  );
});

const HxHRow = memo(function HxHRow({ station, r, movs, tope, paso, cuando }: { station: string; r: Hora[]; movs: Mov[]; tope: number; paso: number; cuando: string }) {
  // solo las filas a la vista se animan: con cientos, las demás cambian de golpe sin que se note
  const fila = useRef<HTMLTableRowElement>(null), vista = useRef(false);
  useEffect(() => { const o = new IntersectionObserver((e) => { vista.current = e.at(-1)!.isIntersecting; }); o.observe(fila.current!); return () => o.disconnect(); }, []);
  // calor: raíz de la proporción; con la proporción tal cual, junto a una estación de miles las de decenas se quedan sin color
  const m = movs[paso], van = movs.slice(0, paso + 1), suma = (k: 'e' | 's') => van.reduce((t, x) => t + (x?.[k] ?? 0), 0);
  return (
    <tr ref={fila}>
      <th scope="row" className="code">{station}
        <span className="app-hx-tip">{`Hasta las ${cuando}: entraron ${n(suma('e'))}, salieron ${n(suma('s'))}`}</span></th>
      {r.map((x, i) => <HeatmapCell key={i} v={x.v} desde={r[i - 1]?.v ?? 0} est={x.est} calor={Math.sqrt((x.v ?? 0) / tope)} cuando={i < paso ? 'ya' : i === paso ? 'ahora' : 'aun'} anima={i === paso && vista.current} />)}
      <td className="num app-hh-mv-c"><span className="app-hh-mv">{m?.e ? <span className="is-in">↘{n(m.e)}</span> : null}{m?.s ? <span className="is-out">↗{n(m.s)}</span> : null}</span></td>
    </tr>
  );
});

/** Banda de la hora en curso y línea que la cruza. La línea es el reloj: al terminar (`onFin`) empieza la hora siguiente, así que
 * la pausa la detiene donde va y seguir continúa desde ahí. Con «reducir movimiento» la línea no se desliza, pero marca el mismo tiempo. */
function Playhead({ paso, ultima, play, ms, onFin }: { paso: number; ultima: number; play: boolean; ms: number; onFin: () => void }) {
  return (
    <div className={`app-hx-cabezal${play ? ' is-play' : ''}`} style={{ '--paso': paso, '--ms': `${ms}ms` } as CSSProperties} aria-hidden>
      {/* `ultima` en la key: si llegan horas nuevas, la línea que ya terminó vuelve a correr */}
      <i /><b key={`${paso}|${ultima}`} onAnimationEnd={onFin} />
    </div>
  );
}

function PlaybackControls({ cols, primera, ultima, i, play, vel, onPlay, onPaso, onVel }: {
  cols: string[]; primera: number; ultima: number; i: number; play: boolean; vel: string; onPlay: () => void; onPaso: (i: number) => void; onVel: (v: string) => void;
}) {
  const fin = !play && i >= ultima;
  return (
    <div className="app-rp-ctrl app-hx-ctrl">
      <Button variant="primary" onClick={onPlay} disabled={primera === ultima}>
        <Icon d={play ? 'M8 5v14M16 5v14' : fin ? 'M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5' : 'M7 4l13 8-13 8z'} />{play ? 'Pausa' : fin ? 'Repetir' : 'Reproducir'}</Button>
      <div className="app-hx-linea">
        <input type="range" aria-label="Hora" min={primera} max={ultima} value={i} disabled={primera === ultima} onChange={(e) => onPaso(Number(e.target.value))} aria-valuetext={hora(cols[i])}
          style={{ '--p': `${((i - primera) / Math.max(1, ultima - primera)) * 100}%` } as CSSProperties} />
        <ol aria-hidden>{cols.slice(primera, ultima + 1).map((c, j) => <li key={c} className={j + primera === i ? 'is-ahora' : undefined}>{c.slice(11, 13)}</li>)}</ol>
      </div>
      <Segmented label="Velocidad" value={vel} onChange={onVel} options={VEL} />
    </div>
  );
}

/** `grupos` y `mov` deben ser constantes entre dibujos (useMemo): si no, todas las filas se rehacen en cada paso.
 * shortcut: sin virtualizar; medido fluido con 400 filas × 8 horas, con miles agregar @tanstack/react-virtual. */
export default function HxHTable({ grupos, cols, mov, onPaso }: { grupos: { titulo: string; filas: FilaRepro[] }[]; cols: string[]; mov: (k: string, hora: string) => Mov; onPaso?: (i: number) => void }) {
  const [elegido, setPaso] = useState(0), [play, setPlay] = useState(false), [vel, setVel] = useState('1'), caja = useRef<HTMLDivElement>(null);
  const { datos, con, tope, primera, ultima, total, movs, estimadas } = useMemo(() => {
    const datos = grupos.map((g) => ({ titulo: g.titulo, filas: g.filas.map((x) => { const movs = cols.map((c) => mov(x.k, c)); return { station: x.station, movs, r: reproducir(x.serie, movs) }; }) }));
    const filas = datos.flatMap((g) => g.filas), con = cols.map((_, i) => filas.some((x) => x.r[i].v !== undefined)), primera = Math.max(0, con.indexOf(true));
    const porHora = <T,>(f: (x: (typeof filas)[number], i: number) => T, q: (t: T) => number) => cols.map((_, i) => filas.reduce((t, x) => t + q(f(x, i)), 0));
    return { datos, con, primera, ultima: Math.max(primera, con.lastIndexOf(true)), tope: filas.reduce((t, x) => x.r.reduce((a, y) => Math.max(a, y.v ?? 0), t), 1),
      total: porHora((x, i) => x.r[i].v, (v) => v ?? 0), movs: porHora((x, i) => x.movs[i], (m) => m?.e ?? 0), estimadas: porHora((x, i) => x.r[i].est, Number) };
  }, [grupos, mov, cols.join()]);
  const i = Math.min(Math.max(elegido, primera), ultima), h = hora(cols[i]), hasta = (k: number) => movs.slice(0, k + 1).reduce((a, b) => a + b, 0);
  const van = hasta(i), todos = hasta(ultima), pct = todos ? van / todos : 0;
  useEffect(() => { onPaso?.(i); }, [i]); // Producción por hora avanza con la reproducción
  // celular o 24 horas: la tabla se desliza para que la hora en curso quede a la vista
  useEffect(() => { const c = caja.current!, t = c.querySelectorAll('thead th'); if (c.scrollWidth > c.clientWidth) c.scrollTo({ left: (t[i + 1] as HTMLElement).offsetLeft - (t[0] as HTMLElement).offsetWidth * 1.3 }); }, [i]);
  return (
    <div className="app-hx">
      <div className="app-hx-avance">
        <p role="status"><b className="app-mono">{h}</b> · {con[i] ? <>en proceso <b className="app-mono"><Cuenta v={total[i]} desde={total[i]} /></b></> : 'Sin WIP cargado en esta hora'}{estimadas[i] > 0 && <> <Badge tone="warn">Estimado</Badge></>}</p>
        <p className="app-muted">{todos ? <><b className="app-mono">{n(van)}</b> {`de ${n(todos)} movimientos · ${Math.round(pct * 100)} %`}</> : 'Sin movimientos guardados en estas horas'}</p>
        <div role="progressbar" aria-label="Avance de los movimientos" aria-valuenow={Math.round(pct * 100)}><i style={{ transform: `scaleX(${pct})` }} /></div>
      </div>
      <PlaybackControls {...{ cols, primera, ultima, i, play, vel }} onVel={setVel} onPaso={(p) => { setPlay(false); setPaso(p); }}
        onPlay={() => { if (!play && i >= ultima) setPaso(primera); setPlay(!play); }} />
      <div className="yc-table-wrap app-hx-caja" ref={caja} tabIndex={0} role="region" aria-label="Piezas por estación y hora">
        <div style={{ '--n': cols.length } as CSSProperties}>
          <Playhead paso={i} ultima={ultima} play={play} ms={PASO / Number(vel)} onFin={() => (i >= ultima ? setPlay(false) : setPaso(i + 1))} />
          <table className="yc-table">
            <thead><tr><th scope="col">Estación</th>{cols.map((c, j) => <th key={c} scope="col" className={`num${j === i ? ' is-ahora' : ''}`} aria-current={j === i ? 'time' : undefined}>{hora(c)}</th>)}<th scope="col" className="num" title="Piezas que entraron (↘) y salieron (↗) en la hora en curso">Entró / salió</th></tr></thead>
            {datos.map((g) => (
              <tbody key={g.titulo}>
                <tr className="app-wip-sec"><th colSpan={cols.length + 2} scope="rowgroup"><span>{g.titulo} · {g.filas.length} {g.filas.length === 1 ? 'estación' : 'estaciones'}</span></th></tr>
                {g.filas.map((x) => <HxHRow key={x.station} station={x.station} r={x.r} movs={x.movs} tope={tope} paso={i} cuando={h} />)}
              </tbody>
            ))}
          </table>
        </div>
      </div>
      {/* debajo de la tabla: así no la empuja cuando aparece a media reproducción */}
      {estimadas[i] > 0 && (
        <div className="app-rp-alerta" role="alert">
          <b>{`${h}: estimación, no un cambio real`}</b>
          <span>{`No hay un WIP cargado en esta hora. Las cifras naranjas (${estimadas[i]} ${estimadas[i] === 1 ? 'estación' : 'estaciones'}) son el corte anterior más los movimientos guardados (HxH). Carga el WIP de esta hora para ver el cambio real.`}</span>
          <Link className="yc-btn yc-btn-secondary" to="/wip/carga">{`Cargar el WIP de las ${h}`}</Link>
        </div>
      )}
      <p className="app-muted">Piezas en cada estación al corte de cada hora; más color, más piezas. Tenue: las horas que la reproducción aún no alcanza. Naranja: estimación, sin WIP en esa hora. Pasa el cursor por una estación para ver cuántas entraron y salieron.</p>
    </div>
  );
}
