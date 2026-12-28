// Piso de producción (0.95; panel lateral y turnos por grupo desde 0.98): la vista para la TV de la línea, del último WIP guardado
// (el que se carga en WIP · Cargar archivos). A la izquierda el grupo en turno, sus cifras, los filtros y los botones; a la derecha
// «Piezas por hora» (barras verticales que crecen en ola cada 20 s; desde 0.125 sin la lista de bloqueadas y urgentes). Con varios
// valores en un filtro (modelo, MO, estación), cada valor elegido es un grupo y se turnan uno por uno.
// No se carga nada aquí: «Actualizar» vuelve a pedir el último corte; en /pantalla también se actualiza sola con cada WIP nuevo.
// letra de la TV (solo Piso; se carga con esta vista)
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, MultiSelect } from '../../components/ui.tsx';
import { loadWipCortes, loadWipHxh, type FiltrosPiso, type WipMov } from '../../lib/db.ts';
import { CAMPOS_PISO as CAMPOS, enRango, filtrar, gruposDe, llegadas, local, modelosPorHora, rangoPiso, porHora, produccion, turno, urgente, ventanaHoras, vigentes, type CampoPiso as Campo, type Filtro, type Pieza } from '../../lib/wip.ts';
import { ms, serieDe, useDatos } from './Dashboard.tsx';
import { dur, FILTRO0, n } from './wipParts.tsx';
import { useTip } from '../../components/charts.tsx';
import { niceRange } from '../../lib/chart.ts';
import { Icon } from '../../pages/Layout.tsx';
import { useFiltro } from '../../lib/filtro.ts';
import { useApp } from '../../store.ts';

