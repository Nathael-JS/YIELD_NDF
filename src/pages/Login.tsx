import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { m } from 'framer-motion';
import { Badge, Button, Segmented } from '../components/ui.tsx';
import { apiCodigo, apiLogin } from '../lib/db.ts';
import { marcarActividad, useApp } from '../store.ts';
import { useT } from '../lib/i18n.ts';
import { turno } from '../lib/tiempos.ts';
import { local } from '../lib/wip.ts';
import { GlassPanel, PageShell } from '../design-system/index.tsx';

// Panel de vidrio al centro (2.62). Todo lo que se ve es real: el estado del servidor, el turno y la planta (PLANTA, opcional, al compilar).

// solo con `npm run dev`: al compilar vale null y ni el botón ni la contraseña llegan al navegador
const DEMO = import.meta.env.DEV ? { user: 'demo', password: 'yield2026', name: 'Usuario de prueba' } : null;
const TURNO = { T1: 'Turno 1', T2: 'Turno 2', pendiente: 'Fuera de turno' };
const RECORDAR = 'yc-usuario'; // solo el usuario; la contraseña nunca se guarda
const recordado = () => { try { return localStorage.getItem(RECORDAR) ?? ''; } catch { return ''; } };

// íconos de trazo de 24px (mismo estilo que el menú)
const Ico = ({ d, className = '' }: { d: string; className?: string }) => <svg viewBox="0 0 24 24" aria-hidden className={`size-4 fill-none stroke-current stroke-2 ${className}`} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
const USUARIO = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', CANDADO = 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', FLECHA = 'M5 12h14M13 6l6 6-6 6';
const OJO = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
const OJO_NO = 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2';

