// API del servidor (server/index.js): cuentas y datos en Neon. Misma dirección que la app: la sesión va en una
import type { AreaId } from '../areas.ts';
import type { EventoFila, Familia } from './familias.ts';
// cookie que JavaScript no puede leer, y ninguna clave vive en el navegador.
import type { ReporteConexion } from './conexiones.ts';
import type { Congruencia, DbRow } from './tcqs.ts';
import type { ParsedFile } from './files.ts';
import type { Parametros } from './metricas.ts';
import type { FilaSub, Paso } from './wip.ts';

/** Lo llama la app cuando el servidor dice que la sesión ya no vale (vencida o cerrada). */
export let onExpired = () => {};
// en la página de la TV: las peticiones usan la cookie de la pantalla y un 401 no cierra la sesión de la cuenta abierta en otra pestaña
let enPantalla = false;
export const modoPantalla = (si: boolean) => { enPantalla = si; };
export const setOnExpired = (f: () => void) => { onExpired = f; };

export interface Carga { id: number; sesion: string; usuario: string; archivo: string; filas: number; entradas: number; primer_pase: number; primera_falla: number; segundo_pase: number; desde: string; hasta: string; guardado_en: string; congruencia: Congruencia | null }

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  // status 0 = no hay API (sin conexión, sitio estático o página de error en HTML)
  const fail = (msg: string, status = 0) => Object.assign(new Error(msg), { status });
  const h = new Headers(init?.headers); if (enPantalla) h.set('x-yc-pantalla', '1');
  const r = await fetch(path, { ...init, headers: h }).catch(() => { throw fail('No hay conexión con el servidor.'); });
  if (!r.headers.get('content-type')?.includes('application/json')) throw fail(`El servidor respondió una página y no la API (${r.status}): en Render debe ser un Web Service (Node), no un Static Site.`);
  const body = await r.json();
  if (r.status === 401 && !enPantalla && !path.startsWith('/api/login')) onExpired();
  if (!r.ok) throw fail(body.error ?? `Error ${r.status}`, r.status);
  return body;
}

export const post = <T>(path: string, data: unknown) => call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

/** Comprimido (gzip), para los cuerpos grandes; sin CompressionStream (navegador viejo), tal cual. */
export const postGz = async <T>(path: string, data: unknown) => {
  if (typeof CompressionStream === 'undefined') return post<T>(path, data);
  const body = await new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' }, body });
};

// ── Guardar en segundo plano (2.70) ──
interface Trabajo { terminado: boolean; codigo: number | null; resultado: unknown }
/** Sigue un trabajo hasta que termina: contesta lo mismo que la ruta de siempre, o falla con su mensaje. Si se corta la conexión, vuelve a conectarse. */
export const seguirTrabajo = <T>(id: string) => new Promise<T>((ok, mal) => {
  let fallos = 0;
  const fin = (t: Trabajo) => (t.codigo! < 400 ? ok(t.resultado as T) : mal(Object.assign(new Error((t.resultado as { error: string }).error), { status: t.codigo })));
  const abrir = () => {
    const es = new EventSource(`/api/v1/jobs/${id}/stream`), otra = () => setTimeout(abrir, 2000);
    es.onmessage = (e) => { fallos = 0; const t: Trabajo = JSON.parse(e.data); if (t.terminado) { es.close(); fin(t); } };
    es.onerror = () => {
      if (es.readyState !== EventSource.CLOSED) return; // se reconecta solo
      call<Trabajo>(`/api/v1/jobs/${id}`).then((t) => (t.terminado ? fin(t) : otra()), (e) => ((e.status >= 400 && e.status < 500) || ++fallos > 30 ? mal(e) : otra()));
    };
  };
  abrir();
});
/** `recibido`: ya está en el servidor, con su número; desde ahí recargar la página no lo pierde. */
export type Recibido = (id: string) => void;
const encargar = async <T>(tipo: string, datos: unknown, recibido?: Recibido) => {
  const { job_id } = await postGz<{ job_id: string }>(`/api/v1/ingest?tipo=${tipo}`, datos);
  recibido?.(job_id);
  return seguirTrabajo<T>(job_id);
};

