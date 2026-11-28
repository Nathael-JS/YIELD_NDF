// Base de datos · Rutas de flujo (generales, para todos los modelos): la línea de estaciones, sus reparaciones (R_), los retornos
// y los saltos, como el diagrama de ruta del MES. Viven en la base; el Dashboard de WIP las dibuja todas con las piezas del corte.
// Una ruta nueva se lee de la captura del diagrama del MES (OCR en el navegador) y se revisa como texto antes de guardar.
import { useEffect, useState } from 'react';
import { RouteMap } from '../../components/flow.tsx';
import { Badge, Button, FileChip, Select, type Tone } from '../../components/ui.tsx';
import { loadWipFlujo, loadWipRutas, saveWipRuta, type WipRuta } from '../../lib/db.ts';
import { mapaDe, rutaATexto, textoARuta } from '../../lib/ruta.ts';
import { lugarDe, type Paso } from '../../lib/wip.ts';
import { shortDate, useApp } from '../../store.ts';

const NUEVA = '\u0000nueva';

export default function RutasWip() {
  const admin = useApp((s) => s.admin);
  const [rutas, setRutas] = useState<WipRuta[]>([]), [pasos, setPasos] = useState<Paso[]>([]), [sel, setSel] = useState('');
  const [nombre, setNombre] = useState(''), [texto, setTexto] = useState(''), [msg, setMsg] = useState<[Tone, string]>(), [busy, setBusy] = useState<string>();
  const recargar = () => loadWipRutas().then(setRutas, (e) => setMsg(['warn', `Sin conexión con la base: ${e.message}`]));
  useEffect(() => { recargar(); loadWipFlujo().then((f) => setPasos(f.pasos), () => {}); }, []);
  const guardada = rutas.find((r) => r.model === sel);
  // al elegir una ruta, el texto parte de la guardada; una nueva empieza vacía (o con lo que lea la imagen)
  useEffect(() => { if (sel === NUEVA) { setNombre(''); setTexto(''); } else if (guardada) { setNombre(guardada.model); setTexto(rutaATexto(guardada)); } }, [sel, guardada]);
  const leida = sel ? textoARuta(nombre.trim(), texto) : undefined;
  const error = leida && (!nombre.trim() ? 'Ponle nombre a la ruta' : sel === NUEVA && rutas.some((r) => r.model === nombre.trim()) ? 'Ya hay una ruta con ese nombre' : leida.error);
  const mapa = leida && !leida.error ? mapaDe(leida.ruta, [], (s) => lugarDe(pasos, '', s)) : undefined;

  async function deImagen(...files: File[]) {
    setBusy('Leyendo la imagen…'); setMsg(undefined);
    try {
      const { leerRuta } = await import('../../lib/ocrRuta.ts');
      const r = await leerRuta(nombre.trim(), files, [...new Set([...pasos.map((p) => p.station), ...rutas.flatMap((x) => x.estaciones.map((e) => e.station))])]);
      setTexto(r.texto);
      setMsg(r.dudosas.length ? ['warn', `Revisa estos nombres antes de guardar: ${r.dudosas.join(' · ')}.`] : ['ok', `Leída de ${files.length} ${files.length === 1 ? 'imagen' : 'imágenes'}. Revisa la ruta y agrega a mano los saltos y las líneas que pasan de una imagen a otra.`]);
    } catch (e) { setMsg(['bad', `No se pudo leer la imagen: ${(e as Error).message}`]); } finally { setBusy(undefined); }
  }
  async function enviar(borrar: boolean) {
    if (!leida || (!borrar && error)) return;
    if (borrar && !confirm(`¿Quitar la ruta «${sel}»?`)) return;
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
      <p className="app-muted">Rutas generales (para todos los modelos), como el diagrama de ruta del MES: la línea de estaciones en orden, sus reparaciones (R_), los retornos y los saltos. El Dashboard las dibuja todas con las piezas del corte. Para agregar una, sube la captura del diagrama: se lee aquí mismo y la revisas antes de guardarla. Solo un administrador las cambia.</p>
      <div className="app-rutas-head">
        <Select label="Ruta" value={sel} onChange={(v) => { setSel(v); setMsg(undefined); }} options={[{ value: '', label: `Elige una ruta (${rutas.length})` }, ...rutas.map((r) => r.model), ...(admin ? [{ value: NUEVA, label: '+ Nueva ruta' }] : [])]} />
        {guardada && <span className="app-muted">{guardada.estaciones.length} estaciones · guardada por {guardada.usuario}{guardada.guardada ? ` · ${shortDate(new Date(guardada.guardada))}` : ''}</span>}
      </div>
      {sel && (
        <>
          <div className="app-rutas-head">
            <label className="yc-field">Nombre<input className="yc-input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} readOnly={!admin} placeholder="Final Assy · SA029400" /></label>
            {admin && <FileChip type="RUTA · IMAGEN" accept="image/png,image/jpeg,image/webp" multiple onFile={deImagen} status={busy?.startsWith('Leyendo') ? 'comparing' : 'empty'}
              meta={busy?.startsWith('Leyendo') ? busy : 'Captura del diagrama de ruta del MES (varias, en orden, si la ruta no cabe en una)'} />}
          </div>
          <div className="app-rutas-body">
            <label className="yc-field">Ruta (una estación por renglón; «R» si tiene reparación; «R_X &gt; Y» retorno; «X &gt; Y» salto)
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
