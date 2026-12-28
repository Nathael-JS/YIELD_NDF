// Resumen de WIP: la vista de entrada del área. Con el último corte guardado en la base (o, sin base, con el WIP cargado aquí) responde
// una sola pregunta: ¿hay demasiado WIP o está fluyendo? Un titular, tres gráficas (tendencia contra el tope, dónde se acumula y las 5 piezas
// más antiguas) y hasta tres hallazgos. Lo demás (gráficos, flujo por etapa y rutas) está en «Más detalle», cerrado.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Ampliable, Badge, Button, Select } from '../../components/ui.tsx';
import { Graficas } from './Graficos.tsx';
import { TrendChart } from '../../components/charts.tsx';
import { META_WIP } from '../../lib/tcqs.ts';
import { useT } from '../../lib/i18n.ts';
import { FlowMap, RouteMap } from '../../components/flow.tsx';
import { loadWipCorte, loadWipCortes, loadWipFlujo, loadWipRutas, type FiltrosPiso, type WipCorte, type WipDetalle, type WipResumen, type WipRuta } from '../../lib/db.ts';
import { mapaDe } from '../../lib/ruta.ts';
import { SEMAFORO, TURNOS } from '../../lib/tiempos.ts';
import { claveTurno, contra, cuello, desfasados, detalleWip, filtrar, flujoDe, local, lugarDe, nivel, readWip, rumboWip, semana, sinHuecos, turno, urgente, type Filtro, type Paso } from '../../lib/wip.ts';
import { PageHead, useMenu } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import { Apartado, deLista, dur, FILTRO0, Filtros, n, QuitarFiltros, Seriales, type Lista } from './wipParts.tsx';
import { useFiltro } from '../../lib/filtro.ts';

export type P = WipDetalle[number];
interface Datos { fuente: 'base' | 'archivo'; dueno?: string; corte: string; archivo: string; piezas: P[]; terminadas: number; fin: P[]; antes?: { corte: string; resumen: WipResumen }; turnoAnt?: { corte: string; resumen: WipResumen }; aviso?: string }
export const ms = (s: string) => Date.parse(`${s.replace(' ', 'T')}Z`); // horas de planta, como local()
const TURNO = { T1: TURNOS.T1.largo, T2: TURNOS.T2.largo, pendiente: 'Turno pendiente · 22:30–07:00' };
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
/** De quién es la serie que se ve sin elegir cuenta: la propia o, si no hay, la más reciente. */
export const serieDe = (todos: WipCorte[], usuario?: string) => (usuario && todos.some((c) => c.dueno === usuario) ? usuario : todos[0]?.dueno);
export function useDatos(sel = 0, dueno?: string) {
  const usuario = useApp((s) => s.cuenta.usuario), file = useApp((s) => s.files.WIP), [d, setD] = useState<Datos | null>(), [pasos, setPasos] = useState<Paso[]>([]), [fallo, setFallo] = useState<string>(), [rutas, setRutas] = useState<WipRuta[]>([]), [cortes, setCortes] = useState<WipCorte[]>([]), [antiguo, setAntiguo] = useState<Datos | null>(null), [duenos, setDuenos] = useState<{ value: string; label: string }[]>([]);
  useEffect(() => {
    let vivo = true; // si se elige otro corte o cuenta antes de que llegue este, no lo pisa
    const delArchivo = (aviso?: string): Datos | null => {
      if (!file) return null;
      const r = readWip(file, file.cargado);
      return r.missing.length ? null : { fuente: 'archivo', corte: (r.corte || r.ultimo).slice(0, 16), archivo: file.name, piezas: detalleWip(r.piezas), terminadas: r.terminadas.length, fin: detalleWip(r.terminadas), aviso };
    };
    loadWipFlujo().then((f) => vivo && setPasos(f.pasos), () => {});
    loadWipRutas().then((r) => vivo && setRutas(r), () => {});
    const sinBase = (e: Error) => { if (!vivo) return; setFallo(e.message); setD(delArchivo(`Sin conexión con la base (${e.message}): se muestra el WIP cargado en este equipo.`)); };
    loadWipCortes().then(async (todos) => {
      if (!vivo) return;
      setFallo(undefined);
      // la serie es la del dueño del último corte (con acceso compartido o como administrador se ven varios: no se mezclan)
      // la serie de un solo dueño (no se mezclan): la elegida; si no, la propia (también la del administrador); si no hay, la más reciente
      const yo = serieDe(todos, usuario), de = dueno !== undefined && todos.some((c) => c.dueno === dueno) ? dueno : yo;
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
      if (!vivo) return;
      const antes = a && prev && { corte: prev.corte, resumen: a.resumen }, rt = ta && (ta.id === prev?.id ? a : b), turnoAnt = rt && ta && { corte: ta.corte, resumen: rt.resumen };
      setD(c.detalle?.length ? { fuente: 'base', dueno: c0.dueno, corte: c0.corte, archivo: c0.archivo, piezas: c.detalle!, terminadas: c0.terminadas, fin: c.fin ?? [], antes, turnoAnt }
        : k === 0 && delArchivo('El último corte de la base es de antes de 0.45 y no trae sus piezas.') || { fuente: 'base', dueno: c0.dueno, corte: c0.corte, archivo: c0.archivo, piezas: [], terminadas: c0.terminadas, fin: [],
          aviso: k ? 'Este corte es de antes de 0.64: solo guardó su resumen, sin piezas. Desde 0.64 se guarda el último de cada turno.' : 'El último corte de la base no trae sus piezas: vuelve a cargar el WIP.' });
    }).catch(sinBase); // también si falla leer el corte (dentro del then)
    return () => { vivo = false; };
  }, [file, usuario, sel, dueno]);
  return { d, pasos, fallo, rutas, cortes, antiguo, duenos };
}

