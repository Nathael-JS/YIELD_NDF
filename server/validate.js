// Lo que llega del navegador no se confía: tipos, rangos y tamaños antes de tocar la base.
const MAX_FILAS = 20000;
const texto = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 80;
const entero = (v) => Number.isInteger(v) && v >= 0 && v <= 1e6;

export function validate(b) {
  if (!b || typeof b !== 'object' || !Array.isArray(b.filas)) return { error: 'Se esperaba { archivo, filas: [...] }' };
  if (typeof b.archivo !== 'string' || b.archivo.length > 200) return { error: 'Nombre de archivo inválido' };
  if (!b.filas.length || b.filas.length > MAX_FILAS) return { error: `Entre 1 y ${MAX_FILAS} filas` };
  for (const [i, f] of b.filas.entries()) {
    const ok = f && /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) && !Number.isNaN(Date.parse(f.fecha)) && texto(f.modelo) && texto(f.estacion)
      && ['entradas', 'primer_pase', 'primera_falla', 'segundo_pase'].every((k) => entero(f[k]))
      && f.primer_pase + f.primera_falla === f.entradas
      && (f.ordenes == null || (typeof f.ordenes === 'string' && f.ordenes.length <= 4000));
    if (!ok) return { error: `Fila ${i + 1} inválida` };
  }
  // congruencia: opcional, solo se guarda; se acepta un objeto chico y nada más
  const c = b.congruencia, size = c == null ? 0 : JSON.stringify(c).length;
  if (c != null && (typeof c !== 'object' || Array.isArray(c) || size > 16000)) return { error: 'Congruencia inválida' };
  return { archivo: b.archivo.trim().slice(0, 200), sesion: b.sesion, usuario: b.usuario, filas: b.filas, congruencia: c ?? null };
}

const corto = (v, max = 200) => typeof v === 'string' && v.length <= max;

// WIP: un corte con su resumen por estación × modelo (no se guardan piezas ni seriales).
const num = (v, max = 1e6) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
export function validateCorte(b) {
  if (!b || !corto(b.archivo, 300) || !b.archivo.trim()) return { error: 'Nombre de archivo inválido' };
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(b.corte ?? '') || Number.isNaN(Date.parse(b.corte.replace(' ', 'T')))) return { error: 'Corte inválido (AAAA-MM-DD HH:MM)' };
  if (!entero(b.piezas) || !entero(b.terminadas)) return { error: 'Piezas inválidas' };
  if (!Array.isArray(b.resumen) || b.resumen.length > 5000) return { error: 'Resumen inválido' };
  const resumen = [];
  for (const r of b.resumen) {
    if (!r || !corto(r.estacion, 80) || !corto(r.modelo ?? '', 80) || !entero(r.piezas) || !entero(r.bloqueadas) || !num(r.horas) || !num(r.max)) return { error: 'Fila del resumen inválida' };
    resumen.push({ estacion: r.estacion, modelo: r.modelo ?? '', piezas: r.piezas, bloqueadas: r.bloqueadas, horas: r.horas, max: r.max });
  }
  // piezas en proceso y terminadas con su serial (opcionales: los cortes de antes de 0.45 y 0.53 no las traen)
  const det = b.detalle ?? [], fin = b.fin ?? [];
  // ~170 bytes por pieza: 50,000 entre las dos caben en los 12 MB del cuerpo de esta ruta (más dan 413 antes de llegar aquí)
  if (!Array.isArray(det) || !Array.isArray(fin)) return { error: 'Piezas del corte inválidas' };
  if (det.length + fin.length > 50000) return { error: 'Demasiadas piezas para guardar el corte (máximo 50,000 entre en proceso y terminadas)' };
  const piezas = (xs) => {
    const out = [];
    for (const p of xs) {
      if (!p || !corto(p.serial, 60) || !p.serial || !['model', 'mo', 'station', 'prev'].every((k) => corto(p[k] ?? '', 80)) || !corto(p.at ?? '', 20) || !num(p.hours) || typeof (p.blocked ?? false) !== 'boolean') return null;
      out.push({ serial: p.serial, model: p.model ?? '', mo: p.mo ?? '', station: p.station ?? '', prev: p.prev ?? '', at: p.at ?? '', hours: p.hours, blocked: !!p.blocked });
    }
    return out;
  };
  const detalle = piezas(det), terminadas = piezas(fin);
  if (!detalle || !terminadas) return { error: 'Pieza del detalle inválida' };
  // lo que no es una pieza del corte pero sí de la historia por serial (2.71): empaque y las filas que perdieron contra otra más reciente
  // una mal formada no detiene el corte: se quitan las de ese serial (si faltara la que ganó, otra pasaría por la buena)
  const xs = Array.isArray(b.otras) && b.otras.length <= 100000 ? b.otras.filter(Array.isArray) : [], bien = (f) => f.length === 6 && f[0] && f.every((x) => corto(x, 80));
  const malos = new Set(xs.filter((f) => !bien(f)).map((f) => f[0])), otras = xs.filter((f) => !malos.has(f[0]));
  return { archivo: b.archivo.trim(), corte: b.corte, piezas: b.piezas, terminadas: b.terminadas, resumen, detalle, fin: terminadas, otras };
}

