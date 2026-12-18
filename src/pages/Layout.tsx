import { ChartDefs } from '../components/charts.tsx';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Esqueleto } from '../components/ui.tsx';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { areaOf, areasDe, I, type Area, type Item } from '../areas.ts';
import { saveSummary } from '../lib/db.ts';
import { congruence, daily, modelKey, type Rec } from '../lib/tcqs.ts';
import { useApp, useData } from '../store.ts';
import { useT } from '../lib/i18n.ts';
import Seguridad from './Seguridad.tsx';
import Inactividad from './Inactividad.tsx';

const Campana = lazy(() => import('./Campana.tsx'));
const Linea = lazy(() => import('./Linea.tsx'));

const ADMIN: Item[] = [{ label: 'Cuentas', to: '/cuentas', icon: I.cuentas }, { label: 'Base de datos', to: '/base', icon: I.base }];
export const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d={d} /></svg>;

// tema: sin elección sigue al sistema; el botón fija el contrario del que se ve
const cambiarTema = () => {
  const r = document.documentElement, oscuro = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = oscuro ? 'light' : 'dark'; guardar('yc-tema', r.dataset.theme);
};
const leer = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento: solo esta vez */ } };

/** Menú desplegable con <details>: se cierra al hacer clic fuera, con Escape y al cambiar de página. */
function useMenu() {
  const ref = useRef<HTMLDetailsElement>(null), path = useLocation().pathname;
  useEffect(() => { if (ref.current) ref.current.open = false; }, [path]);
  useEffect(() => {
    const f = (e: PointerEvent) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    document.addEventListener('pointerdown', f);
    return () => document.removeEventListener('pointerdown', f);
  }, []);
  const onClick = (e: React.MouseEvent) => { if ((e.target as Element).closest('.app-menu-pop :is(a, button)') && ref.current) ref.current.open = false; };
  const onKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Escape' && ref.current?.open) { ref.current.open = false; ref.current.querySelector('summary')?.focus(); } };
  return { ref, onKeyDown, onClick };
}

/** Menú lateral del área: el flujo (✓ = paso hecho) y las consultas, con nombres. Se contrae a íconos (se recuerda);
 * en pantallas angostas es un cajón que abre ☰. Abajo, qué archivos del área están cargados. */
function Side({ area, done, abierto, cerrar }: { area: Area; done: boolean[]; abierto: boolean; cerrar: () => void }) {
  const t = useT(), files = useApp((s) => s.files);
  const [corto, setCorto] = useState(() => leer('yc-side') === 'corto');
  const cargados = area.files.filter((f) => files[f]);
  const grupo = (titulo: string, items: Item[], hecho?: boolean[]) => (
    <div className="app-side-g" role="group" aria-label={t(titulo)}>
      <span className="app-side-k" aria-hidden>{t(titulo)}</span>
      {items.map((it, i) => (
        <NavLink key={it.to} to={it.to} end className="app-side-link" title={corto ? t(it.label) : undefined}>
          <span className="app-rail-ico"><Icon d={it.icon} />{hecho?.[i] && <i className="app-rail-done" aria-hidden>✓</i>}</span>
          <span className="app-side-txt">{t(it.label)}{hecho?.[i] && <span className="yc-sr-only"> (hecho)</span>}</span>
        </NavLink>
      ))}
    </div>
  );
  return (
    <>
      <nav id="app-side" className={`app-side${corto ? ' is-corto' : ''}${abierto ? ' is-open' : ''}`} aria-label={`${t('Menú de')} ${area.name}`}>
        {grupo('Flujo', area.flow, done)}
        {grupo('Consulta', area.views)}
        {area.files.length > 0 && (
          <p className="app-side-estado" title={corto ? cargados.map((f) => `${f === 'WIPMO' ? 'WIP por orden' : f} · ${files[f]!.loadedAt}`).join('\n') || t('Sin archivos cargados') : undefined}>
            <i className={cargados.length ? 'is-ok' : ''} aria-hidden />
            <span className="app-side-txt">{cargados.length ? cargados.map((f) => <span key={f}><b>{f === 'WIPMO' ? 'WIP por orden' : f}</b> · {files[f]!.loadedAt}</span>) : t('Sin archivos cargados')}</span>
          </p>
        )}
        <button type="button" className="app-side-toggle" aria-pressed={corto} onClick={() => { setCorto(!corto); guardar('yc-side', corto ? 'largo' : 'corto'); }}
          aria-label={corto ? t('Mostrar nombres del menú') : t('Contraer el menú')}>
          <Icon d="M15 6l-6 6 6 6" /><span className="app-side-txt">{t('Contraer')}</span>
        </button>
      </nav>
      {abierto && <div className="app-side-velo" onClick={cerrar} aria-hidden />}
    </>
  );
}

