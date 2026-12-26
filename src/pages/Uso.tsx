// Base de datos (administrador): qué páginas se abren y cuáles no, para decidir qué quitar del menú. Solo conteos, sin usuarios.
import { useEffect, useState } from 'react';
import { loadUso, type UsoPagina } from '../lib/db.ts';
import { shortDay } from '../lib/tcqs.ts';
import { PAGINAS } from '../lib/uso.ts';

export default function Uso() {
  const [d, setD] = useState<{ paginas: UsoPagina[]; desde: string | null; dias: number }>(), [msg, setMsg] = useState<string>();
  useEffect(() => { loadUso().then(setD, (e) => setMsg(e.message)); }, []);
  const n = new Map(d?.paginas.map((p) => [p.pagina, p.visitas]));
  const xs = PAGINAS.map((p) => ({ ...p, n: n.get(p.to) ?? 0 })).sort((a, b) => b.n - a.n), con = xs.filter((p) => p.n > 0), sin = xs.filter((p) => !p.n && p.menu && !p.to.endsWith('/carga')); // sin Cargar archivos el área no sirve: no se propone quitarla
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="uso-t">
      <h2 id="uso-t" className="app-h3">Uso de las páginas</h2>
      <p className="app-muted">Visitas de los últimos 30 días. Se cuenta la página, no quién la abrió.</p>
      {msg && <p role="alert" className="app-muted">{msg}</p>}
      {d && !con.length && <p className="app-muted">Todavía no hay visitas contadas.</p>}
      {con.length > 0 && (
        <ul className="app-ml-tipos">
          {con.map((p) => <li key={p.to}><span>{p.nombre} › <span>{p.label}</span></span><i aria-hidden style={{ inlineSize: `${(p.n / con[0].n) * 100}%` }} /><b className="app-mono">{p.n.toLocaleString('es-MX')}</b></li>)}
        </ul>
      )}
      {/* con pocos días, una página que se usa una vez por semana parecería abandonada */}
      {d?.desde && (d.dias < 14
        ? <p className="app-muted">{`Se cuenta desde el ${shortDay(d.desde)}. Con 14 días dirá qué páginas del menú no se usan.`}</p>
        : sin.length > 0 && <p><strong>Nadie las abrió: se podrían quitar del menú</strong> <span className="app-muted">{sin.map((p, i) => <span key={p.to}>{i > 0 && ' · '}{p.nombre} › <span>{p.label}</span></span>)}</span></p>)}
    </section>
  );
}
