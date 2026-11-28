// Base de datos · Estructura de flujo del WIP (Process Stage → Board → Model → Station, del reporte de yield W48).
// Vive en la base para todos: el servidor la siembra al arrancar (server/semilla/flujo.json) y no se vuelve a cargar.
// Cada WIP se ubica con ella al cargarlo (modelo + estación). Aquí solo se ve.
import { useEffect, useState } from 'react';
import { Badge } from '../../components/ui.tsx';
import { loadWipFlujo, type WipFlujo } from '../../lib/db.ts';
import type { Paso } from '../../lib/wip.ts';

/** Etapa → boards → estaciones (sin repetir), en el orden del archivo. */
const arbol = (pasos: Paso[]) => {
  const m = new Map<string, Map<string, Set<string>>>();
  for (const p of pasos) {
    const b = m.get(p.stage) ?? m.set(p.stage, new Map()).get(p.stage)!;
    (b.get(p.board) ?? b.set(p.board, new Set()).get(p.board)!).add(p.station);
  }
  return [...m].map(([stage, bs]) => ({ stage, boards: [...bs].map(([board, st]) => ({ board, estaciones: [...st] })) }));
};

export default function FlujoWip() {
  const [f, setF] = useState<WipFlujo>(), [err, setErr] = useState<string>();
  useEffect(() => { loadWipFlujo().then(setF, (e) => setErr(e.message)); }, []);
  const a = arbol(f?.pasos ?? []);
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="flujo-t">
      <h2 id="flujo-t" className="app-h3">Estructura de flujo · WIP</h2>
      <p className="app-muted">Process Stage → Board → Model → Station, del reporte de yield de producción. Está guardada en la base para todos: cada WIP se ubica con ella al cargarlo, sin volver a subirla.</p>
      {err && <p className="app-muted" role="status"><Badge tone="warn">Flujo</Badge> Sin conexión con la base: {err}</p>}
      {f && (a.length ? <p className="app-muted">{f.pasos.length} estaciones · {a.length} etapas · {f.archivo}</p> : <p className="app-muted">La base aún no tiene la estructura: se siembra sola al reiniciar el servidor.</p>)}
      {!!a.length && (
        <ol className="app-flujo" aria-label="Etapas">
          {a.map((s) => (
            <li key={s.stage}>
              <b>{s.stage}</b>
              {s.boards.map((b) => <span key={b.board} className="app-flujo-b" title={b.estaciones.join(' → ')}>{b.board || '—'} <span className="app-muted">{b.estaciones.length}</span></span>)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
