import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui.tsx';
import type { Accion } from './contexto.ts';
import type { Mensaje } from './MlAssistantProvider.tsx';
import { MlMessage } from './MlMessage.tsx';
import { MlSuggestionChips } from './MlSuggestionChips.tsx';

// el de Layout traería toda la app: así el panel se prueba solo
export const Icono = ({ d = 'M12 3v3M8 14h.01M16 14h.01M5 8h14v11H5zM2 12v3M22 12v3' }: { d?: string }) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d={d} /></svg>;

export function MlAssistantPanel({ mensajes, chips, ocupado, onPreguntar, onAccion, onCerrar }: { mensajes: Mensaje[]; chips: string[]; ocupado: boolean; onPreguntar: (q: string) => void; onAccion: (a: Accion) => void; onCerrar: () => void }) {
  const [texto, setTexto] = useState(''), fin = useRef<HTMLDivElement>(null), caja = useRef<HTMLInputElement>(null);
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }); }, [mensajes, ocupado]);
  useEffect(() => { if (!ocupado && document.activeElement === document.body) caja.current?.focus(); }, [ocupado]); // el botón pulsado se apagó y soltó el foco
  return (
    <aside id="app-ml" className="app-linea app-ml" aria-label="Asistente de WIP" onKeyDown={(e) => e.key === 'Escape' && onCerrar()}>
      <header>
        <span className="app-linea-ico"><Icono /></span>
        <div><b>Asistente de WIP</b><small className="app-muted">Explica los números; no los cambia</small></div>
        <button type="button" className="yc-btn yc-btn-quiet app-linea-x" onClick={onCerrar} aria-label="Cerrar" title="Cerrar"><Icono d="M6 6l12 12M18 6L6 18" /></button>
      </header>
      <div className="app-linea-lista" role="log" aria-live="polite" aria-busy={ocupado || undefined} tabIndex={0} aria-label="Conversación">
        {!mensajes.length && <p className="app-muted">Pregunta por el WIP cargado o elige una sugerencia.</p>}
        {mensajes.map((m) => <MlMessage key={m.id} m={m} disabled={ocupado} onAccion={onAccion} />)}
        {ocupado && <p className="app-muted"><span className="yc-spin" aria-hidden /> Calculando…</p>}
        <div ref={fin} />
      </div>
      <MlSuggestionChips chips={chips} disabled={ocupado} onElegir={onPreguntar} />
      <form onSubmit={(e) => { e.preventDefault(); if (!texto.trim() || ocupado) return; onPreguntar(texto); setTexto(''); }}>
        <input ref={caja} className="yc-input" value={texto} maxLength={300} onChange={(e) => setTexto(e.target.value)} placeholder="Pregunta por el WIP" aria-label="Pregunta" autoFocus />
        <Button variant="primary" type="submit" disabled={!texto.trim() || ocupado} aria-label="Enviar" title="Enviar"><Icono d="M4 12l16-8-6 16-3-7z" /></Button>
      </form>
    </aside>
  );
}
