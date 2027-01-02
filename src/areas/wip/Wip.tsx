import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Esqueleto, Segmented, Select } from '../../components/ui.tsx';
import { avanzaron, CAMPOS, cruce, desde, estadoOf, filtrar, local, lugarDe, ordenes, proximoCorte, readWipMo, stations, turno, urgente, type Filtro, type Paso, type Pieza, type Ventana, type VentanaHoras } from '../../lib/wip.ts';
import { useApp, useData } from '../../store.ts';
import { loadWipHxh, type WipMov } from '../../lib/db.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { modelKey, pctText } from '../../lib/tcqs.ts';
import FlujoPiezas, { LeyendaTiempo, masVieja, type Detalle } from './FlujoPiezas.tsx';
import { ETIQUETA, FILTRO0, Filtros, type St, n, OrderTable, OtrasAreas, Seriales, useWip } from './wipParts.tsx';
import { porTurno, useDatos } from './Dashboard.tsx';
import Produccion from './Produccion.tsx';
import { descargarHoras, useHoras, VENTANAS_HORAS } from './useHoras.ts';
import { useFiltro } from '../../lib/filtro.ts';

const VENTANAS: { value: Ventana; label: string }[] = [
  { value: 'hora', label: 'Hora' }, { value: 'turno', label: 'Turno' }, { value: 'dia', label: 'Día' }, { value: 'semana', label: 'Semana' }, { value: 'todo', label: 'Todo' },
];
const VISTAS = [{ value: 'estacion' as const, label: 'Por estación' }, { value: 'orden' as const, label: 'Por orden' }];
const DETALLES: { value: Detalle; label: string }[] = [{ value: 'resumen', label: 'Resumen' }, { value: 'antiguedad', label: 'Por antigüedad' }, { value: 'horas', label: 'Hora por hora' }];
const HORA = { base: 'La hora del corte es la guardada en la base.', archivo: 'La hora del corte sale del propio reporte.', carga: 'El reporte no trae horas: se cuentan hasta que se cargó el archivo.', movimiento: 'Las horas se cuentan hasta el último movimiento del archivo.' };
/** Cada pieza en proceso está en uno solo de estos tres; bloqueada y urgente son aparte y cruzan los tres. */
type Grupo = 'linea' | 'retenidas' | 'reparacion';
const GRUPOS: { k: Grupo; label: string; clase: string }[] = [{ k: 'linea', label: 'En línea', clase: 'is-stock' }, { k: 'retenidas', label: 'Retenidas', clase: 'is-assy' }, { k: 'reparacion', label: 'Reparación y bonepile', clase: 'is-ret' }];
const grupoDe = (p: Pick<Pieza, 'station'>): Grupo => { const e = estadoOf(p.station); return e === 'Línea' ? 'linea' : e === 'Hold' ? 'retenidas' : 'reparacion'; };
const MARCA = { urgentes: 'Urgentes (> 100 h)', bloqueadas: 'Bloqueadas' };
type Marca = keyof typeof MARCA;
const GLOSARIO = [
  ['WIP', 'Work in process: piezas que entraron a la línea y aún no se terminan.'],
  ['En línea', 'En una estación normal de la ruta.'],
  ['Retenidas', 'En una estación HOLD-. En el MES: hold.'],
  ['Reparación y bonepile', 'En una estación R_ o REPAIR, o en la pila de falladas (B28M, B30M, B31M).'],
  ['Bloqueada', 'El MES le puso ERROR_FLAG. Puede estar en línea, retenida o en reparación.'],
  ['Urgente', 'Más de 100 h en la misma estación.'],
  ['HxH', 'Hora por hora: lo que cambió de un corte guardado al siguiente.'],
  ['↘ y ↗', '↘ entraron a la estación; ↗ salieron de ella. Después, la diferencia: + se acumularon, − se liberaron.'],
  ['Avance', 'Piezas que pasaron de una estación a otra. No cuenta las que entran al WIP, las que salen ni las que se quedan.'],
  ['FPY', 'First pass yield: porcentaje que pasa a la primera. Sale del reporte TCQS; sin él, la columna no aparece.'],
];