const GRAFICA = 20, VIEJO = 2; // segundos de la gráfica; VIEJO: horas sin un WIP nuevo para avisar en grande
const cuantos = (x: number, uno: string, varios: string) => `${n(x)} ${x === 1 ? uno : varios}`;
type Cifra = 'proceso' | 'urgentes' | 'bloqueadas' | 'avance';
const TURNO = { T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' };

export default function Piso(props: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; meta?: number; rango?: [number, number] }) {
  // la pausa y el modo TV viven aquí: traer un WIP nuevo vuelve a montar el cuerpo y no debe quitarlos
  const [vuelta, setVuelta] = useState(0), [pausa, setPausa] = useState(false), [tv, setTv] = useState(false), [, setMinuto] = useState(0), visto = useRef<number | null>(undefined), usuario = useApp((s) => s.cuenta.usuario), ajena = props.dueno !== undefined; // /pantalla ya se recarga sola
  // `visto`: el corte que está en pantalla (undefined mientras carga)
  const recargar = () => { loadWipCortes.olvidar(); visto.current = undefined; setVuelta((v) => v + 1); };
  // cada minuto: al día la antigüedad y, si hay un WIP más nuevo de la serie que se ve, se trae solo (en pausa espera). Es lo que respalda «En vivo»
  useEffect(() => {
    const t = setInterval(() => { setMinuto((m) => m + 1); if (ajena || document.hidden || pausa) return; loadWipCortes.olvidar(); loadWipCortes().then((cs) => { const de = serieDe(cs, usuario), id = cs.find((c) => c.dueno === de)?.id ?? null; if (visto.current !== undefined && id !== visto.current) recargar(); }, () => {}); }, 60e3);
    return () => clearInterval(t);
  }, [pausa, ajena, usuario]);
  // modo TV (0.112): sin menús ni barra de arriba y en pantalla completa; al salir de pantalla completa (Esc) también sale
  useEffect(() => { document.documentElement.toggleAttribute('data-tv', tv); }, [tv]);
  useEffect(() => { const h = () => { if (!document.fullscreenElement) setTv(false); }; document.addEventListener('fullscreenchange', h); return () => { document.removeEventListener('fullscreenchange', h); document.documentElement.removeAttribute('data-tv'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }; }, []);
  const modoTv = () => { const v = !tv; setTv(v); if (document.fullscreenEnabled) (v ? document.documentElement.requestFullscreen() : document.fullscreenElement ? document.exitFullscreen() : Promise.resolve()).catch(() => {}); };
  return <Cuerpo key={vuelta} {...props} pausa={pausa} setPausa={setPausa} tv={tv} modoTv={modoTv} actualizar={recargar} visto={visto} />;
}

interface Control { pausa: boolean; setPausa: (v: boolean) => void; tv: boolean; modoTv: () => void; actualizar: () => void; visto: { current: number | null | undefined } }
function Cuerpo({ dueno, etapa, filtros, meta, rango, pausa, setPausa, tv, modoTv, actualizar, visto }: Parameters<typeof Piso>[0] & Control) {
  const { d, pasos, fallo, cortes } = useDatos(0, dueno);
  useEffect(() => { if (d !== undefined) visto.current = cortes[0]?.id ?? null; }, [d, cortes, visto]);
  const [elegidos, setF] = useFiltro<Record<Campo, string[]>>(dueno === undefined && !filtros ? 'wip-piso' : null, filtros ?? { model: [], mo: [], station: [] }) /* los de la pantalla (Pantallas) */, [movs, setMovs] = useState<WipMov[]>();
  const f = useMemo(() => vigentes(elegidos, d?.piezas ?? []), [elegidos, d]);
  // paso: el grupo en turno; `ciclo` vuelve a lanzar la ola y la barra de tiempo
  const [paso, setPaso] = useState(0), [ciclo, setCiclo] = useState(0), [ctl, setCtl] = useState(false), [cual, setCual] = useState<Cifra>('avance');
  const barra = useRef<HTMLDivElement>(null), selector = useRef<HTMLDetailsElement>(null);
  // el selector de estación se cierra al tocar fuera (en la TV nadie vuelve a cerrarlo)
  useEffect(() => { const h = (e: PointerEvent) => { if (selector.current?.open && !selector.current.contains(e.target as Node)) selector.current.open = false; }; document.addEventListener('pointerdown', h); return () => document.removeEventListener('pointerdown', h); }, []);
  const base: Filtro = { ...FILTRO0, ...f, stage: etapa ? [etapa] : [] };
  const { opciones } = useMemo(() => filtrar(d?.piezas ?? [], pasos, base), [d, pasos, etapa, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const grupos = useMemo(() => gruposDe(f), [f]), gi = paso % grupos.length, g = grupos[gi];
  const fg: Filtro = g ? { ...base, [g.k]: [g.v] } : base, clave = JSON.stringify(fg);
  const ps = useMemo(() => filtrar(d?.piezas ?? [], pasos, fg).ps, [d, pasos, clave]); // eslint-disable-line react-hooks/exhaustive-deps

  const cols = useMemo(() => { if (!d) return []; const t = turno(d.corte), v = ventanaHoras(d.corte, t === 'pendiente' ? '12' : t); return porHora([], v.ini, v.horas).cols; }, [d]);
  useEffect(() => {
    if (d?.fuente !== 'base' || !cols.length) return;
    let vivo = true;
    loadWipHxh(cols[0], cols.at(-1)!, d.dueno, d.corte).then((m) => vivo && setMovs(m), () => vivo && setMovs([]));
    return () => { vivo = false; };
  }, [d, cols]);
  useEffect(() => { if (pausa) return; const t = setTimeout(() => { setPaso((p) => (p + 1) % grupos.length); setCiclo((c) => c + 1); }, GRAFICA * 1e3); return () => clearTimeout(t); }, [ciclo, pausa, grupos.length]);
  // una cifra elegida vuelve sola a la gráfica al minuto: en la TV nadie la regresa
  useEffect(() => { if (cual === 'avance' || pausa) return; const t = setTimeout(() => setCual('avance'), 60e3); return () => clearTimeout(t); }, [cual, pausa]);
  // en la TV los botones aparecen al mover el mouse o tocar y se ocultan a los 4 s (no mientras el puntero o el foco están en ellos)
  useEffect(() => {
    let t = 0;
    const ver = () => { setCtl(true); clearTimeout(t); t = window.setTimeout(function ocultar() { if (barra.current?.matches(':hover, :focus-within')) t = window.setTimeout(ocultar, 4e3); else setCtl(false); }, 4e3); };
    const ev = ['pointermove', 'pointerdown', 'keydown'] as const;
    ev.forEach((e) => window.addEventListener(e, ver));
    return () => { clearTimeout(t); ev.forEach((e) => window.removeEventListener(e, ver)); };
  }, []);
  const ir = (p: number) => { setPaso(p); setCiclo((c) => c + 1); };
  // como en los filtros del Dashboard: cambiar uno limpia los que dependen de él
  const filtro = (k: Campo, v: string[]) => { const i = CAMPOS.findIndex((c) => c[0] === k); setF({ ...f, [k]: v, ...Object.fromEntries(CAMPOS.slice(i + 1).map((c) => [c[0], []])) }); ir(0); };

  // shortcut: la etapa de una pantalla no filtra las barras (el movimiento no trae etapa)
  // con HxH (dos o más WIP del turno), los movimientos; si no hay, las piezas que llegaron a su estación en el turno (un solo WIP):
  // nunca el total cargado
  const prod = useMemo(() => {
    if (!d || (d.fuente === 'base' && !movs)) return undefined;
    const en = (xs: string[], v?: string) => !xs.length || (v !== undefined && xs.includes(v));
    const ok = (movs ?? []).filter((m) => en(fg.model, m.modelo) && en(fg.station, m.hacia) && en(fg.mo, m.orden)), hasta = d.corte.slice(0, 13);
    const total = (r: ReturnType<typeof produccion>) => r.horas.filter((h) => h.estado !== 'sin').reduce((t, h) => t + h.avance, 0);
    // la fuente se decide con todo el turno (sin filtros): así todos los grupos que se turnan usan la misma regla
    const conHxh = produccion((movs ?? []).map((m) => ({ ...m, n: 1 })), cols, hasta).horas.some((h) => h.avance);
    if (conHxh) { const hxh = produccion(ok, cols, hasta, new Set(cortes.map((c) => c.corte.slice(0, 13))), meta); return { ...hxh, total: total(hxh), modelos: modelosPorHora(ok), deWip: false }; }
    // las que están en STOCKIN también llegaron en el turno; con filtro de estación no cuentan. Sin estación anterior (GROUP_NAME)
    // no se sabe si fue armado terminado (terminaArmado): de un solo WIP las terminadas salen en 0
    const fin = fg.station.length ? [] : d.fin.filter((p) => en(fg.model, p.model) && en(fg.mo, p.mo));
    const movsWip = [...ps, ...fin].flatMap((p) => llegadas([p], cols).map((m) => ({ ...m, modelo: p.model }))), lle = produccion(movsWip, cols, hasta);
    // de un solo WIP una hora vacía no es tiempo muerto (esas piezas pudieron seguir de largo): no se califica
    return { ...lle, horas: lle.horas.map((h) => (h.estado === 'sin' ? h : { ...h, estado: 'normal' as const })), total: total(lle), modelos: modelosPorHora(movsWip), deWip: true };
  }, [d, movs, cols, cortes, clave, ps]); // eslint-disable-line react-hooks/exhaustive-deps

  const actualizarBtn = <Button variant="primary" onClick={actualizar}>Actualizar</Button>;
  // 0.136: mientras llega el WIP, un esqueleto con la forma del Piso (no salta al cargar); si falla, el motivo y «Reintentar»
  if (d === undefined) return (
    <section className="app-piso app-piso-esq" role="status" aria-label="Cargando el último WIP">
      <aside className="app-piso-lado"><i className="yc-skel-b" style={{ blockSize: 96 }} />{[0, 1, 2, 3].map((k) => <i key={k} className="yc-skel-b" style={{ blockSize: 84 }} />)}</aside>
      <div className="yc-card app-piso-vista"><i className="yc-skel-b" style={{ inlineSize: '55%', blockSize: 40 }} /><i className="yc-skel-b" style={{ inlineSize: '30%', blockSize: 16 }} />
        <div className="app-piso-esq-barras">{[40, 90, 60, 20, 0, 0, 0, 0].map((h, k) => <i key={k} className="yc-skel-b" style={{ blockSize: `${Math.max(h, 3)}%` }} />)}</div></div>
    </section>
  );
  if (!d) return <section className="app-piso"><div className={`yc-card app-empty${fallo ? ' app-piso-fallo' : ''}`}>{fallo ? <>
    <Icon d="M12 8v5M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" /><h3>No se pudo leer el último WIP</h3><p className="app-muted">{fallo}</p>
    <Button variant="primary" onClick={actualizar}><Icon d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />Reintentar</Button></> : <p>Aún no hay un WIP guardado: se carga en <Link to="/wip/carga">WIP · Cargar archivos</Link>.</p>}</div>{!fallo && actualizarBtn}</section>;

  const bloq = ps.filter((p) => p.blocked), urg = ps.filter((p) => urgente(p.hours)), pct = (x: number) => `${ps.length ? Math.round((x / ps.length) * 100) : 0} %`, edad = (ms(local()) - ms(d.corte)) / 36e5;
  const activos = CAMPOS.filter(([k]) => f[k].length), ahora = local().slice(0, 13), i = cols.indexOf(ahora);
  const viejo = edad > VIEJO, delEquipo = d.fuente !== 'base'; // delEquipo: el archivo de este equipo (sin base o sin cortes guardados): no llega nada nuevo
  // el promedio para el rango, sin la hora en curso (apenas empieza y lo bajaría)
  const cerradas = prod?.horas.filter((h) => h.estado !== 'sin' && h.hora < ahora) ?? [], promCerradas = cerradas.length ? cerradas.reduce((t, h) => t + h.avance, 0) / cerradas.length : prod?.prom ?? 0;
  // fase 5 (A · hora grande): la hora en curso en grande; el color sale del ritmo (lo que va, llevado a 60 min), no de lo que va,
  // para que a las 17:05 no salga todo «abajo»
  const rg = rangoPiso(meta, promCerradas, rango), hAhora = prod?.horas.find((h) => h.hora === ahora && h.estado !== 'sin'), mins = Number((d.corte.slice(0, 13) === ahora ? d.corte : local()).slice(14, 16)); // las piezas cuentan hasta el corte
  const est = hAhora && rg[1] ? enRango(Math.round((hAhora.avance * 60) / Math.max(mins, 10)), rg) : undefined, faltan = hAhora ? rg[0] - hAhora.avance : 0;
  const quedan = cols.length - i - 1, cuenta = (k: 'model' | 'mo') => new Set(ps.map((p) => p[k])).size;
  // por criticidad; tocar una muestra dónde están sus piezas (el movimiento por hora no dice cuáles eran urgentes o bloqueadas)
  const cifras: Dato[] = [
    { k: 'proceso', label: 'En proceso', v: ps.length, sub: `${cuantos(cuenta('model'), 'modelo', 'modelos')} · ${cuantos(cuenta('mo'), 'orden', 'órdenes')}`, d: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5', ps },
    { k: 'urgentes', label: 'Urgentes · más de 100 h', v: urg.length, sub: urg.length ? `${pct(urg.length)} · la más antigua, ${dur(urg.reduce((m, p) => Math.max(m, p.hours), 0))}` : 'ninguna', d: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', ps: urg },
    { k: 'bloqueadas', label: 'Bloqueadas', v: bloq.length, sub: bloq.length ? `${pct(bloq.length)} de lo que está en proceso` : 'ninguna', d: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', ps: bloq },
    { k: 'avance', label: `${prod?.deWip ? 'Llegaron' : 'Avanzaron'} en el turno`, v: prod?.total, sub: prod ? `${n(Math.round(prod.prom))} por hora` : '', d: 'M3 17l6-6 4 4 8-8M14 7h7v7', ps: [] },
  ];
  return (
    <section className={`app-piso${pausa ? ' is-pausa' : ''}`} aria-label="Piso de producción">
      <aside className="app-piso-lado">
        {/* 0.135: la tarjeta es el selector de estación (mismo patrón <details> que el menú de áreas) */}
        <details ref={selector} className="yc-card app-piso-grupo app-menu" onKeyDown={(e) => { if (e.key === 'Escape' && e.currentTarget.open) { e.currentTarget.open = false; e.currentTarget.querySelector('summary')?.focus(); } }} onClick={(e) => { if ((e.target as Element).closest('.app-menu-pop button')) e.currentTarget.open = false; }}>
          <summary aria-live="polite">
            <span className="app-muted">Mostrando{g ? ` · ${g.label}` : ''}</span>
            <b>{g ? g.v : activos.length ? activos.map(([k]) => f[k][0]).join(' · ') : etapa || 'Toda la línea'}</b>
            {grupos.length > 1 && <span className="app-piso-dots" aria-hidden>{grupos.map((_, i) => <i key={i} className={i === gi ? 'is-on' : undefined} />)}</span>}
            {grupos.length > 1 && <small className="app-muted">{gi + 1} de {grupos.length} · cambia cada {GRAFICA} s</small>}
            <Icon d="M6 9l6 6 6-6" />
          </summary>
          <div className="app-menu-pop">
            {['', ...opciones.station].map((v) => {
              const on = v ? f.station.length === 1 && f.station[0] === v : !f.station.length;
              return <button key={v || 'todo'} type="button" className="app-menu-item" aria-current={on ? 'page' : undefined} onClick={() => filtro('station', v ? [v] : [])}>{v || 'Toda la línea'}{on && <Icon d="M5 12l5 5 9-10" />}</button>;
            })}
          </div>
        </details>
        <div className="app-piso-tres" role="group" aria-label="Cifras: toca una para ver dónde están sus piezas">
          {cifras.map((c) => (
            <button key={c.k} type="button" className={`t-${c.k}${c.v ? '' : ' is-cero'}`} aria-pressed={cual === c.k} onClick={() => setCual(cual === c.k ? 'avance' : c.k)}>
              <Icon d={c.d} /><span className="app-piso-k">{c.label}</span><b>{c.v === undefined ? '…' : n(c.v)}</b><small>{c.sub}</small>
            </button>
          ))}
        </div>
      </aside>
      <section className="yc-card app-piso-vista" aria-label="Piezas por hora">
        <i key={`p${ciclo}`} className="app-piso-prog" style={{ animationDuration: `${GRAFICA}s` }} aria-hidden />
        <header className="app-piso-top">
          {hAhora && (
            <div className={`app-piso-hora is-${est ?? 'normal'}`}>
              <span>{`Esta hora · ${ahora.slice(11, 13)}:00${rg[1] ? ` · ${meta ? 'meta' : 'rango'} ${rg[0]}–${rg[1]}` : ''}`}</span>
              <p><b><Cuenta v={hAhora.avance} /></b>{meta || promCerradas ? <small>/ {n(Math.round(meta || promCerradas))}</small> : null}
                {est && <em>{est === 'bajo' ? `a este ritmo, abajo${faltan > 0 ? ` · faltan ${n(faltan)} en ${60 - Number(local().slice(14, 16))} min` : ''}` : est === 'alto' ? 'a este ritmo, arriba del rango' : 'a este ritmo, en rango'}</em>}</p>
            </div>
          )}
          <p className="app-piso-frase">{prod?.total ? <>{prod.deWip ? 'Llegaron' : 'Avanzaron'} <em><Cuenta v={prod.total} /> piezas</em> · <em>{n(Math.round(prod.prom))} por hora</em>{meta ? <em>{` de ${n(meta)} meta`}</em> : null}{etapa && !prod.deWip && ' (toda la línea)'}</> : prod ? <>Ninguna pieza avanzó en este turno</> : <>Cargando el turno…</>}</p>
          <span className={`app-piso-estado is-${pausa ? 'pausa' : viejo || delEquipo ? 'viejo' : 'vivo'}`} role="status"><i aria-hidden />{pausa ? 'PAUSADO' : viejo ? 'Datos atrasados' : delEquipo ? 'Archivo de este equipo' : 'En vivo'}</span>
          <ul className="app-piso-chips" aria-label="De cuándo son los datos">
            <li>{TURNO[turno(d.corte)]}</li><li>{`Corte ${d.corte.slice(0, 10) === ahora.slice(0, 10) ? '' : `${d.corte.slice(8, 10)}/${d.corte.slice(5, 7)} `}${d.corte.slice(11, 16)}`}</li>
            <li className={viejo ? 'is-viejo' : undefined}>{edad < 1 ? 'Hace menos de 1 h' : `Hace ${dur(edad)}`}</li>
            {turno(d.corte) !== 'pendiente' && <li>{i < 0 ? 'Turno terminado' : quedan ? `${quedan === 1 ? 'Queda' : 'Quedan'} ${quedan} h` : 'Última hora del turno'}</li>}
          </ul>
        </header>
        {viejo && <p className="app-piso-viejo" role="alert"><Icon d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" /><span>{`Es el corte de las ${d.corte.slice(11, 16)}, no el turno en vivo: falta lo que se movió después.`}</span><Link className="yc-btn yc-btn-primary app-piso-carga" to="/wip/carga">Cargar WIP</Link></p>}
        {cual === 'avance' ? <Horas key={ciclo} horas={prod?.horas} modelos={prod?.modelos} centro={meta || promCerradas} meta={!!meta} rango={rg} propio={!!rango} una={cerradas.length < 2} deWip={prod?.deWip} ahora={ahora} />
          : <Donde cifra={cifras.find((c) => c.k === cual)!} volver={() => setCual('avance')} />}
      </section>
      {/* pie propio, debajo de la gráfica: nunca la tapa. En la TV quedan solo Pausa y Salir, bajo las cifras */}
      <div ref={barra} className={`app-piso-ctl${ctl ? ' is-ver' : ''}`} role="toolbar" aria-label="Controles del piso" onFocus={() => setCtl(true)}>
        <span className="app-piso-filtros">{CAMPOS.map(([k, label, todos]) => <MultiSelect key={k} label={label} todos={todos} value={f[k]} options={opciones[k]} onChange={(v) => filtro(k, v)} />)}</span>
        <Button aria-pressed={pausa} onClick={() => { if (pausa) ir(paso); setPausa(!pausa); }}>{/* al seguir, la vista vuelve a empezar: la barra y el tiempo van juntos */}{pausa ? <><Icon d="M7 5l12 7-12 7z" />Seguir</> : <><Icon d="M9 5v14M15 5v14" />Pausa</>}</Button>
        <Button aria-pressed={tv} onClick={modoTv}>{tv ? <><Icon d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5" />Salir del modo TV</> : <><Icon d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />Modo TV</>}</Button>
        <Button className="app-piso-act" onClick={actualizar}>Actualizar</Button>
      </div>
    </section>
  );
}

const CHIP: Record<string, string> = { ok: 'En rango', bajo: 'Abajo', alto: 'Arriba', curso: 'En curso', sin: 'Sin corte', est: 'Estimado', muerto: 'Sin movimiento' };
/** Número que sube de 0 a su valor (respeta «reducir movimiento»). */
function Cuenta({ v }: { v: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now();
    let id = 0;
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / 1100), e = 1 - (1 - k) ** 3; // ease-out
      if (ref.current) ref.current.textContent = n(Math.round(v * e));
      if (k < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [v]);
  return <span ref={ref}>{n(v)}</span>;
}

interface Dato { k: Cifra; label: string; v?: number; sub: string; d: string; ps: Pick<Pieza, 'station'>[] }
/** Dónde están las piezas de una cifra: las estaciones que más tienen. */
function Donde({ cifra, volver }: { cifra: Dato; volver: () => void }) {
  const por = new Map<string, number>();
  for (const p of cifra.ps) por.set(p.station, (por.get(p.station) ?? 0) + 1);
  const xs = [...por].sort((a, b) => b[1] - a[1]), ver = xs.slice(0, 8), resto = xs.slice(8);
  return (
    <div className={`app-piso-donde t-${cifra.k}`}>
      <p><b>{cifra.label}</b> <span className="app-muted">por estación</span><Button variant="quiet" onClick={volver}>Ver piezas por hora</Button></p>
      {ver.length ? <ol>{ver.map(([est, c], i) => <li key={est}><span className="app-mono">{est}</span><span className="app-piso-tira" aria-hidden><i style={{ inlineSize: `${(c / ver[0][1]) * 100}%`, animationDelay: `${i * 60}ms` }} /></span><b>{n(c)}</b></li>)}</ol> : <p>Ninguna pieza</p>}
      {resto.length > 0 && <p className="app-muted">{`${cuantos(resto.length, 'estación', 'estaciones')} más: ${n(resto.reduce((t, x) => t + x[1], 0))} piezas`}</p>}
    </div>
  );
}

/** Piezas por hora con su escala: la franja del rango y el promedio cruzan toda la gráfica. Cada barra va partida por modelo: los 3 que
 * más avanzaron en el turno, con su letra (los nombres reales no caben en la barra), y el resto; el desglose sale con el cursor o el teclado. */
function Horas({ horas, modelos, centro, meta, rango, propio, una, deWip, ahora }: { horas?: ReturnType<typeof produccion>['horas']; modelos?: ReturnType<typeof modelosPorHora>; centro: number; meta: boolean; rango: [number, number]; propio: boolean; una: boolean; deWip?: boolean; ahora: string }) {
  const tip = useTip();
  if (!horas) return <p className="app-muted">Sin movimientos guardados de este turno.</p>;
  const [lo, hi] = rango, eje = niceRange(0, Math.max(5, hi * 1.1, ...horas.map((h) => h.avance * 1.1))), pc = (x: number) => `${(x / eje.hi) * 100}%`;
  const turno = new Map<string, number>();
  for (const h of horas) for (const [m, c] of modelos?.get(h.hora) ?? []) turno.set(m, (turno.get(m) ?? 0) + c);
  const top = [...turno].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3), otros = turno.size - top.length;
  const xs = horas.map((h) => {
    // la hora en curso no se califica: apenas va empezando
    const curso = h.hora === ahora, sin = h.estado === 'sin', k = curso ? 'curso' : sin ? (h.hora < ahora ? 'sin' : 'futura') : !hi || h.estado === 'est' || h.estado === 'muerto' ? h.estado : enRango(h.avance, rango);
    const por = modelos?.get(h.hora) ?? [], de = new Map(por), arriba = top.map(([m], i): [string, number] => ['ABC'[i], de.get(m) ?? 0]);
    const partes = [...arriba, ['+', h.avance - arriba.reduce((t, x) => t + x[1], 0)] as [string, number]].filter((x) => x[1] > 0);
    return { ...h, k, sin, por, partes: h.avance ? partes : [], hh: `${h.hora.slice(11, 13)}:00` };
  });
  const hay = (k: string) => xs.some((x) => x.k === k);
  return (
    <div className="app-piso-graf" role="group" aria-label="Piezas que avanzaron por hora">
      <div className="app-piso-plano">
        {Array.from({ length: eje.n + 1 }, (_, i) => i * eje.step).filter(Number.isInteger).map((t) => <span key={t} className="app-piso-eje" style={{ insetBlockEnd: pc(t) }} aria-hidden><em>{n(t)}</em></span>)}
        {hi > 0 && <span className="app-piso-rango" style={{ insetBlockEnd: pc(lo), blockSize: pc(hi - lo) }} aria-hidden />}
        {centro > 0 && <span className="app-piso-prom" style={{ insetBlockEnd: pc(centro) }}><em>{hi > 0 && <span>{`Rango ${n(lo)}–${n(hi)}`}</span>}<b>{`${meta ? 'Meta' : 'Promedio'} ${n(Math.round(centro))}`}</b></em></span>}
        <div className="app-piso-horas">{xs.map((x, i) => (
          <div key={x.hora} className={`is-${x.k}`} role="img" tabIndex={x.por.length ? 0 : undefined} aria-current={x.k === 'curso' ? 'time' : undefined}
            aria-label={`${x.hh}: ${x.sin ? '' : `${n(x.avance)} piezas, `}${CHIP[x.k] || 'por venir'}${x.por.length ? `. ${x.por.slice(0, 5).map(([m, c]) => `${m} ${n(c)}`).join(', ')}` : ''}`}
            {...(x.por.length ? tip.on(`${x.hh} · ${n(x.avance)} piezas`, x.por.slice(0, 8).map(([m, c]) => [m, n(c)])) : {})}>
            {!x.sin && <b style={{ insetBlockEnd: pc(x.avance), animationDelay: `${i * 90 + 350}ms` }}>{n(x.avance)}</b>}
            <span className="app-piso-barra" style={{ blockSize: x.sin ? undefined : pc(x.avance), animationDelay: `${i * 90}ms` }}>
              {x.partes.map(([m, c]) => <i key={m} style={{ flexGrow: c }}><small>{m}</small></i>)}
            </span>
          </div>
        ))}</div>
      </div>
      <div className="app-piso-pies" aria-hidden>{xs.map((x) => <span key={x.hora} className={`is-${x.k}`}><b>{x.hh}</b><em>{CHIP[x.k]}</em></span>)}</div>
      {top.length > 0 && <p className="app-piso-modelos">{top.map(([m, c], i) => <span key={m}><i aria-hidden>{'ABC'[i]}</i><span className="app-mono">{m}</span> <b>{n(c)}</b></span>)}
        {otros > 0 && <span><i aria-hidden>+</i>{`${cuantos(otros, 'modelo', 'modelos')} más`} <b>{n([...turno.values()].reduce((t, c) => t + c, 0) - top.reduce((t, x) => t + x[1], 0))}</b></span>}</p>}
      <p className="app-piso-ley app-muted">
        {(hay('ok') || hay('alto')) && <span><i className="is-ok" />En rango o arriba</span>}{hay('bajo') && <span><i className="is-bajo" />Abajo</span>}
        {hay('est') && <span><i className="is-est" />Estimado (sin WIP en esa hora)</span>}{hay('curso') && <span><i className="is-curso" />En curso</span>}
        {hi > 0 && !propio && <span>{`Rango: ${meta ? 'meta' : 'promedio'} ±15 %${una && !meta ? ', de una sola hora' : ''}`}</span>}
        {deWip && <span>Un solo WIP: piezas que llegaron a su estación</span>}
      </p>
      {tip.el}
    </div>
  );
}
