// Cierre de sesión tras 45 min sin usar la app (clic, tecla, scroll o mover el ratón en cualquier pestaña).
// La última actividad va en localStorage para que todas las pestañas cuenten igual; al cerrar, logout() avisa a las demás.
import { useEffect, useState } from 'react';
import { marcarActividad, useApp } from '../store.ts';

const INACTIVO = 45 * 60e3, AVISO = 60e3;
const leer = () => { try { return Number(localStorage.getItem('yc-actividad')) || 0; } catch { return 0; } };

/** `tv`: Piso abierto; cuenta como actividad, para que al salir de él no se cierre la sesión de golpe. */
export default function Inactividad({ tv = false }: { tv?: boolean }) {
  const logout = useApp((s) => s.logout);
  const [queda, setQueda] = useState<number>();
  useEffect(() => {
    if (!leer()) marcarActividad(); // sesiones de antes de 2.7 (sin marca): cuentan desde ahora
    let ultimo = leer(), escrito = 0;
    const marca = () => { ultimo = Date.now(); if (ultimo - escrito > 15e3) { escrito = ultimo; marcarActividad(); } }; // escribe cada 15 s como mucho
    const revisa = () => {
      if (tv) { marcarActividad(); setQueda(undefined); return; }
      const r = INACTIVO - (Date.now() - Math.max(ultimo, leer()));
      if (r <= 0) logout(); else setQueda(r <= AVISO ? r : undefined);
    };
    revisa(); // al abrir la app después de 45 min sin uso, sale de una vez
    const evs = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll'] as const;
    evs.forEach((e) => addEventListener(e, marca, { passive: true, capture: true }));
    const id = setInterval(revisa, 1000);
    return () => { evs.forEach((e) => removeEventListener(e, marca, { capture: true })); clearInterval(id); };
  }, [logout, tv]);
  if (queda === undefined) return null;
  return (
    <div className="yc-card app-recordatorio is-sesion" role="alert">
      <b>{`Tu sesión se cierra en ${Math.ceil(queda / 1000)} s`}</b>
      <span className="app-muted">Por seguridad, la sesión se cierra tras 45 min sin usar la app.</span>
      <span className="yc-row"><button type="button" className="yc-btn yc-btn-primary" onClick={() => { marcarActividad(); setQueda(undefined); }}>Seguir aquí</button></span>
    </div>
  );
}
