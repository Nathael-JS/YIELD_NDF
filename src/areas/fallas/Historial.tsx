// Historial de fallas: cada QC guardado en la base, por archivo, con su rango y quién lo subió. Se borra por archivo.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Esqueleto } from '../../components/ui.tsx';
import { borrarReparaciones, loadArchivosFallas } from '../../lib/db.ts';
import { useApp } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';

const n = (x: number) => x.toLocaleString('es-MX');

export default function HistorialFallas() {
  type Archivo = Awaited<ReturnType<typeof loadArchivosFallas>>['archivos'][number];
  const [archivos, setArchivos] = useState<Archivo[]>(), [err, setErr] = useState<string>(), [msg, setMsg] = useState<string>();
  const usuario = useApp((s) => s.cuenta.usuario);
  // contado en la base: antes bajaban todas las filas solo para contarlas por archivo
  const cargar = () => loadArchivosFallas().then((r) => setArchivos(r.archivos), (e) => { setErr(e.message); setArchivos([]); });
  useEffect(() => { cargar(); }, []);
  const borrar = (archivo: string, dueno: string) => confirm(`¿Borrar de la base las fallas de ${archivo}?`)
    && borrarReparaciones(archivo, dueno).then((r) => { setMsg(`${n(r.borradas)} filas borradas de ${archivo}.`); cargar(); }, (e) => setMsg(`No se borró: ${e.message}`));
  return (
    <>
      <PageHead title="Historial · Fallas" sub="Cada QC cargado en esta área queda en la base, sin precios, direcciones, quién reparó, proveedor ni lote. Recargar un archivo reemplaza lo de tu cuenta en su rango de fechas y estaciones." />
      {err && <p className="app-muted" role="status"><Badge tone="warn">Base</Badge> Sin conexión con la base: {err}</p>}
      {msg && <p className="app-muted" role="status">{msg}</p>}
      {!archivos ? <Esqueleto /> : !archivos.length ? <p className="yc-card app-empty">Aún no hay fallas en la base. Carga un QC en <Link to="/fallas/carga">Carga de datos</Link>.</p> : (
        <section className="yc-card yc-pad app-sec" aria-label="Archivos guardados">
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>Archivo</th><th>Desde</th><th>Hasta</th><th className="num">Fallas</th><th className="num">Reparadas</th><th>Cuenta</th><th /></tr></thead>
              <tbody>{archivos.map((a) => (
                <tr key={`${a.dueno}/${a.archivo}`}><td>{a.archivo}</td><td>{a.desde}</td><td>{a.hasta}</td><td className="num">{n(a.filas)}</td><td className="num">{n(a.reparadas)}</td><td>{a.dueno || '—'}</td>
                  <td>{(!usuario || a.dueno === usuario) && <Button variant="quiet" onClick={() => borrar(a.archivo, a.dueno)}>Borrar</Button>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