// Aviso del administrador: 14 días (del 8 de diciembre de 2026 al 22, a las 00:00 de México), en una ventana al entrar (una vez por sesión) y un chip para volver a verlo.
// shortcut: fecha fija en el código; desde el 22 ya no aparece. Borrar este bloque y su CSS (.app-aviso) cuando se quiera limpiar.
export const AVISO_HASTA = Date.parse('2026-12-22T00:00:00-06:00'), ENLACE = 'https://172.29.102.99:8443';
const sesion = (k: string, v?: string) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { /* sin almacenamiento */ } return null; };
function AvisoAdmin() {
  const ref = useRef<HTMLDialogElement>(null); // el chip para volver a verlo pasó al buzón de la campana (0.123.0)
  const dias = Math.ceil((AVISO_HASTA - Date.now()) / 864e5);
  useEffect(() => { if (!sesion('yc-aviso-visto')) { sesion('yc-aviso-visto', '1'); ref.current?.showModal(); } }, []);
  return (
    <>
      <dialog ref={ref} className="yc-card app-aviso" aria-labelledby="aviso-t" onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <h2 id="aviso-t">Aviso del administrador <span>Quedan {dias} {dias === 1 ? 'día' : 'días'}</span></h2>
        <p><b>Buenos días, les habla su Administrador, Michell Tovar.</b> El motivo es informarles que el sistema actual (página de Render) pasará a ser completamente un entorno de pruebas.</p>
        <p>Favor de ingresar al nuevo enlace (<a href={ENLACE} target="_blank" rel="noreferrer">{ENLACE}</a>), que es el sistema local para Nvidia Switches E01. De no tener cuenta, favor de pedir acceso (de 7 a 2:30).</p>
        <p>Gracias por su atención.</p>
        <button type="button" className="yc-btn app-aviso-ok" autoFocus onClick={() => ref.current?.close()}>Ocultar</button>
      </dialog>
    </>
  );
}

