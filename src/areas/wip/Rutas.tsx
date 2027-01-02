// Base de datos · Rutas de flujo (de unos modelos, o generales): la línea de estaciones, sus reparaciones (R_), los retornos
// y los saltos, como el diagrama de ruta del MES. Viven en la base; el Dashboard de WIP las dibuja todas con las piezas del corte.
// «Validar ruta»: las capturas del diagrama del MES se leen en el navegador (OCR) y se comparan con las guardadas: coincide, cambia
// (con sus diferencias, para actualizarla) o es nueva (nombrada por su última estación). Abajo, el editor para ajustes a mano.
import { useEffect, useRef, useState } from 'react';
import { RouteMap } from '../../components/flow.tsx';
import { Badge, Button, FileChip, Select, type Tone } from '../../components/ui.tsx';
import { confirmar } from '../../lib/confirmar.ts';
import { loadWipFlujo, loadWipRutas, saveWipRuta, type WipRuta } from '../../lib/db.ts';
import { mapaDe, rutaATexto, textoARuta, textoARutas, type Ruta } from '../../lib/ruta.ts';
import type { Resultado } from '../../lib/ocrRuta.ts';
import { lugarDe, type Paso } from '../../lib/wip.ts';
import { shortDate, useApp } from '../../store.ts';

const NUEVA = '\u0000nueva';
/** Qué renglones pone y quita la ruta nueva. */
const cambios = (antes: Ruta, r: Ruta) => { const [a, b] = [antes, r].map((x) => rutaATexto(x).split('\n')), d = [...b.filter((x) => !a.includes(x)).map((x) => `+ ${x}`), ...a.filter((x) => !b.includes(x)).map((x) => `− ${x}`)]; return d.length || a.join() === b.join() ? d : ['Cambia el orden de las estaciones']; };
const ESTADO = { coincide: ['ok', 'Coincide'], cambia: ['warn', 'Cambia'], nueva: ['info', 'Nueva'] } as const;

