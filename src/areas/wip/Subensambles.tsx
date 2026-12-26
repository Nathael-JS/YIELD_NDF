// Subensambles (SWB, MGMT tray…) sin consumir: orden × estación, como la tabla dinámica que planta llevaba en Excel.
// WIP por pieza menos las series ya vinculadas a un ensamble (Carga → VÍNCULOS); la cantidad y lo no iniciado, del WIP por orden si está cargado.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Esqueleto, KpiTile, MultiSelect } from '../../components/ui.tsx';
import { loadSubDias, type SubDia } from '../../lib/db.ts';
import { local, readWipMo, subensambles, tipoSub, type TipoSub } from '../../lib/wip.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import SubHistorial from './SubHistorial.tsx';
import { n, Seriales, useWip } from './wipParts.tsx';

type Datos = ReturnType<typeof subensambles>;
type Orden = Datos['grupos'][number]['ordenes'][number];
const suma = (os: Orden[], f: (o: Orden) => number | undefined) => os.reduce((s, o) => s + (f(o) ?? 0), 0);

type Ver = { titulo: string; ps: Datos['libres'] };
/** La matriz: reparación en rojo, retenidas en ámbar y stock en verde; el color fuerte solo donde hay piezas. Cada número abre sus series
 * (el total no: suma lo no iniciado, que aún no tiene serie). */
function MatrizSub({ d, conMo, onVer }: { d: Datos; conMo: boolean; onVer: (v: Ver) => void }) {
  const celdas = (model: string, os: Orden[], mo?: string) => d.estaciones.map((e) => {
    const v = suma(os, (o) => o.n[e]), titulo = [model, mo, e].filter(Boolean).join(' · ');
    return <td key={e} className={`num is-${tipoSub(e)}`}>{v > 0 && <button type="button" aria-label={`${n(v)} · ${titulo}. Ver series`}
      onClick={() => onVer({ titulo, ps: d.libres.filter((p) => p.station === e && p.model === model && (mo === undefined || p.mo === mo)) })}>{n(v)}</button>}</td>;
  });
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
            {g.ordenes.map((o) => <tr key={o.mo}><td className="code">{o.mo}</td>{mo([o])}{celdas(g.model, [o], o.mo)}<td className="num">{n(o.total)}</td></tr>)}
            <tr className="app-mx-total"><td>Total</td>{mo(g.ordenes)}{celdas(g.model, g.ordenes)}<td className="num">{n(suma(g.ordenes, (o) => o.total))}</td></tr>
          </Fragment>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function Subensambles() {
  const { read } = useWip(true), vinc = useApp((s) => s.files.VINCULOS), wipMo = useApp((s) => s.files.WIPMO);
  const [mos, setMos] = useState<string[]>([]), [dias, setDias] = useState<SubDia[]>(), [err, setErr] = useState<string>(), [ver, setVer] = useState<Ver>();
  useEffect(() => {
    let vivo = true;
    loadSubDias(local(new Date(Date.now() - 90 * 864e5)).slice(0, 10)).then((x) => vivo && setDias(x), (e) => vivo && setErr(e.message));
    return () => { vivo = false; };
  }, []);
  const calcula = useMemo(() => { if (!read || !vinc) return undefined; const ps = [...read.piezas, ...read.terminadas, ...read.ocultas], os = wipMo ? readWipMo(wipMo) : []; return (de: string[]) => subensambles(ps, vinc, os, de); }, [read, vinc, wipMo]);
  const total = useMemo(() => calcula?.([]), [calcula]), d = useMemo(() => (mos.length ? calcula?.(mos) : total), [calcula, total, mos]);
  // las órdenes del WIP y las de los días guardados
  const ordenes = useMemo(() => [...new Set([...(total?.grupos ?? []).flatMap((g) => g.ordenes.map((o) => o.mo)), ...(total?.usadas ?? []).map((p) => p.mo), ...(dias ?? []).map((f) => f.orden)])].filter(Boolean).sort(), [total, dias]);
  const sinPiezas = d ? mos.filter((mo) => !d.grupos.some((g) => g.ordenes.some((o) => o.mo === mo))) : [];
  // las tarjetas también abren sus series; en 0 no hay qué abrir
  const abre = (titulo: string, t: TipoSub) => (d?.[t] ? () => setVer({ titulo, ps: d.libres.filter((p) => tipoSub(p.station) === t) }) : undefined);
  const carga = <Link to="/wip/carga">Cargar archivos</Link>;
  return (
    <>
      <PageHead title="Subensambles" sub="Piezas que aún no se usan en un ensamble, por orden y estación"><Link className="yc-btn yc-btn-secondary" to="/wip/ensambles">Stock y ensamble</Link></PageHead>
      {ordenes.length > 0 && <section className="yc-card app-wip-filters" aria-label="Filtros"><MultiSelect label="Órdenes" todos="Todas" value={mos} options={ordenes} onChange={setMos} /></section>}
      {!vinc ? <p className="yc-card app-empty">Falta el archivo de vínculos (qué series ya se usaron). Súbelo en {carga}.</p>
        : read === undefined ? <Esqueleto />
        : !read || read.missing.length ? <p className="yc-card app-empty">Falta el WIP por pieza. Súbelo en {carga}.</p>
        : !d?.enWip ? <p className="yc-card app-empty">El WIP no trae piezas de los modelos del archivo de vínculos. Revisa los dos archivos en {carga}.</p> : <>
          <p className="app-muted">{`WIP ${read.corte.slice(0, 16)} · vínculos ${vinc.loadedAt} · ${n(d.consumidas)} piezas del WIP ya consumidas, fuera de la tabla`}</p>
          {read.base && !read.terminadas.length && <p className="app-muted" role="status">El corte guardado no trae las piezas terminadas: el stock sale en cero. Carga el WIP para verlo.</p>}
          <div className="yc-grid-kpi">
            <KpiTile label="En stock" value={n(d.stock)} sub="sin usar en un ensamble" onClick={abre('En stock', 'stock')} />
            {d.posibles !== undefined && <KpiTile label="Ensambles posibles" value={n(d.posibles)} sub="una pieza de cada modelo en stock" />}
            <KpiTile label="En proceso" value={n(d.proceso)} sub="en estaciones de línea" onClick={abre('En proceso', 'proceso')} />
            <KpiTile label="En reparación" value={n(d.rep)} sub="estaciones R_" onClick={abre('En reparación', 'rep')} />
            <KpiTile label="Retenidas" value={n(d.hold)} sub="estaciones HOLD- y stock con falla" onClick={abre('Retenidas', 'hold')} />
          </div>
          {sinPiezas.length > 0 && <p className="app-muted" role="status">{`Sin piezas libres en este WIP (${sinPiezas.length}): ${sinPiezas.join(', ')}`}</p>}
          {d.grupos.length > 0 && <MatrizSub d={d} conMo={!!wipMo} onVer={setVer} />}
          {!wipMo && <p className="app-muted">Con el WIP por orden cargado se agregan la cantidad de cada orden y lo que falta por iniciar.</p>}
        </>}
      <SubHistorial todas={dias} err={err} mos={mos} />
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
