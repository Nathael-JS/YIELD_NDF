import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { domAnimation, LazyMotion, MotionConfig } from 'framer-motion';

export type Variante = 'login' | 'wip' | 'yield' | 'faults';
const VARIANTES: Variante[] = ['login', 'wip', 'yield', 'faults'];
/** Imagen de cada módulo. Vacío: gradiente. Para usar una: `import foto from './wip.webp'` y `{ wip: foto }`. */
const IMAGENES: Partial<Record<Variante, string>> = {};
/** Según la ruta; las páginas sin módulo (inicio, cuentas…) usan la neutra, la del login. */
export const varianteDe = (path: string): Variante => (({ wip: 'wip', yield: 'yield', fallas: 'faults' }) as Record<string, Variante>)[path.split('/')[1]] ?? 'login';

/** Las páginas que toman los valores de modulo.css. Piso y las pantallas son vistas de TV y el login se arma con los primitivos: van aparte. */
const conDiseno = (path: string) => !/^\/(login|pantalla|wip\/piso)(\/|$)/.test(path);

/** Fondo de toda la app. Las cuatro capas quedan montadas: al cambiar de ruta solo cambia cuál se ve.
 * @example <AppBackground variant="wip" /> */
export function AppBackground({ variant }: { variant: Variante }) {
  return (
    <div className="ds-fondo" aria-hidden>
      {VARIANTES.map((v) => <div key={v} data-v={v} className={v === variant ? 'is-on' : undefined}>{IMAGENES[v] && <><img src={IMAGENES[v]} alt="" /><i /></>}</div>)}
    </div>
  );
}

/** Luz que sigue al cursor: escribe dos variables CSS, sin volver a dibujar React. Con «reducir movimiento» o sin ratón no aparece.
 * @example <AmbientGlow /> */
export function AmbientGlow() {
  const luz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const l = luz.current!;
      l.style.setProperty('--gx', `${e.clientX}px`); l.style.setProperty('--gy', `${e.clientY}px`); l.classList.add('is-on');
    };
    addEventListener('pointermove', mover, { passive: true });
    return () => removeEventListener('pointermove', mover);
  }, []);
  return <div ref={luz} className="ds-luz" aria-hidden />;
}

/** Ruta raíz: el fondo y la luz viven aquí, así que no se desmontan al navegar. Las pantallas de piso (TV) no los llevan. */
export function Raiz() {
  const path = useLocation().pathname, ds = conDiseno(path) ? varianteDe(path) : undefined;
  // en <body>: los avisos, ventanas y globos de las gráficas se dibujan fuera de la app y también lo toman
  useLayoutEffect(() => { if (ds) document.body.dataset.ds = ds; else delete document.body.dataset.ds; }, [ds]);
  return (
    <LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">
      {!path.startsWith('/pantalla/') && <><AppBackground variant={varianteDe(path)} /><AmbientGlow /></>}
      <div className="relative z-10"><Outlet /></div>
    </MotionConfig></LazyMotion>
  );
}
