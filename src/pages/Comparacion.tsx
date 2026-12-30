// Fase 4 (2.73, administrador): lo que calcula el navegador con el archivo cargado contra lo que calcula el servidor con lo guardado.
import { useEffect, useState } from 'react';
import { Badge, Button } from '../components/ui.tsx';
import { num } from '../lib/chart.ts';
import { useApp } from '../store.ts';

/** Nombre, navegador y servidor. En una fila de detalle, cuántos renglones hay y cuántos son idénticos. */
export type FilaComparada = [string, number, number | null, '%'?];
const orden = (x: object) => JSON.stringify(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)));
/** Cuántos renglones de `a` están idénticos en `b` (la base puede devolver los campos en otro orden). */
export const iguales = (a: object[], b: object[]) => { const en = new Set(b.map(orden)); return a.filter((x) => en.has(orden(x))).length; };
const igual = (a: number, b: number | null) => (Number.isFinite(a) && b !== null ? Math.abs(a - b) < 1e-9 : !Number.isFinite(a) && b === null);

/** `clave`: cambia cuando hay que volver a comparar; vacía, todavía no (se está guardando). */
export function Comparacion({ clave, pedir }: { clave: string; pedir: () => Promise<FilaComparada[]> }) {
  const admin = useApp((s) => s.admin), [vez, setVez] = useState(0), [filas, setFilas] = useState<FilaComparada[]>(), [error, setError] = useState<[boolean, string]>();
  useEffect(() => {
    setFilas(undefined); setError(undefined);
    if (!admin || !clave) return;
    let vale = true;
    pedir().then((x) => { if (vale) setFilas(x); }, (e) => { if (vale) setError([e.status === 404, e.message]); });
    return () => { vale = false; };
  }, [admin, clave, vez]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!admin) return null;
  const texto = (v: number | null, u?: '%') => (v === null || !Number.isFinite(v) ? '—' : u ? `${v.toFixed(2)} %` : num(Math.round(v * 100) / 100)), mal = filas?.filter(([, a, b]) => !igual(a, b)).length ?? 0;
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="comparacion">
      <h2 id="comparacion" className="app-h3">Navegador y servidor</h2>
      <p className="app-muted">Las mismas fórmulas con el archivo cargado y con lo guardado en la base. Las pantallas usan las del navegador. Solo lo ven los administradores.</p>
      {error ? <p role="status"><Badge tone={error[0] ? 'info' : 'bad'}>{error[0] ? 'Aviso' : 'Base'}</Badge> <span>{error[0] ? 'Este archivo no está guardado en la base de tu cuenta: no hay con qué comparar.' : error[1]}</span></p>
        : !filas ? <p className="app-muted">Comparando…</p> : <>
          <p role="status"><Badge tone={mal ? 'warn' : 'ok'}>{mal ? 'Revisar' : 'OK'}</Badge> <span>{mal ? `${mal} de ${filas.length} no coinciden: otra carga pudo cambiar los mismos días, o el archivo no terminó de guardarse.` : 'Diferencia 0 en todo.'}</span></p>
          <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Navegador y servidor"><table className="yc-table">
            <thead><tr><th>Métrica</th><th className="num">Navegador</th><th className="num">Servidor</th><th className="num">Diferencia</th></tr></thead>
            <tbody>{filas.map(([k, a, b, u]) => <tr key={k}><td>{k}</td><td className="num">{texto(a, u)}</td><td className="num">{texto(b, u)}</td><td className="num">{igual(a, b) ? '0' : <Badge tone="warn">{b === null || !Number.isFinite(a) ? '—' : `${b > a ? '+' : ''}${(b - a).toFixed(2).replace(/\.?0+$/, '') || '0'}${u ? ' pts' : ''}`}</Badge>}</td></tr>)}</tbody>
          </table></div>
        </>}
      {(filas || error) && <Button variant="quiet" onClick={() => setVez(vez + 1)}>Volver a comparar</Button>}
    </section>
  );
}
