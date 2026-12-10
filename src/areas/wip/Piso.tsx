// Piso de producción (0.95; panel lateral y turnos por grupo desde 0.98): la vista para la TV de la línea, del último WIP guardado
// (el que se carga en WIP · Carga de datos). A la izquierda el grupo en turno, sus cifras, los filtros y los botones; a la derecha
// se turnan «Piezas por hora» (barras verticales que crecen en ola, 20 s) y «Bloqueadas y urgentes» (lista que baja un renglón cada
// 2 s, de 20 a 90 s). Con varios valores en un filtro (modelo, MO, estación), cada valor elegido es un grupo y se turnan uno por uno.
// No se carga nada aquí: «Actualizar» vuelve a pedir el último corte; en /pantalla también se actualiza sola con cada WIP nuevo.
// letra de la TV (solo Piso; se carga con esta vista)
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/ibm-plex-mono/500.css'; // seriales y MO en la lista
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate } from 'motion';
import { Link } from 'react-router-dom';
import { Button, MultiSelect } from '../../components/ui.tsx';
import { loadWipCortes, loadWipHxh, type FiltrosPiso, type WipMov } from '../../lib/db.ts';
import { CAMPOS_PISO as CAMPOS, enRango, filtrar, gruposDe, llegadas, local, rangoPiso, porHora, produccion, segLista, turno, urgente, ventanaHoras, vigentes, type CampoPiso as Campo, type Filtro } from '../../lib/wip.ts';
import { ms, useDatos, type P } from './Dashboard.tsx';
import { dur, FILTRO0, n } from './wipParts.tsx';

const GRAFICA = 20, VIEJO = 2; // segundos de la gráfica; VIEJO: horas sin un WIP nuevo para avisar en grande
const TURNO = { T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' };

export default function Piso(props: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; meta?: number; rango?: [number, number] }) {
  const [vuelta, setVuelta] = useState(0);
  return <Cuerpo key={vuelta} {...props} actualizar={() => { loadWipCortes.olvidar(); setVuelta((v) => v + 1); }} />;
}

