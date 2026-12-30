// Con qué se conecta un archivo antes de cargarlo (2.74): cuánto coincide con cada reporte guardado y qué no cuadra. Del archivo solo salen
// serial, modelo y orden, y no se guardan. El administrador decide: cargarlo (confirmar sus columnas) o guardar solo este reporte.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Select } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { clavesDe, ordenadas, similitud, type ReporteConexion } from '../lib/conexiones.ts';
import { borrarConexion, conectar, loadConexiones, MAX_FALLAS } from '../lib/db.ts';
import { col, sugerirPapel } from '../lib/familias.ts';
import { leerHojas } from '../lib/files.ts';
import { enviarACarga, leerEn, reconocer, TIPOS, type Hoja, type Lectura, type Tipo } from '../lib/ml.ts';
import { useApp } from '../store.ts';
import { ConfirmarColumnas, HojaYRenglon, muestra, nombradas, traerFamilias } from './Familias.tsx';
import { Ventana } from './Layout.tsx';

const n = (x: number) => x.toLocaleString('es-MX'), AREA = { wip: 'WIP', yield: 'Yield', fallas: 'Fallas' }, CLAVES = ['serial', 'modelo', 'orden'] as const;
const POR = { seriales: 'por serial', ordenes: 'por orden', modelos: 'por modelo' }, nombreDe = (c: { clave: string; nombre: string }) => TIPOS[c.clave as Tipo]?.nombre ?? c.nombre;

/** «Se conecta con…» y la tabla: la usan la ventana y los reportes guardados. */
function Resultado({ r }: { r: ReporteConexion }) {
  const con = ordenadas(r), si = con.filter((c) => c.s?.pct), areas = [...new Set(si.map((c) => AREA[c.area]))], ejemplos = si.flatMap((c) => (c.ejemplos ?? []).map((e) => [nombreDe(c), ...e]));
  const parte = (x: number | null, de: number) => (x === null || !de ? '—' : `${n(x)} de ${n(de)}`);
  if (!con.length) return <p>Todavía no hay datos guardados de tus áreas con qué comparar.</p>;
  return <>
    <p role="status"><Badge tone={si.length ? 'ok' : 'neutral'}>{si.length ? 'Se conecta' : 'Sin conexión'}</Badge> <span>{si.length ? `Con ${si.length} de ${con.length} reportes. Áreas: ${areas.join(', ')}.` : 'Ningún reporte guardado comparte sus seriales, órdenes o modelos.'}</span></p>
    <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Conexiones"><table className="yc-table">
      <thead><tr><th>Reporte</th><th>Área</th><th className="num">En común</th><th className="num">Seriales</th><th className="num">Órdenes</th><th className="num">Modelos</th><th>No cuadra</th></tr></thead>
      <tbody>{con.map((c) => <tr key={c.clave}>
        <td>{nombreDe(c)}</td><td>{AREA[c.area]}</td>
        <td className="num">{c.s ? <><strong>{`${c.s.pct > 0 && c.s.pct < 1 ? '<1' : Math.floor(c.s.pct)} %`}</strong> <small className="app-muted">{POR[c.s.por]}</small></> : '—'}</td>
        <td className="num">{parte(c.seriales, r.seriales)}</td><td className="num">{parte(c.ordenes, r.ordenes)}</td><td className="num">{parte(c.modelos, r.modelos)}</td>
        <td>{c.dif_modelo || c.dif_orden ? <>{c.dif_modelo > 0 && <Badge tone="warn">{`${n(c.dif_modelo)} con otro modelo`}</Badge>} {c.dif_orden > 0 && <Badge tone="warn">{`${n(c.dif_orden)} con otra orden`}</Badge>}</> : '—'}</td>
      </tr>)}</tbody>
    </table></div>
    {ejemplos.length > 0 && <details className="app-ml-rasgos"><summary>Ver seriales que no cuadran</summary>
      <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Seriales que no cuadran"><table className="yc-table">
        <thead><tr><th>Serial</th><th>Este archivo</th><th>Reporte</th><th>Dice</th></tr></thead>
        <tbody>{ejemplos.map(([rep, serial, dice, otro], i) => <tr key={i}><td className="code">{serial}</td><td className="code">{dice}</td><td>{rep}</td><td className="code">{otro}</td></tr>)}</tbody>
      </table></div>
      <p className="app-muted">Hasta 20 por reporte.</p>
    </details>}
  </>;
}

