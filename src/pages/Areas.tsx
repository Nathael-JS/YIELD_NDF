// Inicio: elegir área. Todas a la vista en bento; la última usada (se recuerda en este navegador) va a lo ancho y primero.
import { Link } from 'react-router-dom';
import type { CSSProperties, PointerEvent } from 'react';
import { areasDe } from '../areas.ts';
import { useApp } from '../store.ts';
import { PageHead } from './Layout.tsx';
import { useT } from '../lib/i18n.ts';

const KEY = 'yc-area';
const ultima = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
const recordar = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento: no se recuerda */ } };
// luz que sigue al cursor dentro de la tarjeta
const luz = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`); };

export default function Areas() {
  const files = useApp((s) => s.files), user = useApp((s) => s.user), t = useT();
  const todas = areasDe(useApp((s) => s.cuenta.areas)), u = ultima();
  // el orden de los atajos (1, 2, 3) es el del menú de áreas; la última usada solo se agranda y va primero
  const areas = todas.map((a, i) => ({ a, k: i + 1 })).sort((x, y) => Number(y.a.id === u) - Number(x.a.id === u));
  const hora = new Date().getHours(), saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  return (
    <>
      <PageHead title={`${t(saludo)}${user ? `, ${user.split(/[\s.@]/)[0]}` : ''}`} sub="¿En qué área trabajas hoy? Cada una tiene su carga, su validación, sus vistas, su historial y sus descargas." />
      {!areas.length && <p className="app-empty">Tu cuenta no tiene áreas asignadas: pídelas a un administrador.</p>}
      <ul className="app-areas-grid">
        {areas.map(({ a, k }) => {
          const cargados = a.files.filter((f) => files[f]);
          return (
            <li key={a.id} className={a.id === u ? 'is-ultima' : undefined} style={{ '--i': k } as CSSProperties}>
              <Link to={`/${a.id}`} className="yc-card app-area-card" onClick={() => recordar(a.id)} onPointerMove={luz} aria-keyshortcuts={String(k)}>
                <span className="app-area-top">
                  <span className="app-area-ico"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path d={a.icon} /></svg></span>
                  {a.id === u && <span className="yc-badge yc-badge-info">{t('Última')}</span>}
                  <kbd aria-hidden>{k}</kbd>
                </span>
                <strong>{a.name}</strong>
                <span className="app-area-hint">{t(a.hint)}</span>
                <span className="app-area-files">
                  {!a.files.length ? <span><i />{t('Se trabaja desde la base')}</span>
                    : cargados.length ? cargados.map((f) => <span key={f} className="is-ok"><i />{f} · {files[f]!.loadedAt}</span>)
                    : <span><i />{t('Sin archivos cargados')}</span>}
                </span>
                <span className="app-area-go">{t('Entrar')} <span aria-hidden>→</span></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
