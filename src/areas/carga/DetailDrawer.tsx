import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, type Tone } from '../../components/ui.tsx';
import { text } from '../../lib/tcqs.ts';
import type { LoadedFile } from '../../store.ts';

const TANDA = 100;

/** Las filas del archivo como se leyeron y sus comprobaciones. Se cierra con Esc, «Cerrar» o clic afuera; el foco vuelve solo a donde estaba. */
export function DetailDrawer({ titulo, file, notas, ir, onClose }: { titulo: string; file: LoadedFile; notas: [Tone, string][]; ir: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [ver, setVer] = useState(TANDA);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="app-det app-cajon" aria-labelledby="cajon-t" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <header className="app-det-head">
        <div><span className="app-item-k">{titulo}</span><h2 id="cajon-t" translate="no">{file.name}</h2></div>
        <Button variant="quiet" onClick={() => ref.current?.close()}>Cerrar</Button>
      </header>
      <div className="app-cajon-c">
        <ul className="app-notas">{notas.map(([tono, x]) => <li key={x}><Badge tone={tono}>{tono === 'ok' ? 'OK' : tono === 'bad' ? 'Error' : 'Revisar'}</Badge><span>{x}</span></li>)}</ul>
        <Link to={ir}>Verlo en su página</Link>
        <div className="app-cajon-t" tabIndex={0} role="region" aria-label="Filas del archivo">
          <table translate="no">
            <thead><tr><th scope="col">#</th>{file.headers.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
            <tbody>{file.rows.slice(0, ver).map((r, i) => <tr key={i}><th scope="row">{i + 1}</th>{file.headers.map((_, k) => <td key={k}>{text(r[k] ?? null)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {file.rows.length > ver && <Button onClick={() => setVer(ver + TANDA)}>{`Ver ${TANDA} más de ${file.rows.length.toLocaleString('es-MX')}`}</Button>}
      </div>
    </dialog>
  );
}