export default function RutasWip() {
  const jefe = useApp((s) => s.admin), editables = useApp((s) => !!s.cuenta.rutasEditables), admin = jefe && editables; // modo estático: solo se ven
  const [rutas, setRutas] = useState<WipRuta[]>([]), [pasos, setPasos] = useState<Paso[]>([]), [sel, setSel] = useState('');
  const [res, setRes] = useState<Resultado[]>(), [deTexto, setDeTexto] = useState(false), [nombre, setNombre] = useState(''), [texto, setTexto] = useState(''), [msg, setMsg] = useState<[Tone, string]>(), [busy, setBusy] = useState<string>();
  const recargar = () => loadWipRutas().then(setRutas, (e) => setMsg(['warn', `Sin conexión con la base: ${e.message}`]));
  useEffect(() => { recargar(); loadWipFlujo().then((f) => setPasos(f.pasos), () => {}); }, []);
  const guardada = rutas.find((r) => r.model === sel), pendiente = useRef<Ruta | undefined>(undefined); // «Editar antes de guardar» llena el editor con lo leído
  // al elegir una ruta, el texto parte de la guardada; una nueva empieza vacía (o con lo que lea la imagen)
  useEffect(() => { const p = pendiente.current; pendiente.current = undefined; if (p || sel === NUEVA) { setNombre(p?.model ?? ''); setTexto(p ? rutaATexto(p) : ''); } else if (guardada) { setNombre(guardada.model); setTexto(rutaATexto(guardada)); } }, [sel, guardada]);
  const leida = sel ? textoARuta(nombre.trim(), texto) : undefined;
  const otra = (r: Ruta, quitar?: string) => rutas.find((x) => x.model !== r.model && x.model !== quitar && x.modelos?.some((m) => r.modelos?.includes(m)))?.model; // un modelo sigue una sola ruta
  const choca = leida && otra(leida.ruta, guardada?.model);
  const error = leida && (!nombre.trim() ? 'Ponle nombre a la ruta' : sel === NUEVA && rutas.some((r) => r.model === nombre.trim()) ? 'Ya hay una ruta con ese nombre' : leida.error || (choca && `Uno de sus modelos ya está en la ruta «${choca}»`));
  const mapa = leida && !leida.error ? mapaDe(leida.ruta, [], (s) => lugarDe(pasos, '', s)) : undefined;

  async function validarImagenes(...files: File[]) {
    setBusy('Leyendo…'); setMsg(undefined); setRes(undefined); setDeTexto(false);
    try {
      const { leerFragmentos, validar } = await import('../../lib/ocrRuta.ts');
      // secuencias en orden: cada etapa · board · modelo de la estructura y cada ruta guardada
      const porGrupo = new Map<string, string[]>();
      for (const p of pasos) { const k = `${p.stage}|${p.board}|${p.model}`; (porGrupo.get(k) ?? porGrupo.set(k, []).get(k)!).push(p.station); }
      const r = await leerFragmentos(files, [...porGrupo.values(), ...rutas.map((x) => x.estaciones.map((e) => e.station))]);
      setRes(validar(r.fragmentos, rutas).map((x) => ({ ...x, ruta: { ...x.ruta, modelos: rutas.find((g) => g.model === x.nombre)?.modelos } }))); // la imagen no dice los modelos: se quedan los guardados
      if (r.dudosas.length) setMsg(['warn', `Revisa estos nombres: ${r.dudosas.join(' · ')}.`]);
    } catch (e) { setMsg(['bad', `No se pudo leer la imagen: ${(e as Error).message}`]); } finally { setBusy(undefined); }
  }
  /** Un .txt con varias rutas: se comparan por nombre con las guardadas y se guardan una por una o todas. */
  async function leerTexto(f: File) {
    let rutas: WipRuta[]; // se vuelven a pedir: sin las guardadas todo saldría como «Nueva» y se reemplazaría sin avisar
    loadWipRutas.olvidar();
    try { rutas = await loadWipRutas(); setRutas(rutas); } catch (e) { setRes(undefined); setDeTexto(false); return setMsg(['warn', `Sin conexión con la base: ${(e as Error).message}`]); }
    const { rutas: rs, error: mal } = textoARutas(await f.text()), nombres = new Set(rs.map((r) => r.model));
    const ya = rs.map((r) => rutas.find((x) => !nombres.has(x.model) && x.modelos?.some((m) => r.modelos?.includes(m)))?.model).find(Boolean);
    if (mal || ya || !rs.length) { setRes(undefined); setDeTexto(false); return setMsg(['bad', mal || (ya ? `Uno de sus modelos ya está en la ruta «${ya}»` : 'El archivo no trae rutas: cada una empieza con «ruta: NOMBRE»')]); }
    setMsg(undefined);
    setDeTexto(true); setRes(rs.map((r) => { const g = rutas.find((x) => x.model === r.model); return { nombre: r.model, archivos: [f.name], ruta: r, estado: !g ? 'nueva' : rutaATexto(g) === rutaATexto(r) ? 'coincide' : 'cambia', diferencias: g ? cambios(g, r) : [], notas: r.modelos ? [`Modelos: ${r.modelos.join(' · ')}`] : [] }; }));
  }
  async function guardarTodas() {
    const faltan = res!.filter((x) => x.estado !== 'coincide'), cambian = faltan.filter((x) => x.estado === 'cambia').length;
    if (cambian && !(await confirmar(`Se reemplazan ${cambian} rutas guardadas. ¿Seguir?`, 'Guardar todas'))) return;
    setBusy('Guardando…');
    const van = new Set<Ruta>();
    try { for (const x of faltan) { await saveWipRuta(x.ruta); van.add(x.ruta); } setMsg(['ok', `${van.size} rutas guardadas para todos.`]); }
    catch (e) { setMsg(['bad', `Se guardaron ${van.size} de ${faltan.length}: ${(e as Error).message}`]); }
    setRes((xs) => xs?.map((x) => (van.has(x.ruta) ? { ...x, estado: 'coincide' } : x)));
    await recargar(); setBusy(undefined);
  }
  async function guardarLeida(r: Ruta, nuevo: boolean) {
    if (nuevo && rutas.some((x) => x.model === r.model) && !(await confirmar(`Ya hay una ruta «${r.model}». ¿Reemplazarla?`, 'Reemplazar'))) return;
    setBusy('Guardando…');
    try {
      await saveWipRuta(r); await recargar();
      setRes((xs) => xs?.map((x) => (x.ruta === r ? { ...x, estado: 'coincide', diferencias: [] } : x)));
      setMsg(['ok', `Ruta «${r.model}» guardada para todos.`]);
    } catch (e) { setMsg(['bad', (e as Error).message]); } finally { setBusy(undefined); }
  }
  // una ruta que ya existe se edita con su nombre (para actualizarla); una nueva, como «+ Nueva ruta»
  const editar = (r: Ruta, existe: boolean) => { const destino = existe ? r.model : NUEVA; if (sel === destino) { setNombre(r.model); setTexto(rutaATexto(r)); } else { pendiente.current = r; setSel(destino); } };
  async function enviar(borrar: boolean) {
    if (!leida || (!borrar && error)) return;
    if (borrar && !(await confirmar(`¿Quitar la ruta «${sel}»?`, 'Quitar'))) return;
    setBusy('Guardando…');
    try {
      await saveWipRuta(borrar ? { model: sel, estaciones: [], retornos: [], saltos: [] } : leida.ruta);
      // renombrar = guardar con el nombre nuevo y quitar la anterior
      if (!borrar && guardada && guardada.model !== leida.ruta.model) await saveWipRuta({ model: guardada.model, estaciones: [], retornos: [], saltos: [] });
      await recargar();
      setSel(borrar ? '' : leida.ruta.model);
      setMsg(['ok', borrar ? `Se quitó la ruta «${sel}».` : `Ruta «${leida.ruta.model}» guardada para todos.`]);
    } catch (e) { setMsg(['bad', (e as Error).message]); } finally { setBusy(undefined); }
  }

  return (
    <section className="yc-card yc-pad app-sec app-rutas" aria-labelledby="rutas-t">
      <h2 id="rutas-t" className="app-h3">Rutas de flujo · WIP</h2>
      <p className="app-muted">Como el diagrama de ruta del MES: la línea de estaciones en orden, sus reparaciones (R_), los retornos y los saltos. Una ruta con modelos solo cuenta las piezas de esos modelos; sin ellos, las de todos. Resumen las dibuja con las piezas del corte. Solo un administrador las cambia.</p>
      {!editables && <p className="app-muted" role="status"><Badge tone="info">Modo estático</Badge> Las rutas y los tiempos se ven y se usan, pero por ahora no se cambian.</p>}
      {editables && <FileChip type="Validar ruta" accept="image/png,image/jpeg,image/webp" multiple onFile={validarImagenes} status={busy === 'Leyendo…' ? 'comparing' : res && !deTexto ? 'loaded' : 'empty'}
        meta={busy === 'Leyendo…' ? 'Leyendo las imágenes…' : 'Capturas del diagrama de ruta del MES (todas las de una o varias rutas): se leen aquí y se comparan con las guardadas'} />}
      {admin && <FileChip type="Varias rutas" accept=".txt,text/plain" status={deTexto ? 'loaded' : 'empty'} onFile={leerTexto} meta="Un archivo .txt con varias rutas: cada una empieza con «ruta: NOMBRE» y sigue como en el editor de abajo" />}
      {admin && deTexto && res && res.filter((x) => x.estado !== 'coincide').length > 1 && <div className="yc-row"><Button variant="primary" disabled={!!busy} onClick={guardarTodas}>Guardar todas</Button></div>}
      {res && (
        <ul className="app-rutas-res" aria-label="Resultado de la validación">
          {res.map((r) => (
            <li key={r.nombre + r.archivos.join()} className="yc-card">
              <header><h3 className="app-h3">Ruta {r.nombre}</h3><Badge tone={ESTADO[r.estado][0]}>{ESTADO[r.estado][1]}</Badge>
                <span className="app-muted">{r.archivos.join(' · ')} · {r.ruta.estaciones.length} estaciones · {r.ruta.retornos.length} retornos · {r.ruta.saltos.length} saltos</span></header>
              {r.estado === 'coincide' && <p className="app-muted">Coincide con la ruta guardada.</p>}
              {r.diferencias.length > 0 && <ul className="app-rutas-dif">{r.diferencias.map((x) => <li key={x}>{x}</li>)}</ul>}
              {r.notas.length > 0 && <ul className="app-rutas-dif is-nota">{r.notas.map((x) => <li key={x}>{x}</li>)}</ul>}
              <RouteMap title={`Ruta ${r.nombre} leída`} {...mapaDe(r.ruta, [], (s) => lugarDe(pasos, '', s))} />
              {admin && r.estado !== 'coincide' && (
                <div className="yc-row">
                  <Button variant="primary" disabled={!!busy} onClick={() => guardarLeida(r.ruta, r.estado === 'nueva')}>{r.estado === 'nueva' ? `Agregar «${r.nombre}»` : `Actualizar «${r.nombre}»`}</Button>
                  <Button disabled={!!busy} onClick={() => editar(r.ruta, r.estado === 'cambia')}>Editar antes de guardar</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3 className="app-h3">{admin ? 'Editar una ruta' : 'Ver una ruta'}</h3>
      <div className="app-rutas-head">
        <Select label="Ruta" value={sel} onChange={(v) => { setSel(v); setMsg(undefined); }} options={[{ value: '', label: `Elige una ruta (${rutas.length})` }, ...rutas.map((r) => r.model), ...(admin ? [{ value: NUEVA, label: '+ Nueva ruta' }] : [])]} />
        {guardada && <span className="app-muted">{guardada.estaciones.length} estaciones · guardada por {guardada.usuario}{guardada.guardada ? ` · ${shortDate(new Date(guardada.guardada))}` : ''}</span>}
      </div>
      {sel && (
        <>
          <label className="yc-field app-rutas-nombre">Nombre (su última estación antes de STOCKIN)<input className="yc-input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} readOnly={!admin} placeholder="KANBAN_IN" /></label>
          <div className="app-rutas-body">
            <label className="yc-field">Ruta (una estación por renglón; «R» si tiene reparación; «R_X &gt; Y» retorno; «X &gt; Y» salto; «modelos: A B» si no es para todos)
              <textarea className="yc-input app-rutas-txt" value={texto} onChange={(e) => setTexto(e.target.value)} spellCheck={false} rows={14} readOnly={!admin} />
            </label>
            {error ? <p role="alert"><Badge tone="bad">Ruta</Badge> {error}</p>
              : <p className="app-muted">{leida!.ruta.estaciones.length} estaciones · {leida!.ruta.estaciones.filter((e) => e.rep).length} con reparación · {leida!.ruta.retornos.length} retornos · {leida!.ruta.saltos.length} saltos</p>}
          </div>
          {mapa && <RouteMap title={`Vista previa de la ruta ${nombre}`} {...mapa} />}
          {admin && (
            <div className="yc-row">
              <Button variant="primary" disabled={!!busy || !!error} onClick={() => enviar(false)}>Guardar para todos</Button>
              {guardada && <Button disabled={!!busy} onClick={() => enviar(true)}>Quitar la ruta</Button>}
            </div>
          )}
        </>
      )}
      {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Rutas</Badge> {msg[1]}</p>}
    </section>
  );
}
