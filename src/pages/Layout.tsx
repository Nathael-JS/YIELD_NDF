import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { areaOf, I, type Item } from '../areas.ts';
import { saveSummary } from '../lib/db.ts';
import { congruence, daily, modelKey } from '../lib/tcqs.ts';
import { Button } from '../components/ui.tsx';
import { useApp, useData } from '../store.ts';
import { useT } from '../lib/i18n.ts';
import Seguridad from './Seguridad.tsx';

const Campana = lazy(() => import('./Campana.tsx'));

const ADMIN: Item[] = [{ label: 'Cuentas', to: '/cuentas', icon: I.cuentas }, { label: 'Base de datos', to: '/base', icon: I.base }];
export const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d={d} /></svg>;

/** Riel lateral: íconos siempre a la vista; al pasar el mouse o con el foco se desliza y muestra los nombres encima del contenido. */
function Rail({ side, label, items, done }: { side: 'left' | 'right'; label: string; items: Item[]; done?: boolean[] }) {
  const t = useT();
  return (
    <nav className={`app-rail is-${side}`} aria-label={label}>
      {items.map((it, i) => (
        <NavLink key={it.to} to={it.to} end className="app-rail-link">
          <span className="app-rail-ico"><Icon d={it.icon} />{done?.[i] && <i className="app-rail-done" aria-hidden>✓</i>}</span>
          <span className="app-rail-txt">{done ? `${i + 1}. ` : ''}{t(it.label)}{done?.[i] && <span className="yc-sr-only"> (hecho)</span>}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export default function Layout() {
  const ml = useApp((s) => !!s.cuenta.ml), user = useApp((s) => s.user), logout = useApp((s) => s.logout), admin = useApp((s) => s.admin), t = useT(), idioma = useApp((s) => s.idioma), setIdioma = useApp((s) => s.setIdioma);
  // contraseña temporal o administrador sin MFA: no se usa nada más hasta resolverlo
  const metas = useApp((s) => `${s.cuenta.metas?.fpy ?? 95}-${s.cuenta.metas?.min ?? 10}`); // cambiar la meta FPY vuelve a dibujar la página
  const blocked = useApp((s) => s.cuenta.debeCambiar || s.cuenta.mfaPendiente);
  const go = useNavigate();
  const { records } = useData(), files = useApp((s) => s.files);
  const area = areaOf(useLocation().pathname); // fuera de un área (inicio, cuentas…) no hay rieles
  const cargado = !!area?.files.some((f) => files[f]);
  useAutoSave(records);
  useEffect(() => { document.documentElement.lang = idioma; }, [idioma]);
  const permitidas = useApp((s) => s.cuenta.areas);
  if (!user) return <Navigate to="/login" replace />;
  if (area && permitidas && !permitidas.includes(area.id)) return <Navigate to="/" replace />; // área sin permiso: al inicio
  return (
    <>
      <header className="app-top">
        <Link to="/" className="yc-nav-mark">Yield Control</Link>
        <Link to="/" className={`app-area-btn${area ? '' : ' is-home'}`} title={t('Cambiar de área')}><Icon d={I.areas} /><span>{area ? area.name : t('Áreas')}</span></Link>
        {admin && <nav className="app-top-links" aria-label="Administración">
          {ADMIN.map((it) => <NavLink key={it.to} to={it.to} className="app-top-link"><Icon d={it.icon} />{t(it.label)}</NavLink>)}
        </nav>}
        <NavLink to="/comentarios" className="app-top-link app-top-com" title={t('Comentarios')}><Icon d="M4 5h16v11H8l-4 4zM8 9h8M8 12h5" /><span>{t('Comentarios')}</span></NavLink>
        {(admin || ml) && <NavLink to="/ml" className="app-top-link app-top-com2" title={t('ML (experimental)')}><Icon d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2M9 9h6v6H9z" /><span>{t('ML (experimental)')}</span></NavLink>}
        <NavLink to="/pantallas" className="app-top-link app-top-com2" title={t('Pantallas')}><Icon d="M3 5h18v11H3zM8 20h8M12 16v4" /><span>{t('Pantallas')}</span></NavLink>
        <button type="button" className="app-lang" translate="no" onClick={() => setIdioma(idioma === 'en' ? 'es' : 'en')} aria-label={idioma === 'en' ? 'Cambiar a español' : 'Switch to English'} title={idioma === 'en' ? 'Español' : 'English'}>{idioma === 'en' ? 'ES' : 'EN'}</button>
        <Suspense fallback={null}><Campana /></Suspense>
        <button type="button" className="app-user" title={t('Seguridad de tu cuenta')} onClick={() => go('/seguridad')}>
          <span className="app-avatar" aria-hidden>{user.split(/[\s.@]+/).filter((w) => w.length > 2).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
          <span className="app-user-name">{user}</span>
        </button>
        <Button variant="quiet" onClick={() => logout()}>{t('Salir')}</Button>
      </header>
      {/* izquierda: el flujo del área (✓ = paso hecho); derecha: sus consultas */}
      {area && <Rail key={area.id} side="left" label={`Flujo de ${area.name}`} items={area.flow} done={[cargado, area.id === 'yield' ? records.length > 0 : cargado, false]} />}
      {area && <Rail key={`${area.id}r`} side="right" label={`Consulta de ${area.name}`} items={area.views} />}
      <div className={`app-body${area ? '' : ' is-home'}`}><main className="app-main">{blocked ? <Seguridad /> : <Suspense fallback={<p className="app-muted">Cargando…</p>}><Outlet key={metas} /></Suspense>}</main></div>
    </>
  );
}

/** Encabezado de página: título, subtítulo y controles a la derecha. */
export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  const t = useT();
  return (
    <header className="app-head">
      <div><h1>{t(title)}</h1>{sub && <p>{t(sub)}</p>}</div>
      {children && <div className="yc-row">{children}</div>}
    </header>
  );
}

export const NeedTcqs = () => (
  <p className="yc-card app-empty">Carga el TCQS en <Link to="/yield/carga">Carga de datos</Link> para ver esta página.</p>
);

/** Guarda en la base (historial), una sola vez por carga, el resumen en cuanto se lee el TCQS: de Juliet si hay lista de modelos, si no de todos. */
function useAutoSave(records: ReturnType<typeof useData>['records']) {
  const tcqs = useApp((s) => s.files.TCQS), bom = useApp((s) => s.modelos), ready = useApp((s) => s.modelosListos);
  useEffect(() => {
    const { savedKey, user, setDb } = useApp.getState();
    // sin lista de modelos se guardan todos los del TCQS (records ya viene sin filtrar); lo que viene de la base ya está guardado
    // se espera la lista de modelos: si no, al recargar se guardaría primero con todos los modelos y luego otra vez
    if (!ready || !tcqs || !records.length || tcqs.name.startsWith('Base ·') || !user) return;
    const key = `${tcqs.name}|${tcqs.loadedAt}|${bom?.archivo}|${bom?.guardado_en}`;
    if (key === savedKey) return;
    setDb(['info', 'Guardando en la base…'], key);
    // la congruencia del archivo con las fórmulas va con la carga y se queda en la base (no se muestra aquí)
    const juliet = bom && new Set(bom.modelos.map(modelKey));
    saveSummary(tcqs.name, daily(records), congruence(tcqs, (m) => !juliet || juliet.has(modelKey(m))))
      .then((r) => setDb(['ok', `Guardado en el historial: ${r.guardadas} filas (día × modelo × estación).`]))
      .catch((e) => setDb(['bad', `No se guardó en la base: ${e.message}. Se reintenta al volver a cargar el archivo.`], ''));
  }, [ready, tcqs, bom, records]);
}

/** Ventana con una lista de unidades (seriales del WIP o primeras fallas): se abre encima, se cierra con Esc, «Cerrar» o clic afuera. */
export function Ventana({ titulo, cuenta, onClose, children }: { titulo: string; cuenta: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="yc-card app-det app-ser" aria-labelledby="ser-t" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <header className="app-det-head">
        <div><span className="app-item-k">{cuenta}</span><h2 id="ser-t">{titulo}</h2></div>
        <button type="button" className="yc-btn yc-btn-quiet" onClick={() => ref.current?.close()}>Cerrar</button>
      </header>
      {children}
    </dialog>
  );
}
