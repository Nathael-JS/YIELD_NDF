// Dashboard · Producción por hora: piezas que avanzaron de una estación a otra en cada hora del turno (HxH, por su hora de llegada).
// Una barra por hora, coloreada contra el promedio del turno: alza, normal, baja y sin movimiento (tiempo muerto); después del
// último WIP cargado, sin datos. Las barras crecen al entrar (escalonadas) y no se animan con «reducir movimiento».
import { Esqueleto } from '../../components/ui.tsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadWipHxh, type WipMov } from '../../lib/db.ts';
import { porHora, produccion, turno, ventanaHoras, type EstadoHora } from '../../lib/wip.ts';
import { n } from './wipParts.tsx';
import { useT } from '../../lib/i18n.ts';

const BLOQUES = 24; // bloques en la columna más alta: más se vuelven rayas y pesan al animar
const ESTADO: Record<EstadoHora, string> = { alza: 'Alza', normal: 'Normal', baja: 'Baja', muerto: 'Sin movimiento', est: 'Estimado (sin WIP en esa hora)', sin: 'Sin datos' };

/** Dashboard: pide los movimientos del turno del corte. Hora por hora: le pasa los suyos ya filtrados (`movs`), su ventana
 * (`ventana`) y, al reproducir, la hora en curso (`paso`): las horas que siguen aún no se ven y el resumen va hasta esa hora. */
/** Resumen para el Dashboard simple (0.88): lo muestra arriba y en «Pide atención», y aquí se quita el aviso de horas estimadas. */
export interface ResumenProd { total: number; prom: number; mejor?: string; estimadas: number; bajas: number; muertas: number }
export default function Produccion({ corte, dueno, conCorte, movs: dados, ventana, paso, onResumen }: {
  corte: string; dueno?: string; conCorte: Set<string>; movs?: WipMov[]; ventana?: { cols: string[]; nombre: string }; paso?: number; onResumen?: (r: ResumenProd) => void;
}) {
  const tr = useT(), t = turno(corte), propia = ventanaHoras(corte, t === 'pendiente' ? '12' : t), cols = ventana?.cols ?? porHora([], propia.ini, propia.horas).cols;
  const [pedidos, setMovs] = useState<WipMov[]>(), movs = dados ?? pedidos;
  useEffect(() => {
    if (dados) return;
    let vivo = true;
    loadWipHxh(cols[0], cols.at(-1)!, dueno, corte).then((m) => vivo && setMovs(m), () => vivo && setMovs([]));
    return () => { vivo = false; };
  }, [corte, dueno, !!dados]); // cols sale de corte
  const hasta = paso === undefined ? corte.slice(0, 13) : [corte.slice(0, 13), cols[paso]].sort()[0];
  const { horas: hs, prom } = produccion(movs ?? [], cols, hasta, conCorte), estimadas = hs.filter((h) => h.estado === 'est').length;
  const tope = Math.max(1, prom, ...hs.map((h) => h.avance)), con = hs.filter((h) => h.estado !== 'sin'), unidad = Math.max(1, Math.ceil(tope / BLOQUES));
  const mejor = con.reduce<(typeof hs)[number] | undefined>((m, h) => (!m || h.avance > m.avance ? h : m), undefined);
  const muertas = con.filter((h) => h.estado === 'muerto').length, bajas = con.filter((h) => h.estado === 'baja').length;
  const hora = (c: string) => `${c.slice(11, 13)}:00`, total = con.reduce((s, h) => s + h.avance, 0);
  useEffect(() => { if (movs) onResumen?.({ total, prom, mejor: mejor && hora(mejor.hora), estimadas, bajas, muertas }); }, [movs, total, prom, estimadas, bajas, muertas]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="yc-card yc-pad app-pr" aria-labelledby="pr-t">
      <header className="app-pr-head">
        <div>
          <h2 id="pr-t" className="app-h3">{tr('Producción por hora')}</h2>
          <p className="app-muted">Piezas que avanzaron de estación en cada hora ({ventana?.nombre ?? (t === 'pendiente' ? 'últimas 12 h' : t === 'T1' ? 'Turno 1 · 7–15' : 'Turno 2 · 15–22:30')}), según el HxH{paso !== undefined ? ` · hasta las ${hora(cols[paso])}` : ''}.</p>
        </div>
        <ul className="app-pr-leg" aria-label="Colores">{(['alza', 'normal', 'baja', 'muerto', 'est', 'sin'] as const).map((e) => <li key={e}><i className={`is-${e}`} />{tr(e === 'est' ? 'Estimado' : ESTADO[e])}</li>)}</ul>
      </header>
      {movs === undefined ? <Esqueleto /> : !total ? (
        <p className="app-empty">Sin movimientos guardados en este turno. Se ven cuando hay al menos dos WIP total del turno: <Link to="/wip/carga">carga el siguiente</Link>.</p>
      ) : (
        <>
          <p className="app-pr-res" role="status">
            <span><b className="app-mono">{n(total)}</b> piezas avanzaron</span>
            <span><i className="app-pr-pm-leg" aria-hidden /> promedio <b className="app-mono">{n(Math.round(prom))}</b>/h</span>
            {mejor && <span>mejor hora <b className="app-mono">{hora(mejor.hora)}</b> ({n(mejor.avance)})</span>}
            {muertas > 0 && <span className="is-muerto">{muertas} {muertas === 1 ? 'hora' : 'horas'} sin movimiento</span>}
            {bajas > 0 && <span className="is-baja">{bajas} {bajas === 1 ? 'hora baja' : 'horas bajas'}</span>}
          </p>
          {estimadas > 0 && !onResumen && <p className="app-rp-alerta" role="note"><b>{estimadas} {estimadas === 1 ? 'hora estimada' : 'horas estimadas'}</b><span>No hay un WIP cargado en {estimadas === 1 ? 'esa hora' : 'esas horas'} (naranja): el valor cuenta solo la última llegada de cada pieza y no se califica como baja ni tiempo muerto. Carga un WIP cada hora para verlo real.</span></p>}
          <div className="app-pr-chart">
            <ol aria-label="Piezas que avanzaron por hora">
              {hs.map((h, i) => (
                <li key={h.hora} className={`is-${h.estado}${i === paso ? ' is-ahora' : ''}`} title={`${hora(h.hora)}: ${h.estado === 'sin' ? 'sin WIP cargado todavía' : `${n(h.avance)} piezas avanzaron${h.terminadas ? `, ${n(h.terminadas)} terminaron` : ''} · ${ESTADO[h.estado]}`}`}>
                  <span className="app-mono app-pr-n">{h.estado === 'sin' ? '·' : n(h.avance)}</span>
                  <span className="app-pr-col" style={{ '--bloques': BLOQUES } as React.CSSProperties}>
                    {/* bloques que caen y se apilan (1 bloque = `unidad` piezas); al reproducir, solo caen los de la hora nueva */}
                    {h.estado !== 'sin' && Array.from({ length: Math.min(BLOQUES, Math.max(h.avance ? 1 : 0, Math.round(h.avance / unidad))) }, (_, b) => <i key={b} className="app-pr-b" style={{ animationDelay: `${i * 70 + b * 28}ms` }} />)}
                    <b className="app-pr-pm" style={{ bottom: `${(prom / tope) * 100}%` }} aria-hidden /></span>
                  <span className="app-mono app-pr-h">{hora(h.hora)}</span>
                  <span className="yc-sr-only">{ESTADO[h.estado]}{h.terminadas ? `, ${h.terminadas} terminadas` : ''}</span>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
