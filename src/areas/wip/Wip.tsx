import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Segmented } from '../../components/ui.tsx';
import { cruce, desde, filtrar, lugarDe, nivel, ordenes, readWipMo, stations, urgente, type Filtro, type Paso, type Pieza, type Ventana } from '../../lib/wip.ts';
import { useApp } from '../../store.ts';
import { loadWipCortes } from '../../lib/db.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { Apartado, Cuello, deLista, FILTRO0, Filtros, FlowTable, type Lista, type St, Kpis, Legend, n, OrderTable, QuitarFiltros, Seriales, UnitTable, useFlujo, useWip } from './wipParts.tsx';

const WipTimeline = lazy(() => import('./WipTimeline.tsx'));
const VENTANAS: { value: Ventana; label: string }[] = [
  { value: 'hora', label: 'Hora' }, { value: 'turno', label: 'Turno' }, { value: 'dia', label: 'Día' }, { value: 'semana', label: 'Semana' }, { value: 'todo', label: 'Todo' },
];
const VISTAS = [{ value: 'estacion' as const, label: 'Por estación' }, { value: 'orden' as const, label: 'Por orden' }];
const MAX_UNITS = 100; // piezas por estación a la vista (las más antiguas primero)
const FUENTE = { base: 'guardado en la base', archivo: 'según el reporte', carga: 'hora de carga del archivo', movimiento: 'último movimiento (archivo cargado antes de 0.27)' };

/** Con estructura de flujo, las estaciones se agrupan por etapa · board (como el Dashboard) en lugar de la sección del MES;
 * dentro de cada grupo siguen en el orden de la ruta. Una estación de dos boards (dos modelos) sale en cada uno con sus piezas;
 * `id` (grupo + estación) la distingue para abrirla. */