// Subensambles por día (2.32): el resumen de una carga por modelo y orden, sin series.
const SUB = ['stock', 'proceso', 'rep', 'hold', 'consumidas'], FECHA_HORA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
export function validateSub(b) {
  if (!b || !FECHA_HORA.test(b.corte ?? '') || !FECHA_HORA.test(b.vinculos ?? '')) return { error: 'Corte inválido (AAAA-MM-DD HH:MM)' };
  if (!Array.isArray(b.filas) || !b.filas.length || b.filas.length > 5000) return { error: 'Entre 1 y 5000 filas' };
  const filas = new Map();
  for (const f of b.filas) {
    if (!f || !texto(f.modelo) || !corto(f.orden, 80) || !SUB.every((k) => entero(f[k])) || !(f.sin_iniciar === null || entero(f.sin_iniciar))) return { error: 'Fila inválida' };
    const k = `${f.modelo}|${f.orden}`;
    if (filas.has(k)) return { error: 'Modelo y orden repetidos' };
    filas.set(k, { modelo: f.modelo, orden: f.orden, ...Object.fromEntries([...SUB, 'sin_iniciar'].map((c) => [c, f[c]])) });
  }
  return { corte: b.corte, vinculos: b.vinculos, filas: [...filas.values()] };
}

/** Total de una carga de vínculos (2.46). Una fecha futura (error de captura en el Excel) quedaría siempre como la última: no se guarda; el margen de un día cubre la hora de planta contra UTC. */
const corteMalo = (corte, ahora) => {
  const t = FECHA_HORA.test(corte ?? '') ? Date.parse(`${corte.replace(' ', 'T')}Z`) : NaN;
  return Number.isNaN(t) ? 'Corte inválido (AAAA-MM-DD HH:MM)' : t > ahora + 864e5 ? `la fecha más reciente del archivo (${corte}) es futura` : null;
};
export function validateVinc(b, ahora = Date.now()) {
  const mal = corteMalo(b?.corte, ahora);
  if (mal) return { error: mal };
  if (!entero(b.stockin) || !entero(b.assy) || !(b.stockin + b.assy)) return { error: 'Total inválido' };
  return { corte: b.corte, stockin: b.stockin, assy: b.assy };
}

