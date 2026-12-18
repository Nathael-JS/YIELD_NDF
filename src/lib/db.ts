// API del servidor (server/index.js): cuentas y datos en Neon. Misma dirección que la app: la sesión va en una
import type { AreaId } from '../areas.ts';
// cookie que JavaScript no puede leer, y ninguna clave vive en el navegador.
import type { Congruencia, DbRow } from './tcqs.ts';
import type { Paso } from './wip.ts';

/** Lo llama la app cuando el servidor dice que la sesión ya no vale (vencida o cerrada). */
export let onExpired = () => {};
// en la página de la TV: las peticiones usan la cookie de la pantalla y un 401 no cierra la sesión de la cuenta abierta en otra pestaña
let enPantalla = false;
export const modoPantalla = (si: boolean) => { enPantalla = si; };
export const setOnExpired = (f: () => void) => { onExpired = f; };

export interface Carga { id: number; sesion: string; usuario: string; archivo: string; filas: number; entradas: number; primer_pase: number; primera_falla: number; segundo_pase: number; desde: string; hasta: string; guardado_en: string; congruencia: Congruencia | null }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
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

const post = <T>(path: string, data: unknown) => call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

export const DEPTOS = ['Calidad', 'Producto', 'Pruebas', 'IT', 'Producción'] as const;
export interface Sesion { metas?: { fpy: number; min: number; wip?: number }; areas?: AreaId[]; depto?: string | null; nombre: string; usuario: string; sesion: string; admin: boolean; ml?: boolean; principal: boolean; mfa: boolean; debeCambiar: boolean; mfaPendiente: boolean }
/** Con MFA activo, el primer paso devuelve un ticket de 5 min para el código. */
export const apiLogin = (usuario: string, clave: string) => post<Sesion | { paso: 'codigo'; ticket: string }>('/api/login', { usuario, clave });
export const apiCodigo = (ticket: string, codigo: string) => post<Sesion>('/api/login/codigo', { ticket, codigo });
export const changePassword = (actual: string, nueva: string) => post('/api/seguridad/clave', { actual, nueva });
export const mfaStart = () => post<{ secreto: string; uri: string }>('/api/seguridad/mfa/iniciar', {});
export const mfaConfirm = (codigo: string) => post('/api/seguridad/mfa/confirmar', { codigo });
export const apiLogout = () => post('/api/logout', {});
export const apiMe = () => call<Sesion>('/api/me');

