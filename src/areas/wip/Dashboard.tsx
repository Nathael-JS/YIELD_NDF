// Dashboard de WIP: la vista de entrada del área. Con el último corte guardado en la base (o, sin base, con el WIP cargado aquí):
// cuánto hay, desde hace cuánto (semáforo) y dónde está, en el flujo Process Stage → Board → Station. Tocar un ícono abre sus seriales.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Ampliable, Badge, Button, KpiTile, Select } from '../../components/ui.tsx';
import { Graficas } from './Graficos.tsx';
import Produccion, { type ResumenProd } from './Produccion.tsx';
import { useT } from '../../lib/i18n.ts';
import { FlowMap, RouteMap, UnitIcon } from '../../components/flow.tsx';
import { loadWipCorte, loadWipCortes, loadWipFlujo, loadWipRutas, type FiltrosPiso, type WipCorte, type WipDetalle, type WipResumen, type WipRuta } from '../../lib/db.ts';
import { mapaDe } from '../../lib/ruta.ts';
import { claveTurno, contra, desfasados, detalleWip, filtrar, flujoDe, local, lugarDe, nivel, readWip, semana, turno, urgente, type Filtro, type Paso } from '../../lib/wip.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import { Apartado, Cuello, deLista, dur, FILTRO0, Filtros, n, QuitarFiltros, Seriales, type Lista } from './wipParts.tsx';
import { useFiltro } from '../../lib/filtro.ts';