const TITULO = 'Flujo y acumulación', SUB = 'Qué está atorado ahora y cómo se movió en el turno';
/** Una estación que ya quedó en cero (sale por hora). */
const VACIA: St = { name: '', id: '', section: '', n: 0, estado: 'Línea', ok: 0, warn: 0, bad: 0, urgent: 0, blocked: 0, max: 0, fpy: NaN, cuello: false, piezas: [] };

/** Con estructura de flujo, las estaciones se agrupan por etapa · board (como el Dashboard) en lugar de la sección del MES;
 * dentro de cada grupo siguen en el orden de la ruta. Una estación de dos boards (dos modelos) sale en cada uno con sus piezas;
 * `id` (grupo + estación) la distingue para abrirla. */
const seccion = (l: { stage: string; board: string }) => (l.board ? `${l.stage} · ${l.board}` : l.stage);
function porEtapa(st: St[], pasos: Paso[], records: Parameters<typeof stations>[1]): St[] {
  if (!pasos.length) return st;
  const orden = (l: { stage: string; board: string }) => { const i = pasos.findIndex((x) => x.stage === l.stage && x.board === l.board); return i < 0 ? Infinity : i; };
  return st.flatMap((s, j) => {
    const por = new Map<string, { l: { stage: string; board: string }; ps: Pieza[] }>();
    for (const p of s.piezas) { const l = lugarDe(pasos, p.model, s.name), k = `${l.stage}|${l.board}`; (por.get(k) ?? por.set(k, { l, ps: [] }).get(k)!).ps.push(p); }
    return [...por.values()].map(({ l, ps }) => {
      const section = seccion(l);
      return { s: { ...(por.size > 1 ? stations(ps, records)[0] : s), section, id: `${section}|${s.name}` }, k: orden(l), j };
    });
  }).sort((a, b) => a.k - b.k || a.j - b.j).map((x) => x.s);
}

/** Con otro archivo los filtros vuelven a empezar (la orden o el modelo elegidos pueden no existir en él). */
export default function Wip() {
  const file = useApp((s) => s.files.WIP);
  return <><WipView key={file ? `${file.name}|${file.loadedAt}` : ''} /><PorOrdenMes /></>;
}

