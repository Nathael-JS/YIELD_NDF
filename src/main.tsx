import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './styles/tokens.css';
import './styles/yc.css';
import './styles/app.css';
// fondo sólido (0.86) desde el arranque, también en el login; Layout lo cambia desde el menú de cuenta
try { if (localStorage.getItem('yc-fondo') === 'solido') document.documentElement.dataset.fondo = 'solido'; } catch { /* sin almacenamiento */ }
const Inicio = lazy(() => import('./areas/yield/Inicio.tsx'));
import Areas from './pages/Areas.tsx';
import Layout from './pages/Layout.tsx';
import Login from './pages/Login.tsx';
import Seguridad from './pages/Seguridad.tsx'; // ya va en el paquete principal: Layout la muestra si falta el MFA
import { useApp } from './store.ts';
import { traducirPagina } from './lib/i18n.ts';
// el resto de las páginas se descarga al visitarlas: la app abre más rápido
const Yield = lazy(() => import('./areas/yield/Yield.tsx'));
const Wip = lazy(() => import('./areas/wip/Wip.tsx'));
const Descargas = lazy(() => import('./pages/Descargas.tsx'));
const Pallets = lazy(() => import('./areas/pallets/Pallets.tsx'));
const Etiquetas = lazy(() => import('./areas/pallets/Etiquetas.tsx'));
const Conexion = lazy(() => import('./areas/pallets/Conexion.tsx'));
const HistorialPallets = lazy(() => import('./areas/pallets/Historial.tsx'));
const Tabla = lazy(() => import('./areas/pallets/Tabla.tsx'));
const HistorialWip = lazy(() => import('./areas/wip/Historial.tsx'));
const DashboardWip = lazy(() => import('./areas/wip/Dashboard.tsx'));
const HistoricoWip = lazy(() => import('./areas/wip/Historico.tsx'));
const HorasWip = lazy(() => import('./areas/wip/Horas.tsx'));
const GraficosWip = lazy(() => import('./areas/wip/Graficos.tsx'));
const ComparativasWip = lazy(() => import('./areas/wip/Comparativas.tsx'));
const Validacion = lazy(() => import('./pages/Validacion.tsx'));
const Ndf = lazy(() => import('./areas/yield/Ndf.tsx'));
const Historial = lazy(() => import('./areas/yield/Historial.tsx'));
const Graficos = lazy(() => import('./areas/yield/Graficos.tsx'));
const Cuentas = lazy(() => import('./pages/Cuentas.tsx'));
const Comentarios = lazy(() => import('./pages/Comentarios.tsx'));
const Pantallas = lazy(() => import('./pages/Pantallas.tsx'));
const Pantalla = lazy(() => import('./pages/Pantalla.tsx'));
const Comparativas = lazy(() => import('./areas/yield/Comparativas.tsx'));
const Carga = lazy(() => import('./pages/Carga.tsx'));
const Base = lazy(() => import('./pages/Base.tsx'));
const Ml = lazy(() => import('./pages/Ml.tsx'));

const viejas: [string, string][] = [['/carga', '/yield/carga'], ['/validacion', '/yield/validacion'], ['/graficos', '/yield/graficos'], ['/comparativas', '/yield/comparativas'],
  ['/ndf', '/yield/ndf'], ['/historial', '/yield/historial'], ['/descargas', '/yield/descargas']];

const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  { path: '/pantalla/:nombre', element: <Suspense fallback={null}><Pantalla /></Suspense> },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Areas /> },
      // YIELD
      { path: '/yield', element: <Inicio /> },
      { path: '/yield/estaciones', element: <Yield /> },
      { path: '/yield/graficos', element: <Graficos /> },
      { path: '/yield/comparativas', element: <Comparativas /> },
      { path: '/yield/ndf', element: <Ndf /> },
      { path: '/yield/historial', element: <Historial /> },
      // WIP
      { path: '/wip', element: <DashboardWip /> },
      { path: '/wip/piezas', element: <Wip /> },
      { path: '/wip/historico', element: <HistoricoWip /> },
      { path: '/wip/horas', element: <HorasWip /> },
      { path: '/wip/graficos', element: <GraficosWip /> },
      { path: '/wip/comparativas', element: <ComparativasWip /> },
      { path: '/wip/historial', element: <HistorialWip /> },
      // PALLETS
      { path: '/pallets', element: <Pallets /> },
      { path: '/pallets/etiquetas', element: <Etiquetas /> },
      { path: '/pallets/wip', element: <Conexion /> },
      { path: '/pallets/tabla', element: <Tabla /> },
      { path: '/pallets/historial', element: <HistorialPallets /> },
      // compartidas: cada una muestra lo de su área
      ...['yield', 'wip', 'pallets'].flatMap((a) => [
        { path: `/${a}/carga`, element: <Carga /> }, { path: `/${a}/validacion`, element: <Validacion /> }, { path: `/${a}/descargas`, element: <Descargas /> },
      ]),
      { path: '/cuentas', element: <Cuentas /> },
      { path: '/base', element: <Base /> },
      { path: '/seguridad', element: <Seguridad /> },
      { path: '/comentarios', element: <Comentarios /> },
      { path: '/pantallas', element: <Pantallas /> },
      { path: '/ml', element: <Ml /> },
      // direcciones anteriores a las áreas
      ...viejas.map(([from, to]) => ({ path: from, element: <Navigate to={to} replace /> })),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

// el inglés se aplica a toda la página (también login y pantallas de piso) y sigue al selector ES/EN
traducirPagina(useApp.getState().idioma);
useApp.subscribe((s) => traducirPagina(s.idioma));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
