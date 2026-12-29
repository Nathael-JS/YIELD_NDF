// Reproducir en las pantallas de piso (TV): el turno hora por hora, en bucle y sin controles (en la app es HxHTable.tsx). Cada estación
// es una barra con sus piezas; en cada paso cambia al conteo de esa
// hora y los puntos muestran las piezas que entraron (desde la izquierda) y salieron (hacia la derecha) según el HxH.
// Las horas sin corte son una estimación (corte anterior + movimientos): van en naranja y un aviso pide cargar el WIP de esa hora.
import { useEffect, useState } from 'react';
import { Badge, useCuenta } from '../../components/ui.tsx';
import { reproducir } from '../../lib/wip.ts';
import { n } from './wipParts.tsx';

type Mov = { e: number; s: number } | undefined;
export interface FilaRepro { station: string; k: string; serie: { v?: number }[] }
const PASO = 1800; // ms por hora
const puntos = (q: number) => Math.min(6, Math.ceil(q / 5)); // un punto ≈ 5 piezas, máximo 6 por lado

const Num = ({ v }: { v: number }) => <>{n(useCuenta(v, 500))}</>;

/** Vuelve a empezar al llegar al final; `hasta`: después de esa hora
 * (ms) ya no vuelve a empezar y se queda en la última hora. */
export default function Reproducir({ grupos, cols, mov, onPaso, hasta }: { grupos: { titulo: string; filas: FilaRepro[] }[]; cols: string[]; mov: (k: string, hora: string) => Mov; onPaso?: (i: number) => void; hasta?: number }) {
  // vencido el tiempo de repetir, cada recarga de la TV se queda en la última hora (sin otra vuelta)
  const fin = Date.now() >= (hasta ?? Infinity);
  const [paso, setPaso] = useState(fin ? Infinity : 0), [play, setPlay] = useState(!fin);
  const datos = grupos.map((g) => ({ ...g, filas: g.filas.map((x) => ({ ...x, r: reproducir(x.serie, cols.map((c) => mov(x.k, c))) })) }));
  const filas = datos.flatMap((g) => g.filas), tope = Math.max(1, ...filas.flatMap((x) => x.r.map((y) => y.v ?? 0)));
  // empieza en la primera hora con datos
  const primera = Math.max(0, cols.findIndex((_, i) => filas.some((x) => x.r[i].v !== undefined)));
  const ultima = Math.max(primera, cols.map((_, j) => filas.some((x) => x.r[j].v !== undefined)).lastIndexOf(true));
  const i = Math.max(paso === Infinity ? ultima : paso, primera), c = cols[i], hora = `${c.slice(11, 13)}:00`;
  useEffect(() => {
    if (!play) return;
    if (i >= ultima) { if (Date.now() < (hasta ?? Infinity)) { const t = setTimeout(() => setPaso(0), 4000); return () => clearTimeout(t); } setPlay(false); return; }
    const t = setTimeout(() => setPaso(i + 1), PASO);
    return () => clearTimeout(t);
  }, [play, i, ultima]);
  useEffect(() => { onPaso?.(i); }, [i]); // Producción por hora avanza con la reproducción
  const estimadas = filas.filter((x) => x.r[i].est), total = filas.reduce((t, x) => t + (x.r[i].v ?? 0), 0);
  const movs = filas.reduce((t, x) => t + (mov(x.k, c)?.e ?? 0), 0);
  return (
    <div className="app-rp is-tv">
      {/* la hora en grande, el resumen y la línea de horas que avanza */}
      <header className="app-rp-tv">
        <b className="app-mono app-rp-tv-h">{hora}</b>
        <p>{filas.some((x) => x.r[i].v !== undefined) ? <><b className="app-mono"><Num v={total} /></b> en proceso · <b className="app-mono">{n(movs)}</b> movimientos</> : 'Sin WIP cargado en esta hora'}{estimadas.length > 0 && <> <Badge tone="warn">Estimado</Badge></>}</p>
        <ol className="app-rp-tv-l" aria-label="Horas">
          {cols.slice(primera, ultima + 1).map((x, j) => <li key={x} className={j + primera < i ? 'is-paso' : j + primera === i ? 'is-ahora' : undefined} style={j + primera === i && play ? { '--rp': `${PASO}ms` } as React.CSSProperties : undefined}>{x.slice(11, 13)}</li>)}
        </ol>
      </header>
      {estimadas.length > 0 && (
        <div className="app-rp-alerta" role="alert">
          <b>{hora}: estimación, no un cambio real</b>
          <span>No hay un WIP cargado en esta hora. Las barras naranjas ({estimadas.length} {estimadas.length === 1 ? 'estación' : 'estaciones'}) son el corte anterior más los movimientos guardados (HxH). Carga el WIP de esta hora para ver el cambio real.</span>
        </div>
      )}
      {datos.map((g) => (
        <section key={g.titulo} className="app-rp-grupo" aria-label={g.titulo}>
          <h3 className="app-rp-g">{g.titulo}</h3>
          <ul>
            {g.filas.map((x) => {
              const r = x.r[i], m = mov(x.k, c);
              return (
                <li key={x.station} className={r.est ? 'is-est' : r.v === undefined ? 'is-nada' : ''}>
                  <span className="code">{x.station}</span>
                  <span className="app-rp-barra" title={r.est ? 'Estimación: carga el WIP de esta hora' : undefined}>
                    <i style={{ width: `${((r.v ?? 0) / tope) * 100}%` }} />
                    {/* key = la hora: los puntos vuelven a correr en cada paso */}
                    {m && Array.from({ length: puntos(m.e) }, (_, j) => <em key={`${c}e${j}`} className="is-in" style={{ animationDelay: `${j * 90}ms` }} />)}
                    {m && Array.from({ length: puntos(m.s) }, (_, j) => <em key={`${c}s${j}`} className="is-out" style={{ animationDelay: `${j * 90}ms` }} />)}
                  </span>
                  <span className="num app-mono">{r.v === undefined ? '·' : <Num v={r.v} />}{r.est && <small> est.</small>}</span>
                  <span className="app-hh-mv">{m?.e ? <span className="is-in">↘{m.e}</span> : null}{m?.s ? <span className="is-out">↗{m.s}</span> : null}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
