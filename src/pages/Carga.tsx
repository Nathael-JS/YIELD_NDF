import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { enviarACarga, faltan, rasgos, reconocer, revisar, TIPOS, tomarParaCargar, type Donde, type Tipo } from '../lib/ml.ts';
import { useLocation, useNavigate } from 'react-router-dom';
import { DetailDrawer } from '../areas/carga/DetailDrawer.tsx';
import { FileSlotCard } from '../areas/carga/FileSlotCard.tsx';
import { GraphSchedulePanel } from '../areas/carga/GraphSchedulePanel.tsx';
import { HistorialArchivo } from '../areas/carga/HistorialArchivo.tsx';
import { ValidationBar } from '../areas/carga/ValidationBar.tsx';
import { WipSummaryPanel } from '../areas/carga/WipSummaryPanel.tsx';
import { Badge, Button, type Tone } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { loadMl, loadWipCortes, MAX_FALLAS, MAX_PIEZAS_CORTE, saveEjemploMl, saveEventos, saveReparaciones, saveCargaVinc, saveSubDia, saveTotal, seguirTrabajo, dropTotales, dropVinculos, loadVinculos, saveVinculos, saveWipCorte, type CambioFallas, type CorteGuardado, type EventosGuardados } from '../lib/db.ts';
import { readQc } from '../lib/reparaciones.ts';
import { leerHojas, mergeParsed, parseFile, soloColumnas } from '../lib/files.ts';
import { ensambles, unirVinculos } from '../lib/ensambles.ts';
import { esCopiado, guardarCopia, quitarCopia } from '../lib/archivos.ts';
import { porEmpacar, relevo, SIN_FILTRO, SUBTOTAL_COLUMNAS } from '../lib/empaque.ts';
import { cambiosWip, detalleWip, local, readWip, readWipMo, resumenSub, resumenWip, subensambles, VINC_COLUMNAS, WIP_COLUMNAS, WIPMO_REQUIRED } from '../lib/wip.ts';
import { shortDate, useApp, type FileType, type LoadedFile, totalListo, deBase } from '../store.ts';
import { cruceDe } from './Conexiones.tsx';
import { traerFamilias } from './Familias.tsx';
import { recordado, recordar } from '../lib/filtro.ts';
import { eventosDe, familia, leerComo } from '../lib/familias.ts';
import { Icon, PageHead } from './Layout.tsx';
import { I, useArea, type Area } from '../areas.ts';
import { useT } from '../lib/i18n.ts';
import { explicar, type Explica } from '../lib/explica.ts';
import { modelKey } from '../lib/tcqs.ts';

const plural = (n: number, w: string) => `${n.toLocaleString('es-MX')} ${w}${n === 1 ? '' : 's'}`;
const SLOTS: { type: FileType & Tipo; label: string; obligatorio?: true; accept: string; hint: string; multiple?: boolean }[] = [
  { type: 'TCQS', label: 'TCQS', obligatorio: true, accept: '.csv,.xlsx,.xls', hint: 'Yield por orden, modelo y estación (.csv, .xlsx o .xls)' },
  { type: 'FALLAS', label: 'Primeras fallas', accept: '.csv,.xlsx,.xls', hint: 'FirstFail por unidad con su código de error (.csv, .xlsx o .xls): para NDF' },
  { type: 'QM', label: 'QM', accept: '.csv,.xlsx,.xls', hint: 'Yield por día, línea, orden y estación (.csv, .xlsx o .xls): se valida contra el TCQS' },
  { type: 'DFAN', label: 'Data Analysis', accept: '.csv,.xlsx,.xls', hint: 'Unidades analizadas con su código y location (.csv, .xlsx o .xls): cruce con las primeras fallas y Pareto de 2do nivel' },
  { type: 'WIP', label: 'WIP', obligatorio: true, accept: '.xlsx,.csv,.xls', hint: 'Reporte WIP del MES por pieza, general o de una o varias órdenes (.xlsx): dónde está cada una y desde hace cuánto', multiple: true },
  { type: 'QC', label: 'QC', obligatorio: true, accept: '.csv,.xlsx,.xls', hint: 'Cada falla con su prueba y reparación: P/N, RefDes, tester y código RC (.csv, .xlsx o .xls). Para el Reporte de fallas' },
  { type: 'WIPMO', label: 'WIP por orden', accept: '.xls,.xlsx,.csv', hint: 'Resumen del MES por orden (.xls): piezas de cada MO en cada estación. Se ve en Flujo y acumulación' },
  { type: 'VINCULOS', label: 'Vínculos de subensambles', accept: '.xlsx,.csv,.xls', hint: 'SMT, SWB y MGMT: series ya usadas en un ensamble, con su SN_LINK (.xlsx, .csv o .xls). Los archivos se suman y vuelven al iniciar sesión. Se ve en Subensambles y en Stock y ensamble', multiple: true },
  { type: 'SUBTOTAL', label: 'Total de subensambles', accept: '.xlsx,.csv,.xls', hint: 'Todas las piezas de subensamble, con su SHIP_NO si ya se empacaron (.xlsx, .csv o .xls). Con él, Subensambles muestra lo que falta por empacar' },
];

/** «(.csv, .xlsx o .xls)» → cada extensión en <code>, para que el formato se vea de un vistazo. */
const conFormato = (s: string) => s.split(/(\.(?:csv|xlsx|xls)\b)/).map((x, i) => (i % 2 ? <code key={i}>{x}</code> : x));
/** Extensión fuera de `accept` (al arrastrar no se filtra): se rechaza antes de leer. */
const fueraDe = (accept: string, f: File) => !accept.split(',').some((e) => f.name.toLowerCase().endsWith(e.trim()));