export const DEPTOS = ['Calidad', 'Producto', 'Pruebas', 'IT', 'Producción'] as const;
export interface Sesion { /** Las rutas y los tiempos de WIP se pueden cambiar (EDITAR_RUTAS en el servidor). */ rutasEditables?: boolean; metas?: { fpy: number; min: number; wip?: number }; areas?: AreaId[]; depto?: string | null; nombre: string; usuario: string; sesion: string; admin: boolean; principal: boolean; mfa: boolean; debeCambiar: boolean; mfaPendiente: boolean }
/** Con MFA activo, el primer paso devuelve un ticket de 5 min para el código. */
export const apiLogin = (usuario: string, clave: string) => post<Sesion | { paso: 'codigo'; ticket: string }>('/api/login', { usuario, clave });
export const apiCodigo = (ticket: string, codigo: string) => post<Sesion>('/api/login/codigo', { ticket, codigo });
export const changePassword = (actual: string, nueva: string) => post('/api/seguridad/clave', { actual, nueva });
export const mfaStart = (actual: string) => post<{ secreto: string; uri: string }>('/api/seguridad/mfa/iniciar', { actual });
export const mfaConfirm = (codigo: string) => post('/api/seguridad/mfa/confirmar', { codigo });
export const apiLogout = () => post('/api/logout', {});
export const apiMe = () => call<Sesion>('/api/me');

export interface Cuenta { id: number; usuario: string; nombre: string; activo: boolean; admin: boolean; debe_cambiar: boolean; clave_vence: string | null; mfa: boolean; creado: string; ultimo_ingreso: string | null; principal: boolean; areas: AreaId[]; depto: string | null }
export const loadCuentas = () => call<{ usuarios: Cuenta[] }>('/api/usuarios').then((b) => b.usuarios);
export type AccionCuenta =
  | { accion: 'crear'; usuario: string; nombre: string; clave: string; admin: boolean }
  | { accion: 'editar'; id: number; nombre?: string; activo?: boolean; admin?: boolean; areas?: AreaId[]; depto?: string | null }
  | { accion: 'clave'; id: number; clave: string; fija?: boolean }
  | { accion: 'mfa' | 'borrar'; id: number };
export const cuentaAccion = (a: AccionCuenta) => post('/api/usuarios', a);

export interface Modelos { modelos: string[]; archivo: string | null; usuario: string | null; guardado_en: string | null }
export const loadModelos = () => call<Modelos>('/api/modelos');
export const saveModelos = (archivo: string, modelos: string[]) => post<{ guardados: number }>('/api/modelos', { archivo, modelos });

export interface Comentario { id: number; usuario: string; texto: string; creado: string }
export const loadComentarios = (grafica: string) => call<{ comentarios: Comentario[] }>(`/api/comentarios?grafica=${encodeURIComponent(grafica)}`).then((b) => b.comentarios);
export const saveComentario = (grafica: string, texto: string) => post<Comentario>('/api/comentarios', { grafica, texto });

export interface EstadoBase { bytes: number; tablas: { tabla: string; filas: number; bytes: number }[]; resumen: { desde: string | null; hasta: string | null; filas: number } }
export const loadBase = () => call<EstadoBase>('/api/base');
export const baseAccion = (a: { accion: 'borrarRango'; desde: string; hasta: string } | { accion: 'retener'; dias: number }) =>
  post<{ borradas: number }>('/api/base', a);

// quién guarda y en qué sesión lo pone el servidor a partir de la cookie
export const saveSummary = (archivo: string, filas: DbRow[], congruencia?: Congruencia) => post<{ guardadas: number }>('/api/resumen', { archivo, filas, congruencia });
export const loadSummary = (desde?: string, hasta?: string) =>
  call<{ filas: DbRow[] }>(`/api/resumen${desde && hasta ? `?desde=${desde}&hasta=${hasta}` : ''}`).then((b) => b.filas);
