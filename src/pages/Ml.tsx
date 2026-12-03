// ML (experimental): se sube un Excel, se ve lo que la app leyó, qué parece (reglas + lo aprendido) y dónde encaja con lo que ya hay
// en la base. Confirmar o corregir guarda un ejemplo (solo rasgos). Acceso: administradores y las cuentas a las que se lo den.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Badge, Button, FileChip, Select } from '../components/ui.tsx';
import { loadEjemplosMl, loadWipCorte, loadWipCortes, loadWipFlujo, saveEjemploMl, type EjemploMl } from '../lib/db.ts';
import { leerHojas } from '../lib/files.ts';
import { detectar, enviarACarga, LISTA, TIPOS, type Resultado, type Tipo } from '../lib/ml.ts';
import { modelKey, text } from '../lib/tcqs.ts';
import { useApp } from '../store.ts';
import { PageHead, Ventana } from './Layout.tsx';

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Evidencia: cuántos valores del archivo ya están en el sistema (modelos de Juliet, estaciones del flujo, seriales de tu último WIP). */
async function evidencia(r: Resultado, modelos: Set<string> | null) {
  const col = (n: string) => { const i = r.lectura.headers.findIndex((h) => h.trim().toUpperCase() === n); return i < 0 ? [] : [...new Set(r.lectura.filas.map((f) => text(f[i] ?? null).trim()).filter(Boolean))]; };
  const out: string[] = [], mods = col('MODEL_NAME'), ests = col('STATION_NAME'), sers = col('SERIAL_NUMBER');
  if (mods.length && modelos) out.push(`${mods.filter((m) => modelos.has(modelKey(m))).length} de ${mods.length} modelos son de Juliet`);
  if (ests.length) {
    const flujo = await loadWipFlujo().catch(() => null), st = new Set(flujo?.pasos.map((p) => p.station));
    if (st.size) out.push(`${ests.filter((s) => st.has(s)).length} de ${ests.length} estaciones existen en la estructura de flujo`);
  }
  if (sers.length) {
    const ult = (await loadWipCortes().catch(() => [])).sort((a, b) => (a.corte < b.corte ? 1 : -1))[0];
    const det = ult ? (await loadWipCorte(ult.id, true).catch(() => null))?.detalle : undefined;
    if (det?.length) { const s = new Set(det.map((p) => p.serial)); out.push(`${sers.filter((x) => s.has(x)).length} de ${sers.length} seriales están en tu último WIP (${ult.corte})`); }
  }
  return out;
}

