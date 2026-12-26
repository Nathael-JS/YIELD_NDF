// Inicio: elegir área. Todas a la vista en bento; la última usada (se recuerda en este navegador) va a lo ancho y primero.
import { Link } from 'react-router-dom';
import { useState, type CSSProperties } from 'react';
import { areasDe } from '../areas.ts';
import { useApp } from '../store.ts';
import { Icon, PageHead } from './Layout.tsx';
import { useT } from '../lib/i18n.ts';
import { habituales, leerVisitas, PAGINAS } from '../lib/uso.ts';

const KEY = 'yc-area'; // Layout la guarda al entrar a un área
const ultima = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };

export default function Areas() {
  const files = useApp((s) => s.files), t = useT();
  const todas = areasDe(useApp((s) => s.cuenta.areas)), u = ultima();
  // el asistente: lo que esta cuenta suele abrir a esta hora en este navegador. Los resúmenes no: ya son las tarjetas
  const usuario = useApp((s) => s.cuenta.usuario);
  const [suele] = useState(() => (usuario ? habituales(leerVisitas(usuario).filter(([, p]) => PAGINAS.some((x) => x.to === p && x.to !== `/${x.area}` && todas.some((a) => a.id === x.area))), Date.now()) : []));
  // el orden de los atajos (1, 2, 3) es el del menú de áreas; la última usada solo se agranda y va primero
  const areas = todas.map((a, i) => ({ a, k: i + 1 })).sort((x, y) => Number(y.a.id === u) - Number(x.a.id === u));
  return (
    <>
      <PageHead title="Áreas" sub="Elige un área para empezar" />
      {!areas.length && <p className="app-empty">Tu cuenta no tiene áreas asignadas: pídelas a un administrador.</p>}
      {suele.length > 0 && (
        <nav className="app-suele" aria-labelledby="suele-t">
          <h2 id="suele-t" className="app-muted">Sueles abrir a esta hora</h2>
          {suele.map(({ pagina, dias }) => { const p = PAGINAS.find((x) => x.to === pagina)!; return <Link key={pagina} to={pagina} className="yc-btn yc-btn-secondary" title={`${dias} de los últimos 28 días`}><Icon d={p.icon} />{p.nombre} › <span>{p.label}</span></Link>; })}
        </nav>
      )}
      <ul className="app-areas-grid">
        {areas.map(({ a, k }) => {
          const cargados = a.files.filter((f) => files[f]);
          return (
            <li key={a.id} className={a.id === u ? 'is-ultima' : undefined} style={{ '--i': k } as CSSProperties}>
              <Link to={`/${a.id}`} className="yc-card app-area-card" aria-keyshortcuts={String(k)}>
                <span className="app-area-top">
                  <span className="app-area-ico"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path d={a.icon} /></svg></span>
                  {a.id === u && <span className="yc-badge yc-badge-info">{t('Última')}</span>}
                  <kbd aria-hidden>{k}</kbd>
                </span>
                <strong>{a.name}</strong>
                <span className="app-area-hint">{t(a.hint)}</span>
                <span className="app-area-pie">
                <span className="app-area-files">
                  {!a.files.length ? <span><i />{t('Se trabaja desde la base')}</span>
                    : cargados.length ? cargados.map((f) => <span key={f} className="is-ok"><i />{f === 'WIPMO' ? 'WIP por orden' : f} · {files[f]!.loadedAt}</span>)
                    : <span><i />{t('Sin archivos cargados')}</span>}
                </span>
                <span className="app-area-go">{t('Entrar')} <span aria-hidden>→</span></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
