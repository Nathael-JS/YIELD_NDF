// Componentes del sistema de diseño Line Control (portados de components/bundle.js).
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ButtonHTMLAttributes, type FormEvent, type ReactNode, type CSSProperties } from 'react';

const cx = (...c: unknown[]) => c.filter(Boolean).join(' ');

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: una vez por vista. secondary: por defecto. quiet: acciones de fila. danger: borrar o deshacer algo que no vuelve. */
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  /** Trabajando: se desactiva y muestra un giro antes del texto. */
  loading?: boolean;
}
export function Button({ variant = 'secondary', loading, disabled, className, children, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} disabled={disabled || loading} aria-busy={loading || undefined} className={cx('yc-btn', `yc-btn-${variant}`, loading && 'is-loading', className)}>
      {loading && <span className="yc-spin" aria-hidden />}{children}
    </button>
  );
}

/** Mini gráfica de línea con área (tendencia de un KPI). Valores sin dato (NaN) se saltan. */
export function Spark({ values, tone = 'pass' }: { values: number[]; tone?: 'pass' | 'fail' }) {
  const v = values.filter(Number.isFinite);
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), y = (x: number) => 28 - ((x - lo) / (hi - lo || 1)) * 24;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * 100).toFixed(1)},${y(x).toFixed(1)}`).join(' ');
  return (
    <svg className={`yc-spark is-${tone}`} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      <polygon points={`0,30 ${pts} 100,30`} /><polyline points={pts} pathLength={1} />
    </svg>
  );
}

/** Esqueleto de carga: barras que brillan mientras llega el contenido (la pantalla no salta). */
export function Esqueleto({ filas = 3 }: { filas?: number }) {
  return <div className="yc-skel" role="status" aria-label="Cargando">{Array.from({ length: filas }, (_, i) => <span key={i} />)}</div>;
}

/** Medidor de porcentaje (arco de 240°) con marca de meta. `label`: texto bajo el número. */
export function Gauge({ value, meta, label }: { value: number; meta?: number; label?: ReactNode }) {
  const k = (x: number) => Math.max(0, Math.min(100, x)) / 100, a = (x: number) => ((150 + 240 * k(x)) * Math.PI) / 180;
  const p = (x: number, r: number) => `${(100 + r * Math.cos(a(x))).toFixed(2)} ${(100 + r * Math.sin(a(x))).toFixed(2)}`;
  const arc = `M ${p(0, 80)} A 80 80 0 1 1 ${p(100, 80)}`;
  const ok = !Number.isFinite(value) || meta == null || value >= meta;
  const cuenta = useCuenta(Number.isFinite(value) ? Math.round(value * 10) : 0, 900, 0) / 10; // el número sube junto con el arco
  return (
    <div className="yc-gauge" role="img" aria-label={`${Number.isFinite(value) ? value.toFixed(1) : 'sin dato'} %${meta != null ? `, meta ${meta} %` : ''}`}>
      <svg viewBox="0 0 200 170" aria-hidden>
        <path className="yc-gauge-bg" d={arc} pathLength={100} />
        {Number.isFinite(value) && <path className={cx('yc-gauge-val', !ok && 'is-bad')} d={arc} pathLength={100} style={{ strokeDasharray: `${k(value) * 100} 100` }} />}
        {meta != null && <path className="yc-gauge-meta" d={`M ${p(meta, 66)} L ${p(meta, 94)}`} />}
      </svg>
      <span className="yc-gauge-n" aria-hidden>{Number.isFinite(value) ? cuenta.toFixed(1) : '—'}<small>%</small></span>
      {label && <span className="yc-gauge-k">{label}</span>}
    </div>
  );
}

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';
/** `title`: explicación al pasar el mouse (se subraya punteado para que se note que hay más). */
export function Badge({ tone = 'neutral', title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return <span className={cx(`yc-badge yc-badge-${tone}`, title && 'has-hint')} title={title}>{children}</span>;
}

export interface SelectOption { value: string; label: string }
export function Select({ label, options, value, onChange, disabled, name }: {
  label?: string; options: (string | SelectOption)[]; value?: string;
  onChange?: (v: string) => void; disabled?: boolean; name?: string;
}) {
  const opts = options.map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
  return (
    <label className="yc-field">
      {label}
      <select className="yc-input yc-select" name={name} value={value} disabled={disabled} onChange={(e) => onChange?.(e.target.value)}>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export type Period = 'dia' | 'semana' | 'mes';
export interface PeriodOption { id: Period; label: string; hint?: string }
const PERIODS: PeriodOption[] = [
  { id: 'dia', label: 'Día', hint: 'Qué cambió y cómo influye' },
  { id: 'semana', label: 'Semana', hint: 'Por tipo de archivo' },
  { id: 'mes', label: 'Mes', hint: 'Corrida completa / rango ampliado' },
];
export function PeriodTabs({ options = PERIODS, value, defaultValue = 'semana', onChange }: {
  options?: PeriodOption[]; value?: Period; defaultValue?: Period; onChange?: (v: Period) => void;
}) {
  const [own, setOwn] = useState(defaultValue);
  const val = value ?? own;
  // indicador que se desliza a la opción elegida (todas miden lo mismo)
  return (
    <div className="yc-period" role="radiogroup" aria-label="Periodo" style={{ '--n': options.length, '--i': Math.max(0, options.findIndex((o) => o.id === val)) } as CSSProperties}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === val} className={cx('yc-period-opt', o.id === val && 'is-on')}
          onClick={() => { setOwn(o.id); onChange?.(o.id); }}>
          <span className="yc-period-label">{o.label}</span>
          <span className="yc-period-hint">{o.hint}</span>
        </button>
      ))}
    </div>
  );
}

export type FileStatus = 'empty' | 'loaded' | 'comparing' | 'error';
const FILE_STATUS: Record<FileStatus, [string, Tone]> = {
  empty: ['Sin cargar', 'neutral'], loaded: ['Cargado', 'ok'], comparing: ['En comparación', 'info'], error: ['Error', 'bad'],
};
/** Con onFile es la zona de carga (clic o arrastrar y soltar). Sin onFile solo muestra el estado.
 * `multiple`: acepta varios archivos a la vez (llegan todos en `onFile`). */
export function FileChip({ type, status = 'empty', meta, onFile, accept, multiple }: {
  type: string; status?: FileStatus; meta?: ReactNode; onFile?: (file: File, ...more: File[]) => void; accept?: string; multiple?: boolean;
}) {
  const [over, setOver] = useState(false);
  const [text, tone] = FILE_STATUS[status];
  const hint = multiple ? 'Arrastra uno o varios archivos o haz clic para cargar' : 'Arrastra el archivo o haz clic para cargar';
  const chip = (
    <div className={cx('yc-file', `yc-file-${status}`, onFile && 'yc-file-drop', over && 'is-over')}>
      <span className="yc-file-type">{type}</span>
      <Badge tone={tone}>{text}</Badge>
      <span className="yc-file-meta">{status === 'comparing' && <span className="yc-spin" aria-hidden />}{meta || hint}</span>
      {onFile && meta && (status === 'empty' || status === 'error') && <span className="yc-file-hint">{hint}</span>}
    </div>
  );
  if (!onFile) return chip;
  const take = (list: FileList | null) => { const fs = [...(list ?? [])]; if (fs.length) onFile(fs[0], ...(multiple ? fs.slice(1) : [])); };
  return (
    <label className="yc-file-label" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
      <input type="file" className="yc-sr-only" accept={accept} multiple={multiple} aria-label={`Cargar ${type}`} onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
      {chip}
    </label>
  );
}

/** Indicador grande. Con `onClick` es un botón (abre las unidades que cuenta); `deltaLabel` dice contra qué se compara. */
export function KpiTile({ label, value, unit, delta, deltaUnit = '', deltaLabel = 'vs. periodo anterior', good = true, onClick, spark, sub }: {
  label: string; value: ReactNode; unit?: string; delta?: number; deltaUnit?: string; deltaLabel?: string; good?: boolean; onClick?: () => void;
  /** Tendencia (p. ej. por día): mini gráfica abajo. */
  spark?: number[];
  /** Texto chico abajo (meta, contexto). */
  sub?: ReactNode;
}) {
  const body = (
    <>
      <span className="yc-kpi-label">{label}</span>
      <span className="yc-kpi-value">{value}{unit && <span className="yc-kpi-unit">{unit}</span>}</span>
      {delta != null && (
        <span className="yc-kpi-delta-row">
          <span className={cx('yc-kpi-delta', good ? 'is-good' : 'is-bad')}>{(delta > 0 ? '▲ ' : delta < 0 ? '▼ ' : '') + Math.abs(delta).toLocaleString('es-MX') + deltaUnit}</span> {deltaLabel}
        </span>
      )}
      {(sub || spark) && <span className="yc-kpi-foot">{sub && <span className="yc-kpi-sub">{sub}</span>}{spark && <Spark values={spark} tone={good ? 'pass' : 'fail'} />}</span>}
    </>
  );
  return onClick
    // el nombre accesible es lo que se ve (valor y cambio incluidos) más la acción
    ? <button type="button" className="yc-kpi is-action" onClick={onClick}>{body}<span className="yc-sr-only">. Ver unidades</span></button>
    : <div className="yc-kpi">{body}</div>;
}

export interface CarouselSlide { kind: string; title: string; content: ReactNode }
/** `auto` (ms): avanza solo, con un anillo que cuenta el ciclo y un botón para pausar; se detiene mientras el puntero o el foco
 * están dentro, y empieza en pausa con «reducir movimiento». */
export function ChartCarousel({ slides, label = 'Gráficas', auto }: { slides: CarouselSlide[]; label?: string; auto?: number }) {
  const [idx, setIdx] = useState(0);
  const [play, setPlay] = useState(() => typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches), [hold, setHold] = useState(false);
  const [dir, setDir] = useState<'next' | 'prev'>('next'); // de qué lado entra la gráfica nueva
  const [dx, setDx] = useState(0); // cuánto se ha arrastrado
  const [settle, setSettle] = useState(false); // regresando a su lugar tras un arrastre corto
  const from = useRef<number | null>(null), last = useRef({ x: 0, t: 0, v: 0 });
  const n = slides.length;
  if (!n) return null;
  const i = Math.min(idx, n - 1);
  const go = (k: number) => { setSettle(false); setDir(k < i ? 'prev' : 'next'); setIdx((k + n) % n); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1); };
  // arrastrar más de 60 px (o un gesto rápido de 20 px) cambia de gráfica; uno corto regresa con rebote;
  // un clic sin arrastrar avanza o retrocede según el lado
  // un botón o enlace dentro de la gráfica (p. ej. «Ampliar») se usa normal: no inicia arrastre ni cambia de gráfica
  const down = (e: PointerEvent<HTMLDivElement>) => { if ((e.target as Element).closest('button, a, input, select, .is-pickable')) return; from.current = e.clientX; last.current = { x: e.clientX, t: e.timeStamp, v: 0 }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (from.current == null) return;
    const l = last.current, dt = e.timeStamp - l.t;
    if (dt > 0) last.current = { x: e.clientX, t: e.timeStamp, v: (e.clientX - l.x) / dt };
    setDx(e.clientX - from.current);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (from.current == null) return;
    const d = e.clientX - from.current, box = e.currentTarget.getBoundingClientRect(), flick = Math.abs(last.current.v) > 0.5 && Math.abs(d) > 20;
    from.current = null;
    setDx(0);
    if (Math.abs(d) > 60 || flick) go(d < 0 ? i + 1 : i - 1);
    else if (Math.abs(d) < 6) go(e.clientX > box.left + box.width / 2 ? i + 1 : i - 1);
    else setSettle(true);
  };
  return (
    <section className="yc-carousel" aria-roledescription="carrusel" aria-label={`${label}: arrastra, haz clic a un lado o usa ← →`} tabIndex={0} onKeyDown={keys}
      {...(auto && { onPointerEnter: () => setHold(true), onPointerLeave: () => setHold(false), onFocus: (e: FocusEvent) => setHold(!(e.target as Element).closest('.yc-carousel-play')), onBlur: (e: FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget)) setHold(false); } })}>
      <header className="yc-carousel-head">
        <div>
          <span className="yc-carousel-kind">{slides[i].kind}</span>
          <h3 className="yc-carousel-title">{slides[i].title}</h3>
        </div>
        <div className="yc-carousel-ctrl">
          {!auto && <span className="yc-carousel-hint" aria-hidden>Arrastra o haz clic a un lado</span>}
          {auto && n > 1 && (
            <button type="button" className="yc-carousel-play" aria-pressed={play} aria-label={play ? 'Pausar el cambio automático' : 'Cambiar de gráfica solo'} onClick={() => setPlay(!play)}>
              <svg viewBox="0 0 28 28" aria-hidden>
                <circle className="yc-carousel-ring-bg" cx={14} cy={14} r={12} />
                {/* el anillo cuenta el ciclo; al terminar pasa a la siguiente (key: vuelve a empezar en cada una) */}
                <circle key={i} className="yc-carousel-ring" cx={14} cy={14} r={12} pathLength={1} onAnimationEnd={() => go(i + 1)}
                  style={{ animationDuration: `${auto}ms`, animationPlayState: play && !hold ? 'running' : 'paused' }} />
              </svg>
              <span aria-hidden>{play ? '❚❚' : '▶'}</span>
            </button>
          )}
          <span className="yc-carousel-count" aria-live="polite">{i + 1} / {n}</span>
        </div>
      </header>
      <div className="yc-carousel-track" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = null; setDx(0); }}>
        <div key={i} className={cx('yc-carousel-body', `is-${dir}`, dx !== 0 && 'is-dragging', settle && 'is-settling')} onTransitionEnd={() => setSettle(false)}
          style={dx ? { transform: `translateX(${dx}px)`, opacity: 1 - Math.min(Math.abs(dx) / 600, 0.5) } : undefined}>
          {slides[i].content}
        </div>
      </div>
      <div className="yc-carousel-dots">
        {slides.map((s, k) => (
          <button key={k} type="button" aria-label={s.title} aria-current={k === i ? 'true' : undefined} className={cx('yc-dot', k === i && 'is-on')} onClick={() => go(k)} />
        ))}
      </div>
    </section>
  );
}

export interface HistoryItem { type: string; name: string; period: string; date: string }
export function HistoryList<T extends HistoryItem>({ items, title = 'Historial de la sesión', onBackup, onCompare, action = 'Comparar', extra }: {
  items: T[]; title?: string; onBackup?: () => void; onCompare?: (it: T) => void;
  /** Texto del botón de cada fila. */
  action?: string;
  /** Más acciones de cada fila (respaldar, borrar…), antes de la principal. */
  extra?: (it: T) => ReactNode;
}) {
  return (
    <section className="yc-history">
      <header className="yc-history-head">
        <h3>{title}</h3>
        {onBackup && <Button onClick={onBackup} disabled={!items.length}>Generar respaldo</Button>}
      </header>
      {items.length ? (
        <ul className="yc-history-list">
          {items.map((it, k) => (
            <li key={k} className="yc-history-row">
              <span className="yc-history-type">{it.type}</span>
              <span className="yc-history-name" title={it.name}>{it.name}</span>
              <span className="yc-history-meta">{it.period} · {it.date}</span>
              <span className="yc-history-actions">{extra?.(it)}<Button variant="quiet" onClick={() => onCompare?.(it)}>{action}</Button></span>
            </li>
          ))}
        </ul>
      ) : <p className="yc-empty">Aún no hay archivos cargados en esta sesión.</p>}
    </section>
  );
}

export type LoginMode = 'login' | 'signup' | 'code';
export function LoginPanel({ defaultOpen = false, defaultMode = 'login', signup = true, error, title = 'Line Control', onSubmit, children, backdrop }: {
  defaultOpen?: boolean; defaultMode?: LoginMode; signup?: boolean; error?: string; title?: string;
  onSubmit?: (mode: LoginMode, data: FormData) => void;
  /** Avisos debajo del formulario, en `.yc-login-hint`. */
  children?: ReactNode;
  /** Ilustración decorativa detrás del formulario (oculta a lectores de pantalla). */
  backdrop?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState<LoginMode>(defaultMode);
  const login = mode !== 'signup', code = mode === 'code';
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); onSubmit?.(mode, new FormData(e.currentTarget)); };
  return (
    <div className={cx('yc-login', open && 'is-open')}>
      {backdrop && <div className="yc-login-backdrop" aria-hidden>{backdrop}</div>}
      <aside className="yc-login-panel" id="yc-login-about" aria-hidden={!open}>
        <span className="yc-nav-mark">{title}</span>
        <h2>Qué hace la aplicación</h2>
        <ul>
          <li>Carga TCQS, DATA ANALYSIS y QM por día, semana o mes.</li>
          <li>Compara, valida y hace match entre los archivos.</li>
          <li>Pareto de 1er y 2do nivel, histogramas y dispersión.</li>
          <li>Historial de la sesión con respaldo.</li>
        </ul>
      </aside>
      <button type="button" className="yc-login-toggle" aria-expanded={open} aria-controls="yc-login-about" onClick={() => setOpen(!open)}>
        {open ? '‹ Ocultar' : '¿Qué es Line Control? ›'}
      </button>
      <div className="yc-login-main">
        <form className="yc-login-form" onSubmit={submit}>
          <h2>{code ? 'Código de verificación' : login ? 'Iniciar sesión' : 'Crear cuenta'}</h2>
          {code ? (
            <label>Código de 6 dígitos de tu app autenticadora
              <input className="yc-input yc-code" name="code" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" autoFocus />
            </label>
          ) : (
            <>
              <label>Usuario o correo<input className="yc-input" name="user" required autoComplete="username" /></label>
              <label>Contraseña<input className="yc-input" name="password" type="password" required autoComplete={login ? 'current-password' : 'new-password'} /></label>
            </>
          )}
          {error && <p className="yc-login-note" role="alert"><Badge tone="bad">Error</Badge>{error}</p>}
          {mode === 'signup' && <p className="yc-login-note"><Badge tone="info">Pendiente</Badge>El encargado de la aplicación valida cada cuenta nueva antes de dar acceso.</p>}
          <Button variant="primary" type="submit">{code ? 'Verificar' : login ? 'Entrar' : 'Solicitar cuenta'}</Button>
          {!code && signup && (
            <button type="button" className="yc-link" onClick={() => setMode(login ? 'signup' : 'login')}>
              {login ? 'Crear nueva cuenta' : 'Ya tengo cuenta'}
            </button>
          )}
        </form>
        {children}
      </div>
    </div>
  );
}

export interface SplitPart { label: string; value: number; tone: 'pass' | 'second' | 'fail' | 'ndf' | 'neutral' }
/** Reparto de un total en partes (p. ej. primeras fallas → NDF / real / pendiente): barra proporcional y leyenda con conteos.
 * Una parte sin dato (NaN) no ocupa barra y se muestra «—». */
export function SplitBar({ parts, format = (v) => v.toLocaleString('es-MX') }: { parts: SplitPart[]; format?: (v: number) => string }) {
  const txt = (v: number) => (Number.isFinite(v) ? format(v) : '—');
  return (
    <div className="yc-split">
      <div className="yc-split-bar" role="img" aria-label={parts.map((p) => `${p.label} ${txt(p.value)}`).join(', ')}>
        {parts.map((p) => <span key={p.label} className={`yc-split-${p.tone}`} style={{ flexGrow: Number.isFinite(p.value) ? p.value : 0 }} title={`${p.label}: ${txt(p.value)}`} />)}
      </div>
      <ul className="yc-split-legend">
        {parts.map((p) => <li key={p.label}><i className={`yc-split-${p.tone}`} />{p.label}<b>{txt(p.value)}</b></li>)}
      </ul>
    </div>
  );
}

/** Número que cuenta hasta su valor en ~0.6 s (sin animación con «reducir movimiento»). `inicio`: desde dónde cuenta al aparecer. */
export function useCuenta(valor: number, ms = 600, inicio = valor) {
  const [v, setV] = useState(inicio), desde = useRef(inicio);
  useEffect(() => {
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(valor); desde.current = valor; return; }
    const a = desde.current, t0 = performance.now();
    let id = 0;
    const paso = (t: number) => { const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3; setV(Math.round(a + (valor - a) * e)); if (k < 1) id = requestAnimationFrame(paso); else desde.current = valor; };
    id = requestAnimationFrame(paso);
    return () => { cancelAnimationFrame(id); };
  }, [valor, ms]);
  return v;
}

/** Bloque que se puede ver en pantalla completa (API del navegador): botón arriba a la derecha; Escape sale.
 * Sin soporte (iPhone), no aparece el botón. */
export function Ampliable({ children, className, label = 'esta vista' }: { children: ReactNode; className?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null), [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(!!ref.current && document.fullscreenElement === ref.current);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const alternar = () => (on ? document.exitFullscreen() : ref.current!.requestFullscreen()).catch(() => {});
  return (
    <div ref={ref} className={cx('yc-ampliable', className)}>
      {typeof document !== 'undefined' && document.fullscreenEnabled && (
        <button type="button" className="yc-btn yc-btn-quiet yc-ampliar" aria-pressed={on} aria-label={on ? 'Salir de pantalla completa' : `Ver ${label} en pantalla completa`} onClick={alternar}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d={on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} /></svg>
          {on ? 'Salir' : 'Pantalla completa'}
        </button>
      )}
      {on && <p className="yc-demo-leyenda" role="note">VERSION DEMO DEL SISTEMA "LINE CONTROL", NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.</p>}
      {children}
    </div>
  );
}

/** Filtro de varios valores en chip («Modelo · 2 elegidos»): lista desplegable con buscador y las elegidas como etiquetas quitables;
 * la × del chip quita el filtro de un clic. Vacío = todos. En el buscador, Enter elige lo que coincide;
 * pegar varios valores separados por coma, espacio o renglón elige los que existen. Se cierra con Escape o al hacer clic fuera. */
export function MultiSelect({ label, value, options, onChange, todos = 'Todos' }: {
  label: string; value: string[]; options: string[]; onChange: (v: string[]) => void; todos?: string;
}) {
  const [q, setQ] = useState(''), box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const fuera = (e: PointerEvent | globalThis.PointerEvent) => { if (box.current?.open && !box.current.contains(e.target as Node)) box.current.open = false; };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, []);
  const t = q.trim().toLowerCase(), vis = options.filter((o) => o.toLowerCase().includes(t));
  const todas = [...value.filter((v) => !options.includes(v)), ...options]; // lo elegido que ya no está en las opciones sigue a la vista
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((v) => v !== o) : [...value, o]);
  const enter = () => {
    const varios = q.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean), exactos = options.filter((o) => varios.some((v) => v.toLowerCase() === o.toLowerCase()));
    const nuevos = varios.length > 1 ? exactos : vis;
    if (nuevos.length) { onChange([...new Set([...value, ...nuevos])]); setQ(''); }
  };
  const resumen = !value.length ? `${todos} (${options.length})` : value.length === 1 ? value[0] : `${value.length} elegidos`;
  const TAGS = 24; // más etiquetas tapan la lista
  return (
    <div className={cx('yc-multi', value.length > 0 && 'is-set')}>
      <details ref={box} className="yc-multi-box" onToggle={(e) => {
        // cerca del borde derecho la lista se abre hacia la izquierda, para no salirse de la pantalla
        const pop = e.currentTarget.querySelector<HTMLElement>('.yc-multi-pop');
        if (!e.currentTarget.open || !pop) return;
        pop.classList.remove('is-right');
        if (pop.getBoundingClientRect().right > innerWidth - 8) pop.classList.add('is-right');
      }} onKeyDown={(e) => { if (e.key === 'Escape' && box.current) { box.current.open = false; box.current.querySelector('summary')?.focus(); } }}>
        <summary className="yc-chip" aria-label={`${label}: ${resumen}`}><span className="yc-chip-k">{label}</span><b>{resumen}</b></summary>
        <div className="yc-multi-pop">
          {value.length > 0 && (
            <ul className="yc-multi-tags" aria-label={`Elegidos en ${label}`}>
              {value.slice(0, TAGS).map((v) => <li key={v}><span>{v}</span><button type="button" aria-label={`Quitar ${v}`} onClick={() => toggle(v)}>×</button></li>)}
              {value.length > TAGS && <li className="yc-multi-mas">y {value.length - TAGS} más</li>}
            </ul>
          )}
          <input className="yc-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar o pegar varios…" aria-label={`Buscar en ${label}`}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enter(); } }} />
          <div className="yc-multi-acc">
            <button type="button" className="yc-btn yc-btn-quiet" disabled={!vis.length} onClick={() => onChange([...new Set([...value, ...vis])])}>Elegir {t ? 'las que coinciden' : 'todas'} ({vis.length})</button>
            <button type="button" className="yc-btn yc-btn-quiet" disabled={!value.length} onClick={() => onChange([])}>Limpiar</button>
          </div>
          <ul className="yc-multi-list" aria-label={label}>
            {todas.filter((o) => !t || o.toLowerCase().includes(t)).slice(0, 300).map((o) => (
              <li key={o}><label><input type="checkbox" checked={value.includes(o)} onChange={() => toggle(o)} /><span>{o}</span></label></li>
            ))}
            {vis.length > 300 && <li className="yc-multi-mas">Hay {vis.length - 300} más: escribe para buscar.</li>}
            {!vis.length && <li className="yc-multi-mas">Sin coincidencias.</li>}
          </ul>
        </div>
      </details>
      {value.length > 0 && <button type="button" className="yc-chip-x" aria-label={`Quitar el filtro ${label}`} onClick={() => onChange([])}>×</button>}
    </div>
  );
}

/** Selector de 2–4 opciones excluyentes, todas a la vista (vista de una gráfica, modo). Botones con aria-pressed. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label?: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div className="yc-field">{label}
      <div className="yc-seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)`, '--n': options.length, '--i': Math.max(0, options.findIndex((o) => o.value === value)) } as CSSProperties}>
        {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
      </div>
    </div>
  );
}