export interface Respaldo { id: number; motivo: 'borrado' | 'manual'; usuario: string; creado: string; vence: string; archivo: string; desde: string; hasta: string; filas: number }
/** Lo que se descarga y se vuelve a cargar: la carga y sus filas del resumen. */
export interface DatosRespaldo { tipo: 'yield-respaldo'; v: 1; carga: Carga; filas: DbRow[] }
export const loadRespaldos = () => call<{ respaldos: Respaldo[] }>('/api/respaldos').then((b) => b.respaldos);
export const getRespaldo = (id: number) => call<DatosRespaldo>(`/api/respaldos?id=${id}`);
export const respaldoAccion = (a: { accion: 'crear' | 'borrar'; carga: number } | { accion: 'restaurar'; id: number } | { accion: 'cargar'; datos: unknown }) =>
  post<{ id?: number; vence?: string; guardadas?: number }>('/api/respaldos', a);
export const loadCargas = () => call<{ cargas: Carga[] }>('/api/cargas').then((b) => b.cargas);

// ── WIP ──
export interface WipCorte { id: number; archivo: string; usuario: string; dueno: string; corte: string; piezas: number; terminadas: number; subida: string; bloqueadas: number;
  /** Piezas en bonepile (B28M, B30M…) por estación y modelo. */ bonepile: { estacion: string; modelo: string; piezas: number }[] }
export type WipResumen = { estacion: string; modelo: string; piezas: number; bloqueadas: number; horas: number; max: number }[];
/** Piezas en proceso del corte (desde 0.45; los cortes anteriores vienen vacíos). */
export type WipDetalle = { serial: string; model: string; mo: string; station: string; prev: string; at: string; hours: number; blocked: boolean }[];
/** Guarda un corte; `repetido` = ese archivo con ese corte ya estaba. */
export interface CorteGuardado { id: number | null; repetido: boolean; movimientos?: number | null; antiguo?: string }
/** Tope de piezas por corte entre en proceso y terminadas (server/validate.js, por los 5 MB del cuerpo). */
export const MAX_PIEZAS_CORTE = 50000;
/** El corte va comprimido: ~4 MB de JSON de un WIP total bajan a ~400 kB. */
/** Con `base` (el WIP anterior), `detalle` y `fin` traen solo lo que cambió, `quitar` los seriales que salieron y `total` los conteos completos. */
export const saveWipCorte = async (c: { archivo: string; corte: string; piezas: number; terminadas: number; resumen: WipResumen; detalle: WipDetalle; fin: WipDetalle;
  base?: { archivo: string; corte: string }; quitar?: string[]; total?: [number, number]; otras?: string[][] }, recibido?: Recibido) => {
  loadWipCortes.olvidar();
  return encargar<CorteGuardado>('WIP', c, recibido).finally(loadWipCortes.olvidar);
};

/** `detalle`: también las piezas con sus seriales (solo el Dashboard las usa). */
export const loadWipCorte = (id: number, detalle = false) => call<{ resumen: WipResumen; detalle?: WipDetalle; fin?: WipDetalle }>(`/api/wip/cortes?id=${id}${detalle ? '&detalle=1' : ''}`);
export interface WipFlujo { pasos: Paso[]; archivo?: string; usuario?: string; guardado_en?: string }
/** Una petición por sesión: Dashboard, WIP, Hora por hora y Base de datos piden lo mismo; si falla, se vuelve a pedir la próxima vez. */
const memorias = new Set<() => void>();
/** Al salir o entrar otra cuenta: lo que se recordaba era de la anterior. */
export const olvidarTodo = () => memorias.forEach((f) => f());
const una = <T>(f: () => Promise<T>, vida = Infinity) => {
  let p: Promise<T> | undefined, desde = 0;
  // con `vida` (ms) se vuelve a pedir pasado ese tiempo: lo que cambie otro usuario llega sin recargar la página
  const get = () => { if (p && Date.now() - desde > vida) p = undefined; if (!p) desde = Date.now(); return (p ??= f().catch((e) => { p = undefined; throw e; })); };
  const olvidar = () => { p = undefined; };
  memorias.add(olvidar);
  return Object.assign(get, { olvidar });
};
/** El listado de cortes lo piden varias pantallas (Dashboard, Hora por hora, WIP, Carga): uno por minuto; guardar un WIP lo renueva. */
export const loadWipCortes = una(() => call<{ cortes: WipCorte[] }>('/api/wip/cortes').then((b) => b.cortes), 60e3);
/** La estructura no cambia (se siembra en el servidor). */
export const loadWipFlujo = una(() => call<WipFlujo>('/api/wip/flujo'));