/** La hoja y las columnas con que se compara: una familia ya confirmada dice cuáles son; de lo demás se sugieren. */
function lecturaDe(hs: Hoja[]): { L: Lectura; cols: string[] } {
  const { tipo, familia: f, lectura, donde } = reconocer(hs, []);
  if (f) return { L: lectura!, cols: CLAVES.map((p) => lectura!.headers.find((h) => col(h) === f.columnas.find((c) => c.papel === p)?.campo) ?? '') };
  const ls = hs.map((h) => leerEn(h)), i = hs.findIndex((h) => h.nombre === donde.hoja);
  const L = tipo !== 'desconocido' && i >= 0 ? leerEn(hs[i], donde.fila) : ls.reduce((a, b) => (nombradas(b).length > nombradas(a).length ? b : a));
  return { L, cols: CLAVES.map((p) => sugerirPapel(p, nombradas(L))) };
}

/** Lo que el asistente dice solo de un archivo que no conoce: qué trae y con qué coincide, por serial o por orden (un modelo en común dice poco).
 * Con él van solo serial, modelo y orden, y no se guardan. */
export async function cruceDe(file: File): Promise<string> {
  const nada = `${file.name}: todavía no conozco este reporte y no se cargó.`, hs = (await leerHojas(file)).filter((h) => h.filas.length);
  if (!hs.length) return nada;
  const { L, cols } = lecturaDe(hs), filas = clavesDe(L.headers, L.filas, cols);
  if (!filas.length || filas.length > MAX_FALLAS) return nada;
  const r = await conectar({ archivo: file.name.slice(0, 300), filas, guardar: false }), con = ordenadas(r).filter((c) => c.s?.pct && c.s.por !== 'modelos').slice(0, 3);
  const trae = `Trae ${n(r.seriales)} seriales, ${n(r.ordenes)} órdenes y ${n(r.modelos)} modelos`;
  return con.length ? `${nada} ${trae}; coincide con ${con.map((c) => `${nombreDe(c)} (${Math.floor(c.s!.pct) || '<1'} %)`).join(', ')}.` : `${nada} ${trae}; ninguno de sus seriales u órdenes está en lo guardado.`;
}

/** `onCargar`: el administrador decidió cargarlo. `onGuardado`: guardó solo el reporte. */
export function Conexiones({ file, onClose, onCargar, onGuardado }: { file: File; onClose: () => void; onCargar?: (tipo?: Tipo) => void; onGuardado?: () => void }) {
  const admin = useApp((s) => s.admin), [hojas, setHojas] = useState<Hoja[]>(), [L, setL] = useState<Lectura>(), [cols, setCols] = useState<string[]>();
  const [r, setR] = useState<ReporteConexion>(), [msg, setMsg] = useState<['ok' | 'bad', string]>(), [guardando, setGuardando] = useState(false);
  const leer = (l: Lectura, papeles?: string[]) => { const hs = nombradas(l); setL(l); setCols(papeles ?? CLAVES.map((p) => sugerirPapel(p, hs))); };
  useEffect(() => {
    let vale = true;
    Promise.all([leerHojas(file), traerFamilias()]).then(([todas]) => {
      if (!vale) return;
      const hs = todas.filter((h) => h.filas.length);
      setHojas(hs);
      if (!hs.length) return;
      const x = lecturaDe(hs);
      leer(x.L, x.cols);
    }).catch((e) => { if (vale) setMsg(['bad', e instanceof Error ? e.message : String(e)]); });
    return () => { vale = false; };
  }, [file]);
  const pedir = (guardar = false, signal?: AbortSignal) => {
    const filas = clavesDe(L!.headers, L!.filas, cols!);
    if (!filas.length) return Promise.reject(new Error('Elige al menos una columna con datos.'));
    if (filas.length > MAX_FALLAS) return Promise.reject(new Error(`Trae ${n(filas.length)} filas distintas y se comparan hasta ${n(MAX_FALLAS)}. Divide el archivo.`));
    return conectar({ archivo: file.name.slice(0, 300), filas, guardar }, signal);
  };
  useEffect(() => {
    if (!L || !cols) return;
    let vale = true;
    const corte = new AbortController();
    setR(undefined); setMsg(undefined);
    pedir(false, corte.signal).then((x) => { if (vale) setR(x); }, (e) => { if (vale) setMsg(['bad', e.message]); });
    return () => { vale = false; corte.abort(); };
  }, [L, cols]); // eslint-disable-line react-hooks/exhaustive-deps
  const guardar = () => { setGuardando(true); pedir(true).then(() => { setMsg(['ok', 'Reporte guardado, sin seriales. Está en Validación del WIP.']); onGuardado?.(); }, (e) => setMsg(['bad', e.message])).finally(() => setGuardando(false)); };
  return (
    <Ventana titulo="Conexiones del archivo" cuenta={file.name} onClose={onClose}>
      <div className="app-fam">
        <p className="app-muted">Compara sus seriales, órdenes y modelos con lo guardado. Solo se envían esas tres columnas, y el archivo no se carga.</p>
        {L && cols && <>
          <HojaYRenglon hojas={hojas!} L={L} leerDe={(h, fila) => leer(leerEn(hojas![h], fila))} />
          <div className="app-fam-cols">{CLAVES.map((p, i) => <Select key={p} label={['Serial', 'Modelo', 'Orden'][i]} value={cols[i]} onChange={(v) => setCols(cols.map((c, j) => (j === i ? v : c)))}
            options={[{ value: '', label: 'No la trae' }, ...nombradas(L).map((h) => ({ value: h, label: muestra(L, h) }))]} />)}</div>
        </>}
        {msg && <p role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> <span>{msg[1]}</span></p>}
        {r ? <Resultado r={r} /> : !msg && <p className="app-muted">{hojas && !hojas.length ? 'El archivo no tiene filas' : 'Comparando…'}</p>}
        {admin && r && <div className="yc-row">
          {onCargar && <Button variant="primary" onClick={() => { const { tipo, familia: f } = reconocer(hojas!, []); onCargar(f || tipo === 'desconocido' || tipo === 'BOM' ? undefined : tipo); }}>Confirmar columnas y cargar</Button>}
          <Button disabled={guardando} onClick={guardar}>Guardar solo el reporte</Button>
        </div>}
      </div>
    </Ventana>
  );
}

