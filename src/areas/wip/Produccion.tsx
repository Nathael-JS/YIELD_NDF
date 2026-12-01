// Dashboard · Producción por hora: piezas que avanzaron de una estación a otra en cada hora del turno (HxH, por su hora de llegada).
// Una barra por hora, coloreada contra el promedio del turno: alza, normal, baja y sin movimiento (tiempo muerto); después del
// último WIP cargado, sin datos. Las barras crecen al entrar (escalonadas) y no se animan con «reducir movimiento».
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadWipHxh, type WipMov } from '../../lib/db.ts';
import { porHora, produccion, turno, ventanaHoras, type EstadoHora } from '../../lib/wip.ts';
import { n } from './wipParts.tsx';

const ESTADO: Record<EstadoHora, string> = { alza: 'Alza', normal: 'Normal', baja: 'Baja', muerto: 'Sin movimiento', est: 'Estimado (sin WIP en esa hora)', sin: 'Sin datos' };

export default function Produccion({ corte, dueno, conCorte }: { corte: string; dueno?: string; conCorte: Set<string> }) {
  const t = turno(corte), { ini, horas } = ventanaHoras(corte, t === 'pendiente' ? '12' : t), { cols } = porHora([], ini, horas);
  const [movs, setMovs] = useState<WipMov[]>();
  useEffect(() => {
    let vivo = true;
    loadWipHxh(cols[0], cols.at(-1)!, dueno, corte).then((m) => vivo && setMovs(m), () => vivo && setMovs([]));
    return () => { vivo = false; };
  }, [corte, dueno]); // cols sale de corte
  const { horas: hs, prom } = produccion(movs ?? [], cols, corte.slice(0, 13), conCorte), estimadas = hs.filter((h) => h.estado === 'est').length;
  const tope = Math.max(1, prom, ...hs.map((h) => h.avance)), con = hs.filter((h) => h.estado !== 'sin');
  const mejor = con.reduce<(typeof hs)[number] | undefined>((m, h) => (!m || h.avance > m.avance ? h : m), undefined);
  const muertas = con.filter((h) => h.estado === 'muerto').length, bajas = con.filter((h) => h.estado === 'baja').length;
  const hora = (c: string) => `${c.slice(11, 13)}:00`, total = con.reduce((s, h) => s + h.avance, 0);
  return (
    <section className="yc-card yc-pad app-pr" aria-labelledby="pr-t">
      <header className="app-pr-head">
        <div>
          <h2 id="pr-t" className="app-h3">Producción por hora</h2>
          <p className="app-muted">Piezas que avanzaron de estación en cada hora ({t === 'pendiente' ? 'últimas 12 h' : t === 'T1' ? 'Turno 1 · 7–15' : 'Turno 2 · 15–22:30'}), según el HxH.</p>
        </div>
        <ul className="app-pr-leg" aria-label="Colores">{(['alza', 'normal', 'baja', 'muerto', 'est', 'sin'] as const).map((e) => <li key={e}><i className={`is-${e}`} />{e === 'est' ? 'Estimado' : ESTADO[e]}</li>)}</ul>
      </header>
      {movs === undefined ? <p className="app-muted">Cargando…</p> : !total ? (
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
          {estimadas > 0 && <p className="app-rp-alerta" role="note"><b>{estimadas} {estimadas === 1 ? 'hora estimada' : 'horas estimadas'}</b><span>No hay un WIP cargado en {estimadas === 1 ? 'esa hora' : 'esas horas'} (naranja): el valor cuenta solo la última llegada de cada pieza y no se califica como baja ni tiempo muerto. Carga un WIP cada hora para verlo real.</span></p>}
          <div className="app-pr-chart">
            <ol aria-label="Piezas que avanzaron por hora">
              {hs.map((h, i) => (
                <li key={h.hora} className={`is-${h.estado}`} title={`${hora(h.hora)}: ${h.estado === 'sin' ? 'sin WIP cargado todavía' : `${n(h.avance)} piezas avanzaron${h.terminadas ? `, ${n(h.terminadas)} terminaron` : ''} · ${ESTADO[h.estado]}`}`}>
                  <span className="app-mono app-pr-n">{h.estado === 'sin' ? '·' : n(h.avance)}</span>
                  <span className="app-pr-col"><i style={{ height: `${h.estado === 'sin' ? 0 : Math.max(2, (h.avance / tope) * 100)}%`, animationDelay: `${i * 60}ms` }} /><b className="app-pr-pm" style={{ bottom: `${(prom / tope) * 100}%` }} aria-hidden /></span>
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