/** Rutas de flujo generales (src/lib/ruta.ts); `model` es su nombre. */
export type WipRuta = import('./ruta.ts').Ruta & { usuario?: string; guardada?: string };
export const loadWipRutas = una(() => call<WipRuta[]>('/api/wip/rutas'), 10 * 60e3);
/** Sin estaciones borra la ruta con ese nombre. */
export const saveWipRuta = (r: import('./ruta.ts').Ruta) => post<{ guardada?: boolean; borrada?: boolean }>('/api/wip/rutas', r).finally(loadWipRutas.olvidar);
/** HxH: movimientos entre cortes guardados (server/hxh.js), por hora («2026-11-30 08»), estación de salida y de llegada y modelo.
 * desde '' = entró al WIP; hacia '' = salió (empaque o fuera del reporte). */
export type WipMov = { desde: string; hacia: string; modelo: string; orden?: string; hora: string; n: number }; // orden: desde 0.97 (filtro MO de Piso)
/** `corte`: solo los movimientos guardados hasta ese corte (Dashboard de un turno pasado). */
export const loadWipHxh = (desde: string, hasta: string, dueno?: string, corte?: string) => call<{ movimientos: WipMov[] }>(`/api/wip/hxh?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}${dueno !== undefined ? `&dueno=${encodeURIComponent(dueno)}` : ''}${corte ? `&corte=${encodeURIComponent(corte)}` : ''}`).then((b) => b.movimientos);

// ── Acceso compartido (0.61): cada quien ve lo suyo y lo que le compartieron ──
export interface Acceso { dueno: string; lector: string; estado: 'pedido' | 'dado'; creado: string }
export const loadAccesos = () => call<{ accesos: Acceso[]; usuarios: { usuario: string; nombre: string }[] }>('/api/accesos');
export const accesoAccion = (a: { accion: 'pedir'; dueno: string } | { accion: 'dar' | 'quitar'; dueno: string; lector: string }) => post('/api/accesos', a);

// ── Campana, recordatorio de carga y vaciado (0.61) ──
export interface Aviso { id: number; tipo: 'vaciado' | 'aviso'; texto: string; para: string | null; autor: string; creado: string }
export interface Recordatorio { activo: boolean; minutos: number }
export interface MensajeChat { id: number; usuario: string; nombre: string; texto: string; creado: string }
export const loadChat = (desde: number) => call<{ mensajes: MensajeChat[] }>(`/api/chat?desde=${desde}`);
export const enviarChat = (texto: string) => post<MensajeChat>('/api/chat', { texto });
export interface Respuesta { id: number; texto: string; respuesta: string; respondido: string; estado: Feedback['estado'] }
export const loadAvisos = (todos = false) => call<{ avisos: Aviso[]; recordatorio: Recordatorio; ultimo: string | null; respuestas?: Respuesta[] }>(todos ? '/api/avisos?todos' : '/api/avisos');
export const avisoAccion = (a: { accion: 'limpiar' } | ({ accion: 'recordatorio' } & Recordatorio) | { accion: 'metas'; fpy: number; min: number; wip?: number } | { accion: 'vaciado'; texto: string; para: string } | { accion: 'aviso'; texto: string; para: string } | { accion: 'limpiarAvisos' } | { accion: 'cerrar'; id: number }) => post('/api/avisos', a);
export const vaciar = () => post<{ cortes: number; hxh: number; respaldos: number; adjuntos: number }>('/api/base', { accion: 'vaciar' }).finally(loadWipCortes.olvidar);

// ── Caja de comentarios (0.61) ──
export type TipoComentario = 'feedback' | 'recomendacion' | 'fallo';
export interface Feedback { id: number; usuario: string; nombre: string; tipo: TipoComentario; texto: string; estado: 'nuevo' | 'visto' | 'resuelto'; creado: string; respuesta: string | null; respondido: string | null; archivos: { id: number; nombre: string; tipo: string; bytes: number }[] }
export const loadFeedback = () => call<{ comentarios: Feedback[] }>('/api/feedback').then((b) => b.comentarios);
export const sendFeedback = (c: { tipo: TipoComentario; texto: string; archivos: { nombre: string; datos: string }[] }) => post<{ id: number }>('/api/feedback', c);
export const feedbackAccion = (a: { accion: 'estado'; id: number; estado: Feedback['estado'] } | { accion: 'borrar'; id: number } | { accion: 'responder'; id: number; respuesta: string }) => post('/api/feedback', a);
export const archivoUrl = (id: number) => `/api/feedback?archivo=${id}`;