/** Las que se guardan del total de subensambles: las mismas de SUBTOTAL_COLUMNAS (src/lib/empaque.ts); cualquier otra se rechaza. */
export const TOTAL_COLUMNAS = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG', 'SHIP_NO', 'GROUP_NAME'];
export function validateTotal(b, ahora = Date.now()) {
  const mal = corteMalo(b?.corte, ahora);
  if (mal) return { error: mal };
  const v = tabla(b, TOTAL_COLUMNAS, 8, 50000);
  return v.error ? v : { corte: b.corte, ...v };
}
/** Reportes de Yield y WIP que se guardan por cuenta (2.87): el área que piden y las columnas que se aceptan, las mismas de COLUMNAS (src/lib/archivos.ts).
 * El WIP por orden trae una columna por estación: se acepta cualquier nombre corto, salvo las notas. */
export const ARCHIVOS = {
  TCQS: { area: 'yield', min: 9, columnas: ['WORK_DATE', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'STATION_NAME', 'INPUT_QTY', 'FIRST_PASS_QTY', 'FIRST_FAIL_QTY', 'SECOND_PASS_QTY', 'FAIL_QTY', 'REFAIL_QTY', 'FPRATE', 'RETESTRATE', 'FINAL_YIELD_RATE'] },
  FALLAS: { area: 'yield', min: 8, columnas: ['MO_NUMBER', 'MODEL_NAME', 'SERIAL_NUMBER', 'GROUP_NAME', 'STATION_NAME', 'ERROR_CODE', 'ERROR_DESC', 'IN_STATION_TIME'] },
  QM: { area: 'yield', min: 10, columnas: ['WORK_DATE', 'LINE_NAME', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'TARGET_QTY', 'INPUT_QTY', 'FIRST_PASS_QTY', 'FIRST_FAIL_QTY', 'SECOND_PASS_QTY'] },
  DFAN: { area: 'yield', min: 8, columnas: ['WORK_DATE', 'SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME', 'TEST_CODE', 'ERROR_DESC', 'LOCATION', 'QTY'] },
  WIP: { area: 'wip', min: 7, columnas: ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG', 'HOUR', 'GROUP_NAME', 'LINE_NAME'] },
  WIPMO: { area: 'wip', min: 6, columnas: null },
};
export function validateArchivo(b, ahora = Date.now()) {
  if (!Object.hasOwn(ARCHIVOS, b?.tipo)) return { error: 'Tipo de archivo desconocido' };
  // una hora futura (reloj mal puesto) ganaría siempre: ningún archivo de después se guardaría
  if (corteMalo(typeof b.cargado === 'string' ? b.cargado.slice(0, 16) : '', ahora)) return { error: 'Hora de carga inválida: revisa el reloj de este equipo' };
  const { columnas, min } = ARCHIVOS[b.tipo];
  if (!columnas && !(Array.isArray(b.headers) && b.headers.length <= 300 && b.headers.every((h) => corto(h, 60) && h.trim() && h.toUpperCase() !== 'NOTE'))) return { error: 'Columnas inválidas' };
  const v = tabla(b, columnas ?? b.headers.map((h) => h.toUpperCase()), min, 150000, 500); // las descripciones de falla pasan de 80
  return v.error ? v : { tipo: b.tipo, ...v };
}
/** Las de los vínculos: las mismas de VINC_COLUMNAS (src/lib/wip.ts); las 3 primeras son obligatorias. */
const VINC_COLUMNAS = ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK', 'MO_NUMBER', 'GROUP_NAME', 'IN_STATION_TIME'];
export function validateVinculos(b) {
  const v = tabla(b ?? {}, VINC_COLUMNAS, 3, 200000);
  if (v.error) return v;
  const hs = v.datos.headers.map((h) => h.toUpperCase());
  return VINC_COLUMNAS.slice(0, 3).every((h) => hs.includes(h)) ? v : { error: 'Columnas inválidas' };
}
/** Un archivo ya leído: nombre, hora de carga y solo las `columnas` permitidas (al menos `min`), con celdas de hasta `largo` y hasta `max` filas. */
function tabla(b, columnas, min, max, largo = 80) {
  if (!corto(b.nombre, 300) || !b.nombre.trim()) return { error: 'Nombre de archivo inválido' };
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(b.cargado ?? '')) return { error: 'Hora de carga inválida' };
  const { headers: h, rows } = b, n = Array.isArray(h) ? h.length : 0;
  if (n < min || n > columnas.length || !h.every((x) => typeof x === 'string' && columnas.includes(x.toUpperCase())) || new Set(h.map((x) => x.toUpperCase())).size !== n) return { error: 'Columnas inválidas' };
  if (!Array.isArray(rows) || !rows.length || rows.length > max) return { error: `Entre 1 y ${max.toLocaleString('en-US')} filas` };
  const celda = (v) => v === null || typeof v === 'boolean' || Number.isFinite(v) || corto(v, largo);
  const i = rows.findIndex((r) => !Array.isArray(r) || r.length !== n || !r.every(celda));
  return i < 0 ? { nombre: b.nombre, cargado: b.cargado, datos: { headers: h, rows } } : { error: `Fila ${i + 1} inválida` };
}

