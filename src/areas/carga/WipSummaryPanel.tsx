import type { ResumenWip } from '../../lib/explica.ts';
import { LIMITES } from '../../lib/tiempos.ts';
import { Dato } from './MetricTooltip.tsx';

const n = (x: number) => x.toLocaleString('es-MX');

/** Lo principal del WIP cargado. Los números salen de `explicar`, con las fórmulas de siempre: aquí solo se muestran. */
export function WipSummaryPanel({ r }: { r: ResumenWip }) {
  const { cuello: c } = r;
  return (
    <section className="yc-card yc-pad app-panel" aria-labelledby="res-wip">
      <h2 id="res-wip" className="app-h3">Resumen del WIP</h2>
      <dl className="app-datos">
        <Dato label="En proceso" valor={n(r.enProceso)} nota={`${n(r.urgentes)} con más de ${LIMITES.urgente} h`} fuente="reporte WIP" formula="Piezas que no están terminadas ni en empaque. Una por serie: vale su llegada más reciente." />
        <Dato label="Terminadas" valor={n(r.terminadas)} fuente="reporte WIP" formula="Piezas en una estación STOCKIN o SHIP, sin las que están en HOLD." />
        <Dato label="Ensambles conectados" valor={r.conectados ? n(r.conectados[0]) : '—'} nota={r.conectados ? `de ${n(r.conectados[1])} en los vínculos` : 'Carga los vínculos'} fuente="Vínculos de subensambles y reporte WIP" formula="Ensambles distintos de los vínculos (SN_LINK) que también vienen en el WIP." />
        <Dato label="Cuello de botella" valor={c ? c.station : 'Ninguno'} nota={c ? `${n(c.piezas)} piezas, ${n(Math.round(c.prom))} h en promedio` : undefined} fuente="reporte WIP" formula="La estación de línea con más piezas, si junta más del 25 % y su promedio pasa de 8 h. Con menos de 10 piezas no se calcula." />
      </dl>
    </section>
  );
}