interface Ayuda { tono: Tone; texto: string; /** Columnas que no trae, del reporte de la fila. */ falta?: string[]; otro?: { tipo: Tipo; file: File; donde: Donde };
  /** No se reconoce o le faltan columnas: un administrador puede enseñárselo a la app en Validación. */ ensenar?: boolean }
/** Muchos archivos de una vez: se pregunta antes de leerlos. */
const MUCHOS = 5;
/** El guardado que corre en el servidor: su número y lo que hace falta para decir cómo terminó. */
interface Trabajo { id: string; corte?: string; piezas?: number }
const GUARDANDO = 'Guardando en la base… Puedes cambiar de página o recargar: sigue en el servidor.';
/** «Actualizar» manda solo los cambios; si el servidor pide el corte completo y la página ya se recargó, nadie lo reenvía. */
const SIN_BASE = 'el servidor necesita el corte completo. Vuelve a cargar el archivo.';
/** El guardado de vínculos en marcha: la carga que sigue y «Borrar archivo» lo esperan. */
let guardando: Promise<unknown> = Promise.resolve();
/** Ya están en la base: la próxima vez manda lo que ella tenga. */
const enLaBase = () => { const { files: { VINCULOS: v }, setFile } = useApp.getState(); if (v?.pendiente) setFile('VINCULOS', { ...v, pendiente: undefined }); };
const enMarcha = (s: string) => s === GUARDANDO || s === 'Enviando…' || s.startsWith('Actualizando:');
const noGuardado = (type: FileType, error: string) => (type === 'WIP' ? `No se guardó en el historial: ${error}` : `No se guardó en la base: ${error}${type === 'SUBTOTAL' || type === 'VINCULOS' ? ' Al cerrar sesión se borra de este equipo.' : ''}`);
/** Cómo terminó, con lo que contestó el servidor. */
function guardado(type: FileType, r: unknown, { corte, piezas }: Omit<Trabajo, 'id'> = {}): [Tone, string] {
  if (type === 'SUBTOTAL') { const x = r as { corte: string; antiguo: string | null }; return x.antiguo ? ['warn', `No se guardó en la base: ya tiene uno más nuevo (${x.antiguo}).`] : ['ok', `Guardado en la base: datos al ${x.corte}. Vuelve al iniciar sesión.`]; }
  if (type === 'VINCULOS') { const x = r as { piezas: number; choque: boolean }; return x.choque ? ['warn', 'No se guardó en la base: otro equipo guardó los suyos al mismo tiempo. Vuelve a cargar el archivo para sumarlos.'] : ['ok', `Guardado en la base: ${x.piezas.toLocaleString('es-MX')} piezas con sus vínculos. Vuelven al iniciar sesión.`]; }
  if (type === 'QC') {
    const x = r as { filas: number; cambio?: CambioFallas };
    return ['ok', `Guardado en la base: ${x.filas.toLocaleString('es-MX')} filas del QC.${x.cambio?.antes
      ? ` Contra la carga anterior: ${x.cambio.nuevas.toLocaleString('es-MX')} fallas nuevas, ${x.cambio.reparadas.toLocaleString('es-MX')} reparadas y ${x.cambio.salieron.toLocaleString('es-MX')} que ya no vienen; el detalle está en el Reporte de fallas.` : ''}`];
  }
  const x = r as CorteGuardado;
  return x.repetido ? ['neutral', `Este corte (${corte}) ya estaba en el historial.`]
    : x.antiguo ? ['warn', `Datos antiguos: este corte (${corte}) es anterior al último guardado (${x.antiguo}). Se ve en WIP y en Resumen como datos antiguos; en Hora por hora queda como desfasado (sin HxH).`] : ['ok', `Guardado en el historial: corte ${corte}, ${piezas} piezas en proceso.${x.movimientos != null ? ` HxH: ${x.movimientos} piezas cambiaron desde el corte anterior.` : ''}`];
}
const seguir = async (n: number) => n <= MUCHOS || confirmar(`Son ${n} archivos: leerlos todos puede tardar y la página puede ir lenta. ¿Seguir?`, 'Cargar todos');

/** Un cuadrito por columna obligatoria del reporte; hueco: no vino. */
const Tira = ({ tipo, falta = [] }: { tipo: Tipo; falta?: string[] }) => {
  const cols = TIPOS[tipo].firma;
  return <span className="app-tira" role="img" aria-label={`${cols.length - falta.length} de ${cols.length} columnas`}>{cols.map((c) => <i key={c} title={c} className={falta.includes(c) ? 'is-falta' : undefined} />)}</span>;
};

interface Historia { id: string; archivo: string; nombre: string; n: number; malas: number }
const HISTORIA = 'trabajos-historia';
/** Cómo terminó de guardarse un archivo de una familia nueva. */
const avisoHistoria = ({ archivo, nombre, n, malas }: Omit<Historia, 'id'>, p: Promise<EventosGuardados>): Promise<Ayuda> => p.then(({ simulado }) => (simulado ? { tono: 'info', texto: `${archivo}: este servidor es de pruebas y no guarda la historia por serial.` }
  : { tono: malas ? 'warn' : 'ok', texto: `${archivo}: ${n.toLocaleString('es-MX')} filas de ${nombre} guardadas en la historia por serial.${malas ? ` ${malas.toLocaleString('es-MX')} no se usaron: sin serial o sin fecha con hora.` : ''}` }), (e) => ({ tono: 'bad', texto: `${archivo}: no se guardó: ${e.message}` }));

