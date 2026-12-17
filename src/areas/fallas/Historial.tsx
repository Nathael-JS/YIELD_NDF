// Historial de fallas: cada QC guardado en la base, por archivo, con su rango y quién lo subió. Se borra por archivo.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Esqueleto } from '../../components/ui.tsx';
import { borrarReparaciones, loadReparaciones } from '../../lib/db.ts';
import { useApp } from '../../store.ts';
import { PageHead } from '../../pages/Layout.tsx';

const n = (x: number) => x.toLocaleString('es-MX');

export default function HistorialFallas() {
  type Fila = { archivo: string; dueno: string; fecha: string; reparada: boolean };
  const [filas, setFilas] = useState<Fila[]>(), [err, setErr] = useState<string>(), [msg, setMsg] = useState<string>();
  const usuario = useApp((s) => s.cuenta.usuario);
  const cargar = () => loadReparaciones().then((r) => setFilas(r.filas.map((x) => ({ archivo: x.archivo, dueno: x.dueno, fecha: x.prueba.slice(0, 10), reparada: !!x.reparada }))),
    (e) => { setErr(e.message); setFilas([]); });
  useEffect(() => { cargar(); }, []);
  const grupos = new Map<string, Fila[]>();
  for (const f of filas ?? []) { const k = `${f.dueno}\u0000${f.archivo}`; grupos.set(k, [...(grupos.get(k) ?? []), f]); }
  const archivos = [...grupos.values()].map((xs) => {
    const fechas = xs.map((x) => x.fecha).sort();
    return { archivo: xs[0].archivo, dueno: xs[0].dueno, filas: xs.length, fallas: xs.filter((x) => x.reparada).length, desde: fechas[0], hasta: fechas.at(-1)! };
  }).sort((a, b) => (a.hasta < b.hasta ? 1 : -1));
  const borrar = (archivo: string, dueno: string) => confirm(`¿Borrar de la base las fallas de ${archivo}?`)
    && borrarReparaciones(archivo, dueno).then((r) => { setMsg(`${n(r.borradas)} filas borradas de ${archivo}.`); cargar(); }, (e) => setMsg(`No se borró: ${e.message}`));
  return (
    <>
      <PageHead title="Historial · Fallas" sub="Cada QC cargado en esta área queda en la base, sin precios, direcciones, quién reparó, proveedor ni lote. Recargar un archivo reemplaza lo de tu cuenta en su rango de fechas y estaciones." />
      {err && <p className="app-muted" role="status"><Badge tone="warn">Base</Badge> Sin conexión con la base: {err}</p>}
      {msg && <p className="app-muted" role="status">{msg}</p>}
      {!filas ? <Esqueleto /> : !archivos.length ? <p className="yc-card app-empty">Aún no hay fallas en la base. Carga un QC en <Link to="/fallas/carga">Carga de datos</Link>.</p> : (
        <section className="yc-card yc-pad app-sec" aria-label="Archivos guardados">
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th>Archivo</th><th>Desde</th><th>Hasta</th><th className="yc-num">Fallas</th><th className="yc-num">Reparadas</th><th>Cuenta</th><th /></tr></thead>
              <tbody>{archivos.map((a) => (
                <tr key={`${a.dueno}/${a.archivo}`}><td>{a.archivo}</td><td>{a.desde}</td><td>{a.hasta}</td><td className="yc-num">{n(a.filas)}</td><td className="yc-num">{n(a.fallas)}</td><td>{a.dueno || '—'}</td>
                  <td>{(!usuario || a.dueno === usuario) && <Button variant="quiet" onClick={() => borrar(a.archivo, a.dueno)}>Borrar</Button>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