export default function Ml() {
  const permitido = useApp((s) => s.admin || !!s.cuenta.ml), modelos = useApp((s) => s.modelos), navigate = useNavigate();
  const [aviso, setAviso] = useState(true), [ejemplos, setEjemplos] = useState<EjemploMl[]>([]);
  const [file, setFile] = useState<File>(), [res, setRes] = useState<Resultado>(), [ev, setEv] = useState<string[]>();
  const [msg, setMsg] = useState<string>(), [otro, setOtro] = useState<Tipo>('TCQS'), [listo, setListo] = useState<Tipo>(), cargados = useRef<Promise<EjemploMl[]>>(undefined); // leer espera a los ejemplos
  useEffect(() => { if (permitido) { cargados.current = loadEjemplosMl().catch((e) => { setMsg(e.message); return []; }); cargados.current.then(setEjemplos); } }, [permitido]);
  if (!permitido) return <Navigate to="/" replace />;

  async function leer(f: File) {
    setFile(f); setRes(undefined); setEv(undefined); setMsg(undefined); setListo(undefined);
    try {
      const r = detectar(await leerHojas(f), (await cargados.current) ?? []);
      setRes(r); if (r.tipo !== 'desconocido') setOtro(r.tipo);
      setEv(await evidencia(r, modelos ? new Set(modelos.modelos.map(modelKey)) : null));
    } catch (e) { setMsg(`${f.name}: ${e instanceof Error ? e.message : e}`); }
  }
  // confirmar o corregir: se guarda el ejemplo (tipo + rasgos) y el modelo lo cuenta desde la siguiente lectura
  async function ensenar(tipo: Tipo) {
    try {
      await saveEjemploMl(tipo, res!.lectura.rasgos);
      cargados.current = loadEjemplosMl(); setEjemplos(await cargados.current); setListo(tipo); setMsg(`Gracias: aprendido como ${TIPOS[tipo].nombre}.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  }
  const t = res && res.tipo !== 'desconocido' ? TIPOS[res.tipo] : undefined, L = res?.lectura;

  return (
    <>
      {aviso && (
        <Ventana titulo="ML (experimental)" cuenta="Versión en prueba" onClose={() => setAviso(false)}>
          <p>Esta herramienta está en prueba: reconoce qué tipo de archivo subes y a dónde va, y aprende de cada confirmación. Necesita usarse para mejorar; revisa siempre su sugerencia antes de cargar.</p>
          <p><b>Acepta Excel (.xlsx), CSV (.csv) y el .xls que exporta el MES.</b> Lo que aprende son los nombres de las columnas y la forma de los datos, nunca sus valores.</p>
        </Ventana>
      )}
      <PageHead title="ML (experimental)" sub="Sube un Excel o CSV: muestra lo que leyó, qué parece y dónde encaja con lo que ya hay en el sistema. Cada confirmación le enseña." />
      <div className="app-ml">
        <FileChip type="Excel o CSV" accept=".xlsx,.csv,.xls" status={res ? 'loaded' : 'empty'} meta={file?.name} onFile={leer} />
        <p className="app-muted">{ejemplos.length} ejemplos aprendidos · {LISTA.map((x) => `${x}: ${ejemplos.filter((e) => e.tipo === x).length}`).join(' · ')}</p>
        {msg && <p role="status" className="app-muted">{msg}</p>}
        {res && L && (
          <>
            <section className="yc-card yc-pad" aria-labelledby="ml-r">
              <h2 id="ml-r" className="app-h3">{t ? <>Parece: {t.nombre} <Badge tone={res.pct >= 0.9 ? 'ok' : 'warn'}>{pct(res.pct)}</Badge></> : <>Desconocido <Badge tone="neutral">{pct(res.pct)}</Badge></>}</h2>
              <p className="app-muted">Hoja «{L.hoja}» · encabezado en el renglón {L.fila + 1} · {L.headers.length} columnas · {L.filas.length.toLocaleString('es-MX')} filas</p>
              <ul className="app-ml-tipos">
                {res.puntajes.map((p) => (
                  <li key={p.tipo}><span>{TIPOS[p.tipo].nombre}</span><i style={{ width: `${p.total * 100}%` }} /><b className="app-mono">{pct(p.total)}</b>
                    <small className="app-muted">reglas {pct(p.reglas)}{p.bayes !== undefined ? ` · aprendido ${pct(p.bayes)}` : ''}</small></li>
                ))}
              </ul>
              {!!ev?.length && <><h3 className="app-h3">Dónde encaja</h3><ul>{ev.map((x) => <li key={x}>{x}</li>)}</ul></>}
              {t && (t.ruta ? <p>Va a <b>{t.donde}</b>.</p> : <p>Se reconoce, pero todavía no se carga en ninguna sección.</p>)}
              {!t && <p className="app-muted">No se parece a ningún tipo que la app sepa cargar: no se carga. Si sí es uno, elígelo abajo para enseñarle.</p>}
              <div className="yc-row">
                {t && !listo && <Button variant="primary" onClick={() => ensenar(res.tipo as Tipo)}>Sí, es {res.tipo}</Button>}
                <Select label="Es otro" value={otro} onChange={(v) => setOtro(v as Tipo)} options={LISTA.map((x) => ({ value: x, label: TIPOS[x].nombre }))} />
                {!listo && <Button onClick={() => ensenar(otro)}>Enseñar: es {otro}</Button>}
                {listo && file && (!TIPOS[listo].ruta ? null : listo === 'BOM'
                  ? <Link className="yc-btn yc-btn-secondary" to="/base">Ir a Base de datos</Link>
                  : <Button variant="primary" onClick={() => { enviarACarga(listo, file, { hoja: L.hoja, fila: L.fila }); navigate(TIPOS[listo].ruta); }}>Cargar en {TIPOS[listo].donde}</Button>)}
              </div>
            </section>
            <section className="yc-card yc-pad" aria-labelledby="ml-p">
              <h2 id="ml-p" className="app-h3">Lo que leyó (primeras 8 filas)</h2>
              <div className="yc-table-wrap"><table className="yc-table">
                <thead><tr>{L.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
                <tbody>{L.filas.slice(0, 8).map((f, i) => <tr key={i}>{L.headers.map((_, k) => <td key={k} className="code" translate="no">{text(f[k] ?? null)}</td>)}</tr>)}</tbody>
              </table></div>
              <p className="app-muted">Rasgos que aprendería ({L.rasgos.length}): <span className="app-mono" translate="no">{L.rasgos.slice(0, 40).join(' ')}{L.rasgos.length > 40 ? ' …' : ''}</span></p>
            </section>
          </>
        )}
      </div>
    </>
  );
}
