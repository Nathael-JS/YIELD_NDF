import { useId } from 'react';
import { Badge, Button, type Tone } from '../../components/ui.tsx';

export type EstadoValidacion = 'idle' | 'validando' | 'ok' | 'error';
const ESTADO: Record<Exclude<EstadoValidacion, 'idle'>, [Tone, string]> = { validando: ['info', 'Validando'], ok: ['ok', 'Validado'], error: ['bad', 'Con errores'] };

/** Revisa lo cargado antes de abrir la validación completa. Sin los archivos obligatorios no se puede validar. */
export function ValidationBar({ estado, faltan, notas, onValidar, onVer }: { estado: EstadoValidacion; /** Obligatorios sin cargar. */ faltan: string[]; notas: [Tone, string][]; onValidar: () => void; onVer: () => void }) {
  const id = useId(), bloqueada = faltan.length > 0;
  return (
    <section className="app-validar" aria-label="Validación de la carga">
      <div className="yc-row">
        <Button variant={estado === 'ok' ? 'secondary' : 'primary'} disabled={bloqueada} loading={estado === 'validando'} aria-describedby={id} onClick={onValidar}>Validar datos</Button>
        {estado === 'ok' && <Button variant="primary" onClick={onVer}>Ver la validación completa</Button>}
        <span id={id} className="app-muted" role="status">
          {bloqueada ? `Carga ${faltan.join(' y ')} para continuar.` : estado === 'idle' ? 'Listo para validar.' : <><Badge tone={ESTADO[estado][0]}>{ESTADO[estado][1]}</Badge> {estado === 'ok' ? 'Los archivos se pueden usar.' : estado === 'error' ? 'Corrige lo marcado y vuelve a validar.' : ''}</>}
        </span>
      </div>
      {!bloqueada && (estado === 'ok' || estado === 'error') && <ul>{notas.map(([tono, x]) => <li key={x}><Badge tone={tono}>{tono === 'ok' ? 'OK' : tono === 'bad' ? 'Error' : 'Revisar'}</Badge><span>{x}</span></li>)}</ul>}
    </section>
  );
}