/** Captura de seriales con escáner o teclado: Enter (o pegar varios renglones) agrega; un duplicado no entra y tiembla.
 * `expected`: piezas esperadas, para el contador «5 / 7». `repeat`: cada lectura entra n veces (modo prueba; ahí sí se repiten).
 * Distingue escáner de teclado por la velocidad: un escáner USB (modo teclado/HID) escribe cada carácter en menos de ~35 ms. */
export function SerialInput({ value, onChange, expected, label = 'Seriales', repeat = 1 }: {
  value: string[]; onChange: (v: string[]) => void; expected?: number; label?: string; repeat?: number;
}) {
  const [dup, setDup] = useState<string>(), [aviso, setAviso] = useState<string>(), [ultima, setUltima] = useState<{ s: string; ms: number; via: string }>();
  const t0 = useRef(0), teclas = useRef(0);
  const add = (text: string, via?: string, ms = 0) => {
    const news = text.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
    // un QR de etiqueta escaneado aquí trae «PALLET:…», «DN:…»: no son seriales
    if (news.some((s) => /^[A-Z]+:/.test(s))) { setAviso('Eso parece el QR de una etiqueta, no un serial. Para abrir esa tarima usa «Cargar QR».'); return; }
    setAviso(undefined);
    const seen = new Set(value), ok: string[] = [];
    for (const s of news) {
      if (repeat > 1) { ok.push(...Array(repeat).fill(s)); continue; }
      if (seen.has(s)) { setDup(undefined); requestAnimationFrame(() => setDup(s)); } else { seen.add(s); ok.push(s); }
    }
    if (ok.length) onChange([...value, ...ok]);
    if (via && news.length) setUltima({ s: news.at(-1)!, ms, via });
  };
  const state = expected == null ? '' : value.length === expected ? 'is-ok' : value.length > expected ? 'is-over' : '';
  return (
    <div className="yc-serials">
      <label className="yc-field">
        <span className="yc-serials-head">{label}{expected != null && <span className={`yc-serials-count ${state}`} aria-live="polite">{value.length} / {expected}</span>}</span>
        <input className="yc-input yc-mono" placeholder="Escanea o escribe y pulsa Enter" autoComplete="off" spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const v = e.currentTarget.value, ms = v.length > 1 ? (e.timeStamp - t0.current) / (v.length - 1) : 0;
              add(v, v.length > 3 && ms < 35 ? 'escáner' : 'teclado', Math.round(ms)); e.currentTarget.value = ''; teclas.current = 0;
            } else if (e.key.length === 1) { if (!teclas.current++) t0.current = e.timeStamp; }
          }}
          onInput={(e) => { if (!e.currentTarget.value) teclas.current = 0; }} // borró lo escrito: la próxima lectura se mide de nuevo
          onPaste={(e) => { teclas.current = 0; const t = e.clipboardData.getData('text'); if (/[\s,;]/.test(t.trim())) { e.preventDefault(); add(t); } }} />
      </label>
      {ultima && <p className="yc-serials-last" aria-live="polite">Última lectura: <span className="yc-mono">{ultima.s}</span> · <b className={ultima.via === 'escáner' ? 'is-scan' : undefined}>{ultima.via === 'escáner' ? `escáner (${ultima.ms} ms por carácter)` : 'teclado'}</b>{repeat > 1 && ` · ×${repeat}`}</p>}
      {dup && <p className="yc-serials-dup" role="alert">{dup} ya está en la lista.</p>}
      {aviso && <p className="yc-serials-dup" role="alert">{aviso}</p>}
      <ol className="yc-serials-list">
        {value.map((s, i) => (
          <li key={`${s}-${i}`} className={s === dup ? 'is-dup' : undefined}>
            <span className="yc-mono">{s}</span>
            <button type="button" aria-label={`Quitar ${s}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
          </li>
        ))}
      </ol>
    </div>
  );
}