export type P = WipDetalle[number];
interface Datos { fuente: 'base' | 'archivo'; dueno?: string; corte: string; archivo: string; piezas: P[]; terminadas: number; fin: P[]; antes?: { corte: string; resumen: WipResumen }; turnoAnt?: { corte: string; resumen: WipResumen }; aviso?: string }
export const ms = (s: string) => Date.parse(`${s.replace(' ', 'T')}Z`); // horas de planta, como local()
const TURNO = { T1: 'Turno 1 · 07:00–15:00', T2: 'Turno 2 · 15:00–22:30', pendiente: 'Turno pendiente · 22:30–07:00' };
const SEM = [['ok', 'Menos de 2 h'], ['warn', '2 a 20 h'], ['bad', '20 a 100 h'], ['urg', 'Más de 100 h · urgente']] as const;
/** Las dos estaciones con más piezas del grupo, para decir dónde se juntan. */
const masEn = (ps: { station: string }[]) => { const c = new Map<string, number>(); for (const p of ps) c.set(p.station, (c.get(p.station) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s]) => s).join(' y '); };
const grupo = (h: number) => (urgente(h) ? 'urg' : nivel(h));
/** El último corte de cada fecha y turno (los cortes vienen del más nuevo al más viejo): para ver un día o turno anterior. */
export const porTurno = (cs: WipCorte[]) => {
  const vistos = new Set<string>();
  // del turno, el más nuevo entre los de más piezas (un WIP de una orden no tapa al total del mismo turno)
  const mayor = new Map<string, number>(); for (const c of cs) { const k = c.corte.slice(0, 10) + turno(c.corte); mayor.set(k, Math.max(mayor.get(k) ?? 0, c.piezas + c.terminadas)); }
  return cs.filter((c) => { const k = c.corte.slice(0, 10) + turno(c.corte); return c.piezas + c.terminadas >= mayor.get(k)! / 2 && !vistos.has(k) && vistos.add(k); }).slice(0, 60)
    .map((c) => ({ value: String(c.id), label: `${c.corte.slice(8, 10)}/${c.corte.slice(5, 7)} · ${{ T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' }[turno(c.corte)]} · ${c.corte.slice(11, 16)}` }));
};
/** El último corte de la base (o el elegido: `sel` = id, el último de un turno pasado); sin base o sin cortes, el WIP cargado en este equipo. */
export function useDatos(sel = 0, dueno?: string) {
  const usuario = useApp((s) => s.cuenta.usuario), file = useApp((s) => s.files.WIP), [d, setD] = useState<Datos | null>(), [pasos, setPasos] = useState<Paso[]>([]), [fallo, setFallo] = useState<string>(), [rutas, setRutas] = useState<WipRuta[]>([]), [cortes, setCortes] = useState<WipCorte[]>([]), [antiguo, setAntiguo] = useState<Datos | null>(null), [duenos, setDuenos] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    const delArchivo = (aviso?: string): Datos | null => {
      if (!file) return null;
      const r = readWip(file, file.cargado);
      return r.missing.length ? null : { fuente: 'archivo', corte: (r.corte || r.ultimo).slice(0, 16), archivo: file.name, piezas: detalleWip(r.piezas), terminadas: r.terminadas.length, fin: detalleWip(r.terminadas), aviso };
    };
    loadWipFlujo().then((f) => setPasos(f.pasos), () => {});
    loadWipRutas().then(setRutas, () => {});
    const sinBase = (e: Error) => { setFallo(e.message); setD(delArchivo(`Sin conexión con la base (${e.message}): se muestra el WIP cargado en este equipo.`)); };
    loadWipCortes().then(async (todos) => {
      // la serie es la del dueño del último corte (con acceso compartido o como administrador se ven varios: no se mezclan)
      // la serie de un solo dueño (no se mezclan): la elegida; si no, la propia (también la del administrador); si no hay, la más reciente
      const yo = usuario && todos.some((c) => c.dueno === usuario) ? usuario : todos[0]?.dueno, de = dueno !== undefined && todos.some((c) => c.dueno === dueno) ? dueno : yo;
      const cs = todos.filter((c) => c.dueno === de), propio = todos.find((c) => c.dueno === (usuario ?? yo));
      setDuenos([...new Map(todos.map((c) => [c.dueno, c.usuario])).entries()].map(([value, nombre]) => ({ value, label: value ? `${nombre} (${value})${value === usuario ? ' · tú' : ''}` : 'Sin dueño (antes de 0.61)' })));
      setCortes(cs);
      if (!cs.length) return setD(delArchivo());
      // el WIP cargado aquí es de antes del último corte guardado de esta cuenta: datos antiguos, a la vista solo si se piden
      const loc = delArchivo();
      setAntiguo(loc && propio && loc.corte < propio.corte.slice(0, 16) ? { ...loc, aviso: `Datos antiguos: el WIP cargado en este equipo (corte ${loc.corte}) es anterior a tu último corte guardado (${propio.corte}).` } : null);
      // el anterior para el cambio: sin los desfasados (cargados fuera de orden)
      const k = Math.max(0, cs.findIndex((x) => x.id === sel)), c0 = cs[k];
      const desf = desfasados(cs), prev = cs.slice(k + 1).find((x) => !desf.has(x.id));
      // el último corte del turno anterior (otra fecha o turno que el de este corte)
      const ta = cs.slice(k + 1).find((x) => !desf.has(x.id) && claveTurno(x.corte) !== claveTurno(c0.corte));
      const [c, a, b] = await Promise.all([loadWipCorte(c0.id, true), prev ? loadWipCorte(prev.id).catch(() => undefined) : undefined,
        ta && ta.id !== prev?.id ? loadWipCorte(ta.id).catch(() => undefined) : undefined]);
      const antes = a && prev && { corte: prev.corte, resumen: a.resumen }, rt = ta && (ta.id === prev?.id ? a : b), turnoAnt = rt && ta && { corte: ta.corte, resumen: rt.resumen };
      setD(c.detalle?.length ? { fuente: 'base', dueno: c0.dueno, corte: c0.corte, archivo: c0.archivo, piezas: c.detalle!, terminadas: c0.terminadas, fin: c.fin ?? [], antes, turnoAnt }
        : k === 0 && delArchivo('El último corte de la base es de antes de 0.45 y no trae sus piezas.') || { fuente: 'base', dueno: c0.dueno, corte: c0.corte, archivo: c0.archivo, piezas: [], terminadas: c0.terminadas, fin: [],
          aviso: k ? 'Este corte es de antes de 0.64: solo guardó su resumen, sin piezas. Desde 0.64 se guarda el último de cada turno.' : 'El último corte de la base no trae sus piezas: vuelve a cargar el WIP.' });
    }).catch(sinBase); // también si falla leer el corte (dentro del then)
  }, [file, usuario, sel, dueno]);
  return { d, pasos, fallo, rutas, cortes, antiguo, duenos };
}