// clases que se repiten: campo con anillo luminoso, su ícono y el mensaje de error
const CAMPO = 'h-12 w-full rounded-md border border-field-line bg-field text-fg focus-visible:border-blue focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-blue focus-visible:shadow-focus aria-invalid:border-red';
const CAMPO_ICO = 'pointer-events-none absolute left-4 top-4 text-fg-2', ETIQUETA = 'text-sm font-medium text-fg', FALTA = 'm-0 text-sm font-medium text-red-fg';
const PUNTO: Record<Salud, string> = { cargando: 'bg-fg-3', ok: 'bg-green', 'sin-base': 'bg-amber', 'sin-servidor': 'bg-amber' };
const PRINCIPAL = 'group h-12 justify-center gap-2 rounded-md bg-action hover:bg-action text-base text-white font-semibold shadow-focus transition-transform hover:-translate-y-px active:scale-[.98] motion-reduce:transform-none';
const Panel = m.create(GlassPanel);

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
    <PageShell as="main" centered className="overflow-clip">
      <div className="relative isolate w-full max-w-[448px]">
        <div className="ds-respira" aria-hidden />
        <Panel level={2} className="grid gap-8 p-6 sm:p-10" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: 'easeOut' }}>
          <header className="flex flex-wrap items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 text-base font-semibold tracking-tight"><img src="/logo.svg" width="32" height="32" alt="" />Line Control</span>
            <div translate="no" className="**:font-sans"><Segmented options={[{ value: 'es', label: 'Español' }, { value: 'en', label: 'English' }]} value={idioma === 'en' ? 'en' : 'es'} onChange={setIdioma} /></div>
          </header>
          <m.form className="grid gap-6" onSubmit={submit} noValidate={!ticket} key={ticket ? 'codigo' : 'login'} initial={ticket ? { opacity: 0, x: 24 } : false} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.24 }}>
            <div className="grid gap-2">
              <h1 className="m-0 text-2xl font-semibold tracking-tight">{ticket ? 'Código de verificación' : 'Iniciar sesión'}</h1>
              <p className="m-0 text-base text-fg-2">{ticket ? 'Escribe el código de 6 dígitos de tu app autenticadora.' : 'Con tu cuenta de la planta.'}</p>
            </div>
            {ticket ? (
              <label className={`grid gap-2 ${ETIQUETA}`}>Código<input className={`${CAMPO} px-4 text-center font-mono text-xl tracking-[8px] tabular-nums`} name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" autoFocus /></label>
            ) : (
              <>
                <div className="grid gap-2">
                  <label htmlFor="lg-user" className={ETIQUETA}>ID de empleado o correo</label>
                  <span className="relative grid"><Ico d={USUARIO} className={CAMPO_ICO} /><input id="lg-user" className={`${CAMPO} pr-4 pl-12 font-sans text-base`} name="user" required autoComplete="username" autoCapitalize="none" spellCheck={false} defaultValue={guardado} autoFocus={!guardado}
                    aria-invalid={faltan.user || undefined} aria-describedby={faltan.user ? 'lg-user-e' : undefined} onInput={() => faltan.user && setFaltan({ ...faltan, user: false })} /></span>
                  {faltan.user && <p id="lg-user-e" className={FALTA}>Escribe tu ID de empleado o correo</p>}
                </div>
                <div className="grid gap-2">
                  <label htmlFor="lg-clave" className={ETIQUETA}>Contraseña</label>
                  <span className="relative grid">
                    <Ico d={CANDADO} className={CAMPO_ICO} />
                    <input id="lg-clave" className={`${CAMPO} px-12 font-sans text-base`} name="password" type={ver ? 'text' : 'password'} required autoComplete="current-password" autoFocus={!!guardado} onKeyUp={caps} onKeyDown={caps}
                      aria-invalid={faltan.password || undefined} aria-describedby={faltan.password ? 'lg-clave-e' : undefined} onInput={() => faltan.password && setFaltan({ ...faltan, password: false })} />
                    <button type="button" className="absolute top-1 right-1 grid size-10 cursor-pointer place-items-center rounded-sm border-0 bg-transparent text-fg-2 hover:bg-glass-3 hover:text-fg" aria-pressed={ver} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setVer(!ver)}><Ico d={ver ? OJO_NO : OJO} /></button>
                  </span>
                  {faltan.password && <p id="lg-clave-e" className={FALTA}>Escribe tu contraseña</p>}
                </div>
                {mayus && <p className="m-0 text-sm text-amber-fg" role="status">⇪ Bloq Mayús está activado</p>}
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                  <label className="inline-flex min-h-6 cursor-pointer items-center gap-2"><input type="checkbox" className="m-0 size-4 accent-action" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} /> <span>Recordar mi usuario</span></label>
                  <details className="open:basis-full"><summary className="min-h-6 cursor-pointer list-none text-blue-fg hover:underline">¿Olvidaste tu contraseña?</summary><p className="m-0 mt-2 rounded-md bg-data p-4 text-fg-2">Pide una temporal a tu administrador de Line Control. Dura 1 día y al entrar eliges la nueva.</p></details>
                </div>
              </>
            )}
            {error && <p className="m-0 flex items-start gap-2 text-sm" role="alert"><Badge tone="bad">Error</Badge>{error}</p>}
            <Button variant="primary" type="submit" className={PRINCIPAL} loading={cargando}>{cargando ? 'Entrando…' : ticket ? 'Verificar' : 'Entrar'}{!cargando && <Ico className="transition-transform group-hover:translate-x-1 motion-reduce:transition-none" d={FLECHA} />}</Button>
            {ticket ? (
              <button type="button" className="yc-link" onClick={() => { setTicket(undefined); setError(undefined); }}>Volver a usuario y contraseña</button>
            ) : DEMO && (
              <Button variant="quiet" className="h-12 justify-center rounded-md" disabled={cargando} onClick={() => entrar(DEMO.user, DEMO.password)}>Entrar con la cuenta de prueba</Button>
            )}
          </m.form>
          {DEMO && (salud === 'sin-base' || salud === 'sin-servidor') && <p className="m-0 text-xs text-fg-2">La cuenta de prueba entra sin servidor, con datos solo en este equipo.</p>}
          <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-0 border-t border-edge-2 pt-4 text-xs text-fg-2">
            <span role="status" className="inline-flex items-center gap-2"><i className={`size-2 rounded-full ${PUNTO[salud]}`} aria-hidden />{SALUD[salud]}</span>
            <span>{[__PLANTA__, t(TURNO[ahora])].filter(Boolean).join(' · ')}</span>
            <span className="font-mono tabular-nums">v{__VERSION__}</span>
          </footer>
        </Panel>
      </div>
    </PageShell>
  );
}
