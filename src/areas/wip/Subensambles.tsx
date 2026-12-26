// Subensambles (SWB, MGMT tray…) sin consumir: orden × estación, como la tabla dinámica que planta llevaba en Excel.
// WIP por pieza menos las series ya vinculadas a un ensamble (Carga → VÍNCULOS); la cantidad y lo no iniciado, del WIP por orden si está cargado.
import { Fragment, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Esqueleto, KpiTile } from '../../components/ui.tsx';
import { readWipMo, subensambles, tipoSub } from '../../lib/wip.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import SubHistorial from './SubHistorial.tsx';
import { n, useWip } from './wipParts.tsx';

type Datos = ReturnType<typeof subensambles>;
type Orden = Datos['grupos'][number]['ordenes'][number];
const suma = (os: Orden[], f: (o: Orden) => number | undefined) => os.reduce((s, o) => s + (f(o) ?? 0), 0);

/** La matriz: reparación en rojo, retenidas en ámbar y stock en verde; el color fuerte solo donde hay piezas. */
export function MatrizSub({ d, conMo }: { d: Datos; conMo: boolean }) {
  const celdas = (os: Orden[]) => d.estaciones.map((e) => <td key={e} className={`num is-${tipoSub(e)}`}>{n(suma(os, (o) => o.n[e])).replace(/^0$/, '')}</td>);
  const mo = (os: Orden[]) => conMo && <><td className="num">{os.some((o) => o.qty !== undefined) ? n(suma(os, (o) => o.qty)) : '—'}</td><td className="num">{n(suma(os, (o) => o.sinIniciar)).replace(/^0$/, '')}</td></>;
  return (
    <div className="yc-table-wrap">
      <table className="yc-table app-mx">
        <thead><tr>
          <th scope="col">Orden</th>{conMo && <><th scope="col" className="num">Cantidad</th><th scope="col" className="is-rot"><span>Sin iniciar</span></th></>}
          {d.estaciones.map((e) => <th key={e} scope="col" className={`is-rot is-${tipoSub(e)}`}><span>{e}</span></th>)}<th scope="col" className="num">Total</th>
        </tr></thead>
        <tbody>{d.grupos.map((g) => (
          <Fragment key={g.model}>
            <tr className="app-mx-grupo"><th scope="rowgroup" colSpan={d.estaciones.length + (conMo ? 4 : 2)}>{g.model}</th></tr>
            {g.ordenes.map((o) => <tr key={o.mo}><td className="code">{o.mo}</td>{mo([o])}{celdas([o])}<td className="num">{n(o.total)}</td></tr>)}
            <tr className="app-mx-total"><td>Total</td>{mo(g.ordenes)}{celdas(g.ordenes)}<td className="num">{n(suma(g.ordenes, (o) => o.total))}</td></tr>
          </Fragment>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function Subensambles() {
  const { read } = useWip(true), vinc = useApp((s) => s.files.VINCULOS), wipMo = useApp((s) => s.files.WIPMO);
  const d = useMemo(() => (read && vinc ? subensambles([...read.piezas, ...read.terminadas, ...read.ocultas], vinc, wipMo ? readWipMo(wipMo) : []) : undefined), [read, vinc, wipMo]);
  const carga = <Link to="/wip/carga">Carga de datos</Link>;
  return (
    <>
      <PageHead title="Subensambles" sub="Piezas que aún no se usan en un ensamble, por orden y estación" />
      {!vinc ? <p className="yc-card app-empty">Falta el archivo de vínculos (qué series ya se usaron). Súbelo en {carga}.</p>
        : read === undefined ? <Esqueleto />
        : !read || read.missing.length ? <p className="yc-card app-empty">Falta el WIP por pieza. Súbelo en {carga}.</p>
        : !d?.enWip ? <p className="yc-card app-empty">El WIP no trae piezas de los modelos del archivo de vínculos. Revisa los dos archivos en {carga}.</p> : <>
          <p className="app-muted">{`WIP ${read.corte.slice(0, 16)} · vínculos ${vinc.loadedAt} · ${n(d.consumidas)} piezas del WIP ya consumidas, fuera de la tabla`}</p>
          {read.base && !read.terminadas.length && <p className="app-muted" role="status">El corte guardado no trae las piezas terminadas: el stock sale en cero. Carga el WIP para verlo.</p>}
          <div className="yc-grid-kpi">
            <KpiTile label="En stock" value={n(d.stock)} sub="sin usar en un ensamble" />
            {d.posibles !== undefined && <KpiTile label="Ensambles posibles" value={n(d.posibles)} sub="una pieza de cada modelo en stock" />}
            <KpiTile label="En proceso" value={n(d.proceso)} sub="en estaciones de línea" />
            <KpiTile label="En reparación" value={n(d.rep)} sub="estaciones R_" />
            <KpiTile label="Retenidas" value={n(d.hold)} sub="estaciones HOLD- y stock con falla" />
          </div>
          <MatrizSub d={d} conMo={!!wipMo} />
          {!wipMo && <p className="app-muted">Con el WIP por orden cargado se agregan la cantidad de cada orden y lo que falta por iniciar.</p>}
        </>}
      <SubHistorial />
    </>
  );
}