// WIP: ruta de un modelo (src/lib/ruta.ts): estaciones en orden, retornos de reparación y saltos; solo nombres de estación.
const ESTACION = /^[A-Za-z0-9_.\-/]{1,80}$/;
export function validateRuta(b) {
  if (!b || !corto(b.model, 80) || !b.model.trim()) return { error: 'Modelo inválido' };
  if (!Array.isArray(b.estaciones) || !b.estaciones.length || b.estaciones.length > 300) return { error: 'Entre 1 y 300 estaciones' };
  const estaciones = [];
  for (const e of b.estaciones) {
    if (!e || !ESTACION.test(e.station ?? '') || e.station.startsWith('R_') || typeof (e.rep ?? false) !== 'boolean') return { error: 'Estación inválida en la ruta' };
    if (estaciones.some((x) => x.station === e.station)) return { error: `${e.station} está repetida` };
    estaciones.push({ station: e.station, rep: !!e.rep });
  }
  const en = new Set(estaciones.map((e) => e.station)), pares = (xs, rep) => {
    if (!Array.isArray(xs) || xs.length > 300) return null;
    const out = [];
    for (const x of xs) {
      if (!Array.isArray(x) || x.length !== 2 || !x.every((s) => typeof s === 'string' && ESTACION.test(s))) return null;
      if (x[0].startsWith('R_') !== rep || !en.has(x[0].replace(/^R_/, '')) || !en.has(x[1])) return null;
      out.push([x[0], x[1]]);
    }
    return out;
  };
  const retornos = pares(b.retornos ?? [], true), saltos = pares(b.saltos ?? [], false);
  if (!retornos || !saltos) return { error: 'Retorno o salto inválido (deben unir estaciones de la ruta)' };
  if (b.modelos !== undefined && !(Array.isArray(b.modelos) && b.modelos.length && b.modelos.length <= 200 && b.modelos.every((m) => corto(m, 80) && /^\S+$/.test(m)))) return { error: 'Modelos inválidos en la ruta' };
  return { model: b.model.trim(), ...(b.modelos && { modelos: [...new Set(b.modelos)] }), estaciones, retornos, saltos };
}

