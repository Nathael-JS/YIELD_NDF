// Panel de Novedades: las últimas versiones del CHANGELOG con el título de cada cambio. Se carga solo al abrirlo (el CHANGELOG pesa).
import { useEffect, useRef, useState } from 'react';
import md from '../../docs/CHANGELOG.md?raw';
import { Badge, Button } from '../components/ui.tsx';
import type { Aviso } from '../lib/db.ts';
import { mayor, novedades } from '../lib/novedades.ts';

/** Panel de la campana: avisos del administrador arriba y las versiones nuevas; «Vaciar» deja la campana limpia
 * (los avisos de esta cuenta en la base; las versiones ya quedaron vistas al abrir). */
export default function Novedades({ visto, avisos, onVaciar, onClose }: { visto: string; avisos: Aviso[]; onVaciar: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), lista = novedades(md, 8), [limpio, setLimpio] = useState(false);
  const nuevas = limpio ? [] : lista.filter((v) => !visto || mayor(v.version, visto));
  const fecha = (s: string) => new Date(s).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="yc-card app-det app-nov" aria-labelledby="nov-t" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <header className="app-det-head">
        <div><span className="app-item-k">Versión {__VERSION__}</span><h2 id="nov-t">Notificaciones</h2></div>
        <button type="button" className="yc-btn yc-btn-quiet" onClick={() => ref.current?.close()}>Cerrar</button>
      </header>
      {!limpio && avisos.map((a) => (
        <div key={a.id} className="app-nov-aviso" role="alert">
          <Badge tone="warn">{a.tipo === 'vaciado' ? 'Vaciado programado' : 'Aviso'}</Badge>
          <p><b>{a.texto}</b>{a.para && <> · <span className="app-mono">{fecha(a.para)}</span></>}</p>
          <p className="app-muted">Descarga o respalda lo que necesites antes de esa fecha (Historial → Generar respaldo; Descargas). Lo avisa {a.autor}.</p>
        </div>
      ))}
      {nuevas.length > 0 ? <Versiones lista={nuevas} visto={visto} />
        : (limpio || !avisos.length) && <p className="app-muted app-nov-vacio">Sin notificaciones nuevas.</p>}
      <details className="app-nov-todas"><summary>Ver las últimas versiones</summary><Versiones lista={lista} visto={visto} /></details>
      {(nuevas.length > 0 || (!limpio && avisos.length > 0)) && <Button variant="quiet" onClick={() => { setLimpio(true); onVaciar(); }}>Vaciar notificaciones</Button>}
    </dialog>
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
