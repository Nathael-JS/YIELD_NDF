// Robot del sitio externo: salud, tareas con su estado y horario, movimientos (por paso, con filtros y páginas) y auditoría.
// El administrador ve y cambia todo; el estándar ve solo las tareas de sus áreas, sin horario, credencial ni detalle interno.
// El robot corre en una laptop de planta (robot/), no en el servidor.
import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, type Tone } from '../components/ui.tsx';
import { loadRobot, loadSaludRobot, robotAccion, type RobotEstado, type RobotEstadoTarea, type RobotFiltro, type RobotPasoMapeo, type RobotSalud, type RobotTarea, type RobotTareaNueva } from '../lib/db.ts';
import { useApp } from '../store.ts';

const fecha = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const seg = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'], AREAS = [['yield', 'YIELD'], ['wip', 'WIP'], ['fallas', 'FALLAS']] as const;
const ESTADO: Record<RobotEstadoTarea, [Tone, string]> = { running: ['info', 'Corriendo'], idle: ['ok', 'En espera'], paused: ['neutral', 'Pausada'], failed: ['bad', 'Con falla'], skipped: ['warn', 'Fuera de horario'] };
const nueva: RobotTareaNueva = { nombre: '', tipo: 'descarga', area: 'yield', desde: '08:00', hasta: '20:00', cada_min: 60, dias: [1, 2, 3, 4, 5], zona: 'America/Mexico_City', reintentos: 2, activa: true, pasos: [] };
const diasTxt = (ds: number[] = []) => (ds.length === 7 ? 'Todos' : ds.map((d) => DIAS[d - 1]).join(' '));
const detalleTxt = (d: Record<string, unknown>) => Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(',') : String(v)}`).join(' · ');

export default function Robot() {
  const admin = useApp((s) => s.admin);
  const [e, setE] = useState<RobotEstado>(), [salud, setSalud] = useState<RobotSalud>(), [msg, setMsg] = useState<['ok' | 'bad' | 'warn', string]>();
  const [f, setF] = useState<RobotFiltro>({}), [t, setT] = useState<RobotTareaNueva>(nueva), [cred, setCred] = useState({ usuario: '', clave: '' }), [chequeo, setChequeo] = useState({ url: '', sesion: false }), [ses, setSes] = useState<{ entrar: RobotPasoMapeo[]; salir: RobotPasoMapeo[] }>();
  const recargar = (x = f) => { loadRobot(x).then(setE, (err) => setMsg(['bad', err.message])); loadSaludRobot().then(setSalud, () => {}); };
  useEffect(() => { recargar(f); const i = setInterval(() => document.hidden || recargar(f), 30e3); return () => clearInterval(i); }, [f]); // cada 30 s, con los filtros puestos
  const filtrar = (p: RobotFiltro) => setF({ ...f, ...p, pagina: p.pagina ?? 0 });
  const act = (a: Parameters<typeof robotAccion>[0], ok: string) => robotAccion(a).then((r) => { setMsg(r.aviso ? ['warn', `${ok} ${r.aviso}`] : ['ok', ok]); recargar(); return true; }, (err) => { setMsg(['bad', err.message]); return false; });
  const guardar = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'tarea', tarea: t }, t.id ? 'Tarea guardada.' : 'Tarea creada.').then((ok) => ok && setT(nueva)); };
  const guardarCred = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'credencial', ...cred }, 'Credencial guardada (cifrada).').then((ok) => ok && setCred({ usuario: '', clave: '' })); };
  const explorar = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'explorar', ...chequeo }, 'Chequeo pedido: el robot lo hace en el siguiente minuto.'); };
  const mapa = e?.mapa, sesion = ses ?? e?.sesion ?? { entrar: [], salir: [] }; // lo editado manda sobre lo guardado hasta guardar
  const guardarSes = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'sesion', ...sesion }, 'Pasos de sesión guardados.').then((ok) => ok && setSes(undefined)); };
  const editar = (x: RobotTarea) => setT({ id: x.id, nombre: x.nombre, tipo: x.tipo, area: x.area, desde: x.desde ?? '08:00', hasta: x.hasta ?? '20:00', cada_min: x.cada_min ?? 60, dias: x.dias ?? [], zona: x.zona ?? nueva.zona, reintentos: x.reintentos ?? 2, activa: x.activa, pasos: x.pasos ?? [] });
  const sc = salud?.scheduler, paginas = e ? Math.max(1, Math.ceil(e.total / 50)) : 1, pagina = f.pagina ?? 0;
  return (
    <>
      <section className="yc-card yc-pad app-sec" aria-labelledby="rb-t">
        <h2 id="rb-t" className="app-h3">Robot del sitio externo</h2>
        <p className="app-muted">Corre en la laptop de planta: entra al sitio, descarga o carga en el horario de cada tarea y cierra sesión. Aquí se ve qué hizo.</p>
        {sc && (
          <p><Badge tone={sc.state === 'running' ? 'ok' : 'bad'}>{sc.state === 'running' ? 'En marcha' : 'Detenido'}</Badge>{' '}
            <span className="app-muted">{`${sc.jobs.active} activas · ${sc.jobs.paused} pausadas · ${sc.jobs.failed} con falla`}
              {admin && sc.state === 'running' && sc.uptimeSeconds !== undefined && <span>{` · encendido hace ${sc.uptimeSeconds < 3600 ? `${Math.round(sc.uptimeSeconds / 60)} min` : `${Math.round(sc.uptimeSeconds / 3600)} h`}`}</span>}
              {admin && sc.state !== 'running' && <span>{` · último aviso ${fecha(sc.lastSeen)}`}</span>}
              {admin && salud?.browser && <span>{` · Playwright ${salud.browser.playwrightVersion} · ${salud.browser.chromiumAvailable ? 'Chromium listo' : 'sin Chromium'}`}</span>}
              {admin && sc.db === 'error' && <span> · base con error</span>}</span></p>
        )}
        {e && admin && (!e.llave || !e.token) && <p><Badge tone="warn">Falta configurar</Badge> {`${[!e.llave && 'CREDENTIALS_KEY', !e.token && 'ROBOT_TOKEN'].filter(Boolean).join(' y ')} en el entorno del servidor`}</p>}
        {e && admin && <p className="app-muted">Credencial del sitio: {e.credencial ? <>{`guardada ${fecha(e.credencial.actualizada)} · usuario `}<span className="app-mono">{e.credencial.usuario}</span>{` · por ${e.credencial.por}`}</> : 'sin guardar'}</p>}
        {e && e.tareas.length > 0 && (
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>Tarea</th><th>Tipo</th><th>Área</th>{admin && <><th>Horario</th><th>Días</th><th className="yc-num">Cada</th></>}<th>Estado</th><th>Último éxito</th><th>Última falla</th><th>Próxima</th>{admin && <th />}</tr></thead>
              <tbody>{e.tareas.map((x) => (
                <tr key={x.id}>
                  <td>{x.nombre} {x.pedida && <Badge tone="info">Pedida</Badge>}</td>
                  <td>{x.tipo === 'descarga' ? 'Descarga' : 'Carga'}</td><td>{x.area.toUpperCase()}</td>
                  {admin && <><td className="app-mono" title={x.zona}>{x.desde}–{x.hasta}</td><td className="app-mono">{diasTxt(x.dias)}</td><td className="yc-num">{x.cada_min} min</td></>}
                  <td><Badge tone={ESTADO[x.estado][0]} title={x.motivo || undefined}>{ESTADO[x.estado][1]}</Badge>{admin && x.motivo && x.estado !== 'paused' && <span className="app-muted"> {x.motivo}</span>}</td>
                  <td>{fecha(x.ultimo_ok)}</td><td>{fecha(x.ultimo_error)}</td><td>{fecha(x.proxima)}</td>
                  {admin && <td><Button variant="quiet" onClick={() => act({ accion: 'ahora', id: x.id }, `«${x.nombre}» corre en el siguiente minuto.`)}>Correr ahora</Button>
                    <Button variant="quiet" onClick={() => act({ accion: x.activa ? 'pausar' : 'reanudar', id: x.id }, x.activa ? 'Tarea pausada.' : 'Tarea reanudada.')}>{x.activa ? 'Pausar' : 'Reanudar'}</Button>
                    <Button variant="quiet" onClick={() => editar(x)}>Editar</Button>
                    <Button variant="quiet" onClick={() => confirm(`¿Borrar «${x.nombre}»? Sus corridas se quedan en la bitácora.`) && act({ accion: 'borrar', id: x.id }, 'Tarea borrada.')}>Borrar</Button></td>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {e && !e.tareas.length && <p className="app-muted">{admin ? 'Sin tareas todavía.' : 'Ninguna tarea de tus áreas.'}</p>}
        {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Robot</Badge> {msg[1]}</p>}
      </section>
      {admin && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rb-f">
          <h2 id="rb-f" className="app-h3">{t.id ? `Editar «${t.nombre}»` : 'Nueva tarea'}</h2>
          <form className="app-wip-filters" onSubmit={guardar}>
            <label className="yc-field">Nombre<input className="yc-input" required maxLength={80} value={t.nombre} onChange={(x) => setT({ ...t, nombre: x.target.value })} /></label>
            <label className="yc-field">Tipo<select className="yc-input" value={t.tipo} onChange={(x) => setT({ ...t, tipo: x.target.value as RobotTareaNueva['tipo'] })}><option value="descarga">Descarga</option><option value="carga">Carga</option></select></label>
            <label className="yc-field">Área<select className="yc-input" value={t.area} onChange={(x) => setT({ ...t, area: x.target.value as RobotTareaNueva['area'] })}>{AREAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="yc-field">Desde<input className="yc-input" type="time" required value={t.desde} onChange={(x) => setT({ ...t, desde: x.target.value })} /></label>
            <label className="yc-field">Hasta<input className="yc-input" type="time" required value={t.hasta} onChange={(x) => setT({ ...t, hasta: x.target.value })} /></label>
            <label className="yc-field">Cada (min)<input className="yc-input" type="number" min={5} max={1440} required value={t.cada_min} onChange={(x) => setT({ ...t, cada_min: Number(x.target.value) })} /></label>
            <label className="yc-field">Reintentos<input className="yc-input" type="number" min={0} max={5} required value={t.reintentos} onChange={(x) => setT({ ...t, reintentos: Number(x.target.value) })} /></label>
            <label className="yc-field">Zona horaria<input className="yc-input" required value={t.zona} onChange={(x) => setT({ ...t, zona: x.target.value })} /></label>
            <fieldset className="yc-field app-robot-dias"><legend>Días</legend>
              {DIAS.map((d, i) => (
                <button key={i} type="button" className="yc-btn yc-btn-secondary" aria-pressed={t.dias.includes(i + 1)} aria-label={['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][i]}
                  onClick={() => setT({ ...t, dias: t.dias.includes(i + 1) ? t.dias.filter((x) => x !== i + 1) : [...t.dias, i + 1].sort() })}>{d}</button>
              ))}
            </fieldset>
            <label className="yc-field">Activa<input type="checkbox" checked={t.activa} onChange={(x) => setT({ ...t, activa: x.target.checked })} /></label>
            <Pasos titulo={t.tipo === 'descarga' ? 'Pasos para descargar' : 'Pasos para subir'} pasos={t.pasos} cambiar={(pasos) => setT({ ...t, pasos })} />
            <Button type="submit">{t.id ? 'Guardar' : 'Crear tarea'}</Button>
            {t.id && <Button variant="quiet" onClick={() => setT(nueva)}>Cancelar</Button>}
          </form>
          <p className="app-muted">Si «Desde» es mayor que «Hasta», el rango cruza la medianoche. Si dos tareas se cruzan en horario, el robot las corre una tras otra.</p>
          <h2 className="app-h3">Credencial del sitio</h2>
          <p className="app-muted">Se cifra en el servidor (AES-256-GCM) y solo la descifra el robot. Nadie la puede volver a ver: para cambiarla, escríbela de nuevo.</p>
          <form className="app-wip-filters" onSubmit={guardarCred}>
            <label className="yc-field">Usuario<input className="yc-input" required autoComplete="off" value={cred.usuario} onChange={(x) => setCred({ ...cred, usuario: x.target.value })} /></label>
            <label className="yc-field">Contraseña<input className="yc-input" type="password" required autoComplete="new-password" value={cred.clave} onChange={(x) => setCred({ ...cred, clave: x.target.value })} /></label>
            <Button type="submit">Guardar credencial</Button>
          </form>
          <h2 className="app-h3">Sesión del sitio</h2>
          <p className="app-muted">Pasos para entrar y salir, los mismos para todas las tareas. «Usuario» y «Contraseña» escriben la credencial guardada. «Escribir» guarda su texto sin cifrar: nunca pongas ahí una contraseña.</p>
          <form onSubmit={guardarSes}>
            <Pasos titulo="Entrar" pasos={sesion.entrar} cambiar={(entrar) => setSes({ ...sesion, entrar })} />
            <Pasos titulo="Salir" pasos={sesion.salir} cambiar={(salir) => setSes({ ...sesion, salir })} />
            <Button type="submit">Guardar pasos de sesión</Button>
          </form>
          <h2 className="app-h3">Chequeo de una página</h2>
          <p className="app-muted">El robot abre la dirección (http o https), con sesión si la marcas, y manda sus controles con un selector y una captura de lo que se ve. La captura se borra del servidor 24 h después.</p>
          <form className="app-wip-filters" onSubmit={explorar}>
            <label className="yc-field app-wip-win">Dirección<input className="yc-input app-mono" required maxLength={500} placeholder="https://" value={chequeo.url} onChange={(x) => setChequeo({ ...chequeo, url: x.target.value })} /></label>
            <label className="yc-field">Con sesión<input type="checkbox" checked={chequeo.sesion} onChange={(x) => setChequeo({ ...chequeo, sesion: x.target.checked })} /></label>
            <Button type="submit">Chequear</Button>
          </form>
          {mapa && !mapa.visto && <p className="app-muted">{`Pedido ${fecha(mapa.pedido)} · `}<span className="app-mono">{mapa.url}</span>{' · esperando al robot'}</p>}
          {mapa?.visto && (
            <>
              <p className="app-muted">{`Visto ${fecha(mapa.visto)} · `}<span className="app-mono">{mapa.url}</span>{mapa.titulo ? ` · ${mapa.titulo}` : ''}</p>
              {mapa.error ? <p><Badge tone="bad">Error</Badge> {mapa.error}</p> : (
                <>
                  {mapa.captura && <img className="app-robot-captura" src={`data:image/jpeg;base64,${mapa.captura}`} alt="Vista previa de la página" />}
                  <div className="yc-table-wrap">
                    <table className="yc-table">
                      <thead><tr><th>Tipo</th><th>Texto</th><th>Selector</th></tr></thead>
                      <tbody>{(mapa.elementos ?? []).map((x, i) => <tr key={i}><td className="app-mono">{x.tipo}</td><td>{x.texto || '—'}</td><td className="app-mono app-robot-largo">{x.selector || '—'}</td></tr>)}</tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
      {e && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rb-c">
          <h2 id="rb-c" className="app-h3">Movimientos</h2>
          <p className="app-muted">Cada corrida con sus pasos (login, descarga o carga, logout y reintentos). El archivo se queda en la laptop: aquí van su nombre, tamaño, huella (SHA-256) y sus columnas, sin datos.</p>
          <div className="app-wip-filters">
            <label className="yc-field">Desde<input className="yc-input" type="date" value={f.desde ?? ''} onChange={(x) => filtrar({ desde: x.target.value })} /></label>
            <label className="yc-field">Hasta<input className="yc-input" type="date" value={f.hasta ?? ''} onChange={(x) => filtrar({ hasta: x.target.value })} /></label>
            <label className="yc-field">Tarea<select className="yc-input" value={f.tarea ?? ''} onChange={(x) => filtrar({ tarea: x.target.value })}><option value="">Todas</option>{e.tareas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
            <label className="yc-field">Resultado<select className="yc-input" value={f.estado ?? ''} onChange={(x) => filtrar({ estado: x.target.value })}><option value="">Todos</option><option value="ok">OK</option><option value="error">Error</option></select></label>
          </div>
          {e.corridas.length ? (
            <div className="yc-table-wrap">
              <table className="yc-table">
                <thead><tr><th>Empezó</th><th>Tarea</th><th>Resultado</th><th>Pasos</th><th className="yc-num">Duración</th><th>Archivo</th>{admin && <><th>Cuenta</th><th>Detalle</th></>}</tr></thead>
                <tbody>{e.corridas.map((c) => (
                  <tr key={c.id}>
                    <td>{fecha(c.inicio)}</td><td>{c.nombre}</td>
                    <td><Badge tone={c.estado === 'ok' ? 'ok' : 'bad'}>{c.estado === 'ok' ? 'OK' : 'Error'}</Badge>{c.intentos > 1 && <span className="app-muted">{` ${c.intentos} intentos`}</span>}</td>
                    <td className="app-mono app-robot-largo">{c.pasos.map((p) => `${p.paso} ${p.ok ? '✓' : '✗'}${p.ms ? ` ${seg(p.ms)}` : ''}`).join(' · ') || '—'}</td>
                    <td className="yc-num">{seg(Date.parse(c.fin) - Date.parse(c.inicio))}</td>
                    <td className="app-mono" title={c.sha256 ?? undefined}>{c.archivo ? <>{c.archivo} · {((c.bytes ?? 0) / 1024).toFixed(1)} KB
                      {c.encabezados && <details><summary>{`${c.encabezados.filas ?? '?'} filas · ${c.encabezados.columnas.length} columnas`}</summary>
                        <ul>{c.encabezados.columnas.map((x, i) => <li key={i}>{x.nombre} <span className="app-muted">({x.tipo})</span></li>)}</ul></details>}</> : '—'}</td>
                    {admin && <><td className="app-mono">{c.cuenta ?? '—'}</td>
                      <td className="app-robot-largo">{c.detalle || '—'}{c.url && <div className="app-muted app-mono">{c.url}</div>}{c.captura && <div className="app-muted">Captura en la laptop: <span className="app-mono">failures/{c.captura}</span></div>}</td></>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="app-muted">Sin movimientos con estos filtros.</p>}
          {paginas > 1 && (
            <p className="app-muted">
              <Button variant="quiet" disabled={pagina === 0} onClick={() => setF({ ...f, pagina: pagina - 1 })}>Anterior</Button> {`Página ${pagina + 1} de ${paginas}`}{' '}
              <Button variant="quiet" disabled={pagina + 1 >= paginas} onClick={() => setF({ ...f, pagina: pagina + 1 })}>Siguiente</Button>
            </p>
          )}
        </section>
      )}
      {admin && e?.auditoria && e.auditoria.length > 0 && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rb-a">
          <h2 id="rb-a" className="app-h3">Auditoría</h2>
          <p className="app-muted">Quién cambió tareas o la credencial y quién pidió corridas. Con el filtro de fechas de arriba; las últimas 200.</p>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>Cuándo</th><th>Quién</th><th>Acción</th><th>Detalle</th></tr></thead>
              <tbody>{e.auditoria.map((a) => <tr key={a.id}><td>{fecha(a.creado)}</td><td>{a.usuario}</td><td>{a.accion}</td><td className="app-muted app-robot-largo">{detalleTxt(a.detalle)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

const ACCIONES: [RobotPasoMapeo['accion'], string][] = [['ir', 'Ir a dirección'], ['clic', 'Clic'], ['escribir', 'Escribir'], ['usuario', 'Usuario'], ['clave', 'Contraseña'], ['esperar', 'Esperar'], ['descargar', 'Descargar'], ['subir', 'Subir archivo']];
/** Lista de pasos del mapeo: acción, selector (del chequeo) y valor si la acción lo usa. */
function Pasos({ titulo, pasos, cambiar }: { titulo: string; pasos: RobotPasoMapeo[]; cambiar: (p: RobotPasoMapeo[]) => void }) {
  const set = (i: number, p: Partial<RobotPasoMapeo>) => cambiar(pasos.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <fieldset className="yc-field app-robot-pasos"><legend>{titulo}</legend>
      {pasos.map((p, i) => (
        <div key={i} className="app-robot-paso">
          <span className="app-muted app-mono">{i + 1}</span>
          <select className="yc-input" aria-label="Acción" value={p.accion} onChange={(x) => set(i, { accion: x.target.value as RobotPasoMapeo['accion'] })}>{ACCIONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {p.accion !== 'ir' && <input className="yc-input app-mono" aria-label="Selector" required maxLength={300} placeholder="Selector" value={p.selector} onChange={(x) => set(i, { selector: x.target.value })} />}
          {['ir', 'escribir', 'subir'].includes(p.accion) && <input className="yc-input app-mono" aria-label="Valor" required={p.accion !== 'subir'} maxLength={500} value={p.valor}
            placeholder={p.accion === 'ir' ? 'https://' : p.accion === 'subir' ? 'Archivo (vacío: el más nuevo)' : 'Texto'} onChange={(x) => set(i, { valor: x.target.value })} />}
          <Button variant="quiet" onClick={() => cambiar(pasos.filter((_, j) => j !== i))}>Quitar</Button>
        </div>
      ))}
      <Button variant="quiet" onClick={() => cambiar([...pasos, { accion: 'clic', selector: '', valor: '' }])}>Agregar paso</Button>
    </fieldset>
  );
}
