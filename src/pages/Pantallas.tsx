// Pantallas de piso (en pruebas): cada cuenta maneja las que crea (con sus datos); el administrador, todas. Máximo 8 en el sistema.
// La TV abre el enlace de la pantalla (sin inicio de sesión: sesión de solo lectura, 30 días) y cambia en menos de 15 s.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, MultiSelect, Select } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { enlacePantalla, qrPantalla, type QrPantalla, loadPantallas, loadWipCorte, loadWipCortes, loadWipFlujo, pantallaAccion, type FiltrosPiso, type Pantalla, type WipCorte, type VistaPantalla } from '../lib/db.ts';
import { CAMPOS_PISO } from '../lib/wip.ts';
import { areasDe } from '../areas.ts';
import { useApp } from '../store.ts';
import { PageHead } from './Layout.tsx';

const VISTAS: { value: VistaPantalla; label: string }[] = [{ value: 'piso', label: 'Piso de producción' }, { value: 'dashboard', label: 'Resumen' }, { value: 'horas', label: 'Hora por hora' },
  { value: 'reproducir', label: 'Hora por hora · reproducir en bucle' }, { value: 'graficos', label: 'Gráficos (carrusel)' }, { value: 'comparativas', label: 'Comparar días' }];

// una sola descarga por WIP aunque varias pantallas tengan el mismo dueño (un corte guardado no cambia)
const detalles = new Map<number, ReturnType<typeof loadWipCorte>>();
const detalleDe = (id: number) => detalles.get(id) ?? detalles.set(id, loadWipCorte(id, true).catch((e) => { detalles.delete(id); throw e; })).get(id)!;

const REPETIR = [{ value: '', label: 'Siempre' }, { value: '5', label: '5 min' }, { value: '15', label: '15 min' }, { value: '30', label: '30 min' }, { value: '60', label: '1 h' }, { value: '120', label: '2 h' }];
const QR = [{ value: '', label: 'Sin QR' }, { value: 'enlace', label: 'Sin cuenta (12 h)' }, { value: 'cuenta', label: 'Con cuenta' }];

