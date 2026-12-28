// Qué cambió entre la carga anterior del total de subensambles y la de ahora. La usan la página y el HTML descargable: por eso no toca el store ni la ruta.
import { useMemo } from 'react';
import { num as n } from '../../lib/chart.ts';
import { comparar, type Paso, type PiezaSub, type Total } from '../../lib/empaque.ts';

const signo = (x: number) => (x > 0 ? `+${n(x)}` : x < 0 ? `−${n(-x)}` : '0');
export type AbrirSub = (v: { titulo: string; ps: PiezaSub[] }) => void;

/** Un número que abre sus series; en 0 no hay qué abrir. */
export const Num = ({ v, titulo, ps, onVer }: { v: string; titulo: string; ps: PiezaSub[]; onVer: AbrirSub }) => ps.length
  ? <button type="button" className="yc-link app-cu-n" aria-label={`${v} · ${titulo}. Ver series`} onClick={() => onVer({ titulo, ps })}>{v}</button> : <span className="app-muted">0</span>;

export default function CambiosSub({ antes, ahora, mo, onVer }: { antes: Total; ahora: Total; mo: string[]; onVer: AbrirSub }) {
  const c = useMemo(() => { const de = (t: Total) => t.piezas.filter((p) => !mo.length || mo.includes(p.mo)); return comparar(de(antes), de(ahora)); }, [antes, ahora, mo]);
  const num = (v: string, titulo: string, ps: PiezaSub[]) => <Num v={v} titulo={titulo} ps={ps} onVer={onVer} />;
  const suma = (k: 'entran' | 'salen') => c.estaciones.reduce((s, x) => s + x[k].length, 0);
  const pasos: [string, number, PiezaSub[]][] = [['Se empacaron', -1, c.empacadas], ['Nuevas', 1, c.nuevas], ['Ya no vienen', -1, c.fuera], ...(c.regresan.length ? [['Perdieron su SHIP_NO', 1, c.regresan] as [string, number, Paso[]]] : [])];
  return (
    <section className="app-cu" aria-labelledby="cu">
      <div className="yc-card yc-pad">
        <h2 id="cu" className="app-h3">{`De ${n(c.antes)} a ${n(c.ahora)} por empacar`}</h2>
        <p className="app-muted"><span>{`Del ${antes.corte.slice(0, 16)} al ${ahora.corte.slice(0, 16)}`}</span></p>
        <ol className="app-cu-p">
          <li><span>Antes</span><b>{n(c.antes)}</b></li>
          {pasos.map(([l, s, ps]) => <li key={l}><span>{l}</span><b>{num(signo(s * ps.length), l, ps)}</b></li>)}
          <li><span>Ahora</span><b>{n(c.ahora)}</b></li>
        </ol>
        <ul className="app-cu-s">
          <li><span>Se movieron</span> {num(n(c.mov.length), 'Se movieron', c.mov)}</li><li><span>Sin moverse</span> <span>{n(c.quietas)}</span></li>
          <li><span>Fallas nuevas</span> {num(n(c.fallas.length), 'Fallas nuevas', c.fallas)}</li><li><span>Fallas resueltas</span> {num(n(c.resueltas.length), 'Fallas resueltas', c.resueltas)}</li>
        </ul>
      </div>
      <div className="app-cu-dos">
        <section aria-labelledby="cu-e"><h3 id="cu-e" className="app-h3">Movimiento por estación</h3>
          <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Tabla de movimiento por estación"><table className="yc-table">
            <thead><tr><th scope="col">Estación</th><th scope="col" className="num">Antes</th><th scope="col" className="num">Entraron</th><th scope="col" className="num">Salieron</th><th scope="col" className="num">Ahora</th><th scope="col" className="num">Cambio</th></tr></thead>
            <tbody>
              {c.estaciones.map((x) => <tr key={x.e}><td className="code">{x.e}</td><td className="num">{n(x.antes)}</td><td className="num">{num(signo(x.entran.length), `Entraron a ${x.e}`, x.entran)}</td><td className="num">{num(signo(-x.salen.length), `Salieron de ${x.e}`, x.salen)}</td><td className="num"><b>{n(x.ahora)}</b></td><td className="num">{signo(x.ahora - x.antes)}</td></tr>)}
              <tr className="app-cu-t"><td>Total</td><td className="num">{n(c.antes)}</td><td className="num">{signo(suma('entran'))}</td><td className="num">{signo(-suma('salen'))}</td><td className="num">{n(c.ahora)}</td><td className="num">{signo(c.ahora - c.antes)}</td></tr>
            </tbody>
          </table></div></section>
        <section aria-labelledby="cu-r"><h3 id="cu-r" className="app-h3">De dónde a dónde</h3>
          <div className="yc-table-wrap app-cu-alto" tabIndex={0} role="region" aria-label="Tabla de dónde a dónde"><table className="yc-table">
            <thead><tr><th scope="col">Estaba en</th><th scope="col">Ahora en</th><th scope="col" className="num">Piezas</th></tr></thead>
            <tbody>{c.rutas.map((r) => <tr key={`${r.de}|${r.a}`}><td className="code">{r.de}</td><td className="code">{r.a}</td><td className="num">{num(n(r.ps.length), `${r.de} → ${r.a}`, r.ps)}</td></tr>)}</tbody>
          </table></div></section>
      </div>
    </section>
  );
}
