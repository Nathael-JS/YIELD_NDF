import { AREAS } from '../areas.ts';
import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button } from '../components/ui.tsx';
import { avisoAccion, cuentaAccion, DEPTOS, loadAvisos, loadCuentas, type AccionCuenta, type Aviso, type Cuenta } from '../lib/db.ts';
import { shortDate, useApp } from '../store.ts';
import { PageHead } from './Layout.tsx';
import Accesos from './Accesos.tsx';
import Sesiones from './Sesiones.tsx';

/** Contraseña temporal al azar (14 caracteres sin los que se confunden: 0/O, 1/l/I). */
const temporal = () => [...crypto.getRandomValues(new Uint8Array(14))].map((b) => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');

/** Administración de usuarios: crear, activar, editar, restablecer contraseña o MFA y (super administrador) roles y borrado. */
export default function Cuentas() {
  const principal = useApp((s) => s.cuenta.principal), me = useApp((s) => s.user), loc = useApp((s) => s.idioma) === 'en' ? 'en-US' : 'es-MX';
  const [list, setList] = useState<Cuenta[]>();
  const [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const reload = () => loadCuentas().then(setList).catch((e) => setMsg(['bad', e.message]));
  useEffect(() => { reload(); }, []);
  const act = (a: AccionCuenta, ok: string) => cuentaAccion(a).then(() => { setMsg(['ok', ok]); reload(); }).catch((e) => setMsg(['bad', e.message]));

  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), clave = temporal(), usuario = String(f.get('usuario')).trim(), form = e.currentTarget;
    act({ accion: 'crear', usuario, nombre: String(f.get('nombre')), clave, admin: f.get('admin') === 'on' },
      `Cuenta ${usuario} creada. Contraseña temporal (cópiala, no se vuelve a mostrar): ${clave}`).then(() => form.reset());
  };
  const reset = (c: Cuenta) => { const clave = temporal(); act({ accion: 'clave', id: c.id, clave }, `${c.usuario}: nueva contraseña temporal, vence en 1 día (cópiala, no se vuelve a mostrar): ${clave}`); };
  // el administrador la escribe: queda fija (no vence ni pide cambiarla); cierra las sesiones abiertas de esa cuenta
  const fijar = (c: Cuenta) => {
    const clave = prompt(`Nueva contraseña para ${c.usuario} (al menos 12 caracteres). Cierra sus sesiones abiertas.`);
    if (clave == null) return;
    if (clave.length < 12) return setMsg(['bad', 'La contraseña debe tener al menos 12 caracteres']);
    act({ accion: 'clave', id: c.id, clave, fija: true }, `${c.usuario}: contraseña cambiada.`);
  };
  const rename = (c: Cuenta) => { const nombre = prompt(`Nombre para ${c.usuario}`, c.nombre); if (nombre?.trim()) act({ accion: 'editar', id: c.id, nombre }, `${c.usuario}: nombre actualizado.`); };
  const remove = (c: Cuenta) => { if (confirm(`¿Borrar la cuenta ${c.usuario}? No se puede deshacer.`)) act({ accion: 'borrar', id: c.id }, `${c.usuario}: cuenta borrada.`); };

  return (
    <div className="app-ajustes">
      <PageHead title="Cuentas" sub={principal ? 'Super administrador: gestionas usuarios y administradores.' : 'Gestionas los usuarios. Los administradores los gestiona el super administrador.'} />
      {msg && <p className="app-muted app-msg" role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> {msg[1]}</p>}
      <form className="yc-card yc-pad app-form app-form-row" onSubmit={create}>
        <h2 className="app-h3">Nueva cuenta</h2>
        <label className="yc-field">Usuario o correo<input className="yc-input" name="usuario" required minLength={3} maxLength={80} autoComplete="off" /></label>
        <label className="yc-field">Nombre<input className="yc-input" name="nombre" maxLength={80} autoComplete="off" /></label>
        {principal && <label className="app-check"><input type="checkbox" name="admin" /> Administrador</label>}
        <Button variant="primary" type="submit">Crear con contraseña temporal (1 día)</Button>
      </form>
      {list && (
        <div className="yc-table-wrap">
          <table className="yc-table">
            <thead><tr><th>Usuario</th><th>Nombre</th><th>Creada</th><th>Último ingreso</th><th>Estado</th><th>Rol</th><th>Departamento</th><th>Áreas</th><th>Seguridad</th><th>Acciones</th></tr></thead>
            <tbody>
              {list.map((c) => {
                const self = c.nombre === me, locked = self || c.principal || (c.admin && !principal);
                return (
                  <tr key={c.id}>
                    <td className="code">{c.usuario}</td>
                    <td>{c.nombre}</td>
                    <td>{shortDate(new Date(c.creado))}</td>
                    <td>{c.ultimo_ingreso ? new Date(c.ultimo_ingreso).toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short' }) : <span className="app-muted">Nunca</span>}</td>
                    <td><Badge tone={c.activo ? 'ok' : 'warn'}>{c.activo ? 'Activa' : 'Desactivada'}</Badge></td>
                    <td><Badge tone={c.principal ? 'ok' : c.admin ? 'info' : 'neutral'}>{c.principal ? 'Super administrador' : c.admin ? 'Administrador' : 'Usuario'}</Badge></td>
                    <td><select className="yc-input" aria-label={`Departamento de ${c.usuario}`} disabled={locked} value={c.depto ?? ''}
                      onChange={(e) => act({ accion: 'editar', id: c.id, depto: e.target.value || null }, `${c.usuario}: ${e.target.value || 'sin departamento'}.`)}>
                      <option value="">—</option>{DEPTOS.map((d) => <option key={d}>{d}</option>)}</select></td>
                    {/* el administrador usa todas; a los demás se les marcan (el servidor rechaza las rutas de un área sin permiso) */}
                    <td>{c.admin ? <span className="app-muted">Todas</span> : <div className="app-actions">{AREAS.map((a) => (
                      <label key={a.id} className="app-check"><input type="checkbox" disabled={locked} checked={c.areas.includes(a.id)}
                        onChange={(e) => act({ accion: 'editar', id: c.id, areas: e.target.checked ? [...c.areas, a.id] : c.areas.filter((x) => x !== a.id) }, `${c.usuario}: ${e.target.checked ? 'con' : 'sin'} ${a.name}.`)} /> {a.name}</label>
                    ))}</div>}</td>
                    <td><div className="app-actions">
                      <Badge tone={c.mfa ? 'ok' : 'neutral'}>{c.mfa ? 'MFA' : 'Sin MFA'}</Badge>
                      {c.debe_cambiar && (c.clave_vence && Date.parse(c.clave_vence) < Date.now() ? <Badge tone="bad">Temporal vencida</Badge>
                        : <Badge tone="warn">{c.clave_vence ? `Temporal · vence ${shortDate(new Date(c.clave_vence))}` : 'Clave temporal'}</Badge>)}
                      {(c.ml || c.admin) && <Badge tone="info">ML</Badge>}
                    </div></td>
                    <td><div className="app-actions">
                      {locked ? <span className="app-muted">{self ? 'Tu cuenta: en Seguridad' : c.principal ? 'Se cambia desde Render' : 'Solo el super administrador'}</span> : (() => {
                        // un selector en vez de 8 botones; corre con «Aplicar» (las flechas del teclado cambian el valor sin ejecutar nada)
                        const ops: [string, () => unknown][] = [
                          [c.activo ? 'Desactivar' : 'Activar', () => act({ accion: 'editar', id: c.id, activo: !c.activo }, `${c.usuario}: ${c.activo ? 'desactivada' : 'activada'}.`)],
                          ['Editar nombre', () => rename(c)],
                          ['Contraseña temporal', () => reset(c)],
                          ['Cambiar contraseña', () => fijar(c)],
                          ...(!c.admin ? [[c.ml ? 'Quitar ML' : 'Dar ML', () => act({ accion: 'editar', id: c.id, ml: !c.ml }, `${c.usuario}: ${c.ml ? 'sin acceso a ML' : 'con acceso a ML'}.`)] as [string, () => unknown]] : []),
                          ...(c.mfa ? [['Quitar MFA', () => act({ accion: 'mfa', id: c.id }, `${c.usuario}: MFA quitado; lo configura de nuevo al entrar.`)] as [string, () => unknown]] : []),
                          ...(principal ? [[c.admin ? 'Quitar admin' : 'Hacer admin', () => act({ accion: 'editar', id: c.id, admin: !c.admin }, `${c.usuario}: ${c.admin ? 'ya no es administrador' : 'ahora es administrador'}.`)], ['Borrar', () => remove(c)]] as [string, () => unknown][] : []),
                        ];
                        return <form className="yc-row" onSubmit={(e) => { e.preventDefault(); const s = e.currentTarget.elements[0] as HTMLSelectElement; if (s.value) { ops[Number(s.value)][1](); s.value = ''; } }}>
                          <select className="yc-input" aria-label={`Acciones de ${c.usuario}`} defaultValue="">
                            <option value="" disabled>Elegir…</option>{ops.map(([l], i) => <option key={l} value={i}>{l}</option>)}</select>
                          <Button variant="quiet" type="submit">Aplicar</Button></form>;
                      })()}
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Notificaciones />
      <Sesiones />
      <Accesos />
    </div>
  );
}

/** Avisos generales a la campana de todos: cada uno se va solo al terminar su día de salida; «Limpiar» los quita ya. */
function Notificaciones() {
  const [avisos, setAvisos] = useState<Aviso[]>([]), [texto, setTexto] = useState(''), [dia, setDia] = useState(''), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const recargar = () => loadAvisos(true).then((d) => setAvisos(d.avisos.filter((a) => a.tipo === 'aviso')), (e) => setMsg(['bad', e.message]));
  useEffect(() => { recargar(); }, []);
  const hecho = (p: Promise<unknown>, ok: string) => p.then(() => { setMsg(['ok', ok]); recargar(); return true; }, (e) => { setMsg(['bad', e.message]); return false; });
  const enviar = () => hecho(avisoAccion({ accion: 'aviso', texto, para: new Date(`${dia}T23:59:59`).toISOString() }), 'Aviso enviado: la campana de todos ya brilla.').then((bien) => { if (bien) { setTexto(''); setDia(''); } });
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="not-t">
      <h2 id="not-t" className="app-h3">Notificaciones</h2>
      <p className="app-muted">Un aviso para la campana de todos. Se quita solo al terminar su día de salida.</p>
      {msg && <p className="app-muted app-msg" role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> {msg[1]}</p>}
      <div className="yc-row app-acc-form">
        <label className="yc-field app-grow">Aviso<input className="yc-input" value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} /></label>
        <label className="yc-field">Día de salida<input className="yc-input" type="date" value={dia} min={new Date().toLocaleDateString('en-CA')} onChange={(e) => setDia(e.target.value)} /></label>
        <Button variant="primary" disabled={!texto.trim() || !dia} onClick={enviar}>Agregar</Button>
      </div>
      {avisos.map((a) => (
        <p key={a.id} className="app-muted yc-row"><Badge tone="info">Activo</Badge> {a.texto} · <span>Día de salida</span>: {a.para && shortDate(new Date(a.para))}
          <Button variant="quiet" onClick={() => hecho(avisoAccion({ accion: 'cerrar', id: a.id }), 'Aviso quitado.')}>Quitar</Button></p>
      ))}
      <Button onClick={() => { if (confirm('¿Quitar todas las notificaciones de la campana de todos?')) hecho(avisoAccion({ accion: 'limpiarAvisos' }), 'Notificaciones limpiadas.'); }}>Limpiar notificaciones</Button>
    </section>
  );
}
