import { useEffect, useState } from 'react';
import { loadProgramaWip, mandaDe, sinTiempoDe, type GrafoWip } from '../../api/graphClient.ts';
import { Badge, Button } from '../../components/ui.tsx';
import { useApp } from '../../store.ts';
import { Dato } from './MetricTooltip.tsx';

const n = (x: number) => x.toLocaleString('es-MX'), h = (min: number) => `${(min / 60).toLocaleString('es-MX', { maximumFractionDigits: 1 })} h`;
const VISTOS = 12;

/** El orden sugerido de los lotes, del corte ya guardado en la base. Con la bandera apagada no se dibuja; si falla, dice por qué y siguen las rutas de siempre.
 * `vez`: cambia cuando un guardado termina, para volver a pedirlo. */
export function GraphSchedulePanel({ archivo, corte, vez }: { archivo: string; corte: string; vez: number }) {
  const usuario = useApp((s) => s.cuenta.usuario), [g, setG] = useState<GrafoWip>(), [busy, setBusy] = useState(true), [otra, setOtra] = useState(0);
  useEffect(() => {
    let vale = true;
    setBusy(true);
    loadProgramaWip({ archivo, corte, usuario }).catch(() => undefined).then((x) => { if (vale) { setG(x); setBusy(false); } });
    return () => { vale = false; };
  }, [archivo, corte, usuario, vez, otra]);
  if (!g?.enabled) return null;
  const manda = mandaDe(g), sinTiempo = sinTiempoDe(g), por = new Map(g.nodes.map((x) => [x.id, x])), activo = g.mode === 'disjunctive';
  return (
    <section className="yc-card yc-pad app-panel" aria-labelledby="prog-wip" aria-busy={busy || undefined}>
      <div className="app-panel-h"><h2 id="prog-wip" className="app-h3">Programa sugerido</h2><Badge tone={activo ? 'ok' : 'neutral'}>{activo ? 'Grafo disyuntivo' : 'Rutas de siempre'}</Badge>
        <Button variant="quiet" loading={busy} onClick={() => setOtra((x) => x + 1)}>Volver a calcular</Button></div>
      {!activo ? <p className="app-muted">{`Sin programa: ${g.motivo ?? 'no se pudo calcular.'}`}</p> : <>
        <dl className="app-datos">
          <Dato label="Tiempo total" valor={h(g.makespan!)} fuente="WIP guardado y tiempos por estación" formula="Makespan: lo que tarda en terminar el WIP de hoy, con lo que a cada pieza le falta de la ruta de su modelo. No es una fecha de entrega." />
          <Dato label="Estación que manda" valor={manda[0]} nota={`${h(manda[1])} de trabajo pendiente`} fuente="WIP guardado y tiempos por estación" formula="La que suma más trabajo: piezas que están o van a pasar por ella × segundos por pieza." />
          <Dato label="Lotes" valor={n(g.nodes.length)} nota={sinTiempo ? `${n(sinTiempo)} piezas sin tiempo quedaron fuera` : undefined} fuente="WIP guardado" formula="Un lote son las piezas de una orden y modelo que pasan por una estación." />
        </dl>
        {g.fuera?.soloActual && <p className="app-muted">Son demasiados lotes para calcular la ruta completa: solo cuenta la estación donde está cada pieza.</p>}
        {g.metricas && g.makespan! <= g.metricas.lowerBound + 1e-6 && <p className="app-muted">{`Reordenar no lo baja: ${manda[0]} fija el total. Ayuda sumarle capacidad.`}</p>}
        <h3 className="app-item-k">Camino crítico</h3>
        <ol className="app-critico" translate="no">{g.criticalPath.slice(0, VISTOS).map((id) => { const x = por.get(id)!; return <li key={id}><b>{x.machineId}</b> <span>{x.jobId.replace('|', ' · ')}</span> <span>{h(x.duration ?? 0)}</span></li>; })}</ol>
        {g.criticalPath.length > VISTOS && <p className="app-muted">{`y ${n(g.criticalPath.length - VISTOS)} lotes más`}</p>}
      </>}
    </section>
  );
}
