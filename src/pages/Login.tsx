import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { Badge, Button } from '../components/ui.tsx';
import { apiCodigo, apiLogin } from '../lib/db.ts';
import { marcarActividad, useApp } from '../store.ts';
import { useT } from '../lib/i18n.ts';

// Login B del diseño final (0.117, docs/rediseno/FINAL.md): formulario y, a la derecha, una vista de EJEMPLO de la ruta en vidrio.
// Antes de entrar no hay sesión: las cifras de la vista son de ejemplo y van marcadas así; lo único real es el estado del servidor.

export const DEMO = { user: 'demo', password: 'yield2026', name: 'Usuario de prueba' };
// vista de ejemplo (no son datos de la planta): etapa, estaciones con piezas y su antigüedad
const EJEMPLO: [string, [string, number, 'ok' | 'warn' | 'bad'][]][] = [
  ['SMT · TOP', [['SMT_TOP', 18, 'ok'], ['AOI', 12, 'warn']]],
  ['Ensamble', [['INPUT', 30, 'warn'], ['ASSY', 45, 'bad'], ['ICT', 19, 'bad'], ['FCT', 8, 'ok']]],
];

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
const SALUD: Record<Salud, string> = {
  cargando: 'Revisando el servidor…', ok: 'Servidor en línea', 'sin-base': 'Servidor sin base de datos', 'sin-servidor': 'Sin servidor: modo local',
};

export default function Login() {
  const user = useApp((s) => s.user), login = useApp((s) => s.login), idioma = useApp((s) => s.idioma), setIdioma = useApp((s) => s.setIdioma);
  const [error, setError] = useState<string>();
  const [ticket, setTicket] = useState<string>(); // segundo paso: código de la app autenticadora
  const [cargando, setCargando] = useState(false), [ver, setVer] = useState(false), [mayus, setMayus] = useState(false);
  const salud = useSalud();
  const t = useT();
  const next = new URLSearchParams(location.search).get('next');
  if (user) return <Navigate to={next && /^\/(?![/\\])/.test(next) ? next + location.hash : '/'} replace />; // solo rutas propias

  const entrar = async (u: string, p: string, code?: string) => {
    setError(undefined); setCargando(true);
    try {
      const s = code != null ? await apiCodigo(ticket!, code) : await apiLogin(u, p);
      if ('paso' in s) return setTicket(s.ticket);
      marcarActividad(); login(s);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (code != null && status === 401 && String((e as Error).message).startsWith('Vuelve')) setTicket(undefined);
      // sin servidor (sitio estático, sin base o sin conexión) la cuenta de prueba entra en modo local, sin Neon
      if (code == null && (status === 0 || status === 503) && u === DEMO.user && p === DEMO.password) {
        marcarActividad(); return login({ nombre: DEMO.name, usuario: DEMO.user, sesion: 'local', admin: false, principal: false, mfa: false, debeCambiar: false, mfaPendiente: false });
      }
      setError(e instanceof Error ? e.message : 'No se pudo conectar con el servidor');
    } finally { setCargando(false); }
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    if (ticket) entrar('', '', String(d.get('code') ?? ''));
    else entrar(String(d.get('user') ?? '').trim().toLowerCase(), String(d.get('password') ?? ''));
  };
  const caps = (e: React.KeyboardEvent) => setMayus(e.getModifierState('CapsLock'));

  return (
    <main className="app-login">
      <section className="app-login-card">
        <span className="app-login-mark"><img src="/logo.svg" width="30" height="30" alt="" />Line Control</span>
        <form className="app-login-form" onSubmit={submit} key={ticket ? 'codigo' : 'login'}>
          <div>
            <h1>{ticket ? 'Código de verificación' : 'Iniciar sesión'}</h1>
            <p>{ticket ? 'Escribe el código de 6 dígitos de tu app autenticadora.' : 'Con tu cuenta de la planta.'}</p>
          </div>
          {ticket ? (
            <label>Código<input className="yc-input yc-code" name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" autoFocus /></label>
          ) : (
            <>
              <label>Usuario o correo<span className="app-login-campo is-user"><input className="yc-input" name="user" required autoComplete="username" autoFocus /></span></label>
              <label>Contraseña
                <span className="app-login-campo app-login-pass is-lock">
                  <input className="yc-input" name="password" type={ver ? 'text' : 'password'} required autoComplete="current-password" onKeyUp={caps} onKeyDown={caps} />
                  <button type="button" aria-pressed={ver} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setVer(!ver)}><Ico d={ver ? OJO_NO : OJO} /></button>
                </span>
              </label>
              {mayus && <p className="app-login-caps" role="status">⇪ Bloq Mayús está activado</p>}
            </>
          )}
          {error && <p className="yc-login-note" role="alert"><Badge tone="bad">Error</Badge>{error}</p>}
          <Button variant="primary" type="submit" loading={cargando}>{cargando ? 'Entrando…' : ticket ? 'Verificar' : 'Entrar'}{!cargando && <Ico className="app-login-flecha" d="M5 12h14M13 6l6 6-6 6" />}</Button>
          {ticket ? (
            <button type="button" className="yc-link" onClick={() => { setTicket(undefined); setError(undefined); }}>Volver a usuario y contraseña</button>
          ) : (
            <>
              <div className="app-login-or">o</div>
              <Button type="button" disabled={cargando} onClick={() => entrar(DEMO.user, DEMO.password)}>Entrar con la cuenta de prueba</Button>
            </>
          )}
        </form>
        {(salud === 'sin-base' || salud === 'sin-servidor') && <p className="app-login-nota">La cuenta de prueba entra sin servidor, con datos solo en este equipo.</p>}
        <div className="app-login-foot">
          <span className={`app-login-salud is-${salud}`}>{SALUD[salud]}</span>
          <span>v{__VERSION__}</span>
          <button type="button" className="app-lang" onClick={() => setIdioma(idioma === 'en' ? 'es' : 'en')} aria-label={idioma === 'en' ? 'Cambiar a español' : 'Switch to English'} translate="no">{idioma === 'en' ? 'ES' : 'EN'}</button>
        </div>
      </section>
      <section className="app-login-vista" aria-label={t('Vista de ejemplo')}>
        <p>Dónde está cada pieza y desde hace cuánto, por estación y en el orden de la ruta</p>
        <div className="yc-card app-login-prev">
          <header><h2><span className="app-login-caja"><Ico d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8" /></span>Ruta del modelo</h2><small>Vista de ejemplo</small></header>
          {(() => { let k = 0; return EJEMPLO.map(([etapa, ests]) => (
            <section key={etapa} className="yc-route-group"><h4>{etapa}</h4>
              <ol>{ests.map(([st, n, tono]) => <li key={st} className={`yc-route-card is-${tono}`}><span className="yc-route-i">{++k}</span><span className="yc-route-name">{st}</span><b>{n}</b>{st === 'ASSY' && <span className="app-login-chip" aria-hidden><span>Cuello de botella en ASSY</span><small>45 piezas · 3 d 2 h</small></span>}</li>)}</ol>
            </section>)); })()}
          <div className="app-login-sem" aria-hidden><i className="is-ok" /><i className="is-warn" /><i className="is-bad" /><i className="is-urg" /></div>
          <div className="app-login-ley"><span>&lt; 2 h</span><span>2–20 h</span><span>20–100 h</span><span>+100 h</span></div>
        </div>
      </section>
    </main>
  );
}
