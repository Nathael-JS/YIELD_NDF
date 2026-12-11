// Pantalla de piso (en pruebas): /pantalla/<nombre>. Con el enlace (?k=…) entra sin inicio de sesión: el servidor da una sesión de solo
// lectura para esta pantalla y la llave se quita de la barra de direcciones. Cada 15 s pregunta qué mostrar; si cambió (edición,
// «Actualizar» o un WIP nuevo del dueño), vuelve a cargar la vista. Sin menús.
import { Esqueleto } from '../components/ui.tsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiMe, entrarPantalla, loadPantalla, modoPantalla, loadWipCortes, type Pantalla as P } from '../lib/db.ts';
import { setMetas } from '../lib/tcqs.ts';
import { Qr } from '../components/label.tsx';

// con «cuenta», el QR lleva a la misma vista dentro de la app (pide iniciar sesión)
const RUTA = { piso: '/wip/piso', dashboard: '/wip', horas: '/wip/horas', reproducir: '/wip/horas', graficos: '/wip/graficos', comparativas: '/wip/comparativas' };
const guardado = () => { try { return localStorage.getItem('yc-pantalla-qr') !== 'no'; } catch { return true; } };

const VISTAS = {
  piso: lazy(() => import('../areas/wip/Piso.tsx')),
  dashboard: lazy(() => import('../areas/wip/Dashboard.tsx')), horas: lazy(() => import('../areas/wip/Horas.tsx')), reproducir: lazy(() => import('../areas/wip/Horas.tsx')),
  graficos: lazy(() => import('../areas/wip/Graficos.tsx')), comparativas: lazy(() => import('../areas/wip/Comparativas.tsx')),
};

// el celular que entró con el QR (q) lo recuerda en la pestaña: al vencer sus 12 h se le pide escanear de nuevo
const movil = (() => { try { if (new URLSearchParams(location.search).has('q')) sessionStorage.setItem('yc-qr', '1'); return sessionStorage.getItem('yc-qr') === '1'; } catch { return false; } })();

export default function Pantalla() {
  const { nombre = '' } = useParams();
  const [p, setP] = useState<P>(), [fallo, setFallo] = useState<string>(), [vuelta, setVuelta] = useState(0), [hora, setHora] = useState(new Date()), [verQr, setVerQr] = useState(guardado);
  // ?previa (Pantallas → Vista previa): con la sesión de quien la maneja, sin modo TV; antes que el de abajo: ya entra con la cookie de la pantalla
  useEffect(() => { if (new URLSearchParams(location.search).has('previa')) return; modoPantalla(true); return () => modoPantalla(false); }, []);
  useEffect(() => {
    let t = 0, r = 0, vivo = true;
    // si cambió (edición, «Actualizar» o un WIP nuevo), el listado de cortes se vuelve a pedir: no sirve el guardado de 1 min
    // pestaña oculta (celular en la bolsa, TV apagada): no se pide nada hasta que vuelva a verse
    const f = () => document.hidden ? undefined : loadPantalla(nombre).then((x) => { setFallo(undefined); setP((y) => { if (y && y.actualizada === x.actualizada) return y; loadWipCortes.olvidar(); return x; }); }, (e) => setFallo(e.status === 401 ? movil ? 'Tu acceso de 12 h terminó: escanea el QR de la pantalla otra vez.' : 'Esta pantalla necesita su enlace: pídelo a quien la maneja (Pantallas → Crear enlace).' : e.message));
    const sp = new URLSearchParams(location.search), q = sp.get('q'), k = q ?? sp.get('k'); // q: entra un celular con el QR
    // con llave: entrar una vez y quitarla de la barra (no queda a la vista ni en el historial)
    const metas = () => apiMe().then((s) => setMetas(s.metas), () => {}); // meta FPY y mínimo de entradas (las cambia un administrador)
    (k ? entrarPantalla(nombre, k, !!q).then(() => history.replaceState(null, '', `/pantalla/${nombre}`)) : Promise.resolve()).then(metas).then(() => {
      if (!vivo) return;
      f(); t = window.setInterval(f, 15e3); document.addEventListener('visibilitychange', f); r = window.setInterval(() => { if (document.hidden) return; loadWipCortes.olvidar(); metas().then(() => setVuelta((v) => v + 1)); }, 5 * 60e3);
    }, (e) => setFallo(e.message));
    const h = setInterval(() => setHora(new Date()), 30e3);
    return () => { vivo = false; document.removeEventListener('visibilitychange', f); clearInterval(t); clearInterval(r); clearInterval(h); };
  }, [nombre]);
  const Vista = p && VISTAS[p.vista];
  // desde cuándo corre la vista actual: «Repetir la animación» cuenta desde que se envió (no desde cada recarga de 5 min)
  const inicio = p ? Date.parse(p.actualizada) : 0;
  const urlQr = p?.qr === 'enlace' && p.qr_k ? `${location.origin}/pantalla/${nombre}?q=${p.qr_k}` : p?.qr === 'cuenta' ? `${location.origin}${RUTA[p.vista]}` : undefined;
  const alternar = () => { setVerQr(!verQr); try { localStorage.setItem('yc-pantalla-qr', verQr ? 'no' : 'si'); } catch { /* sin almacenamiento: solo en esta visita */ } };
  return (
    <div className="app-pantalla">
      <header className="app-pantalla-top">
        <b className="yc-nav-mark">Line Control</b><span className="app-mono">{nombre}</span>
        <span className="app-mono app-pantalla-hora">{hora.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</span>
      </header>
      <p className="yc-demo-leyenda" role="note">VERSION DEMO DEL SISTEMA "LINE CONTROL", NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.</p>
      {p?.mensaje && <p className="app-pantalla-msg" role="status">{p.mensaje}</p>}
      {fallo && <p className="yc-card app-empty">{fallo}</p>}
      <main className="app-main">
        {Vista ? <Suspense fallback={<Esqueleto />}><Vista key={`${p.actualizada}|${vuelta}`} {...(p.vista === 'reproducir' ? { pantalla: true, ...(p.repetir ? { hasta: inicio + p.repetir * 60e3 } : {}) } : {})} {...(['horas', 'reproducir', 'dashboard', 'graficos'].includes(p.vista) ? { tabla: true } : {})} {...(p.dueno ? { dueno: p.dueno } : {})} {...(p.etapa ? { etapa: p.etapa } : {})} {...(p.vista !== 'comparativas' && p.filtros ? { filtros: p.filtros } : {})} {...(p.vista === 'piso' && p.meta ? { meta: p.meta } : {})} {...(p.vista === 'piso' && p.rango_min && p.rango_max ? { rango: [p.rango_min, p.rango_max] as [number, number] } : {})} /></Suspense>
          : !fallo && <p className="app-muted">Conectando…</p>}
      </main>
      {urlQr && (
        <aside className={`app-pantalla-qr${verQr ? '' : ' is-oculto'}`} aria-label="Ver en el celular">
          {verQr && <><Qr text={urlQr} label="Código QR para ver esta pantalla en el celular" />
            <div><b>Míralo en tu celular</b><span>Escanea con la cámara</span><span>{p?.qr === 'cuenta' ? 'Inicia sesión con tu cuenta' : 'Solo lectura · 12 h'}</span></div></>}
          <button type="button" className="yc-btn yc-btn-quiet" aria-expanded={verQr} onClick={alternar}>{verQr ? 'Ocultar QR' : 'Ver QR'}</button>
        </aside>
      )}
    </div>
  );
}