function Fila({ p, duenos, etapas, cortes, listo }: { p: Pantalla; duenos: { value: string; label: string }[]; etapas: string[]; cortes: WipCorte[]; listo: (msg: string) => void }) {
  const admin = useApp((s) => s.admin), yo = useApp((s) => s.cuenta?.usuario);
  const [vista, setVista] = useState(p.vista), [dueno, setDueno] = useState(p.dueno ?? ''), [etapa, setEtapa] = useState(p.etapa ?? ''), [mensaje, setMensaje] = useState(p.mensaje), [link, setLink] = useState<string>(), [previa, setPrevia] = useState(false), [filtros, setFiltros] = useState<FiltrosPiso>(p.filtros ?? { model: [], mo: [], station: [] });
  const [repetir, setRepetir] = useState(p.repetir ? String(p.repetir) : '');
  const [meta, setMeta] = useState(p.meta ? String(p.meta) : ''), [rmin, setRmin] = useState(p.rango_min ? String(p.rango_min) : ''), [rmax, setRmax] = useState(p.rango_max ? String(p.rango_max) : ''), [opc, setOpc] = useState<FiltrosPiso>({ model: [], mo: [], station: [] });
  // opciones de los filtros (modelo, MO, estación): del último WIP de quien da los datos a esta pantalla; Comparativas no los usa
  const conFiltros = vista !== 'comparativas';
  const id = conFiltros ? cortes.find((c) => c.dueno === (dueno || yo))?.id /* '' = quien envía, como lo guarda el servidor */ : undefined;
  useEffect(() => {
    let vivo = true;
    if (!id) { setOpc({ model: [], mo: [], station: [] }); return; }
    detalleDe(id).then((c) => {
      if (!vivo) return;
      const de = (k: 'model' | 'mo' | 'station') => [...new Set((c.detalle ?? []).map((x) => x[k]))].sort();
      setOpc({ model: de('model'), mo: de('mo'), station: de('station') });
    }, () => {});
    return () => { vivo = false; };
  }, [id]);
  const hecho = (pr: Promise<unknown>, ok: string) => pr.then(() => listo(ok), (e) => listo(e.message));
  const enlace = async () => {
    if (p.enlace && !(await confirmar(`¿Crear un enlace nuevo para «${p.nombre}»? El anterior deja de servir y la TV que lo usa se desconecta.`, 'Crear enlace'))) return;
    enlacePantalla(p.nombre).then((r) => { const u = `${location.origin}/pantalla/${p.nombre}?k=${r.k}`; setLink(u); navigator.clipboard?.writeText(u).catch(() => {}); }, (e) => listo(e.message));
  };
  const qr = async (modo: string, nuevo?: boolean) => {
    if (nuevo && !(await confirmar(`¿Cambiar el QR de «${p.nombre}»? Los celulares que lo escanearon se desconectan.`, 'Cambiar QR'))) return;
    hecho(qrPantalla(p.nombre, (modo || null) as QrPantalla | null, nuevo), modo ? `«${p.nombre}» muestra el QR en menos de 15 s.` : `«${p.nombre}» ya no muestra el QR.`);
  };
  return (
    <li className="yc-card yc-pad app-pnt">
      <header className="yc-row">
        <b className="app-mono">{p.nombre}</b>
        <Badge tone={p.en_linea ? 'ok' : 'neutral'}>{p.en_linea ? 'Conectada' : p.visto ? `Vista ${new Date(p.visto).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}` : 'Sin abrir'}</Badge>
        {admin && p.creador && <span className="app-muted">de {p.creador}</span>}
      </header>
      <div className="app-wip-filters">
        <Select label="Muestra" value={vista} onChange={(v) => setVista(v as VistaPantalla)} options={VISTAS} />
        {admin && <Select label="Datos de" value={dueno} onChange={setDueno} options={[{ value: '', label: 'Quien la creó' }, ...duenos]} />}
        <Select label="Etapa" value={etapa} onChange={setEtapa} options={[{ value: '', label: 'Todas' }, ...etapas]} />
        {/* Piso: con varios valores en un filtro, la TV los turna uno por uno; en las demás vistas se muestran juntos */}
        {conFiltros && CAMPOS_PISO.map(([k, label, todos]) => <MultiSelect key={k} label={label} todos={todos} value={filtros[k]} options={opc[k]} onChange={(v) => setFiltros({ ...filtros, [k]: v })} />)}
        {vista === 'piso' && <label className="yc-field">Meta por hora<input className="yc-input" type="number" min={1} inputMode="numeric" value={meta} onChange={(e) => setMeta(e.target.value)} placeholder="Opcional" /></label>}
        {/* rango aceptable por hora: sin él, la meta ±15 % */}
        {vista === 'piso' && <label className="yc-field">Rango mínimo<input className="yc-input" type="number" min={1} inputMode="numeric" value={rmin} onChange={(e) => setRmin(e.target.value)} placeholder={+meta > 0 ? String(Math.round(+meta * 0.85)) : 'Opcional'} /></label>}
        {vista === 'piso' && <label className="yc-field">Rango máximo<input className="yc-input" type="number" min={1} inputMode="numeric" value={rmax} onChange={(e) => setRmax(e.target.value)} placeholder={+meta > 0 ? String(Math.round(+meta * 1.15)) : 'Opcional'} /></label>}
        {/* la reproducción en la TV arranca sola; aquí se elige cuánto tiempo repite (después se queda en la última hora) */}
        {vista === 'reproducir' && <Select label="Repetir la animación" value={repetir} onChange={setRepetir} options={REPETIR} />}
        <Select label="QR en la TV" value={p.qr ?? ''} onChange={(v) => qr(v)} options={QR} />
        <label className="yc-field app-grow">Mensaje en la pantalla<input className="yc-input" value={mensaje} maxLength={300} onChange={(e) => setMensaje(e.target.value)} placeholder="Opcional: «Junta de turno 15:00»" /></label>
      </div>
      <div className="yc-row">
        <Button variant="primary" onClick={() => hecho(pantallaAccion({ nombre: p.nombre, vista, dueno, etapa, mensaje, ...(conFiltros ? { filtros } : {}), ...(vista === 'reproducir' && +repetir > 0 ? { repetir: +repetir } : {}), ...(vista === 'piso' ? { ...(+meta > 0 ? { meta: Math.round(+meta) } : {}), ...(+rmin > 0 && +rmax > +rmin ? { min: Math.round(+rmin), max: Math.round(+rmax) } : {}) } : {}) }), `«${p.nombre}» cambia en menos de 15 s.${vista === 'piso' && (rmin || rmax) && !(+rmin > 0 && +rmax > +rmin) ? ' El rango no se guardó: pon mínimo y máximo, con el mínimo menor.' : ''}`)}>Enviar a la pantalla</Button>
        <Button onClick={() => hecho(pantallaAccion({ accion: 'actualizar', nombre: p.nombre }), `«${p.nombre}» vuelve a cargar sus datos en menos de 15 s.`)}>Actualizar</Button>
        <Button onClick={enlace}>{p.enlace ? 'Nuevo enlace' : 'Crear enlace'}</Button>
        <Button aria-expanded={previa} onClick={() => setPrevia(!previa)}>{previa ? 'Cerrar vista previa' : 'Vista previa'}</Button>
        {p.qr === 'enlace' && <Button onClick={() => qr('enlace', true)}>Nuevo QR</Button>}
        <Button variant="quiet" onClick={async () => await confirmar(`¿Eliminar «${p.nombre}»? La TV se desconecta.`, 'Eliminar') && hecho(pantallaAccion({ accion: 'quitar', nombre: p.nombre }), 'Pantalla eliminada.')}>Eliminar</Button>
      </div>
      {/* la misma página de la TV, a escala; solo se carga (y pregunta cada 15 s) mientras está abierta */}
      {previa && <div className="app-pnt-previa"><iframe src={`/pantalla/${encodeURIComponent(p.nombre)}?previa`} title={`Vista previa de ${p.nombre}`} loading="lazy" /></div>}
      {link && (
        <p className="app-pnt-link" role="status">
          <b>Enlace para la TV</b> (copiado; ábrelo una vez en la TV, sin iniciar sesión):
          <input className="yc-input app-mono" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Enlace de la pantalla" />
          <span className="app-muted">Trátalo como una contraseña: quien lo tenga ve el WIP de esta pantalla (solo lectura). Si se comparte de más, crea uno nuevo.</span>
        </p>
      )}
    </li>
  );
}

