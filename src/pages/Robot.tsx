// Robot del sitio externo: estado, tareas con su rango horario y la bitácora de corridas. Todos lo ven; solo el administrador
// cambia tareas y la credencial. El robot corre en una laptop de planta (robot/), no en el servidor.
import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button } from '../components/ui.tsx';
import { loadRobot, robotAccion, type RobotEstado, type RobotTarea } from '../lib/db.ts';
import { useApp } from '../store.ts';

const fecha = (s: string) => new Date(s).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
const hhmm = (s: string) => s.slice(0, 5);
const nueva = { nombre: '', tipo: 'descarga' as const, desde: '07:00', hasta: '19:00', cada_min: 60, activa: true };

export default function Robot() {
  const admin = useApp((s) => s.admin);
  const [e, setE] = useState<RobotEstado>(), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const [t, setT] = useState<Omit<RobotTarea, 'id' | 'pedida'> & { id?: number }>(nueva), [cred, setCred] = useState({ usuario: '', clave: '' });
  const recargar = () => loadRobot().then(setE, (x) => setMsg(['bad', x.message]));
  useEffect(() => { const f = () => document.hidden || recargar(); recargar(); const i = setInterval(f, 30e3); return () => clearInterval(i); }, []);
  const act = (a: Parameters<typeof robotAccion>[0], ok: string) => robotAccion(a).then(() => { setMsg(['ok', ok]); recargar(); return true; }, (x) => { setMsg(['bad', x.message]); return false; });
  const guardar = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'tarea', tarea: t }, t.id ? 'Tarea guardada.' : 'Tarea creada.').then((ok) => ok && setT(nueva)); };
  const guardarCred = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'credencial', ...cred }, 'Credencial guardada (cifrada).').then((ok) => ok && setCred({ usuario: '', clave: '' })); };
  const ultima = (id: number) => e?.corridas.find((c) => c.tarea === id);
  return (
    <>
      <section className="yc-card yc-pad app-sec" aria-labelledby="rb-t">
        <h2 id="rb-t" className="app-h3">Robot del sitio externo</h2>
        <p className="app-muted">Corre en la laptop de planta: entra al sitio, descarga o carga en el horario de cada tarea y cierra sesión. Aquí se ve qué hizo.</p>
        {e && admin && (!e.llave || !e.token) && <p><Badge tone="warn">Falta configurar</Badge> {[!e.llave && 'CREDENTIALS_KEY', !e.token && 'ROBOT_TOKEN'].filter(Boolean).join(' y ')} en el entorno del servidor</p>}
        {e && <p className="app-muted">Credencial del sitio: {e.credencial ? <>guardada {fecha(e.credencial.actualizada)}{e.credencial.usuario && <> · usuario <span className="app-mono">{e.credencial.usuario}</span> · por {e.credencial.por}</>}</> : 'sin guardar'}</p>}
        {e && (
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>Tarea</th><th>Tipo</th><th>Horario</th><th className="yc-num">Cada</th><th>Última corrida</th>{admin && <th />}</tr></thead>
              <tbody>{e.tareas.map((x) => { const u = ultima(x.id); return (
                <tr key={x.id}>
                  <td>{x.nombre} {!x.activa && <Badge tone="neutral">Pausada</Badge>}{x.pedida && <Badge tone="info">Pedida</Badge>}</td>
                  <td>{x.tipo === 'descarga' ? 'Descarga' : 'Carga'}</td><td className="app-mono">{hhmm(x.desde)}–{hhmm(x.hasta)}</td><td className="yc-num">{x.cada_min} min</td>
                  <td>{u ? <><Badge tone={u.estado === 'ok' ? 'ok' : 'bad'}>{u.estado === 'ok' ? 'OK' : 'Error'}</Badge> {fecha(u.inicio)}</> : '—'}</td>
                  {admin && <td><Button variant="quiet" onClick={() => act({ accion: 'ahora', id: x.id }, `«${x.nombre}» corre en el siguiente minuto.`)}>Correr ahora</Button>
                    <Button variant="quiet" onClick={() => setT({ ...x, desde: hhmm(x.desde), hasta: hhmm(x.hasta) })}>Editar</Button>
                    <Button variant="quiet" onClick={() => confirm(`¿Borrar «${x.nombre}»? Sus corridas se quedan en la bitácora.`) && act({ accion: 'borrar', id: x.id }, 'Tarea borrada.')}>Borrar</Button></td>}
                </tr>
              ); })}</tbody>
            </table>
          </div>
        )}
        {e && !e.tareas.length && <p className="app-muted">Sin tareas todavía.</p>}
        {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Robot</Badge> {msg[1]}</p>}
      </section>
      {admin && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rb-f">
          <h2 id="rb-f" className="app-h3">{t.id ? `Editar «${t.nombre}»` : 'Nueva tarea'}</h2>
          <form className="app-wip-filters" onSubmit={guardar}>
            <label className="yc-field">Nombre<input className="yc-input" required maxLength={80} value={t.nombre} onChange={(x) => setT({ ...t, nombre: x.target.value })} /></label>
            <label className="yc-field">Tipo<select className="yc-input" value={t.tipo} onChange={(x) => setT({ ...t, tipo: x.target.value as RobotTarea['tipo'] })}><option value="descarga">Descarga</option><option value="carga">Carga</option></select></label>
            <label className="yc-field">Desde<input className="yc-input" type="time" required value={t.desde} onChange={(x) => setT({ ...t, desde: x.target.value })} /></label>
            <label className="yc-field">Hasta<input className="yc-input" type="time" required value={t.hasta} onChange={(x) => setT({ ...t, hasta: x.target.value })} /></label>
            <label className="yc-field">Cada (min)<input className="yc-input" type="number" min={5} max={1440} required value={t.cada_min} onChange={(x) => setT({ ...t, cada_min: Number(x.target.value) })} /></label>
            <label className="yc-field">Activa<input type="checkbox" checked={t.activa} onChange={(x) => setT({ ...t, activa: x.target.checked })} /></label>
            <Button type="submit">{t.id ? 'Guardar' : 'Crear tarea'}</Button>
            {t.id && <Button variant="quiet" onClick={() => setT(nueva)}>Cancelar</Button>}
          </form>
          <p className="app-muted">Si «Desde» es mayor que «Hasta», el rango cruza la medianoche. La hora es la de la laptop.</p>
          <h2 className="app-h3">Credencial del sitio</h2>
          <p className="app-muted">Se cifra en el servidor (AES-256-GCM) y solo la descifra el robot. Nadie la puede volver a ver: para cambiarla, escríbela de nuevo.</p>
          <form className="app-wip-filters" onSubmit={guardarCred}>
            <label className="yc-field">Usuario<input className="yc-input" required autoComplete="off" value={cred.usuario} onChange={(x) => setCred({ ...cred, usuario: x.target.value })} /></label>
            <label className="yc-field">Contraseña<input className="yc-input" type="password" required autoComplete="new-password" value={cred.clave} onChange={(x) => setCred({ ...cred, clave: x.target.value })} /></label>
            <Button type="submit">Guardar credencial</Button>
          </form>
        </section>
      )}
      {e && e.corridas.length > 0 && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rb-c">
          <h2 id="rb-c" className="app-h3">Movimientos</h2>
          <p className="app-muted">Las últimas 200 corridas. El archivo se queda en la laptop; aquí va su nombre, tamaño y huella (SHA-256).</p>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>Empezó</th><th>Tarea</th><th>Estado</th><th className="yc-num">Duración</th><th>Archivo</th><th>Detalle</th></tr></thead>
              <tbody>{e.corridas.map((c) => (
                <tr key={c.id}><td>{fecha(c.inicio)}</td><td>{c.nombre}</td><td><Badge tone={c.estado === 'ok' ? 'ok' : 'bad'}>{c.estado === 'ok' ? 'OK' : 'Error'}</Badge></td>
                  <td className="yc-num">{Math.round((Date.parse(c.fin) - Date.parse(c.inicio)) / 1000)} s</td>
                  <td className="app-mono" title={c.sha256 ?? undefined}>{c.archivo ? `${c.archivo} · ${((c.bytes ?? 0) / 1024).toFixed(1)} KB` : '—'}</td><td>{c.detalle || '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