/** `dueno`, `etapa` y `filtros` (modelo, MO, estación): de quién y qué muestra (pantallas de piso); `tabla`: solo «Por etapa y board» (TV). */
export default function Dashboard({ dueno, etapa, filtros, tabla }: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; tabla?: boolean } = {}) {
  const tr = useT(), graf = useLocation().hash === '#graficos', ir = useNavigate(); // los gráficos se abren con su botón o con /wip#graficos
  const [quien, setQuien] = useState<string | undefined>(dueno), [sel, setSel] = useState(0), datos = useDatos(sel, quien), { pasos, fallo, rutas, antiguo, cortes, duenos } = datos, [verAntiguo, setVerAntiguo] = useState(false), d = verAntiguo && antiguo ? antiguo : datos.d, [f, setF] = useFiltro<Filtro>(dueno === undefined ? 'wip-dashboard' : null, { ...FILTRO0, ...filtros, stage: etapa ? [etapa] : [] }), [ver, setVer] = useState<{ titulo: string; ps: P[] }>(), [lista, setLista] = useFiltro<Lista>(dueno === undefined ? 'wip-dashboard-lista' : null, 'linea');
  // simple (0.88): filtros y corte se abren a pedido; el detalle (producción por hora, terminadas) se recuerda abierto o cerrado en el equipo
  const [panel, setPanel] = useState<'' | 'filtros' | 'corte'>(''), [resumen, setProd] = useState<ResumenProd & { corte: string }>();
  // en pantallas de piso (con `dueno`) nadie toca: el detalle va siempre abierto
  const [detalle, setDetalle] = useState(() => { if (dueno !== undefined) return true; try { return localStorage.getItem('yc-db-detalle') === '1'; } catch { return false; } });
  const mas = useRef<HTMLDetailsElement>(null);
  const filtrado = useMemo(() => filtrar(d?.piezas ?? [], pasos, f), [d, pasos, f]);
  // «En STOCKIN» (paradas o armado terminado) con los mismos filtros, salvo la estación
  const fin = useMemo(() => filtrar(d?.fin ?? [], pasos, { ...f, station: [] }).ps, [d, pasos, f]);
  // el corte anterior con el mismo filtro y solo los modelos de este corte (un WIP de una orden no se compara con el general);
  // por orden no se puede: el resumen guardado es por estación × modelo
  // las rutas son generales: siempre completas (todas sus estaciones), con las piezas que dejan los filtros
  const mapas = useMemo(() => rutas.map((r) => ({ r, mapa: mapaDe(r, filtrado.ps, (s) => lugarDe(pasos, '', s)) })), [rutas, filtrado, pasos]);
  const filasDe = (r: WipResumen) => {
    const modelos = new Set(d!.piezas.map((p) => p.model));
    return filtrar(r.filter((x) => modelos.has(x.modelo)).map((x) => ({ model: x.modelo, mo: '', station: x.estacion, piezas: x.piezas })), pasos, f).ps;
  };
  const antes = useMemo(() => (!d?.antes || f.mo.length ? undefined : filasDe(d.antes.resumen).reduce((t, r) => t + r.piezas, 0)), [d, pasos, f]); // eslint-disable-line react-hooks/exhaustive-deps
  // contra el turno anterior: el mismo filtro (sin orden) sobre el resumen de su último corte
  const vsTurno = useMemo(() => (!d?.turnoAnt || f.mo.length ? undefined : contra(filtrado.ps, filasDe(d.turnoAnt.resumen))), [d, pasos, f, filtrado]); // eslint-disable-line react-hooks/exhaustive-deps
  if (d === undefined) return <><PageHead title="Resumen" /><p className="app-muted">Cargando el último corte…</p></>;
  if (!d) return (
    <>
      <PageHead title="Resumen" sub="Cuánto hay en proceso y dónde está" />
      <p className="yc-card app-empty">{fallo ? <>No se pudo leer el último corte de la base ({fallo}). Carga el WIP en <Link to="/wip/carga">Cargar archivos</Link> para verlo desde este equipo.</>
        : <>Aún no hay un WIP guardado. Carga el reporte en <Link to="/wip/carga">Cargar archivos</Link>: se guarda solo y aparece aquí.</>}</p>
    </>
  );
  const { ps, opciones, activos } = filtrado, t = turno(d.corte), edad = (ms(local()) - ms(d.corte)) / 36e5;
  const { stages, piezasDe } = flujoDe(pasos, deLista(ps, lista), deLista(d.piezas, lista)), urg = ps.filter((p) => urgente(p.hours)), bloq = ps.filter((p) => p.blocked);
  const prom = ps.length ? ps.reduce((a, p) => a + p.hours, 0) / ps.length : 0;
  const porEst = new Map<string, P[]>(); for (const p of ps) { const xs = porEst.get(p.station); if (xs) xs.push(p); else porEst.set(p.station, [p]); }
  const acumula = [...porEst].sort((a, b) => b[1].length - a[1].length).slice(0, 6);
  const abrirDetalle = (v: boolean) => { setDetalle(v); if (dueno === undefined) try { localStorage.setItem('yc-db-detalle', v ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  // el resumen es del corte que se ve (con datos locales no hay Produccion) y solo si hubo movimientos
  // alertas de datos: solo del último corte guardado. Incompleto: menos de la mitad de piezas que el anterior (la misma regla de porTurno)
  const vigente = !sel && !verAntiguo && d.fuente === 'base', antesN = d.antes?.resumen.reduce((t, r) => t + r.piezas, 0) ?? 0;
  const incompleto = vigente && d.piezas.length > 0 && d.piezas.length < antesN / 2, sinCargar = vigente && edad >= 2 && turno(local()) !== 'pendiente';
  const prod = resumen?.corte === d.corte && resumen.total ? resumen : undefined;
  const arbol = (
    <Ampliable label="el flujo por etapa y board" className="app-db-tree">
      <div className="app-db-tree-t">
        <h3 className="app-h3">{lista === 'linea' ? 'Por etapa y board' : 'Reparación y hold, por etapa y board'} {!pasos.length && <span className="app-muted">(sin estructura de flujo en la base)</span>}</h3>
        {!tabla && <Apartado v={lista} set={setLista} ps={ps} />}
      </div>
      <FlowMap stages={stages} onPick={(stage, board, station) => setVer({ titulo: `${station} · ${board || stage}`, ps: piezasDe(stage, board, station) })} />
    </Ampliable>
  );
  // en la TV (`tabla`) solo el flujo por etapa y board
  if (tabla) return <section className="yc-card yc-pad app-db-solo" aria-label="Por etapa y board">{arbol}</section>;
  return (
    <>
      <PageHead title="Resumen" sub="Toca una cifra para ver sus seriales">
        {/* unslop: una sola acción principal */}
        <Button variant="quiet" aria-expanded={graf} onClick={() => ir({ hash: graf ? '' : 'graficos' }, { replace: true })}>{tr(graf ? 'Ocultar gráficos' : 'Gráficos')}</Button>
        <Link className="yc-btn yc-btn-secondary" to="/wip/piezas">{tr('Ver pieza por pieza')}</Link>
        <Link className="yc-btn yc-btn-primary" to="/wip/carga">{tr('Cargar WIP')}</Link>
      </PageHead>
      {/* shortcut: la frase lleva cifras dentro y se queda en español con el idioma en inglés; traducirla con un patrón si se pide */}
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          <p className="app-db-frase">Hay <em>{n(ps.length)} {ps.length === 1 ? 'pieza' : 'piezas'}</em> en proceso{activos ? ' con los filtros' : ''}
            {urg.length ? <> y <span className="is-warn">{n(urg.length)} {urg.length === 1 ? 'lleva' : 'llevan'} más de 100 h</span></> : ', ninguna con más de 100 h'}.</p>
          <p className="app-muted">{tr(sel ? 'Corte elegido' : 'Último corte')} <span className="app-mono">{d.corte}</span> · {TURNO[t]} · {semana(d.corte)[1]} · <span className={edad > 24 ? 'is-warn' : undefined}>{edad < 1 ? 'hace menos de 1 h' : `hace ${dur(edad)}`}</span> · {d.fuente === 'base' ? 'guardado en la base' : 'cargado en este equipo'}</p>
        </div>
        <div className="yc-row">
          <Button aria-expanded={panel === 'filtros'} onClick={() => setPanel(panel === 'filtros' ? '' : 'filtros')}>{tr('Filtros')}{activos + (lista === 'linea' ? 0 : 1) > 0 && <b className="app-db-n">{activos + (lista === 'linea' ? 0 : 1)}</b>}</Button>
          {(duenos.length > 1 || porTurno(cortes).length > 1) && <Button aria-expanded={panel === 'corte'} onClick={() => setPanel(panel === 'corte' ? '' : 'corte')}>{tr('Cambiar corte')}</Button>}
        </div>
      </section>
      {panel === 'corte' && (
        <section className="yc-card app-db-head" aria-label="Corte">
          {duenos.length > 1 && <Select label={tr('WIP de')} value={d.dueno ?? ''} onChange={(x) => { setQuien(x); setSel(0); }} options={duenos} />}
          {porTurno(cortes).length > 1 && <Select label={tr('Ver fecha y turno')} value={String(sel)} onChange={(v) => setSel(Number(v))} options={[{ value: '0', label: 'Último corte' }, ...porTurno(cortes)]} />}
        </section>
      )}
      {panel === 'filtros' && (
        <section className="yc-card app-wip-filters" aria-label="Filtros">
          <Filtros f={f} set={setF} opciones={opciones} conFlujo={pasos.length > 0} />
          <QuitarFiltros n={activos + (lista === 'linea' ? 0 : 1)} onClick={() => { setF(FILTRO0); setLista('linea'); }} />
        </section>
      )}
      {d.aviso && <p className="app-muted" role="status"><Badge tone="warn">{verAntiguo ? 'Datos antiguos' : 'Aviso'}</Badge> {d.aviso}</p>}
      {antiguo && (
        <p className="app-muted yc-row" role="status">
          {!verAntiguo && <><Badge tone="info">WIP de este equipo</Badge> El archivo cargado aquí (corte {antiguo.corte}) es anterior al último corte guardado: son datos antiguos.</>}
          <Button variant="quiet" onClick={() => setVerAntiguo(!verAntiguo)}>{verAntiguo ? 'Ver el último corte' : 'Ver datos antiguos'}</Button>
        </p>
      )}

      {graf && <Graficas ps={ps} corte={d.corte} onFiltrar={(dim, v) => { setF({ ...f, [dim]: [v] }); setPanel('filtros'); }} />}
      <Cuello ps={ps} onVer={(titulo, xs) => setVer({ titulo, ps: xs })} />
      <section className="yc-card yc-pad app-db-flow" aria-label={tr('Dónde están')}>{arbol}</section>
      <div className="app-db-tres">
        <KpiTile label={tr('En proceso')} value={n(ps.length)} onClick={ps.length ? () => setVer({ titulo: 'En proceso', ps }) : undefined} delta={antes !== undefined ? ps.length - antes : undefined} deltaLabel={d.antes && `desde el corte ${d.antes.corte.slice(0, 10) === d.corte.slice(0, 10) ? `de las ${d.antes.corte.slice(11, 16)}` : d.antes.corte.slice(0, 16)}`} good={false} />
        {prod && prod.total > 0
          ? <KpiTile label={tr('Avanzaron este turno')} value={n(prod.total)} sub={`${n(Math.round(prod.prom))} por hora en promedio${prod.mejor ? ` · la mejor fue a las ${prod.mejor}` : ''}`} />
          : <KpiTile label={tr('Bloqueadas')} value={n(bloq.length)} onClick={bloq.length ? () => setVer({ titulo: 'Bloqueadas', ps: bloq }) : undefined} />}
        <KpiTile label={tr('Tiempo promedio')} value={dur(prom)} sub="Desde que la pieza llegó a su estación" />
      </div>
      {vsTurno && d.turnoAnt && (
        <section className="yc-card app-db-vs" aria-labelledby="vs-t">
          <div>
            <h2 id="vs-t" className="app-h3">{tr('Contra el turno anterior')}</h2>
            <p className="app-muted">{TURNO[turno(d.turnoAnt.corte)]} · corte <span className="app-mono">{d.turnoAnt.corte.slice(0, 16)}</span></p>
          </div>
          <p className="app-db-vs-n"><span className="app-mono">{n(vsTurno.antes)}</span> → <span className="app-mono">{n(ps.length)}</span>
            {vsTurno.cambio ? <b className={vsTurno.cambio > 0 ? 'is-up' : 'is-down'}>{vsTurno.cambio > 0 ? '▲ +' : '▼ −'}{n(Math.abs(vsTurno.cambio))}</b> : <b>{tr('igual')}</b>}</p>
          <ul className="app-db-vs-st" aria-label="Estaciones que más cambiaron">
            {vsTurno.sube.map(([st, x]) => <li key={st} className="is-up"><span className="app-mono">{st}</span> +{n(x)}</li>)}
            {vsTurno.baja.map(([st, x]) => <li key={st} className="is-down"><span className="app-mono">{st}</span> −{n(-x)}</li>)}
          </ul>
        </section>
      )}

      {(incompleto || sinCargar || urg.length > 0 || bloq.length > 0 || (prod?.estimadas ?? 0) > 0 || (prod?.muertas ?? 0) > 0) && (
        <section className="yc-card app-db-aten" aria-labelledby="aten-t">
          <h2 id="aten-t" className="app-h3">{tr('Pide atención')}</h2>
          <ul>
            {incompleto && <li className="is-warn"><i aria-hidden>½</i><span><strong>{`El último WIP trae ${n(d.piezas.length)} piezas; el anterior, ${n(antesN)}`}</strong><small>Puede ser de una sola orden o venir incompleto: las cifras de aquí son solo de ese archivo</small></span><Link className="yc-link" to="/wip/carga">Cargar WIP →</Link></li>}
            {sinCargar && <li className="is-info"><i aria-hidden>i</i><span><strong>{`${dur(edad)} sin cargar un WIP`}</strong><small>Lo que ves es de ese corte: lo que se movió después no aparece</small></span><Link className="yc-link" to="/wip/carga">Cargar WIP →</Link></li>}
            {urg.length > 0 && <li className="is-bad"><i aria-hidden>!</i><span><strong>{n(urg.length)} {urg.length === 1 ? 'pieza lleva' : 'piezas llevan'} más de 100 h</strong><small>La mayoría en {masEn(urg)}</small></span><button type="button" className="yc-link" onClick={() => setVer({ titulo: 'Urgentes · más de 100 h', ps: urg })}>Ver piezas →</button></li>}
            {bloq.length > 0 && <li className="is-warn"><i aria-hidden>⏸</i><span><strong>{n(bloq.length)} {bloq.length === 1 ? 'pieza bloqueada' : 'piezas bloqueadas'}</strong><small>No pueden avanzar hasta que se liberen · la mayoría en {masEn(bloq)}</small></span><button type="button" className="yc-link" onClick={() => setVer({ titulo: 'Bloqueadas', ps: bloq })}>Ver piezas →</button></li>}
            {(prod?.muertas ?? 0) > 0 && <li className="is-warn"><i aria-hidden>–</i><span><strong>{prod!.muertas} {prod!.muertas === 1 ? 'hora' : 'horas'} sin movimiento en el turno</strong><small>Ninguna pieza avanzó de estación</small></span><button type="button" className="yc-link" onClick={() => { abrirDetalle(true); setTimeout(() => mas.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }}>Ver por hora →</button></li>}
            {(prod?.estimadas ?? 0) > 0 && <li className="is-info"><i aria-hidden>i</i><span><strong>{prod!.estimadas === 1 ? '1 hora es un estimado' : `${prod!.estimadas} horas son un estimado`}</strong><small>No se cargó un WIP en esa hora: cuenta solo la última llegada de cada pieza. Carga uno cada hora para verlo real.</small></span><Link className="yc-link" to="/wip/carga">Cargar WIP →</Link></li>}
          </ul>
        </section>
      )}

      <section className="yc-card yc-pad app-db-sem" aria-labelledby="sem-t">
        <div className="app-db-sem-main">
        <h2 id="sem-t" className="app-h3">{tr('Desde hace cuánto están en su estación')}</h2>
        {/* misma escala de color que los íconos (semáforo), no la de las gráficas */}
        <div className="app-db-bar" role="img" aria-label={SEM.map(([k, label]) => `${label}: ${ps.filter((p) => grupo(p.hours) === k).length}`).join(', ')}>
          {SEM.map(([k]) => <span key={k} className={`is-${k}`} style={{ flexGrow: ps.filter((p) => grupo(p.hours) === k).length }} />)}
        </div>
        <ul className="app-db-units">{SEM.map(([k, label]) => {
          const xs = ps.filter((p) => grupo(p.hours) === k);
          return (
            <li key={k}>
              <UnitIcon tone={k === 'urg' ? 'bad' : k} urgent={k === 'urg' && xs.length > 0} n={xs.length} label={`${label}: ${xs.length} piezas. Ver seriales`}
                onClick={xs.length ? () => setVer({ titulo: label, ps: xs }) : undefined} />
              <span>{label}<small>{ps.length ? Math.round((xs.length / ps.length) * 100) : 0} %</small></span>
            </li>
          );
        })}</ul>
        </div>
        {/* unslop B: dónde se acumula, cada barra partida por antigüedad (la misma escala de color) */}
        {acumula.length > 0 && (
          <div className="app-db-acum">
            <h3 className="app-h3">{tr('Dónde se acumula')}</h3>
            <ol>{acumula.map(([st, xs]) => (
              <li key={st}><button type="button" onClick={() => setVer({ titulo: st, ps: xs })} aria-label={`${st}: ${xs.length} · ${tr('Ver seriales')}`}>
                <span className="app-mono">{st}</span>
                <span className="app-db-acum-bar" style={{ inlineSize: `${(xs.length / acumula[0][1].length) * 100}%` }}>{SEM.map(([k]) => <i key={k} className={`is-${k}`} style={{ flexGrow: xs.filter((p) => grupo(p.hours) === k).length }} />)}</span>
                <b className="app-mono">{n(xs.length)}</b>
              </button></li>
            ))}</ol>
          </div>
        )}
      </section>

      <details ref={mas} className="yc-card app-db-mas" open={detalle} onToggle={(e) => abrirDetalle((e.currentTarget as HTMLDetailsElement).open)}>
        <summary><span><b>{tr('Producción por hora')}</b> · <span>y piezas en STOCKIN</span></span></summary>
        <div className="app-db-mas-body">
          <div className="app-db-cifras">
            {/* los cortes de antes de 0.53 no traen las terminadas: solo el número, sin filtro */}
            {d.fin.length || !d.terminadas ? <KpiTile label="En STOCKIN" value={n(fin.length)} onClick={fin.length ? () => setVer({ titulo: 'En STOCKIN (paradas antes de otra línea o armado terminado)', ps: fin }) : undefined} />
              : <KpiTile label="En STOCKIN" value={n(d.terminadas)} />}
          </div>
          {d.fuente === 'base' && <Produccion key={d.corte} corte={d.corte} dueno={d.dueno} conCorte={new Set(cortes.map((c) => c.corte.slice(0, 13)))} onResumen={(r) => setProd({ ...r, corte: d.corte })} />}
        </div>
      </details>

      <details className="yc-card app-db-mas">
        <summary><span><b>{tr('Rutas completas')}</b> · <span>{rutas.length ? 'todas las estaciones en orden, con su reparación' : 'aún no hay ninguna'}</span></span></summary>
        <div className="app-db-mas-body app-db-flow">
          {mapas.map(({ r, mapa }) => (
            <div key={r.model} className="app-db-route">
              <h3 className="app-h3">Ruta {r.model} <span className="app-muted">· {n(mapa.nodes.reduce((t, x) => t + x.n + (x.rep?.n ?? 0), 0))} piezas en la ruta</span></h3>
              <RouteMap title={`Ruta ${r.model}`} {...mapa} onPick={(st) => setVer({ titulo: `${st} · ruta ${r.model}`, ps: mapa.piezasDe(st) })} />
            </div>
          ))}
          {mapas.length > 0 && <p className="app-muted app-db-route-leg">La raya de arriba es el tiempo en la estación · ↩ piezas en su reparación (R_) y → el paso al que vuelven · ↷ salto de la línea · los filtros cambian los conteos, no la ruta</p>}
          {!rutas.length && <p className="app-muted">Sin rutas de flujo: agrégalas desde la imagen del MES en <Link to="/base">Base de datos</Link>.</p>}
        </div>
      </details>
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