// ── Caja de comentarios (0.61): feedback, recomendaciones y fallos con imágenes y Excel ──
/** Tipo de cada adjunto por su extensión, confirmado por sus primeros bytes (no se confía en lo que diga el navegador). */
const ADJUNTOS = {
  png: ['image/png', (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))],
  jpg: ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  jpeg: ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  gif: ['image/gif', (b) => b.subarray(0, 4).toString('latin1') === 'GIF8'],
  webp: ['image/webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))],
  xls: ['application/vnd.ms-excel', (b) => b.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))],
  csv: ['text/csv', (b) => !b.includes(0)],
};
export const MAX_ADJUNTO = 2 * 1024 * 1024;
export const TIPOS_COMENTARIO = ['feedback', 'recomendacion', 'fallo'];
export function validateFeedback(b) {
  const texto = typeof b?.texto === 'string' ? b.texto.trim() : '';
  if (!TIPOS_COMENTARIO.includes(b?.tipo)) return { error: 'Tipo inválido' };
  if (!texto || texto.length > 4000) return { error: 'Escribe el comentario (máx. 4000 caracteres)' };
  const xs = b.archivos ?? [];
  if (!Array.isArray(xs) || xs.length > 3) return { error: 'Hasta 3 archivos por comentario' };
  const archivos = [];
  for (const a of xs) {
    const nombre = typeof a?.nombre === 'string' ? a.nombre.trim().slice(0, 120) : '', ext = nombre.split('.').pop()?.toLowerCase() ?? '';
    if (!nombre || !ADJUNTOS[ext] || typeof a.datos !== 'string') return { error: `«${nombre || 'archivo'}»: solo imágenes (PNG, JPG, GIF, WebP) y Excel (XLSX, XLS, CSV)` };
    const datos = Buffer.from(a.datos, 'base64');
    if (!datos.length || datos.length > MAX_ADJUNTO) return { error: `«${nombre}»: máximo 2 MB por archivo` };
    if (!ADJUNTOS[ext][1](datos)) return { error: `«${nombre}»: el contenido no es un ${ext.toUpperCase()}` };
    if (ext.startsWith('xls') && (datos.includes('vbaProject') || datos.includes('_VBA_PROJECT', 0, 'utf16le'))) return { error: `«${nombre}»: trae macros; guárdalo sin ellas y vuelve a adjuntarlo` }; // lo abre un administrador
    archivos.push({ nombre, tipo: ADJUNTOS[ext][0], datos });
  }
  return { tipo: b.tipo, texto, archivos };
}

const MAX_FALLAS = 50000;
// Reparaciones (2.9): filas del QC ya sin repetidas. Sin quién reparó, proveedor ni lote.
const HORA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
export function validateReparaciones(b) {
  if (!b || !corto(b.archivo, 300) || !b.archivo.trim()) return { error: 'Nombre de archivo inválido' };
  if (!Array.isArray(b.filas) || !b.filas.length || b.filas.length > MAX_FALLAS) return { error: `Entre 1 y ${MAX_FALLAS} reparaciones` };
  const filas = [], llaves = new Set();
  for (const [i, f] of b.filas.entries()) {
    const ok = f && HORA.test(f.prueba) && !Number.isNaN(Date.parse(f.prueba.replace(' ', 'T'))) && (f.reparada === '' || (HORA.test(f.reparada) && f.reparada >= f.prueba))
      && texto(f.serial) && texto(f.estacion) && ['modelo', 'mo', 'tester', 'linea', 'rc', 'refdes', 'pn'].every((k) => corto(f[k], 80))
      && corto(f.codigo, 120) && corto(f.descripcion, 300) && corto(f.rcDesc, 200);
    if (!ok) return { error: `Reparación ${i + 1} inválida` };
    const k = [f.serial, f.prueba, f.codigo, f.refdes, f.pn, f.rc].join('\u0000');
    if (llaves.has(k)) return { error: `Reparación ${i + 1} repetida` };
    llaves.add(k);
    filas.push({ prueba: f.prueba, serial: f.serial, modelo: f.modelo, mo: f.mo, estacion: f.estacion, tester: f.tester, linea: f.linea, codigo: f.codigo,
      descripcion: f.descripcion, rc: f.rc, rc_desc: f.rcDesc, refdes: f.refdes, pn: f.pn, reparada: f.reparada || null });
  }
  return { archivo: b.archivo.trim(), filas };
}

/** Páginas que cuenta /api/uso (las de src/areas.ts; una prueba avisa si dejan de coincidir): así nadie llena la tabla con direcciones inventadas. */
export const PAGINAS_USO = new Set([
  ...['', '/piezas', '/subensambles', '/ensambles', '/horas', '/comparativas', '/piso', '/historial', '/carga', '/validacion', '/descargas'].map((p) => `/wip${p}`),
  ...['', '/ndf', '/comparativas', '/graficos', '/historial', '/carga', '/validacion', '/descargas'].map((p) => `/yield${p}`),
  ...['', '/historial', '/carga', '/validacion', '/descargas'].map((p) => `/fallas${p}`),
]);