type Opcion = { grupo: string; label: string; hint?: string; run: () => void };
/** Paleta de comandos (Ctrl K): páginas, órdenes del TCQS cargado y acciones; flechas para moverse, Enter abre, Esc cierra. */
function Paleta({ opciones, onClose }: { opciones: (q: string) => Opcion[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [q, setQ] = useState(''), [sel, setSel] = useState(0);
  useEffect(() => { ref.current?.showModal(); }, []);
  const xs = opciones(q.trim().toLowerCase()), k = Math.min(sel, xs.length - 1);
  const correr = (o?: Opcion) => { if (!o) return; ref.current?.close(); o.run(); };
  return (
    <dialog ref={ref} className="yc-card app-paleta" aria-label="Buscar" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="app-paleta-fila"><Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />
      <input className="app-paleta-q" autoFocus value={q} placeholder="Buscar página, orden, serial o acción…" role="combobox" aria-expanded aria-controls="paleta-l" aria-activedescendant={xs.length ? `paleta-${k}` : undefined}
        onChange={(e) => { setQ(e.target.value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSel((k + (e.key === 'ArrowDown' ? 1 : -1) + xs.length) % Math.max(xs.length, 1)); }
          if (e.key === 'Enter') { e.preventDefault(); correr(xs[k]); }
        }} /></div>
      <ul id="paleta-l" role="listbox" className="app-paleta-l" aria-label="Resultados">
        {xs.map((o, i) => (
          <li key={`${o.grupo}-${o.label}`} id={`paleta-${i}`} role="option" aria-selected={i === k} className={i === k ? 'is-on' : undefined} onPointerMove={() => setSel(i)} onClick={() => correr(o)}>
            {(i === 0 || xs[i - 1].grupo !== o.grupo) && <span className="app-paleta-g">{o.grupo}</span>}
            <span className="app-paleta-t">{o.label}</span>{o.hint && <span className="app-paleta-h">{o.hint}</span>}
            {i === k && <Icon d="M5 12h14M13 6l6 6-6 6" />}
          </li>
        ))}
        {!xs.length && <li className="app-paleta-vacio"><Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />Sin resultados.</li>}
      </ul>
      <p className="app-paleta-pie"><kbd>↑</kbd><kbd>↓</kbd> moverse · <kbd>↵</kbd> abrir · <kbd>Esc</kbd> cerrar</p>
    </dialog>
  );
}

/** Órdenes distintas del TCQS cargado (MO_NUMBER puede traer varias separadas por coma). */
const ordenesDe = (rs: Rec[]) => [...new Set(rs.flatMap((r) => r.mo.split(',')).filter(Boolean))].sort();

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
  const [cajon, setCajon] = useState(false), [paleta, setPaleta] = useState(false);
  const path = useLocation().pathname;
  useEffect(() => setCajon(false), [path]);
  // la entrada marca «Última» el área usada al final, se haya llegado por tarjeta, menú, Ctrl K o atajo
  useEffect(() => { if (area) guardar('yc-area', area.id); }, [area]);
  // fondo sólido (0.86): sin vidrio ni desenfoque, para equipos de planta lentos; se recuerda en el equipo
  const [solido, setSolido] = useState(() => { try { return localStorage.getItem('yc-fondo') === 'solido'; } catch { return false; } });
  useEffect(() => { if (solido) document.documentElement.dataset.fondo = 'solido'; else delete document.documentElement.dataset.fondo; }, [solido]);
  const disponibles = useMemo(() => areasDe(permitidas), [permitidas]);
  const ordenes = useMemo(() => ordenesDe(records), [records]);
  // Ctrl K abre la paleta; 1, 2 y 3 cambian de área (fuera de campos de texto)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaleta(true); return; }
      if (e.key === 'Escape') setCajon(false);
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input, textarea, select, [contenteditable], dialog')) return;
      const a = disponibles[Number(e.key) - 1];
      if (a) go(`/${a.id}`);
    };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, [disponibles, go]);
  const menuArea = useMenu(), menuUser = useMenu();
  if (!user) return <Navigate to={path === '/' ? '/login' : `/login?next=${encodeURIComponent(path)}`} replace />; // el QR de la TV (con cuenta) vuelve a su vista
  const opciones = (q: string): Opcion[] => {
    const paginas: Opcion[] = [
      ...disponibles.flatMap((a) => [...a.flow, ...a.views].map((it) => ({ grupo: t('Páginas'), label: `${a.name} › ${t(it.label)}`, run: () => go(it.to) }))),
      ...[{ label: 'Comentarios', to: '/comentarios' }, { label: 'Pantallas', to: '/pantallas' }, { label: 'Robot', to: '/robot' }, { label: 'Seguridad de tu cuenta', to: '/seguridad' }, ...(admin || ml ? [{ label: 'ML (experimental)', to: '/ml' }] : []), ...(admin ? ADMIN : [])]
        .map((it) => ({ grupo: t('Páginas'), label: t(it.label), run: () => go(it.to) })),
    ];
    // órdenes solo al escribir: con miles, la lista sin filtro no sirve
    const deOrden: Opcion[] = q.length < 2 ? [] : ordenes.filter((o) => o.toLowerCase().includes(q)).slice(0, 8)
      .map((o) => ({ grupo: t('Órdenes'), label: o, hint: t('Yield por estación'), run: () => go('/yield/estaciones', { state: { mo: o } }) }));
    // seriales (0.86): no se cargan aquí; se abre WIP · piezas ya filtrado por lo escrito
    const serial = q.replace(/\s+/g, '').toUpperCase();
    const deSerial: Opcion[] = serial.length >= 4 && /\d/.test(serial) && disponibles.some((a) => a.id === 'wip')
      ? [{ grupo: t('Seriales'), label: serial, hint: t('Buscar en WIP · piezas'), run: () => go('/wip/piezas', { state: { serial } }) }] : [];
    const acciones: Opcion[] = [
      { grupo: t('Acciones'), label: idioma === 'en' ? 'Cambiar a español' : 'Switch to English', run: () => setIdioma(idioma === 'en' ? 'es' : 'en') },
      { grupo: t('Acciones'), label: t('Salir'), run: () => logout() },
    ];
    return [...paginas.filter((o) => o.label.toLowerCase().includes(q)).slice(0, 10), ...deOrden, ...deSerial, ...acciones.filter((o) => o.label.toLowerCase().includes(q))];
  };
  const iniciales = user.split(/[\s.@]+/).filter((w) => w.length > 2).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  if (area && permitidas && !permitidas.includes(area.id)) return <Navigate to="/" replace />; // área sin permiso: al inicio
  return (
    <>
      <Inactividad tv={path.startsWith('/wip/piso')} />{/* Piso es la vista de TV: cuenta como uso y no se cierra sola */}
      <header className="app-top">
        {area && <button type="button" className="app-hamb" aria-expanded={cajon} aria-controls="app-side" aria-label={t('Menú')} onClick={() => setCajon(!cajon)}><Icon d="M4 7h16M4 12h16M4 17h16" /></button>}
        <Link to="/" className="yc-nav-mark">Line Control</Link>
        <details ref={menuArea.ref} onKeyDown={menuArea.onKeyDown} onClick={menuArea.onClick} className="app-menu app-areas">
          <summary className={`app-area-btn${area ? '' : ' is-home'}`}><Icon d={area?.icon ?? I.areas} /><span>{area ? area.name : t('Áreas')}</span><Icon d="M7 10l5 5 5-5" /></summary>
          <div className="app-menu-pop">
            {disponibles.map((a, i) => (
              <Link key={a.id} to={`/${a.id}`} className="app-menu-area" aria-current={a.id === area?.id ? 'true' : undefined}>
                <Icon d={a.icon} /><span><b>{a.name}</b><small>{t(a.hint)}</small></span><kbd aria-label={`${t('atajo')} ${i + 1}`}>{i + 1}</kbd>
              </Link>
            ))}
            <Link to="/" className="app-menu-item"><Icon d={I.areas} />{t('Todas las áreas')}</Link>
          </div>
        </details>
        <button type="button" className="app-buscar" onClick={() => setPaleta(true)} aria-keyshortcuts="Control+K">
          <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" /><span>{t('Buscar orden, serial o página')}</span><kbd>Ctrl K</kbd>
        </button>
        <button type="button" className="app-nov-btn" onClick={cambiarTema} aria-label={t('Cambiar a modo claro u oscuro')} title={t('Modo claro / oscuro')}>
          <Icon d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z" />
        </button>
        <Suspense fallback={null}><Linea /><Campana /></Suspense>
        <details ref={menuUser.ref} onKeyDown={menuUser.onKeyDown} onClick={menuUser.onClick} className="app-menu app-cuenta">
          <summary className="app-user" aria-label={`${t('Cuenta')}: ${user}`}><span className="app-avatar" aria-hidden>{iniciales}</span><span className="app-user-name">{user}</span><Icon d="M7 10l5 5 5-5" /></summary>
          <div className="app-menu-pop is-right">
            <NavLink to="/seguridad" className="app-menu-item"><Icon d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />{t('Seguridad de tu cuenta')}</NavLink>
            <NavLink to="/comentarios" className="app-menu-item"><Icon d="M4 5h16v11H8l-4 4zM8 9h8M8 12h5" />{t('Comentarios')}</NavLink>
            <NavLink to="/pantallas" className="app-menu-item"><Icon d="M3 5h18v11H3zM8 20h8M12 16v4" />{t('Pantallas')}</NavLink>
            <NavLink to="/robot" className="app-menu-item"><Icon d="M6 8h12v11H6zM12 4v4M9 13h.01M15 13h.01M9 16h6M3 12v3M21 12v3" />{t('Robot')}</NavLink>
            {(admin || ml) && <NavLink to="/ml" className="app-menu-item"><Icon d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2M9 9h6v6H9z" />{t('ML (experimental)')}</NavLink>}
            {admin && <>
              <span className="app-menu-k">{t('Administración')}</span>
              {ADMIN.map((it) => <NavLink key={it.to} to={it.to} className="app-menu-item"><Icon d={it.icon} />{t(it.label)}</NavLink>)}
            </>}
            <hr />
            <button type="button" className="app-menu-item" translate="no" onClick={() => setIdioma(idioma === 'en' ? 'es' : 'en')}>
              <Icon d="M4 5h9M8.5 3v2c0 4-2.5 7-5 8M6 9c1 2.5 3 4 6 5M13 21l4-10 4 10M14.5 17.5h5" />{idioma === 'en' ? 'Español' : 'English'}
            </button>
            <button type="button" className="app-menu-item" aria-pressed={solido} onClick={() => { setSolido(!solido); guardar('yc-fondo', solido ? 'vidrio' : 'solido'); }}>
              <Icon d="M4 5h16v14H4zM4 10h16" />{t('Fondo sólido (equipos lentos)')}
            </button>
            <button type="button" className="app-menu-item" onClick={() => logout()}><Icon d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />{t('Salir')}</button>
          </div>
        </details>
      </header>
      {area && <Side key={area.id} area={area} done={[cargado, area.id === 'yield' ? records.length > 0 : cargado, false]} abierto={cajon} cerrar={() => setCajon(false)} />}
      {paleta && <Paleta opciones={opciones} onClose={() => setPaleta(false)} />}
      {Date.now() < AVISO_HASTA && <AvisoAdmin />}
      <div className={`app-body${area ? '' : ' is-home'}`}><main className="app-main"><ChartDefs />{blocked ? <Seguridad /> : <Suspense fallback={<Esqueleto />}><Outlet key={metas} /></Suspense>}</main></div>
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