/** Lo que dice el asistente y, si el archivo es de otra fila o área, el botón para llevarlo. */
function Aviso({ a, tipo, cerrar }: { a: Ayuda; tipo?: Tipo; cerrar: () => void }) {
  const go = useNavigate(), areas = useApp((s) => s.cuenta.areas), admin = useApp((s) => s.admin), { otro } = a;
  const puede = otro && areas?.some((x) => TIPOS[otro.tipo].ruta.startsWith(`/${x}/`));
  return (
    <div className="app-carga-aviso" role="status">
      {tipo && a.falta && <Tira tipo={tipo} falta={a.falta} />}
      <p className="app-muted"><Badge tone={a.tono}>Asistente</Badge> {a.texto}</p>
      {otro && (puede ? <Button onClick={() => { cerrar(); enviarACarga(otro.tipo, otro.file, otro.donde); go(TIPOS[otro.tipo].ruta); }}>Cargarlo ahí</Button>
        : <p className="app-muted">Tu cuenta no tiene esa área: pídela a un administrador.</p>)}
      {a.ensenar && admin && <p className="app-muted">Como administrador, puedes enseñarle este archivo a la app en Validación del WIP, «Conexiones entre archivos».</p>}
    </div>
  );
}

/** El asistente en frases: una por nodo de texto, para que la traducción las reconozca. */
const Explicacion = ({ e, ver }: { e: Explica; ver: () => void }) => (
  <dl className="app-carga-exp">
    <dt>Trae</dt><dd>{e.trae}</dd>
    {e.conecta.length > 0 && <dt>Se conecta</dt>}{e.conecta.map((x) => <dd key={x}>{x}</dd>)}
    <dt>Atiende primero</dt>{e.atiende.length ? e.atiende.map(([tono, x]) => <dd key={x} className={`is-${tono}`}>{x}</dd>) : <dd className="is-ok">Nada urgente en este archivo</dd>}
    <dd><button type="button" className="app-link" aria-haspopup="dialog" onClick={ver}>Ver el detalle</button></dd>
  </dl>
);

/** Lo que se comprueba de un archivo cargado: columnas, y cuántas filas se usan. */
function comprobar(type: FileType, f: LoadedFile, e?: Explica): [Tone, string][] {
  const label = TIPOS[type].nombre, falta = faltan(type, f.headers), n = (x: number) => x.toLocaleString('es-MX');
  if (falta.length) return [['bad', `${label}: le faltan columnas: ${falta.join(', ')}`]];
  if (e?.vacio) return [['bad', `${label}: ninguna fila se pudo usar`]];
  return [['ok', `${label}: trae todas sus columnas`], e?.malas ? ['warn', `${label}: ${n(e.malas)} de ${n(f.rows.length)} filas sin usar`] : ['ok', `${label}: ${n(f.rows.length)} filas leídas, ninguna con datos que falten`]];
}