function Cuerpo({ dueno, etapa, filtros, meta, rango, actualizar }: { dueno?: string; etapa?: string; filtros?: FiltrosPiso; meta?: number; rango?: [number, number]; actualizar: () => void }) {
  const { d, pasos, fallo, cortes } = useDatos(0, dueno);
  const [elegidos, setF] = useState<Record<Campo, string[]>>(filtros ?? { model: [], mo: [], station: [] }) /* los de la pantalla (Pantallas) */, [movs, setMovs] = useState<WipMov[]>();
  const f = useMemo(() => vigentes(elegidos, d?.piezas ?? []), [elegidos, d]);
  // paso: grupo × 2 + vista (0 gráfica, 1 lista); `ciclo` vuelve a lanzar la ola, el desplazamiento y la barra de tiempo
  const [paso, setPaso] = useState(0), [ciclo, setCiclo] = useState(0), [baja, setBaja] = useState(true), [pausa, setPausa] = useState(false), [tv, setTv] = useState(false), [ctl, setCtl] = useState(false);
  const barra = useRef<HTMLDivElement>(null);
  const base: Filtro = { ...FILTRO0, ...f, stage: etapa ? [etapa] : [] };
  const { opciones } = useMemo(() => filtrar(d?.piezas ?? [], pasos, base), [d, pasos, etapa, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const grupos = useMemo(() => gruposDe(f), [f]), gi = Math.floor(paso / 2) % grupos.length, g = grupos[gi], vista = paso % 2;
  const fg: Filtro = g ? { ...base, [g.k]: [g.v] } : base, clave = JSON.stringify(fg);
  const ps = useMemo(() => filtrar(d?.piezas ?? [], pasos, fg).ps, [d, pasos, clave]); // eslint-disable-line react-hooks/exhaustive-deps
  const lista = useMemo(() => ps.filter((p) => p.blocked || urgente(p.hours)).sort((a, b) => b.hours - a.hours), [ps]);
  const dura = vista && baja ? segLista(lista.length) : GRAFICA; // si la lista cabe, no hace falta más tiempo

  const cols = useMemo(() => { if (!d) return []; const t = turno(d.corte), v = ventanaHoras(d.corte, t === 'pendiente' ? '12' : t); return porHora([], v.ini, v.horas).cols; }, [d]);
  useEffect(() => {
    if (d?.fuente !== 'base' || !cols.length) return;
    let vivo = true;
    loadWipHxh(cols[0], cols.at(-1)!, d.dueno, d.corte).then((m) => vivo && setMovs(m), () => vivo && setMovs([]));
    return () => { vivo = false; };
  }, [d, cols]);
  useEffect(() => { if (pausa) return; const t = setTimeout(() => { setPaso((p) => (p + 1) % (grupos.length * 2)); setCiclo((c) => c + 1); }, dura * 1e3); return () => clearTimeout(t); }, [ciclo, pausa, dura, grupos.length]);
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
  useEffect(() => setBaja(true), [gi, clave]); // cada grupo mide su propia lista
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
    // las terminadas del turno también llegaron (a STOCKIN/SHIP); con filtro de estación no cuentan
    const fin = fg.station.length ? [] : d.fin.filter((p) => en(fg.model, p.model) && en(fg.mo, p.mo));
    const lle = produccion(llegadas([...ps, ...fin], cols), cols, hasta);
    // de un solo WIP una hora vacía no es tiempo muerto (esas piezas pudieron seguir de largo): no se califica
    return { ...lle, horas: lle.horas.map((h) => (h.estado === 'sin' ? h : { ...h, estado: 'normal' as const })), total: total(lle), deWip: true };
  }, [d, movs, cols, cortes, clave, ps]); // eslint-disable-line react-hooks/exhaustive-deps

  const actualizarBtn = <Button variant="primary" onClick={actualizar}>Actualizar</Button>;
  if (d === undefined) return <p className="app-muted">Cargando el último WIP…</p>;
  if (!d) return <section className="app-piso"><p className="yc-card app-empty">{fallo ? `No se pudo leer el último WIP (${fallo}).` : <>Aún no hay un WIP guardado: se carga en <Link to="/wip/carga">WIP · Carga de datos</Link>.</>}</p>{actualizarBtn}</section>;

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
        <div className="yc-card app-piso-grupo" aria-live="polite">
          <span className="app-muted">Mostrando{g ? ` · ${g.label}` : ''}</span>
          <b>{g ? g.v : activos.length ? activos.map(([k]) => f[k][0]).join(' · ') : etapa || 'Toda la línea'}</b>
          {grupos.length > 1 && <span className="app-piso-dots" aria-hidden>{grupos.map((_, i) => <i key={i} className={i === gi ? 'is-on' : undefined} />)}</span>}
          <small className="app-muted">{grupos.length > 1 ? `${gi + 1} de ${grupos.length} · ` : ''}gráfica {GRAFICA} s → lista {baja ? segLista(lista.length) : GRAFICA} s</small>
        </div>
        <div className="app-piso-tres">
          <div className={bloq ? 'is-warn' : undefined}><b>{n(bloq)}</b><span>Bloqueadas</span></div>
          <div className={urg ? 'is-bad' : undefined}><b>{n(urg)}</b><span>Urgentes · más de 100 h</span></div>
          <div><b>{prod ? n(prod.total) : '…'}</b><span>{prod?.deWip ? 'Llegaron' : 'Avanzaron'} en el turno</span></div>
          <div><b>{n(ps.length)}</b><span>En proceso</span></div>
        </div>
      </aside>
      <div ref={barra} className={`app-piso-ctl${ctl ? ' is-ver' : ''}`} role="toolbar" aria-label="Controles del piso" onFocus={() => setCtl(true)}>
        {CAMPOS.map(([k, label, todos]) => <MultiSelect key={k} label={label} todos={todos} value={f[k]} options={opciones[k]} onChange={(v) => filtro(k, v)} />)}
        <Button aria-pressed={pausa} onClick={() => { if (pausa) ir(paso); setPausa(!pausa); }}>{/* al seguir, la vista vuelve a empezar: la barra y el tiempo van juntos */}{pausa ? '▶ Seguir' : '⏸ Pausa'}</Button>
        <Button aria-pressed={tv} onClick={modoTv}>{tv ? 'Salir del modo TV' : '⛶ Modo TV'}</Button>
        {actualizarBtn}
      </div>

      <section className="yc-card app-piso-vista" aria-label={vista ? 'Bloqueadas y urgentes' : 'Piezas por hora'}>
        <i key={`p${ciclo}`} className="app-piso-prog" style={{ animationDuration: `${dura}s` }} aria-hidden />
        <header className="app-piso-top">
          {hAhora && (
            <div className={`app-piso-hora is-${est ?? 'normal'}`}>
              <span>Esta hora · {ahora.slice(11, 13)}:00{rg[1] ? ` · ${meta ? 'meta' : 'rango'} ${rg[0]}–${rg[1]}` : ''}</span>
              <p><b><Cuenta v={hAhora.avance} /></b>{meta || promCerradas ? <small>/ {n(Math.round(meta || promCerradas))}</small> : null}
                {est && <em>● {est === 'bajo' ? `a este ritmo, abajo${faltan > 0 ? ` · faltan ${n(faltan)} en ${60 - Number(local().slice(14, 16))} min` : ''}` : est === 'alto' ? 'arriba del rango' : 'en rango'}</em>}</p>
            </div>
          )}
          {/* shortcut: la frase lleva cifras y se queda en español con el idioma en inglés */}
          <p className="app-piso-frase">{prod?.total ? <>{prod.deWip ? 'Llegaron' : 'Avanzaron'} <em><Cuenta v={prod.total} /> piezas</em> · <em>{n(Math.round(prod.prom))} por hora</em>{meta ? <> de <em>{n(meta)}</em> meta</> : null}{etapa && !prod.deWip && ' (toda la línea)'}</> : prod ? <>Ninguna pieza avanzó en este turno</> : <>Cargando el turno…</>}</p>
          <p className="app-muted app-piso-cuando">{TURNO[turno(d.corte)]} · WIP de las <span className="app-mono">{d.corte.slice(11, 16)}</span> · <span className={viejo ? 'is-warn' : undefined}>{edad < 1 ? 'hace menos de 1 h' : `hace ${dur(edad)}`}</span>{i >= 0 && <> · {i === cols.length - 1 ? 'última hora del turno' : `quedan ${cols.length - i - 1} h del turno`}</>}</p>
        </header>
        {viejo && <p className="app-piso-viejo" role="alert"><b>Los datos tienen {dur(edad)}.</b> Carga un WIP nuevo para ver el turno real.</p>}
        <div className="app-piso-tabs" role="group" aria-label="Vista">
          {['Piezas por hora', 'Bloqueadas y urgentes'].map((label, i) => <button key={label} type="button" aria-pressed={i === vista} onClick={() => ir(paso - vista + i)}>{label}{i === 1 && <b className="app-db-n">{n(lista.length)}</b>}</button>)}
        </div>
        {vista ? <Lista key={ciclo} ps={lista} seg={dura} onBaja={setBaja} /> : <Horas key={ciclo} horas={prod?.horas} centro={meta || promCerradas} meta={!!meta} rango={rangoPiso(meta, promCerradas, rango)} propio={!!rango} deWip={prod?.deWip} ahora={ahora} />}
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
    const c = animate(0, v, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1], onUpdate: (x) => { if (ref.current) ref.current.textContent = n(Math.round(x)); } });
    return () => c.stop();
  }, [v]);
  return <span ref={ref}>{n(v)}</span>;
}