// ── HxH por día (0.66): Comparativas y Hora por hora de un día anterior ──
export interface WipDia { dueno: string; hora: string; avance: number; terminadas: number; movimientos: number; en_proceso: number | null; rep_in: number | null; rep_out: number | null }
export const loadWipDias = (desde: string, hasta: string, dueno?: string) =>
  call<{ dias: WipDia[] }>(`/api/wip/dias?desde=${desde}&hasta=${hasta}${dueno ? `&dueno=${encodeURIComponent(dueno)}` : ''}`).then((b) => b.dias);

// ── Subensambles por día (2.32) ──
export type SubDia = FilaSub & { dueno: string; dia: string; corte: string; vinculos: string };
export const loadSubDias = (desde: string) => call<{ filas: SubDia[] }>(`/api/wip/sub?desde=${desde}`).then((b) => b.filas);
/** `motivo`: no se guardó porque ese día ya tiene un WIP con más piezas (parcial) o uno más nuevo (antiguo). */
export const saveSubDia = (s: { corte: string; vinculos: string; filas: FilaSub[] }) => post<{ dia: string; motivo: 'parcial' | 'antiguo' | null }>('/api/wip/sub', s);

// ── Total de cada carga de vínculos (2.46) ──
export interface CargaVinc { corte: string; stockin: number; assy: number }
export const loadCargasVinc = (desde: string) => call<{ cargas: CargaVinc[] }>(`/api/wip/vinculos?desde=${desde}`).then((b) => b.cargas);
/** `parcial`: no se guardó porque ese corte ya tiene más del doble de piezas. */
/** El último total de subensambles y el anterior de esta cuenta, del más nuevo al más viejo (vuelven al iniciar sesión). */
export const loadTotales = () => call<{ cargas: { corte: string; nombre: string; cargado: string; datos: ParsedFile }[] }>('/api/wip/total').then((b) => b.cargas);
/** `antiguo`: el corte más nuevo que ya estaba guardado; entonces no se guardó este. */
export const saveTotal = (t: ParsedFile & { corte: string; nombre: string; cargado: string }, recibido?: Recibido) => encargar<{ corte: string; antiguo: string | null }>('SUBTOTAL', t, recibido);
export const dropTotales = () => call('/api/wip/total', { method: 'DELETE' });
/** Los vínculos de esta cuenta, ya sumados. `desde`: la carga que ya tiene el equipo; undefined si la base no tiene una más nueva. */
export const loadVinculos = (desde = '') => call<{ vinculos: { nombre: string; cargado: string; datos: ParsedFile; version: string } | null }>(`/api/wip/enlaces?desde=${encodeURIComponent(desde)}`).then((b) => b.vinculos ?? undefined);
/** `version`: la de la base que ya va sumada en `t`. `choque`: otro equipo guardó entre tanto y no se guardó este. */
export const saveVinculos = (t: ParsedFile & { nombre: string; cargado: string; version?: string }, recibido?: Recibido) => encargar<{ piezas: number; choque: boolean }>('VINCULOS', t, recibido);
export const dropVinculos = () => call('/api/wip/enlaces', { method: 'DELETE' });
/** Último archivo de cada reporte de Yield y WIP de esta cuenta (src/lib/archivos.ts). */
export type Copiado = 'TCQS' | 'FALLAS' | 'QM' | 'DFAN' | 'WIP' | 'WIPMO';
export const loadArchivos = () => call<{ archivos: { tipo: Copiado; cargado: string }[] }>('/api/archivos').then((b) => b.archivos);
export const loadArchivo = (tipo: Copiado) => call<{ archivo: { nombre: string; cargado: string; datos: ParsedFile } | null }>(`/api/archivos?tipo=${tipo}`).then((b) => b.archivo);
/** `antiguo`: la base ya tiene uno cargado después y se queda ese. */
export const saveArchivo = (t: ParsedFile & { tipo: Copiado; nombre: string; cargado: string }) => postGz<{ antiguo: boolean }>('/api/archivos', t);
export const dropArchivo = (tipo: Copiado) => call(`/api/archivos?tipo=${tipo}`, { method: 'DELETE' });
export const saveCargaVinc = (c: CargaVinc) => post<{ corte: string; parcial: boolean }>('/api/wip/vinculos', c);