/** Una fila por reporte. `entrega`: los archivos que el asistente reconoció para ella al soltarlos en la página. */
function Fila({ type, label, obligatorio, accept, hint, multiple, entrega, explica, alGuardar }: (typeof SLOTS)[number] & { entrega?: File[]; explica?: Explica; /** Terminó un guardado en la base. */ alGuardar: () => void }) {
  const f = useApp((s) => s.files[type]), t = useT();
  const usuario = useApp((s) => s.cuenta.usuario), setFile = useApp((s) => s.setFile), removeFile = useApp((s) => s.removeFile);
  const actualizar = useRef<HTMLInputElement>(null), [detalle, setDetalle] = useState(false);
  const [busy, setBusy] = useState(false), [db, setDb] = useState<[Tone, string]>(), [sub, setSub] = useState<[Tone, string]>(), [copia, setCopia] = useState<[Tone, string]>();
  useEffect(() => { if (db && !enMarcha(db[1])) alGuardar(); }, [db]);
  // el asistente: qué hizo o qué falta y, si el archivo es otro reporte, a dónde llevarlo
  const [ayuda, setAyuda] = useState<Ayuda>(), { key } = useLocation(), ultima = useRef(0), puesta = useRef(0);
  useEffect(() => { const x = tomarParaCargar(type); if (x) load(x.donde, x.file); }, [key]); // viene del asistente o de ML; por `key`: puede ser otra fila de esta página
  useEffect(() => { if (entrega) load(...entrega); }, [entrega]);
  // el guardado que se quedó en marcha (o su resultado) al recargar o cambiar de página
  useEffect(() => {
    const x = recordado<Trabajo>(`trabajo-${type}`), sigue = () => recordado<Trabajo>(`trabajo-${type}`)?.id === x?.id; let aqui = true;
    if (!x) return;
    setDb(['info', GUARDANDO]);
    const poner = (d?: [Tone, string]) => { if (aqui && sigue()) setDb(d); };
    const sigo = seguirTrabajo(x.id);
    if (type === 'VINCULOS') guardando = sigo.then(async (r) => { await totalListo(); if (sigue() && !(r as { choque: boolean }).choque) enLaBase(); }).catch(() => {});
    sigo.finally(loadWipCortes.olvidar).then((r) => poner(guardado(type, r, x)), (e) => poner(e.status === 404 ? undefined : ['warn', noGuardado(type, e.status === 409 ? SIN_BASE : e.message)]));
    return () => { aqui = false; };
  }, []);

  // Subensambles por día: con el WIP y los vínculos cargados se guarda el resumen por orden; otra carga del mismo día lo reemplaza
  function guardarSub() {
    const { WIP: w, VINCULOS: v, WIPMO: mo } = useApp.getState().files;
    setSub(undefined);
    if (!w || !v) return;
    const r = readWip(w, w.cargado), corte = (r.corte || r.ultimo).slice(0, 16);
    if (r.missing.length || !corte) return;
    // los vínculos o el WIP por orden de hoy no cambian lo guardado de un día anterior: falta el WIP de hoy
    if (type !== 'WIP' && corte.slice(0, 10) < local().slice(0, 10)) { setSub(['info', `El WIP cargado es del ${corte.slice(0, 10)}: carga el de hoy para guardar el día.`]); return; }
    const filas = resumenSub(subensambles([...r.piezas, ...r.terminadas, ...r.ocultas], v, mo ? readWipMo(mo) : []), !!mo);
    if (!filas.length) return;
    saveSubDia({ corte, vinculos: (v.cargado ?? corte).slice(0, 16), filas }).then((x) => setSub(x.motivo ? ['warn', `No se cambió el ${x.dia}: ya tiene un WIP ${x.motivo === 'parcial' ? 'con más piezas' : 'más nuevo'}.`]
      : ['ok', `Guardado por día: ${x.dia}, ${plural(filas.length, 'orden').replace(/ordens$/, 'órdenes')}.`]), (e) => setSub(['warn', `No se guardó por día: ${e.message}`]));
  }

  // varios archivos del mismo reporte se unen en uno (los repetidos se quitan al leerlo: una pieza por serial, una entrega por DN)
  // `antes`: «Actualizar» (WIP): el archivo anterior, para enviar al historial solo lo que cambió
  async function load(...args: (File | Donde | { antes: NonNullable<typeof f> })[]) {
    // un solo archivo: con la hoja y el encabezado que eligió el administrador
    const antes = (args.find((x) => x && 'antes' in x) as { antes: NonNullable<typeof f> } | undefined)?.antes;
    args = args.filter((x) => !(x && 'antes' in x));
    const donde = args[0] instanceof File ? undefined : (args[0] as Donde), fs = args.filter((x): x is File => x instanceof File);
    const mal = fs.find((x) => fueraDe(accept, x));
    if (mal) { setAyuda({ tono: 'bad', texto: `${mal.name}: formato no aceptado (usa ${accept.split(',').join(', ')})` }); return; }
    // una lectura larga no debe pisar a otra más nueva que ya se cargó (`puesta`) ni guardarse después de cerrar sesión
    const esta = ++ultima.current, sesion = useApp.getState().session, vale = () => { const s = useApp.getState(); return esta >= puesta.current && !!s.user && s.session === sesion; };
    const avisar = (x?: [Tone, string]) => { if (vale()) setDb(x); };
    const recibido = (d: Omit<Trabajo, 'id'>) => (id: string) => { if (vale()) { recordar(`trabajo-${type}`, { id, ...d }); avisar(['info', GUARDANDO]); } };
    setBusy(true); setAyuda(undefined);
    const name = fs.length > 1 ? `${fs.length} archivos: ${fs.map((x) => x.name).join(', ')}` : fs[0].name;
    try {
      const notas: Ayuda[] = [];
      const parts = await Promise.all(fs.map(async (x) => {
        const p = await parseFile(x, donde).catch((e) => { throw new Error(`${x.name}: ${e instanceof Error ? e.message : 'no se pudo leer'}`); }), falta0 = faltan(type, p.headers);
        if (!falta0.length) return p;
        // con otros nombres de columna: los que ya confirmó un administrador
        await traerFamilias();
        const con = { ...p, headers: leerComo(type, p.headers) }, falta = faltan(type, con.headers);
        if (!falta.length) return con;
        // sin base se decide solo con las reglas
        const { propia, otro, casi, parecido } = revisar(type, await leerHojas(x), await loadMl().then((m) => m.usa, () => [])), nombre = TIPOS[type].nombre;
        if (propia) { notas.push({ tono: 'ok', texto: `${x.name}: los datos se leyeron de la hoja «${propia.hoja}», renglón ${propia.fila + 1}.` }); return { headers: leerComo(type, propia.headers), rows: propia.filas }; }
        if (casi && parecido === type) { notas.push({ tono: 'ok', texto: `${x.name}: se cargó; leí ${casi.cambios.map(([de, a]) => `«${de}» como ${a}`).join(', ')}.` }); return { headers: casi.lectura.headers, rows: casi.lectura.filas }; }
        notas.push(otro ? { tono: 'warn', texto: `${x.name} es ${TIPOS[otro.tipo].nombre} y va en ${TIPOS[otro.tipo].donde}. Aquí no se cargó.`, otro: { ...otro, file: x } }
          : { tono: 'warn', ensenar: true, falta: parecido === type ? falta : undefined, texto: `${x.name}: ${parecido === type ? `parece ${nombre}, pero` : `no parece ${nombre}${parecido === 'desconocido' ? '' : `, se parece más a ${TIPOS[parecido].nombre}`};`} le faltan columnas: ${falta.join(', ')}. No se cargó.` });
        return p;
      }));
      if (!vale()) return;
      const mal = notas.find((x) => x.otro) ?? notas.find((x) => x.tono === 'warn');
      setAyuda(mal ?? notas[0]);
      if (mal) return; // sin sus columnas ningún lector lo usa: se queda lo que ya estaba cargado en esta fila
      const todo = parts.length > 1 ? mergeParsed(parts) : parts[0];
      const falta = type === 'WIPMO' ? WIPMO_REQUIRED.filter((h) => !todo.headers.includes(h)) : []; // su lector distingue mayúsculas
      if (falta.length) throw new Error(`${name}: no es el WIP por orden (faltan ${falta.join(', ')})`);
      // del WIP solo se guardan en el equipo las columnas que se usan (10 de 19): menos memoria y menos espacio
      const leido = { ...(type === 'WIP' ? soloColumnas(todo, WIP_COLUMNAS) : type === 'VINCULOS' ? soloColumnas(todo, VINC_COLUMNAS) : type === 'SUBTOTAL' ? soloColumnas(todo, SUBTOTAL_COLUMNAS) : todo), name, loadedAt: shortDate(new Date()), cargado: local() };
      // otro total: contra el que ya había, que pudo venir de la base
      const rel = type === 'SUBTOTAL' ? (await totalListo(), relevo(useApp.getState().files.SUBTOTAL, leido)) : undefined; let f: LoadedFile = rel?.file ?? leido;
      // los de la base primero: otro equipo de la misma cuenta pudo sumar los suyos. Si no contesta no se guarda, para no pisarlos
      const enBase = type === 'VINCULOS' ? await Promise.all([guardando, totalListo()]).then(() => loadVinculos()).then((x) => x ?? null, () => undefined) : null;
      if (!vale()) return;
      const usar = !rel?.faltan || await confirmar(`En ${name} no vienen ${rel.faltan.toLocaleString('es-MX')} de las ${rel.de.toLocaleString('es-MX')} piezas que ya tenías.`
        + ' Puede ser un reporte parcial. ¿Usarlo de todos modos?', 'Usarlo');
      if (!vale()) return;
      if (!usar) { setAyuda({ tono: 'warn', texto: `${name}: no se cargó; se queda el anterior.` }); return; }
      puesta.current = esta;
      // los vínculos se suman a los que ya había: SMT no quita SWB ni MGMT
      if (type === 'VINCULOS') for (const previo of [useApp.getState().files.VINCULOS, enBase && deBase(enBase)]) if (previo) {
        f = { ...f, ...unirVinculos(previo, f), name: (previo.name.includes(f.name) ? previo.name : f.name.includes(previo.name) ? f.name : `${previo.name}, ${f.name}`).slice(0, 300),
          cargado: previo.cargado! > f.cargado! ? previo.cargado : f.cargado }; // el reloj de este equipo puede ir atrasado: la suma nunca es más vieja que sus partes
      }
      if (type === 'VINCULOS') f.pendiente = true;
      setFile(type, f); recordar(`trabajo-${type}`, undefined);
      // el archivo queda en la base para volver al iniciar sesión; si falla, se sigue usando aquí y se reintenta al abrir la app
      if (esCopiado(type)) {
        const poner = (x: [Tone, string]) => { if (useApp.getState().files[type] === f) setCopia(x); };
        setCopia(undefined);
        guardarCopia(type, f, () => useApp.getState().files[type] === f).then((x) => poner(x.antiguo ? ['warn', 'La base ya tiene uno cargado después: al iniciar sesión volverá ese.'] : ['ok', 'Guardado en tu cuenta: vuelve al iniciar sesión.']),
          (e) => poner(['warn', `No se guardó en tu cuenta: ${e.message} Al cerrar sesión se borra de este equipo.`]));
      }
      saveEjemploMl(type, rasgos(todo.headers, todo.rows), true).catch(() => {}); // aprende de la carga correcta; sin base no pasa nada
      if (type === 'WIP' || type === 'VINCULOS' || type === 'WIPMO') guardarSub();
      if (rel) { const e = porEmpacar(rel.t, SIN_FILTRO); setSub(['ok', `${e.empacadas.toLocaleString('es-MX')} de ${e.total.toLocaleString('es-MX')} empacadas; faltan ${e.faltan.length.toLocaleString('es-MX')}.`]);
        avisar(['info', 'Enviando…']);
        saveTotal({ headers: f.headers, rows: f.rows, corte: rel.corte, nombre: name.slice(0, 300), cargado: leido.cargado }, recibido({})).then((x) => avisar(guardado(type, x)), (e) => avisar(['warn', noGuardado(type, e.message)])); }
      // el total de los vínculos (STOCKIN y ASSY), para la tendencia de Stock y ensamble
      if (type === 'VINCULOS') {
        const m = ensambles(f).metricas;
        const total = m?.ref ? saveCargaVinc({ corte: m.ref.slice(0, 16), stockin: m.stockin, assy: m.assy }).then((x) => (x.parcial ? `No se cambió el total del ${x.corte}: ya tiene un archivo con más piezas.` : ''), (e) => `No se guardó el total: ${e.message}`) : '';
        if (enBase === undefined) avisar(['warn', noGuardado(type, 'no contesta.')]);
        else {
          avisar(['info', 'Enviando…']);
          const sigo = saveVinculos({ headers: f.headers, rows: f.rows, nombre: f.name.slice(0, 300), cargado: f.cargado!, version: enBase?.version }, recibido({}));
          guardando = sigo.then(async (x) => { const mal = await total; if (useApp.getState().files.VINCULOS !== f) { recordar(`trabajo-${type}`, undefined); return avisar(undefined); } /* se borró mientras se guardaba */ if (!x.choque) enLaBase(); avisar(mal && !x.choque ? ['warn', mal] : guardado(type, x)); }, (e) => avisar(['warn', noGuardado(type, e.message)]));
        }
      }
      // el QC (reparaciones) se guarda en la base sin quién reparó, proveedor ni lote
      if (type === 'QC') {
        const r = readQc(f);
        if (r.rows.length > MAX_FALLAS) avisar(['warn', `No se guardó: ${r.rows.length.toLocaleString('es-MX')} reparaciones, la base acepta hasta ${MAX_FALLAS.toLocaleString('es-MX')} por archivo. Divide el rango de fechas.`]);
        else if (r.rows.length) {
          avisar(['info', 'Enviando…']);
          saveReparaciones(name.slice(0, 300), r.rows, recibido({})).then((x) => avisar(guardado(type, x)), (e) => avisar(['warn', noGuardado(type, e.message)]));
        }
      }
      // el WIP se guarda en el historial (un resumen por estación × modelo, sin seriales); si falla, se sigue usando en el equipo
      if (type === 'WIP') {
        const r = readWip(f, f.cargado), corte = (r.corte || r.ultimo || leido.cargado).slice(0, 16);
        avisar(undefined);
        if (!r.missing.length && corte) {
          avisar(['info', 'Enviando…']);
          // las terminadas solo si caben (la base acepta 50,000 piezas por corte entre las dos): si no, el corte se guarda sin su lista
          const fin = r.piezas.length + r.terminadas.length <= MAX_PIEZAS_CORTE ? detalleWip(r.terminadas) : [];
          // para la historia por serial: repetidas, empaque y las terminadas que no cupieron. shortcut: si pasan de 100,000 no va ninguna (a medias, una repetida pasaría por la buena)
          const otras = [...r.otras, ...r.ocultas, ...(fin.length ? [] : r.terminadas)];
          // si este archivo con este corte ya está guardado, no se vuelve a enviar
          const ya = await loadWipCortes().then((cs) => cs.some((c) => c.archivo === name.slice(0, 300) && c.corte.slice(0, 16) === corte && !!usuario && c.dueno === usuario), () => false); // sin saber la cuenta (sesión vieja), se envía y el servidor decide
          if (ya) { avisar(['neutral', `Este corte (${corte}) ya estaba en el historial: no se volvió a enviar.`]); return; }
          const c = { archivo: name.slice(0, 300), corte, piezas: r.piezas.length, terminadas: r.terminadas.length, resumen: resumenWip(r), detalle: detalleWip(r.piezas), fin,
            otras: (otras.length <= 2 * MAX_PIEZAS_CORTE ? otras : []).map((p) => [p.serial, p.model, p.mo, p.station, p.at, p.prev]) };
          // «Actualizar»: contra el corte del archivo anterior (armado igual que aquí); si el servidor ya no lo tiene, va completo
          const a = antes && readWip(antes, antes.cargado), ca = a && (a.corte || a.ultimo || antes!.cargado || '').slice(0, 16);
          const parcial = a && ca && ca < corte && !a.missing.length ? (() => {
            const afin = a.piezas.length + a.terminadas.length <= MAX_PIEZAS_CORTE ? detalleWip(a.terminadas) : [];
            const x = cambiosWip({ detalle: detalleWip(a.piezas), fin: afin }, c);
            return { ...c, ...x, base: { archivo: antes!.name.slice(0, 300), corte: ca }, total: [c.detalle.length, c.fin.length] as [number, number] };
          })() : undefined;
          if (parcial) avisar(['info', `Actualizando: se envían ${(parcial.detalle.length + parcial.fin.length).toLocaleString('es-MX')} piezas que cambiaron y ${parcial.quitar.length.toLocaleString('es-MX')} que salieron, de ${(c.detalle.length + c.fin.length).toLocaleString('es-MX')}…`]);
          const d = { corte, piezas: r.piezas.length }, si = recibido(d);
          (parcial ? saveWipCorte(parcial, si).catch((e) => (e.status === 409 ? saveWipCorte(c, si) : Promise.reject(e))) : saveWipCorte(c, si))
            .then((x) => avisar(guardado(type, x, d)), (e) => avisar(['warn', noGuardado(type, e.message)]));
        }
      }
    } catch (e) {
      if (vale()) setAyuda({ tono: 'bad', texto: e instanceof Error ? e.message : `${name}: no se pudo leer` }); // lo que ya estaba cargado se queda
    } finally {
      if (esta === ultima.current) setBusy(false);
    }
  }
  async function borrar() {
    const copiado = esCopiado(type) && !f!.name.startsWith('Base ·'); // un periodo abierto del historial no es el archivo de la cuenta: ese se queda
    if (!(await (type === 'SUBTOTAL' ? confirmar(`¿Borrar ${f!.name} de este equipo y de la base? También se borra la carga anterior.`)
      : type === 'VINCULOS' ? confirmar(`¿Borrar ${f!.name} de este equipo y de la base?`)
      : confirmar(`¿Quitar ${f!.name} de ${copiado ? 'este equipo y de tu cuenta' : 'la carga'}? Lo guardado en el historial no se borra.`, 'Quitar')))) return;
    setAyuda(undefined); setDb(undefined); setSub(undefined); setCopia(undefined); removeFile(type); recordar(`trabajo-${type}`, undefined);
    if (type === 'SUBTOTAL' || type === 'VINCULOS') (type === 'SUBTOTAL' ? dropTotales() : guardando.then(dropVinculos)).catch((e) => setDb(['warn', `No se borró de la base: ${e.message} Volverá al iniciar sesión.`]));
    if (copiado) quitarCopia(type).catch((e) => setCopia(['warn', `No se borró de la base: ${e.message} Volverá al iniciar sesión.`]));
  }
  const elegir = (fs: File[], ...mas: { antes: NonNullable<typeof f> }[]) => { if (fs.length) seguir(fs.length).then((si) => { if (si) load(...fs, ...mas); }); };
  const mal = ayuda && ayuda.tono !== 'ok';
  return (
    <FileSlotCard label={label} obligatorio={obligatorio} estado={busy ? 'validando' : mal ? 'error' : f ? 'cargado' : 'faltante'} accept={accept} multiple={multiple} onFiles={elegir}
      elegir={!f ? 'Elegir archivo' : type === 'VINCULOS' ? 'Agregar archivo' : 'Cambiar archivo'} nota={familia(type)?.es_wip_madre && <small>WIP madre</small>}
      acciones={<>
        {f && <>
          {/* WIP: el nuevo WIP madre contra el anterior; al historial solo va lo que cambió */}
          {type === 'WIP' && <>
            <input ref={actualizar} type="file" hidden accept={accept} multiple={multiple} aria-label="Actualizar WIP" onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; elegir(fs, { antes: f }); }} />
            <Button variant="quiet" disabled={busy} onClick={() => actualizar.current?.click()} title="Carga el WIP nuevo y envía al historial solo las piezas que cambiaron contra el anterior">Actualizar</Button>
          </>}
          {/* quita el archivo de la app; lo ya guardado en el historial se borra desde Historial */}
          <Button variant="quiet" disabled={busy} onClick={borrar}>Borrar archivo</Button>
        </>}
        {type === 'WIP' && <HistorialArchivo />}
      </>}
      pie={f && <>
        {explica && <Explicacion e={explica} ver={() => setDetalle(true)} />}
        {detalle && <DetailDrawer titulo={label} file={f} notas={comprobar(type, f, explica)} ir={explica?.ir ?? TIPOS[type].ruta} onClose={() => setDetalle(false)} />}
      </>}>
      {busy && familia(type)?.es_pesada && <small>Es pesado: puede tardar</small>}
      {f ? <><Tira tipo={type} falta={faltan(type, f.headers)} /><small><span className="app-mono">{f.name}</span> · {plural(f.rows.length, 'fila')}</small></>
        : !ayuda && <small>{conFormato(t(hint)) /* traducido antes de partir: la traducción de la página va por nodo de texto */}</small>}
      {ayuda && <Aviso a={ayuda} tipo={type} cerrar={() => setAyuda(undefined)} />}
      {db && <p className="app-muted" role="status"><Badge tone={db[0]}>Historial</Badge> {enMarcha(db[1]) && <span className="yc-spin" aria-hidden="true" />}{db[1]}</p>}
      {copia && <p className="app-muted" role="status"><Badge tone={copia[0]}>Tu cuenta</Badge> {copia[1]}</p>}
      {sub && <p className="app-muted" role="status"><Badge tone={sub[0]}>Subensambles</Badge> {sub[1]}</p>}
    </FileSlotCard>
  );
}

