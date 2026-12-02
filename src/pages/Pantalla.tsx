// Pantalla de piso (en pruebas): /pantalla/<nombre>, abierta en una TV con una cuenta. Cada 15 s pregunta al servidor qué mostrar
// (lo elige un administrador en «Pantallas») y avisa que sigue en línea; cada 5 min vuelve a cargar los datos. Sin menús.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { loadPantalla, type Pantalla as P } from '../lib/db.ts';
import { useApp } from '../store.ts';

const VISTAS = {
  dashboard: lazy(() => import('../areas/wip/Dashboard.tsx')), horas: lazy(() => import('../areas/wip/Horas.tsx')), reproducir: lazy(() => import('../areas/wip/Horas.tsx')),
  graficos: lazy(() => import('../areas/wip/Graficos.tsx')), comparativas: lazy(() => import('../areas/wip/Comparativas.tsx')),
};

export default function Pantalla() {
  const { nombre = '' } = useParams(), user = useApp((s) => s.user);
  const [p, setP] = useState<P>(), [fallo, setFallo] = useState<string>(), [vuelta, setVuelta] = useState(0), [hora, setHora] = useState(new Date());
  useEffect(() => {
    if (!user) return;
    const f = () => loadPantalla(nombre).then((x) => { setFallo(undefined); setP((y) => (y && y.actualizada === x.actualizada ? y : x)); }, (e) => setFallo(e.message));
    f(); const t = setInterval(f, 15e3), r = setInterval(() => setVuelta((v) => v + 1), 5 * 60e3), h = setInterval(() => setHora(new Date()), 30e3);
    return () => { clearInterval(t); clearInterval(r); clearInterval(h); };
  }, [nombre, user]);
  if (!user) return <Navigate to="/login" replace />;
  const Vista = p && VISTAS[p.vista];
  return (
    <div className="app-pantalla">
      <header className="app-pantalla-top">
        <b className="yc-nav-mark">Yield Control</b><span className="app-mono">{nombre}</span>
        <span className="app-mono app-pantalla-hora">{hora.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</span>
      </header>
      <p className="yc-demo-leyenda" role="note">VERSION DEMO DEL SISTEMA "LINE CONTROL", NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.</p>
      {p?.mensaje && <p className="app-pantalla-msg" role="status">{p.mensaje}</p>}
      {fallo && <p className="app-empty">Sin conexión con el servidor ({fallo}). Se vuelve a intentar sola.</p>}
      <main className="app-main">
        {Vista ? <Suspense fallback={<p className="app-muted">Cargando…</p>}><Vista key={`${p.vista}|${p.dueno}|${vuelta}`} {...(p.vista === 'reproducir' ? { pantalla: true } : {})} {...(p.dueno ? { dueno: p.dueno } : {})} /></Suspense>
          : !fallo && <p className="app-muted">Esperando instrucciones del administrador…</p>}
      </main>
    </div>
  );
}
