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
import { CAMPOS_PISO as CAMPOS, enRango, filtrar, gruposDe, llegadas, local, rangoPiso, porHora, produccion, turno, urgente, ventanaHoras, vigentes, type CampoPiso as Campo, type Filtro } from '../../lib/wip.ts';
import { ms, useDatos } from './Dashboard.tsx';
import { dur, FILTRO0, n } from './wipParts.tsx';
import { Icon } from '../../pages/Layout.tsx';
import { useFiltro } from '../../lib/filtro.ts';

const GRAFICA = 20, VIEJO = 2; // segundos de la gráfica; VIEJO: horas sin un WIP nuevo para avisar en grande
const TURNO = { T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' };

export default function Piso(props: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; meta?: number; rango?: [number, number] }) {
  const [vuelta, setVuelta] = useState(0);
  return <Cuerpo key={vuelta} {...props} actualizar={() => { loadWipCortes.olvidar(); setVuelta((v) => v + 1); }} />;
}

function Cuerpo({ dueno, etapa, filtros, meta, rango, actualizar }: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; meta?: number; rango?: [number, number]; actualizar: () => void }) {
  const { d, pasos, fallo, cortes } = useDatos(0, dueno);
  const [elegidos, setF] = useFiltro<Record<Campo, string[]>>(dueno === undefined && !filtros ? 'wip-piso' : null, filtros ?? { model: [], mo: [], station: [] }) /* los de la pantalla (Pantallas) */, [movs, setMovs] = useState<WipMov[]>();
  const f = useMemo(() => vigentes(elegidos, d?.piezas ?? []), [elegidos, d]);
  // paso: el grupo en turno; `ciclo` vuelve a lanzar la ola y la barra de tiempo
  const [paso, setPaso] = useState(0), [ciclo, setCiclo] = useState(0), [pausa, setPausa] = useState(false), [tv, setTv] = useState(false), [ctl, setCtl] = useState(false);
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
  // modo TV (0.112): sin menús ni barra de arriba y en pantalla completa; al salir de pantalla completa (Esc) también sale
  useEffect(() => { document.documentElement.toggleAttribute('data-tv', tv); }, [tv]);
  useEffect(() => { const h = () => { if (!document.fullscreenElement) setTv(false); }; document.addEventListener('fullscreenchange', h); return () => { document.removeEventListener('fullscreenchange', h); document.documentElement.removeAttribute('data-tv'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }; }, []);
  const modoTv = () => { const v = !tv; setTv(v); if (document.fullscreenEnabled) (v ? document.documentElement.requestFullscreen() : document.fullscreenElement ? document.exitFullscreen() : Promise.resolve()).catch(() => {}); };
  // controles en una barra que aparece al mover el mouse o tocar y se oculta a los 4 s (no mientras el puntero o el foco están en ella)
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
    if (conHxh) { const hxh = produccion(ok, cols, hasta, new Set(cortes.map((c) => c.corte.slice(0, 13))), meta); return { ...hxh, total: total(hxh), deWip: false }; }
    // las que están en STOCKIN también llegaron en el turno; con filtro de estación no cuentan. Sin estación anterior (GROUP_NAME)
    // no se sabe si fue armado terminado (terminaArmado): de un solo WIP las terminadas salen en 0
    const fin = fg.station.length ? [] : d.fin.filter((p) => en(fg.model, p.model) && en(fg.mo, p.mo));
    const lle = produccion(llegadas([...ps, ...fin], cols), cols, hasta);
    // de un solo WIP una hora vacía no es tiempo muerto (esas piezas pudieron seguir de largo): no se califica
    return { ...lle, horas: lle.horas.map((h) => (h.estado === 'sin' ? h : { ...h, estado: 'normal' as const })), total: total(lle), deWip: true };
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

  const bloq = ps.filter((p) => p.blocked).length, urg = ps.filter((p) => urgente(p.hours)).length, edad = (ms(local()) - ms(d.corte)) / 36e5;
  const activos = CAMPOS.filter(([k]) => f[k].length), ahora = local().slice(0, 13), i = cols.indexOf(ahora);
  const viejo = edad > VIEJO;
  // el promedio para el rango, sin la hora en curso (apenas empieza y lo bajaría)
  const cerradas = prod?.horas.filter((h) => h.estado !== 'sin' && h.hora < ahora) ?? [], promCerradas = cerradas.length ? cerradas.reduce((t, h) => t + h.avance, 0) / cerradas.length : prod?.prom ?? 0;
  // fase 5 (A · hora grande): la hora en curso en grande; el color sale del ritmo (lo que va, llevado a 60 min), no de lo que va,
  // para que a las 17:05 no salga todo «abajo»
  const rg = rangoPiso(meta, promCerradas, rango), hAhora = prod?.horas.find((h) => h.hora === ahora && h.estado !== 'sin'), mins = Number((d.corte.slice(0, 13) === ahora ? d.corte : local()).slice(14, 16)); // las piezas cuentan hasta el corte
  const est = hAhora && rg[1] ? enRango(Math.round((hAhora.avance * 60) / Math.max(mins, 10)), rg) : undefined, faltan = hAhora ? rg[0] - hAhora.avance : 0;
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
        <div className="app-piso-tres">
          <div className={`t-warn${bloq ? ' is-warn' : ''}`}><Icon d="M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4" /><b>{n(bloq)}</b><span>Bloqueadas</span></div>
          <div className={`t-bad${urg ? ' is-bad' : ''}`}><Icon d="M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" /><b>{n(urg)}</b><span>Urgentes · más de 100 h</span></div>
          <div className={`t-ok${prod?.total ? ' is-ok' : ''}`}><Icon d="M3 17l6-6 4 4 8-8M14 7h7v7" /><b>{prod ? n(prod.total) : '…'}</b><span>{prod?.deWip ? 'Llegaron' : 'Avanzaron'} en el turno</span></div>
          <div className="t-brand is-brand"><Icon d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5" /><b>{n(ps.length)}</b><span>En proceso</span></div>
        </div>
      </aside>
      <div ref={barra} className={`app-piso-ctl${ctl ? ' is-ver' : ''}`} role="toolbar" aria-label="Controles del piso" onFocus={() => setCtl(true)}>
        {CAMPOS.map(([k, label, todos]) => <MultiSelect key={k} label={label} todos={todos} value={f[k]} options={opciones[k]} onChange={(v) => filtro(k, v)} />)}
        <Button aria-pressed={pausa} onClick={() => { if (pausa) ir(paso); setPausa(!pausa); }}>{/* al seguir, la vista vuelve a empezar: la barra y el tiempo van juntos */}{pausa ? <><Icon d="M7 5l12 7-12 7z" />Seguir</> : <><Icon d="M9 5v14M15 5v14" />Pausa</>}</Button>
        <Button aria-pressed={tv} onClick={modoTv}>{tv ? <><Icon d="M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5" />Salir del modo TV</> : <><Icon d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />Modo TV</>}</Button>
        {actualizarBtn}
      </div>

      <section className="yc-card app-piso-vista" aria-label="Piezas por hora">
        <i key={`p${ciclo}`} className="app-piso-prog" style={{ animationDuration: `${GRAFICA}s` }} aria-hidden />
        <header className="app-piso-top">
          {hAhora && (
            <div className={`app-piso-hora is-${est ?? 'normal'}`}>
              <span>Esta hora · {ahora.slice(11, 13)}:00{rg[1] ? ` · ${meta ? 'meta' : 'rango'} ${rg[0]}–${rg[1]}` : ''}</span>
              <p><b><Cuenta v={hAhora.avance} /></b>{meta || promCerradas ? <small>/ {n(Math.round(meta || promCerradas))}</small> : null}
                {est && <em>{est === 'bajo' ? `a este ritmo, abajo${faltan > 0 ? ` · faltan ${n(faltan)} en ${60 - Number(local().slice(14, 16))} min` : ''}` : est === 'alto' ? 'arriba del rango' : 'en rango'}</em>}</p>
            </div>
          )}
          {/* shortcut: la frase lleva cifras y se queda en español con el idioma en inglés */}
          <p className="app-piso-frase">{prod?.total ? <>{prod.deWip ? 'Llegaron' : 'Avanzaron'} <em><Cuenta v={prod.total} /> piezas</em> · <em>{n(Math.round(prod.prom))} por hora</em>{meta ? <> de <em>{n(meta)}</em> meta</> : null}{etapa && !prod.deWip && ' (toda la línea)'}</> : prod ? <>Ninguna pieza avanzó en este turno</> : <>Cargando el turno…</>}</p>
          <p className="app-muted app-piso-cuando">{TURNO[turno(d.corte)]} · WIP de las <span className="app-mono">{d.corte.slice(11, 16)}</span> · <span className={viejo ? 'is-warn' : undefined}>{edad < 1 ? 'hace menos de 1 h' : `hace ${dur(edad)}`}</span>{i >= 0 && <> · {i === cols.length - 1 ? 'última hora del turno' : `quedan ${cols.length - i - 1} h del turno`}</>}</p>
        </header>
        {viejo && <p className="app-piso-viejo" role="alert"><Icon d="M12 3l10 18H2L12 3zM12 10v5M12 18h.01" /><b>Los datos tienen {dur(edad)}.</b> Carga un WIP nuevo para ver el turno real.</p>}
        <Horas key={ciclo} horas={prod?.horas} centro={meta || promCerradas} meta={!!meta} rango={rangoPiso(meta, promCerradas, rango)} propio={!!rango} deWip={prod?.deWip} ahora={ahora} />
      </section>
    </section>
  );
}

