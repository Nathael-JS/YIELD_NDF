// Subensambles por empacar: la página, con el archivo total cargado. Las cuentas están en `src/lib/empaque.ts`, lo que se ve en `VistaSub.tsx`
// y los filtros en la dirección después de «#», para compartir la vista.
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui.tsx';
import type { SubDia } from '../../lib/db.ts';
import { download } from '../../lib/download.ts';
import { CAMPOS_SUB, readTotal } from '../../lib/empaque.ts';
import { useFiltroUrl } from '../../lib/filtro.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp, type LoadedFile } from '../../store.ts';
import type { VerSub } from './MatrizSub.tsx';
import SubHistorial from './SubHistorial.tsx';
import VistaSub from './VistaSub.tsx';
import { OtrasAreas, Seriales } from './wipParts.tsx';

/** El HTML con sus datos dentro (`src/informe/subensambles.tsx`): se compila con la app y solo se baja al pedirlo. */
async function bajarHtml(file: LoadedFile, corte: string) {
  const [{ default: js }, { htmlDoc }] = await Promise.all([import('virtual:informe'), import('../../pages/report.tsx')]);
  const h = htmlDoc('Subensambles por empacar', `<div id="root"></div><script type="application/json" id="datos">${JSON.stringify(file).replace(/</g, '\\u003c')}</script>`, js.replace(/<\/script/gi, '<\\/script'));
  download(`subensambles-${corte.slice(0, 10)}.html`, new Blob([h.replace('<html lang="es"', `<html lang="${useApp.getState().idioma}"`)], { type: 'text/html' }));
}

export default function PorEmpacar({ file, dias, err, vista }: { file: LoadedFile; dias?: SubDia[]; err?: string; /** El selector de vista, si también hay vínculos. */ vista?: ReactNode }) {
  const t = useMemo(() => readTotal(file), [file]), antes = useMemo(() => file.antes && readTotal(file.antes), [file]), [f, setF] = useFiltroUrl(CAMPOS_SUB);
  const [ver, setVer] = useState<VerSub>(), [html, setHtml] = useState<'busy' | 'mal'>(), idioma = useApp((s) => s.idioma), setIdioma = useApp((s) => s.setIdioma);
  const carga = <Link to="/wip/carga">Cargar archivos</Link>, head = <PageHead title="Subensambles" sub="Lo que falta por empacar, por orden y estación">
    <Button variant="quiet" translate="no" onClick={() => setIdioma(idioma === 'en' ? 'es' : 'en')}>{idioma === 'en' ? 'Español' : 'English'}</Button>
    {t.piezas.length > 0 && !t.missing.length && <Button variant="secondary" loading={html === 'busy'} onClick={() => { setHtml('busy'); bajarHtml(file, t.corte).then(() => setHtml(undefined), () => setHtml('mal')); }}>Descargar HTML</Button>}
    <Link className="yc-btn yc-btn-secondary" to="/wip/ensambles">Stock y ensamble</Link></PageHead>;
  if (t.missing.length || !t.piezas.length) return <>{head}{vista}<p className="yc-card app-empty"><span>{t.missing.length ? `Al archivo le faltan columnas: ${t.missing.join(', ')}` : 'El archivo no trae piezas con serie, estación y fecha'}</span>. Revísalo en {carga}.</p></>;
  return (
    <div className="app-pe">
      {head}
      {vista}
      {html === 'mal' && <p className="app-muted" role="alert">No se pudo generar el HTML. Revisa la conexión y vuelve a intentarlo.</p>}
      <VistaSub file={file} t={t} antes={antes} f={f} setF={setF} onVer={setVer} extra={<OtrasAreas mos={f.mo} />} />
      <SubHistorial todas={dias} err={err} mos={f.mo} />
      {ver && <Seriales titulo={ver.titulo} ps={ver.ps} onClose={() => setVer(undefined)} />}
    </div>
  );
}
