// Inicio: elegir área en el menú giratorio. Recuerda la última área en este navegador.
import { useNavigate } from 'react-router-dom';
import { AreaWheel } from '../components/AreaWheel.tsx';
import { areasDe } from '../areas.ts';
import { useApp } from '../store.ts';
import { PageHead } from './Layout.tsx';
import { useT } from '../lib/i18n.ts';

const KEY = 'yc-area';
const ultima = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };

export default function Areas() {
  const files = useApp((s) => s.files), go = useNavigate(), t = useT();
  const areas = areasDe(useApp((s) => s.cuenta.areas));
  const meta = (fs: string[]) => {
    const l = fs.map((f) => files[f as keyof typeof files]).filter(Boolean);
    return l.length ? `${l.length} archivo${l.length === 1 ? '' : 's'} cargado${l.length === 1 ? '' : 's'} · ${l.map((f) => f!.name).join(', ')}` : t('Sin archivos cargados');
  };
  const enter = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* sin almacenamiento: no se recuerda */ } go(`/${id}`); };
  return (
    <>
      <PageHead title="¿En qué área trabajas?" sub="Cada área tiene su carga, su validación, sus vistas, su historial y sus descargas. Gira con las flechas o haz clic en una tarjeta." />
      {!areas.length && <p className="app-empty">Tu cuenta no tiene áreas asignadas: pídelas a un administrador.</p>}
      {!!areas.length && <AreaWheel areas={areas.map((a) => ({ id: a.id, name: a.name, hint: t(a.hint), icon: a.icon, meta: meta(a.files) }))} onEnter={enter}
        start={((i) => (i < 0 ? Math.min(1, areas.length - 1) : i))(areas.findIndex((a) => a.id === ultima()))} label={t('Áreas')} />}
    </>
  );
}
