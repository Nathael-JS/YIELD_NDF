// Campana del menú superior: avisos del administrador (vaciado programado: brilla hasta que se abre o se vacía) y novedades de versión.
// Junto a ella, el recordatorio de carga del WIP: un aviso temporal dentro del turno si el último WIP de la cuenta es más viejo que
// los minutos del ajuste. El usuario no ve el cronómetro; el administrador sí (y lo cambia en Base de datos).
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { avisoAccion, loadAvisos, type Recordatorio as Ajuste } from '../lib/db.ts';
import { mayor } from '../lib/novedades.ts';
import { useApp } from '../store.ts';
import { Icon } from './Layout.tsx';
import { useT } from '../lib/i18n.ts';

const Novedades = lazy(() => import('./Novedades.tsx'));
const VISTO = 'yc-novedades'; // última versión que este navegador ya vio
const leerVisto = () => { try { return localStorage.getItem(VISTO) ?? ''; } catch { return ''; } };
const AVISOS = 'yc-avisos-vistos'; // el último aviso que se abrió: deja de brillar
const RESP = 'yc-respuestas-vistas'; // la última respuesta del administrador que se vio en el buzón
const leerResp = () => { try { return Number(localStorage.getItem(RESP) ?? 0); } catch { return 0; } };
const leerAvisos = () => { try { return Number(localStorage.getItem(AVISOS) ?? 0); } catch { return 0; } };
const guardar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento: se vuelve a avisar */ } };

/** En turno (07:00–22:30, hora de la PC) y pasado el tiempo desde el último WIP o desde «Más tarde». */
export function tocaRecordar(ahora: number, ultimo: number, posponer: number, minutos: number) {
  const d = new Date(ahora), m = d.getHours() * 60 + d.getMinutes();
  return m >= 7 * 60 && m < 22 * 60 + 30 && ahora >= Math.max(ultimo + minutos * 6e4, posponer);
}

function Recordatorio({ ajuste, ultimo, admin }: { ajuste?: Ajuste; ultimo: number; admin: boolean }) {
  const [ahora, setAhora] = useState(Date.now()), [posponer, setPosponer] = useState(0), t = useT();
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), admin ? 1000 : 30e3); return () => clearInterval(t); }, [admin]);
  // el aviso solo dentro del área WIP (en Yield o Pallets estorbaba); el cronómetro del administrador, en todas
  const enWip = useLocation().pathname.startsWith('/wip');
  const toca = !!ajuste?.activo && tocaRecordar(ahora, ultimo, posponer, ajuste.minutos), min = (ajuste?.minutos ?? 60) * 6e4;
  // temporal: se va solo a los 30 s y vuelve en otro ciclo
  useEffect(() => { if (!toca) return; const t = setTimeout(() => setPosponer(Date.now() + min), 30e3); return () => clearTimeout(t); }, [toca, min]);
  const falta = Math.max(0, Math.max(ultimo + min, posponer) - ahora), mmss = `${Math.floor(falta / 6e4)}:${String(Math.floor(falta / 1e3) % 60).padStart(2, '0')}`;
  return (
    <>
      {admin && ajuste && <Link to="/base#recordatorio" className="app-crono" title="Próximo recordatorio de carga (solo lo ve un administrador)">{ajuste.activo ? (toca ? 'ahora' : mmss) : 'apagado'}</Link>}
      {toca && enWip && (
        <div className="yc-card app-recordatorio" role="status">
          <b>{t('Recuerda cargar el WIP')}</b>
          <span className="app-muted">El último que cargaste tiene más de {ajuste!.minutos} min. Sirve el WIP total o el de una sola orden (MO).</span>
          <span className="yc-row">
            <Link className="yc-btn yc-btn-primary" to="/wip/carga" onClick={() => setPosponer(Date.now() + min)}>{t('Cargar ahora')}</Link>
            <button type="button" className="yc-btn yc-btn-quiet" onClick={() => setPosponer(Date.now() + min)}>{t('Más tarde')}</button>
          </span>
        </div>
      )}
    </>
  );
}

export default function Campana() {
  const admin = useApp((s) => s.admin), cargado = useApp((s) => s.files.WIP?.loadedAt);
  const [d, setD] = useState<Awaited<ReturnType<typeof loadAvisos>>>(), [vistoResp, setVistoResp] = useState(leerResp), [respAntes, setRespAntes] = useState(0);
  const [visto, setVisto] = useState(leerVisto), [vistoAviso, setVistoAviso] = useState(leerAvisos), [abierto, setAbierto] = useState<string>();
  // cada 5 min y al cargar un WIP (para que el recordatorio vuelva a contar)
  useEffect(() => { const f = () => loadAvisos().then(setD, () => {}); f(); const t = setInterval(f, 5 * 60e3); return () => clearInterval(t); }, [cargado]);
  const avisos = d?.avisos ?? [], respuestas = d?.respuestas ?? [], ultimaResp = Math.max(0, ...respuestas.map((r) => Date.parse(r.respondido)));
  const brilla = avisos.some((a) => a.id > vistoAviso) || ultimaResp > vistoResp, nuevo = !visto || mayor(__VERSION__, visto);
  const abrir = () => {
    setAbierto(visto); setVisto(__VERSION__); guardar(VISTO, __VERSION__);
    const id = Math.max(0, ...avisos.map((a) => a.id)); setVistoAviso(id); guardar(AVISOS, String(id));
    setRespAntes(vistoResp); setVistoResp(ultimaResp); guardar(RESP, String(ultimaResp));
  };
  const vaciarCampana = () => avisoAccion({ accion: 'limpiar' }).then(() => setD((x) => x && { ...x, avisos: [] }), () => {});
  const etiqueta = brilla ? 'Notificaciones: hay avisos o respuestas sin ver' : nuevo ? `Notificaciones: hay una versión nueva (${__VERSION__})` : 'Notificaciones';
  return (
    <>
      <Recordatorio ajuste={d?.recordatorio} ultimo={d?.ultimo ? Date.parse(d.ultimo) : 0} admin={admin} />
      <button type="button" className={`app-nov-btn${brilla ? ' is-glow' : ''}`} onClick={abrir} aria-label={etiqueta} title="Notificaciones">
        <Icon key={`${vistoAviso}-${avisos.length}-${ultimaResp}`} d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4" />{(nuevo || brilla) && <i aria-hidden>{avisos.filter((a) => a.id > vistoAviso).length + Number(ultimaResp > vistoResp) + Number(nuevo) || ''}</i>}
      </button>
      {abierto !== undefined && <Suspense fallback={null}><Novedades visto={abierto} vistoResp={respAntes} avisos={avisos} respuestas={respuestas} onVaciar={vaciarCampana} onClose={() => setAbierto(undefined)} /></Suspense>}
    </>
  );
}