/** Barras verticales por hora; crecen una tras otra (ola) cada vez que se muestran. */
const NOMBRE = { ok: 'en rango', bajo: 'abajo', alto: 'arriba' };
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

/** Barras por hora con la franja del rango aceptable detrás: número grande arriba y etiqueta (en rango, abajo, arriba) abajo.
 * Crecen una tras otra cada vez que se muestran. */
function Horas({ horas, centro, meta, rango, propio, deWip, ahora }: { horas?: ReturnType<typeof produccion>['horas']; centro: number; meta: boolean; rango: [number, number]; propio: boolean; deWip?: boolean; ahora: string }) {
  if (!horas) return <p className="app-muted">Sin movimientos guardados de este turno.</p>;
  const [lo, hi] = rango, tope = Math.max(1, hi * 1.15, ...horas.map((h) => h.avance)), pc = (x: number) => `${(x / tope) * 100}%`;
  return (
    <div className="app-piso-graf">
      <ol className="app-piso-horas">
        {horas.map((h, i) => {
          // la hora en curso no se califica: apenas va empezando
          const curso = h.hora === ahora, r = curso || !hi || ['sin', 'est', 'muerto'].includes(h.estado) ? undefined : enRango(h.avance, rango);
          return (
            <li key={h.hora} className={`is-${r ?? (curso ? 'normal' : h.estado)}${curso ? ' is-ahora' : ''}`} aria-current={h.hora === ahora ? 'time' : undefined}>
              <b className="app-mono" style={{ animationDelay: `${i * 140 + 500}ms` }}>{h.estado === 'sin' ? '·' : n(h.avance)}</b>
              <span className="app-piso-barra">
                {hi > 0 && <s className="app-piso-rango" style={{ insetBlockEnd: pc(lo), blockSize: pc(hi - lo) }} aria-hidden />}
                <i style={{ blockSize: pc(h.avance), animationDelay: `${i * 140}ms` }} />
                <b style={{ insetBlockEnd: pc(centro) }} aria-hidden />
              </span>
              <em className="app-piso-chip" style={{ animationDelay: `${i * 140 + 700}ms` }}>{curso ? 'en curso' : r ? NOMBRE[r] : h.estado === 'est' ? 'estimado' : h.estado === 'muerto' ? 'sin movimiento' : ''}</em>
              <span className="app-mono">{h.hora.slice(11, 13)}:00</span>
            </li>
          );
        })}
      </ol>
      <p className="app-piso-ley app-muted"><i className="is-ok" /> en rango o arriba <i className="is-bajo" /> abajo {hi > 0 && <><i className="is-rango" /> rango {lo}–{hi}{propio ? '' : ` (${meta ? 'meta' : 'promedio'} ±15 %)`}</>} <i className="is-pm" /> {meta ? 'meta' : 'promedio'}{deWip ? ' · un solo WIP: piezas que llegaron a su estación' : <> <i className="is-est" /> estimado (sin WIP en esa hora)</>}</p>
    </div>
  );
}
