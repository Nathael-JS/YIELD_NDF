// Base de datos (administrador): recordatorio de carga del WIP y vaciado completo con aviso previo a todos.
import { useEffect, useState } from 'react';
import { Badge, Button } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { avisoAccion, borrarTodo, cargarRespaldoGeneral, compactar, loadAvisos, loadBase, loadParametros, respaldoGeneral, saveParametros, TABLAS_DATOS, vaciar, vaciarTablas, type Aviso, type EstadoBase, type Recordatorio } from '../lib/db.ts';
import { download } from '../lib/download.ts';
import { useApp } from '../store.ts';
import type { Parametros } from '../lib/metricas.ts';
import { META_FPY, META_WIP, MIN_SAMPLE, setMetas } from '../lib/tcqs.ts';

export default function Mantenimiento({ onCambio }: { onCambio: () => void }) {
  const principal = useApp((s) => s.cuenta.principal);
  const [r, setR] = useState<Recordatorio>(), [avisos, setAvisos] = useState<Aviso[]>([]), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const [texto, setTexto] = useState('Vaciado de archivos del sistema: respalda lo que necesites.'), [para, setPara] = useState('');
  const recargar = () => loadAvisos().then((d) => { setR(d.recordatorio); setAvisos(d.avisos); }, (e) => setMsg(['bad', e.message]));
  useEffect(() => { recargar(); }, []);
  const hecho = (p: Promise<unknown>, ok: string) => p.then(() => { setMsg(['ok', ok]); recargar(); }, (e) => setMsg(['bad', e.message]));
  const ejecutar = async () => {
    if (!(await confirmar('¿Vaciar ahora? Se borran los cortes WIP viejos (queda el último de cada usuario), su HxH, los respaldos vencidos'
      + ' y los adjuntos de comentarios de más de 90 días. No se puede deshacer.', 'Vaciar'))) return;
    vaciar().then((x) => { setMsg(['ok', `Vaciado: ${x.cortes} cortes, ${x.hxh} movimientos HxH, ${x.respaldos} respaldos y ${x.adjuntos} adjuntos borrados.`]); recargar(); onCambio(); }, (e) => setMsg(['bad', e.message]));
  };
  const vaciados = avisos.filter((a) => a.tipo === 'vaciado'), [ocupado, setOcupado] = useState<string>();
  const trabajo = (que: string, f: () => Promise<string>) => { setOcupado(que); setMsg(undefined); f().then((ok) => { setMsg(['ok', ok]); recargar(); onCambio(); }, (e) => setMsg(['bad', e.message])).finally(() => setOcupado(undefined)); };
  const [base, setBase] = useState<EstadoBase>(), [elegidas, setElegidas] = useState<string[]>([]);
  useEffect(() => { if (principal) loadBase().then(setBase, () => {}); }, [principal, ocupado]);
  const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`, tabla = (t: string) => base?.tablas.find((x) => x.tabla === t);
  // antes de vaciar, el respaldo general se descarga solo: lo borrado se puede volver a cargar
  const limpiar = async () => { if (elegidas.length && await confirmar(`¿Vaciar ${elegidas.length} tabla(s)? Primero se descarga el respaldo general; después se borran sus filas.`, 'Vaciar')) trabajo('limpiar', async () => {
    const r = await respaldoGeneral(); download(r.nombre, r.blob); await vaciarTablas(elegidas); setElegidas([]);
    return `Vaciadas: ${elegidas.map((t) => TABLAS_DATOS.find((x) => x[0] === t)?.[1] ?? t).join(', ')}. Respaldo descargado (${r.nombre}). Compacta la base para liberar el espacio.`; }); };
  const compactarBase = () => trabajo('compactar', async () => { const r = await compactar(); return `Base compactada: de ${mb(r.antes)} a ${mb(r.despues)} (${mb(Math.max(0, r.antes - r.despues))} liberados).`; });
  const cuenta = (filas: Record<string, number>) => Object.values(filas).reduce((t, x) => t + x, 0).toLocaleString('es-MX');
  const descargarTodo = () => trabajo('descargar', async () => { const r = await respaldoGeneral(); download(r.nombre, r.blob); return `Respaldo general descargado (${r.nombre}, ${Math.ceil(r.blob.size / 1024)} kB). Guárdalo fuera del sistema.`; });
  const cargar = async (f: File) => {
    if (await confirmar(`¿Cargar «${f.name}»? Reemplaza TODOS los datos actuales (WIP, HxH, Yield, rutas, comentarios…) por los del respaldo. Las cuentas se quedan.`, 'Reemplazar'))
      trabajo('cargar', async () => `Respaldo cargado: ${cuenta((await cargarRespaldoGeneral(f)).filas)} filas.`); };
  const borrar = async () => {
    if (await confirmar('¿Borrar TODOS los datos para liberar espacio? WIP, HxH, Yield, comentarios y avisos. Se quedan las cuentas, la estructura de flujo,'
      + ' las rutas, los ajustes y los accesos. Antes descarga el respaldo general.') && prompt('Escribe BORRAR para confirmar') === 'BORRAR')
      trabajo('borrar', async () => { await borrarTodo(); return 'Datos borrados (la configuración y la historia por serial se quedaron). Para volver a tenerlos, carga el respaldo general.'; }); };
  return (
    <>
      <section id="recordatorio" className="yc-card yc-pad app-sec" aria-labelledby="rec-t">
        <h2 id="rec-t" className="app-h3">Recordatorio de carga del WIP</h2>
        <p className="app-muted">Dentro del turno (07:00–22:30), cada usuario ve un aviso temporal si su último WIP cargado (total o de una orden) es más viejo que estos minutos. El cronómetro solo lo ve un administrador, junto a la campana.</p>
        {r && (
          <div className="yc-row app-acc-form">
            <label className="yc-field">Cada (minutos)<input className="yc-input" type="number" min={15} max={480} step={15} value={r.minutos} onChange={(e) => setR({ ...r, minutos: Number(e.target.value) })} /></label>
            <label className="app-check"><input type="checkbox" checked={r.activo} onChange={(e) => setR({ ...r, activo: e.target.checked })} /> Activo</label>
            <Button onClick={() => hecho(avisoAccion({ accion: 'recordatorio', ...r }), r.activo ? `Recordatorio cada ${r.minutos} min.` : 'Recordatorio apagado.')}>Guardar</Button>
          </div>
        )}
      </section>
      <Metas />
      <ParametrosAnalisis />
      <section className="yc-card yc-pad app-sec is-peligro" aria-labelledby="vac-t">
        <h2 id="vac-t" className="app-h3">Vaciado de archivos</h2>
        <p className="app-muted">Libera espacio para que el sistema no se vuelva lento, sin tocar lo vigente: deja el último corte WIP de cada usuario (con su HxH) y todo el resumen de Yield. Primero avisa: la campana de todos brilla con la fecha y les pide respaldar.</p>
        <div className="yc-row app-acc-form">
          <label className="yc-field app-grow">Aviso<input className="yc-input" value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} /></label>
          <label className="yc-field">Fecha del vaciado<input className="yc-input" type="datetime-local" value={para} onChange={(e) => setPara(e.target.value)} /></label>
          <Button className="is-peligro" disabled={!texto.trim() || !para} onClick={() => hecho(avisoAccion({ accion: 'vaciado', texto, para: new Date(para).toISOString() }), 'Aviso enviado: la campana de todos ya brilla.')}>Avisar a todos</Button>
        </div>
        {vaciados.map((a) => (
          <p key={a.id} className="app-muted yc-row"><Badge tone="warn">Programado</Badge> {a.texto} · {a.para && new Date(a.para).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}
            <Button variant="quiet" onClick={() => hecho(avisoAccion({ accion: 'cerrar', id: a.id }), 'Aviso cancelado.')}>Cancelar aviso</Button></p>
        ))}
        {principal ? <Button onClick={ejecutar}>Vaciar ahora</Button> : <p className="app-muted">Vaciar lo hace el super administrador.</p>}
      </section>
      {principal && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="rg-t">
          <h2 id="rg-t" className="app-h3">Respaldo general del sistema</h2>
          <p className="app-muted">Un archivo (.json.gz) con todos los datos: WIP con su HxH y HxH por día, Yield, estructura y rutas, accesos, avisos y comentarios con sus adjuntos. Las cuentas no van (se quedan en la base). Úsalo para liberar espacio: descarga el respaldo, borra todo y, cuando haga falta, vuelve a cargarlo.</p>
          <div className="yc-row">
            <Button variant="primary" disabled={!!ocupado} onClick={descargarTodo}>{ocupado === 'descargar' ? 'Preparando…' : 'Descargar respaldo general'}</Button>
            <label className={`yc-btn yc-btn-secondary${ocupado ? ' is-disabled' : ''}`}>{ocupado === 'cargar' ? 'Cargando…' : 'Cargar respaldo general'}<input type="file" accept=".gz,.json" hidden disabled={!!ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) cargar(f); }} /></label>
            <Button disabled={!!ocupado} onClick={borrar}>{ocupado === 'borrar' ? 'Borrando…' : 'Borrar todos los datos'}</Button>
          </div>
        </section>
      )}
      {principal && base && (
        <section className="yc-card yc-pad app-sec" aria-labelledby="lt-t">
          <h2 id="lt-t" className="app-h3">Limpieza por tabla</h2>
          <p className="app-muted">Elige qué vaciar: antes se descarga el respaldo general. Borrar solo marca el espacio como libre; «Compactar» lo devuelve de verdad (tarda unos segundos y bloquea cada tabla mientras la reescribe). Base: <b className="app-mono">{mb(base.bytes)}</b>.</p>
          <div className="yc-table-wrap">
            <table className="yc-table">
              <thead><tr><th /><th>Tabla</th><th className="num">Filas</th><th className="num">Tamaño</th></tr></thead>
              <tbody>{TABLAS_DATOS.map(([t, nombre]) => (
                <tr key={t}><td><input type="checkbox" aria-label={`Vaciar ${nombre}`} checked={elegidas.includes(t)} onChange={(e) => setElegidas(e.target.checked ? [...elegidas, t] : elegidas.filter((x) => x !== t))} /></td>
                  <td>{nombre} <span className="app-muted app-mono">{t}</span></td><td className="num">{(tabla(t)?.filas ?? 0).toLocaleString('es-MX')}</td><td className="num">{mb(tabla(t)?.bytes ?? 0)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="yc-row">
            <Button disabled={!!ocupado || !elegidas.length} onClick={limpiar}>{ocupado === 'limpiar' ? 'Vaciando…' : `Vaciar seleccionadas (${elegidas.length})`}</Button>
            <Button disabled={!!ocupado} onClick={compactarBase}>{ocupado === 'compactar' ? 'Compactando…' : 'Compactar la base'}</Button>
          </div>
        </section>
      )}
      {msg && <p className="app-muted" role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> {msg[1]}</p>}
    </>
  );
}

/** Parámetros de análisis (2.73): los usan las métricas del servidor y el reporte de seriales. */
function ParametrosAnalisis() {
  const [p, setP] = useState<Parametros>(), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  useEffect(() => { loadParametros().then(setP, (e) => setMsg(['bad', e.message])); }, []);
  const campo = (label: string, k: keyof Parametros, min: number, max: number, step = 1) => <label className="yc-field">{label}<input className="yc-input" type="number" min={min} max={max} step={step} value={p![k]} onChange={(e) => setP({ ...p!, [k]: Number(e.target.value) })} /></label>;
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="par-t">
      <h2 id="par-t" className="app-h3">Parámetros de análisis</h2>
      <p className="app-muted">Los usan las métricas del servidor y el reporte de Historia por serial. Las pantallas y sus gráficas siguen con el corte de 80 %. Con peso 0, el NDF no cambia nada; con otro, sale un «Yield ajustado» aparte.</p>
      {p && <div className="yc-row app-acc-form">
        {campo('Corte del Pareto (%)', 'umbral_pareto', 50, 99)}{campo('Días si no se piden fechas', 'ventana_dias', 1, 365)}{campo('Peso del NDF (0 a 1)', 'peso_ndf', 0, 1, 0.05)}{campo('Horas parecidas (minutos)', 'ventana_min', 0, 1440)}
        <Button onClick={() => saveParametros(p).then(() => setMsg(['ok', 'Parámetros guardados.']), (e) => setMsg(['bad', e.message]))}>Guardar</Button>
      </div>}
      {msg && <p className="app-muted" role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> {msg[1]}</p>}
    </section>
  );
}

/** Meta FPY y mínimo de entradas para juzgar una estación (0.73): para todos, al instante (cada quien al recargar la página). */
function Metas() {
  // las vigentes: setMetas las actualiza al guardar
  const [m, setM] = useState({ fpy: META_FPY, min: MIN_SAMPLE, wip: META_WIP }), [msg, setMsg] = useState<['ok' | 'bad', string]>();
  const guardar = () => avisoAccion({ accion: 'metas', ...m }).then(() => { setMetas(m); /* sin tocar el store: la clave de la página la volvería a montar y se perdería este mensaje */ setMsg(['ok', `Meta FPY ${m.fpy} % · mínimo ${m.min} entradas${m.wip ? ` · tope de WIP ${m.wip}` : ''}. Los demás la ven al recargar la página.`]); }, (e) => setMsg(['bad', e.message]));
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="met-t">
      <h2 id="met-t" className="app-h3">Meta FPY y muestra mínima</h2>
      <p className="app-muted">Con FPY igual o mayor que la meta, la estación está OK; con menos entradas que el mínimo, «Datos insuficientes» (no se juzga). También marcan los cuellos de botella del WIP y la línea punteada de las gráficas.</p>
      <div className="yc-row app-acc-form">
        <label className="yc-field">Meta FPY (%)<input className="yc-input" type="number" min={50} max={100} step={0.5} value={m.fpy} onChange={(e) => setM({ ...m, fpy: Number(e.target.value) })} /></label>
        <label className="yc-field">Mínimo de entradas<input className="yc-input" type="number" min={1} max={1000} step={1} value={m.min} onChange={(e) => setM({ ...m, min: Number(e.target.value) })} /></label>
        <label className="yc-field">Tope de WIP en proceso (0 = sin tope)<input className="yc-input" type="number" min={0} step={1} value={m.wip} onChange={(e) => setM({ ...m, wip: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
        <Button onClick={guardar}>Guardar</Button>
      </div>
      {msg && <p className="app-muted" role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : 'Error'}</Badge> {msg[1]}</p>}
    </section>
  );
}
