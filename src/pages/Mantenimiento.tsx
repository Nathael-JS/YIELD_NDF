// Base de datos (administrador): recordatorio de carga del WIP y vaciado completo con aviso previo a todos.
import { useEffect, useState } from 'react';
import { Badge, Button } from '../components/ui.tsx';
import { avisoAccion, loadAvisos, vaciar, type Aviso, type Recordatorio } from '../lib/db.ts';
import { useApp } from '../store.ts';

export default function Mantenimiento({ onCambio }: { onCambio: () => void }) {
  const principal = useApp((s) => s.cuenta.principal);
  const [r, setR] = useState<Recordatorio>(), [avisos, setAvisos] = useState<Aviso[]>([]), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const [texto, setTexto] = useState('Vaciado de archivos del sistema: respalda lo que necesites.'), [para, setPara] = useState('');
  const recargar = () => loadAvisos().then((d) => { setR(d.recordatorio); setAvisos(d.avisos); }, (e) => setMsg(['bad', e.message]));
  useEffect(() => { recargar(); }, []);
  const hecho = (p: Promise<unknown>, ok: string) => p.then(() => { setMsg(['ok', ok]); recargar(); }, (e) => setMsg(['bad', e.message]));
  const ejecutar = () => {
    if (!confirm('¿Vaciar ahora? Se borran los cortes WIP viejos (queda el último de cada usuario), su HxH, los respaldos vencidos y los adjuntos de comentarios de más de 90 días. No se puede deshacer.')) return;
    vaciar().then((x) => { setMsg(['ok', `Vaciado: ${x.cortes} cortes, ${x.hxh} movimientos HxH, ${x.respaldos} respaldos y ${x.adjuntos} adjuntos borrados.`]); recargar(); onCambio(); }, (e) => setMsg(['bad', e.message]));
  };
  const vaciados = avisos.filter((a) => a.tipo === 'vaciado');
  return (
    <>
      <section id="recordatorio" className="yc-card yc-pad app-sec" aria-labelledby="rec-t">
        <h2 id="rec-t" className="app-h3">Recordatorio de carga del WIP</h2>
        <p className="app-muted">Dentro del turno (07:00–22:30), cada usuario ve un aviso temporal si su último WIP cargado (total o de una orden) es más viejo que estos minutos. El cronómetro solo lo ve un administrador, junto a la campana.</p>
        {r && (
          <div className="yc-row app-acc-form">
            <label className="yc-field">Cada (minutos)<input className="yc-input" type="number" min={15} max={480} step={15} value={r.minutos} onChange={(e) => setR({ ...r, minutos: Number(e.target.value) })} /></label>
            <label className="app-check"><input type="checkbox" checked={r.activo} onChange={(e) => setR({ ...r, activo: e.target.checked })} /> Activo</label>
            <Button variant="primary" onClick={() => hecho(avisoAccion({ accion: 'recordatorio', ...r }), r.activo ? `Recordatorio cada ${r.minutos} min.` : 'Recordatorio apagado.')}>Guardar</Button>
          </div>
        )}
      </section>
      <section className="yc-card yc-pad app-sec" aria-labelledby="vac-t">
        <h2 id="vac-t" className="app-h3">Vaciado de archivos</h2>
        <p className="app-muted">Libera espacio para que el sistema no se vuelva lento, sin tocar lo vigente: deja el último corte WIP de cada usuario (con su HxH) y todo el resumen de Yield. Primero avisa: la campana de todos brilla con la fecha y les pide respaldar.</p>
        <div className="yc-row app-acc-form">
          <label className="yc-field app-grow">Aviso<input className="yc-input" value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} /></label>
          <label className="yc-field">Fecha del vaciado<input className="yc-input" type="datetime-local" value={para} onChange={(e) => setPara(e.target.value)} /></label>
          <Button disabled={!texto.trim() || !para} onClick={() => hecho(avisoAccion({ accion: 'vaciado', texto, para: new Date(para).toISOString() }), 'Aviso enviado: la campana de todos ya brilla.')}>Avisar a todos</Button>
        </div>
        {vaciados.map((a) => (
          <p key={a.id} className="app-muted yc-row"><Badge tone="warn">Programado</Badge> {a.texto} · {a.para && new Date(a.para).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}
            <Button variant="quiet" onClick={() => hecho(avisoAccion({ accion: 'cerrar', id: a.id }), 'Aviso cancelado.')}>Cancelar aviso</Button></p>
        ))}
        {principal ? <Button onClick={ejecutar}>Vaciar ahora</Button> : <p className="app-muted">Vaciar lo hace el super administrador.</p>}
      </section>
      {msg && <p className="app-muted" role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> {msg[1]}</p>}
    </>
  );
}
