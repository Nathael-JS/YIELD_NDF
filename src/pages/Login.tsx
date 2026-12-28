import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Badge, Button, Segmented } from '../components/ui.tsx';
import { apiCodigo, apiLogin } from '../lib/db.ts';
import { marcarActividad, useApp } from '../store.ts';
import { useT } from '../lib/i18n.ts';
import { local, turno } from '../lib/wip.ts';

// Formulario y, a la derecha, una vista de EJEMPLO de la ruta (2.52). Antes de entrar no hay sesión: sus cifras son inventadas y van
// marcadas así; lo único real es el estado del servidor, el turno y la planta (PLANTA, opcional, al compilar).

// solo con `npm run dev`: al compilar vale null y ni el botón ni la contraseña llegan al navegador
const DEMO = import.meta.env.DEV ? { user: 'demo', password: 'yield2026', name: 'Usuario de prueba' } : null;
// vista de ejemplo (no son datos de la planta): etapa y estaciones con sus piezas por antigüedad, en el orden de TIEMPOS
const EJEMPLO: { etapa: string; estaciones: [string, [number, number, number, number]][] }[] = [
  { etapa: 'SMT · TOP', estaciones: [['SMT_TOP', [16, 2, 0, 0]], ['AOI', [4, 8, 0, 0]]] },
  { etapa: 'Ensamble', estaciones: [['INPUT', [9, 19, 2, 0]], ['ASSY', [3, 9, 21, 12]], ['ICT', [2, 6, 11, 0]], ['FCT', [7, 1, 0, 0]]] },
];
const CUELLO = { estacion: 'ASSY', espera: '5 d 2 h' };
const TIEMPOS = [['ok', '< 2 h'], ['warn', '2–20 h'], ['bad', '20–100 h'], ['urg', '> 100 h, urgente']] as const; // los mismos cortes que en WIP
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const PIEZAS = EJEMPLO.flatMap((e) => e.estaciones.map(([, xs]) => suma(xs))), TOTAL = suma(PIEZAS), MAYOR = Math.max(...PIEZAS);
const TURNO = { T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' };
const RECORDAR = 'yc-usuario'; // solo el usuario; la contraseña nunca se guarda
const recordado = () => { try { return localStorage.getItem(RECORDAR) ?? ''; } catch { return ''; } };

// íconos de trazo de 24px (mismo estilo que el menú)
const Ico = ({ d, className }: { d: string; className?: string }) => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden className={className}><path d={d} /></svg>;
const OJO = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
const OJO_NO = 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2';

type Salud = 'cargando' | 'ok' | 'sin-base' | 'sin-servidor';
function useSalud() {
  const [s, setS] = useState<Salud>('cargando');
  useEffect(() => {
    fetch('/api/salud').then((r) => r.json()).then((j: { base?: boolean }) => setS(j.base ? 'ok' : 'sin-base')).catch(() => setS('sin-servidor'));
  }, []);
  return s;
}
/** El turno de ahora; se revisa cada minuto porque un equipo puede pasar horas en esta pantalla. */
function useTurno() {
  const [s, setS] = useState(() => turno(local()));
  useEffect(() => { const id = setInterval(() => setS(turno(local())), 60_000); return () => clearInterval(id); }, []);
  return s;
}
const SALUD: Record<Salud, string> = {
  cargando: 'Revisando el servidor…', ok: 'Servidor en línea', 'sin-base': 'Servidor sin base de datos', 'sin-servidor': 'Sin servidor: modo local',
};

export default function Login() {
  const user = useApp((s) => s.user), login = useApp((s) => s.login), idioma = useApp((s) => s.idioma), setIdioma = useApp((s) => s.setIdioma);
  const [error, setError] = useState<string>(), [faltan, setFaltan] = useState<{ user?: boolean; password?: boolean }>({});
  const [guardado] = useState(recordado), [recordar, setRecordar] = useState(!!guardado);
  const [ticket, setTicket] = useState<string>(); // segundo paso: código de la app autenticadora
  const [cargando, setCargando] = useState(false), [ver, setVer] = useState(false), [mayus, setMayus] = useState(false);
  const salud = useSalud(), ahora = useTurno();
  const t = useT();
  const next = new URLSearchParams(location.search).get('next');
  if (user) return <Navigate to={next && /^\/(?![/\\])/.test(next) ? next + location.hash : '/'} replace />; // solo rutas propias

  const recordarUsuario = (u: string) => { try { if (recordar) localStorage.setItem(RECORDAR, u); else localStorage.removeItem(RECORDAR); } catch { /* sin almacenamiento */ } };
  const entrar = async (u: string, p: string, code?: string) => {
    setError(undefined); setCargando(true);
    try {
      const s = code != null ? await apiCodigo(ticket!, code) : await apiLogin(u, p);
      if (code == null && u !== DEMO?.user) recordarUsuario(u); // la contraseña ya fue correcta
      if ('paso' in s) return setTicket(s.ticket);
      marcarActividad(); login(s);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (code != null && status === 401 && String((e as Error).message).startsWith('Vuelve')) setTicket(undefined);
      // sin servidor (sitio estático, sin base o sin conexión) la cuenta de prueba entra en modo local, sin Neon
      if (DEMO && code == null && (status === 0 || status === 503) && u === DEMO.user && p === DEMO.password) {
        marcarActividad(); return login({ nombre: DEMO.name, usuario: DEMO.user, sesion: 'local', admin: false, principal: false, mfa: false, debeCambiar: false, mfaPendiente: false });
      }
      setError(e instanceof Error ? e.message : 'No se pudo conectar con el servidor');
    } finally { setCargando(false); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    if (ticket) return void entrar('', '', String(d.get('code') ?? ''));
    const u = String(d.get('user') ?? '').trim().toLowerCase(), p = String(d.get('password') ?? ''), f = { user: !u, password: !p };
    setFaltan(f);
    if (f.user || f.password) { setError(undefined); return (e.currentTarget.elements.namedItem(f.user ? 'user' : 'password') as HTMLInputElement).focus(); }
    void entrar(u, p);
  };
  const caps = (e: React.KeyboardEvent) => setMayus(e.getModifierState('CapsLock'));

  return (
    <main className="app-login">
      <section className="app-login-card">
        <header className="app-login-top">
          <span className="app-login-mark"><img src="/logo.svg" width="30" height="30" alt="" />Line Control</span>
          <div translate="no"><Segmented options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} value={idioma === 'en' ? 'en' : 'es'} onChange={setIdioma} /></div>
        </header>
        <form className="app-login-form" onSubmit={submit} noValidate={!ticket} key={ticket ? 'codigo' : 'login'}>
          <div>
            <h1>{ticket ? 'Código de verificación' : 'Iniciar sesión'}</h1>
            <p>{ticket ? 'Escribe el código de 6 dígitos de tu app autenticadora.' : 'Con tu cuenta de la planta.'}</p>
          </div>
          {ticket ? (
            <label>Código<input className="yc-input yc-code" name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" autoFocus /></label>
          ) : (
            <>
              <div>
                <label htmlFor="lg-user">ID de empleado o correo</label>
                <span className="app-login-campo is-user"><input id="lg-user" className="yc-input" name="user" required autoComplete="username" autoCapitalize="none" spellCheck={false} defaultValue={guardado} autoFocus={!guardado}
                  aria-invalid={faltan.user || undefined} aria-describedby={faltan.user ? 'lg-user-e' : undefined} onInput={() => faltan.user && setFaltan({ ...faltan, user: false })} /></span>
                {faltan.user && <p id="lg-user-e" className="app-login-error">Escribe tu ID de empleado o correo</p>}
              </div>
              <div>
                <label htmlFor="lg-clave">Contraseña</label>
                <span className="app-login-campo app-login-pass is-lock">
                  <input id="lg-clave" className="yc-input" name="password" type={ver ? 'text' : 'password'} required autoComplete="current-password" autoFocus={!!guardado} onKeyUp={caps} onKeyDown={caps}
                    aria-invalid={faltan.password || undefined} aria-describedby={faltan.password ? 'lg-clave-e' : undefined} onInput={() => faltan.password && setFaltan({ ...faltan, password: false })} />
                  <button type="button" aria-pressed={ver} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setVer(!ver)}><Ico d={ver ? OJO_NO : OJO} /></button>
                </span>
                {faltan.password && <p id="lg-clave-e" className="app-login-error">Escribe tu contraseña</p>}
              </div>
              {mayus && <p className="app-login-caps" role="status">⇪ Bloq Mayús está activado</p>}
              <div className="app-login-ayuda">
                <label className="app-check"><input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} /> <span>Recordar mi usuario</span></label>
                <details><summary>¿Olvidaste tu contraseña?</summary><p>Pide una temporal a tu administrador de Line Control. Dura 1 día y al entrar eliges la nueva.</p></details>
              </div>
            </>
          )}
          {error && <p className="yc-login-note" role="alert"><Badge tone="bad">Error</Badge>{error}</p>}
          <Button variant="primary" type="submit" loading={cargando}>{cargando ? 'Entrando…' : ticket ? 'Verificar' : 'Entrar'}{!cargando && <Ico className="app-login-flecha" d="M5 12h14M13 6l6 6-6 6" />}</Button>
          {ticket ? (
            <button type="button" className="yc-link" onClick={() => { setTicket(undefined); setError(undefined); }}>Volver a usuario y contraseña</button>
          ) : DEMO && (
            <>
              <div className="app-login-or">o</div>
              <Button variant="quiet" disabled={cargando} onClick={() => entrar(DEMO.user, DEMO.password)}>Entrar con la cuenta de prueba</Button>
            </>
          )}
        </form>
        {DEMO && (salud === 'sin-base' || salud === 'sin-servidor') && <p className="app-login-nota">La cuenta de prueba entra sin servidor, con datos solo en este equipo.</p>}
        <div className="app-login-foot">
          <span role="status" className={`app-login-salud is-${salud}`}>{SALUD[salud]}</span>
          <span>{[__PLANTA__, t(TURNO[ahora])].filter(Boolean).join(' · ')}</span>
          <span>v{__VERSION__}</span>
        </div>
      </section>
      <section className="app-login-vista" aria-labelledby="lg-vista">
        <div><h2 id="lg-vista">Dónde está cada pieza y desde hace cuánto</h2><p>Por estación, en el orden de la ruta, con lo más atorado en rojo.</p></div>
        <div className="yc-card app-login-prev">
          <header><h3>Ruta del modelo</h3><small>Vista de ejemplo, cifras inventadas</small></header>
          {EJEMPLO.map(({ etapa, estaciones }) => (
            <section key={etapa}><h4>{etapa}</h4>
              <ol>{estaciones.map(([st, xs]) => {
                const n = suma(xs), cuello = st === CUELLO.estacion;
                return (
                  <li key={st} className={cuello ? 'is-cuello' : undefined}>
                    <span className="app-login-st">{st}</span>
                    <span className="app-login-barra" aria-hidden><span className="app-db-acum-bar" style={{ inlineSize: `${(n / MAYOR) * 100}%` }}>{xs.map((x, i) => x > 0 && <i key={i} className={`is-${TIEMPOS[i][0]}`} style={{ flexGrow: x }} />)}</span></span>
                    <b>{n}<span className="yc-sr-only"> {t('piezas')}</span></b>
                    {cuello && <p><Badge tone="bad">Cuello de botella</Badge><span>{t(`${Math.round((n / TOTAL) * 100)} % de las piezas · la más antigua, ${CUELLO.espera}`)}</span></p>}
                  </li>
                );
              })}</ol>
            </section>
          ))}
          <footer><span>Tiempo en la estación</span>{TIEMPOS.map(([k, l]) => <span key={k}><span className="app-db-acum-bar" aria-hidden><i className={`is-${k}`} /></span><span>{l}</span></span>)}</footer>
        </div>
      </section>
    </main>
  );
}
