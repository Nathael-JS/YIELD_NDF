// Acceso compartido: cada usuario ve solo lo que cargó (WIP y Yield) y lo que un administrador le compartió.
// El usuario pide ver lo de otro; el administrador da o quita. Va en Seguridad (pedir) y en Cuentas (administrar).
import { useEffect, useState } from 'react';
import { Badge, Button, Select } from '../components/ui.tsx';
import { accesoAccion, loadAccesos, type Acceso } from '../lib/db.ts';
import { useApp } from '../store.ts';

export default function Accesos() {
  const admin = useApp((s) => s.admin);
  const [d, setD] = useState<{ accesos: Acceso[]; usuarios: { usuario: string; nombre: string }[] }>(), [msg, setMsg] = useState<[ 'ok' | 'bad', string]>();
  const [dueno, setDueno] = useState(''), [lector, setLector] = useState('');
  const recargar = () => loadAccesos().then(setD, (e) => setMsg(['bad', e.message]));
  useEffect(() => { recargar(); }, []);
  const nombre = (u: string) => d?.usuarios.find((x) => x.usuario === u)?.nombre ?? u;
  const act = (a: Parameters<typeof accesoAccion>[0], ok: string) => accesoAccion(a).then(() => { setMsg(['ok', ok]); recargar(); }, (e) => setMsg(['bad', e.message]));
  const opciones = [{ value: '', label: 'Elige una cuenta' }, ...(d?.usuarios ?? []).map((u) => ({ value: u.usuario, label: `${u.nombre} (${u.usuario})` }))];
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="acc-t">
      <h2 id="acc-t" className="app-h3">Acceso compartido</h2>
      <p className="app-muted">Cada quien ve solo los WIP y el Yield que cargó. {admin ? 'Como administrador ves todo; aquí das o quitas acceso entre cuentas.' : 'Para ver lo de otra cuenta, pídelo: un administrador lo aprueba.'}</p>
      <div className="yc-row app-acc-form">
        {admin ? <Select label="Ver los archivos de" value={dueno} onChange={setDueno} options={opciones} />
          : <label className="yc-field">Usuario de la otra cuenta<input className="yc-input" value={dueno} onChange={(e) => setDueno(e.target.value)} placeholder="ID de empleado o correo" autoCapitalize="none" autoComplete="off" spellCheck={false} /></label>}
        {admin && <Select label="Quién los verá" value={lector} onChange={setLector} options={opciones} />}
        <Button variant="primary" disabled={!dueno.trim() || (admin && !lector)} onClick={() => (admin ? act({ accion: 'dar', dueno, lector }, `${nombre(lector)} ya ve los archivos de ${nombre(dueno)}.`) : act({ accion: 'pedir', dueno: dueno.trim().toLowerCase() }, 'Pedido enviado: un administrador lo revisa. Si no llega, revisa que el usuario esté bien escrito.'))}>
          {admin ? 'Dar acceso' : 'Pedir acceso'}</Button>
      </div>
      {d && d.accesos.length > 0 && (
        <div className="yc-table-wrap">
          <table className="yc-table">
            <thead><tr><th>Quién ve</th><th>Los archivos de</th><th>Estado</th><th /></tr></thead>
            <tbody>{d.accesos.map((a) => (
              <tr key={a.dueno + a.lector}><td>{nombre(a.lector)}</td><td>{nombre(a.dueno)}</td>
                <td><Badge tone={a.estado === 'dado' ? 'ok' : 'warn'}>{a.estado === 'dado' ? 'Con acceso' : 'Pedido'}</Badge></td>
                <td><span className="yc-row">
                  {admin && a.estado === 'pedido' && <Button variant="quiet" onClick={() => act({ accion: 'dar', dueno: a.dueno, lector: a.lector }, 'Acceso dado.')}>Aprobar</Button>}
                  <Button variant="quiet" onClick={() => act({ accion: 'quitar', dueno: a.dueno, lector: a.lector }, 'Acceso quitado.')}>{a.estado === 'pedido' && !admin ? 'Cancelar' : 'Quitar'}</Button>
                </span></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Acceso</Badge> {msg[1]}</p>}
    </section>
  );
}