/** WIP por orden del MES (Carga → WIP POR ORDEN o ML): piezas de cada orden por estación, aunque no haya WIP por pieza. */
function PorOrdenMes() {
  const f = useApp((s) => s.files.WIPMO), os = useMemo(() => (f ? readWipMo(f) : []), [f]);
  if (!f) return null;
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="wipmo-t">
      <h2 id="wipmo-t" className="app-h3">WIP por orden (MES) <span className="app-muted">· {f.name} · {f.loadedAt}</span></h2>
      {!os.length ? <p className="app-muted">El archivo no trae órdenes.</p> : (
        <div className="yc-table-wrap">
          <table className="yc-table">
            <thead><tr><th>Orden</th><th>Modelo</th><th className="num">Cantidad</th><th className="num">Buenas</th><th className="num">Hold</th><th className="num">Sin iniciar</th><th>Piezas por estación</th></tr></thead>
            <tbody>{os.map((o) => (
              <tr key={o.mo}><td className="code">{o.mo}</td><td className="code">{o.model}</td><td className="num">{n(o.qty)}</td><td className="num">{n(o.buenas)}</td><td className="num">{n(o.hold)}</td><td className="num">{n(o.sinIniciar)}</td>
                <td className="code">{o.estaciones.map((e) => `${e.estacion} ${n(e.n)}`).join(' · ') || '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Lo escrito se ve al instante; la tabla se filtra al dejar de teclear (con 25 mil piezas, filtrar en cada letra se sentía). */
function BuscarSerial({ campo, q, set }: { campo: RefObject<HTMLInputElement | null>; q: string; set: (q: string) => void }) {
  const [v, setV] = useState(q), espera = useRef(0), enviado = useRef(q);
  // cambió desde fuera (Ctrl K, «Quitar todos»); si es lo que se envió desde aquí, no se toca: quizá ya se escribió otra letra
  useEffect(() => { if (q !== enviado.current) { clearTimeout(espera.current); enviado.current = q; setV(q); } }, [q]);
  useEffect(() => () => clearTimeout(espera.current), []);
  const escribe = (x: string) => { setV(x); clearTimeout(espera.current); espera.current = window.setTimeout(() => { enviado.current = x; set(x); }, 150); };
  return <input ref={campo} className="yc-input app-wip-serial" type="search" value={v} onChange={(e) => escribe(e.target.value)} placeholder="Buscar serial…" aria-label="Serial" />;
}

function WipView() {
  const { file, read, records, mine } = useWip(), { models } = useData(), usuario = useApp((s) => s.cuenta.usuario);
  const [quien, setQuien] = useState<string>(), [sel, setSel] = useState(0), datos = useDatos(sel, quien), { pasos, cortes, duenos, fallo } = datos;
  const [f, setF] = useFiltro<Filtro>('wip-piezas', FILTRO0), [q, setQ] = useFiltro('wip-piezas-q', ''), [win, setWin] = useFiltro<Ventana>('wip-piezas-win', 'todo');
  // serial que llega desde Ctrl K (0.86): se pone en el buscador y se limpia el estado para que «atrás» no lo repita
  const loc = useLocation(), nav = useNavigate(), { serial: deK, abre, mo: deOrden } = (loc.state ?? {}) as { serial?: string; abre?: string; mo?: string[] };
  const [vista, setVista] = useState<'estacion' | 'orden'>('estacion'), [elegido, setDetalle] = useFiltro<Detalle>('wip-piezas-detalle', 'resumen'), [grupo, setGrupo] = useFiltro<Grupo | ''>('wip-piezas-grupo', ''), [marcas, setMarcas] = useFiltro<Marca[]>('wip-piezas-marcas', []);
  useEffect(() => { if (deK) { setQ(deK); setGrupo(''); setMarcas([]); setSel(0); setQuien(undefined); nav(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]);
  useEffect(() => { if (deOrden) { setF({ ...FILTRO0, mo: deOrden }); setQ(''); setWin('todo'); setGrupo(''); setMarcas([]); setSel(0); setQuien(undefined); nav(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]); // desde Yield o Fallas
  const [open, setOpen] = useState<string>(), [ver, setVer] = useState<{ titulo: string; ps: Pieza[] }>();
  const [verFiltros, setVerFiltros] = useState(false); // simple (0.89): los filtros se abren a pedido; el serial queda a la vista
  const [winH, setWinH] = useFiltro<VentanaHoras | undefined>('wip-piezas-horas', undefined), tabla = useRef<HTMLElement>(null), menu = useRef<HTMLDetailsElement>(null);

  // «Buscar un serial» y «Exportar» desde Ctrl K: esperan a que la página tenga sus datos
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!abre || !campo.current) return;
    if (abre === 'exportar') { menu.current!.open = true; menu.current!.querySelector('summary')?.focus(); } else campo.current.focus();
    nav(loc.pathname + loc.hash, { replace: true, state: null });
  });
  // El estado actual sale del corte guardado; del archivo de este equipo si es igual de nuevo o más (trae sección y empaque) o si el corte es de otra cuenta
  const d = datos.d, propio = !usuario || d?.dueno === usuario;
  const mio = file && read && !read.missing.length && !sel && !quien && d !== undefined && (!d || d.fuente === 'archivo' || !propio || read.corte.slice(0, 16) >= d.corte.slice(0, 16)) ? read : undefined;
  const all = useMemo(() => {
    const pz = (p: NonNullable<typeof d>['piezas'][number]): Pieza => ({ ...p, section: '', line: '', estado: estadoOf(p.station) });
    return { piezas: mine(mio?.piezas ?? d?.piezas.map(pz) ?? []), terminadas: mine(mio?.terminadas ?? d?.fin.map(pz) ?? []), ocultas: mine(mio?.ocultas ?? []) };
  }, [mio, d, mine]);
  const filtrado = useMemo(() => filtrar(all.piezas, pasos, f), [all, pasos, f]);
  // El flujo por hora sale siempre de los cortes guardados
  const hd = d?.fuente === 'base' && (!mio || propio) ? d : undefined, v = winH ?? (hd && turno(hd.corte) === 'T2' ? 'T2' : 'T1');
  const secMes = useMemo(() => new Map(all.piezas.map((p) => [p.station, p.section])), [all]);
  /** La fila de una estación: «sección|estación», igual que `St.id`. Vacío: un modelo que no es del proyecto. */
  const clave = useCallback((model: string, station: string) => {
    if (models && !models.has(modelKey(model))) return '';
    const g = grupoDe({ station });
    return `${g !== 'linea' ? GRUPOS.find((x) => x.k === g)!.label : pasos.length ? seccion(lugarDe(pasos, model, station)) : secMes.get(station) ?? ''}|${station}`;
  }, [models, pasos, secMes]);
  const h = useHoras(hd, cortes, pasos, f, v, sel, clave), antes = hd?.antes?.corte;
  // avance del último corte: lo guardado hasta él menos lo guardado hasta el anterior
  const [mvCorte, setMvCorte] = useState<[WipMov[], WipMov[]]>();
  useEffect(() => {
    let vivo = true; setMvCorte(undefined);
    if (hd && antes) Promise.all([hd.corte, antes].map((c) => loadWipHxh(antes.slice(0, 13), hd.corte.slice(0, 13), hd.dueno, c))).then(([a, b]) => vivo && setMvCorte([a, b]), () => {});
    return () => { vivo = false; };
  }, [hd, antes]);

  if (read?.missing.length) return (
    <>
      <PageHead title={TITULO} sub={SUB} />
      <p className="yc-card app-empty"><Badge tone="bad">Faltan columnas</Badge> Al archivo le faltan: {read.missing.join(', ')}.</p>
    </>
  );
  if (d === undefined && !mio) return <><PageHead title={TITULO} sub={SUB} /><Esqueleto filas={6} /></>;
  if (!d && !mio) return (
    <>
      <PageHead title={TITULO} sub={SUB} />
      <p className="yc-card app-empty">{fallo ? `No se pudo leer el último corte de la base (${fallo}). ` : 'Aún no hay un WIP guardado. '}Carga el reporte WIP (general o por orden) en <Link to="/wip/carga">Cargar archivos</Link>.</p>
    </>
  );
  const corte = (mio ?? d!).corte, archivo = mio?.archivo ?? d!.archivo, ultimo = mio?.ultimo ?? d!.piezas.reduce((m, p) => (p.at > m ? p.at : m), '');
  const sinPiezas = !mio && !d!.piezas.length, guardado = cortes.find((c) => c.corte === d?.corte); // un corte viejo solo guardó sus totales
  const detalle = sinPiezas ? 'horas' : elegido;
  const from = desde(corte, win), term = q.trim().toUpperCase();
  const otros = (p: Pieza) => (!term || p.serial.toUpperCase().includes(term)) && p.at >= from;
  // `base`: con los filtros pero sin las tarjetas, que cuentan sobre ella; la tabla enseña `ps`, con todo
  const base = filtrado.ps.filter(otros), con = (m: Marca) => marcas.includes(m), urg = base.filter((p) => urgente(p.hours)), bloq = base.filter((p) => p.blocked);
  const ps = base.filter((p) => (!grupo || grupoDe(p) === grupo) && (!con('urgentes') || urgente(p.hours)) && (!con('bloqueadas') || p.blocked));
  // lo retenido y lo que está en reparación no es de la línea: va al final, en su propio grupo
  const filas = (xs: St[]) => xs.map((s) => ({ ...s, id: `${s.section}|${s.name}` }));
  const enLinea = filas(porEtapa(stations(ps.filter((p) => p.estado === 'Línea'), records), pasos, records)), fuera = GRUPOS.slice(1).flatMap((g) => filas(stations(ps.filter((p) => grupoDe(p) === g.k), records).map((s) => ({ ...s, section: g.label }))));
  // por hora, también las estaciones que ya quedaron en cero pero tuvieron piezas o movimiento; no con filtros que el flujo no puede aplicar
  const soloAhora = f.mo.length > 0 || marcas.length > 0 || !!term || win !== 'todo', ids = new Set([...enLinea, ...fuera].map((s) => s.id));
  const pasadas = detalle !== 'horas' || soloAhora || !hd ? [] : [...new Set([...h.a.claves, ...h.mov.claves])].filter((k) => !ids.has(k)).map((id): St => { const [section, name] = id.split('|'); return { ...VACIA, id, section, name, estado: estadoOf(name) }; }).filter((s) => !grupo || grupoDe({ station: s.name }) === grupo);
  const sinOrden = [...enLinea, ...pasadas.filter((s) => s.estado === 'Línea'), ...fuera, ...pasadas.filter((s) => s.estado !== 'Línea')], secs = [...new Set(sinOrden.map((s) => s.section))];
  const st = sinOrden.sort((a, b) => secs.indexOf(a.section) - secs.indexOf(b.section)), x = cruce(all.piezas, records);
  // el turno: hasta la hora del corte (las que faltan no se muestran)
  const pasaron = h.cols.filter((c) => c <= corte.slice(0, 13)), avTurno = avanzaron(h.movsF.filter((m) => pasaron.includes(m.hora)));
  // el total, solo del estado elegido
  const delGrupo = (station: string) => !grupo || grupoDe({ station }) === grupo, series = [...h.a.claves].filter((k) => delGrupo(k.split('|')[1])).map(h.a.de);
  const total = h.a.total.map((y, i) => ({ v: y.v === undefined ? undefined : series.reduce((t, xs) => t + (xs[i].v ?? 0), 0) }));
  const flujo = hd && (h.enVentana.length > 0 || h.mov.total > 0) ? { cols: pasaron, serie: h.a.de, mov: h.mov.de, claves: [...h.mov.claves].filter((k) => delGrupo(k.split('|')[1])), total, avance: avanzaron(h.movsF.filter((m) => pasaron.includes(m.hora) && delGrupo(m.hacia))), desf: h.colDesf } : undefined;
  const avCorte = mvCorte && avanzaron(mvCorte[0].filter((m) => m.hacia && h.pasa(m.modelo, m.hacia))) - avanzaron(mvCorte[1].filter((m) => m.hacia && h.pasa(m.modelo, m.hacia)));
  const conAvance = new Set(h.movsF.filter((m) => m.desde && m.desde !== m.hacia && pasaron.includes(m.hora)).map((m) => m.hora)), prox = sel ? undefined : proximoCorte(cortes), turnos = porTurno(cortes).filter((y) => y.value !== String(cortes[0].id));
  const exportarHoras = () => { const ks = [...new Set([...st.map((s) => s.id), ...h.a.claves, ...h.mov.claves])], donde = (k: string) => { const [sec, est] = k.split('|'), [stage, ...b] = sec.split(' · '); return { stage, board: b.join(' · '), st: est }; };
    return descargarHoras({ d: hd!, v, cols: h.cols, cortes, quien: duenos.length > 1 ? duenos.find((y) => y.value === hd!.dueno)?.label.split(' (')[0] : undefined, activos: filtrado.activos,
      filas: ks.map((k) => { const m = h.cols.map((c) => h.mov.de(k, c)); return { ...donde(k), serie: h.a.de(k).map((y) => y.v ?? null), e: m.map((y) => y?.e ?? 0), s: m.map((y) => y?.s ?? 0) }; }).sort((a, b) => secs.indexOf(seccion(a)) - secs.indexOf(seccion(b))),
      movs: h.movsF.map((m) => { const { stage, board } = donde(clave(m.modelo, m.hacia)); return { stage, board, desde: m.desde, hacia: m.hacia, hora: m.hora, n: m.n }; }) }); };
  // terminadas y empaque: con los mismos filtros (su estación no se filtra: STOCKIN, PACK_CTN…)
  const fin = (xs: Pieza[]) => filtrar(xs, pasos, { ...f, station: [] }).ps.filter(otros);
  const term2 = fin(all.terminadas), ocultas = fin(all.ocultas);
  const marcar = (m: Marca) => { setMarcas(con(m) ? marcas.filter((y) => y !== m) : [...marcas, m]); setOpen(undefined); };
  const elegir = (g: Grupo | '') => { setGrupo(g === grupo ? '' : g); setOpen(undefined); };
  const pct = (k: number) => `${pctText((k / base.length) * 100)} %`;
  const chips: { k: string; campo: string; valor: string; quitar: () => void }[] = [
    ...(grupo ? [{ k: 'grupo', campo: 'Estado', valor: GRUPOS.find((g) => g.k === grupo)!.label, quitar: () => elegir('') }] : []),
    ...marcas.map((m) => ({ k: m, campo: 'Solo', valor: MARCA[m], quitar: () => marcar(m) })),
    ...CAMPOS.filter((c) => f[c].length).map((c) => ({ k: c, campo: ETIQUETA[c][0], valor: f[c].length > 2 ? `${f[c].slice(0, 2).join(', ')} +${f[c].length - 2}` : f[c].join(', '), quitar: () => setF({ ...f, [c]: [] }) })),
    ...(win !== 'todo' ? [{ k: 'win', campo: 'Llegaron en la última', valor: VENTANAS.find((v) => v.value === win)!.label, quitar: () => setWin('todo') }] : []),
    ...(term ? [{ k: 'q', campo: 'Serial', valor: q.trim(), quitar: () => setQ('') }] : []),
  ], quitarTodo = () => { setF(FILTRO0); setQ(''); setWin('todo'); setGrupo(''); setMarcas([]); setOpen(undefined); };
  const abiertos = filtrado.activos + (win !== 'todo' ? 1 : 0); // los del panel
  const os = ordenes(ps, term2, ocultas).filter((o) => o.n || !(grupo || marcas.length));

  return (
    <>
      <PageHead title={TITULO} sub={SUB}>
        {duenos.length > 1 && <Select label="Cuenta" value={quien ?? d?.dueno ?? ''} onChange={(y) => { setQuien(y); setSel(0); setWinH(undefined); }} options={duenos} />}
        {turnos.length > 0 && <Select label="Corte" value={String(sel)} onChange={(y) => { setSel(Number(y)); setWinH(undefined); setOpen(undefined); }} options={[{ value: '0', label: `Último · ${(sel ? cortes[0].corte : corte).slice(0, 16)}` }, ...turnos]} />}
        {hd && <Select label="Horas" value={v} onChange={(y) => setWinH(y as VentanaHoras)} options={VENTANAS_HORAS} />}
        <details ref={menu} className="app-menu app-fp-exp" onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.open = false; e.currentTarget.querySelector('summary')?.focus(); } }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
          <summary className="yc-btn yc-btn-secondary">Exportar</summary>
          <div className="app-menu-pop is-right" tabIndex={-1}>
            <Link className="app-menu-item" to="/wip/descargas">Estado actual y órdenes (HTML)</Link>
            {hd && <button type="button" className="app-menu-item" onClick={() => { menu.current!.open = false; void exportarHoras(); }}>Flujo por hora (HTML)</button>}
          </div>
        </details>
      </PageHead>

      <div className="app-fp-kpis">
        <section className="yc-card yc-pad" aria-label="En proceso">
          <button type="button" className="app-fp-k" aria-pressed={!grupo} onClick={() => elegir('')}><span className="yc-kpi-label">En proceso</span><span className="yc-kpi-value">{n(sinPiezas ? guardado?.piezas ?? 0 : base.length)}</span></button>
          {!sinPiezas && <div className="app-fp-g">
            <span className="app-db-acum-bar" aria-hidden>{GRUPOS.map((g) => { const k = base.filter((p) => grupoDe(p) === g.k).length; return k > 0 && <i key={g.k} className={g.clase} style={{ flexGrow: k }} />; })}</span>
            <div role="group" aria-label="Filtrar por estado">{GRUPOS.map((g) => (
              <button key={g.k} type="button" className="app-fp-n" aria-pressed={grupo === g.k} onClick={() => elegir(g.k)}><span className="app-db-acum-bar" aria-hidden><i className={g.clase} /></span><span>{g.label}</span> <b>{n(base.filter((p) => grupoDe(p) === g.k).length)}</b></button>
            ))}</div>
          </div>}
        </section>
        <button type="button" className={`yc-card yc-pad app-fp-k${urg.length ? ' is-bad' : ''}`} aria-pressed={con('urgentes')} onClick={() => marcar('urgentes')} disabled={!urg.length && !con('urgentes')}>
          <span className="yc-kpi-label">Urgentes (&gt; 100 h)</span><span className="yc-kpi-value">{sinPiezas ? '—' : n(urg.length)}</span><span className="yc-kpi-sub">{sinPiezas ? 'Este corte solo guardó sus totales' : urg.length > 0 ? `${pct(urg.length)} del total · la más antigua, ${masVieja(urg)}` : 'Ninguna pieza lleva más de 100 h en su estación'}</span>
        </button>
        <button type="button" className="yc-card yc-pad app-fp-k" aria-pressed={con('bloqueadas')} onClick={() => marcar('bloqueadas')} disabled={!bloq.length && !con('bloqueadas')}>
          <span className="yc-kpi-label">Bloqueadas</span><span className="yc-kpi-value">{n(sinPiezas ? guardado?.bloqueadas ?? 0 : bloq.length)}</span><span className="yc-kpi-sub">{base.length ? `${pct(bloq.length)} del total, en cualquier estado` : 'en cualquier estado'}</span>
        </button>
        <button type="button" className="yc-card yc-pad app-fp-k" aria-pressed={detalle === 'horas'} disabled={!flujo || sinPiezas} onClick={() => { setVista('estacion'); setDetalle(detalle === 'horas' ? 'resumen' : 'horas'); tabla.current?.scrollIntoView({ block: 'start' }); }}>
          <span className="yc-kpi-label">Avance del último corte</span><span className="yc-kpi-value">{avCorte === undefined ? '—' : n(avCorte)}</span>
          <span className="yc-kpi-sub">{!hd ? 'Sin cortes guardados en la base' : sinPiezas ? 'Este corte solo guardó sus totales' : !antes ? 'Falta un corte anterior para comparar' : `desde el de ${antes.slice(5, 16)} · ${n(avTurno)} en estas horas`}</span>
        </button>
      </div>

      {!mio && d?.aviso && <p className="app-muted" role="status"><Badge tone="warn">Aviso</Badge> {d.aviso}</p>}
      {hd && h.nCortes < 2 && (
        <p className="yc-card app-fp-espera" role="status">
          <b>{sel ? 'En estas horas solo hay un corte: se ve el estado, no el cambio' : h.nCortes ? 'Esperando el 2.º corte de estas horas' : 'Aún no hay un corte en estas horas'}</b>
          {!sel && <span>{prox ? prox > local().slice(0, 16) ? `Próximo corte estimado: ${prox.slice(11)}` : `Se esperaba cerca de las ${prox.slice(11)} del ${prox.slice(8, 10)}/${prox.slice(5, 7)}` : 'El cambio por hora aparece con el siguiente'}</span>}
          {!sel && <Link className="yc-btn yc-btn-quiet" to="/wip/carga">Cargar el siguiente WIP</Link>}
        </p>
      )}
      {h.nDesf > 0 && (
        <p className="app-muted yc-row" role="status"><Badge tone={h.verDesf ? 'warn' : 'info'}>Datos desfasados</Badge>
          <span>{`${n(h.nDesf)} ${h.nDesf === 1 ? 'corte cargado' : 'cortes cargados'} fuera de orden en estas horas: sin HxH`}</span>
          <Button variant="quiet" onClick={() => h.setVerDesf(!h.verDesf)}>{h.verDesf ? 'Ocultar datos desfasados' : 'Mostrar datos desfasados'}</Button></p>
      )}
      {hd && conAvance.size > 1 && <Produccion corte={hd.corte} conCorte={new Set(cortes.map((c) => c.corte.slice(0, 13)))} movs={h.movsF} antes={h.movsAntF} stock={h.a.total.map((y) => y.v)} ventana={{ cols: h.cols, nombre: VENTANAS_HORAS.find((y) => y.value === v)!.label, v }} />}

      <section className="yc-card app-fp-barra" aria-label="Buscar y filtrar">
        <BuscarSerial campo={campo} q={q} set={setQ} />
        <Button aria-expanded={verFiltros} onClick={() => setVerFiltros(!verFiltros)}><span>Filtros</span>{abiertos > 0 && <b className="app-db-n">{abiertos}</b>}</Button>
        {chips.length > 0 && <ul aria-label="Filtros activos">{chips.map((c) => <li key={c.k}><button type="button" className="app-fp-chip" title="Quitar este filtro" onClick={c.quitar}><span>{c.campo}</span> <b>{c.valor}</b> <span aria-hidden>×</span></button></li>)}
          <li><Button variant="quiet" onClick={quitarTodo}>Quitar todos</Button></li></ul>}
        <OtrasAreas mos={f.mo} />
      </section>

      {verFiltros && <section className="yc-card app-wip-filters" aria-label="Filtros">
        <Filtros f={f} set={setF} opciones={filtrado.opciones} conFlujo={pasos.length > 0} />
        <div className="app-wip-win">
          <Segmented label="Llegaron en la última" options={VENTANAS} value={win} onChange={setWin} />
          {from && <span className="app-muted">desde {from.slice(5, 16)}, contando hacia atrás desde {corte.slice(5, 16)}</span>}
        </div>
      </section>}

      <section ref={tabla} className="yc-card app-wip app-fp-sec" aria-labelledby="wip-flow">
        <header className="app-wip-head">
          <div><h2 id="wip-flow" className="app-h3">{vista === 'orden' ? 'Por orden' : 'Flujo por estación'}</h2>
            <p className="app-muted app-fp-hora" role="status">{ps.length === base.length ? `${n(ps.length)} ${ps.length === 1 ? 'pieza' : 'piezas'}` : `${n(ps.length)} de ${n(base.length)} piezas`}</p></div>
          <div className="app-wip-tools">
            <Segmented label="Ver" options={VISTAS} value={vista} onChange={setVista} />
            {vista === 'estacion' && !sinPiezas && <Segmented label="Detalle" options={flujo ? DETALLES : DETALLES.slice(0, 2)} value={detalle} onChange={setDetalle} />}
          </div>
        </header>
        <div className="app-fp-meta">
          <LeyendaTiempo />
          <p className="app-muted"><span>{`Tiempo contado hasta ${corte.slice(0, 16)}`}</span></p>
          <details className="app-fp-i" onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.open = false; e.currentTarget.querySelector('summary')?.focus(); } }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
            <summary aria-label="Origen de los datos y glosario" title="Origen de los datos y glosario">i</summary>
            <div className="yc-card" tabIndex={-1}>
              <h3 className="app-h3">Origen de los datos</h3>
              <p><span className="app-mono">{archivo}</span></p>
              <p>{!mio ? 'Corte guardado en la base.' : mio.formato === 'por orden' ? 'Reporte por orden, cargado en este equipo.' : 'Reporte general, cargado en este equipo.'}</p>
              <p>{HORA[mio?.fuente ?? 'base']}</p>
              {ultimo && <p>{`Último movimiento: ${ultimo.slice(0, 16)}`}</p>}
              {hd && <p>{`${n(h.mov.total)} movimientos y ${n(h.nCortes)} cortes guardados en estas horas`}</p>}
              <h3 className="app-h3">Glosario</h3>
              <dl>{GLOSARIO.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
            </div>
          </details>
        </div>
        {vista === 'estacion' && flujo && soloAhora && <p className="app-muted" role="status"><Badge tone="info">Flujo</Badge> <span>Los cortes guardan totales por estación y modelo: el flujo del turno no aplica los filtros de orden, serial, urgentes, bloqueadas ni llegada.</span></p>}
        {!(vista === 'orden' ? ps : st).length ? <p className="app-muted">Ninguna pieza con estos filtros.</p>
          : vista === 'orden' ? <OrderTable os={os} onPick={(o) => { setF({ ...f, mo: [o], station: [] }); setVista('estacion'); }} />
          : <FlujoPiezas st={st} base={base} detalle={detalle === 'horas' && !flujo ? 'resumen' : detalle} flujo={flujo} open={open} onOpen={setOpen} onVer={(titulo, xs) => setVer({ titulo, ps: xs })}
              onBloqueadas={(s) => { if (!con('bloqueadas')) setMarcas([...marcas, 'bloqueadas']); setOpen(s.id); }} />}
        <p className="app-muted">
          {mio ? `${n(term2.length)} en STOCKIN y ${n(ocultas.length)} en empaque (FG, PACK_CTN, PACK_PALT) no se muestran.` : `${n(term2.length)} en STOCKIN no se muestran.`}
          {records.length ? ` Cruce con el TCQS: ${x.soloWip.length} órdenes con piezas en proceso no están en el TCQS; ${x.soloTcqs.length} del TCQS no tienen piezas en proceso.` : ' Carga el TCQS para ver el FPY de cada estación.'}
          {!!mio?.bad.length && ` ${mio.bad.length} filas sin serial, estación u hora se ignoraron.`}
        </p>
        {hd && <p className="yc-row"><Link className="yc-btn yc-btn-quiet" to="/wip/comparativas">Comparar días</Link><Link className="yc-btn yc-btn-quiet" to="/wip/horas">Reproducir y llegadas</Link></p>}
      </section>
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