function porEtapa(st: St[], pasos: Paso[], records: Parameters<typeof stations>[1]): St[] {
  if (!pasos.length) return st;
  const orden = (l: { stage: string; board: string }) => { const i = pasos.findIndex((x) => x.stage === l.stage && x.board === l.board); return i < 0 ? Infinity : i; };
  return st.flatMap((s, j) => {
    const por = new Map<string, { l: { stage: string; board: string }; ps: Pieza[] }>();
    for (const p of s.piezas) { const l = lugarDe(pasos, p.model, s.name), k = `${l.stage}|${l.board}`; (por.get(k) ?? por.set(k, { l, ps: [] }).get(k)!).ps.push(p); }
    return [...por.values()].map(({ l, ps }) => {
      const section = l.board ? `${l.stage} · ${l.board}` : l.stage;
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

function WipView() {
  const { read, records, mine } = useWip(true);
  const pasos = useFlujo(), [f, setF] = useState<Filtro>(FILTRO0), [q, setQ] = useState(''), [win, setWin] = useState<Ventana>('todo');
  // serial que llega desde Ctrl K (0.86): se pone en el buscador y se limpia el estado para que «atrás» no lo repita
  const loc = useLocation(), nav = useNavigate(), deK = (loc.state as { serial?: string } | null)?.serial;
  useEffect(() => { if (deK) { setQ(deK); nav(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]);
  const [vista, setVista] = useState<'estacion' | 'orden'>('estacion'), [tl, setTl] = useState(true), [lista, setLista] = useState<Lista>('linea');
  const [open, setOpen] = useState<string>(), [ver, setVer] = useState<{ titulo: string; ps: Pieza[] }>();
  const [verFiltros, setVerFiltros] = useState(false); // simple (0.89): los filtros se abren a pedido; el serial queda a la vista
  const [ultimo, setUltimo] = useState<string>(); // último corte guardado en la base: si el archivo es anterior, son datos antiguos
  const usuario = useApp((s) => s.cuenta.usuario);
  useEffect(() => { loadWipCortes().then((cs) => setUltimo(cs.find((c) => !usuario || c.dueno === usuario)?.corte), () => {}); }, [usuario]);

  const all = useMemo(() => (read && !read.missing.length ? mine(read.piezas) : []), [read, mine]);
  const filtrado = useMemo(() => filtrar(all, pasos, f), [all, pasos, f]);
  if (!read) return (
    <>
      <PageHead title="WIP" sub="Dónde está cada pieza y desde hace cuánto." />
      <p className="yc-card app-empty">{read === undefined ? 'Buscando tu último corte guardado…' : <>Aún no hay un WIP tuyo guardado. Carga el reporte WIP (general o por orden) en <Link to="/wip/carga">Carga de datos</Link>.</>}</p>
    </>
  );
  if (read.missing.length) return (
    <>
      <PageHead title="WIP" sub="Dónde está cada pieza y desde hace cuánto." />
      <p className="yc-card app-empty"><Badge tone="bad">Faltan columnas</Badge> Al archivo le faltan: {read.missing.join(', ')}.</p>
    </>
  );

  const from = desde(read.corte, win), term = q.trim().toUpperCase();
  const otros = (p: Pieza) => (!term || p.serial.toUpperCase().includes(term)) && p.at >= from;
  const ps = filtrado.ps.filter(otros), st = porEtapa(stations(deLista(ps, lista), records), pasos, records), x = cruce(all, records);
  // terminadas y empaque: con los mismos filtros (su estación no se filtra: STOCKIN, PACK_CTN…)
  const fin = (xs: Pieza[]) => filtrar(xs, pasos, { ...f, station: [] }).ps.filter(otros);
  const term2 = fin(mine(read.terminadas)), ocultas = fin(mine(read.ocultas));
  const pick = (s: string) => { setVista('estacion'); setOpen(s); requestAnimationFrame(() => document.getElementById(`wip-${s}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })); };
  const filtros = filtrado.activos + [term, win !== 'todo', lista !== 'linea'].filter(Boolean).length, urg = ps.filter((p) => urgente(p.hours)).length;

  return (
    <>
      <PageHead title="WIP" sub={`${read.archivo} · ${read.base ? 'último corte guardado en la base (carga un WIP para ver el de este equipo)' : read.formato === 'por orden' ? 'reporte por orden' : 'reporte general'}`}>
        <Link className="yc-btn yc-btn-secondary" to="/wip/descargas">Descargar HTML o PDF</Link>
      </PageHead>
      {/* shortcut: la frase lleva cifras dentro y se queda en español con el idioma en inglés */}
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          <p className="app-db-frase">Hay <em>{n(ps.length)} {ps.length === 1 ? 'pieza' : 'piezas'}</em> en proceso{filtros ? ' con los filtros' : ''}
            {urg ? <> y <span className="is-warn">{n(urg)} {urg === 1 ? 'lleva' : 'llevan'} más de 100 h</span></> : ', ninguna con más de 100 h'}.</p>
          <p className="app-muted">Tiempo contado hasta <span className="app-mono">{read.corte.slice(0, 16)}</span> ({FUENTE[read.fuente]}) · último movimiento <span className="app-mono">{read.ultimo.slice(0, 16)}</span>
            {ultimo && read.corte.slice(0, 16) < ultimo.slice(0, 16) && <> · <Badge tone="warn">Datos antiguos</Badge> anterior al último corte guardado ({ultimo})</>}</p>
        </div>
        <div className="yc-row">
          <input className="yc-input app-wip-serial" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar serial…" aria-label="Serial" />
          <Button aria-expanded={verFiltros} onClick={() => setVerFiltros(!verFiltros)}>Filtros{filtrado.activos + (win !== 'todo' ? 1 : 0) > 0 && <b className="app-db-n">{filtrado.activos + (win !== 'todo' ? 1 : 0)}</b>}</Button>
        </div>
      </section>

      {verFiltros && <section className="yc-card app-wip-filters" aria-label="Filtros">
        <Filtros f={f} set={setF} opciones={filtrado.opciones} conFlujo={pasos.length > 0} />
        <div className="app-wip-win">
          <Segmented label="Llegaron en la última" options={VENTANAS} value={win} onChange={setWin} />
          {from && <span className="app-muted">desde {from.slice(5, 16)}, contando hacia atrás desde {read.corte.slice(5, 16)}</span>}
        </div>
        <QuitarFiltros n={filtros} onClick={() => { setF(FILTRO0); setQ(''); setWin('todo'); setLista('linea'); }} />
      </section>}

      <Cuello ps={ps} onVer={(titulo, xs) => setVer({ titulo, ps: xs })} />
      <div className="app-kpi-franja"><Kpis ps={ps} terminadas={term2} onPick={(titulo, xs) => setVer({ titulo, ps: xs })} /></div>

      <section className="yc-card app-wip" aria-labelledby="wip-flow">
        <header className="app-wip-head">
          <h2 id="wip-flow" className="app-h3">{vista === 'orden' ? 'Por orden' : lista === 'aparte' ? 'Reparación y hold' : 'Flujo por estación'}</h2>
          <div className="app-wip-tools">
            <Legend />
            {vista === 'estacion' && <Apartado v={lista} set={(v) => { setLista(v); setOpen(undefined); }} ps={ps} />}
            <Segmented label="Ver" options={VISTAS} value={vista} onChange={setVista} />
            <Button aria-expanded={tl} aria-controls="wip-tl" onClick={() => setTl(!tl)}>{tl ? 'Ocultar línea de tiempo' : 'Mostrar línea de tiempo'}</Button>
          </div>
        </header>
        <AnimatePresence initial={false}>
          {tl && st.length > 0 && (
            <motion.div id="wip-tl" key="tl" className="app-tl-wrap" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.7, 0.2, 1] }}>
              <Suspense fallback={<p className="app-muted">Cargando línea de tiempo…</p>}><WipTimeline st={st} open={open} onPick={pick} onVer={(titulo, xs) => setVer({ titulo, ps: xs })} /></Suspense>
            </motion.div>
          )}
        </AnimatePresence>
        {!ps.length || (vista === 'estacion' && !st.length) ? <p className="app-muted">Ninguna pieza {lista === 'aparte' ? 'en reparación ni en hold' : 'en línea'} con estos filtros.</p>
          : vista === 'orden' ? <OrderTable os={ordenes(ps, term2, ocultas)} onPick={(o) => { setF({ ...f, mo: [o], station: [] }); setVista('estacion'); }} />
          : <FlowTable st={st} open={open} onOpen={setOpen} onPick={(s, k) => setVer({ titulo: `${s.name} · ${k === 'ok' ? 'menos de 2 h' : k === 'warn' ? 'menos de 20 h' : '20 h o más'}`, ps: s.piezas.filter((p) => nivel(p.hours) === k) })} units={(s) => (
            <>
              <UnitTable ps={s.piezas.slice(0, MAX_UNITS)} />
              {s.n > MAX_UNITS && <p className="app-muted">Se muestran las {MAX_UNITS} más antiguas de {n(s.n)}; filtra por orden o serial para ver otras.</p>}
            </>
          )} />}
        <p className="app-muted">
          {n(term2.length)} terminadas (STOCKIN) y {n(ocultas.length)} en empaque (FG, PACK_CTN, PACK_PALT) no se muestran.
          {records.length ? ` Cruce con el TCQS: ${x.soloWip.length} órdenes con piezas en proceso no están en el TCQS; ${x.soloTcqs.length} del TCQS no tienen piezas en proceso.` : ' Carga el TCQS para ver el FPY de cada estación.'}
          {read.bad.length > 0 && ` ${read.bad.length} filas sin serial, estación u hora se ignoraron.`}
        </p>
      </section>
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
