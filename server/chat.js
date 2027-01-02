// Asistente de WIP (2.84): POST /api/ml/chat { pregunta, contexto }. Reglas propias: nada sale del servidor. Explica los números del resumen que le
// manda la pantalla (sin seriales) y propone acciones; no calcula ni cambia nada del WIP. Una acción solo corre si el usuario la pulsa.
import { body, json } from './comun.js';
import { validateChat } from './validate.js';

const n = (x) => x.toLocaleString('es-MX'), h = (min) => `${(min / 60).toLocaleString('es-MX', { maximumFractionDigits: 1 })} h`, hs = (x) => `${n(Math.round(x))} h`, de = (x) => `${n(x)} ${x === 1 ? 'pieza' : 'piezas'}`;
const llano = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// el nombre completo dentro de la pregunta, aunque traiga espacios; si caben varios, el más largo (FT no es R_FT)
const nombrado = (pregunta, xs, de) => xs.filter((x) => de(x) && new RegExp(`(?<![\\w./-])${de(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w|[./-]\\w)`, 'i').test(pregunta)).sort((a, b) => de(b).length - de(a).length)[0];
const TEMAS = [
  ['prioridad', /prioriz|prioridad|adelant|priorit/], ['programa', /critic|programa|makespan|tarda|tiempo total|manda|reorden|schedule|total time|governing/], ['cuello', /cuello|botella|frena|bottleneck/],
  ['viejas', /100 ?h|viej|urgente|atorad|atascad|\bold|stuck|waiting/], ['falla', /falla|bloque|retenid|\bhold|fail|block/], ['resumen', /resum|como va|cuant|terminad|en proceso|ensamble|summary|status|how many|how is|finished/],
];
const ACCION = { cargar: { tipo: 'ir', label: 'Cargar archivos', ir: '/wip/carga' }, piezas: { tipo: 'ir', label: 'Abrir Flujo y acumulación', ir: '/wip/piezas' }, programar: { tipo: 'programar', label: 'Volver a calcular el programa' } };
const priorizar = (orden) => ({ tipo: 'priorizar', label: `Calcular con ${orden} primero`, orden });

