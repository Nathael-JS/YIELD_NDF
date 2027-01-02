// Base de datos · Tiempos por estación: segundos por pieza del estudio de tiempos, para el grafo de WIP. Solo se ve con ENABLE_DISJUNCTIVE_GRAPH encendida.
import { useEffect, useState } from 'react';
import { graphHealth, loadTiempos, saveTiempos } from '../../api/graphClient.ts';
import { Badge, Button, type Tone } from '../../components/ui.tsx';
import { textoATiempos, tiemposATexto } from '../../domain/graph/construir.ts';
import { shortDate, useApp } from '../../store.ts';

export default function TiemposWip() {
  const jefe = useApp((s) => s.admin), editables = useApp((s) => !!s.cuenta.rutasEditables), admin = jefe && editables; // modo estático: solo se ven
  const [d, setD] = useState<Awaited<ReturnType<typeof loadTiempos>>>(), [texto, setTexto] = useState(''), [msg, setMsg] = useState<[Tone, string]>(), [busy, setBusy] = useState(false);
  const recargar = () => loadTiempos().then((x) => { setD(x); setTexto(tiemposATexto(x.tiempos)); });
  useEffect(() => { graphHealth().then((h) => (h.enabled ? recargar() : undefined)).catch(() => {}); }, []); // apagada o sin base: no hay tarjeta
  if (!d) return null;
  const { tiempos, error } = textoATiempos(texto);
  async function guardar() {
    setBusy(true);
    try { await saveTiempos(tiempos); await recargar(); setMsg(['ok', 'Tiempos guardados para todos.']); } catch (e) { setMsg(['bad', (e as Error).message]); } finally { setBusy(false); }
  }
  return (
    <section className="yc-card yc-pad app-sec app-rutas" aria-labelledby="tiempos-t">
      <h2 id="tiempos-t" className="app-h3">Tiempos por estación · WIP</h2>
      <p className="app-muted">Segundos por pieza del estudio de tiempos, ya entre piezas por ciclo y máquinas. El grafo de WIP los usa para ordenar los lotes; una estación sin tiempo queda fuera. Con @nombre, esa máquina no se comparte con las demás. Solo un administrador los cambia.</p>
      {!editables && <p className="app-muted" role="status"><Badge tone="info">Modo estático</Badge> Las rutas y los tiempos se ven y se usan, pero por ahora no se cambian.</p>}
      {d.usuario && <span className="app-muted">{d.tiempos.length} tiempos · guardados por {d.usuario} · {shortDate(new Date(d.guardado!))}</span>}
      <label className="yc-field">Tiempos (uno por renglón: estación, modelo si aplica y segundos)
        <textarea className="yc-input app-rutas-txt" value={texto} onChange={(e) => { setTexto(e.target.value); setMsg(undefined); }} spellCheck={false} rows={12} readOnly={!admin} placeholder={'FT 60\nICT MODELO-1 45.5 @SWB'} />
      </label>
      {texto.trim() && error && <p role="alert"><Badge tone="bad">Tiempos</Badge> {error}</p>}
      {admin && <div className="yc-row"><Button variant="primary" disabled={busy || !!error} onClick={guardar}>Guardar tiempos</Button></div>}
      {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Tiempos</Badge> {msg[1]}</p>}
    </section>
  );
}
