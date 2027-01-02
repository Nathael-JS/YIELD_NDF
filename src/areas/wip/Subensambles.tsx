// Subensambles (SWB, MGMT tray…) sin consumir: orden × estación, como la tabla dinámica que planta llevaba en Excel.
// WIP por pieza menos las series ya vinculadas a un ensamble (Carga → VÍNCULOS); la cantidad y lo no iniciado, del WIP por orden si está cargado.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Esqueleto, KpiTile, MultiSelect, Segmented } from '../../components/ui.tsx';
import { loadSubDias, type SubDia } from '../../lib/db.ts';
import { facetas } from '../../lib/facetas.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { enlaces, ordenesSub, type OrdenSub } from '../../lib/grafo.ts';
import { local, readWipMo, sinRegresos, subensambles, tipoSub, type TipoSub } from '../../lib/wip.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import MatrizSub, { type VerSub } from './MatrizSub.tsx';
import PorEmpacar from './PorEmpacar.tsx';
import SubHistorial from './SubHistorial.tsx';
import { n, OtrasAreas, Seriales, useWip } from './wipParts.tsx';

/** Dos preguntas distintas: qué falta por empacar (del total de subensambles) y qué no se ha usado en un ensamble (del WIP y los vínculos).
 * Con los dos archivos se elige; con uno, sale la suya. */
