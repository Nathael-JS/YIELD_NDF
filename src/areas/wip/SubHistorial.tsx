// Subensambles por día: la última carga de cada día (tabla wip_sub_dias). Se elige un día y se ve por orden contra el día guardado anterior.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Esqueleto, Select } from '../../components/ui.tsx';
import type { SubDia } from '../../lib/db.ts';
import { diaSub } from '../../lib/wip.ts';
import { useApp } from '../../store.ts';
import { n } from './wipParts.tsx';

type Campo = 'stock' | 'proceso' | 'rep' | 'hold' | 'consumidas' | 'sin_iniciar';
const PARTES: [Campo, string][] = [['stock', 'En stock'], ['proceso', 'En proceso'], ['rep', 'En reparación'], ['hold', 'Retenidas']];
const suma = (fs: (SubDia | undefined)[], k: Campo) => fs.reduce((t, f) => t + (f?.[k] ?? 0), 0);
const corta = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

/** Valor del día y su cambio contra el anterior (sin anterior o sin cambio, solo el valor). */
function Celda({ hoy, ayer, k, hay }: { hoy: (SubDia | undefined)[]; ayer: (SubDia | undefined)[]; k: Campo; hay: boolean }) {
  const v = suma(hoy, k), d = v - suma(ayer, k);
  return <td className="num">{n(v)}{hay && d !== 0 && <small className="app-sd-d">{`${d > 0 ? '▲' : '▼'} ${n(Math.abs(d))}`}</small>}</td>;
}