// por área: al pasar de una a otra no se quedan avisos ni entregas de la anterior
export default function Carga() { const area = useArea(); return <Lista key={area.id} area={area} />; }

function Lista({ area }: { area: Area }) {
  const files = useApp((s) => s.files), modelos = useApp((s) => s.modelos);
  const go = useNavigate(), slots = SLOTS.filter((s) => area.files.includes(s.type));
  const [entregas, setEntregas] = useState<Partial<Record<FileType, File[]>>>({}), [avisos, setAvisos] = useState<Ayuda[]>([]), [leyendo, setLeyendo] = useState(false), [encima, setEncima] = useState(false), pick = useRef<HTMLInputElement>(null), [, pinta] = useState(0);
  useEffect(() => { traerFamilias().then(() => pinta(1)); }, []); // cuál es el WIP madre y cuáles son pesadas

  const [vez, setVez] = useState(0), [validado, setValidado] = useState<typeof files>();
  // en segundo plano: con un WIP grande la página no se detiene
  const quietos = useDeferredValue(files, {}), explica = useMemo(() => { const m = modelos && new Set(modelos.modelos.map(modelKey)); return explicar(quietos, area.files, m ? (x) => m.has(modelKey(x)) : undefined); }, [quietos, modelos, area]);

  const cargados = slots.filter((s) => files[s.type]), sin = slots.filter((s) => s.obligatorio && !files[s.type]), obligatorios = slots.filter((s) => s.obligatorio), w = files.WIP, resumen = explica.WIP?.wip;
  // vale para los archivos con que se pidió: al cambiar uno hay que volver a validar
  const notas = useMemo(() => cargados.flatMap((s) => comprobar(s.type, files[s.type]!, explica[s.type])), [files, explica]), pedida = validado === files;
  const estado = !pedida ? 'idle' : quietos !== files ? 'validando' : notas.some(([t]) => t === 'bad') ? 'error' : 'ok';

  const poner = (a: Ayuda) => setAvisos((xs) => [...xs, a]);
  useEffect(() => { // lo que se estaba guardando al recargar o cambiar de página
    let vale = true;
    for (const h of recordado<Historia[]>(HISTORIA) ?? []) avisoHistoria(h, seguirTrabajo(h.id)).then((a) => { if (vale) poner(a); });
    return () => { vale = false; };
  }, []);

  // el asistente reparte: cada archivo a la fila de su reporte, que lo lee y lo revisa como siempre
  // shortcut: se lee dos veces (reconocer y cargar); pasar la lectura a la fila si un WIP grande se siente lento
  async function repartir(fs: File[]) {
    if (!fs.length || !(await seguir(fs.length))) return;
    setLeyendo(true); setAvisos([]); recordar(HISTORIA, undefined);
    const [ejemplos] = await Promise.all([loadMl().then((m) => m.usa, () => []), traerFamilias()]), van: typeof entregas = {}, notas: Ayuda[] = [], historia: (() => Promise<Ayuda>)[] = [];
    const vistos = await Promise.all(fs.map((file) => leerHojas(file).then((h) => ({ file, ...reconocer(h, ejemplos) }), (e) => ({ file, error: e instanceof Error ? e.message : 'no se pudo leer' }))));
    for (const v of vistos) {
      if ('error' in v) { notas.push({ tono: 'bad', texto: `${v.file.name}: ${v.error}` }); continue; }
      const { file, tipo, familia: nueva, lectura, donde } = v, fila = slots.find((s) => s.type === tipo);
      if (nueva) {
        const { filas, malas } = eventosDe(nueva, lectura!.headers, lectura!.filas), n = (x: number) => x.toLocaleString('es-MX');
        if (!filas.length) notas.push({ tono: 'warn', texto: `${file.name} es ${nueva.nombre}, pero ninguna fila trae serial y una fecha con hora. No se guardó.`, ensenar: true });
        else if (filas.length > MAX_FALLAS) notas.push({ tono: 'warn', texto: `${file.name}: no se guardó, trae ${n(filas.length)} filas y la base acepta hasta ${n(MAX_FALLAS)}. Divide el archivo.` });
        else { const h = { archivo: file.name, nombre: nueva.nombre, n: filas.length, malas }; historia.push(() => avisoHistoria(h, saveEventos(nueva.clave, file.name.slice(0, 300), filas, (id) => recordar(HISTORIA, [...(recordado<Historia[]>(HISTORIA) ?? []), { ...h, id }])))); }
      }
      else if (tipo === 'desconocido') historia.push(() => cruceDe(file).catch(() => `${file.name}: todavía no conozco este reporte y no se cargó.`).then((texto) => ({ tono: 'warn', texto, ensenar: true })));
      else if (!fila) notas.push({ tono: 'warn', texto: `${file.name} parece ${TIPOS[tipo].nombre} y va en ${TIPOS[tipo].donde}.`, ...(tipo === 'BOM' ? { ensenar: true } : { otro: { tipo, file, donde } }) });
      else if (van[fila.type] && !fila.multiple) notas.push({ tono: 'warn', texto: `${file.name}: no se cargó, porque ${fila.label} acepta un solo archivo.` });
      else (van[fila.type] ??= []).push(file);
    }
    setEntregas(van); setAvisos(notas);
    await Promise.all(historia.map((f) => f().then(poner)));
    setLeyendo(false);
  }
  // se puede soltar en cualquier parte de la página
  useEffect(() => {
    const sobre = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setEncima(true); } };
    const sale = (e: DragEvent) => { if (!e.relatedTarget) setEncima(false); };
    const suelta = (e: DragEvent) => { if (e.defaultPrevented) setEncima(false); /* cayó en una tarjeta, que ya lo tomó */ else if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setEncima(false); repartir([...e.dataTransfer.files]); } };
    window.addEventListener('dragover', sobre); window.addEventListener('dragleave', sale); window.addEventListener('drop', suelta);
    return () => { window.removeEventListener('dragover', sobre); window.removeEventListener('dragleave', sale); window.removeEventListener('drop', suelta); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title="Cargar archivos" sub={area.id === 'fallas' ? 'Las fallas se guardan en la base, sin quién reparó, proveedor ni lote' : area.id === 'yield' ? 'El resumen del TCQS va al historial, con los modelos de Juliet; los archivos vuelven al iniciar sesión' : 'Quedan en tu cuenta: vuelven al iniciar sesión, en este equipo o en otro'} />
      <section className="app-carga" aria-label="Archivos">
        <div className={`app-carga-suelta${encima ? ' is-over' : ''}`}>
          <Icon d={I.carga} />
          <div><b>{leyendo ? 'Reconociendo…' : 'Suelta aquí uno o varios reportes'}</b><small>El asistente reconoce cada uno y lo pone en su tarjeta</small></div>
          <input ref={pick} type="file" hidden multiple accept=".csv,.xlsx,.xls" aria-label="Cargar reportes" onChange={(e) => { repartir([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <Button disabled={leyendo} onClick={() => pick.current?.click()}>Elegir archivos</Button>
        </div>
        {avisos.map((a) => <Aviso key={a.texto} a={a} cerrar={() => setAvisos((xs) => xs.filter((x) => x !== a))} />)}
        <div className="app-avance">
          <progress aria-label="Archivos cargados" value={cargados.length} max={slots.length} />
          <span>{`${cargados.length} de ${slots.length} archivos cargados`}</span><span className="app-muted">{`Obligatorios: ${obligatorios.length - sin.length} de ${obligatorios.length}`}</span>
        </div>
        <ul className="app-slots">{slots.map((s) => <Fila key={s.type} {...s} entrega={entregas[s.type]} explica={explica[s.type]} alGuardar={() => setVez((x) => x + 1)} />)}</ul>
      </section>
      {area.id === 'wip' && w && resumen && <><WipSummaryPanel r={resumen} /><GraphSchedulePanel archivo={w.name} corte={resumen.corte || w.cargado || ''} vez={vez} /></>}
      <ValidationBar estado={estado} faltan={sin.map((s) => s.label)} notas={notas} onValidar={() => setValidado(files)} onVer={() => go(`/${area.id}/validacion`)} />
      {area.id === 'yield' && !modelos && !sin.length && <p className="app-muted">Sin lista de modelos se usan todos los modelos.</p>}
    </>
  );
}
