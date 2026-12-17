// Gráficas SVG del sistema de diseño (portadas de components/bundle.js).
import { Fragment, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { binCounts, fmt, niceRange, sturges } from '../lib/chart.ts';
import { Button, useCuenta } from './ui.tsx';

export type DataTone = 'pass' | 'second' | 'fail' | 'ndf';
/** `sem`: solo BarChart, un color de semáforo por barra (p. ej. tiempo en estación). */
export interface Series { name: string; values: number[]; tone?: DataTone; sem?: ('ok' | 'warn' | 'bad')[] }
/** `arriba`: la banda tenue va sobre la meta (un tope, como el WIP) en vez de debajo (un piso, como el FPY). */
export interface ChartTarget { value: number; label?: string; arriba?: boolean }
interface Frame { title?: string; subtitle?: string; xLabel?: string; yLabel?: string }

const TONES: DataTone[] = ['pass', 'second', 'fail', 'ndf'];
const toneOf = (s: { tone?: DataTone }, j: number) => s.tone ?? TONES[j % TONES.length];

// Las gráficas dibujan en píxeles reales: el SVG mide su ancho para que el texto quede en 11px.
function useSvgWidth() {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(800);
  // useEffect y no useLayoutEffect: también se dibujan a HTML estático (reporte descargable)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => { const v = Math.round(el.getBoundingClientRect().width); if (v > 0) setW(v); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w: Math.max(w, 240) };
}

/** Tooltip de vidrio compartido (0.85): sigue al cursor; va en un portal porque el vidrio (backdrop-filter) de las
 * tarjetas atrapa a los `position: fixed`. Las filas llevan su color; el teclado sigue teniendo la tabla de cada página. */
type TipRow = [name: string, value: string, color?: string];
const tc = (t: string) => `var(--data-${t})`;
function useTip() {
  const [t, setT] = useState<{ x: number; y: number; head: string; rows: TipRow[]; k?: number } | null>(null);
  const on = (head: string, rows: TipRow[], k?: number) => ({
    onPointerMove: (e: PointerEvent) => setT({ x: e.clientX, y: e.clientY, head, rows, k }),
    onPointerLeave: () => setT(null),
  });
  // con la rueda la página se mueve bajo el cursor quieto y no llega pointerleave
  const visible = t !== null;
  useEffect(() => {
    if (!visible) return;
    const off = () => setT(null);
    addEventListener('scroll', off, { passive: true, capture: true });
    return () => removeEventListener('scroll', off, { capture: true });
  }, [visible]);
  const el = t && createPortal(
    <div className={`yc-tip${t.y < 160 ? ' is-below' : ''}`} role="tooltip" style={{ left: Math.max(8, Math.min(t.x + 14, innerWidth - 248)), top: t.y }}>
      <strong>{t.head}</strong>
      {t.rows.map(([k, v, c], i) => <span key={i}>{c && <i style={{ background: c }} />}{k}{v && <b>{v}</b>}</span>)}
    </div>, document.body);
  return { on, el, k: t?.k };
}

/** Degradados de las barras y las áreas, una sola vez en la app (Layout). Sin ellos (reporte descargable) el CSS cae al color sólido. */
export function ChartDefs() {
  return (
    <svg width={0} height={0} aria-hidden style={{ position: 'absolute' }}>
      <defs>
        {TONES.map((t) => (
          <Fragment key={t}>
            <linearGradient id={`yc-g-${t}`} x1={0} y1={0} x2={0} y2={1}><stop offset={0} stopColor={tc(t)} /><stop offset={1} stopColor={tc(t)} stopOpacity={0.6} /></linearGradient>
            <linearGradient id={`yc-a-${t}`} x1={0} y1={0} x2={0} y2={1}><stop offset={0} stopColor={tc(t)} stopOpacity={0.3} /><stop offset={1} stopColor={tc(t)} stopOpacity={0} /></linearGradient>
          </Fragment>
        ))}
      </defs>
    </svg>
  );
}

// Marco común: ancho medido × 300px.
const CH = 300, CL = 52, CR = 16, CT = 24, CB = 44, CIH = CH - CT - CB;
type Range = ReturnType<typeof niceRange>;
const yPos = (r: Range, v: number) => CT + CIH - ((v - r.lo) / (r.hi - r.lo)) * CIH;

function YGrid({ r, label, w }: { r: Range; label?: string; w: number }) {
  return (
    <>
      {Array.from({ length: r.n + 1 }, (_, i) => {
        const v = r.lo + i * r.step, y = yPos(r, v);
        return (
          <Fragment key={i}>
            <line className={i ? 'yc-chart-grid' : 'yc-chart-axis'} x1={CL} x2={w - CR} y1={y} y2={y} />
            <text className="yc-chart-y" x={CL - 8} y={y + 4} textAnchor="end">{fmt(v)}</text>
          </Fragment>
        );
      })}
      {label && <text className="yc-chart-label" x={CL - 8} y={CT - 10} textAnchor="end">{label}</text>}
    </>
  );
}
const XLabel = ({ text, w, h = CH }: { text?: string; w: number; h?: number }) =>
  text ? <text className="yc-chart-label" x={w - CR} y={h - 4} textAnchor="end">{text}</text> : null;

/** shape: 0 círculo, 1 cuadrado, 2 triángulo. */
function Mark({ shape, x, y, cls, title }: { shape: number; x: number; y: number; cls: string; title?: string }) {
  const t = title && <title>{title}</title>;
  if (shape === 1) return <rect className={cls} x={x - 4} y={y - 4} width={8} height={8}>{t}</rect>;
  if (shape === 2) return <path className={cls} d={`M${x} ${y - 5}L${x + 5} ${y + 4}L${x - 5} ${y + 4}Z`}>{t}</path>;
  return <circle className={cls} cx={x} cy={y} r={4.5}>{t}</circle>;
}

type LegendItem = { name: string; tone?: DataTone; kind: 'line' | 'target' | number; dash?: boolean };
function Legend({ items }: { items: LegendItem[] }) {
  if (items.length < 2) return null;
  return (
    <ul className="yc-legend">
      {items.map((it) => (
        <li key={it.name}>
          <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden overflow="visible">
            {it.kind === 'target' ? <line className="yc-chart-target" x1={0} x2={12} y1={6} y2={6} />
              : it.kind === 'line' ? (
                <>
                  <line className={`yc-trend-line yc-stroke-${it.tone}${it.dash ? ' is-dash' : ''}`} x1={0} x2={12} y1={6} y2={6} />
                  <circle className={`yc-line-dot yc-stroke-${it.tone}`} cx={6} cy={6} r={2.5} />
                </>
              ) : <Mark shape={it.kind} x={6} y={6} cls={`yc-mark yc-fill-${it.tone}`} />}
          </svg>
          {it.name}
        </li>
      ))}
    </ul>
  );
}

function ChartFrame({ p, legend, aria, m, children, h = CH, tip }: {
  p: Frame; legend?: ReactNode; aria: string; m: ReturnType<typeof useSvgWidth>; children: ReactNode; h?: number; tip?: ReactNode;
}) {
  return (
    <figure className="yc-chart">
      <figcaption className="yc-chart-title">{p.title}{p.subtitle && <span className="yc-chart-sub">{p.subtitle}</span>}</figcaption>
      {legend}
      <svg ref={m.ref} viewBox={`0 0 ${m.w} ${h}`} role="img" aria-label={aria}>{children}</svg>
      {tip}
    </figure>
  );
}

/** `hint`: más detalle en el tooltip (p. ej. la descripción del error). */
/** Etiqueta del eje: máx. 24 letras (códigos de error de ICT traen cientos); la completa va en el tooltip. */
const cut = (s: string) => (s.length > 24 ? `${s.slice(0, 23)}…` : s);

/** `parts`: piezas por antigüedad [< 2 h, < 20 h, ≥ 20 h]; con ellas la barra va partida en el semáforo (fase 4, opción B). */
export interface ParetoDatum { label: string; value: number; hint?: string; parts?: [number, number, number] }
const SEM = [['ok', '< 2 h'], ['warn', '< 20 h'], ['bad', '≥ 20 h']] as const;
/** `onPick`: clic en una barra (la elegida va en `picked`). La tabla de la página debe ofrecer lo mismo con teclado.
 * `limit`: solo las primeras barras; el % acumulado sigue siendo sobre el total (la línea no llega a 100 %). */
export function ParetoChart({ data, title = 'Pareto', level = 1, subtitle, onPick, picked, limit }: {
  data: ParetoDatum[]; title?: string; level?: 1 | 2; subtitle?: string; onPick?: (label: string) => void; picked?: string; limit?: number;
}) {
  const m = useSvgWidth(), tip = useTip();
  const all = [...data].sort((a, b) => b.value - a.value), sorted = limit ? all.slice(0, limit) : all;
  const total = all.reduce((s, d) => s + d.value, 0) || 1;
  // como en BarChart: si los nombres no caben derechos van en vertical (mono 11px ≈ 7px por letra)
  const lw = Math.max(48, 7 * Math.max(0, ...sorted.map((d) => cut(d.label).length)) + 12);
  const bw0 = (m.w - 84) / Math.max(sorted.length, 1), tilt = lw > bw0, extra = tilt ? lw - 30 : 0;
  const W = m.w, H = 280 + extra, L = 40, R = 44, T = 12, B = 36 + extra, iw = W - L - R, ih = H - T - B;
  const max = sorted[0]?.value || 1, bw = iw / Math.max(sorted.length, 1), every = tilt ? Math.max(1, Math.ceil(14 / bw)) : 1;
  let cum = 0;
  const fr = sorted.map((d) => (cum += d.value) / total), pts = fr.map((f, i) => [L + i * bw + bw / 2, T + ih - f * ih] as const);
  const y80 = T + ih * 0.2;
  // las barras que suman el 80 % van fuertes y sombreadas; el resto, tenues
  const k = fr.findIndex((f) => f >= 0.8 - 1e-9), k80 = k < 0 ? sorted.length - 1 : k;
  const sem = sorted.some((d) => d.parts);
  const sub = subtitle ?? (level === 2 ? '2do nivel · por tipo de error de la estación' : '1er nivel · todas las estaciones funcionales');
  return (
    <figure className="yc-pareto">
      <figcaption className="yc-pareto-title">{title}<span className="yc-pareto-level">{sub}</span></figcaption>
      <svg ref={m.ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${sorted.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
        <line className="yc-pareto-axis" x1={L} x2={W - R} y1={T + ih} y2={T + ih} />
        {!sem && <>
          <line className="yc-pareto-80" x1={L} x2={W - R} y1={y80} y2={y80} />
          <text className="yc-pareto-y" x={W - R + 6} y={y80 + 4}>80%</text>
          <text className="yc-pareto-y" x={W - R + 6} y={T + 4}>100%</text>
        </>}
        <text className="yc-pareto-y" x={L - 6} y={T + 4} textAnchor="end">{max}</text>
        <text className="yc-pareto-y" x={L - 6} y={T + ih} textAnchor="end">0</text>
        {sorted.map((d, i) => {
          const x = L + i * bw, bh = (d.value / max) * ih;
          let y0 = T + ih;
          return (
            <g key={d.label} className="yc-col">
              <rect className={`yc-pareto-bar${i === 0 ? ' is-top' : ''}${i > k80 ? ' is-tail' : ''}${onPick ? ' is-pickable' : ''}${d.label === picked ? ' is-picked' : ''}`}
                x={x + bw * 0.15} y={T + ih - bh} width={bw * 0.7} height={bh} rx={Math.min(5, bw * 0.2)} onClick={onPick && (() => onPick(d.label))}
                {...tip.on(d.label, [[d.parts ? 'Piezas' : 'Fallas', fmt(d.value), 'var(--data-fail)'], ['Del total', `${Math.round((d.value / total) * 100)} %`], ['Acumulado', `${Math.round(fr[i] * 100)} %`],
                  ...(d.parts ? SEM.map(([t, l], j): TipRow => [l, fmt(d.parts![j]), `var(--sem-${t})`]) : []),
                  ...(d.hint ? [[d.hint, ''] as TipRow] : []), ...(onPick ? [['Clic para ver las unidades', ''] as TipRow] : [])])} />
              {/* segmentos del semáforo encima de la barra (que queda para el clic y la ayuda), con 2 px de separación */}
              {d.parts?.map((q, j) => {
                if (!q) return null;
                const h = (q / max) * ih; y0 -= h;
                return <rect key={j} className={`yc-pareto-seg is-${SEM[j][0]}`} x={x + bw * 0.15} y={y0 + 1} width={bw * 0.7} height={Math.max(h - 2, 1)} rx={3} />;
              })}
              {/* la cifra solo si cabe (mono 11px ≈ 7 px por letra) */}
              {bw >= 7 * fmt(d.value).length + 6 && <text className="yc-pareto-v" x={x + bw / 2} y={T + ih - bh - 6} textAnchor="middle">{fmt(d.value)}</text>}
              {i % every === 0 && (tilt
                ? <text className="yc-pareto-x" x={x + bw / 2 + 4} y={H - B + 8} textAnchor="end" transform={`rotate(-90 ${x + bw / 2 + 4} ${H - B + 8})`}>{cut(d.label)}<title>{d.label}</title></text>
                : <text className="yc-pareto-x" x={x + bw / 2} y={H - B + 18} textAnchor="middle">{cut(d.label)}<title>{d.label}</title></text>)}
            </g>
          );
        })}
        {!sem && <polyline className="yc-pareto-line" pathLength={1} points={pts.map((q) => q.join(',')).join(' ')} />}
        {!sem && pts.map((q, i) => <circle key={i} className="yc-pareto-dot" cx={q[0]} cy={q[1]} r={3} />)}
      </svg>
      {sem && <p className="yc-pareto-ley">{SEM.map(([t, l]) => <span key={t}><i className={`is-${t}`} />{l}</span>)}</p>}
      {tip.el}
    </figure>
  );
}

export interface BarChartProps extends Frame {
  categories: string[];
  series?: Series[];
  /** Solo TrendChart: líneas sobre la misma escala. */
  lines?: Series[];
  /** Metas punteadas (p. ej. FPY 95 %). */
  targets?: ChartTarget[];
  /** Solo BarChart: una fila por categoría, para nombres largos (estaciones). */
  horizontal?: boolean;
}
function BarsAndLines({ kind, categories: cats, series = [], lines = [], targets = [], ...p }: BarChartProps & { kind: string }) {
  const m = useSvgWidth(), tip = useTip(), CW = m.w, CIW = CW - CL - CR, ns = Math.max(series.length, 1);
  const all = [0, ...series.flatMap((s) => s.values), ...lines.flatMap((s) => s.values), ...targets.map((t) => t.value)];
  // cada cuántas etiquetas del eje X cabe una, según la más larga (mono 11px ≈ 7px por letra)
  const lw = Math.max(56, 7 * Math.max(0, ...cats.map((c) => cut(c).length)) + 12);
  // solo líneas: el eje empieza cerca del mínimo (las barras siempre desde 0), así se ve el movimiento
  const hi = Math.max(...all), min = Math.min(...all.slice(1)), lo = series.length || !lines.length ? 0 : Math.max(0, min - Math.max((hi - min) * 0.25, 1));
  const r = niceRange(lo, hi), g = CIW / Math.max(cats.length, 1), bw = (g * 0.7) / ns;
  // si los nombres no caben derechos van en vertical (todos visibles); solo con muchísimas categorías se salta alguno
  const tilt = lw > g, every = tilt ? Math.max(1, Math.ceil(14 / g)) : 1, extra = tilt ? lw - 30 + (p.xLabel ? 14 : 0) : 0;
  const xc = (i: number) => CL + i * g + g / 2;
  const both = [...series, ...lines];
  const aria = `${p.title || kind}: ` + cats.map((c, i) => `${c} ${both.map((s) => `${s.name} ${fmt(s.values[i] || 0)}`).join(', ')}`).join('; ');
  const legend: LegendItem[] = [
    ...series.filter((s) => !s.sem).map((s, j) => ({ name: s.name, tone: toneOf(s, j), kind: 1 })),
    ...lines.map((s, j) => ({ name: s.name, tone: toneOf(s, series.length + j), kind: 'line' as const, dash: j > 0 })),
    ...targets.map((t) => ({ name: t.label || fmt(t.value), kind: 'target' as const })),
  ];
  // tooltip por columna: todas las series y líneas de esa categoría, con la meta
  const rowsOf = (i: number): TipRow[] => [
    ...series.map((s, j): TipRow => [s.name, fmt(s.values[i] || 0), s.sem?.[i] ? `var(--sem-${s.sem[i]})` : tc(toneOf(s, j))]),
    ...lines.map((s, j): TipRow => [s.name, fmt(s.values[i] || 0), tc(toneOf(s, series.length + j))]),
    ...targets.map((t): TipRow => [t.label || 'Meta', fmt(t.value), 'var(--ink-muted)']),
  ];
  const yBase = CT + CIH, y0 = targets[0] && (lines.length || targets[0].arriba) ? yPos(r, targets[0].value) : 0;
  const lp = (s: Series) => cats.map((_, i) => `${xc(i)},${yPos(r, s.values[i] || 0)}`).join(' ');
  return (
    <ChartFrame p={p} legend={<Legend items={legend} />} aria={aria} m={m} h={CH + extra} tip={tip.el}>
      <YGrid r={r} label={p.yLabel} w={CW} />
      {/* bajo la meta (FPY): banda tenue; con solo líneas, área con degradado bajo la primera */}
      {y0 > 0 && (targets[0].arriba ? <rect className="yc-band" x={CL} y={CT} width={CIW} height={Math.max(0, y0 - CT)} /> : <rect className="yc-band" x={CL} y={y0} width={CIW} height={Math.max(0, yBase - y0)} />)}
      {!series.length && lines[0] && cats.length > 1 && <polygon className={`yc-area yc-area-${toneOf(lines[0], 0)}`} points={`${xc(0)},${yBase} ${lp(lines[0])} ${xc(cats.length - 1)},${yBase}`} />}
      {cats.map((c, i) => (
        <g key={c} className={`yc-col${tip.k === i ? ' is-on' : ''}`}>
          {series.map((s, j) => {
            const v = s.values[i] || 0, bh = yBase - yPos(r, v), x = CL + i * g + g * 0.15 + j * bw, wd = Math.max(bw - (ns > 1 ? 2 : 0), 1);
            return (
              <Fragment key={j}>
                <rect className={`yc-bar ${s.sem?.[i] ? `yc-sem-${s.sem[i]}` : `yc-fill-${toneOf(s, j)}`}`} x={x} y={yBase - bh} width={wd} height={bh} rx={Math.min(6, wd / 3)} />
                <text className="yc-bar-v" x={x + wd / 2} y={yBase - bh - 6} textAnchor="middle">{fmt(v)}</text>
              </Fragment>
            );
          })}
          {i % every === 0 && (tilt
            ? <text className="yc-chart-x" x={xc(i) + 4} y={CT + CIH + 8} textAnchor="end" transform={`rotate(-90 ${xc(i) + 4} ${CT + CIH + 8})`}>{cut(c)}<title>{c}</title></text>
            : <text className="yc-chart-x" x={xc(i)} y={CT + CIH + 18} textAnchor="middle">{cut(c)}<title>{c}</title></text>)}
        </g>
      ))}
      {targets.map((t, k) => {
        const y = yPos(r, t.value);
        return <Fragment key={k}><line className="yc-chart-target" x1={CL} x2={CW - CR} y1={y} y2={y} /><text className="yc-target-t" x={CW - CR} y={y - 6} textAnchor="end">{t.label || fmt(t.value)}</text></Fragment>;
      })}
      {lines.map((s, j) => {
        const tone = toneOf(s, series.length + j);
        return (
          <g key={`l${j}`}>
            {/* la segunda línea va punteada: no depende solo del color */}
            <polyline className={`yc-trend-line yc-stroke-${tone}${j ? ' is-dash' : ''}`} pathLength={j ? undefined : 1} points={lp(s)} />
            {cats.map((_, i) => <circle key={i} className={`yc-line-dot yc-stroke-${tone}`} cx={xc(i)} cy={yPos(r, s.values[i] || 0)} r={3.5} />)}
          </g>
        );
      })}
      {/* encima de todo: la columna bajo el cursor muestra guía, puntos y tooltip */}
      {cats.map((c, i) => (
        <g key={`h${i}`} className="yc-hover">
          {lines.length > 0 && <line className="yc-cross" x1={xc(i)} x2={xc(i)} y1={CT} y2={yBase} />}
          {lines.map((s, j) => <circle key={j} className={`yc-focus yc-stroke-${toneOf(s, series.length + j)}`} cx={xc(i)} cy={yPos(r, s.values[i] || 0)} r={5.5} />)}
          <rect className="yc-hit" x={CL + i * g} y={CT} width={g} height={CIH} {...tip.on(c, rowsOf(i), i)} />
        </g>
      ))}
      <XLabel text={p.xLabel} w={CW} h={CH + extra} />
    </ChartFrame>
  );
}
export const BarChart = ({ lines: _omit, horizontal, ...p }: BarChartProps) => (horizontal ? <HBars {...p} /> : <BarsAndLines kind="Barras" {...p} />);

/** Barras horizontales: el nombre completo de cada categoría se lee a la izquierda, sin saltarse etiquetas. */
function HBars({ categories: cats, series = [], targets = [], ...p }: BarChartProps) {
  const m = useSvgWidth(), tip = useTip(), W = m.w, ns = Math.max(series.length, 1);
  const L = Math.min(W * 0.4, 7 * Math.max(0, ...cats.map((c) => c.length)) + 20), R = 24, T = 8, B = 36;
  const bh = 10, row = ns * bh + 12, H = T + cats.length * row + B;
  const maxChars = Math.floor((L - 20) / 7);
  const r = niceRange(0, Math.max(0, ...series.flatMap((s) => s.values), ...targets.map((t) => t.value)));
  const xp = (v: number) => L + ((v - r.lo) / (r.hi - r.lo)) * (W - L - R);
  const aria = `${p.title || 'Barras'}: ` + cats.map((c, i) => `${c} ${series.map((s) => `${s.name} ${fmt(s.values[i] || 0)}`).join(', ')}`).join('; ');
  const legend: LegendItem[] = [
    ...series.map((s, j) => ({ name: s.name, tone: toneOf(s, j), kind: 1 })),
    ...targets.map((t) => ({ name: t.label || fmt(t.value), kind: 'target' as const })),
  ];
  return (
    <ChartFrame p={p} legend={<Legend items={legend} />} aria={aria} m={m} h={H} tip={tip.el}>
      {Array.from({ length: r.n + 1 }, (_, i) => {
        const v = r.lo + i * r.step, x = xp(v);
        return (
          <Fragment key={i}>
            <line className={i ? 'yc-chart-grid' : 'yc-chart-axis'} x1={x} x2={x} y1={T} y2={H - B} />
            <text className="yc-chart-x" x={x} y={H - B + 16} textAnchor="middle">{fmt(v)}</text>
          </Fragment>
        );
      })}
      {(p.xLabel || p.yLabel) && <text className="yc-chart-label" x={W - R} y={H - 4} textAnchor="end">{p.xLabel || p.yLabel}</text>}
      {cats.map((c, i) => (
        <g key={c} className="yc-col">
          <text className="yc-chart-x" x={L - 8} y={T + i * row + row / 2 + 4} textAnchor="end">
            {c.length > maxChars ? `${c.slice(0, Math.max(1, maxChars - 1))}…` : c}<title>{c}</title>
          </text>
          {series.map((s, j) => {
            const v = s.values[i] || 0;
            return (
              <rect key={j} className={`yc-bar yc-bar-h yc-fill-${toneOf(s, j)}`} x={L} y={T + i * row + 6 + j * bh} width={Math.max(xp(v) - L, 0)} height={bh - 1} rx={3} />
            );
          })}
          <rect className="yc-hit" x={0} y={T + i * row} width={W} height={row}
            {...tip.on(c, [...series.map((s, j): TipRow => [s.name, fmt(s.values[i] || 0), tc(toneOf(s, j))]), ...targets.map((t): TipRow => [t.label || 'Meta', fmt(t.value), 'var(--ink-muted)'])])} />
        </g>
      ))}
      {targets.map((t, k) => <line key={k} className="yc-chart-target" x1={xp(t.value)} x2={xp(t.value)} y1={T} y2={H - B} />)}
    </ChartFrame>
  );
}
export const TrendChart = (p: BarChartProps) => <BarsAndLines kind="Líneas y barras" {...p} />;

export function Histogram({ values, bins, tone = 'second', yLabel = 'Unidades', ...p }: Frame & { values: number[]; bins?: number; tone?: DataTone }) {
  const m = useSvgWidth(), tip = useTip(), CW = m.w, CIW = CW - CL - CR;
  const vals = values.filter((v) => Number.isFinite(v));
  const r = binCounts(vals, bins || sturges(vals.length)), nb = r.counts.length;
  const yr = niceRange(0, Math.max(1, ...r.counts)), bw = CIW / nb, every = Math.max(nb > 12 ? 2 : 1, Math.ceil(40 / bw));
  const edge = (b: number) => fmt(r.lo + b * r.w);
  const aria = `${p.title || 'Histograma'}: ` + r.counts.map((c, b) => `${edge(b)}–${edge(b + 1)}: ${c}`).join(', ');
  return (
    <ChartFrame p={p} aria={aria} m={m} tip={tip.el}>
      <YGrid r={yr} label={yLabel} w={CW} />
      {r.counts.map((c, b) => {
        const bh = CT + CIH - yPos(yr, c);
        return <rect key={b} className={`yc-bar yc-fill-${tone}`} x={CL + b * bw + 1} y={CT + CIH - bh} width={bw - 2} height={bh} rx={Math.min(4, bw / 4)} {...tip.on(`${edge(b)} – ${edge(b + 1)}`, [[yLabel, fmt(c), tc(tone)]])} />;
      })}
      {Array.from({ length: Math.floor(nb / every) + 1 }, (_, k) => k * every).map((b) => (
        <text key={b} className="yc-chart-x" x={CL + b * bw} y={CT + CIH + 18} textAnchor="middle">{edge(b)}</text>
      ))}
      <XLabel text={p.xLabel} w={CW} />
    </ChartFrame>
  );
}

export interface ScatterPoint { x: number; y: number; label?: string }
export interface ScatterSeries { name: string; points: ScatterPoint[]; tone?: DataTone }
/** Una serie por archivo; forma por serie: TCQS círculo, DATA ANALYSIS cuadrado, QM triángulo. */
export function ScatterPlot({ series, ...p }: Frame & { series: ScatterSeries[] }) {
  const m = useSvgWidth(), tip = useTip(), CW = m.w, CIW = CW - CL - CR;
  let xs = series.flatMap((s) => s.points.map((q) => q.x)), ys = series.flatMap((s) => s.points.map((q) => q.y));
  if (!xs.length) { xs = [0, 1]; ys = [0, 1]; }
  const xr = niceRange(Math.min(...xs), Math.max(...xs)), yr = niceRange(Math.min(...ys), Math.max(...ys));
  const xPos = (v: number) => CL + ((v - xr.lo) / (xr.hi - xr.lo)) * CIW;
  const aria = `${p.title || 'Dispersión'}: ` + series.map((s) => `${s.name} ` + s.points.map((q) => `${q.label ? q.label + ' ' : ''}(${fmt(q.x)}, ${fmt(q.y)})`).join(', ')).join('; ');
  return (
    <ChartFrame p={p} legend={<Legend items={series.map((s, j) => ({ name: s.name, tone: toneOf(s, j), kind: j % 3 }))} />} aria={aria} m={m} tip={tip.el}>
      <YGrid r={yr} label={p.yLabel} w={CW} />
      {Array.from({ length: xr.n + 1 }, (_, i) => (
        <text key={i} className="yc-chart-x" x={xPos(xr.lo + i * xr.step)} y={CT + CIH + 18} textAnchor="middle">{fmt(xr.lo + i * xr.step)}</text>
      ))}
      {series.map((s, j) => (
        <g key={s.name}>
          {s.points.map((q, k) => (
            <g key={k} {...tip.on(q.label || s.name, [[s.name, '', tc(toneOf(s, j))], [p.xLabel || 'x', fmt(q.x)], [p.yLabel || 'y', fmt(q.y)]])}>
              <Mark shape={j % 3} x={xPos(q.x)} y={yPos(yr, q.y)} cls={`yc-mark yc-fill-${toneOf(s, j)}`} />
            </g>
          ))}
        </g>
      ))}
      <XLabel text={p.xLabel} w={CW} />
    </ChartFrame>
  );
}

export interface PieDatum { label: string; value: number }
const SIN_DATO = '(sin dato)'; // la etiqueta de agrupar() para el valor vacío: no se puede filtrar por ella
const PIE = ['c1', 'c2', 'c3', 'c4', 'c5']; // yc.css: naranja, azul, verde y sus tonos suaves; «Otros» va tenue
/** Pastel (dona) con el total al centro: las `max` partes más grandes y el resto en «Otros». Sin `onFilter`, un clic en una rebanada llama
 * a `onPick` (la página debe ofrecer lo mismo con teclado, p. ej. con una tabla); con `onFilter`, el clic en una rebanada o fila abre un menú
 * «Ver piezas / Filtrar por esta» (las filas también con teclado). */
export function PieChart({ data, title, subtitle, onPick, onFilter, max = 5, centro = 'total' }: Frame & { data: PieDatum[]; onPick?: (label: string) => void; onFilter?: (label: string) => void; max?: number; centro?: string }) {
  const sorted = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value), resto = sorted.slice(max).reduce((t, d) => t + d.value, 0);
  const xs = [...sorted.slice(0, max).map((d, i) => ({ ...d, tone: PIE[i % PIE.length], otros: false })), ...(resto ? [{ label: `Otros (${sorted.length - max})`, value: resto, tone: 'otros', otros: true }] : [])];
  const [sel, setSel] = useState<number | null>(null), en = (i: number) => ({ onPointerEnter: () => setSel(i), onPointerLeave: () => setSel(null) });
  const [menu, setMenu] = useState<{ i: number; x: number; y: number } | null>(null), fig = useRef<HTMLElement>(null), origen = useRef<HTMLElement | null>(null);
  const total = xs.reduce((t, d) => t + d.value, 0), cuenta = useCuenta(total), R = 80, C = 2 * Math.PI * R, pct = (v: number) => `${Math.round((v / (total || 1)) * 100)} %`;
  const tope = xs[0]?.value || 1;
  // datos nuevos: el índice del menú ya no apunta a la misma rebanada
  useEffect(() => setMenu(null), [data]);
  const cerrar = () => { setMenu(null); origen.current?.focus(); };
  // el menú se cierra con Esc o con un clic fuera de él
  useEffect(() => {
    if (!menu) return;
    const fuera = (e: Event) => { if (!(e.target as Element).closest?.('.yc-pie-menu, .is-pickable')) setMenu(null); }, esc = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    document.addEventListener('pointerdown', fuera); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [menu]);
  const tocar = (i: number, e: { clientX: number; clientY: number; currentTarget: Element }) => {
    const d = xs[i];
    if (d.otros || !onPick) return;
    if (!onFilter) return onPick(d.label);
    origen.current = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
    const f = fig.current!.getBoundingClientRect(), t = e.currentTarget.getBoundingClientRect();
    // sin coordenadas (teclado): junto al elemento
    const x = e.clientX || t.left + t.width / 2, y = e.clientY || t.top + t.height / 2;
    setMenu({ i, x: Math.max(0, Math.min(x - f.left + 8, f.width - 240)), y: y - f.top + 8 });
  };
  const teclas = (i: number) => (e: React.KeyboardEvent<Element>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tocar(i, { clientX: 0, clientY: 0, currentTarget: e.currentTarget }); } };
  const m = menu && xs[menu.i];
  let acc = 0;
  return (
    <figure ref={fig} className="yc-chart yc-pie">
      <figcaption className="yc-chart-title">{title}{subtitle && <span className="yc-chart-sub">{subtitle}</span>}</figcaption>
      <div className={`yc-pie-body${sel === null && !m ? '' : ' is-sel'}`}>
        <svg viewBox="0 0 200 200" role="img" aria-label={`${title}: ${xs.map((d) => `${d.label} ${d.value} (${pct(d.value)})`).join(', ')}`}>
          <g transform="rotate(-90 100 100)">
            {xs.map((d, i) => {
              const len = (d.value / (total || 1)) * C, off = acc, pick = onPick && !d.otros;
              acc += len;
              return (
                <circle key={d.label} className={`yc-pie-s is-${d.tone}${pick ? ' is-pickable' : ''}${sel === i || menu?.i === i ? ' is-on' : ''}`} cx={100} cy={100} r={R}
                  style={{ strokeDasharray: `${len} ${C - len}`, strokeDashoffset: -off, animationDelay: `${i * 110}ms` }} onClick={pick ? (e) => tocar(i, e) : undefined} {...en(i)}>
                  {pick && <title>{onFilter ? 'Clic para ver las piezas o filtrar' : 'Clic para ver las unidades'}</title>}
                </circle>
              );
            })}
          </g>
          {/* el centro muestra la rebanada o la fila de la leyenda bajo el cursor (o la del menú) */}
          {(() => { const k0 = sel ?? menu?.i ?? null, k = k0 !== null && k0 < xs.length ? k0 : null; return <>
            <text className="yc-pie-n" x={100} y={102} textAnchor="middle">{k === null ? fmt(cuenta) : fmt(xs[k].value)}</text>
            <text className="yc-pie-k" x={100} y={122} textAnchor="middle">{k === null ? centro : `${cut(xs[k].label).slice(0, 16)} · ${pct(xs[k].value)}`}</text>
          </>; })()}
        </svg>
        <ul className={`yc-legend yc-pie-leg${sel === null && !m ? '' : ' is-sel'}`}>
          {xs.map((d, i) => {
            const pick = onPick && !d.otros;
            return (
              <li key={d.label} className={`${sel === i || menu?.i === i ? 'is-on' : ''}${pick ? ' is-pickable' : ''}`} {...en(i)}
                {...(pick && onFilter ? { role: 'button', tabIndex: 0, 'aria-haspopup': 'menu' as const, onClick: (e: React.MouseEvent<Element>) => tocar(i, e), onKeyDown: teclas(i) } : {})}>
                <span><i className={`is-${d.tone}`} />{d.label}</span><span>{fmt(d.value)} · {pct(d.value)}</span>
                <b className={`yc-pie-tr is-${d.tone}`} style={{ '--w': `${(d.value / tope) * 100}%`, animationDelay: `${200 + i * 90}ms` } as CSSProperties} />
              </li>
            );
          })}
        </ul>
      </div>
      {m && menu && (
        <div className="yc-pie-menu" role="menu" aria-label={m.label} style={{ left: menu.x, top: menu.y }}>
          <p><b>{m.label}</b> · {fmt(m.value)} ({pct(m.value)})</p>
          <Button variant="primary" role="menuitem" autoFocus onClick={() => { cerrar(); onPick!(m.label); }}>Ver {fmt(m.value)} piezas</Button>
          {m.label !== SIN_DATO && <Button role="menuitem" onClick={() => { cerrar(); onFilter!(m.label); }}>Filtrar por {cut(m.label)}</Button>}
        </div>
      )}
    </figure>
  );
}

/** Reparto al 100 %: una barra apilada de lado a lado y una tarjeta por grupo con «Ver» y, con `onFilter`, «Filtrar». */
export function ShareChart({ data, title, subtitle, onPick, onFilter, max = 5 }: Frame & { data: PieDatum[]; onPick?: (label: string) => void; onFilter?: (label: string) => void; max?: number }) {
  const sorted = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value), resto = sorted.slice(max).reduce((t, d) => t + d.value, 0);
  const xs = [...sorted.slice(0, max).map((d, i) => ({ ...d, tone: PIE[i % PIE.length], otros: false })), ...(resto ? [{ label: `Otros (${sorted.length - max})`, value: resto, tone: 'otros', otros: true }] : [])];
  const [sel, setSel] = useState<number | null>(null), en = (i: number) => ({ onPointerEnter: () => setSel(i), onPointerLeave: () => setSel(null) });
  const total = xs.reduce((t, d) => t + d.value, 0) || 1, pct = (v: number) => Math.round((v / total) * 100);
  return (
    <figure className="yc-chart yc-share">
      <figcaption className="yc-chart-title">{title}{subtitle && <span className="yc-chart-sub">{subtitle}</span>}</figcaption>
      <div className={`yc-share-bar${sel === null ? '' : ' is-sel'}`} role="img" aria-label={`${title}: ${xs.map((d) => `${d.label} ${d.value} (${pct(d.value)} %)`).join(', ')}`}>
        {xs.map((d, i) => <span key={d.label} className={`is-${d.tone}${sel === i ? ' is-on' : ''}`} style={{ flexGrow: d.value, animationDelay: `${i * 90}ms` }} {...en(i)}>{d.value / total >= 0.07 ? `${pct(d.value)} %` : ''}</span>)}
      </div>
      <ul className="yc-share-cards">
        {xs.map((d, i) => (
          <li key={d.label} className={sel === i ? 'is-on' : undefined} style={{ animationDelay: `${350 + i * 70}ms` }} {...en(i)}>
            <span className="yc-share-n"><i className={`is-${d.tone}`} />{d.label}</span>
            <span className="yc-share-v">{fmt(d.value)}<small>{pct(d.value)} %</small></span>
            {!d.otros && (onPick || onFilter) && (
              <span className="yc-row">
                {onPick && <Button onClick={() => onPick(d.label)} aria-label={`Ver las piezas de ${d.label}`}>Ver</Button>}
                {onFilter && d.label !== SIN_DATO && <Button onClick={() => onFilter(d.label)} aria-label={`Filtrar por ${d.label}`}>Filtrar</Button>}
              </span>
            )}
          </li>
        ))}
      </ul>
    </figure>
  );
}

export interface BulletDatum { label: string; value: number }
/** Bullet (0.85): valor contra meta en una fila, con zonas mal / revisar / bien. `meta` y `revisar` (el piso de «revisar») en la escala de `lo` a 100. */
export function BulletList({ data, meta, revisar, lo = 80, title, subtitle }: Frame & { data: BulletDatum[]; meta: number; revisar: number; lo?: number }) {
  const x = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / (100 - lo)) * 100))}%`;
  return (
    <figure className="yc-chart yc-bullet">
      <figcaption className="yc-chart-title">{title}{subtitle && <span className="yc-chart-sub">{subtitle}</span>}</figcaption>
      <ul style={{ '--rev': x(revisar), '--meta': x(meta) } as CSSProperties}>
        {data.map((d) => {
          const tono = d.value >= meta ? 'ok' : d.value >= revisar ? 'warn' : 'bad';
          return (
            <li key={d.label} aria-label={`${d.label}: ${fmt(d.value)} %, meta ${fmt(meta)} %`}>
              <span className="yc-bullet-k">{d.label}</span>
              <span className="yc-bullet-t" aria-hidden><i className={`is-${tono}`} style={{ width: x(d.value) }} /><b /></span>
              <strong className={`is-${tono}`}>{fmt(d.value)}%</strong>
            </li>
          );
        })}
      </ul>
      <p className="yc-bullet-leg"><span className="is-bad">&lt; {fmt(revisar)} mal</span> · <span className="is-warn">{fmt(revisar)}–{fmt(meta)} revisar</span> · <span className="is-ok">≥ {fmt(meta)} bien</span> · ▍ meta</p>
    </figure>
  );
}
