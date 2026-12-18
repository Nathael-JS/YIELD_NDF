// Robot del sitio externo: estado (robot y vista en vivo), vista en vivo para grabar pasos, tareas, configuración, movimientos y auditoría.
// El administrador ve y cambia todo; el estándar ve solo las tareas de sus áreas, sin horario, credencial ni detalle interno.
// El robot corre en una laptop de planta (robot/), no en el servidor.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { Badge, Button, type Tone } from '../components/ui.tsx';
import { loadRobot, loadSaludRobot, loadVivo, robotAccion, vivoAccion, type RobotEstado, type RobotEstadoTarea, type RobotFiltro, type RobotOrden, type RobotPasoMapeo, type RobotSalud, type RobotTarea, type RobotTareaNueva, type RobotVivo } from '../lib/db.ts';
import { useApp } from '../store.ts';

const fecha = (s: string | number | null | undefined) => (s ? new Date(s).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—');
// iguales a robot/pasos.mjs (ese archivo usa node:fs y no entra al navegador)
const TECLAS = ['Enter', 'Tab', 'Escape', 'Backspace', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'], VISTA = { width: 1366, height: 768 };
const seg = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'], AREAS = [['yield', 'YIELD'], ['wip', 'WIP'], ['fallas', 'FALLAS']] as const;
const ESTADO: Record<RobotEstadoTarea, [Tone, string]> = { running: ['info', 'Corriendo'], idle: ['ok', 'En espera'], paused: ['neutral', 'Pausada'], failed: ['bad', 'Con falla'], skipped: ['warn', 'Fuera de horario'] };
const nueva: RobotTareaNueva = { nombre: '', tipo: 'descarga', area: 'yield', desde: '08:00', hasta: '20:00', cada_min: 60, dias: [1, 2, 3, 4, 5], zona: 'America/Mexico_City', reintentos: 2, activa: true, pasos: [] };
const diasTxt = (ds: number[] = []) => (ds.length === 7 ? 'Todos' : ds.map((d) => DIAS[d - 1]).join(' '));
const detalleTxt = (d: Record<string, unknown>) => Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(',') : String(v)}`).join(' · ');
/** Estado de la vista: sin abrir, esperando al robot, con cuadros recientes, cerrando o terminada. */
const vistaEstado = (v: RobotVivo | null | undefined): [Tone, string] => !v || (v.fin && !v.error) ? ['neutral', 'Cerrada'] : v.fin ? ['bad', 'Terminó con error'] : v.cerrar ? ['warn', 'Cerrando sesión'] : v.hace !== null && v.hace < 10e3 ? ['ok', 'En vivo'] : ['info', 'En espera'];

export default function Robot() {
  const admin = useApp((s) => s.admin);
  const [e, setE] = useState<RobotEstado>(), [salud, setSalud] = useState<RobotSalud>(), [msg, setMsg] = useState<['ok' | 'bad' | 'warn', string]>(), [vivo, setVivo] = useState<RobotVivo | null>();
  const [f, setF] = useState<RobotFiltro>({}), [t, setT] = useState<RobotTareaNueva>(nueva), [cred, setCred] = useState({ usuario: '', clave: '' }), [ses, setSes] = useState<{ entrar: RobotPasoMapeo[]; salir: RobotPasoMapeo[] }>();
  const recargar = (x = f) => { loadRobot(x).then(setE, (err) => setMsg(['bad', err.message])); loadSaludRobot().then(setSalud, () => {}); };
  useEffect(() => { recargar(f); const i = setInterval(() => document.hidden || recargar(f), 30e3); return () => clearInterval(i); }, [f]); // cada 30 s, con los filtros puestos
  const abierta = !!vivo && !vivo.fin;
  useEffect(() => { // la vista abierta se pide seguido (es lo que la mantiene viva en el servidor); cerrada, cada 5 s
    if (!admin) return;
    const leer = () => document.hidden || loadVivo().then((r) => setVivo(r.vivo), () => {});
    leer(); const i = setInterval(leer, abierta ? 700 : 5e3); return () => clearInterval(i);
  }, [admin, abierta]);
  const filtrar = (p: RobotFiltro) => setF({ ...f, ...p, pagina: p.pagina ?? 0 });
  const aviso = (err: Error) => { setMsg(['bad', err.message]); return false; };
  const act = (a: Parameters<typeof robotAccion>[0], ok: string) => robotAccion(a).then((r) => { setMsg(r.aviso ? ['warn', `${ok} ${r.aviso}`] : ['ok', ok]); recargar(); return true; }, aviso);
  const vAct = (a: Parameters<typeof vivoAccion>[0]) => vivoAccion(a).then(() => loadVivo().then((r) => setVivo(r.vivo)), aviso);
  const guardar = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'tarea', tarea: t }, t.id ? 'Tarea guardada.' : 'Tarea creada.').then((ok) => ok && setT(nueva)); };
  const guardarCred = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'credencial', ...cred }, 'Credencial guardada (cifrada).').then((ok) => ok && setCred({ usuario: '', clave: '' })); };
  const sesion = ses ?? e?.sesion ?? { entrar: [], salir: [] }; // lo editado manda sobre lo guardado hasta guardar
  const guardarSes = (ev: FormEvent) => { ev.preventDefault(); act({ accion: 'sesion', ...sesion }, 'Pasos de sesión guardados.').then((ok) => ok && setSes(undefined)); };
  const editar = (x: RobotTarea) => setT({ id: x.id, nombre: x.nombre, tipo: x.tipo, area: x.area, desde: x.desde ?? '08:00', hasta: x.hasta ?? '20:00', cada_min: x.cada_min ?? 60, dias: x.dias ?? [], zona: x.zona ?? nueva.zona, reintentos: x.reintentos ?? 2, activa: x.activa, pasos: x.pasos ?? [] });
  const sc = salud?.scheduler, enLinea = sc?.state === 'running', paginas = e ? Math.max(1, Math.ceil(e.total / 50)) : 1, pagina = f.pagina ?? 0, ve = vistaEstado(vivo);
  return (
    <>
      <section className="yc-card yc-pad app-sec" aria-labelledby="rb-t">
        <h2 id="rb-t" className="app-h3">Robot del sitio externo</h2>
        <p className="app-muted">Corre en la laptop de planta: entra al sitio, descarga o carga en el horario de cada tarea y cierra sesión.</p>
        <dl className="app-robot-estado">
          <div><dt>Robot</dt><dd>{sc ? <Badge tone={enLinea ? 'ok' : 'bad'}>{enLinea ? 'En línea' : 'Desconectado'}</Badge> : '—'}</dd>
            {sc && <dd className="app-muted">{enLinea ? admin && sc.uptimeSeconds !== undefined ? `encendido hace ${sc.uptimeSeconds < 3600 ? `${Math.round(sc.uptimeSeconds / 60)} min` : `${Math.round(sc.uptimeSeconds / 3600)} h`}` : '' : admin ? `último aviso ${fecha(sc.lastSeen)}` : ''}</dd>}</div>
          <div><dt>Tareas</dt><dd className="yc-num">{sc ? `${sc.jobs.active} activas · ${sc.jobs.paused} pausadas · ${sc.jobs.failed} con falla` : '—'}</dd></div>
          {admin && <div><dt>Vista en vivo</dt><dd><Badge tone={ve[0]}>{ve[1]}</Badge></dd>{abierta && <dd className="app-muted">{`por ${vivo.por} · desde ${fecha(vivo.desde)}`}</dd>}</div>}
          {admin && salud?.browser && <div><dt>Navegador</dt><dd className="app-muted">{`Playwright ${salud.browser.playwrightVersion} · ${salud.browser.chromiumAvailable ? 'Chromium listo' : 'sin Chromium'}`}</dd></div>}
        </dl>
        {admin && sc?.db === 'error' && <p><Badge tone="bad">Base con error</Badge></p>}
        {e && admin && (!e.llave || !e.token) && <p><Badge tone="warn">Falta configurar</Badge> {`${[!e.llave && 'CREDENTIALS_KEY', !e.token && 'ROBOT_TOKEN'].filter(Boolean).join(' y ')} en el entorno del servidor`}</p>}
        {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Robot</Badge> {msg[1]}</p>}
      </section>
      {admin && <Vivo vivo={vivo} abierta={abierta} enLinea={enLinea} vAct={vAct}
        pasar={(pasos, a) => { if (a === 'tarea') setT({ ...t, pasos }); else setSes({ ...sesion, entrar: pasos }); setMsg(['ok', a === 'tarea' ? 'Pasos copiados a la tarea: revísalos y guarda.' : 'Pasos copiados a «Entrar»: revísalos y guarda.']); }} />}
      <section className="yc-card yc-pad app-sec" aria-labelledby="rb-ta">
        <h2 id="rb-ta" className="app-h3">Tareas</h2>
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
        {admin && (
          <>
            <h3 className="app-h3">{t.id ? `Editar «${t.nombre}»` : 'Nueva tarea'}</h3>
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
          </>
        )}
      </section>
      {admin && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rb-cf">
          <h2 id="rb-cf" className="app-h3">Acceso al sitio</h2>
          <p>Credencial del sitio: {e?.credencial ? <>{`guardada ${fecha(e.credencial.actualizada)} · usuario `}<span className="app-mono">{e.credencial.usuario}</span>{` · por ${e.credencial.por}`}</> : 'sin guardar'}</p>
          <p className="app-muted">Se cifra en el servidor (AES-256-GCM) y solo la descifra el robot. Nadie la puede volver a ver: para cambiarla, escríbela de nuevo.</p>
          <form className="app-wip-filters" onSubmit={guardarCred}>
            <label className="yc-field">Usuario<input className="yc-input" required autoComplete="off" value={cred.usuario} onChange={(x) => setCred({ ...cred, usuario: x.target.value })} /></label>
            <label className="yc-field">Contraseña<input className="yc-input" type="password" required autoComplete="new-password" value={cred.clave} onChange={(x) => setCred({ ...cred, clave: x.target.value })} /></label>
            <Button type="submit">Guardar credencial</Button>
          </form>
          <h3 className="app-h3">Entrar y cerrar sesión</h3>
          <p className="app-muted">Los mismos pasos para todas las tareas y para la vista en vivo con sesión. «Usuario» y «Contraseña» escriben la credencial guardada. «Escribir» guarda su texto sin cifrar: nunca pongas ahí una contraseña.</p>
          <form onSubmit={guardarSes}>
            <Pasos titulo="Entrar" pasos={sesion.entrar} cambiar={(entrar) => setSes({ ...sesion, entrar })} />
            <Pasos titulo="Cerrar sesión" pasos={sesion.salir} cambiar={(salir) => setSes({ ...sesion, salir })} />
            <Button type="submit">Guardar pasos de sesión</Button>
          </form>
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

const ACCIONES: [RobotPasoMapeo['accion'], string][] = [['ir', 'Ir a dirección'], ['clic', 'Clic'], ['escribir', 'Escribir'], ['usuario', 'Usuario'], ['clave', 'Contraseña'], ['tecla', 'Tecla'], ['esperar', 'Esperar'], ['descargar', 'Descargar'], ['subir', 'Subir archivo']];
/** Lista de pasos del mapeo: acción, selector (de la vista en vivo) y valor si la acción lo usa. */
function Pasos({ titulo, pasos, cambiar }: { titulo: string; pasos: RobotPasoMapeo[]; cambiar: (p: RobotPasoMapeo[]) => void }) {
  const set = (i: number, p: Partial<RobotPasoMapeo>) => cambiar(pasos.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <fieldset className="yc-field app-robot-pasos"><legend>{titulo}</legend>
      {pasos.map((p, i) => (
        <div key={i} className="app-robot-paso">
          <span className="app-muted app-mono">{i + 1}</span>
          <select className="yc-input" aria-label="Acción" value={p.accion} onChange={(x) => set(i, { accion: x.target.value as RobotPasoMapeo['accion'] })}>{ACCIONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {!['ir', 'tecla'].includes(p.accion) && <input className="yc-input app-mono" aria-label="Selector" required maxLength={300} placeholder="Selector" value={p.selector} onChange={(x) => set(i, { selector: x.target.value })} />}
          {p.accion === 'tecla' && <select className="yc-input" aria-label="Tecla" required value={p.valor} onChange={(x) => set(i, { valor: x.target.value })}><option value="">Tecla</option>{TECLAS.map((k) => <option key={k}>{k}</option>)}</select>}
          {['ir', 'escribir', 'subir'].includes(p.accion) && <input className="yc-input app-mono" aria-label="Valor" required={p.accion !== 'subir'} maxLength={500} value={p.valor}
            placeholder={p.accion === 'ir' ? 'https://' : p.accion === 'subir' ? 'Archivo (vacío: el más nuevo)' : 'Texto'} onChange={(x) => set(i, { valor: x.target.value })} />}
          <Button variant="quiet" onClick={() => cambiar(pasos.filter((_, j) => j !== i))}>Quitar</Button>
        </div>
      ))}
      <Button variant="quiet" onClick={() => cambiar([...pasos, { accion: 'clic', selector: '', valor: '' }])}>Agregar paso</Button>
    </fieldset>
  );
}

const ACCION = Object.fromEntries(ACCIONES);
/** Vista en vivo: el cuadro que manda el robot; clic, rueda y teclado sobre él se vuelven órdenes. Lo que se hace queda grabado como pasos. */
function Vivo({ vivo, abierta, enLinea, vAct, pasar }: { vivo: RobotVivo | null | undefined; abierta: boolean; enLinea: boolean; vAct: (a: Parameters<typeof vivoAccion>[0]) => unknown; pasar: (p: RobotPasoMapeo[], a: 'tarea' | 'entrar') => void }) {
  const [form, setForm] = useState({ url: '', sesion: true }), [ir, setIr] = useState(''), buf = useRef(''), tm = useRef(0), rueda = useRef(0);
  const orden = (o: RobotOrden) => vAct({ accion: 'orden', orden: o });
  const clic = (ev: MouseEvent<HTMLImageElement>) => { const r = ev.currentTarget.getBoundingClientRect(); orden({ tipo: 'clic', x: (ev.clientX - r.left) * VISTA.width / r.width, y: (ev.clientY - r.top) * VISTA.height / r.height }); };
  const tecla = (ev: KeyboardEvent) => { // las letras se juntan y van en una sola orden; las teclas especiales, solas
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key.length === 1) { buf.current += ev.key; clearTimeout(tm.current); tm.current = window.setTimeout(() => { orden({ tipo: 'texto', texto: buf.current }); buf.current = ''; }, 300); }
    else if (TECLAS.includes(ev.key)) orden({ tipo: 'tecla', tecla: ev.key });
    else return;
    ev.preventDefault();
  };
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => { // rueda: no pasiva para que no se mueva la página del panel; una orden cada 200 ms como mucho
    const el = img.current; if (!el) return;
    const fn = (ev: WheelEvent) => { ev.preventDefault(); if (Date.now() - rueda.current > 200) { rueda.current = Date.now(); orden({ tipo: 'rueda', dy: Math.max(-3000, Math.min(3000, ev.deltaY * 3)) }); } };
    el.addEventListener('wheel', fn, { passive: false }); return () => el.removeEventListener('wheel', fn);
  });
  const abrir = (ev: FormEvent) => { ev.preventDefault(); vAct({ accion: 'abrir', ...form }); };
  const grabados = vivo?.grabados ?? [];
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="rb-v">
      <h2 id="rb-v" className="app-h3">Vista en vivo</h2>
      {!abierta ? (
        <>
          <p className="app-muted">El robot abre la dirección en su navegador y aquí se ve como una pestaña: haz clic, usa la rueda y escribe sobre la imagen. Cada acción se graba como paso para pasarla a una tarea o a «Entrar». Nada de lo que se ve se guarda.</p>
          {!enLinea && <p><Badge tone="warn">Robot desconectado</Badge> La vista abre cuando la laptop vuelva a estar en línea.</p>}
          {vivo?.error && <p><Badge tone="bad">Error</Badge> {vivo.error}</p>}
          <form className="app-wip-filters" onSubmit={abrir}>
            <label className="yc-field app-wip-win">Dirección<input className="yc-input app-mono" required={!form.sesion} maxLength={500} placeholder="https://" value={form.url} onChange={(x) => setForm({ ...form, url: x.target.value })} /></label>
            <label className="yc-field">Con sesión<input type="checkbox" checked={form.sesion} onChange={(x) => setForm({ ...form, sesion: x.target.checked })} /></label>
            <Button type="submit">Abrir</Button>
          </form>
        </>
      ) : (
        <>
          <form className="app-robot-barra" onSubmit={(ev) => { ev.preventDefault(); orden({ tipo: 'ir', url: ir }); }}>
            <input className="yc-input app-mono" aria-label="Dirección" maxLength={500} placeholder={vivo?.pagina || 'https://'} value={ir} onChange={(x) => setIr(x.target.value)} />
            <Button type="submit" variant="secondary">Ir</Button>
            <Button variant="secondary" onClick={() => orden({ tipo: 'cred', campo: 'usuario' })}>Escribir usuario</Button>
            <Button variant="secondary" onClick={() => orden({ tipo: 'cred', campo: 'clave' })}>Escribir contraseña</Button>
            <Button onClick={() => vAct({ accion: 'cerrar' })} disabled={vivo?.cerrar}>Cerrar sesión</Button>
          </form>
          {vivo?.cuadro
            ? <img ref={img} className="app-robot-vivo" tabIndex={0} src={`data:image/jpeg;base64,${vivo.cuadro}`} alt={vivo.titulo || 'Página del sitio'} width={VISTA.width} height={VISTA.height} onClick={clic} onKeyDown={tecla} />
            : <div className="app-robot-vivo app-robot-vacio">{vivo?.cerrar ? 'Cerrando sesión…' : 'Esperando al robot…'}</div>}
          <p className="app-muted">{vivo?.titulo ? `${vivo.titulo} · ` : ''}Clic en la imagen para escribir sobre ella. «Escribir usuario» y «Escribir contraseña» llenan el campo con foco con la credencial guardada.</p>
        </>
      )}
      {grabados.length > 0 && (
        <>
          <h3 className="app-h3">{`Pasos grabados (${grabados.length})`}</h3>
          <ol className="app-robot-grabados">{grabados.map((p, i) => <li key={i}><span>{ACCION[p.accion]}</span> <span className="app-mono app-muted">{p.accion === 'ir' || p.accion === 'tecla' ? p.valor : p.selector}</span>{p.accion === 'escribir' && <span className="app-mono">{` «${p.valor}»`}</span>}</li>)}</ol>
          <p><Button variant="secondary" onClick={() => pasar(grabados, 'tarea')}>Pasar a la tarea</Button> <Button variant="secondary" onClick={() => pasar(grabados, 'entrar')}>Pasar a «Entrar»</Button></p>
        </>
      )}
    </section>
  );
}
