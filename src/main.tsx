import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './styles/tokens.css';
import './styles/yc.css';
import './styles/app.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './design-system/tailwind.css'; // después de app.css: sus clases ganan a igual peso
// el tema elegido, desde el arranque (también en el login)
try { const t = localStorage.getItem('yc-tema'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch { /* sin almacenamiento */ }
import Areas from './pages/Areas.tsx';
import { Raiz } from './design-system/fondo.tsx';
import Layout from './pages/Layout.tsx';
import Login from './pages/Login.tsx';
import Seguridad from './pages/Seguridad.tsx'; // ya va en el paquete principal: Layout la muestra si falta el MFA
import { useApp } from './store.ts';
import { traducirPagina } from './lib/i18n.ts';
// el resto de las páginas se descarga al visitarlas: la app abre más rápido
const Yield = lazy(() => import('./areas/yield/Yield.tsx'));
const Wip = lazy(() => import('./areas/wip/Wip.tsx'));
const Descargas = lazy(() => import('./pages/Descargas.tsx'));
const PisoWip = lazy(() => import('./areas/wip/Piso.tsx'));
const HistorialWip = lazy(() => import('./areas/wip/Historial.tsx'));
const ReporteFallas = lazy(() => import('./areas/fallas/Reporte.tsx'));
const HistorialFallas = lazy(() => import('./areas/fallas/Historial.tsx'));
const DashboardWip = lazy(() => import('./areas/wip/Dashboard.tsx'));
const HorasWip = lazy(() => import('./areas/wip/Horas.tsx'));
const ComparativasWip = lazy(() => import('./areas/wip/Comparativas.tsx'));
const SubensamblesWip = lazy(() => import('./areas/wip/Subensambles.tsx'));
const EnsamblesWip = lazy(() => import('./areas/wip/Ensambles.tsx'));
const Validacion = lazy(() => import('./pages/Validacion.tsx'));
const Ndf = lazy(() => import('./areas/yield/Ndf.tsx'));
const Historial = lazy(() => import('./areas/yield/Historial.tsx'));
const Graficos = lazy(() => import('./areas/yield/Graficos.tsx'));
const Cuentas = lazy(() => import('./pages/Cuentas.tsx'));
const Comentarios = lazy(() => import('./pages/Comentarios.tsx'));
const Pantallas = lazy(() => import('./pages/Pantallas.tsx'));
const Robot = lazy(() => import('./pages/Robot.tsx'));
const Pantalla = lazy(() => import('./pages/Pantalla.tsx'));
const Comparativas = lazy(() => import('./areas/yield/Comparativas.tsx'));
const Carga = lazy(() => import('./pages/Carga.tsx'));
const Base = lazy(() => import('./pages/Base.tsx'));
const Ml = lazy(() => import('./pages/Ml.tsx'));

const viejas: [string, string][] = [['/carga', '/yield/carga'], ['/validacion', '/yield/validacion'], ['/graficos', '/yield/graficos'], ['/comparativas', '/yield/comparativas'],
  ['/ndf', '/yield/ndf'], ['/historial', '/yield/historial'], ['/descargas', '/yield/descargas'], ['/wip/historico', '/wip/historial'], ['/yield/estaciones', '/yield'], ['/wip/graficos', '/wip#graficos']];

const router = createBrowserRouter([{ element: <Raiz />, children: [
  { path: '/login', element: <Login /> },
  { path: '/pantalla/:nombre', element: <Suspense fallback={null}><Pantalla /></Suspense> },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Areas /> },
      // YIELD
      { path: '/yield', element: <Yield /> },
      { path: '/yield/graficos', element: <Graficos /> },
      { path: '/yield/comparativas', element: <Comparativas /> },
      { path: '/yield/ndf', element: <Ndf /> },
      { path: '/yield/historial', element: <Historial /> },
      // WIP
      { path: '/wip', element: <DashboardWip /> },
      { path: '/wip/piezas', element: <Wip /> },
      { path: '/wip/subensambles', element: <SubensamblesWip /> },
      { path: '/wip/ensambles', element: <EnsamblesWip /> },
      { path: '/wip/horas', element: <HorasWip /> },
      { path: '/wip/comparativas', element: <ComparativasWip /> },
      { path: '/wip/historial', element: <HistorialWip /> },
      { path: '/wip/piso', element: <PisoWip /> },
      // FALLAS
      { path: '/fallas', element: <ReporteFallas /> },
      { path: '/fallas/historial', element: <HistorialFallas /> },
      // compartidas: cada una muestra lo de su área
      ...['yield', 'wip', 'fallas'].flatMap((a) => [
        { path: `/${a}/carga`, element: <Carga /> }, { path: `/${a}/validacion`, element: <Validacion /> }, { path: `/${a}/descargas`, element: <Descargas /> },
      ]),
      { path: '/cuentas', element: <Cuentas /> },
      { path: '/base', element: <Base /> },
      { path: '/seguridad', element: <Seguridad /> },
      { path: '/comentarios', element: <Comentarios /> },
      { path: '/pantallas', element: <Pantallas /> },
      { path: '/robot', element: <Robot /> },
      { path: '/ml', element: <Ml /> },
      // direcciones anteriores
      ...viejas.map(([from, to]) => ({ path: from, element: <Navigate to={to} replace /> })),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
] }]);

// el inglés se aplica a toda la página (también login y pantallas de piso) y sigue al selector ES/EN
traducirPagina(useApp.getState().idioma);
useApp.subscribe((s) => traducirPagina(s.idioma));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
