import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button, Segmented } from '../../components/ui.tsx';
import { CAMPOS, cruce, desde, filtrar, lugarDe, ordenes, readWipMo, stations, urgente, type Filtro, type Paso, type Pieza, type Ventana } from '../../lib/wip.ts';
import { useApp } from '../../store.ts';
import { loadWipCortes } from '../../lib/db.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { pctText } from '../../lib/tcqs.ts';
import FlujoPiezas, { LeyendaTiempo, masVieja } from './FlujoPiezas.tsx';
import { ETIQUETA, FILTRO0, Filtros, type St, n, OrderTable, Seriales, useFlujo, useWip } from './wipParts.tsx';
import { useFiltro } from '../../lib/filtro.ts';

const VENTANAS: { value: Ventana; label: string }[] = [
  { value: 'hora', label: 'Hora' }, { value: 'turno', label: 'Turno' }, { value: 'dia', label: 'Día' }, { value: 'semana', label: 'Semana' }, { value: 'todo', label: 'Todo' },
];
const VISTAS = [{ value: 'estacion' as const, label: 'Por estación' }, { value: 'orden' as const, label: 'Por orden' }];
const HORA = { base: 'La hora del corte es la guardada en la base.', archivo: 'La hora del corte sale del propio reporte.', carga: 'El reporte no trae horas: se cuentan hasta que se cargó el archivo.', movimiento: 'Las horas se cuentan hasta el último movimiento del archivo.' };
/** Cada pieza en proceso está en uno solo de estos tres; bloqueada y urgente son aparte y cruzan los tres. */
type Grupo = 'linea' | 'retenidas' | 'reparacion';
const GRUPOS: { k: Grupo; label: string; clase: string }[] = [{ k: 'linea', label: 'En línea', clase: 'is-stock' }, { k: 'retenidas', label: 'Retenidas', clase: 'is-assy' }, { k: 'reparacion', label: 'Reparación y bonepile', clase: 'is-ret' }];
const grupoDe = (p: Pieza): Grupo => (p.estado === 'Línea' ? 'linea' : p.estado === 'Hold' ? 'retenidas' : 'reparacion');
const MARCA = { urgentes: 'Urgentes (> 100 h)', bloqueadas: 'Bloqueadas' };
type Marca = keyof typeof MARCA;
const GLOSARIO = [
  ['WIP', 'Work in process: piezas que entraron a la línea y aún no se terminan.'],
  ['En línea', 'En una estación normal de la ruta.'],
  ['Retenidas', 'En una estación HOLD-. En el MES: hold.'],
  ['Reparación y bonepile', 'En una estación R_ o REPAIR, o en la pila de falladas (B28M, B30M, B31M).'],
  ['Bloqueada', 'El MES le puso ERROR_FLAG. Puede estar en línea, retenida o en reparación.'],
  ['Urgente', 'Más de 100 h en la misma estación.'],
  ['FPY', 'First pass yield: porcentaje que pasa a la primera. Sale del reporte TCQS; sin él, la columna no aparece.'],
];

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
  const pasos = useFlujo(), [f, setF] = useFiltro<Filtro>('wip-piezas', FILTRO0), [q, setQ] = useFiltro('wip-piezas-q', ''), [win, setWin] = useFiltro<Ventana>('wip-piezas-win', 'todo');
  // serial que llega desde Ctrl K (0.86): se pone en el buscador y se limpia el estado para que «atrás» no lo repita
  const loc = useLocation(), nav = useNavigate(), deK = (loc.state as { serial?: string } | null)?.serial;
  useEffect(() => { if (deK) { setQ(deK); setGrupo(''); setMarcas([]); nav(loc.pathname + loc.hash, { replace: true, state: null }); } }, [loc.key]);
  const [vista, setVista] = useState<'estacion' | 'orden'>('estacion'), [tl, setTl] = useState(false), [grupo, setGrupo] = useFiltro<Grupo | ''>('wip-piezas-grupo', ''), [marcas, setMarcas] = useFiltro<Marca[]>('wip-piezas-marcas', []);
  const [open, setOpen] = useState<string>(), [ver, setVer] = useState<{ titulo: string; ps: Pieza[] }>();
  const [verFiltros, setVerFiltros] = useState(false); // simple (0.89): los filtros se abren a pedido; el serial queda a la vista
  const [ultimo, setUltimo] = useState<string>(); // último corte guardado en la base: si el archivo es anterior, son datos antiguos
  const usuario = useApp((s) => s.cuenta.usuario);
  useEffect(() => { loadWipCortes().then((cs) => setUltimo(cs.find((c) => !usuario || c.dueno === usuario)?.corte), () => {}); }, [usuario]);

  const all = useMemo(() => (read && !read.missing.length ? mine(read.piezas) : []), [read, mine]);
  const filtrado = useMemo(() => filtrar(all, pasos, f), [all, pasos, f]);
  if (!read) return (
    <>
      <PageHead title="Piezas" sub="Dónde está cada pieza y desde hace cuánto" />
      <p className="yc-card app-empty">{read === undefined ? 'Buscando tu último corte guardado…' : <>Aún no hay un WIP tuyo guardado. Carga el reporte WIP (general o por orden) en <Link to="/wip/carga">Cargar archivos</Link>.</>}</p>
    </>
  );
  if (read.missing.length) return (
    <>
      <PageHead title="Piezas" sub="Dónde está cada pieza y desde hace cuánto" />
      <p className="yc-card app-empty"><Badge tone="bad">Faltan columnas</Badge> Al archivo le faltan: {read.missing.join(', ')}.</p>
    </>
  );

  const from = desde(read.corte, win), term = q.trim().toUpperCase();
  const otros = (p: Pieza) => (!term || p.serial.toUpperCase().includes(term)) && p.at >= from;
  // `base`: con los filtros pero sin las tarjetas, que cuentan sobre ella; la tabla enseña `ps`, con todo
  const base = filtrado.ps.filter(otros), con = (m: Marca) => marcas.includes(m), urg = base.filter((p) => urgente(p.hours)), bloq = base.filter((p) => p.blocked);
  const ps = base.filter((p) => (!grupo || grupoDe(p) === grupo) && (!con('urgentes') || urgente(p.hours)) && (!con('bloqueadas') || p.blocked));
  // lo retenido y lo que está en reparación no es de la línea: va al final, en su propio grupo
  const enLinea = porEtapa(stations(ps.filter((p) => p.estado === 'Línea'), records), pasos, records), fuera = GRUPOS.slice(1).flatMap((g) => stations(ps.filter((p) => grupoDe(p) === g.k), records).map((s) => ({ ...s, section: g.label })));
  const st: St[] = [...enLinea, ...fuera], x = cruce(all, records);
  // terminadas y empaque: con los mismos filtros (su estación no se filtra: STOCKIN, PACK_CTN…)
  const fin = (xs: Pieza[]) => filtrar(xs, pasos, { ...f, station: [] }).ps.filter(otros);
  const term2 = fin(mine(read.terminadas)), ocultas = fin(mine(read.ocultas));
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
      <PageHead title="Piezas" sub="Dónde está cada pieza y desde hace cuánto">
        <Link className="yc-btn yc-btn-secondary" to="/wip/descargas">Descargar reporte</Link>
      </PageHead>
      <section className={`yc-card app-fp-alerta${urg.length ? ' is-bad' : ''}`} aria-label="Piezas urgentes">
        <div>
          <p>{urg.length ? <><strong>{n(urg.length)}</strong> <span>{urg.length === 1 ? 'pieza lleva más de 100 h en su estación' : 'piezas llevan más de 100 h en su estación'}</span></> : 'Ninguna pieza lleva más de 100 h en su estación'}</p>
          <p className="app-muted">{urg.length > 0 && <><span>{`${pct(urg.length)} de lo que está en proceso`}</span>{' · '}<span>{`la más antigua, ${masVieja(urg)}`}</span></>}</p>
        </div>
        {(urg.length > 0 || con('urgentes')) && <Button variant={con('urgentes') ? 'secondary' : 'primary'} aria-pressed={con('urgentes')} onClick={() => marcar('urgentes')}>{con('urgentes') ? 'Ver todas' : 'Ver solo urgentes'}</Button>}
      </section>

      <div className="app-fp-kpis">
        <section className="yc-card yc-pad" aria-label="En proceso">
          <button type="button" className="app-fp-k" aria-pressed={!grupo} onClick={() => elegir('')}><span className="yc-kpi-label">En proceso</span><span className="yc-kpi-value">{n(base.length)}</span></button>
          <div className="app-fp-g">
            <span className="app-db-acum-bar" aria-hidden>{GRUPOS.map((g) => { const k = base.filter((p) => grupoDe(p) === g.k).length; return k > 0 && <i key={g.k} className={g.clase} style={{ flexGrow: k }} />; })}</span>
            <div role="group" aria-label="Filtrar por estado">{GRUPOS.map((g) => (
              <button key={g.k} type="button" className="app-fp-n" aria-pressed={grupo === g.k} onClick={() => elegir(g.k)}><span className="app-db-acum-bar" aria-hidden><i className={g.clase} /></span><span>{g.label}</span> <b>{n(base.filter((p) => grupoDe(p) === g.k).length)}</b></button>
            ))}</div>
          </div>
        </section>
        <button type="button" className="yc-card yc-pad app-fp-k" aria-pressed={con('bloqueadas')} onClick={() => marcar('bloqueadas')} disabled={!bloq.length && !con('bloqueadas')}>
          <span className="yc-kpi-label">Bloqueadas</span><span className="yc-kpi-value">{n(bloq.length)}</span><span className="yc-kpi-sub">{base.length ? `${pct(bloq.length)} del total, en cualquier estado` : 'en cualquier estado'}</span>
        </button>
      </div>

      <section className="yc-card app-fp-barra" aria-label="Buscar y filtrar">
        <input className="yc-input app-wip-serial" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar serial…" aria-label="Serial" />
        <Button aria-expanded={verFiltros} onClick={() => setVerFiltros(!verFiltros)}><span>Filtros</span>{abiertos > 0 && <b className="app-db-n">{abiertos}</b>}</Button>
        {chips.length > 0 && <ul aria-label="Filtros activos">{chips.map((c) => <li key={c.k}><button type="button" className="app-fp-chip" title="Quitar este filtro" onClick={c.quitar}><span>{c.campo}</span> <b>{c.valor}</b> <span aria-hidden>×</span></button></li>)}
          <li><Button variant="quiet" onClick={quitarTodo}>Quitar todos</Button></li></ul>}
      </section>

      {verFiltros && <section className="yc-card app-wip-filters" aria-label="Filtros">
        <Filtros f={f} set={setF} opciones={filtrado.opciones} conFlujo={pasos.length > 0} />
        <div className="app-wip-win">
          <Segmented label="Llegaron en la última" options={VENTANAS} value={win} onChange={setWin} />
          {from && <span className="app-muted">desde {from.slice(5, 16)}, contando hacia atrás desde {read.corte.slice(5, 16)}</span>}
        </div>
      </section>}

      <section className="yc-card app-wip" aria-labelledby="wip-flow">
        <header className="app-wip-head">
          <div><h2 id="wip-flow" className="app-h3">{vista === 'orden' ? 'Por orden' : 'Flujo por estación'}</h2>
            <p className="app-muted app-fp-hora" role="status">{ps.length === base.length ? `${n(ps.length)} ${ps.length === 1 ? 'pieza' : 'piezas'}` : `${n(ps.length)} de ${n(base.length)} piezas`}</p></div>
          <div className="app-wip-tools">
            <Segmented label="Ver" options={VISTAS} value={vista} onChange={setVista} />
            {vista === 'estacion' && <Button aria-pressed={tl} aria-controls="wip-tabla" onClick={() => setTl(!tl)}>{tl ? 'Ocultar línea de tiempo' : 'Mostrar línea de tiempo'}</Button>}
          </div>
        </header>
        <div className="app-fp-meta">
          <LeyendaTiempo />
          <p className="app-muted"><span>{`Tiempo contado hasta ${read.corte.slice(0, 16)}`}</span>{' · '}<span>{`último movimiento ${read.ultimo.slice(0, 16)}`}</span>
            {ultimo && read.corte.slice(0, 16) < ultimo.slice(0, 16) && <> <Badge tone="warn" title={`Anterior al último corte guardado (${ultimo})`}>Datos antiguos</Badge></>}</p>
          <details className="app-fp-i" onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.open = false; e.currentTarget.querySelector('summary')?.focus(); } }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
            <summary aria-label="Origen de los datos y glosario" title="Origen de los datos y glosario">i</summary>
            <div className="yc-card" tabIndex={-1}>
              <h3 className="app-h3">Origen de los datos</h3>
              <p><span className="app-mono">{read.archivo}</span></p>
              <p>{read.base ? 'Último corte guardado en la base. Carga un WIP para ver el de este equipo.' : read.formato === 'por orden' ? 'Reporte por orden, cargado en este equipo.' : 'Reporte general, cargado en este equipo.'}</p>
              <p>{HORA[read.fuente]}</p>
              <h3 className="app-h3">Glosario</h3>
              <dl>{GLOSARIO.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
            </div>
          </details>
        </div>
        {!ps.length ? <p className="app-muted">Ninguna pieza con estos filtros.</p>
          : vista === 'orden' ? <OrderTable os={os} onPick={(o) => { setF({ ...f, mo: [o], station: [] }); setVista('estacion'); }} />
          : <FlujoPiezas st={st} base={base} tl={tl} open={open} onOpen={setOpen} onVer={(titulo, xs) => setVer({ titulo, ps: xs })}
              onBloqueadas={(s) => { if (!con('bloqueadas')) setMarcas([...marcas, 'bloqueadas']); setOpen(s.id); }} />}
        <p className="app-muted">
          {n(term2.length)} en STOCKIN y {n(ocultas.length)} en empaque (FG, PACK_CTN, PACK_PALT) no se muestran.
          {records.length ? ` Cruce con el TCQS: ${x.soloWip.length} órdenes con piezas en proceso no están en el TCQS; ${x.soloTcqs.length} del TCQS no tienen piezas en proceso.` : ' Carga el TCQS para ver el FPY de cada estación.'}
          {read.bad.length > 0 && ` ${read.bad.length} filas sin serial, estación u hora se ignoraron.`}
        </p>
      </section>
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </>
  );
}
