import { useId, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, type Tone } from '../../components/ui.tsx';

export type EstadoArchivo = 'cargado' | 'faltante' | 'error' | 'validando';
const ESTADO: Record<EstadoArchivo, [Tone, string]> = { cargado: ['ok', 'Cargado'], faltante: ['neutral', 'Faltante'], error: ['bad', 'Error'], validando: ['info', 'Validando'] };

/** Un reporte de la carga: qué es, cómo va y sus acciones. Se le puede soltar el archivo encima; leerlo y guardarlo es de quien la usa. */
export function FileSlotCard({ label, obligatorio, estado, nota, accept, multiple, elegir, onFiles, children, acciones, pie }: {
  label: string; obligatorio?: boolean; estado: EstadoArchivo; nota?: ReactNode; accept: string; multiple?: boolean; /** Texto del botón. */ elegir: string; onFiles: (fs: File[]) => void;
  children?: ReactNode; /** Más botones, con el archivo ya cargado. */ acciones?: ReactNode; pie?: ReactNode;
}) {
  const id = useId(), pick = useRef<HTMLInputElement>(null), [encima, setEncima] = useState(false), ocupada = estado === 'validando', [tono, texto] = ESTADO[estado];
  return (
    <li className={`app-slot is-${estado}${encima ? ' is-over' : ''}`} aria-labelledby={id} aria-busy={ocupada || undefined}
      onDragOver={(e) => { if (!ocupada && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setEncima(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setEncima(false); }}
      onDrop={(e) => {
        setEncima(false);
        const fs = [...e.dataTransfer.files];
        if (ocupada || !fs.length || (fs.length > 1 && !multiple)) return; // varios en una fila de uno: los reparte la página
        e.preventDefault(); onFiles(fs);
      }}>
      <header className="app-slot-h">
        <h2 id={id} className="app-h3">{label}</h2>
        <Badge tone={obligatorio ? 'info' : 'neutral'}>{obligatorio ? 'Obligatorio' : 'Opcional'}</Badge>
        <span className="app-slot-e" role="status"><Badge tone={estado === 'faltante' && obligatorio ? 'warn' : tono}>{texto}</Badge></span>
        {nota}
      </header>
      <div className="app-carga-d">{children}</div>
      <div className="app-carga-b">
        <input ref={pick} type="file" hidden accept={accept} multiple={multiple} aria-label={`Cargar ${label}`} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) onFiles(fs); }} />
        <Button variant={estado === 'faltante' ? 'secondary' : 'quiet'} disabled={ocupada} onClick={() => pick.current?.click()}>{elegir}</Button>
        {acciones}
      </div>
      {pie}
    </li>
  );
}
