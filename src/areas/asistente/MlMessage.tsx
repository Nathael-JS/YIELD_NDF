import { Button } from '../../components/ui.tsx';
import type { Accion } from './contexto.ts';
import type { Mensaje } from './MlAssistantProvider.tsx';

/** Un mensaje: el del usuario, o la respuesta con su tabla, su fuente y las acciones que puede pulsar. */
export function MlMessage({ m, disabled, onAccion }: { m: Mensaje; disabled?: boolean; onAccion: (a: Accion) => void }) {
  if (m.mio) return <div className="app-linea-msg is-mio"><div className="app-linea-burbuja"><b className="yc-sr-only">Tú</b><p>{m.texto}</p></div></div>;
  const { textos, tabla, fuente, acciones } = m.r;
  return (
    <div className="app-linea-msg app-ml-msg">
      <div className="app-linea-burbuja">
        <b className="yc-sr-only">Asistente</b>
        {textos.map((x) => <p key={x}>{x}</p>)}
        {tabla && <div className="app-ml-tabla" tabIndex={0} role="region" aria-label={tabla.titulo ?? 'Tabla de la respuesta'}>
          <table>{tabla.titulo && <caption>{tabla.titulo}</caption>}<thead><tr>{tabla.columnas.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>{tabla.filas.map((f, i) => <tr key={i}>{f.map((x, k) => <td key={k} translate="no">{x}</td>)}</tr>)}</tbody></table>
        </div>}
        {fuente && <small className="app-muted">{`Fuente: ${fuente}`}</small>}
        {acciones.length > 0 && <div className="app-ml-acciones">{acciones.map((a) => <Button key={a.label} disabled={disabled} onClick={() => onAccion(a)}>{a.label}</Button>)}</div>}
      </div>
    </div>
  );
}
