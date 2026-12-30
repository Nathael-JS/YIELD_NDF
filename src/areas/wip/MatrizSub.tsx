// La matriz de Subensambles: orden × estación, como la tabla dinámica que planta llevaba en Excel. La usan las dos vistas de la página.
import { Fragment } from 'react';
import { CON_FALLA, tipoSub, type Pieza } from '../../lib/wip.ts';
import { num as n } from '../../lib/chart.ts';

type Orden = { mo: string; model: string; qty?: number; sinIniciar: number; total: number; empacadas?: number; /** Por empacar en la carga anterior. */ antes?: number; n: Record<string, number> };
interface Datos { grupos: { model: string; ordenes: Orden[] }[]; estaciones: string[]; libres: Pieza[] }
export type VerSub = { titulo: string; ps: Pieza[] };
const suma = (os: Orden[], f: (o: Orden) => number | undefined) => os.reduce((s, o) => s + (f(o) ?? 0), 0);

/** Reparación y falla en rojo, retenidas en ámbar y stock en su color; el color fuerte solo donde hay piezas. Cada número abre sus series
 * (el total no: suma lo no iniciado, que aún no tiene serie). `extra`: las columnas del WIP por orden, o las de lo que falta por empacar. */
export default function MatrizSub({ d, extra, usaEn, onVer }: { d: Datos; extra?: 'mo' | 'empaque'; /** En qué modelos se usa cada subensamble. */ usaEn?: Map<string, string[]>; onVer: (v: VerSub) => void }) {
  const clase = (e: string) => `is-${extra === 'empaque' && e.endsWith(CON_FALLA) ? 'rep' : tipoSub(e)}`;
  const celdas = (model: string, os: Orden[], mo?: string) => d.estaciones.map((e) => {
    const v = suma(os, (o) => o.n[e]), titulo = [model, mo, e].filter(Boolean).join(' · ');
    return <td key={e} className={`num ${clase(e)}`}>{v > 0 && <button type="button" aria-label={`${n(v)} · ${titulo}. Ver series`}
      onClick={() => onVer({ titulo, ps: d.libres.filter((p) => p.station === e && p.model === model && (mo === undefined || p.mo === mo)) })}>{n(v)}</button>}</td>;
  });
  const conAntes = d.grupos.some((g) => g.ordenes.some((o) => o.antes !== undefined));
  const antes = (os: Orden[]) => extra === 'empaque' ? <><td className="num">{n(suma(os, (o) => o.qty))}</td><td className="num">{n(suma(os, (o) => o.empacadas))}</td>{conAntes && <td className="num">{n(suma(os, (o) => o.antes)).replace(/^0$/, '—')}</td>}<td className="num"><b>{n(suma(os, (o) => o.total)).replace(/^0$/, '—')}</b></td></>
    : extra && <><td className="num">{os.some((o) => o.qty !== undefined) ? n(suma(os, (o) => o.qty)) : '—'}</td><td className="num">{n(suma(os, (o) => o.sinIniciar)).replace(/^0$/, '')}</td></>;
  const final = (os: Orden[]) => extra !== 'empaque' && <td className="num">{n(suma(os, (o) => o.total))}</td>;
  return (
    <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Orden por estación">
      <table className="yc-table app-mx">
        <thead><tr>
          <th scope="col">Orden</th>
          {extra === 'mo' && <><th scope="col" className="num">Cantidad</th><th scope="col" className="is-rot"><span>Sin iniciar</span></th></>}
          {extra === 'empaque' && <><th scope="col" className="num">Total</th><th scope="col" className="num">Empacadas</th>{conAntes && <th scope="col" className="num">Faltaban</th>}<th scope="col" className="num">Por empacar</th></>}
          {d.estaciones.map((e) => <th key={e} scope="col" className={`is-rot ${clase(e)}`}><span>{e}</span></th>)}{extra !== 'empaque' && <th scope="col" className="num">Total</th>}
        </tr></thead>
        <tbody>{d.grupos.map((g) => (
          <Fragment key={g.model}>
            <tr className="app-mx-grupo"><th scope="rowgroup" colSpan={d.estaciones.length + (extra ? 4 : 2) + (conAntes ? 1 : 0)}>{g.model}{!!usaEn?.get(g.model)?.length && <small className="app-muted">{' · '}<span>{`se usa en ${usaEn.get(g.model)!.join(', ')}`}</span></small>}</th></tr>
            {g.ordenes.map((o) => <tr key={o.mo}><td className="code">{o.mo}</td>{antes([o])}{celdas(g.model, [o], o.mo)}{final([o])}</tr>)}
            <tr className="app-mx-total"><td>Total</td>{antes(g.ordenes)}{celdas(g.model, g.ordenes)}{final(g.ordenes)}</tr>
          </Fragment>
        ))}</tbody>
      </table>
    </div>
  );
}
