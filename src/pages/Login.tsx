import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { AREAS } from '../areas.ts';
import { Badge, Button, Gauge } from '../components/ui.tsx';
import { META_FPY } from '../lib/tcqs.ts';
import { apiCodigo, apiLogin } from '../lib/db.ts';
import { useApp } from '../store.ts';
import { Icon } from './Layout.tsx';

// Login en bento (0.87, dirección C de docs/rediseno/login.html): formulario y mosaicos decorativos. Los mosaicos no muestran
// datos de la planta (antes de entrar no hay sesión): solo la meta, las áreas y el estado real del servidor (/api/salud).

export const DEMO = { user: 'demo', password: 'yield2026', name: 'Usuario de prueba' };
const FLUJO = [60, 85, 70, 95, 40, 75, 88, 66, 92, 80];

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
  const next = new URLSearchParams(location.search).get('next');
  if (user) return <Navigate to={next?.startsWith('/') && !next.startsWith('//') ? next : '/'} replace />; // solo rutas propias

  const entrar = async (u: string, p: string, code?: string) => {
    setError(undefined); setCargando(true);
    try {
      const s = code != null ? await apiCodigo(ticket!, code) : await apiLogin(u, p);
      if ('paso' in s) return setTicket(s.ticket);
      login(s);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (code != null && status === 401 && String((e as Error).message).startsWith('Vuelve')) setTicket(undefined);
      // sin servidor (sitio estático, sin base o sin conexión) la cuenta de prueba entra en modo local, sin Neon
      if (code == null && (status === 0 || status === 503) && u === DEMO.user && p === DEMO.password)
        return login({ nombre: DEMO.name, usuario: DEMO.user, sesion: 'local', admin: false, principal: false, mfa: false, debeCambiar: false, mfaPendiente: false });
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
      <div className="app-login-bento">
        <section className="yc-card app-login-card">
          <span className="app-login-mark"><i><Icon d="M6 18V11M12 18V6M18 18v-4" /></i>Yield Control</span>
          <form className="app-login-form" onSubmit={submit} key={ticket ? 'codigo' : 'login'}>
            <div>
              <h1>{ticket ? 'Código de verificación' : 'Iniciar sesión'}</h1>
              <p>{ticket ? 'Escribe el código de 6 dígitos de tu app autenticadora.' : 'Con tu cuenta de la planta.'}</p>
            </div>
            {ticket ? (
              <label>Código<input className="yc-input yc-code" name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" autoFocus /></label>
            ) : (
              <>
                <label>Usuario o correo<input className="yc-input" name="user" required autoComplete="username" autoFocus /></label>
                <label>Contraseña
                  <span className="app-login-pass">
                    <input className="yc-input" name="password" type={ver ? 'text' : 'password'} required autoComplete="current-password" onKeyUp={caps} onKeyDown={caps} />
                    <button type="button" aria-pressed={ver} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setVer(!ver)}>{ver ? 'Ocultar' : 'Mostrar'}</button>
                  </span>
                </label>
                {mayus && <p className="app-login-caps" role="status">⇪ Bloq Mayús está activado</p>}
              </>
            )}
            {error && <p className="yc-login-note" role="alert"><Badge tone="bad">Error</Badge>{error}</p>}
            <Button variant="primary" type="submit" loading={cargando}>{cargando ? 'Entrando…' : ticket ? 'Verificar' : 'Entrar'}</Button>
            {ticket ? (
              <button type="button" className="yc-link" onClick={() => { setTicket(undefined); setError(undefined); }}>Volver a usuario y contraseña</button>
            ) : (
              <>
                <div className="app-login-or">o</div>
                <Button type="button" disabled={cargando} onClick={() => entrar(DEMO.user, DEMO.password)}>Entrar con la cuenta de prueba</Button>
              </>
            )}
          </form>
          <div className="app-login-foot">
            <span>v{__VERSION__}</span>
            <button type="button" className="app-lang" onClick={() => setIdioma(idioma === 'en' ? 'es' : 'en')} aria-label={idioma === 'en' ? 'Cambiar a español' : 'Switch to English'} translate="no">{idioma === 'en' ? 'ES' : 'EN'}</button>
          </div>
        </section>
        <div className="yc-card app-login-tile is-keep" aria-hidden><span className="app-login-k">Meta FPY</span><Gauge value={META_FPY} /></div>
        <div className="yc-card app-login-tile is-keep">
          <span className={`app-login-salud is-${salud}`}>{SALUD[salud]}</span>
          <small>{salud === 'ok' ? 'Las cuentas con verificación en dos pasos piden después el código de su app.' : 'La cuenta de prueba entra sin servidor, con datos solo en este equipo.'}</small>
        </div>
        <div className="yc-card app-login-tile is-wide">
          <span className="app-login-k">Qué hay dentro</span>
          <ul className="app-login-areas">
            {AREAS.map((a) => <li key={a.id}><i><Icon d={a.icon} /></i><span><strong>{a.name.length > 3 ? a.name[0] + a.name.slice(1).toLowerCase() : a.name}</strong><small>{a.hint}</small></span></li>)}
          </ul>
        </div>
        <div className="yc-card app-login-tile is-wide" aria-hidden>
          <span className="app-login-k">Flujo WIP</span>
          <div className="app-login-flujo">{FLUJO.map((h, i) => <i key={i} style={{ height: `${h}%`, animationDelay: `${i * -0.3}s` }} className={i === 4 ? 'is-fail' : i % 3 === 2 ? 'is-second' : undefined} />)}</div>
        </div>
      </div>
    </main>
  );
}
