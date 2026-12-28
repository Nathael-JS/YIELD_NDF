// El HTML descargable de Subensambles: una página completa en un archivo, con sus datos dentro. Se compila aparte (vite.config.ts, `virtual:informe`)
// y usa las mismas cuentas que la app (`src/lib/empaque.ts`). Lee otro archivo en el navegador y guarda una copia nueva; no se conecta a nada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import VistaSub from '../areas/wip/VistaSub.tsx';
import type { VerSub } from '../areas/wip/MatrizSub.tsx';
import { Button } from '../components/ui.tsx';
import { download } from '../lib/download.ts';
import { readTotal, relevo, SIN_FILTRO, SUBTOTAL_COLUMNAS, type PiezaSub } from '../lib/empaque.ts';
import { traducirPagina } from '../lib/traducir.ts';
import { parseFile, soloColumnas } from '../lib/files.ts';
import type { LoadedFile } from '../store.ts';

const n = (x: number) => x.toLocaleString('es-MX');
const original = document.documentElement.outerHTML; // antes de dibujar: de aquí sale la copia actualizada

function Informe({ inicial }: { inicial: LoadedFile }) {
  const [f, setF] = useState(inicial), [filtro, setFiltro] = useState(SIN_FILTRO), [idioma, setIdioma] = useState(document.documentElement.lang === 'en' ? 'en' as const : 'es' as const), [aviso, setAviso] = useState<{ mal: boolean; texto: string }>(), [duda, setDuda] = useState<LoadedFile>();
  const [ver, setVer] = useState<VerSub>(), [leyendo, setLeyendo] = useState(false), [sinGuardar, setSinGuardar] = useState(false), pick = useRef<HTMLInputElement>(null);
  const t = useMemo(() => readTotal(f), [f]), antes = useMemo(() => f.antes && readTotal(f.antes), [f]);
  useEffect(() => { document.documentElement.lang = idioma; traducirPagina(idioma); }, [idioma]);
  const poner = (x: LoadedFile) => { setF(x); setFiltro(SIN_FILTRO); setDuda(undefined); setSinGuardar(true); setAviso({ mal: false, texto: `${x.name} cargado. Guarda una copia para no perderlo al cerrar.` }); };
  const cargar = async (file?: File) => {
    if (!file) return;
    setLeyendo(true); setAviso(undefined); setDuda(undefined);
    try {
      const r = relevo(f, { ...soloColumnas(await parseFile(file), SUBTOTAL_COLUMNAS), name: file.name, loadedAt: '' });
      if (!r.faltan) return poner(r.file);
      setDuda(r.file); setAviso({ mal: true, texto: `En ${file.name} no vienen ${n(r.faltan)} de las ${n(r.de)} piezas que ya tenías. Puede ser un reporte parcial.` });
    } catch (x) { setAviso({ mal: true, texto: x instanceof Error ? x.message : `${file.name}: no se pudo leer` }); } finally { setLeyendo(false); }
  };
  const guardar = () => {
    const doc = new DOMParser().parseFromString(original, 'text/html');
    doc.getElementById('datos')!.textContent = JSON.stringify(f).replace(/</g, '\\u003c');
    doc.documentElement.lang = idioma;
    download(`subensambles-${t.corte.slice(0, 10)}.html`, new Blob([`<!doctype html>\n${doc.documentElement.outerHTML}`], { type: 'text/html' }));
    setSinGuardar(false);
  };
  return (
    <main className="app-main app-pe">
      <header className="app-head"><div><h1>Subensambles por empacar</h1><p>Lo que falta por empacar, por orden y estación</p></div>
        <div className="yc-row"><Button variant="quiet" translate="no" onClick={() => setIdioma(idioma === 'en' ? 'es' : 'en')}>{idioma === 'en' ? 'Español' : 'English'}</Button><input ref={pick} type="file" hidden accept=".xlsx,.csv,.xls" aria-label="Total de subensambles" onChange={(x) => { cargar(x.target.files?.[0]); x.target.value = ''; }} />
          <Button variant={sinGuardar ? 'secondary' : 'primary'} loading={leyendo} onClick={() => pick.current?.click()}>Actualizar con otro archivo</Button>
          <Button variant={sinGuardar ? 'primary' : 'secondary'} onClick={guardar}>Guardar copia</Button></div></header>
      {aviso && <div className="yc-card yc-pad yc-row" role="status"><span>{aviso.texto}</span>{duda && <><Button onClick={() => poner(duda)}>Usarlo de todos modos</Button><Button variant="quiet" onClick={() => { setDuda(undefined); setAviso(undefined); }}>Descartar</Button></>}</div>}
      <VistaSub file={f} t={t} antes={antes} f={filtro} setF={setFiltro} onVer={setVer} />
      <p className="app-muted">Este archivo no se conecta a internet. Contiene las series: compártelo solo con quien pueda verlas.</p>
      {ver && <Series {...ver} onClose={() => setVer(undefined)} />}
    </main>
  );
}

const MAX = 2000; // una ventana con más filas se vuelve lenta
function Series({ titulo, ps, onClose }: { titulo: string; ps: (VerSub['ps'][number] & Partial<Pick<PiezaSub, 'ship' | 'tipo'>> & { desde?: string })[]; onClose: () => void }) {
  const r = useRef<HTMLDialogElement>(null), mov = ps.some((p) => p.desde), ship = ps.some((p) => p.ship);
  useEffect(() => { r.current?.showModal(); }, []);
  return (
    <dialog ref={r} className="yc-card app-det app-ser" aria-labelledby="st" onClose={onClose}>
      <header className="app-det-head"><div><span className="app-item-k">{`${n(ps.length)} ${ps.length === 1 ? 'pieza' : 'piezas'}`}</span><h2 id="st">{titulo}</h2></div><Button variant="quiet" onClick={() => r.current?.close()}>Cerrar</Button></header>
      <div className="yc-table-wrap app-ser-t" tabIndex={0} role="region" aria-label="Lista de series"><table className="yc-table">
        <thead><tr><th scope="col">Serial</th><th scope="col">Orden</th>{mov && <th scope="col">Estaba en</th>}<th scope="col">Estación</th><th scope="col">Estado</th><th scope="col" className="num">Horas</th>{ship && <th scope="col">SHIP_NO</th>}</tr></thead>
        <tbody>{[...ps].sort((a, b) => b.hours - a.hours).slice(0, MAX).map((p) => <tr key={p.serial}><td className="code">{p.serial}</td><td className="code">{p.mo}</td>{mov && <td className="code">{p.desde}</td>}<td className="code">{p.station}</td><td>{p.ship ? 'Empacada' : p.tipo}</td><td className="num">{p.hours.toFixed(1)}</td>{ship && <td className="code">{p.ship}</td>}</tr>)}</tbody>
      </table></div>
      {ps.length > MAX && <p className="app-muted">{`Se muestran las ${n(MAX)} con más tiempo de ${n(ps.length)}.`}</p>}
    </dialog>
  );
}

// flushSync: ya está dibujada cuando el navegador termina de abrir el archivo
flushSync(() => createRoot(document.getElementById('root')!).render(<Informe inicial={JSON.parse(document.getElementById('datos')!.textContent!)} />));
