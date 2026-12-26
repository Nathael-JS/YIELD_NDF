// Bonepile por día (Historial de WIP): piezas en B28M, B30M y las demás B##M en el último WIP de cada día. Sale de los cortes guardados.
import { useMemo, useState } from 'react';
import { Badge, Select } from '../../components/ui.tsx';
import type { WipCorte } from '../../lib/db.ts';
import { bonepile } from '../../lib/wip.ts';
import { useApp } from '../../store.ts';
import { Celda, Columnas, corta } from './Columnas.tsx';

const PARTES: [string, string][] = [['rep', 'B28M'], ['hold', 'B30M'], ['proceso', 'Otras']];

export default function Bonepile({ cortes }: { cortes: WipCorte[] }) {
  const usuario = useApp((s) => s.cuenta.usuario);
  const [quien, setQuien] = useState<string>(), [modelo, setModelo] = useState(''), [elegido, setElegido] = useState<string>();
  const duenos = [...new Map(cortes.map((c) => [c.dueno ?? '', c.usuario]))].map(([value, label]) => ({ value, label: label || value }));
  const de = quien ?? (duenos.some((x) => x.value === usuario) ? usuario : duenos[0]?.value) ?? '';
  const dias = useMemo(() => bonepile(cortes.filter((c) => (c.dueno ?? '') === de)).slice(-15), [cortes, de]), vis = dias.slice(-14); // se ven 14; el 15.º es contra lo que se compara el más viejo
  const modelos = [...new Set(dias.flatMap((d) => Object.keys(d.modelos)))].sort(), solo = modelos.includes(modelo) ? [modelo] : modelos;
  const suma = (d: (typeof dias)[number], ms: string[]) => [0, 1, 2].map((i) => ms.reduce((t, m) => t + (d.modelos[m]?.[i] ?? 0), 0));
  const i = Math.max(0, dias.findIndex((d) => d.dia === (elegido ?? dias.at(-1)?.dia))), dia = dias[i], antes = dias[i - 1];
  const partes = PARTES.filter((_, k) => k < 2 || dias.some((d) => suma(d, solo)[2])); // «Otras» solo si hay
  const fila = (ms: string[]) => { const v = suma(dia, ms), a = antes && suma(antes, ms), t = (x: number[]) => x.reduce((s, y) => s + y, 0);
    return <>{partes.map(([k], j) => <Celda key={k} v={v[j]} antes={a?.[j]} />)}<Celda v={t(v)} antes={a && t(a)} /></>; };
  const filas = solo.filter((m) => dia?.modelos[m] || antes?.modelos[m]);
  return (
    <section className="yc-card yc-pad app-hc" aria-labelledby="bp-t">
      <div className="app-hc-head">
        <h2 id="bp-t" className="app-h3">Bonepile por día</h2>
        <span className="yc-row">
          {duenos.length > 1 && <Select label="Cargas de" value={de} onChange={(v) => { setQuien(v); setElegido(undefined); }} options={duenos} />}
          {modelos.length > 1 && <Select label="Modelo" value={modelos.includes(modelo) ? modelo : ''} onChange={setModelo} options={[{ value: '', label: 'Todos' }, ...modelos.map((v) => ({ value: v, label: v || '—' }))]} />}
        </span>
      </div>
      {!modelos.length ? <p className="app-muted">Ninguna pieza en bonepile en los últimos días guardados.</p> : <>
        <Columnas key={de} partes={partes} dias={vis.map((d) => ({ dia: d.dia, v: suma(d, solo) }))} dia={dia.dia} onDia={setElegido} />
        <p className="app-muted">{antes ? `WIP ${dia.corte.slice(0, 16)} contra el ${corta(antes.dia)}` : `WIP ${dia.corte.slice(0, 16)}, primer día guardado`}</p>
        {antes && dia.piezas * 2 < antes.piezas && <p className="app-muted" role="status"><Badge tone="warn">WIP parcial</Badge> Trae menos de la mitad de piezas que el día anterior: quizá es el WIP de una sola orden y las demás no bajaron.</p>}
        {!filas.length ? <p className="app-muted">Sin piezas en bonepile este día ni el anterior.</p> : <div className="yc-table-wrap"><table className="yc-table app-sd-t">
          <thead><tr><th scope="col">Modelo</th>{partes.map(([k, l]) => <th key={k} scope="col" className="num">{l}</th>)}<th scope="col" className="num">Total</th></tr></thead>
          <tbody>
            {filas.map((m) => <tr key={m}><td className="code">{m || '—'}</td>{fila([m])}</tr>)}
            {filas.length > 1 && <tr className="app-sd-g"><th scope="row">Total</th>{fila(filas)}</tr>}
          </tbody>
        </table></div>}
        <p className="app-muted">Cuenta las piezas que estaban ahí en el último WIP de cada día; las HOLD- van con las retenidas.</p>
      </>}
    </section>
  );
}