/** `dueno`, `etapa` y `filtros` (modelo, MO, estación): de quién y qué muestra (pantallas de piso); `tabla`: solo «Por etapa y board» (TV). */
export default function Dashboard({ dueno, etapa, filtros, tabla }: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; tabla?: boolean } = {}) {
  const tr = useT(), loc = useLocation(), graf = loc.hash === '#graficos', ir = useNavigate(), acciones = useMenu(), abre = (loc.state as { abre?: string } | null)?.abre; // los gráficos se abren con su botón o con /wip#graficos
  const [quien, setQuien] = useState<string | undefined>(dueno), [sel, setSel] = useState(0), datos = useDatos(sel, quien), { pasos, fallo, rutas, antiguo, cortes, duenos } = datos, [verAntiguo, setVerAntiguo] = useState(false), d = verAntiguo && antiguo ? antiguo : datos.d, [f, setF] = useFiltro<Filtro>(dueno === undefined ? 'wip-dashboard' : null, { ...FILTRO0, ...filtros, stage: etapa ? [etapa] : [] }), [ver, setVer] = useState<{ titulo: string; ps: P[] }>(), [lista, setLista] = useFiltro<Lista>(dueno === undefined ? 'wip-dashboard-lista' : null, 'linea');
  // simple (0.88): filtros y corte se abren a pedido; «Más detalle» también lo abre /wip#graficos
  const [panel, setPanel] = useState<'' | 'filtros' | 'corte'>(''), [detalle, setDetalle] = useState(graf), [callado, setCallado] = useState(false);
  useEffect(() => { if (abre === 'corte') { setPanel('corte'); ir(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]); // «Cambiar corte» desde Ctrl K
  const mas = useRef<HTMLDetailsElement>(null), listo = !!d;
  useEffect(() => { if (graf && listo) { setDetalle(true); requestAnimationFrame(() => mas.current?.scrollIntoView({ block: 'start' })); } }, [graf, listo]);
  const filtrado = useMemo(() => filtrar(d?.piezas ?? [], pasos, f), [d, pasos, f]);
  // las rutas son generales: siempre completas (todas sus estaciones), con las piezas que dejan los filtros
  const mapas = useMemo(() => rutas.map((r) => ({ r, mapa: mapaDe(r, filtrado.ps, (s) => lugarDe(pasos, '', s)) })), [rutas, filtrado, pasos]);
  // solo los modelos de este corte (un WIP de una orden no se compara con el general); por orden no se puede: el resumen guardado es por estación × modelo
  const filasDe = (r: WipResumen) => {
    const modelos = new Set(d!.piezas.map((p) => p.model));
    return filtrar(r.filter((x) => modelos.has(x.modelo)).map((x) => ({ model: x.modelo, mo: '', station: x.estacion, piezas: x.piezas })), pasos, f).ps;
  };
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
  const porEst = new Map<string, P[]>(); for (const p of ps) { const xs = porEst.get(p.station); if (xs) xs.push(p); else porEst.set(p.station, [p]); }
  // hasta 10 barras: con más estaciones, las menores van juntas en «Otras»
  const ests = [...porEst].sort((a, b) => b[1].length - a[1].length), otras = ests.length > 10 ? ests.splice(9) : [];
  if (otras.length) ests.push([`Otras (${otras.length})`, otras.flatMap(([, xs]) => xs)]);
  const mayorEst = Math.max(...ests.map(([, xs]) => xs.length)), viejas = [...ps].sort((a, b) => b.hours - a.hours).slice(0, 5);
  // un corte guardado sin sus piezas (antes de 0.64) solo trae su total: ese es el del titular
  const sinDetalle = d.fuente === 'base' && !d.piezas.length, cuantas = sinDetalle ? cortes.find((c) => c.corte === d.corte)?.piezas ?? 0 : ps.length;
  // incompleto: menos de la mitad que el anterior o que el mayor de los 3 turnos de antes (dos archivos parciales seguidos no se tapan entre sí)
  const vigente = !sel && !verAntiguo && d.fuente === 'base', deTurno = (cs: typeof cortes) => porTurno(cs).map(({ value }) => cortes.find((c) => String(c.id) === value)!);
  const antesN = Math.max(d.antes?.resumen.reduce((t, r) => t + r.piezas, 0) ?? 0, ...deTurno(cortes.filter((c) => c.corte < d.corte)).slice(0, 3).map((c) => c.piezas)), enCorte = sinDetalle ? cuantas : d.piezas.length;
  const incompleto = d.fuente === 'base' && enCorte > 0 && enCorte < antesN / 2, sinCargar = vigente && edad >= 2 && turno(local()) !== 'pendiente';
  // la tendencia y el tope son del WIP completo: con filtros (o con un archivo parcial o de este equipo) no se comparan
  const total = d.fuente === 'base' && (!activos || sinDetalle) && !incompleto, tope = total ? META_WIP : 0;
  const serie = d.fuente !== 'base' ? [] : sinHuecos(deTurno(cortes.filter((c) => c.corte <= d.corte)).slice(0, 14).reverse());
  if (incompleto) while (serie.length && serie.at(-1)!.piezas < antesN / 2) serie.pop(); // los parciales del final
  const rumbo = total ? rumboWip(serie.map((c) => c.piezas)) : undefined, cu = f.station.length ? undefined : cuello(deLista(ps, 'linea')); // hold y reparación no son estaciones de la línea; con una estación elegida sería ella misma
  const hallazgos = [
    cu && { k: 'cu', tono: 'bad', i: '!', t: `Libera ${cu.station}: junta ${n(cu.ps.length)} piezas`, s: `${Math.round(cu.pct * 100)} % de la línea · esperan ${dur(cu.prom)} en promedio; en las demás, ${dur(cu.resto)}`, ps: cu.ps, v: `Cuello de botella · ${cu.station}` },
    urg.length > 0 && { k: 'urg', tono: 'bad', i: '!', t: `Revisa ${urg.length === 1 ? 'la pieza' : `las ${n(urg.length)} piezas`} con más de 100 h`, s: `La mayoría en ${masEn(urg)}`, ps: urg, v: 'Urgentes · más de 100 h' },
    !incompleto && !!vsTurno?.cambio && { k: 'vs', tono: vsTurno.cambio > 0 ? 'warn' : 'info', i: vsTurno.cambio > 0 ? '▲' : '▼', t: `${n(Math.abs(vsTurno.cambio))} ${Math.abs(vsTurno.cambio) === 1 ? 'pieza' : 'piezas'} ${vsTurno.cambio > 0 ? 'más' : 'menos'} que el turno anterior`,
      s: `De ${n(vsTurno.antes)} a ${n(ps.length)}${vsTurno.sube[0] ? ` · donde más subió: ${vsTurno.sube[0][0]} (+${n(vsTurno.sube[0][1])})` : ''}`, ps: ps.filter((p) => p.station === vsTurno.sube[0]?.[0]), v: `${vsTurno.sube[0]?.[0]}` },
    bloq.length > 0 && { k: 'bloq', tono: 'warn', i: '⏸', t: `Libera ${bloq.length === 1 ? 'la pieza bloqueada' : `las ${n(bloq.length)} piezas bloqueadas`}`, s: `No avanzan hasta que se liberen · la mayoría en ${masEn(bloq)}`, ps: bloq, v: 'Bloqueadas' },
  ].filter((x) => !!x).slice(0, 3);
  const nFiltros = activos + (lista === 'linea' ? 0 : 1), hayCortes = duenos.length > 1 || porTurno(cortes).length > 1;
  /** Una cifra del titular que abre sus seriales (sin piezas guardadas, solo el texto). */
  const cifra = (texto: string, xs: P[], titulo: string) => (xs.length ? <button type="button" className="app-cifra" aria-haspopup="dialog" title={tr('Ver seriales')} onClick={() => setVer({ titulo, ps: xs })}>{texto}</button> : texto);
  const arbol = (
    <Ampliable label="el flujo por etapa y board" className="app-db-tree">
      <div className="app-db-tree-t">
        <h3 className="app-h3">{lista === 'linea' ? 'Por etapa y board' : 'Reparación y retenidas, por etapa y board'} {!pasos.length && <span className="app-muted">(sin estructura de flujo en la base)</span>}</h3>
        {!tabla && <Apartado v={lista} set={setLista} ps={ps} />}
      </div>
      <FlowMap stages={stages} vista={lista} dur={dur} onPick={(stage, board, station) => setVer({ titulo: `${station} · ${board || stage}`, ps: piezasDe(stage, board, station) })} />
    </Ampliable>
  );
  // en la TV (`tabla`) solo el flujo por etapa y board
  if (tabla) return <section className="yc-card yc-pad app-db-solo" aria-label="Por etapa y board">{arbol}</section>;
  return (
    <>
      <PageHead title="Resumen" sub="Toca una cifra para ver sus seriales">
        <details {...acciones} className="app-menu">
          <summary className="yc-btn yc-btn-secondary">{tr('Acciones')}{nFiltros > 0 && <b className="app-db-n" title={tr('Filtros')}>{nFiltros}</b>}<svg viewBox="0 0 24 24" aria-hidden><path d="M7 10l5 5 5-5" /></svg></summary>
          <div className="app-menu-pop is-right">
            <button type="button" className="app-menu-item" aria-expanded={panel === 'filtros'} onClick={() => setPanel(panel === 'filtros' ? '' : 'filtros')}>{tr('Filtros')}{nFiltros > 0 && <b className="app-db-n">{nFiltros}</b>}</button>
            <button type="button" className="app-menu-item" aria-expanded={panel === 'corte'} onClick={() => setPanel(panel === 'corte' ? '' : 'corte')}>{tr('Cambiar corte')}</button>
            <Link className="app-menu-item" to="/wip/piezas">{tr('Ver pieza por pieza')}</Link>
            <Link className="app-menu-item" to="/wip/descargas">{tr('Descargas')}</Link>
          </div>
        </details>
        <Link className="yc-btn yc-btn-primary" to="/wip/carga">{tr('Cargar WIP')}</Link>
      </PageHead>
      {/* shortcut: la frase lleva cifras dentro y se queda en español con el idioma en inglés; traducirla con un patrón si se pide */}
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          <p className="app-db-frase app-wip-tit">{rumbo ? `WIP ${{ sube: 'al alza', baja: 'a la baja', estable: 'estable' }[rumbo]}:` : 'WIP actual:'} <em className={tope && cuantas > tope ? 'is-warn' : undefined}>{cifra(`${n(cuantas)} ${cuantas === 1 ? 'pieza' : 'piezas'}`, ps, 'En proceso')}</em>{activos > 0 && !sinDetalle && ' con los filtros'}
            {tope > 0 && (cuantas > tope ? <span className="is-warn">{`, ${n(cuantas - tope)} sobre el tope de ${n(tope)}`}</span> : `, dentro del tope de ${n(tope)}`)}
            {urg.length > 0 && <>{' · '}<span className="is-warn">{cifra(`${n(urg.length)} con más de 100 h sin moverse`, urg, 'Urgentes · más de 100 h')}</span></>}</p>
          <p className="app-muted">{tr(sel ? 'Corte elegido' : 'Último corte')} <span className="app-mono">{d.corte}</span> · {TURNO[t]} · {semana(d.corte)[1]} · <span className={edad > 24 ? 'is-warn' : undefined}>{edad < 1 ? 'hace menos de 1 h' : `hace ${dur(edad)}`}</span> · {d.fuente === 'base' ? 'guardado en la base' : 'cargado en este equipo'}</p>
        </div>
      </section>
      {panel === 'corte' && (
        <section className="yc-card app-db-head" aria-label="Corte">
          {!hayCortes && <p className="app-muted">Solo hay un corte guardado.</p>}
          {duenos.length > 1 && <Select label={tr('WIP de')} value={d.dueno ?? ''} onChange={(x) => { setQuien(x); setSel(0); }} options={duenos} />}
          {porTurno(cortes).length > 1 && <Select label={tr('Ver fecha y turno')} value={String(sel)} onChange={(v) => setSel(Number(v))} options={[{ value: '0', label: 'Último corte' }, ...porTurno(cortes)]} />}
        </section>
      )}
      {panel === 'filtros' && (
        <section className="yc-card app-wip-filters" aria-label="Filtros">
          <Filtros f={f} set={setF} opciones={opciones} conFlujo={pasos.length > 0} />
          <QuitarFiltros n={nFiltros} onClick={() => { setF(FILTRO0); setLista('linea'); }} />
        </section>
      )}
      {d.aviso && <p className="app-muted" role="status"><Badge tone="warn">{verAntiguo ? 'Datos antiguos' : 'Aviso'}</Badge> {d.aviso}</p>}
      {antiguo && (
        <p className="app-muted yc-row" role="status">
          {!verAntiguo && <><Badge tone="info">WIP de este equipo</Badge> El archivo cargado aquí (corte {antiguo.corte}) es anterior al último corte guardado: son datos antiguos.</>}
          <Button variant="quiet" onClick={() => setVerAntiguo(!verAntiguo)}>{verAntiguo ? 'Ver el último corte' : 'Ver datos antiguos'}</Button>
        </p>
      )}

      {/* sobre los datos, no hallazgos: dicen si se puede confiar en el titular */}
      {incompleto && <p className="app-muted" role="status"><Badge tone="warn">Archivo parcial</Badge> <span>{`Este WIP trae ${n(enCorte)} piezas; uno anterior, ${n(antesN)}`}</span>. <span>Puede ser de una sola orden o venir incompleto</span>. <Link to="/wip/carga">{tr('Cargar WIP')}</Link></p>}

      {!ps.length && !(sinDetalle && cuantas) ? <p className="yc-card app-empty">Ninguna pieza con estos filtros.</p> : <>
      {serie.length < 2 ? <p className="yc-card app-empty">Hacen falta al menos dos turnos con un WIP guardado para ver la tendencia.</p> : (
        <TrendChart title={tr('Piezas en proceso por turno')} subtitle={activos ? 'Todo el WIP, sin los filtros' : undefined} yLabel="Piezas" categories={serie.map((c) => `${c.corte.slice(8, 10)}/${c.corte.slice(5, 7)} ${{ T1: 'T1', T2: 'T2', pendiente: 'noche' }[turno(c.corte)]}`)}
          lines={[{ name: 'En proceso', values: serie.map((c) => c.piezas), tone: 'second' }]} targets={META_WIP ? [{ value: META_WIP, label: `Tope ${n(META_WIP)}`, arriba: true }] : []} valores />
      )}
      {ps.length > 0 && <div className="app-wip-dos">
        <section className="yc-card yc-pad app-db-acum" aria-labelledby="acum-t">
          <h2 id="acum-t" className="app-h3">{tr('Dónde se acumula')}</h2>
          {/* cada barra partida por antigüedad (el semáforo de los íconos) */}
          <ol>{ests.map(([st, xs]) => (
            <li key={st}><button type="button" onClick={() => setVer({ titulo: st, ps: xs })} aria-label={`${st}: ${n(xs.length)} · ${tr('Ver seriales')}`}>
              <span className="app-mono" title={st}>{st}</span>
              <span className="app-db-acum-bar" style={{ inlineSize: `${(xs.length / mayorEst) * 100}%` }}>{SEMAFORO.map(({ k }) => <i key={k} className={`is-${k}`} style={{ flexGrow: xs.filter((p) => grupo(p.hours) === k).length }} />)}</span>
              <b className="app-mono">{n(xs.length)}</b>
            </button></li>
          ))}</ol>
          <ul className="app-wip-ley" aria-label="Colores">{SEMAFORO.map(({ k, corto }) => <li key={k}><span className="app-db-acum-bar"><i className={`is-${k}`} /></span>{corto}</li>)}</ul>
        </section>
        <section className="yc-card yc-pad app-db-acum app-wip-viejas" aria-labelledby="viejas-t">
          <h2 id="viejas-t" className="app-h3">{tr('Las 5 más antiguas en su estación')}</h2>
          <ol>{viejas.map((p) => (
            <li key={p.serial}><button type="button" onClick={() => setVer({ titulo: p.serial, ps: [p] })} aria-label={`${p.serial}, ${p.station}: ${dur(p.hours)} · ${tr('Ver seriales')}`}>
              <span><span className="app-mono">{p.serial}</span><small className="app-muted">{p.station}</small></span>
              <span className="app-db-acum-bar" style={{ inlineSize: `${viejas[0].hours ? (p.hours / viejas[0].hours) * 100 : 0}%` }}><i className={`is-${grupo(p.hours)}`} /></span>
              <b className="app-mono">{dur(p.hours)}</b>
            </button></li>
          ))}</ol>
        </section>
      </div>}
      {hallazgos.length > 0 && (
        <section className="yc-card app-db-aten" aria-labelledby="aten-t">
          <h2 id="aten-t" className="app-h3">{tr('Qué atender')}</h2>
          <ul>{hallazgos.map((h) => (
            <li key={h.k} className={`is-${h.tono}`}><i aria-hidden>{h.i}</i><span><strong>{h.t}</strong><small>{h.s}</small></span>
              {h.ps.length > 0 && <button type="button" className="yc-link" onClick={() => setVer({ titulo: h.v, ps: h.ps })}>Ver piezas →</button>}</li>
          ))}</ul>
        </section>
      )}
      </>}

      <details ref={mas} className="yc-card app-db-mas" open={detalle} onToggle={(e) => { const v = e.currentTarget.open; setDetalle(v); if (!v && graf) ir({ hash: '' }, { replace: true }); }}>
        <summary><span><b>{tr('Más detalle')}</b> · <span>gráficos, flujo por etapa y rutas</span></span></summary>
        {detalle && <div className="app-db-mas-body app-db-flow">
          <Graficas ps={ps} corte={d.corte} onFiltrar={(dim, v) => { setF({ ...f, [dim]: [v] }); setPanel('filtros'); }} />
          <section className="yc-card yc-pad app-db-flow" aria-label={tr('Dónde están')}>{arbol}</section>
          {mapas.map(({ r, mapa }) => (
            <div key={r.model} className="app-db-route">
              <h3 className="app-h3">Ruta {r.model} <span className="app-muted">· {n(mapa.nodes.reduce((t, x) => t + x.n + (x.rep?.n ?? 0), 0))} piezas en la ruta</span></h3>
              <RouteMap title={`Ruta ${r.model}`} {...mapa} onPick={(st) => setVer({ titulo: `${st} · ruta ${r.model}`, ps: mapa.piezasDe(st) })} />
            </div>
          ))}
          {mapas.length > 0 && <p className="app-muted app-db-route-leg">La raya de arriba es el tiempo en la estación · ↩ piezas en su reparación (R_) y → el paso al que vuelven · ↷ salto de la línea · los filtros cambian los conteos, no la ruta</p>}
          {!rutas.length && <p className="app-muted">Sin rutas de flujo: agrégalas desde la imagen del MES en <Link to="/base">Base de datos</Link>.</p>}
        </div>}
      </details>
      {/* barra de estado: abajo y a la vista, sin empujar ni tapar el titular */}
      {sinCargar && !callado && (
        <div className="app-estado">
          <p role="status"><b>{`${dur(edad)} sin cargar un WIP`}</b> <span>Lo que se movió después no aparece</span></p>
          <Link to="/wip/carga">{tr('Cargar WIP')}</Link>
          <button type="button" aria-label={tr('Ocultar aviso')} title={tr('Ocultar aviso')} onClick={() => setCallado(true)}>×</button>
        </div>
      )}
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
