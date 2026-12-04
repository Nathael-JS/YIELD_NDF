// Pantalla de piso (en pruebas): /pantalla/<nombre>. Con el enlace (?k=…) entra sin inicio de sesión: el servidor da una sesión de solo
// lectura para esta pantalla y la llave se quita de la barra de direcciones. Cada 15 s pregunta qué mostrar; si cambió (edición,
// «Actualizar» o un WIP nuevo del dueño), vuelve a cargar la vista. Sin menús.
import { Esqueleto } from '../components/ui.tsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiMe, entrarPantalla, loadPantalla, modoPantalla, loadWipCortes, type Pantalla as P } from '../lib/db.ts';
import { setMetas } from '../lib/tcqs.ts';

const VISTAS = {
  piso: lazy(() => import('../areas/wip/Piso.tsx')),
  dashboard: lazy(() => import('../areas/wip/Dashboard.tsx')), horas: lazy(() => import('../areas/wip/Horas.tsx')), reproducir: lazy(() => import('../areas/wip/Horas.tsx')),
  graficos: lazy(() => import('../areas/wip/Graficos.tsx')), comparativas: lazy(() => import('../areas/wip/Comparativas.tsx')),
};

export default function Pantalla() {
  const { nombre = '' } = useParams();
  const [p, setP] = useState<P>(), [fallo, setFallo] = useState<string>(), [vuelta, setVuelta] = useState(0), [hora, setHora] = useState(new Date());
  useEffect(() => { modoPantalla(true); return () => modoPantalla(false); }, []); // antes que el de abajo: ya entra con la cookie de la pantalla
  useEffect(() => {
    let t = 0, r = 0, vivo = true;
    // si cambió (edición, «Actualizar» o un WIP nuevo), el listado de cortes se vuelve a pedir: no sirve el guardado de 1 min
    const f = () => loadPantalla(nombre).then((x) => { setFallo(undefined); setP((y) => { if (y && y.actualizada === x.actualizada) return y; loadWipCortes.olvidar(); return x; }); }, (e) => setFallo(e.status === 401 ? 'Esta pantalla necesita su enlace: pídelo a quien la maneja (Pantallas → Crear enlace).' : e.message));
    const k = new URLSearchParams(location.search).get('k');
    // con llave: entrar una vez y quitarla de la barra (no queda a la vista ni en el historial)
    const metas = () => apiMe().then((s) => setMetas(s.metas), () => {}); // meta FPY y mínimo de entradas (las cambia un administrador)
    (k ? entrarPantalla(nombre, k).then(() => history.replaceState(null, '', `/pantalla/${nombre}`)) : Promise.resolve()).then(metas).then(() => {
      if (!vivo) return;
      f(); t = window.setInterval(f, 15e3); r = window.setInterval(() => { loadWipCortes.olvidar(); metas().then(() => setVuelta((v) => v + 1)); }, 5 * 60e3);
    }, (e) => setFallo(e.message));
    const h = setInterval(() => setHora(new Date()), 30e3);
    return () => { vivo = false; clearInterval(t); clearInterval(r); clearInterval(h); };
  }, [nombre]);
  const Vista = p && VISTAS[p.vista];
  return (
    <div className="app-pantalla">
      <header className="app-pantalla-top">
        <b className="yc-nav-mark">Yield Control</b><span className="app-mono">{nombre}</span>
        <span className="app-mono app-pantalla-hora">{hora.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</span>
      </header>
      <p className="yc-demo-leyenda" role="note">VERSION DEMO DEL SISTEMA "LINE CONTROL", NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.</p>
      {p?.mensaje && <p className="app-pantalla-msg" role="status">{p.mensaje}</p>}
      {fallo && <p className="yc-card app-empty">{fallo}</p>}
      <main className="app-main">
        {Vista ? <Suspense fallback={<Esqueleto />}><Vista key={`${p.actualizada}|${vuelta}`} {...(p.vista === 'reproducir' ? { pantalla: true } : {})} {...(p.dueno ? { dueno: p.dueno } : {})} {...(p.etapa ? { etapa: p.etapa } : {})} {...(p.vista === 'piso' && p.filtros ? { filtros: p.filtros } : {})} {...(p.vista === 'piso' && p.meta ? { meta: p.meta } : {})} /></Suspense>
          : !fallo && <p className="app-muted">Conectando…</p>}
      </main>
    </div>
  );
}
