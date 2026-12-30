// ML (experimental): se sube un Excel, se ve lo que la app leyó, qué parece (reglas + lo aprendido) y dónde encaja con lo que ya hay
// en la base. Confirmar o corregir guarda un ejemplo (solo rasgos). Solo administradores: los demás tienen el asistente de Cargar archivos.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Badge, Button, FileChip, Select } from '../components/ui.tsx';
import { loadMl, loadWipCorte, loadWipCortes, loadWipFlujo, saveEjemploMl, type EjemploMl } from '../lib/db.ts';
import { leerHojas } from '../lib/files.ts';
import { detectar, enviarACarga, LISTA, TIPOS, type Resultado, type Tipo } from '../lib/ml.ts';
import { modelKey, text } from '../lib/tcqs.ts';
import { useApp } from '../store.ts';
import { CatalogoFamilias } from './Familias.tsx';
import { PageHead } from './Layout.tsx';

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
  const permitido = useApp((s) => s.admin), modelos = useApp((s) => s.modelos), navigate = useNavigate();
  const [ejemplos, setEjemplos] = useState<EjemploMl[]>([]), [fija, setFija] = useState(false);
  const [file, setFile] = useState<File>(), [res, setRes] = useState<Resultado>(), [ev, setEv] = useState<string[]>();
  const [msg, setMsg] = useState<string>(), [otro, setOtro] = useState<Tipo>('TCQS'), [listo, setListo] = useState<Tipo>(), [corregir, setCorregir] = useState(false), [guardando, setGuardando] = useState(false), cargados = useRef<Promise<EjemploMl[]>>(undefined); // leer espera a los ejemplos
  const traer = () => loadMl().then((m) => { setEjemplos(m.ejemplos); setFija(m.fija); return m.usa; });
  useEffect(() => { if (permitido) { cargados.current = traer().catch((e) => { setMsg(e.message); return []; }); } }, [permitido]);
  if (!permitido) return <Navigate to="/" replace />;

  async function leer(f: File) {
    setFile(f); setRes(undefined); setEv(undefined); setMsg(undefined); setListo(undefined); setCorregir(false);
    try {
      const r = detectar(await leerHojas(f), (await cargados.current) ?? []);
      setRes(r); if (r.tipo !== 'desconocido') setOtro(r.tipo);
      setEv(await evidencia(r, modelos ? new Set(modelos.modelos.map(modelKey)) : null));
    } catch (e) { setMsg(`${f.name}: ${e instanceof Error ? e.message : e}`); }
  }
  // confirmar o corregir: se guarda el ejemplo (tipo + rasgos) y el modelo lo cuenta desde la siguiente lectura; uno igual no se repite
  async function ensenar(tipo: Tipo) {
    if (guardando) return; // un doble clic no guarda dos veces
    setGuardando(true);
    try {
      const r = await saveEjemploMl(tipo, res!.lectura.rasgos);
      cargados.current = traer(); await cargados.current; setListo(tipo);
      setMsg(r?.repetido ? `Ya lo sabía: este archivo ya estaba aprendido como ${TIPOS[tipo].nombre}.` : fija ? `Guardado como ${TIPOS[tipo].nombre}. Contará al reentrenar el clasificador, en Base de datos.` : `Gracias: aprendido como ${TIPOS[tipo].nombre}.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setGuardando(false); }
  }
  const t = res && res.tipo !== 'desconocido' ? TIPOS[res.tipo] : undefined, L = res?.lectura, paso = !res ? 1 : !listo ? 2 : 4; // 4: los tres pasos hechos
  const parecidos = res?.puntajes.filter((p) => p.total > 0).slice(0, 3) ?? [];

  return (
    <>
      <PageHead title="ML (experimental)" sub="Sube un Excel o CSV y te dice qué archivo parece ser. Cada confirmación le enseña." />
      <div className="app-ml">
        <p className="app-ml-aviso"><Badge tone="info">En prueba</Badge> Revisa siempre su sugerencia antes de cargar. Acepta .xlsx, .csv y el .xls del MES; aprende los nombres de las columnas y la forma de los datos, nunca sus valores.</p>
        <ol className="app-ml-pasos" aria-label="Pasos">
          {['Sube el archivo', 'Revisa qué parece', 'Confirma o corrige'].map((x, i) => <li key={x} className={i + 1 < paso ? 'is-hecho' : i + 1 === paso ? 'is-ahora' : undefined} aria-current={i + 1 === paso ? 'step' : undefined}><b>{i + 1 < paso ? '✓' : i + 1}</b>{x}</li>)}
        </ol>
        <FileChip type="Excel o CSV" accept=".xlsx,.csv,.xls" status={res ? 'loaded' : 'empty'} meta={file?.name} onFile={leer} />
        <ul className="app-ml-chips" aria-label="Ejemplos aprendidos">
          <li><b>{ejemplos.length}</b> {ejemplos.length === 1 ? 'ejemplo aprendido' : 'ejemplos aprendidos'}</li>
          {LISTA.map((x) => <li key={x} title={TIPOS[x].nombre}>{x} <b>{ejemplos.filter((e) => e.tipo === x).length}</b></li>)}
        </ul>
        {msg && <p role="status" className="app-muted">{msg}</p>}
        {res && L && (
          <>
            <section className={`yc-card yc-pad app-ml-res${t ? '' : ' is-nada'}`} aria-labelledby="ml-r">
              <div className="app-ml-hero">
                <span className="app-muted">{t ? 'Parece' : 'No se reconoce'}</span>
                <h2 id="ml-r">{t ? t.nombre : 'Desconocido'} <Badge tone={t ? (res.pct >= 0.9 ? 'ok' : 'warn') : 'neutral'}>{pct(res.pct)}</Badge></h2>
                <p className="app-muted">Hoja «{L.hoja}» · encabezado en el renglón {L.fila + 1} · {L.headers.length} columnas · {L.filas.length.toLocaleString('es-MX')} filas</p>
                {t ? (t.ruta ? <p className="app-ml-va">Va a <b>{t.donde}</b></p> : <p>Se reconoce, pero todavía no se carga en ninguna sección.</p>)
                  : <p className="app-muted">No se parece a ningún tipo que la app sepa cargar: no se carga. Si sí es uno, elígelo abajo para enseñarle.</p>}
              </div>
              {parecidos.length > 0 && <>
                <h3 className="app-h3">Lo más parecido</h3>
                <ul className="app-ml-tipos">
                  {parecidos.map((p) => (
                    <li key={p.tipo} title={`reglas ${pct(p.reglas)}${p.bayes !== undefined ? ` · aprendido ${pct(p.bayes)}` : ''}`}><span>{TIPOS[p.tipo].nombre}</span><i style={{ inlineSize: `${p.total * 100}%` }} /><b className="app-mono">{pct(p.total)}</b></li>
                  ))}
                </ul>
              </>}
              {!!ev?.length && <><h3 className="app-h3">Dónde encaja</h3><ul className="app-ml-ev">{ev.map((x) => <li key={x}>{x}</li>)}</ul></>}
              <div className="yc-row app-ml-acciones">
                {!listo && t && !corregir && <><Button variant="primary" disabled={guardando} onClick={() => ensenar(res.tipo as Tipo)}>Sí, es {t.nombre}</Button><Button onClick={() => { setOtro(res.puntajes.find((p) => p.tipo !== res.tipo)?.tipo ?? otro); setCorregir(true); }}>No, es otro…</Button></>}
                {!listo && (!t || corregir) && <>
                  <Select label="¿Qué es?" value={otro} onChange={(v) => setOtro(v as Tipo)} options={LISTA.map((x) => ({ value: x, label: TIPOS[x].nombre }))} />
                  <Button variant="primary" disabled={guardando} onClick={() => ensenar(otro)}>Enseñar: es {TIPOS[otro].nombre}</Button>
                  {corregir && <Button variant="quiet" onClick={() => setCorregir(false)}>Cancelar</Button>}
                </>}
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
              <details className="app-ml-rasgos"><summary>Qué aprende de este archivo ({L.rasgos.length} rasgos)</summary>
                <p className="app-muted">Nombres de columna (h:) y forma de los datos (f:), sin valores.</p>
                <ul translate="no">{L.rasgos.map((r, i) => <li key={i} className="app-mono">{r}</li>)}</ul></details>
            </section>
          </>
        )}
        <CatalogoFamilias />
      </div>
    </>
  );
}