/** «2026-12-01 07:30[:00]» que existe de verdad (el 30 de febrero no): la base la rechazaría y tumbaría toda la carga. */
export const horaReal = (x) => { const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(:\d{2})?$/.exec(x), t = m && Date.parse(`${m[1]}T${m[2]}${m[3] ?? ':00'}Z`); return !!t && new Date(t).toISOString().slice(0, 16) === `${m[1]}T${m[2]}`; };
/** Filas de una familia nueva (2.71): serial y al menos una hora de entrada, salida o falla. */
export function validateEventos(b) {
  if (!b || !corto(b.archivo, 300) || !b.archivo.trim()) return { error: 'Nombre de archivo inválido' };
  if (!Array.isArray(b.filas) || !b.filas.length || b.filas.length > MAX_FALLAS) return { error: `Entre 1 y ${MAX_FALLAS} filas` };
  const filas = [], horas = ['entrada', 'salida', 'falla'];
  for (const [i, f] of b.filas.entries()) {
    if (!f || !texto(f.serial) || !['modelo', 'orden', 'etapa'].every((k) => corto(f[k], 80)) || !horas.some((k) => f[k]) || !horas.every((k) => f[k] === '' || horaReal(f[k]))) return { error: `Fila ${i + 1} inválida` };
    filas.push({ serial: f.serial, modelo: f.modelo, orden: f.orden, etapa: f.etapa, entrada: f.entrada, salida: f.salida, falla: f.falla });
  }
  return { archivo: b.archivo.trim(), filas };
}

const PAPELES = ['serial', 'modelo', 'orden', 'etapa', 'entrada', 'salida', 'falla', 'fecha']; // «fecha»: las confirmadas en 2.69, que no decían de qué
/** Familia de archivo (2.69). `tipos`: los reportes que la app ya lee; una nueva lleva clave X_…, al menos 3 columnas y su serial. Ningún nombre se repite. */
export function validateFamilia(b, tipos) {
  const nueva = /^X_[A-Z0-9_]{1,40}$/.test(b?.clave ?? '');
  if (!nueva && (!tipos.includes(b?.clave) || b.clave === 'BOM')) return { error: 'Familia desconocida' };
  if (!texto(b.nombre) || !['yield', 'wip', 'fallas'].includes(b.area) || typeof b.es_pesada !== 'boolean') return { error: 'Nombre o área inválidos' };
  if (!Array.isArray(b.columnas) || b.columnas.length > 200) return { error: 'Columnas inválidas' };
  const nombres = new Set(), papeles = new Set(), columnas = [];
  for (const c of b.columnas) {
    if (!c || !Array.isArray(c.nombres) || c.nombres.length > 20 || ![c.campo, ...c.nombres].every((x) => texto(x)) || (c.papel != null && (!PAPELES.includes(c.papel) || papeles.has(c.papel)))) return { error: 'Columnas inválidas' };
    if (c.papel) papeles.add(c.papel);
    const x = { campo: c.campo.trim().toUpperCase(), nombres: c.nombres.map((n) => n.trim().toUpperCase()), ...(c.papel ? { papel: c.papel } : {}) };
    for (const n of [x.campo, ...x.nombres]) { if (nombres.has(n)) return { error: `«${n}» está en dos columnas` }; nombres.add(n); }
    columnas.push(x);
  }
  if (nueva && (columnas.length < 3 || !papeles.has('serial'))) return { error: 'Una familia nueva necesita al menos 3 columnas y saber cuál es el serial' };
  return { clave: b.clave, nombre: b.nombre.trim(), area: b.area, es_pesada: b.es_pesada, columnas };
}

