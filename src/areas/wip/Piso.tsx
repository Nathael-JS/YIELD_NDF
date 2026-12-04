// Piso de producción (0.95): la vista para la TV de la línea. Pocas cifras y grandes, del último WIP guardado (el que se carga en
// WIP · Carga de datos): cuántas piezas avanzaron por hora, dónde están atoradas (más de 20 h en su estación) y bloqueadas/urgentes.
// No se carga nada aquí: «Actualizar» vuelve a pedir el último corte. En /pantalla también se actualiza sola con cada WIP nuevo.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui.tsx';
import { loadWipCortes } from '../../lib/db.ts';
import { filtrar, local, turno, urgente } from '../../lib/wip.ts';
import Produccion, { type ResumenProd } from './Produccion.tsx';
import { ms, useDatos } from './Dashboard.tsx';
import { dur, FILTRO0, n } from './wipParts.tsx';

const ATORADA = 20; // horas en la estación: desde aquí cuenta como atorada (rojo en el semáforo del Dashboard)

export default function Piso(props: { dueno?: string; etapa?: string }) {
  const [vuelta, setVuelta] = useState(0);
  return <Cuerpo key={vuelta} {...props} actualizar={() => { loadWipCortes.olvidar(); setVuelta((v) => v + 1); }} />;
}

function Cuerpo({ dueno, etapa, actualizar }: { dueno?: string; etapa?: string; actualizar: () => void }) {
  const { d, pasos, fallo, cortes } = useDatos(0, dueno), [prod, setProd] = useState<ResumenProd>();
  const ps = useMemo(() => filtrar(d?.piezas ?? [], pasos, etapa ? { ...FILTRO0, stage: [etapa] } : FILTRO0).ps, [d, pasos, etapa]);
  const boton = <Button variant="primary" onClick={actualizar}>Actualizar</Button>;
  if (d === undefined) return <p className="app-muted">Cargando el último WIP…</p>;
  if (!d) return <section className="app-piso"><p className="yc-card app-empty">{fallo ? `No se pudo leer el último WIP (${fallo}).` : <>Aún no hay un WIP guardado: se carga en <Link to="/wip/carga">WIP · Carga de datos</Link>.</>}</p>{boton}</section>;

  const atoradas = ps.filter((p) => p.hours >= ATORADA), bloq = ps.filter((p) => p.blocked).length, urg = ps.filter((p) => urgente(p.hours)).length;
  // por estación: cuántas y la que más lleva ahí
  const por = new Map<string, [number, number]>(); for (const p of atoradas) { const [k, h] = por.get(p.station) ?? [0, 0]; por.set(p.station, [k + 1, Math.max(h, p.hours)]); }
  const top = [...por].sort((a, b) => b[1][0] - a[1][0]).slice(0, 5), mayor = top[0]?.[1][0] ?? 1;
  const edad = (ms(local()) - ms(d.corte)) / 36e5;
  return (
    <section className="app-piso" aria-label="Piso de producción">
      <header className="app-piso-top">
        {/* shortcut: la frase lleva cifras y se queda en español con el idioma en inglés */}
        <p className="app-piso-frase">{prod?.total ? <>Este turno avanzaron <em>{n(prod.total)} piezas</em> · <em>{n(Math.round(prod.prom))} por hora</em>{etapa && ' (toda la línea)'}</> : <>Hay <em>{n(ps.length)} piezas</em> en proceso</>}{etapa && <small> · {etapa}</small>}</p>
        <p className="app-muted app-piso-cuando">{{ T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' }[turno(d.corte)]} · WIP de las <span className="app-mono">{d.corte.slice(11, 16)}</span> · <span className={edad > 2 ? 'is-warn' : undefined}>{edad < 1 ? 'hace menos de 1 h' : `hace ${dur(edad)}`}</span></p>
        {boton}
      </header>

      <div className="app-piso-tres">
        <div className={bloq ? 'is-warn' : undefined}><b>{n(bloq)}</b><span>Bloqueadas</span></div>
        <div className={urg ? 'is-bad' : undefined}><b>{n(urg)}</b><span>Urgentes · más de 100 h</span></div>
        <div><b>{n(ps.length)}</b><span>En proceso</span></div>
      </div>

      <section className="yc-card yc-pad app-piso-at" aria-labelledby="piso-at">
        <h2 id="piso-at">Dónde están atoradas <small>· más de {ATORADA} h en su estación</small></h2>
        {top.length ? <ol>{top.map(([s, [k, h]]) => (
          <li key={s}><span>{s}<small>la más vieja {dur(h)}</small></span><i style={{ inlineSize: `${(k / mayor) * 100}%` }} aria-hidden /><b>{n(k)}</b></li>
        ))}</ol> : <p className="app-muted">Ninguna pieza lleva más de {ATORADA} h en su estación.</p>}
      </section>

      {d.fuente === 'base' && <Produccion key={d.corte} corte={d.corte} dueno={d.dueno} conCorte={new Set(cortes.map((c) => c.corte.slice(0, 13)))} onResumen={setProd} />}
    </section>
  );
}