/** En Validación (administrador): los reportes guardados y revisar cualquier archivo sin cargarlo. */
export function ConexionesGuardadas() {
  const admin = useApp((s) => s.admin), [rs, setRs] = useState<ReporteConexion[]>(), [error, setError] = useState<string>(), [file, setFile] = useState<File>(), [mapear, setMapear] = useState<{ file: File; tipo?: Tipo }>(), [ok, setOk] = useState<string>(), go = useNavigate(), pick = useRef<HTMLInputElement>(null);
  const traer = () => loadConexiones().then((x) => { setRs(x); setError(undefined); }, (e) => setError(e.message));
  useEffect(() => { if (admin) traer(); }, [admin]);
  if (!admin) return null;
  const borrar = async (r: ReporteConexion) => { if (await confirmar(`¿Borrar el reporte de conexión de ${r.archivo}?`)) borrarConexion(r.archivo).then(traer, (e) => setError(e.message)); };
  const resumen = (r: ReporteConexion) => ordenadas(r).filter((c) => c.s?.pct).map((c) => `${nombreDe(c)} ${Math.floor(similitud(r, c)!.pct) || '<1'} %`).join(' · ') || '—';
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="conexiones">
      <h2 id="conexiones" className="app-h3">Conexiones entre archivos</h2>
      <p className="app-muted">Elige un archivo para ver con qué reportes y áreas se cruza o para enseñarle a la app uno que no conoce. Solo lo ven los administradores.</p>
      <input ref={pick} type="file" hidden accept=".csv,.xlsx,.xls" aria-label="Archivo a revisar" onChange={(e) => { setFile(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="yc-row"><Button onClick={() => pick.current?.click()}>Revisar un archivo</Button></div>
      {error && <p role="alert"><Badge tone="bad">Base</Badge> {error}</p>}
      {rs?.map((r) => <details key={r.archivo} className="app-ml-rasgos">
        <summary><span translate="no">{r.archivo}</span> · <span>{resumen(r)}</span></summary>
        <p className="app-muted"><span>{new Date(r.guardado!).toLocaleDateString('es-MX')}</span> · <span translate="no">{r.usuario}</span></p>
        <Resultado r={r} />
        <Button variant="quiet" onClick={() => borrar(r)}>Borrar reporte</Button>
      </details>)}
      {ok && <p role="status"><Badge tone="ok">Listo</Badge> <span>{ok}</span></p>}
      {file && <Conexiones file={file} onClose={() => setFile(undefined)} onGuardado={traer} onCargar={(tipo) => { setMapear({ file, tipo }); setFile(undefined); }} />}
      {mapear && <ConfirmarColumnas file={mapear.file} tipo={mapear.tipo} onClose={() => setMapear(undefined)} onListo={(r) => {
        setMapear(undefined);
        if (r.tipo) { enviarACarga(r.tipo, mapear.file, r.donde); go(TIPOS[r.tipo].ruta); } else setOk(`Familia «${r.nombre}» guardada: vuelve a cargar el archivo para guardar sus datos en la historia por serial. Todavía no entran a las métricas.`);
      }} />}
    </section>
  );
}
