// Buzón de la campana (fase 8): panel a la derecha con avisos del administrador, el nuevo enlace, respuestas a tus comentarios
// y las versiones nuevas. El CHANGELOG se carga solo al abrirlo (pesa).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import md from '../../docs/CHANGELOG.md?raw';
import { Badge, Button, Segmented } from '../components/ui.tsx';
import type { Aviso, Respuesta } from '../lib/db.ts';
import { mayor, novedades } from '../lib/novedades.ts';
import { AVISO_HASTA, ENLACE } from './Layout.tsx';

type Tab = 'todo' | 'avisos' | 'respuestas' | 'versiones';
const fecha = (s: string) => new Date(s).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

/** «Vaciar» deja la campana limpia (los avisos de esta cuenta en la base; las versiones y respuestas ya quedaron vistas al abrir). */
export default function Novedades({ visto, vistoResp, avisos, respuestas, onVaciar, onClose }:
  { visto: string; vistoResp: number; avisos: Aviso[]; respuestas: Respuesta[]; onVaciar: () => void; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  // como el diálogo de antes: un clic fuera del panel (que no sea la campana) lo cierra
  useEffect(() => {
    const f = (e: PointerEvent) => { const t = e.target as Element; if (!ref.current?.contains(t) && !t.closest?.('.app-nov-btn')) onClose(); };
    document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f);
  }, [onClose]);
  const lista = novedades(md, 8), [limpio, setLimpio] = useState(false), [tab, setTab] = useState<Tab>('todo');
  const nuevas = limpio ? [] : lista.filter((v) => !visto || mayor(v.version, visto));
  const ver = (t: Tab) => tab === 'todo' || tab === t, enlace = Date.now() < AVISO_HASTA;
  const vacio = (limpio || !avisos.length) && !enlace && !respuestas.length && !nuevas.length;
  return createPortal(
    <aside ref={ref} className="app-linea app-buzon" aria-labelledby="nov-t" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <header><b id="nov-t">Buzón</b><span className="app-muted">Versión {__VERSION__}</span><button type="button" className="yc-btn yc-btn-quiet" autoFocus onClick={onClose}>Cerrar</button></header>
      <div className="app-buzon-tabs">
        <Segmented label="Mostrar" value={tab} onChange={setTab} options={[{ value: 'todo', label: 'Todo' }, { value: 'avisos', label: 'Avisos' }, { value: 'respuestas', label: 'Respuestas' }, { value: 'versiones', label: 'Versiones' }]} />
      </div>
      <div className="app-linea-lista">
        {ver('avisos') && !limpio && avisos.map((a) => (
          <div key={a.id} className="app-nov-aviso" role="alert">
            <Badge tone="warn">{a.tipo === 'vaciado' ? 'Vaciado programado' : 'Aviso'}</Badge>
            <p><b>{a.texto}</b>{a.para && a.tipo === 'vaciado' && <> · <span className="app-mono">{fecha(a.para)}</span></>}</p>
            {a.tipo === 'aviso' ? <p className="app-muted">Lo avisa {a.autor}.</p> : <p className="app-muted">Descarga o respalda lo que necesites antes de esa fecha (Historial → Generar respaldo; Descargas). Lo avisa {a.autor}.</p>}
          </div>
        ))}
        {ver('avisos') && enlace && (
          <div className="app-nov-aviso"><Badge tone="info">Nuevo enlace</Badge>
            <p>El sistema de Render pasa a ser de pruebas. Entra al nuevo: <a href={ENLACE} target="_blank" rel="noreferrer">{ENLACE}</a></p></div>
        )}
        {ver('respuestas') && respuestas.map((r) => (
          <Link key={r.id} to="/comentarios" className={`app-buzon-resp${Date.parse(r.respondido) > vistoResp ? ' is-new' : ''}`} onClick={onClose}>
            <small className="app-muted">Respuesta a «{r.texto.length > 60 ? `${r.texto.slice(0, 60)}…` : r.texto}» · <span className="app-mono">{fecha(r.respondido)}</span></small>
            <span>{r.respuesta}</span>
          </Link>
        ))}
        {ver('versiones') && nuevas.length > 0 && <Versiones lista={nuevas} visto={visto} />}
        {ver('versiones') && <details className="app-nov-todas"><summary>Ver las últimas versiones</summary><Versiones lista={lista} visto={visto} /></details>}
        {tab === 'todo' && vacio && <p className="app-muted">Sin notificaciones nuevas.</p>}
        {tab === 'respuestas' && !respuestas.length && <p className="app-muted">Sin respuestas a tus comentarios.</p>}
      </div>
      {(nuevas.length > 0 || (!limpio && avisos.length > 0)) && <footer><Button variant="quiet" onClick={() => { setLimpio(true); onVaciar(); }}>Vaciar notificaciones</Button></footer>}
    </aside>,
    document.body,
  );
}

function Versiones({ lista, visto }: { lista: ReturnType<typeof novedades>; visto: string }) {
  return (
    <ol className="app-nov-list">
      {lista.map((v) => (
        <li key={v.version} className={visto && mayor(v.version, visto) ? 'is-new' : ''}>
          <header><b>{v.version}</b><span className="app-muted">{v.fecha}</span>{(!visto || mayor(v.version, visto)) && <Badge tone="info">Nuevo</Badge>}</header>
          <ul>{v.cambios.map((c) => <li key={c}>{c}</li>)}</ul>
        </li>
      ))}
    </ol>
  );
}