export default function Pantallas() {
  const admin = useApp((s) => s.admin), wip = useApp((s) => areasDe(s.cuenta.areas).some((a) => a.id === 'wip'));
  const [d, setD] = useState<{ pantallas: Pantalla[]; maximo: number }>(), [duenos, setDuenos] = useState<{ value: string; label: string }[]>([]), [etapas, setEtapas] = useState<string[]>([]), [cortes, setCortes] = useState<WipCorte[]>([]);
  const [msg, setMsg] = useState<string>(), [nuevo, setNuevo] = useState('');
  const recargar = () => document.hidden ? undefined : loadPantallas().then(setD, (e) => setMsg(e.message)); // pestaña oculta: no pregunta
  useEffect(() => {
    recargar(); const t = setInterval(recargar, 20e3); document.addEventListener('visibilitychange', recargar); // al volver a la pestaña, al día
    loadWipCortes().then(setCortes, () => {});
    if (admin) loadWipCortes().then((cs) => setDuenos([...new Map(cs.map((c) => [c.dueno, c.usuario])).entries()].filter(([v]) => v).map(([value, nombre]) => ({ value, label: `${nombre} (${value})` }))), () => {});
    loadWipFlujo().then((f) => setEtapas([...new Set(f.pasos.map((x) => x.stage))]), () => {});
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', recargar); };
  }, [admin]);
  const listo = (m: string) => { setMsg(m); recargar(); };
  return (
    <>
      <PageHead title="Pantallas de piso" sub="Crea una pantalla y abre su enlace en la TV, sin iniciar sesión. Se actualiza sola con cada WIP.">{wip && <Link className="yc-btn yc-btn-secondary" to="/wip/piso">Ver Piso aquí</Link>}</PageHead>
      <section className="yc-card yc-pad app-sec">
        <div className="yc-row app-acc-form">
          <label className="yc-field">Nueva pantalla<input className="yc-input" value={nuevo} onChange={(e) => setNuevo(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} placeholder="linea-1" maxLength={60} /></label>
          <Button disabled={!nuevo} onClick={() => pantallaAccion({ accion: 'crear', nombre: nuevo }).then(() => { setNuevo(''); listo(`«${nuevo}» creada: genera su enlace para la TV.`); }, (e) => setMsg(e.message))}>Crear</Button>
          {d && <span className="app-muted">{admin ? `${d.pantallas.length} de ${d.maximo} pantallas` : `Máximo ${d.maximo} pantallas en todo el sistema`}</span>}
        </div>
        {msg && <p className="app-muted" role="status">{msg}</p>}
      </section>
      {d && !d.pantallas.length && <p className="yc-card app-empty">Aún no tienes pantallas.</p>}
      <ul className="app-pnt-list">{d?.pantallas.map((p) => <Fila key={`${p.nombre}|${p.actualizada}`} p={p} duenos={duenos} etapas={etapas} cortes={cortes} listo={listo} />)}</ul>
    </>
  );
}
