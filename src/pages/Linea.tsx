// Chat «Línea» (fase 7): un canal para toda la planta en un panel a la derecha, sin salir de la página. Sin websockets: la app
// pregunta cada 5 s con el panel abierto y cada 30 s cerrado (para el contador). Los avisos del administrador van fijos arriba.
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { enviarChat, loadAvisos, loadChat, type Aviso, type MensajeChat } from '../lib/db.ts';
import { useApp } from '../store.ts';
import { Icon } from './Layout.tsx';
import { Button } from '../components/ui.tsx';
import { useT } from '../lib/i18n.ts';

const VISTO = 'yc-linea-visto'; // el último mensaje que este navegador ya vio
const leer = () => { try { const v = localStorage.getItem(VISTO); return v === null ? -1 : Number(v); } catch { return -1; } }; // -1: navegador nuevo
const iniciales = (n: string) => n.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
// fecha y hora en el idioma de la app («Hoy» lo traduce la página)
const dia = (s: string, loc: string) => { const d = new Date(s); return d.toDateString() === new Date().toDateString() ? 'Hoy' : d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }); };
const hora = (s: string, loc: string) => new Date(s).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', hour12: false });

export default function Linea() {
  const yo = useApp((s) => s.cuenta.usuario), t = useT();
  const loc = useApp((s) => s.idioma) === 'en' ? 'en-US' : 'es-MX';
  const [ms, setMs] = useState<MensajeChat[]>([]), [abierto, setAbierto] = useState(false), [visto, setVisto] = useState(leer);
  const [texto, setTexto] = useState(''), [enviando, setEnviando] = useState(false), [error, setError] = useState(''), [avisos, setAvisos] = useState<Aviso[]>([]);
  const fin = useRef<HTMLDivElement>(null), ultimo = useRef(0);
  const traer = () => document.hidden ? Promise.resolve() : loadChat(ultimo.current).then(({ mensajes }) => {
    if (!mensajes.length) return;
    ultimo.current = mensajes[mensajes.length - 1].id;
    setVisto((v) => (v < 0 ? ultimo.current : v)); // navegador nuevo: lo anterior no cuenta como nuevo
    setMs((xs) => [...xs, ...mensajes.filter((m) => !xs.some((x) => x.id === m.id))].slice(-200));
  }, () => {});
  useEffect(() => {
    traer(); const t = setInterval(traer, abierto ? 5e3 : 30e3); // con la pestaña oculta no pregunta; al volver, trae lo nuevo
    document.addEventListener('visibilitychange', traer); return () => { clearInterval(t); document.removeEventListener('visibilitychange', traer); };
  }, [abierto]);
  useEffect(() => { if (abierto) loadAvisos().then((d) => setAvisos(d.avisos.filter((a) => a.tipo === 'vaciado')), () => {}); }, [abierto]);
  // abierto: lo nuevo queda visto y se baja al final
  useEffect(() => {
    if (!abierto || !ms.length) return;
    const id = ms[ms.length - 1].id; setVisto(id); try { localStorage.setItem(VISTO, String(id)); } catch { /* se vuelve a contar */ }
    fin.current?.scrollIntoView({ block: 'end' });
  }, [abierto, ms]);
  const nuevos = visto < 0 ? 0 : ms.filter((m) => m.id > visto && m.usuario !== yo).length;
  const enviar = (e: React.FormEvent) => {
    e.preventDefault(); if (!texto.trim() || enviando) return;
    setEnviando(true);
    enviarChat(texto).then(() => { setTexto(''); setError(''); traer(); }, (e) => setError(e.message)).finally(() => setEnviando(false));
  };
  return (
    <>
      <button type="button" className="app-nov-btn" aria-expanded={abierto} aria-controls="app-linea" onClick={() => setAbierto(!abierto)}
        aria-label={nuevos ? `Línea: ${nuevos} mensaje${nuevos === 1 ? '' : 's'} nuevo${nuevos === 1 ? '' : 's'}` : 'Línea'} title="Línea">
        <Icon d="M4 5h16v11H9l-5 4z" />{nuevos > 0 && <b className="app-linea-n" aria-hidden>{nuevos > 9 ? '9+' : nuevos}</b>}
      </button>
      {abierto && createPortal(
        <aside id="app-linea" className="app-linea" aria-label="Línea" onKeyDown={(e) => e.key === 'Escape' && setAbierto(false)}>
          <header>
            <span className="app-linea-ico"><Icon d="M4 5h16v11H9l-5 4z" /></span>
            <div><b>Línea</b><small className="app-muted">Los mensajes se borran a los 30 días</small></div>
            <button type="button" className="yc-btn yc-btn-quiet app-linea-x" onClick={() => setAbierto(false)} aria-label={t('Cerrar')} title={t('Cerrar')}><Icon d="M6 6l12 12M18 6L6 18" /></button>
          </header>
          <div className="app-linea-lista" aria-live="polite">
            {avisos.map((a) => <div key={a.id} className="app-linea-aviso"><small>Aviso · {a.autor}</small>{a.texto}</div>)}
            {!ms.length && <div className="app-linea-vacio"><span><Icon d="M4 5h16v11H9l-5 4z" /></span><b>Sin mensajes todavía</b><p className="app-muted">Escribe a toda la planta desde aquí.</p></div>}
            {ms.map((m, i) => {
              // burbuja propia a la derecha; seguidos del mismo autor el mismo día van juntos y sin repetir nombre
              const mio = m.usuario === yo, d = dia(m.creado, loc), nuevoDia = i === 0 || dia(ms[i - 1].creado, loc) !== d, seguido = !nuevoDia && ms[i - 1].usuario === m.usuario;
              return (
                <Fragment key={m.id}>
                  {nuevoDia && <p className="app-linea-dia">{d}</p>}
                  <div className={`app-linea-msg${mio ? ' is-mio' : ''}${seguido ? ' is-seguido' : ''}`}>
                    {!mio && <span className="app-avatar" aria-hidden>{iniciales(m.nombre)}</span>}
                    <div className="app-linea-burbuja"><b className={mio || seguido ? 'yc-sr-only' : undefined}>{m.nombre}</b><p>{m.texto}</p><time className="app-mono">{hora(m.creado, loc)}</time></div>
                  </div>
                </Fragment>
              );
            })}
            <div ref={fin} />
          </div>
          <form onSubmit={enviar}>
            {error && <p className="app-muted" role="alert">{error}</p>}
            <input className="yc-input" value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe a la línea" aria-label="Mensaje" autoFocus />
            <Button variant="primary" type="submit" disabled={!texto.trim() || enviando} loading={enviando} aria-label={t('Enviar')} title={t('Enviar')}>{!enviando && <Icon d="M4 12l16-8-6 16-3-7z" />}</Button>
          </form>
        </aside>,
        document.body, // fuera del menú superior: su backdrop-filter encierra a los position: fixed
      )}
    </>
  );
}
