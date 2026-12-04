// Piso de producción (0.95, vistas que se turnan desde 0.97): la vista para la TV de la línea, del último WIP guardado (el que se carga
// en WIP · Carga de datos). Arriba la frase y tres cifras; abajo se turnan cada 30 s «Piezas por hora» (barras horizontales que crecen
// en ola) y «Bloqueadas y urgentes» (lista que se desplaza sola). Filtros: modelo, estación y MO, para las cifras, las barras y la lista.
// No se carga nada aquí: «Actualizar» vuelve a pedir el último corte; en /pantalla también se actualiza sola con cada WIP nuevo.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Select } from '../../components/ui.tsx';
import { loadWipCortes, loadWipHxh, type WipMov } from '../../lib/db.ts';
import { filtrar, local, porHora, produccion, turno, urgente, ventanaHoras } from '../../lib/wip.ts';
import { ms, useDatos, type P } from './Dashboard.tsx';
import { dur, FILTRO0, n } from './wipParts.tsx';

const CICLO = 30; // segundos de cada vista
const VISTAS = [['horas', 'Piezas por hora'], ['lista', 'Bloqueadas y urgentes']] as const;
const TURNO = { T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' };

export default function Piso(props: { dueno?: string; etapa?: string }) {
  const [vuelta, setVuelta] = useState(0);
  return <Cuerpo key={vuelta} {...props} actualizar={() => { loadWipCortes.olvidar(); setVuelta((v) => v + 1); }} />;
}

function Cuerpo({ dueno, etapa, actualizar }: { dueno?: string; etapa?: string; actualizar: () => void }) {
  const { d, pasos, fallo, cortes } = useDatos(0, dueno);
  const [f, setF] = useState({ model: '', station: '', mo: '' }), [movs, setMovs] = useState<WipMov[]>(), [vista, setVista] = useState(0), [ciclo, setCiclo] = useState(0);
  const { ps, opciones } = useMemo(() => filtrar(d?.piezas ?? [], pasos, { ...FILTRO0, stage: etapa ? [etapa] : [], model: f.model ? [f.model] : [], station: f.station ? [f.station] : [], mo: f.mo ? [f.mo] : [] }), [d, pasos, etapa, f]);
  const cols = useMemo(() => { if (!d) return []; const t = turno(d.corte), v = ventanaHoras(d.corte, t === 'pendiente' ? '12' : t); return porHora([], v.ini, v.horas).cols; }, [d]);
  useEffect(() => {
    if (d?.fuente !== 'base' || !cols.length) return;
    let vivo = true;
    loadWipHxh(cols[0], cols.at(-1)!, d.dueno, d.corte).then((m) => vivo && setMovs(m), () => vivo && setMovs([]));
    return () => { vivo = false; };
  }, [d, cols]);
  // cada 30 s la otra vista; `ciclo` vuelve a lanzar la ola y el desplazamiento
  useEffect(() => { const t = setTimeout(() => { setVista((v) => (v + 1) % VISTAS.length); setCiclo((c) => c + 1); }, CICLO * 1e3); return () => clearTimeout(t); }, [ciclo]); // tocar una pestaña también reinicia los 30 s
  const ver = (i: number) => { setVista(i); setCiclo((c) => c + 1); };

  // shortcut: la etapa de una pantalla no filtra las barras (el movimiento no trae etapa); el MO solo desde 0.97 (antes no venía la orden)
  const prod = useMemo(() => {
    if (!d || !movs) return undefined;
    const ok = movs.filter((m) => (!f.model || m.modelo === f.model) && (!f.station || m.hacia === f.station) && (!f.mo || m.orden === f.mo));
    const r = produccion(ok, cols, d.corte.slice(0, 13), new Set(cortes.map((c) => c.corte.slice(0, 13))));
    return { ...r, total: r.horas.filter((h) => h.estado !== 'sin').reduce((t, h) => t + h.avance, 0) };
  }, [d, movs, cols, cortes, f]);
  const lista = useMemo(() => ps.filter((p) => p.blocked || urgente(p.hours)).sort((a, b) => b.hours - a.hours), [ps]);

  const boton = <Button variant="primary" onClick={actualizar}>Actualizar</Button>;
  if (d === undefined) return <p className="app-muted">Cargando el último WIP…</p>;
  if (!d) return <section className="app-piso"><p className="yc-card app-empty">{fallo ? `No se pudo leer el último WIP (${fallo}).` : <>Aún no hay un WIP guardado: se carga en <Link to="/wip/carga">WIP · Carga de datos</Link>.</>}</p>{boton}</section>;

  const bloq = ps.filter((p) => p.blocked).length, urg = ps.filter((p) => urgente(p.hours)).length, edad = (ms(local()) - ms(d.corte)) / 36e5;
  const filtro = (k: keyof typeof f, label: string, todos: string) => <Select label={label} value={f[k]} onChange={(v) => setF({ ...f, [k]: v, ...(k === 'model' ? { mo: '', station: '' } : k === 'mo' ? { station: '' } : {}) })} options={[{ value: '', label: todos }, ...opciones[k]]} />;
  return (
    <section className="app-piso" aria-label="Piso de producción">
      <header className="app-piso-top">
        {/* shortcut: la frase lleva cifras y se queda en español con el idioma en inglés */}
        <p className="app-piso-frase">{prod?.total ? <>Este turno avanzaron <em>{n(prod.total)} piezas</em> · <em>{n(Math.round(prod.prom))} por hora</em>{etapa && ' (toda la línea)'}</> : <>Hay <em>{n(ps.length)} piezas</em> en proceso</>}{etapa && <small> · {etapa}</small>}</p>
        <p className="app-muted app-piso-cuando">{TURNO[turno(d.corte)]} · WIP de las <span className="app-mono">{d.corte.slice(11, 16)}</span> · <span className={edad > 2 ? 'is-warn' : undefined}>{edad < 1 ? 'hace menos de 1 h' : `hace ${dur(edad)}`}</span></p>
        {boton}
      </header>
      <div className="app-piso-filtros">{filtro('model', 'Modelo', 'Todos')}{filtro('station', 'Estación', 'Todas')}{filtro('mo', 'MO', 'Todas')}</div>

      <div className="app-piso-tres">
        <div className={bloq ? 'is-warn' : undefined}><b>{n(bloq)}</b><span>Bloqueadas</span></div>
        <div className={urg ? 'is-bad' : undefined}><b>{n(urg)}</b><span>Urgentes · más de 100 h</span></div>
        <div><b>{n(ps.length)}</b><span>En proceso</span></div>
      </div>

      <section className="yc-card yc-pad app-piso-vista" aria-label={VISTAS[vista][1]}>
        <div className="app-piso-tabs" role="group" aria-label="Vista">
          {VISTAS.map(([k, label], i) => <button key={k} type="button" aria-pressed={i === vista} onClick={() => ver(i)}>{label}{k === 'lista' && <b className="app-db-n">{n(lista.length)}</b>}</button>)}
        </div>
        <i key={`p${ciclo}`} className="app-piso-prog" style={{ animationDuration: `${CICLO}s` }} aria-hidden />
        {VISTAS[vista][0] === 'horas'
          ? <Horas key={ciclo} horas={prod?.horas} prom={prod?.prom ?? 0} />
          : <Lista key={ciclo} ps={lista} />}
      </section>
    </section>
  );
}

/** Barras horizontales por hora; crecen una tras otra (ola) cada vez que se muestran. */
function Horas({ horas, prom }: { horas?: ReturnType<typeof produccion>['horas']; prom: number }) {
  if (!horas) return <p className="app-muted">Sin movimientos guardados de este turno.</p>;
  const tope = Math.max(1, prom, ...horas.map((h) => h.avance));
  return (
    <ol className="app-piso-horas">
      {horas.map((h, i) => (
        <li key={h.hora} className={`is-${h.estado}`}>
          <span className="app-mono">{h.hora.slice(11, 13)}:00</span>
          <span className="app-piso-barra"><i style={{ inlineSize: `${(h.avance / tope) * 100}%`, animationDelay: `${i * 90}ms` }} /><b style={{ insetInlineStart: `${(prom / tope) * 100}%` }} aria-hidden /></span>
          <b className="app-mono">{h.estado === 'sin' ? '·' : n(h.avance)}</b>
        </li>
      ))}
      <li className="app-piso-ley app-muted"><i className="is-alza" /> alza <i className="is-normal" /> normal <i className="is-baja" /> baja <i className="is-est" /> estimado (sin WIP en esa hora) <i className="is-pm" /> promedio</li>
    </ol>
  );
}

/** Bloqueadas y urgentes, la más vieja primero; si no caben, la lista sube sola durante el ciclo y vuelve a empezar. */
function Lista({ ps }: { ps: P[] }) {
  const caja = useRef<HTMLDivElement>(null), [mover, setMover] = useState(0);
  useLayoutEffect(() => { const c = caja.current; if (c) setMover(Math.max(0, c.scrollHeight - c.clientHeight)); }, [ps]);
  if (!ps.length) return <p className="app-muted">Ninguna pieza bloqueada ni con más de 100 h.</p>;
  return (
    <div ref={caja} className="app-piso-lista">
      <ul className={mover ? 'is-mueve' : undefined} style={{ '--mover': `-${mover}px`, animationDuration: `${CICLO}s` } as React.CSSProperties}>
        {ps.map((p) => (
          <li key={p.serial}>
            <span className="app-mono">{p.serial}</span><span>{p.station}</span><span className="app-mono">{p.mo}</span>
            <span className={urgente(p.hours) ? 'is-bad' : 'is-warn'}><b>{dur(p.hours)}</b> {p.blocked && <small>Bloqueada</small>}{urgente(p.hours) && <small className="is-bad">Urgente</small>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
