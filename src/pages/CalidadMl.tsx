// Base de datos (administrador): calidad del ML (experimental). Ejemplos por tipo, aciertos probando cada uno contra los demás,
// matriz de confusión y los ejemplos dudosos (o todos) con botón para borrarlos.
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, KpiTile, Select } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { borrarEjemploMl, loadMl, type EjemploMl } from '../lib/db.ts';
import { evaluar, LISTA, TIPOS } from '../lib/ml.ts';
import { shortDate } from '../store.ts';

export default function CalidadMl() {
  const [ejemplos, setEjemplos] = useState<EjemploMl[]>([]), [ver, setVer] = useState('dudosos'), [msg, setMsg] = useState<string>();
  const recargar = () => loadMl().then((m) => setEjemplos(m.ejemplos), (e) => setMsg(e.message));
  useEffect(() => { recargar(); }, []);
  const ev = useMemo(() => evaluar(ejemplos), [ejemplos]), cols = [...LISTA, 'desconocido'] as const;
  const todas = ver === 'todos' ? [...ev.filas, ...ev.sinComparar.map((e) => ({ ...e, pred: e.tipo, pct: 1 }))] : ev.filas.filter((f) => f.pred !== f.tipo), lista = todas.slice(0, 200);
  const borrar = async (e: EjemploMl) => await confirmar(`¿Borrar el ejemplo ${e.id} (${e.tipo})? Se olvida al instante.`)
    && borrarEjemploMl(e.id).then(() => { setMsg(`Ejemplo ${e.id} borrado.`); setEjemplos((xs) => xs.filter((x) => x.id !== e.id)); }, (x) => setMsg(x.message));
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="ml-cal">
      <h2 id="ml-cal" className="app-h3">Calidad del ML <Badge tone="info">Experimental</Badge></h2>
      <p className="app-muted">Cada ejemplo se prueba contra los demás, solo con lo aprendido (sin las reglas). Un «dudoso» es uno que el resto no reconoce como su tipo: es raro o lo confirmaron mal.</p>
      {msg && <p role="status" className="app-muted">{msg}</p>}
      <div className="yc-grid-kpi">
        <KpiTile label="Ejemplos" value={ejemplos.length.toLocaleString('es-MX')} />
        <KpiTile label="Aciertos" value={ev.filas.length ? Math.round((ev.aciertos / ev.filas.length) * 100) : 0} unit="%" />
        <KpiTile label="Dudosos" value={(ev.filas.length - ev.aciertos).toLocaleString('es-MX')} />
      </div>
      <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Matriz de confusión"><table className="yc-table app-ml-mat">
        <caption className="app-muted">Matriz de confusión: renglón = tipo confirmado, columna = lo que dijo el modelo</caption>
        <thead><tr><th>Confirmado</th><th className="num">Ejemplos</th>{cols.map((c) => <th key={c} className="num">{c === 'desconocido' ? 'Desconocido' : c}</th>)}</tr></thead>
        <tbody>{LISTA.map((t) => {
          const fs = ev.filas.filter((f) => f.tipo === t);
          return <tr key={t}><td>{TIPOS[t].nombre}</td><td className="num">{fs.length + ev.sinComparar.filter((e) => e.tipo === t).length}</td>{cols.map((c) => { const k = fs.filter((f) => f.pred === c).length; return <td key={c} className={`num${k ? (c === t ? ' is-ok' : ' is-mal') : ''}`} style={{ '--x': fs.length ? k / fs.length : 0 } as React.CSSProperties}>{k || ''}</td>; })}</tr>;
        })}</tbody>
      </table></div>
      {!!ev.sinComparar.length && <p className="app-muted">Sin comparar (único ejemplo de su tipo): {ev.sinComparar.map((e) => e.tipo).join(', ')}.</p>}
      {todas.length > 200 && <p className="app-muted">Se muestran 200 de {todas.length.toLocaleString('es-MX')}.</p>}
      <Select label="Mostrar" value={ver} onChange={setVer} options={[{ value: 'dudosos', label: 'Dudosos' }, { value: 'todos', label: 'Todos' }]} />
      {lista.length ? (
        <div className="yc-table-wrap"><table className="yc-table">
          <thead><tr><th className="num">#</th><th>Confirmado</th><th>El modelo dice</th><th>Quién</th><th>Cuándo</th><th>Rasgos</th><th /></tr></thead>
          <tbody>{lista.map((e) => (
            <tr key={e.id}><td className="num">{e.id}</td><td>{e.tipo}</td><td>{e.pred === e.tipo ? e.pred : <Badge tone="warn">{e.pred} {Math.round(e.pct * 100)} %</Badge>}</td>
              <td>{e.usuario}</td><td>{shortDate(new Date(e.creado))}</td><td className="code" translate="no">{e.rasgos.slice(0, 8).join(' ')}{e.rasgos.length > 8 ? ' …' : ''}</td>
              <td><Button variant="quiet" onClick={() => borrar(e)}>Borrar</Button></td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="app-muted">{ver === 'dudosos' ? 'Sin ejemplos dudosos.' : 'Todavía no hay ejemplos.'}</p>}
    </section>
  );
}