/** La respuesta a una pregunta: frases, a veces una tabla, de dónde sale y qué se puede hacer. `c`: el resumen ya revisado; sin él, no hay WIP cargado. */
export function contestar(pregunta, c) {
  if (!c) return { tema: 'sin-wip', textos: ['No hay un WIP cargado en este equipo. Con él puedo explicar el cuello de botella, las piezas viejas y el programa.'], acciones: [ACCION.cargar] };
  const wip = `Reporte WIP, corte ${c.corte.slice(0, 16)}`, prog = `WIP guardado y tiempos por estación, corte ${c.corte.slice(0, 16)}`, p = c.programa;
  const orden = nombrado(pregunta, p?.ordenes ?? [], (o) => o), est = nombrado(pregunta, c.estaciones, (e) => e.station), llana = llano(pregunta);
  const dicho = TEMAS.find(([, re]) => re.test(llana))?.[0] ?? (orden ? 'prioridad' : est ? 'estacion' : 'otro');
  const tema = est && ['viejas', 'falla', 'resumen'].includes(dicho) ? 'estacion' : dicho; // «¿cuántas hay en FT?» es de FT, no del total
  const tabla = (campo, titulo) => { const xs = c.estaciones.filter((e) => e[campo]).sort((a, b) => b[campo] - a[campo]).slice(0, 5); return xs.length ? { tabla: { columnas: ['Estación', titulo, 'La que más lleva'], filas: xs.map((e) => [e.station, n(e[campo]), hs(e.max)]) } } : {}; };
  const deEstacion = (e) => `${e.station} tiene ${de(e.piezas)}, con ${hs(e.prom)} en promedio.`;

  if (tema === 'cuello') {
    const k = c.cuello, regla = 'Hay cuello cuando una estación de línea junta más del 25 % de las piezas en línea y su promedio pasa de 8 h.';
    if (!k) return { tema, textos: ['Ninguna estación es cuello de botella ahora.', regla, ...(est ? [deEstacion(est)] : [])], ...tabla('piezas', 'Piezas'), fuente: wip, acciones: [ACCION.piezas] };
    return { tema, textos: [...(est && est.station !== k.station ? [`${est.station} no es el cuello de botella ahora: lo es ${k.station}.`, deEstacion(est)] : []),
      `${k.station} junta ${de(k.piezas)}, el ${Math.round(k.pct * 100)} % de las que están en línea.`, `Esperan ${hs(k.prom)} en promedio; en el resto de la línea, ${hs(k.resto)}.`, regla], fuente: wip, acciones: [ACCION.piezas] };
  }
  if (tema === 'viejas') return { tema, textos: [c.urgentes ? `${de(c.urgentes)} con más de 100 h en su estación.` : 'Ninguna pieza lleva más de 100 h en su estación.'], ...tabla('urgentes', 'Con más de 100 h'), fuente: wip, acciones: c.urgentes ? [ACCION.piezas] : [] };
  if (tema === 'falla') return { tema, textos: [c.bloqueadas ? `${de(c.bloqueadas)} con falla o bloqueo.` : 'Ninguna pieza trae falla o bloqueo.'], ...tabla('bloqueadas', 'Con falla'), fuente: wip, acciones: c.bloqueadas ? [ACCION.piezas] : [] };
  if (tema === 'estacion') return { tema, textos: [deEstacion(est), `${n(est.urgentes)} con más de 100 h y ${n(est.bloqueadas)} con falla.`], fuente: wip, acciones: [ACCION.piezas] };
  if (tema === 'resumen') return { tema, textos: [`${de(c.enProceso)} en proceso y ${n(c.terminadas)} terminadas.`, `${n(c.urgentes)} con más de 100 h y ${n(c.bloqueadas)} con falla.`,
    ...(c.conectados ? [`${n(c.conectados[0])} de ${n(c.conectados[1])} ensambles de los vínculos vienen en el WIP.`] : []), c.cuello ? `El cuello de botella es ${c.cuello.station}.` : 'No hay cuello de botella.'], fuente: wip, acciones: [ACCION.piezas] };
  if (tema === 'programa' || tema === 'prioridad') {
    if (!p) return { tema, textos: [c.motivo ? `No hay programa: ${c.motivo}` : 'El programa está apagado en el servidor. Un administrador lo enciende.', 'Lo demás del WIP sí lo puedo explicar.'], fuente: wip, acciones: c.motivo ? [ACCION.programar] : [] };
    const conOrden = p.critico.map((x) => x.orden).filter(Boolean);
    if (tema === 'programa') return { tema, textos: [`El WIP de hoy tarda ${h(p.makespan)} en terminar lo que le falta.`, p.makespan <= p.cota + 0.01 ? `${p.manda.station} fija el total: tiene ${h(p.manda.minutos)} de trabajo pendiente.` : `${p.manda.station} es la que más trabajo pendiente tiene: ${h(p.manda.minutos)}.`,
      p.makespan <= p.cota + 0.01 ? 'Cambiar el orden no lo baja; ayuda sumarle capacidad a esa estación.' : `Con otro orden no podría bajar de ${h(p.cota)}.`, ...(p.soloActual ? ['Son demasiados lotes para calcular la ruta completa: solo cuenta la estación donde está cada pieza.'] : []), ...(p.sinTiempo ? [`${de(p.sinTiempo)} sin tiempo quedaron fuera.`] : [])],
      tabla: { titulo: p.criticoTotal > p.critico.length ? `Camino crítico: ${p.critico.length} de ${n(p.criticoTotal)} lotes` : 'Camino crítico', columnas: ['Estación', 'Orden', 'Modelo', 'Tiempo'], filas: p.critico.map((x) => [x.station, x.orden, x.modelo, h(x.minutos)]) },
      fuente: prog, acciones: [ACCION.programar, ...(p.critico.length > 1 ? conOrden.slice(-1).map(priorizar) : [])] };
    if (!orden) return { tema, textos: ['Escribe la orden que quieres adelantar, tal como viene en el WIP.', 'Solo cuentan las órdenes con piezas en una estación con tiempo.'], fuente: prog, acciones: [...new Set(conOrden)].slice(-3).map(priorizar) };
    const r = c.prioridad;
    if (r?.orden !== orden) return { tema, textos: [`Puedo volver a calcular el programa con los lotes de ${orden} primero en cada estación.`, 'Es una simulación: no cambia el WIP ni las rutas.'], fuente: prog, acciones: [priorizar(orden)] };
    const [a, z] = r.termina, [ta, tz] = r.total, igual = (x, y) => Math.abs(x - y) < 0.5;
    return { tema, textos: [igual(a, z) ? `${orden} termina igual, en ${h(z)}.` : `${orden} termina en ${h(z)}; antes, en ${h(a)}.`, igual(ta, tz) ? `El total sigue en ${h(tz)}.` : `El total pasa de ${h(ta)} a ${h(tz)}.`, 'Es una simulación: no cambia el WIP ni las rutas.'], fuente: prog, acciones: [ACCION.programar] };
  }
  return { tema, textos: ['No entiendo esa pregunta.', 'Contesto sobre el cuello de botella, el camino crítico, priorizar una orden, las piezas viejas, las fallas y el resumen del WIP.'], acciones: [] };
}

export async function chatWip(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  let b;
  try { b = validateChat(await body(req, 256 * 1024)); } catch (e) { if (!(e instanceof SyntaxError)) throw e; b = { error: 'Se esperaba un objeto JSON' }; }
  return b.error ? json(res, 422, b) : json(res, 200, { schemaVersion: 1, ...contestar(b.pregunta, b.contexto) });
}