/** `mos`: solo esas órdenes (vacío = todas). */
export default function SubHistorial({ todas, err, mos }: { todas?: SubDia[]; err?: string; mos: string[] }) {
  const usuario = useApp((s) => s.cuenta.usuario);
  const [quien, setQuien] = useState<string>(), [modelo, setModelo] = useState(''), [elegido, setElegido] = useState<string>();
  const duenos = [...new Set((todas ?? []).map((f) => f.dueno))], de = quien ?? (duenos.includes(usuario ?? '') ? usuario : duenos[0]);
  const suyas = useMemo(() => (todas ?? []).filter((f) => f.dueno === de), [todas, de]), modelos = [...new Set(suyas.map((f) => f.modelo))].sort();
  const pasa = (f: { modelo: string; orden: string }) => (!modelos.includes(modelo) || f.modelo === modelo) && (!mos.length || mos.includes(f.orden));
  // los días salen de todo lo guardado: si lo elegido ya no vino un día, ese día se ve en 0 y no se salta
  const filas = suyas.filter(pasa);
  const dias = [...new Set(suyas.map((f) => f.dia))].slice(-14).map((dia) => { const fs = filas.filter((f) => f.dia === dia); return { dia, fs, total: PARTES.reduce((t, [k]) => t + suma(fs, k), 0) }; });
  const max = Math.max(1, ...dias.map((d) => d.total)), dia = dias.find((d) => d.dia === elegido) ?? dias.at(-1);
  const col = useRef<HTMLDivElement>(null);
  useEffect(() => { if (col.current) col.current.scrollLeft = col.current.scrollWidth; }, [suyas.length, de]); // en celular no caben todos: se abre en lo más reciente
  const { antes, ordenes: todasMo } = diaSub(suyas, dia?.dia ?? ''), ordenes = todasMo.filter(pasa), delDia = suyas.filter((f) => f.dia === dia?.dia), f0 = delDia[0], hay = !!antes;
  const piezas = (d?: string) => suyas.reduce((t, f) => t + (f.dia === d ? f.stock + f.proceso + f.rep + f.hold + f.consumidas : 0), 0), parcial = hay && piezas(dia?.dia) * 2 < piezas(antes);
  const cols: [Campo, string][] = [...PARTES, ['consumidas', 'Consumidas'], ...(delDia.some((f) => f.sin_iniciar !== null) ? [['sin_iniciar', 'Sin iniciar'] as [Campo, string]] : [])];
  // sin WIP por orden ese día o el anterior no se sabe cuánto cambió lo no iniciado
  const compara = (k: Campo) => hay && (k !== 'sin_iniciar' || suyas.some((f) => f.dia === antes && f.sin_iniciar !== null));
  return (
    <section className="yc-card yc-pad app-hc" aria-labelledby="sd-t">
      <div className="app-hc-head">
        <h2 id="sd-t" className="app-h3">Historial por día</h2>
        <span className="yc-row">
          {duenos.length > 1 && <Select label="Cargas de" value={de ?? ''} onChange={(v) => { setQuien(v); setElegido(undefined); }} options={duenos.map((v) => ({ value: v, label: v }))} />}
          {modelos.length > 1 && <Select label="Modelo" value={modelos.includes(modelo) ? modelo : ''} onChange={setModelo} options={[{ value: '', label: 'Todos' }, ...modelos.map((v) => ({ value: v, label: v }))]} />}
        </span>
      </div>
      {err ? <p className="app-muted" role="alert"><Badge tone="bad">Error</Badge> {err}</p> : !todas ? <Esqueleto />
        : !dia || !f0 ? <p className="app-muted">Aún no hay días guardados. Se guarda solo al cargar el WIP y los vínculos.</p> : <>
          <ul className="yc-legend">{PARTES.map(([k, l]) => <li key={k}><i className={`app-sd-i is-${k}`} aria-hidden="true" />{l}</li>)}</ul>
          <div ref={col} className="app-sd" role="group" aria-label="Elige un día">
            {dias.map((d) => (
              <button key={d.dia} type="button" className="app-sd-col" aria-pressed={d.dia === dia.dia} onClick={() => setElegido(d.dia)}
                title={PARTES.map(([k, l]) => `${l}: ${n(suma(d.fs, k))}`).join(' · ')}>
                <b>{n(d.total)}</b>
                <span className="app-sd-bar" style={{ height: `${(d.total / max) * 160}px` }}>{[...PARTES].reverse().map(([k]) => <i key={k} className={`is-${k}`} style={{ flexGrow: suma(d.fs, k) }} />)}</span>
                <span>{corta(d.dia)}</span>
              </button>
            ))}
          </div>
          <p className="app-muted">{hay ? `WIP ${f0.corte} contra el ${corta(antes)}` : `WIP ${f0.corte}, primer día guardado`}</p>
          {parcial && <p className="app-muted" role="status"><Badge tone="warn">WIP parcial</Badge> Trae menos de la mitad de piezas que el día anterior: quizá es el WIP de una sola orden y las demás no bajaron.</p>}
          {f0.vinculos.slice(0, 10) !== f0.dia && <p className="app-muted" role="status"><Badge tone="warn">Vínculos de otro día</Badge> {`Se usaron los cargados el ${corta(f0.vinculos.slice(0, 10))}: el stock puede no cuadrar.`}</p>}
          {!ordenes.length ? <p className="app-muted">Las órdenes elegidas no vienen en este día ni en el anterior.</p> : <div className="yc-table-wrap"><table className="yc-table app-sd-t">
            <thead><tr><th scope="col">Orden</th>{cols.map(([k, l]) => <th key={k} scope="col" className="num">{l}</th>)}</tr></thead>
            <tbody>{[...new Set(ordenes.map((o) => o.modelo))].map((m) => { const os = ordenes.filter((o) => o.modelo === m); return (
              <Fragment key={m}>
                <tr className="app-sd-g"><th scope="rowgroup">{m}</th>{cols.map(([k]) => <Celda key={k} k={k} hay={compara(k)} hoy={os.map((o) => o.hoy)} ayer={os.map((o) => o.ayer)} />)}</tr>
                {os.map((o) => <tr key={o.orden}><td className="code">{o.orden || '—'}</td>{cols.map(([k]) => <Celda key={k} k={k} hay={compara(k)} hoy={[o.hoy]} ayer={[o.ayer]} />)}</tr>)}
              </Fragment>); })}</tbody>
          </table></div>}
          <p className="app-muted">Consumidas: las ya vinculadas que aún vienen en el WIP. Si salen del reporte, dejan de contarse.</p>
        </>}
    </section>
  );
}