export interface Cuenta { id: number; usuario: string; nombre: string; activo: boolean; admin: boolean; debe_cambiar: boolean; clave_vence: string | null; mfa: boolean; creado: string; ultimo_ingreso: string | null; principal: boolean; ml: boolean; areas: AreaId[]; depto: string | null }
export const loadCuentas = () => call<{ usuarios: Cuenta[] }>('/api/usuarios').then((b) => b.usuarios);
export type AccionCuenta =
  | { accion: 'crear'; usuario: string; nombre: string; clave: string; admin: boolean }
  | { accion: 'editar'; id: number; nombre?: string; activo?: boolean; admin?: boolean; ml?: boolean; areas?: AreaId[]; depto?: string | null }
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
export interface WipCorte { id: number; archivo: string; usuario: string; dueno: string; corte: string; piezas: number; terminadas: number; subida: string; bloqueadas: number }
export type WipResumen = { estacion: string; modelo: string; piezas: number; bloqueadas: number; horas: number; max: number }[];
/** Piezas en proceso del corte (desde 0.45; los cortes anteriores vienen vacíos). */
export type WipDetalle = { serial: string; model: string; mo: string; station: string; prev: string; at: string; hours: number; blocked: boolean }[];
/** Guarda un corte; `repetido` = ese archivo con ese corte ya estaba. */
/** Tope de piezas por corte entre en proceso y terminadas (server/validate.js, por los 5 MB del cuerpo). */
export const MAX_PIEZAS_CORTE = 50000;
/** El corte va comprimido (gzip): ~4 MB de JSON de un WIP total bajan a ~400 kB. Sin CompressionStream (navegador viejo), sin comprimir. */
/** Con `base` (el WIP anterior), `detalle` y `fin` traen solo lo que cambió, `quitar` los seriales que salieron y `total` los conteos completos. */
export const saveWipCorte = async (c: { archivo: string; corte: string; piezas: number; terminadas: number; resumen: WipResumen; detalle: WipDetalle; fin: WipDetalle;
  base?: { archivo: string; corte: string }; quitar?: string[]; total?: [number, number] }) => {
  type R = { id: number | null; repetido: boolean; movimientos?: number | null; antiguo?: string };
  loadWipCortes.olvidar();
  if (typeof CompressionStream === 'undefined') return post<R>('/api/wip/cortes', c).finally(loadWipCortes.olvidar);
  const body = await new Response(new Blob([JSON.stringify(c)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return call<R>('/api/wip/cortes', { method: 'POST', headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' }, body }).finally(loadWipCortes.olvidar);
};

/** `detalle`: también las piezas con sus seriales (solo el Dashboard las usa). */
export const loadWipCorte = (id: number, detalle = false) => call<{ resumen: WipResumen; detalle?: WipDetalle; fin?: WipDetalle }>(`/api/wip/cortes?id=${id}${detalle ? '&detalle=1' : ''}`);
export interface WipFlujo { pasos: Paso[]; archivo?: string; usuario?: string; guardado_en?: string }
/** Una petición por sesión: Dashboard, WIP, Hora por hora y Base de datos piden lo mismo; si falla, se vuelve a pedir la próxima vez. */
const una = <T>(f: () => Promise<T>, vida = Infinity) => {
  let p: Promise<T> | undefined, desde = 0;
  // con `vida` (ms) se vuelve a pedir pasado ese tiempo: lo que cambie otro usuario llega sin recargar la página
  const get = () => { if (p && Date.now() - desde > vida) p = undefined; if (!p) desde = Date.now(); return (p ??= f().catch((e) => { p = undefined; throw e; })); };
  return Object.assign(get, { olvidar: () => { p = undefined; } });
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
export interface WipDia { dueno: string; hora: string; avance: number; terminadas: number; movimientos: number; en_proceso: number | null }
export const loadWipDias = (desde: string, hasta: string, dueno?: string) =>
  call<{ dias: WipDia[] }>(`/api/wip/dias?desde=${desde}&hasta=${hasta}${dueno ? `&dueno=${encodeURIComponent(dueno)}` : ''}`).then((b) => b.dias);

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
export interface EjemploMl { id: number; tipo: 'TCQS' | 'FALLAS' | 'WIP' | 'QM' | 'DFAN' | 'WIPMO' | 'BOM'; rasgos: string[]; usuario?: string; creado: string }
export const loadEjemplosMl = () => call<{ ejemplos: EjemploMl[] }>('/api/ml/ejemplos').then((b) => b.ejemplos);
export const saveEjemploMl = (tipo: EjemploMl['tipo'], rasgos: string[]) => post<{ repetido?: boolean }>('/api/ml/ejemplos', { tipo, rasgos }); // repetido: ya estaba aprendido
export const borrarEjemploMl = (id: number) => post('/api/ml/ejemplos', { accion: 'borrar', id });
/** Tablas que se pueden vaciar (la configuración —estructura, rutas, ajustes, accesos— y las cuentas, no). */
export const TABLAS_DATOS: [string, string][] = [['wip_cortes', 'Cortes del WIP'], ['wip_hxh', 'Movimientos HxH'], ['wip_hxh_dias', 'HxH por día'], ['yield_resumen', 'Resumen de Yield'],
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
/** Va comprimido (gzip) como el corte de WIP: 50 mil fallas pasan de ~15 MB a ~1 MB. */
const enviar = (path: string, archivo: string, filas: unknown[]) => {
  const p = (async () => {
    if (typeof CompressionStream === 'undefined') return post<{ filas: number }>(path, { archivo, filas });
    const body = await new Response(new Blob([JSON.stringify({ archivo, filas })]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    return call<{ filas: number }>(path, { method: 'POST', headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' }, body });
  })();
  guardando = p;
  return p;
};
export const borrarReparaciones = (archivo: string, dueno: string) => call<{ borradas: number }>(`/api/reparaciones?archivo=${encodeURIComponent(archivo)}&dueno=${encodeURIComponent(dueno)}`, { method: 'DELETE' });
export type ReparacionDb = import('./reparaciones.ts').Reparacion & { archivo: string; dueno: string };
export const loadReparaciones = () => guardando.catch(() => {}).then(() => call<{ filas: ReparacionDb[]; entradas: import('./fallas.ts').Entrada[] }>('/api/reparaciones'));
export const saveReparaciones = (archivo: string, filas: import('./reparaciones.ts').Reparacion[]) => enviar('/api/reparaciones', archivo, filas);

// Robot del sitio externo (corre en la laptop de planta): tareas, corridas, auditoría y salud. El estándar recibe menos campos (sin horario ni detalle interno)
export type RobotArea = 'yield' | 'wip' | 'fallas';
export type RobotEstadoTarea = 'running' | 'idle' | 'paused' | 'failed' | 'skipped';
export interface RobotTarea { id: number; nombre: string; tipo: 'descarga' | 'carga'; area: RobotArea; activa: boolean; estado: RobotEstadoTarea; ultimo_ok: string | null; ultimo_error: string | null; proxima: string | null;
  desde?: string; hasta?: string; cada_min?: number; dias?: number[]; zona?: string; reintentos?: number; pasos?: RobotPasoMapeo[]; pedida?: string | null; motivo?: string }
export interface RobotPaso { paso: string; ok: boolean; ms: number }
export interface RobotEncabezados { filas: number | null; columnas: { nombre: string; tipo: string }[] }
export interface RobotCorrida { id: number; tarea: number | null; nombre: string; inicio: string; fin: string; estado: 'ok' | 'error'; intentos: number; pasos: RobotPaso[]; archivo: string | null; bytes: number | null;
  sha256: string | null; encabezados: RobotEncabezados | null; detalle?: string; cuenta?: string | null; url?: string | null; captura?: string | null }
export interface RobotAuditoria { id: number; usuario: string; accion: string; detalle: Record<string, unknown>; creado: string }
export interface RobotEstado { tareas: RobotTarea[]; corridas: RobotCorrida[]; total: number; pagina: number; credencial?: { usuario: string; por: string; actualizada: string } | null;
  auditoria?: RobotAuditoria[]; sesion?: RobotSesion | null; llave?: boolean; token?: boolean }
export type RobotAccion = 'ir' | 'clic' | 'escribir' | 'usuario' | 'clave' | 'esperar' | 'tecla' | 'descargar' | 'subir';
export interface RobotPasoMapeo { accion: RobotAccion; selector: string; valor: string }
export interface RobotSesion { entrar: RobotPasoMapeo[]; salir: RobotPasoMapeo[] }
export interface RobotFiltro { desde?: string; hasta?: string; tarea?: string; estado?: string; pagina?: number }
export interface RobotSalud { status: 'ok' | 'degraded'; scheduler: { state: 'running' | 'stopped'; jobs: { active: number; paused: number; failed: number }; uptimeSeconds?: number; db?: string; lastSeen?: string | null };
  browser?: { playwrightVersion: string; chromiumAvailable: boolean } | null }
export type RobotTareaNueva = { id?: number; nombre: string; tipo: 'descarga' | 'carga'; area: RobotArea; desde: string; hasta: string; cada_min: number; dias: number[]; zona: string; reintentos: number; activa: boolean; pasos: RobotPasoMapeo[] };
export const loadRobot = (f: RobotFiltro = {}) => call<RobotEstado>(`/api/robot?${new URLSearchParams(Object.entries(f).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`);
export const loadSaludRobot = () => call<RobotSalud>('/api/health/scheduler');
export const robotAccion = (a: { accion: 'tarea'; tarea: RobotTareaNueva } | { accion: 'borrar' | 'ahora' | 'pausar' | 'reanudar'; id: number } | { accion: 'credencial'; usuario: string; clave: string } | ({ accion: 'sesion' } & RobotSesion)) =>
  post<{ aviso?: string }>('/api/robot', a);
/** Vista en vivo: el robot manda un cuadro JPEG cada ~0.4 s y recibe las órdenes. Nada se guarda en la base. */
export interface RobotVivo { url: string; sesion: boolean; por: string; desde: number; hace: number | null; cerrar: boolean; fin: boolean; error: string | null; cuadro: string | null; pagina: string; titulo: string; grabados: RobotPasoMapeo[] }
export type RobotOrden = { tipo: 'clic'; x: number; y: number } | { tipo: 'texto'; texto: string } | { tipo: 'tecla'; tecla: string } | { tipo: 'rueda'; dy: number } | { tipo: 'cred'; campo: 'usuario' | 'clave' } | { tipo: 'ir'; url: string };
export const loadVivo = () => call<{ vivo: RobotVivo | null }>('/api/robot/vivo');
export const vivoAccion = (a: { accion: 'abrir'; url: string; sesion: boolean } | { accion: 'cerrar' } | { accion: 'orden'; orden: RobotOrden }) => post<object>('/api/robot/vivo', a);
