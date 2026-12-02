// Pantallas de piso (administrador, en pruebas): qué muestra cada una, de qué usuario y con qué mensaje. Los cambios llegan a la
// pantalla en menos de 15 s. Una pantalla aparece aquí la primera vez que se abre /pantalla/<nombre>.
import { useEffect, useState } from 'react';
import { Badge, Button, Select } from '../components/ui.tsx';
import { loadPantallas, loadWipCortes, pantallaAccion, type Pantalla, type VistaPantalla } from '../lib/db.ts';
import { PageHead } from './Layout.tsx';

const VISTAS: { value: VistaPantalla; label: string }[] = [{ value: 'dashboard', label: 'Dashboard' }, { value: 'horas', label: 'Hora por hora' },
  { value: 'reproducir', label: 'Hora por hora · reproducir en bucle' }, { value: 'graficos', label: 'Gráficos (carrusel)' }, { value: 'comparativas', label: 'Comparativas' }];

function Fila({ p, duenos, listo }: { p: Pantalla; duenos: { value: string; label: string }[]; listo: (msg: string) => void }) {
  const [vista, setVista] = useState(p.vista), [dueno, setDueno] = useState(p.dueno ?? ''), [mensaje, setMensaje] = useState(p.mensaje);
  return (
    <li className="yc-card yc-pad app-pnt">
      <header className="yc-row">
        <b className="app-mono">{p.nombre}</b>
        <Badge tone={p.en_linea ? 'ok' : 'neutral'}>{p.en_linea ? 'En línea' : p.visto ? `Vista ${new Date(p.visto).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}` : 'Sin abrir'}</Badge>
        <a className="yc-btn yc-btn-quiet" href={`/pantalla/${p.nombre}`} target="_blank" rel="noreferrer">Abrir</a>
      </header>
      <div className="app-wip-filters">
        <Select label="Muestra" value={vista} onChange={(v) => setVista(v as VistaPantalla)} options={VISTAS} />
        <Select label="Datos de" value={dueno} onChange={setDueno} options={[{ value: '', label: 'La cuenta de la pantalla' }, ...duenos]} />
        <label className="yc-field app-grow">Mensaje en la pantalla<input className="yc-input" value={mensaje} maxLength={300} onChange={(e) => setMensaje(e.target.value)} placeholder="Opcional: «Junta de turno 15:00»" /></label>
      </div>
      <div className="yc-row">
        <Button variant="primary" onClick={() => pantallaAccion({ nombre: p.nombre, vista, dueno, mensaje }).then(() => listo(`«${p.nombre}» cambia en menos de 15 s.`), (e) => listo(e.message))}>Enviar a la pantalla</Button>
        <Button variant="quiet" onClick={() => confirm(`¿Quitar «${p.nombre}»?`) && pantallaAccion({ accion: 'quitar', nombre: p.nombre }).then(() => listo('Pantalla quitada.'), (e) => listo(e.message))}>Quitar</Button>
      </div>
    </li>
  );
}

export default function Pantallas() {
  const [xs, setXs] = useState<Pantalla[]>(), [duenos, setDuenos] = useState<{ value: string; label: string }[]>([]), [msg, setMsg] = useState<string>(), [nuevo, setNuevo] = useState('');
  const recargar = () => loadPantallas().then(setXs, (e) => setMsg(e.message));
  useEffect(() => {
    recargar(); const t = setInterval(recargar, 20e3);
    loadWipCortes().then((cs) => setDuenos([...new Map(cs.map((c) => [c.dueno, c.usuario])).entries()].filter(([v]) => v).map(([value, nombre]) => ({ value, label: `${nombre} (${value})` }))), () => {});
    return () => clearInterval(t);
  }, []);
  const listo = (m: string) => { setMsg(m); recargar(); };
  return (
    <>
      <PageHead title="Pantallas de piso" sub="En pruebas. Abre en la TV /pantalla/<nombre> con una cuenta (puede ser una solo para pantallas) y elige aquí qué muestra." />
      <section className="yc-card yc-pad app-sec">
        <div className="yc-row app-acc-form">
          <label className="yc-field">Nueva pantalla<input className="yc-input" value={nuevo} onChange={(e) => setNuevo(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} placeholder="linea-1" maxLength={60} /></label>
          <Button disabled={!nuevo} onClick={() => pantallaAccion({ nombre: nuevo, vista: 'dashboard', mensaje: '' }).then(() => { setNuevo(''); listo(`«${nuevo}» creada: ábrela en la TV en /pantalla/${nuevo}.`); }, (e) => setMsg(e.message))}>Crear</Button>
        </div>
        {msg && <p className="app-muted" role="status">{msg}</p>}
      </section>
      {xs && !xs.length && <p className="yc-card app-empty">Aún no hay pantallas. Crea una o abre /pantalla/&lt;nombre&gt; en la TV.</p>}
      <ul className="app-pnt-list">{xs?.map((p) => <Fila key={`${p.nombre}|${p.actualizada}`} p={p} duenos={duenos} listo={listo} />)}</ul>
    </>
  );
}
