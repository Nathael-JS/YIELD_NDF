import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadWipCortes, type WipCorte } from '../../lib/db.ts';
import { useApp } from '../../store.ts';

/** Los últimos WIP que guardó la cuenta, en un popover nativo (Esc y clic afuera lo cierran). Los demás reportes no guardan cargas anteriores. */
export function HistorialArchivo() {
  const id = useId(), usuario = useApp((s) => s.cuenta.usuario), [cs, setCs] = useState<WipCorte[] | string>();
  return (
    <>
      <button type="button" className="yc-btn yc-btn-quiet" popoverTarget={id}>Historial</button>
      <div id={id} popover="auto" className="app-pop" role="dialog" aria-label="Últimos WIP guardados" onToggle={(e) => { if (e.newState === 'open') loadWipCortes().then((x) => setCs(x.filter((c) => c.dueno === usuario).slice(0, 6)), (e2) => setCs(`Sin conexión con la base: ${e2.message}`)); }}>
        <b>Últimos WIP guardados</b>
        {!cs ? <p className="app-muted">Cargando…</p> : typeof cs === 'string' ? <p className="app-muted">{cs}</p> : !cs.length ? <p className="app-muted">Todavía no hay ninguno.</p>
          : <ul>{cs.map((c) => <li key={c.id}><span className="app-mono" translate="no">{c.archivo}</span><small>{`${c.corte.slice(0, 16)} · ${c.piezas.toLocaleString('es-MX')} piezas en proceso`}</small></li>)}</ul>}
        <Link to="/wip/historial">Ver todo el historial</Link>
      </div>
    </>
  );
}
