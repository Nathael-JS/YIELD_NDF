// El HTML descargable de Subensambles: una página completa en un archivo, con sus datos dentro. Se compila aparte (vite.config.ts, `virtual:informe`)
// y usa las mismas cuentas que la app (`src/lib/empaque.ts`). Lee otro archivo en el navegador y guarda una copia nueva; no se conecta a nada.
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import CambiosSub, { Num } from '../areas/wip/CambiosSub.tsx';
import { Button, KpiTile, MultiSelect } from '../components/ui.tsx';
import { download } from '../lib/download.ts';
import { ESTADOS, porEmpacar, readTotal, relevo, SIN_FILTRO, SUBTOTAL_COLUMNAS, type PiezaSub } from '../lib/empaque.ts';
import { parseFile, soloColumnas } from '../lib/files.ts';
import type { LoadedFile } from '../store.ts';

const n = (x: number) => x.toLocaleString('es-MX');
const original = document.documentElement.outerHTML; // antes de dibujar: de aquí sale la copia actualizada

function Informe({ inicial }: { inicial: LoadedFile }) {
  const [f, setF] = useState(inicial), [mo, setMo] = useState<string[]>([]), [aviso, setAviso] = useState<{ mal: boolean; texto: string }>(), [duda, setDuda] = useState<LoadedFile>();
  const [ver, setVer] = useState<{ titulo: string; ps: PiezaSub[] }>(), [leyendo, setLeyendo] = useState(false), [sinGuardar, setSinGuardar] = useState(false), pick = useRef<HTMLInputElement>(null);
  const t = useMemo(() => readTotal(f), [f]), antes = useMemo(() => f.antes && readTotal(f.antes), [f]), e = useMemo(() => porEmpacar(t, { ...SIN_FILTRO, mo }), [t, mo]);
  const poner = (x: LoadedFile) => { setF(x); setMo([]); setDuda(undefined); setSinGuardar(true); setAviso({ mal: false, texto: `${x.name} cargado. Guarda una copia para no perderlo al cerrar.` }); };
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
    download(`subensambles-${t.corte.slice(0, 10)}.html`, new Blob([`<!doctype html>\n${doc.documentElement.outerHTML}`], { type: 'text/html' }));
    setSinGuardar(false);
  };
  const faltaban = (mo: string, model: string) => antes!.piezas.filter((p) => !p.ship && p.mo === mo && p.model === model).length;
  return (
    <main className="app-main app-pe">
      <header className="app-head"><div><h1>Subensambles por empacar</h1><p><span>{`Datos al ${t.corte.slice(0, 16)}`}</span>{' · '}<span>{f.name}</span></p></div>
        <div className="yc-row"><input ref={pick} type="file" hidden accept=".xlsx,.csv,.xls" aria-label="Total de subensambles" onChange={(x) => { cargar(x.target.files?.[0]); x.target.value = ''; }} />
          <Button variant={sinGuardar ? 'secondary' : 'primary'} loading={leyendo} onClick={() => pick.current?.click()}>Actualizar con otro archivo</Button>
          <Button variant={sinGuardar ? 'primary' : 'secondary'} onClick={guardar}>Guardar copia</Button></div></header>
      {aviso && <div className="yc-card yc-pad yc-row" role="status"><span>{aviso.texto}</span>{duda && <><Button onClick={() => poner(duda)}>Usarlo de todos modos</Button><Button variant="quiet" onClick={() => { setDuda(undefined); setAviso(undefined); }}>Descartar</Button></>}</div>}
      <section className="yc-card app-wip-filters" aria-label="Filtros"><MultiSelect label="Órdenes" todos="Todas" value={mo} options={[...new Set(t.piezas.map((p) => p.mo))].sort()} onChange={setMo} /></section>
      <div className="yc-grid-kpi">
        <KpiTile label="Por empacar" value={n(e.faltan.length)} sub={`${n(e.empacadas)} de ${n(e.total)} empacadas`} onClick={e.faltan.length ? () => setVer({ titulo: 'Por empacar', ps: e.faltan }) : undefined} />
        {ESTADOS.map((k) => { const ps = e.faltan.filter((p) => p.tipo === k); return <KpiTile key={k} label={k} value={n(ps.length)} onClick={ps.length ? () => setVer({ titulo: k, ps }) : undefined} />; })}
      </div>
      {antes ? <CambiosSub antes={antes} ahora={t} mo={mo} onVer={setVer} /> : <p className="yc-card yc-pad">Es la primera carga: al subir el siguiente archivo aparece aquí qué cambió.</p>}
      <section aria-labelledby="or"><h2 id="or" className="app-h3">Por orden</h2><div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Tabla por orden"><table className="yc-table">
        <thead><tr><th scope="col">Orden</th><th scope="col">Modelo</th><th scope="col" className="num">Total</th><th scope="col" className="num">Empacadas</th>{antes && <th scope="col" className="num">Faltaban</th>}<th scope="col" className="num">Faltan</th></tr></thead>
        <tbody>{e.grupos.flatMap((g) => g.ordenes).map((o) => { const ps = e.faltan.filter((p) => p.mo === o.mo && p.model === o.model); return (
          <tr key={`${o.model}|${o.mo}`}><td className="code">{o.mo}</td><td className="code">{o.model}</td><td className="num">{n(o.qty)}</td><td className="num">{n(o.empacadas)}</td>{antes && <td className="num">{n(faltaban(o.mo, o.model))}</td>}<td className="num"><Num v={n(ps.length)} titulo={`Faltan de ${o.mo}`} ps={ps} onVer={setVer} /></td></tr>); })}</tbody>
      </table></div></section>
      <p className="app-muted">Este archivo no se conecta a internet. Contiene las series: compártelo solo con quien pueda verlas.</p>
      {ver && <Series {...ver} onClose={() => setVer(undefined)} />}
    </main>
  );
}

const MAX = 2000; // una ventana con más filas se vuelve lenta
function Series({ titulo, ps, onClose }: { titulo: string; ps: (PiezaSub & { desde?: string })[]; onClose: () => void }) {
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