/** Parámetros de análisis (/api/v1/parametros). */
export function validateParametros(b) {
  const { umbral_pareto, ventana_dias, peso_ndf, ventana_min } = b, entero = (x, a, z) => Number.isInteger(x) && x >= a && x <= z;
  if (!entero(umbral_pareto, 50, 99) || !entero(ventana_dias, 1, 365) || typeof peso_ndf !== 'number' || !(peso_ndf >= 0 && peso_ndf <= 1) || !entero(ventana_min, 0, 1440))
    return { error: 'Umbral de 50 a 99 %, ventana de 1 a 365 días, peso del NDF de 0 a 1 y horas parecidas de 0 a 1440 minutos' };
  return { umbral_pareto, ventana_dias, peso_ndf, ventana_min };
}

/** Conexiones de un archivo (2.74): sus filas distintas de [serial, modelo, orden]; al menos una de las tres. */
export function validateConexion(b) {
  if (!corto(b.archivo, 300) || !b.archivo.trim()) return { error: 'Nombre de archivo inválido' };
  if (!Array.isArray(b.filas) || !b.filas.length || b.filas.length > MAX_FALLAS) return { error: `Entre 1 y ${MAX_FALLAS} filas` };
  if (!b.filas.every((f) => Array.isArray(f) && f.length === 3 && f.every((x) => corto(x, 80) && !x.includes('\u0000')) && f.some(Boolean))) return { error: 'Filas inválidas' };
  return { archivo: b.archivo.trim(), filas: b.filas, guardar: b.guardar === true };
}

/** Lo que se pide para armar el grafo: el corte (0 = el último) y los segundos por pieza de cada estación. */
export function validateTiempos({ id = 0, tiempos }) {
  if (!Number.isInteger(id) || id < 0 || id > 2147483647) return { error: 'Corte inválido' };
  if (!Array.isArray(tiempos) || !tiempos.length || tiempos.length > 2000) return { error: 'Entre 1 y 2000 tiempos' };
  const ya = new Set();
  for (const t of tiempos) {
    if (!t || !texto(t.station) || !(t.model === undefined || texto(t.model)) || !Number.isFinite(t.segundos) || t.segundos <= 0 || t.segundos > 86400 || !(t.maquina === undefined || (corto(t.maquina, 40) && /^\S+$/.test(t.maquina)))) return { error: 'Tiempo inválido: estación y de 0 a 86400 segundos por pieza' };
    const k = JSON.stringify([t.station, t.model]);
    if (ya.has(k)) return { error: `${t.station} tiene dos tiempos` };
    ya.add(k);
  }
  return { id, tiempos };
}

/** Opciones de la búsqueda local. */
export function validateProgramar({ rule, maxIterations, maxElapsedMs, priority }, reglas) {
  const hasta = (x, n) => x === undefined || (Number.isInteger(x) && x >= 1 && x <= n);
  if (!(rule === undefined || reglas.includes(rule)) || !hasta(maxIterations, 100000) || !hasta(maxElapsedMs, 5000)) return { error: `Regla ${reglas.join(', ')}; hasta 100000 vueltas y 5000 ms` };
  if (priority !== undefined && !(corto(priority, 80) && priority.trim())) return { error: 'Prioridad inválida: el texto de una orden' };
  return { rule, maxIterations, maxElapsedMs, ...(priority !== undefined && { priority }) };
}

