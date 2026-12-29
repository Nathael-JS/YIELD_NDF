// Primitivos del sistema de diseño (2.62). El fondo y la luz están en fondo.tsx.
import type { ComponentProps, Key, ReactNode } from 'react';

export type Tono = 'info' | 'wip' | 'yield' | 'faults';
const TEXTO: Record<Tono, string> = { info: 'text-blue-fg', wip: 'text-amber-fg', yield: 'text-green-fg', faults: 'text-red-fg' };
const PUNTO: Record<Tono, string> = { info: 'bg-blue', wip: 'bg-amber', yield: 'bg-green', faults: 'bg-red' };
const VIDRIO = {
  1: 'bg-glass-1 border-edge-1 backdrop-blur-1',
  2: 'bg-glass-2 border-edge-2 backdrop-blur-2 shadow-panel',
  3: 'bg-glass-3 border-edge-3 backdrop-blur-3 shadow-panel hover:border-blue focus-within:border-blue',
};

/** Superficie de vidrio. 1: agrupa; 2: panel principal; 3: interactivo (borde azul con el cursor o el foco).
 * @example <GlassPanel level={2} className="p-6">…</GlassPanel> */
export function GlassPanel({ level = 1, className = '', ...resto }: ComponentProps<'div'> & { level?: 1 | 2 | 3 }) {
  return <div className={`rounded-xl border ${VIDRIO[level]} ${className}`} {...resto} />;
}

/** Marco de una página: tipografía, color y márgenes. `centered`: contenido al centro de la pantalla.
 * @example <PageShell as="main" centered>…</PageShell> */
export function PageShell({ as: Tag = 'div', centered, className = '', children }: { as?: 'div' | 'main'; centered?: boolean; className?: string; children: ReactNode }) {
  return <Tag className={`font-sans text-sm text-fg ${centered ? 'grid min-h-dvh place-items-center p-4' : 'grid gap-6'} ${className}`}>{children}</Tag>;
}

/** Título de sección con su acento, una nota y acciones a la derecha.
 * @example <SectionHeader title="Por etapa" hint="Corte de las 14:00" tone="wip" actions={<Button>Exportar</Button>} /> */
export function SectionHeader({ title, hint, tone = 'info', actions, as: H = 'h2' }: { title: string; hint?: ReactNode; tone?: Tono; actions?: ReactNode; as?: 'h1' | 'h2' | 'h3' }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="grid gap-1">
        <H className={`m-0 flex items-center gap-2 font-semibold tracking-tight ${H === 'h1' ? 'text-xl' : 'text-lg'}`}><span className={`size-2 rounded-full ${PUNTO[tone]}`} aria-hidden />{title}</H>
        {hint && <p className="m-0 text-sm text-fg-2">{hint}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Indicador. El número va en el color del texto; con `tone`, en su acento (solo si el estado lo pide). Con `onClick` es un botón que abre su detalle.
 * @example <KpiCard label="FPY" value="96.4 %" hint="Meta 95 %" tone="yield" /> */
export function KpiCard({ label, value, hint, tone, onClick }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tono; onClick?: () => void }) {
  const C = onClick ? 'button' : 'div';
  return (
    <C {...(onClick && { type: 'button', onClick, 'aria-haspopup': 'dialog' })} className={`grid content-start gap-2 rounded-lg border border-edge-2 bg-data p-4 text-left font-sans text-fg ${onClick ? 'cursor-pointer hover:border-blue' : ''}`}>
      <span className="text-sm text-fg-2">{label}</span>
      <b className={`font-mono text-2xl font-semibold tabular-nums ${tone ? TEXTO[tone] : ''}`}>{value}</b>
      {hint && <span className="text-xs text-fg-2">{hint}</span>}
    </C>
  );
}

/** El cambio contra otro periodo, para el `hint` de KpiCard: ▲/▼, en verde si es bueno y en rojo si no.
 * @example <Cambio delta={-0.3} unit=" pts" good={false} label="vs. periodo anterior" /> */
export function Cambio({ delta, unit = '', good, label }: { delta: number; unit?: string; good: boolean; label: string }) {
  return <><span className={good ? 'text-green-fg' : 'text-red-fg'}>{(delta > 0 ? '▲ ' : delta < 0 ? '▼ ' : '') + Math.abs(delta).toLocaleString('es-MX') + unit}</span> <span>{label}</span></>;
}

export interface Columna<T> { key: string; header: ReactNode; cell: (fila: T) => ReactNode; /** cifras: a la derecha y en mono */ num?: boolean }
/** Tabla base: encabezado fijo, cifras alineadas, y sus estados vacío y cargando. La primera columna es el encabezado de la fila.
 * @example <DataTable label="Estaciones" rows={filas} rowKey={(f) => f.id} columns={[{ key: 'st', header: 'Estación', cell: (f) => f.st }, { key: 'n', header: 'Piezas', num: true, cell: (f) => f.n }]} /> */
export function DataTable<T>({ label, columns, rows, rowKey, loading, empty = 'Sin datos' }: { label: string; columns: Columna<T>[]; rows: T[]; rowKey: (fila: T) => Key; loading?: boolean; empty?: ReactNode }) {
  const lado = (c: Columna<T>) => (c.num ? 'text-right font-mono tabular-nums' : 'text-left');
  return (
    <div className="overflow-auto rounded-lg border border-edge-1 bg-data" tabIndex={0} role="region" aria-label={label} aria-busy={loading || undefined}>
      <table className="w-full border-collapse text-sm">
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={`sticky top-0 h-10 bg-bg px-4 text-xs font-medium whitespace-nowrap text-fg-2 ${lado(c)}`}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.length > 0 && !loading ? rows.map((f) => (
            <tr key={rowKey(f)} className="hover:bg-glass-2">
              {columns.map((c, i) => { const C = i ? 'td' : 'th'; return <C key={c.key} scope={i ? undefined : 'row'} className={`h-10 border-t border-edge-1 px-4 font-normal ${lado(c)}`}>{c.cell(f)}</C>; })}
            </tr>
          )) : <tr><td colSpan={columns.length} className="h-24 px-4 text-center text-fg-2">{loading ? 'Cargando…' : empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
