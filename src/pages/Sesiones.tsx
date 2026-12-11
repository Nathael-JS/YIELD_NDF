// Sesiones activas: desde dónde (IP), con qué navegador y cuándo se usó por última vez cada sesión. Cada quien ve y cierra las suyas
// (Seguridad); el administrador, todas (Cuentas). Cerrar una sesión la invalida al instante: la siguiente petición de ese equipo vuelve al login.
import { useEffect, useState } from 'react';
import { Badge, Button } from '../components/ui.tsx';
import { loadSesiones, sesionAccion, type SesionActiva } from '../lib/db.ts';
import { useApp } from '../store.ts';

/** «Chrome en Windows» a partir del user-agent (lo suficiente para reconocer el equipo). */
const navegador = (a: string | null) => {
  if (!a) return '—';
  const n = /Edg\//.test(a) ? 'Edge' : /OPR\//.test(a) ? 'Opera' : /Chrome\//.test(a) ? 'Chrome' : /Firefox\//.test(a) ? 'Firefox' : /Safari\//.test(a) ? 'Safari' : 'Otro';
  const so = /Windows/.test(a) ? 'Windows' : /Android/.test(a) ? 'Android' : /iPhone|iPad/.test(a) ? 'iOS' : /Mac OS/.test(a) ? 'macOS' : /Linux/.test(a) ? 'Linux' : '';
  return so ? `${n} en ${so}` : n;
};
const hace = (s: string) => { const m = Math.round((Date.now() - Date.parse(s)) / 6e4); return m < 2 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };

export default function Sesiones() {
  const admin = useApp((s) => s.admin);
  const [xs, setXs] = useState<SesionActiva[]>(), [todas, setTodas] = useState(false), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const recargar = () => loadSesiones().then(setXs, (e) => setMsg(['bad', e.message]));
  useEffect(() => { const f = () => document.hidden || recargar(); recargar(); const t = setInterval(f, 60e3); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, []); // pestaña oculta: no pregunta; al volver, al día
  const act = (a: Parameters<typeof sesionAccion>[0], ok: string) => sesionAccion(a).then(() => { setMsg(['ok', ok]); recargar(); }, (e) => setMsg(['bad', e.message]));
  const otras = xs?.filter((x) => !x.actual && (!admin || x.usuario === xs.find((y) => y.actual)?.usuario)).length ?? 0;
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="ses-t">
      <h2 id="ses-t" className="app-h3">{admin ? 'Sesiones activas (todas las cuentas)' : 'Tus sesiones'}</h2>
      <p className="app-muted">Cada equipo o navegador donde se entró. Cerrar una la desconecta al instante; las pestañas del mismo navegador comparten sesión y se cierran juntas.</p>
      {xs && (
        <div className="yc-table-wrap">
          <table className="yc-table">
            <thead><tr>{admin && <th>Cuenta</th>}<th>Navegador</th><th>IP</th><th>Última actividad</th><th>Entró</th><th /></tr></thead>
            <tbody>{(todas ? xs : [...xs].sort((a, b) => +b.actual - +a.actual).slice(0, 5)).map((x) => (
              <tr key={x.sid}>
                {admin && <td>{x.nombre} <span className="app-muted app-mono">{x.usuario}</span></td>}
                <td>{navegador(x.agente)} {x.actual && <Badge tone="info">Esta</Badge>}{x.pantalla && <Badge tone="neutral">Pantalla {x.pantalla}</Badge>}</td>
                <td className="app-mono">{x.ip ?? '—'}</td>
                <td>{hace(x.ultimo)}</td>
                <td className="app-muted">{new Date(x.creada).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td>{!x.actual && <Button variant="quiet" onClick={() => act({ accion: 'cerrar', sid: x.sid }, `Sesión de ${navegador(x.agente)} cerrada.`)}>Cerrar</Button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!todas && xs && xs.length > 5 && <p className="app-muted">y {xs.length - 5} sesiones más · <Button variant="quiet" onClick={() => setTodas(true)}>Ver todas</Button></p>}
      {otras > 0 && <Button onClick={() => act({ accion: 'cerrarOtras' }, 'Se cerraron tus otras sesiones.')}>Cerrar mis otras sesiones ({otras})</Button>}
      {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Sesiones</Badge> {msg[1]}</p>}
    </section>
  );
}