/** Pregunta del asistente y el resumen del WIP que la acompaña (sin él, no hay WIP cargado). Solo pasa lo que se conoce: si alguien manda seriales, se quedan aquí. */
export function validateChat({ pregunta, contexto: c }) {
  if (!corto(pregunta, 300) || !pregunta.trim()) return { error: 'Escribe una pregunta de hasta 300 letras' };
  if (c === undefined || c === null) return { pregunta };
  const txt = (x) => corto(x, 200) && x.trim().length > 0, par = (x) => Array.isArray(x) && x.length === 2 && x.every((v) => num(v, 1e9)), lista = (x, max, ok) => Array.isArray(x) && x.length <= max && x.every((v) => v && ok(v)), mal = { error: 'Resumen del WIP inválido' };
  const p = c.programa, k = c.cuello, r = c.prioridad;
  if (!corto(c.corte, 30) || !['enProceso', 'terminadas', 'urgentes', 'bloqueadas'].every((x) => entero(c[x])) || !(c.motivo === undefined || corto(c.motivo, 300)) || !(c.conectados === undefined || par(c.conectados))
    || !lista(c.estaciones, 500, (e) => txt(e.station) && ['piezas', 'prom', 'max', 'urgentes', 'bloqueadas'].every((x) => num(e[x])))
    || !(k === undefined || (k && txt(k.station) && ['piezas', 'pct', 'prom', 'resto'].every((x) => num(k[x]))))) return mal;
  if (p !== undefined && !(p && ['makespan', 'cota', 'sinTiempo', 'criticoTotal'].every((x) => num(p[x], 1e9)) && p.manda && txt(p.manda.station) && num(p.manda.minutos, 1e9)
    && lista(p.critico, 20, (x) => txt(x.station) && corto(x.orden) && corto(x.modelo) && num(x.minutos, 1e9)) && lista(p.ordenes, 5000, txt))) return mal;
  if (r !== undefined && !(r && txt(r.orden) && par(r.total) && par(r.termina))) return mal;
  return { pregunta, contexto: { corte: c.corte, enProceso: c.enProceso, terminadas: c.terminadas, urgentes: c.urgentes, bloqueadas: c.bloqueadas, conectados: c.conectados, cuello: k, estaciones: c.estaciones, motivo: c.motivo, programa: p, prioridad: r } };
}

/** Grafo disyuntivo: ids sin repetir, flechas entre nodos que existen y las disyuntivas en la misma máquina. Los ciclos los revisa isAcyclic (src/domain/graph/busqueda.ts). */
export function validateGrafo(b) {
  const { nodes, conjunctiveArcs, disjunctiveArcs } = b ?? {}, id = (x) => corto(x, 200) && x.trim(), en = new Map(), flechas = new Set();
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > 5000) return { error: 'Entre 1 y 5000 operaciones' };
  if (![conjunctiveArcs, disjunctiveArcs].every((x) => Array.isArray(x) && x.length <= 50000)) return { error: 'Hasta 50000 flechas de cada tipo' };
  for (const n of nodes) {
    if (!n || ![n.id, n.jobId, n.operationId, n.machineId].every(id) || !Number.isFinite(n.duration) || n.duration < 0
      || (n.metadata !== undefined && (!n.metadata || typeof n.metadata !== 'object' || Array.isArray(n.metadata)))) return { error: 'Operación inválida' };
    if (en.has(n.id)) return { error: `La operación «${n.id}» está repetida` };
    en.set(n.id, n.machineId);
  }
  for (const [x, a, z, kind] of [...conjunctiveArcs.map((c) => [c, c?.from, c?.to, 'conjunctive']), ...disjunctiveArcs.map((d) => [d, d?.a, d?.b, 'disjunctive'])]) {
    if (!x || !id(x.id) || x.kind !== kind || !en.has(a) || !en.has(z) || a === z) return { error: 'Flecha inválida: une dos operaciones distintas que existen' };
    if (flechas.has(x.id)) return { error: `La flecha «${x.id}» está repetida` };
    flechas.add(x.id);
    if (kind === 'conjunctive') { if (x.espera !== undefined && !num(x.espera, 1e9)) return { error: `La flecha «${x.id}» tiene una espera inválida` }; continue; }
    if (en.get(a) !== x.machineId || en.get(z) !== x.machineId) return { error: `La flecha «${x.id}» une operaciones de otra máquina` };
    if (![undefined, 'ab', 'ba'].includes(x.orientation)) return { error: `La flecha «${x.id}» tiene un sentido inválido` };
  }
  return { nodes, conjunctiveArcs, disjunctiveArcs };
}