export default function Subensambles() {
  const total = useApp((s) => s.files.SUBTOTAL), vinc = useApp((s) => s.files.VINCULOS), loc = useLocation(), nav = useNavigate(), { mo } = (loc.state ?? {}) as { mo?: string }, [vista, setVista] = useFiltro<'empacar' | 'usar'>('wip-sub-vista', 'empacar'), [f, setF] = useFiltro('wip-sub', SIN), [dias, setDias] = useState<SubDia[]>(), [err, setErr] = useState<string>();
  useEffect(() => {
    let vivo = true;
    loadSubDias(local(new Date(Date.now() - 90 * 864e5)).slice(0, 10)).then((x) => vivo && setDias(x), (e) => vivo && setErr(e.message));
    return () => { vivo = false; };
  }, []);
  // una orden que llega desde Ctrl K
  useEffect(() => { if (mo) { setVista('usar'); setF({ ...SIN, mo: [mo] }); nav(loc.pathname, { replace: true, state: null }); } }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const elegir = total && vinc && <div className="yc-row"><Segmented label="Vista" value={vista} onChange={setVista} options={[{ value: 'empacar', label: 'Por empacar' }, { value: 'usar', label: 'Sin usar en un ensamble' }]} /></div>;
  return total && !(vinc && vista === 'usar') ? <PorEmpacar file={total} dias={dias} err={err} vista={elegir} /> : <SinConsumir dias={dias} err={err} vista={elegir} f={f} setF={setF} />;
}

// una orden es de un solo modelo, así que filtrar por modelo o por ensamble es filtrar órdenes
const CAMPOS = ['model', 'en', 'mo', 'enMo'] as const, SIN: Record<(typeof CAMPOS)[number], string[]> = { model: [], en: [], mo: [], enMo: [] };
const ROTULO = { model: ['Modelo', 'Todos'], en: ['Se usa en', 'Todos'], mo: ['Órdenes', 'Todas'], enMo: ['Orden del ensamble', 'Todas'] } as const;

/** Órdenes que ya no tienen piezas en el WIP (sin esto parecían perdidas) o con piezas embarcadas. */
function Terminadas({ os }: { os: OrdenSub[] }) {
  if (!os.length) return null;
  return (
    <details className="yc-card yc-pad app-sec"><summary><b>{`Órdenes usadas o embarcadas (${os.length})`}</b></summary>
      <p className="app-muted">Las que ya no vienen en el WIP o tienen piezas embarcadas: su ensamble ya no viene en el WIP. Con un WIP parcial salen de más.</p>
      <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Órdenes usadas o embarcadas"><table className="yc-table">
        <thead><tr><th>Orden</th><th>Modelo</th><th className="num">Piezas usadas</th><th className="num" title="Su ensamble ya no viene en el WIP">Embarcadas</th><th>Se usa en</th><th>Última</th></tr></thead>
        <tbody>{os.map((o) => <tr key={`${o.model}|${o.mo}`}><td className="code">{o.mo}</td><td className="code">{o.model}</td><td className="num">{n(o.usadas)}</td><td className="num">{n(o.embarcadas)}</td><td className="code">{o.en.join(', ') || '—'}</td><td>{o.ultima.slice(0, 16) || '—'}</td></tr>)}</tbody>
      </table></div>
    </details>
  );
}

function SinConsumir({ dias, err, vista, f, setF }: { dias?: SubDia[]; err?: string; vista?: ReactNode; f: typeof SIN; setF: (f: typeof SIN) => void }) {
  const { read } = useWip(true), vinc = useApp((s) => s.files.VINCULOS), wipMo = useApp((s) => s.files.WIPMO);
  const [ver, setVer] = useState<VerSub>();
  // todas las órdenes de subensamble: las del WIP, las que ya no vienen y las de los días guardados
  const todas = useMemo(() => {
    if (!vinc) return [];
    const ps = read ? [...read.piezas, ...read.terminadas, ...read.ocultas] : [], os = ordenesSub(sinRegresos(enlaces(vinc), ps), ps, new Set(vinc.rows.map((r) => String(r[vinc.headers.findIndex((h) => h.toUpperCase() === 'MODEL_NAME')] ?? '').trim()).filter(Boolean)));
    const hay = new Set(os.map((o) => o.mo)), mas = [...new Map((dias ?? []).filter((d) => d.orden && !hay.has(d.orden)).map((d) => [d.orden, { mo: d.orden, model: d.modelo, usadas: 0, enWip: 0, en: [], enMo: [], embarcadas: 0, ultima: '' }])).values()];
    return [...os, ...mas];
  }, [read, vinc, dias]);
  const { lista, opciones, activos } = useMemo(() => facetas(todas, CAMPOS, f, (o, k) => o[k]), [todas, f]), mos = useMemo(() => (activos ? [...lista.map((o) => o.mo), ''] : []), [lista, activos]); // el «»: con filtros y sin órdenes no son todas
  const usaEn = useMemo(() => { const m = new Map<string, string[]>(); for (const o of todas) m.set(o.model, [...new Set([...(m.get(o.model) ?? []), ...o.en])]); return m; }, [todas]);
  const completo = !!read && !(read.base && !read.terminadas.length); // sin las terminadas, todo ensamble en stock parecería embarcado
  const calcula = useMemo(() => { if (!read || !vinc) return undefined; const ps = [...read.piezas, ...read.terminadas, ...read.ocultas], os = wipMo ? readWipMo(wipMo) : []; return (de: string[]) => subensambles(ps, vinc, os, de); }, [read, vinc, wipMo]);
  const total = useMemo(() => calcula?.([]), [calcula]), d = useMemo(() => (mos.length ? calcula?.(mos) : total), [calcula, total, mos]);
  const sinPiezas = d ? f.mo.filter((mo) => !d.grupos.some((g) => g.ordenes.some((o) => o.mo === mo))) : [];
  // las tarjetas también abren sus series; en 0 no hay qué abrir
  const abre = (titulo: string, t: TipoSub) => (d?.[t] ? () => setVer({ titulo, ps: d.libres.filter((p) => tipoSub(p.station) === t) }) : undefined);
  const carga = <Link to="/wip/carga">Cargar archivos</Link>;
  return (
    <>
      <PageHead title="Subensambles" sub="Piezas que aún no se usan en un ensamble, por orden y estación"><Link className="yc-btn yc-btn-secondary" to="/wip/ensambles">Stock y ensamble</Link></PageHead>
      {vista}
      {todas.length > 0 && <section className="yc-card app-wip-filters" aria-label="Filtros">
        {CAMPOS.map((k) => <MultiSelect key={k} label={ROTULO[k][0]} todos={ROTULO[k][1]} value={f[k]} options={opciones[k]} onChange={(v) => setF({ ...f, [k]: v })} />)}
        {activos > 0 && <Button variant="quiet" className="app-wip-clear" onClick={() => setF(SIN)}><span>Quitar filtros</span>{` (${activos})`}</Button>}
        <OtrasAreas mos={[...new Set([...f.mo, ...f.enMo])]} />
      </section>}
      {!vinc ? <p className="yc-card app-empty">Falta el archivo de vínculos (qué series ya se usaron). Súbelo en {carga}.</p>
        : read === undefined ? <Esqueleto />
        : !read || read.missing.length ? <p className="yc-card app-empty">Falta el WIP por pieza. Súbelo en {carga}.</p>
        : !d?.enWip ? <p className="yc-card app-empty">El WIP no trae piezas de los modelos del archivo de vínculos. Revisa los dos archivos en {carga}.</p> : <>
          <p className="app-muted">{`WIP ${read.corte.slice(0, 16)} · vínculos ${vinc.loadedAt} · ${n(d.consumidas)} piezas del WIP ya consumidas, fuera de la tabla`}</p>
          {!completo && <p className="app-muted" role="status">El corte guardado no trae las piezas terminadas: el stock sale en cero. Carga el WIP para verlo.</p>}
          <div className="yc-grid-kpi">
            <KpiTile label="En stock" value={n(d.stock)} sub="sin usar en un ensamble" onClick={abre('En stock', 'stock')} />
            {d.posibles.map((p) => <KpiTile key={p.modelos.join()} label="Ensambles posibles" value={n(p.n)} sub={`con el stock de ${p.modelos.join(' + ')}`} />)}
            {completo && <KpiTile label="Embarcadas" value={n(lista.reduce((s, o) => s + o.embarcadas, 0))} sub="su ensamble ya no viene en el WIP" />}
            <KpiTile label="En proceso" value={n(d.proceso)} sub="en línea o en bonepile" onClick={abre('En proceso', 'proceso')} />
            <KpiTile label="En reparación" value={n(d.rep)} sub="estaciones R_" onClick={abre('En reparación', 'rep')} />
            <KpiTile label="Retenidas" value={n(d.hold)} sub="estaciones HOLD- y stock con falla" onClick={abre('Retenidas', 'hold')} />
          </div>
          {sinPiezas.length > 0 && <p className="app-muted" role="status">{`Sin piezas libres en este WIP (${sinPiezas.length}): ${sinPiezas.join(', ')}`}</p>}
          {d.grupos.length > 0 && <MatrizSub d={d} extra={wipMo ? 'mo' : undefined} usaEn={usaEn} onVer={setVer} />}
          {!wipMo && <p className="app-muted">Con el WIP por orden cargado se agregan la cantidad de cada orden y lo que falta por iniciar.</p>}
        </>}
      {completo && <Terminadas os={lista.filter((o) => (o.usadas && !o.enWip) || o.embarcadas)} />}
      <SubHistorial todas={dias} err={err} mos={mos} />
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
