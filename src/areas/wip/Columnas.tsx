// Columnas apiladas por día (Subensambles y Bonepile): cada una es un botón que elige el día. Y la celda con su cambio contra el día anterior.
import { useEffect, useRef } from 'react';
import { n } from './wipParts.tsx';

export const corta = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

/** `partes`: clase de color (.app-sd-i) y nombre, de abajo hacia arriba; `v`: su valor en cada día, en ese orden. */
export function Columnas({ partes, dias, dia, onDia }: { partes: [string, string][]; dias: { dia: string; v: number[] }[]; dia: string; onDia: (dia: string) => void }) {
  const col = useRef<HTMLDivElement>(null), total = (v: number[]) => v.reduce((t, x) => t + x, 0), max = Math.max(1, ...dias.map((d) => total(d.v)));
  useEffect(() => { if (col.current) col.current.scrollLeft = col.current.scrollWidth; }, [dias.length]); // en celular no caben todos: se abre en lo más reciente
  return (
    <>
      <ul className="yc-legend">{partes.map(([k, l]) => <li key={k}><i className={`app-sd-i is-${k}`} aria-hidden="true" />{l}</li>)}</ul>
      <div ref={col} className="app-sd" role="group" aria-label="Elige un día">
        {dias.map((d) => (
          <button key={d.dia} type="button" className="app-sd-col" aria-pressed={d.dia === dia} onClick={() => onDia(d.dia)} title={partes.map(([, l], i) => `${l}: ${n(d.v[i])}`).join(' · ')}>
            <b>{n(total(d.v))}</b>
            <span className="app-sd-bar" style={{ height: `${(total(d.v) / max) * 160}px` }}>{partes.map(([k], i) => <i key={k} className={`is-${k}`} style={{ flexGrow: d.v[i] }} />).reverse()}</span>
            <span>{corta(d.dia)}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Valor del día y su cambio contra el anterior (sin anterior o sin cambio, solo el valor). */
export function Celda({ v, antes = v }: { v: number; antes?: number }) {
  const d = v - antes;
  return <td className="num">{n(v)}{d !== 0 && <small className="app-sd-d">{`${d > 0 ? '▲' : '▼'} ${n(Math.abs(d))}`}</small>}</td>;
}