/** Barras por hora con la franja del rango aceptable detrás: número grande arriba y etiqueta (en rango, abajo, arriba) abajo.
 * Crecen una tras otra con rebote cada vez que se muestran. */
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

/** Bloqueadas y urgentes, la más vieja primero; si no caben, baja despacio durante su tiempo y vuelve a empezar. */
function Lista({ ps, seg, onBaja }: { ps: P[]; seg: number; onBaja: (b: boolean) => void }) {
  const caja = useRef<HTMLDivElement>(null), [mover, setMover] = useState(0);
  useLayoutEffect(() => { const c = caja.current; const m = c ? Math.max(0, c.scrollHeight - c.clientHeight) : 0; setMover(m); onBaja(m > 0); }, [ps]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ps.length) return <p className="app-muted">Ninguna pieza bloqueada ni con más de 100 h.</p>;
  return (
    <div ref={caja} className="app-piso-lista">
      <ul className={mover ? 'is-mueve' : undefined} style={{ '--mover': `-${mover}px`, animationDuration: `${seg}s` } as React.CSSProperties}>
        {ps.map((p) => (
          <li key={p.serial}>
            <span className="app-mono app-piso-sn" title={p.serial}><i>{p.serial.slice(0, -5)}</i><b>{p.serial.slice(-5)}</b></span><Estacion e={p.station} /><span className="app-mono">{p.mo}</span>
            <span className={urgente(p.hours) ? 'is-bad' : 'is-warn'}><b>{dur(p.hours)}</b> {p.blocked && <small>Bloqueada</small>}{urgente(p.hours) && <small className="is-bad">Urgente</small>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Estación como etiqueta: HOLD en rojo (sin el prefijo repetido), KANBAN en azul, el resto neutra. */
function Estacion({ e }: { e: string }) {
  const hold = /^HOLD(?:[-_]|$)/i.test(e);
  return <span className="app-piso-est" title={e}><u className={hold ? 'is-hold' : /KANBAN/i.test(e) ? 'is-kanban' : undefined}>{hold && <em>HOLD</em>}<span>{hold ? e.replace(/^HOLD[-_]?/i, '') || 'HOLD' : e}</span></u></span>;
}