// ── Respaldo general del sistema (0.66, super administrador) ──
/** Descarga todas las tablas de datos en un .json.gz (sin cuentas). */
export async function respaldoGeneral() {
  const r = await fetch('/api/base?respaldo=1');
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Error ${r.status}`);
  return { nombre: /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'respaldo-yield-control.json.gz', blob: await r.blob() };
}
/** Reemplaza los datos con los del archivo (tal cual, comprimido) o, sin archivo, borra todo (las cuentas se quedan). */
export const cargarRespaldoGeneral = async (f: File) => {
  const gz = /\.gz$/i.test(f.name);
  return call<{ filas: Record<string, number> }>('/api/base', { method: 'POST', headers: { 'content-type': 'application/json', ...(gz ? { 'content-encoding': 'gzip' } : {}) }, body: await f.arrayBuffer() }).finally(loadWipCortes.olvidar);
};
export const borrarTodo = () => post<{ filas: Record<string, number> }>('/api/base', { accion: 'borrarTodo' }).finally(loadWipCortes.olvidar);
/** Limpieza por tabla (solo tablas de datos) y compactar la base: devuelve el tamaño antes y después. */
export const vaciarTablas = (tablas: string[]) => post<{ tablas: string[]; antes: number }>('/api/base', { accion: 'vaciarTablas', tablas }).finally(loadWipCortes.olvidar);
export const compactar = () => post<{ antes: number; despues: number }>('/api/base', { accion: 'compactar' });
/** ML (experimental): ejemplos confirmados (solo rasgos). */
export interface EjemploMl { id: number; tipo: 'TCQS' | 'FALLAS' | 'WIP' | 'QM' | 'DFAN' | 'WIPMO' | 'BOM' | 'QC' | 'VINCULOS' | 'SUBTOTAL'; rasgos: string[]; usuario?: string; creado: string }
/** `usa`: los que cuentan para reconocer archivos (2.75): los de la versión en uso, o todos si no hay o si ya no queda ninguno de los suyos. */
export const loadMl = () => call<{ ejemplos: EjemploMl[]; version?: { id: number; ids: number[] } }>('/api/ml/ejemplos').then(({ ejemplos, version }) => {
  const ids = new Set(version?.ids), suyos = ejemplos.filter((e) => ids.has(e.id));
  return { ejemplos, fija: suyos.length > 0, usa: suyos.length ? suyos : ejemplos };
});
export interface ModelosMl { versiones: { id: number; ejemplos: number; metricas: MetricasMl; entro: boolean; usuario: string; creado: string }[]; enUso: number; nuevos: number }
interface MetricasMl { probados: number; aciertos: number; antes: number | null; contra: number | null; bajan: string[]; familias: { tipo: string; ejemplos: number; precision: number | null; cobertura: number }[] }
export const loadModelosMl = () => call<ModelosMl>('/api/v1/ml/modelos');
export const usarModeloMl = (id: number) => post('/api/v1/ml/modelos', { usar: id });
export const reentrenarMl = () => post<{ id: number; entro: boolean; metricas: MetricasMl }>('/api/v1/ml/retrain', {});
export const saveEjemploMl = (tipo: EjemploMl['tipo'], rasgos: string[], auto?: boolean) => post<{ repetido?: boolean }>('/api/ml/ejemplos', { tipo, rasgos, auto }); // repetido: ya estaba aprendido; auto: de una carga correcta
export interface UsoPagina { pagina: string; visitas: number }
export const loadUso = () => call<{ paginas: UsoPagina[]; desde: string | null; dias: number }>('/api/uso');
export const contarVisita = (pagina: string) => post('/api/uso', { pagina });
/** Catálogo de familias (2.69): todos lo leen; confirmar, cambiar y borrar es del administrador. */
export const loadFamilias = () => call<{ familias: Familia[] }>('/api/v1/familias').then((b) => b.familias);
export const saveFamilia = (f: Omit<Familia, 'es_wip_madre'>) => post('/api/v1/familias', f);
/** Una familia nueva se borra; de un reporte que la app ya lee se olvidan los nombres confirmados. */
/** Un archivo de una familia nueva → historia por serial (2.71). `simulado`: un servidor de pruebas, que no la guarda. */
export const saveEventos = (clave: string, archivo: string, filas: EventoFila[], recibido?: Recibido) => encargar<EventosGuardados>(clave, { archivo, filas }, recibido);
export interface EventosGuardados { filas: number; simulado?: boolean }
export interface Conflicto { serial: string; etapa: string; fuente: string; valor: string; wip: string; minutos: number }
/** Qué no cuadra entre los archivos (administrador). `n`: cuántos hay; `filas`: hasta 200. `escribe`: falso en un servidor de pruebas. */
export interface ReporteSeriales { ventana: number; escribe: boolean; tipos: Partial<Record<'fechas' | 'tiempo' | 'similar' | 'modelo' | 'orden' | 'repetida', { n: number; filas: Conflicto[] }>>; fuentes: { clave: string; nombre: string; seriales: number; en_wip: number; faltan: number }[] }
/** Sin `ventana`, la de los parámetros de análisis. */
export const loadReporteSeriales = (ventana: string) => call<ReporteSeriales>(`/api/v1/normalize/report${ventana && `?ventana=${ventana}`}`);
/** Una métrica calculada en el servidor (docs/BASE_DE_DATOS.md). `T`: lo que devuelve la misma función de metricas.ts; los NaN llegan en null. */
export const loadMetrica = <T>(cual: 'yield' | 'ndf' | 'wip' | 'hxh' | 'pareto', q: Record<string, string>) => call<T & { parametros: Parametros; corte: string }>(`/api/v1/metrics/${cual}?${new URLSearchParams(q)}`);
export const loadParametros = () => call<Parametros>('/api/v1/parametros');
export const saveParametros = (p: Parametros) => post<Parametros>('/api/v1/parametros', p);
/** Con qué se conecta un archivo (2.74): `filas`, su serial, modelo y orden. `guardar` (administrador): deja el resultado en la base, sin seriales. */
export const conectar = (b: { archivo: string; filas: string[][]; guardar: boolean }, signal?: AbortSignal) => call<ReporteConexion>('/api/v1/ingest/similarity', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), signal });
export const loadConexiones = () => call<{ guardadas: ReporteConexion[] }>('/api/v1/ingest/similarity').then((b) => b.guardadas);
export const borrarConexion = (archivo: string) => post('/api/v1/ingest/similarity', { accion: 'borrar', archivo });
export const borrarFamilia = (clave: string) => post('/api/v1/familias', { accion: 'borrar', clave });
export const borrarEjemploMl = (id: number) => post('/api/ml/ejemplos', { accion: 'borrar', id });
/** Tablas que se pueden vaciar (la configuración —estructura, rutas, ajustes, accesos— y las cuentas, no). */
export const TABLAS_DATOS: [string, string][] = [['wip_cortes', 'Cortes del WIP'], ['wip_hxh', 'Movimientos HxH'], ['wip_hxh_dias', 'HxH por día'], ['wip_sub_dias', 'Subensambles por día'], ['wip_vinc_cargas', 'Totales de vínculos por carga'], ['wip_totales', 'Último total de subensambles'], ['archivos_cuenta', 'Último archivo de cada reporte, por cuenta'], ['wip_vinculos', 'Vínculos de subensambles'], ['eventos_serial', 'Historia por serial (no va en el respaldo)'], ['yield_resumen', 'Resumen de Yield'],
  ['yield_cargas', 'Historial de cargas de Yield'], ['yield_modelos', 'Modelos del proyecto'], ['yield_comentarios', 'Comentarios de gráficas'],
  ['comentarios', 'Caja de comentarios (con adjuntos)'], ['comentario_archivos', 'Adjuntos de comentarios'], ['avisos', 'Avisos']];

// ── Sesiones activas y pantallas remotas (0.67) ──
export interface SesionActiva { sid: string; usuario: string; nombre: string; ip: string | null; agente: string | null; creada: string; ultimo: string; pantalla: string | null; actual: boolean }
export const loadSesiones = () => call<{ sesiones: SesionActiva[] }>('/api/sesiones').then((b) => b.sesiones);
export const sesionAccion = (a: { accion: 'cerrar'; sid: string } | { accion: 'cerrarOtras' }) => post('/api/sesiones', a);
export type VistaPantalla = 'piso' | 'dashboard' | 'horas' | 'reproducir' | 'graficos' | 'comparativas';
export type FiltrosPiso = { model: string[]; mo: string[]; station: string[] };
export interface Pantalla { nombre: string; vista: VistaPantalla; dueno: string | null; etapa: string | null; filtros?: FiltrosPiso | null; meta?: number | null; rango_min?: number | null; rango_max?: number | null; repetir?: number | null; mensaje: string; por?: string; creador?: string; actualizada: string; visto?: string | null; en_linea?: boolean; enlace?: boolean; qr?: QrPantalla | null; qr_k?: string | null }
/** QR en la TV (0.105): «enlace», clave propia de solo lectura (12 h en el celular); «cuenta», pide iniciar sesión. */
export type QrPantalla = 'enlace' | 'cuenta';
export const loadPantallas = () => call<{ pantallas: Pantalla[]; maximo: number }>('/api/pantallas');
export const loadPantalla = (nombre: string) => call<Pantalla>(`/api/pantallas?nombre=${encodeURIComponent(nombre)}`);
export const pantallaAccion = (a: { nombre: string; vista: VistaPantalla; dueno?: string; etapa?: string; filtros?: FiltrosPiso; meta?: number; min?: number; max?: number; repetir?: number; mensaje: string } | { accion: 'crear' | 'quitar' | 'actualizar'; nombre: string }) => post('/api/pantallas', a);
/** Llave nueva del enlace sin inicio de sesión (la anterior deja de servir). */
export const enlacePantalla = (nombre: string) => post<{ k: string }>('/api/pantallas', { accion: 'enlace', nombre });
/** La TV entra con el enlace: queda una sesión de solo lectura para esa pantalla. */
export const entrarPantalla = (nombre: string, k: string, q?: boolean) => post<{ nombre: string }>('/api/pantallas/entrar', q ? { nombre, q: k } : { nombre, k });
export const qrPantalla = (nombre: string, modo: QrPantalla | null, nuevo?: boolean) => post('/api/pantallas', { accion: 'qr', nombre, modo, nuevo });

// Reporte de fallas (2.9): las fallas del QC y las entradas del TCQS (para la tasa)
export const MAX_FALLAS = 50000; // el mismo tope que el servidor
let guardando: Promise<unknown> = Promise.resolve(); // el reporte espera a que termine de guardarse la última carga
export const borrarReparaciones = (archivo: string, dueno: string) => call<{ borradas: number }>(`/api/reparaciones?archivo=${encodeURIComponent(archivo)}&dueno=${encodeURIComponent(dueno)}`, { method: 'DELETE' });
export type ReparacionDb = import('./reparaciones.ts').Reparacion & { archivo: string; dueno: string };
/** Qué cambió una carga del QC contra la anterior del mismo rango y estaciones (por falla). Los `por…`: las fallas nuevas, de más a menos. */
export interface CambioFallas {
  antes: number; ahora: number; nuevas: number; salieron: number; reparadas: number;
  porEstacion: [string, number][]; porModelo: [string, number][]; porPn: [string, number][];
  archivo: string; desde: string; hasta: string; estaciones: string[]; subida: string; usuario: string;
}
export const loadReparaciones = () => guardando.catch(() => {}).then(() => call<{ filas: ReparacionDb[]; entradas: import('./fallas.ts').Entrada[]; cambio: CambioFallas | null }>('/api/reparaciones'));
/** Historial: cada archivo del QC en la base, contado allá. */
export const loadArchivosFallas = () => call<{ archivos: { archivo: string; dueno: string; filas: number; reparadas: number; desde: string; hasta: string }[] }>('/api/reparaciones?resumen');
export const saveReparaciones = (archivo: string, filas: import('./reparaciones.ts').Reparacion[], recibido?: Recibido) => {
  const p = encargar<{ filas: number; cambio: CambioFallas }>('QC', { archivo, filas }, recibido);
  guardando = p;
  return p;
};

