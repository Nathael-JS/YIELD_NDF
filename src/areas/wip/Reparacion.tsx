// Entradas y salidas de reparación por día o semana (Historial de WIP). Sale de wip_hxh_dias: se queda aunque se vacíen los cortes.
import { useEffect, useMemo, useState } from 'react';
import { BarChart } from '../../components/charts.tsx';
import { Badge, Esqueleto, Segmented, Select } from '../../components/ui.tsx';
import { loadWipDias, type WipCorte, type WipDia } from '../../lib/db.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { local, reparacion } from '../../lib/wip.ts';
import { useApp } from '../../store.ts';
import { n } from './wipParts.tsx';

export default function Reparacion({ cortes }: { cortes: WipCorte[] }) {
  const usuario = useApp((s) => s.cuenta.usuario);
  const [por, setPor] = useFiltro<'dia' | 'semana'>('wip-rep-por', 'dia'), [quien, setQuien] = useFiltro<string | undefined>('wip-rep-quien', undefined);
  const [dias, setDias] = useState<WipDia[]>(), [err, setErr] = useState<string>();
  const duenos = [...new Map(cortes.map((c) => [c.dueno ?? '', c.usuario]))].map(([value, label]) => ({ value, label: label || value }));
  const hay = (u?: string) => duenos.some((x) => x.value === u), de = (hay(quien) ? quien : hay(usuario) ? usuario : duenos[0]?.value) ?? '';
  useEffect(() => {
    let vivo = true; setDias(undefined); setErr(undefined);
    // con dueño '' (cortes de antes de 0.61) el servidor devuelve los de todos: aquí se queda solo el elegido
    loadWipDias(local(new Date(Date.now() - 120 * 864e5)).slice(0, 10), local().slice(0, 10), de).then((x) => vivo && setDias(x.filter((d) => d.dueno === de)), (e) => vivo && setErr(e.message));
    return () => { vivo = false; };
  }, [de]);
  const filas = useMemo(() => reparacion(dias ?? [], por).slice(-14), [dias, por]); // las últimas 14, para que la gráfica se lea
  return (
    <section className="yc-card yc-pad app-hc" aria-labelledby="rep-t">
      <div className="app-hc-head">
        <h2 id="rep-t" className="app-h3">Reparación: entradas y salidas</h2>
        <span className="yc-row">
          {duenos.length > 1 && <Select label="HxH de" value={de} onChange={setQuien} options={duenos} />}
          <Segmented label="Por" value={por} onChange={setPor} options={[{ value: 'dia', label: 'Día' }, { value: 'semana', label: 'Semana' }]} />
        </span>
      </div>
      {err ? <p className="app-muted" role="alert"><Badge tone="bad">Error</Badge> {err}</p> : !dias ? <Esqueleto />
        : !filas.length ? <p className="app-muted">Aún no hay movimientos guardados. Se llena al cargar un WIP total después de otro.</p> : <>
          <BarChart title={por === 'dia' ? 'Piezas por día' : 'Piezas por semana'} subtitle="Entran a R_, REPAIR o bonepile y salen de ahí a otra estación, según los WIP cargados" yLabel="Piezas" categories={filas.map((x) => x.label)}
            series={[{ name: 'Entraron a reparación', values: filas.map((x) => x.entradas), tone: 'fail' }, { name: 'Salieron de reparación', values: filas.map((x) => x.salidas), tone: 'pass' }]} />
          <details className="app-db-mas">
            <summary><b>{por === 'dia' ? 'Tabla por día' : 'Tabla por semana'}</b></summary>
            <div className="yc-table-wrap"><table className="yc-table">
              <thead><tr><th>{por === 'dia' ? 'Día' : 'Semana'}</th><th className="num">Entraron</th><th className="num">Salieron</th><th className="num">Diferencia</th></tr></thead>
              <tbody>{[...filas].reverse().map((x) => { const d = x.entradas - x.salidas, sin = x.falta && !x.entradas && !x.salidas; return ( // incompleto y en cero: no se sabe, no es 0
                <tr key={x.k}><td>{x.falta ? `${x.label} (incompleto)` : x.label}</td><td className="num">{sin ? '—' : n(x.entradas)}</td><td className="num">{sin ? '—' : n(x.salidas)}</td>
                  <td className="num">{x.falta ? '—' : <Badge tone={d > 0 ? 'warn' : d < 0 ? 'ok' : 'neutral'}>{`${d > 0 ? '+' : ''}${n(d)}`}</Badge>}</td></tr>); })}</tbody>
            </table></div>
          </details>
          {filas.some((x) => x.falta) && <p className="app-muted">Incompleto: faltan horas anteriores a esta función, cuyos movimientos ya se vaciaron.</p>}
          <p className="app-muted">No cuenta las series nuevas ni las que dejaron el reporte estando en reparación. Una pieza que entra y sale entre dos cargas no se ve.</p>
        </>}
    </section>
  );
}
