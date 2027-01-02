// Base de datos, solo administradores (2.89, antes en index.js): espacio, respaldo general, borrado, vaciado y retención; y el diagnóstico de /api/salud.
import { gzipSync } from 'node:zlib';
import { db, METAS, own, PRINCIPAL, purge, ready, tx } from './base.js';
import { body, DAY, json } from './comun.js';

/** Respaldo general: las tablas de datos completas (no las cuentas, sesiones, intentos ni respaldos de 7 días), para guardarlo fuera
 * y cargarlo después de un borrado completo. En orden de carga (las que dependen de otra van después). */
const RESPALDO = ['yield_cargas', 'yield_resumen', 'yield_modelos', 'yield_comentarios',
  'wip_flujo', 'wip_rutas', 'wip_cortes', 'wip_hxh', 'wip_hxh_dias', 'wip_sub_dias', 'wip_vinc_cargas', 'wip_totales', 'wip_vinculos', 'fallas', 'reparaciones', 'accesos', 'ajustes', 'avisos', 'comentarios', 'comentario_archivos', 'ml_ejemplos', 'ml_modelos', 'familias_archivo'];
// la historia por serial (2.71) crece con cada carga y no cabría al restaurar: no va en el respaldo, y borrar todo no la toca. Se vacía por tabla
// los archivos de cada cuenta (2.87) tampoco: son copias que se vuelven a cargar, y su llave foránea pide que la cuenta exista. Borrar todo sí los quita
const APARTE = ['eventos_serial', 'archivos_cuenta'];
const CONFIG = ['wip_flujo', 'wip_rutas', 'ajustes', 'accesos', 'ml_ejemplos', 'ml_modelos', 'familias_archivo']; // lo aprendido y lo confirmado no se borran con los datos

/** Estado y limpieza de la base (solo administradores; borrar, respaldo general y cargarlo: solo el super administrador). */
export async function database(req, res, me) {
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  if (req.method === 'GET' && req.url.includes('respaldo=1')) {
    if (!me.principal) return json(res, 403, { error: 'Solo el super administrador descarga el respaldo general' });
    const tablas = {};
    for (const t of RESPALDO) tablas[t] = (await db.query(`select coalesce(json_agg(x), '[]') r from ${t} x`)).rows[0].r;
    const gz = gzipSync(JSON.stringify({ tipo: 'yield-control-respaldo-general', v: 1, creado: new Date().toISOString(), por: me.usuario, tablas }));
    res.writeHead(200, { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="respaldo-yield-control-${new Date().toISOString().slice(0, 10)}.json.gz"`, 'cache-control': 'no-store' });
    return res.end(gz);
  }
  if (req.method === 'GET') {
    await purge();
    const [{ rows: [g] }, { rows: tablas }, { rows: [r] }] = await Promise.all([
      db.query('select pg_database_size(current_database())::bigint as bytes'),
      // conteo exacto (n_live_tup de pg_stat se actualiza con retraso); son tablas chicas
      db.query(`select t as tabla, (xpath('/row/c/text()', query_to_xml('select count(*) as c from ' || t, false, true, '')))[1]::text::int as filas,
        pg_total_relation_size(t::regclass)::bigint as bytes from unnest(array['yield_resumen', 'yield_cargas', 'yield_respaldos', 'yield_modelos', 'yield_comentarios', 'usuarios', 'wip_cortes', 'wip_hxh', 'wip_hxh_dias', 'wip_sub_dias', 'wip_vinc_cargas', 'wip_totales', 'wip_vinculos', 'archivos_cuenta', 'eventos_serial', 'wip_flujo', 'wip_rutas', 'fallas', 'reparaciones', 'comentarios', 'comentario_archivos', 'avisos', 'accesos', 'ajustes', 'sesiones', 'intentos']) as t`),
      db.query(`select to_char(min(fecha), 'YYYY-MM-DD') desde, to_char(max(fecha), 'YYYY-MM-DD') hasta, count(*)::int filas from yield_resumen`),
    ]);
    return json(res, 200, { bytes: Number(g.bytes), tablas: tablas.map((t) => ({ ...t, bytes: Number(t.bytes) })), resumen: r });
  }
  if (!me.principal) return json(res, 403, { error: 'Solo el super administrador borra datos' });
  // el respaldo general llega comprimido; descomprimido puede pesar decenas de MB
  // shortcut: todo en memoria (tope 80 MB descomprimido); si la base crece más, cargar por tabla en partes
  const b = await body(req, 80 * 1024 * 1024);
  // borrar una carga va por /api/respaldos (con respaldo automático); un rango del resumen, también respaldado aquí
  if (b.accion === 'borrarRango' && DAY.test(b.desde) && DAY.test(b.hasta)) {
    const { rows: filas } = await db.query(`select to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes
      from yield_resumen where fecha between $1 and $2 order by fecha, modelo, estacion`, [b.desde, b.hasta]);
    if (!filas.length) return json(res, 200, { borradas: 0 });
    const borradas = await tx(async (c) => {
      const carga = { archivo: `Rango ${b.desde} a ${b.hasta}`, usuario: me.usuario, desde: b.desde, hasta: b.hasta };
      await c.query(`insert into yield_respaldos (motivo, usuario, datos) values ('borrado', $1, $2)`,
        [me.usuario, { tipo: 'yield-respaldo', v: 1, carga, filas: filas.map(({ ordenes, ...f }) => (ordenes ? { ...f, ordenes } : f)) }]);
      return (await c.query('delete from yield_resumen where fecha between $1 and $2', [b.desde, b.hasta])).rowCount;
    });
    return json(res, 200, { borradas });
  }
  // borrado completo: todas las tablas del respaldo general (las cuentas se quedan). Primero se descarga el respaldo
  // cargar: el navegador manda el archivo tal cual (.json.gz): el cuerpo es el respaldo mismo
  if (b.tipo !== undefined) b.accion = 'cargarRespaldo';
  if (b.accion === 'borrarTodo' || b.accion === 'cargarRespaldo') {
    const d = b.accion === 'cargarRespaldo' ? b : null;
    if (d && (d.tipo !== 'yield-control-respaldo-general' || typeof d.tablas !== 'object' || !d.tablas)) return json(res, 400, { error: 'No es un respaldo general de Yield Control' });
    const filas = {};
    await tx(async (c) => {
      // cargar = reemplazar: se borra todo y se vuelve a poner lo del archivo, en una transacción (si falla, queda como estaba)
      // borrar deja la configuración (estructura de flujo, rutas, ajustes y accesos); cargar reemplaza todo lo del respaldo
      // un respaldo viejo sin alguna tabla (p. ej. ml_ejemplos antes de 0.71) la deja como está
      const ts = d ? RESPALDO.filter((t) => Array.isArray(d.tablas[t])) : RESPALDO.filter((t) => !CONFIG.includes(t));
      // con otros ejemplos, las versiones del clasificador de ahora apuntarían a los que no son (respaldo anterior a 2.75): se van también
      const sobran = ts.includes('ml_ejemplos') && !ts.includes('ml_modelos') ? ', ml_modelos' : '';
      await c.query(`truncate ${ts.join(', ')}, ingesta_trabajos${d ? '' : ', archivos_cuenta'}${sobran} restart identity`);
      if (d) for (const t of ts) {
        const xs = Array.isArray(d.tablas[t]) ? d.tablas[t] : [];
        if (xs.length) filas[t] = (await c.query(`insert into ${t} select * from json_populate_recordset(null::${t}, $1)`, [JSON.stringify(xs)])).rowCount;
        // los id seriales siguen después del más alto cargado
        const { rows: [seq] } = await c.query(`select pg_get_serial_sequence($1, 'id') s from information_schema.columns where table_name = $1 and column_name = 'id'`, [t]);
        if (seq?.s) await c.query(`select setval($1, coalesce((select max(id) from ${t}), 0) + 1, false)`, [seq.s]);
      }
    }, own); // truncate: con el usuario dueño
    // el respaldo pudo traer otras metas (o ninguna): las de memoria siguen a la base
    const { rows: [mt] } = await db.query(`select valor from ajustes where clave = 'metas'`); Object.assign(METAS, { fpy: 95, min: 10, wip: 0 }, mt?.valor);
    console.log(`${b.accion} por ${me.usuario}:`, filas);
    return json(res, 200, { filas });
  }
  // limpieza por tabla: solo tablas de datos (la configuración se queda); cascade por los adjuntos de comentarios
  if (b.accion === 'vaciarTablas') {
    const tablas = Array.isArray(b.tablas) ? b.tablas.filter((t) => [...RESPALDO, ...APARTE].includes(t) && !CONFIG.includes(t)) : [];
    if (!tablas.length || tablas.length !== b.tablas.length) return json(res, 400, { error: 'Tablas inválidas' });
    const antes = Number((await db.query('select pg_database_size(current_database()) b')).rows[0].b);
    await own.query(`truncate ${tablas.join(', ')} restart identity cascade`);
    console.log(`Vaciado de tablas por ${me.usuario}:`, tablas.join(', '));
    return json(res, 200, { tablas, antes });
  }
  // compactar: reescribe las tablas para devolver el espacio de lo borrado (borrar solo lo marca como libre)
  if (b.accion === 'compactar') {
    const tam = async () => Number((await db.query('select pg_database_size(current_database()) b')).rows[0].b), antes = await tam();
    for (const t of [...RESPALDO, ...APARTE]) await own.query(`vacuum (full, analyze) ${t}`); // fuera de transacción; bloquea cada tabla unos segundos
    return json(res, 200, { antes, despues: await tam() });
  }
  // vaciado completo: deja el último corte WIP de cada usuario (y su HxH) y todo el resumen de Yield
  if (b.accion === 'vaciar') {
    const r = await tx(async (c) => {
      const n = async (q) => (await c.query(q)).rowCount;
      const borrado = {
        cortes: await n(`delete from wip_cortes c where exists (select 1 from wip_cortes x where x.dueno = c.dueno and (x.corte > c.corte or (x.corte = c.corte and x.id > c.id)))`),
        hxh: await n(`delete from wip_hxh h where h.corte < coalesce((select max(corte) from wip_cortes c where c.dueno = h.dueno), '9999')`),
        respaldos: await n('delete from yield_respaldos where vence < now()'),
        adjuntos: await n(`delete from comentario_archivos where creado < now() - interval '90 days'`),
      };
      await c.query(`update avisos set cerrado = now() where tipo = 'vaciado' and cerrado is null`);
      return borrado;
    });
    console.log(`Vaciado por ${me.usuario}:`, r);
    return json(res, 200, r);
  }
  if (b.accion === 'retener' && Number.isInteger(b.dias) && b.dias >= 30) {
    const r = await db.query(`delete from yield_cargas where guardado_en < now() - make_interval(days => $1)`, [b.dias]);
    // HxH: lo mismo para los movimientos del WIP (el corte es texto «AAAA-MM-DD HH:MM»)
    await db.query(`delete from wip_hxh where corte < to_char(now() - make_interval(days => $1), 'YYYY-MM-DD')`, [b.dias]);
    return json(res, 200, { borradas: r.rowCount });
  }
  return json(res, 400, { error: 'Acción o datos inválidos (la retención mínima es de 30 días)' });
}

/** Diagnóstico sin secretos: ¿hay base y cómo está la cuenta principal? (abrir /api/salud en el navegador) */
export async function health(res) {
  if (!db) return json(res, 200, { servidor: true, base: false, aviso: 'Falta DATABASE_URL en Render' });
  try {
    await ready;
    const { rows: [u] } = PRINCIPAL ? await db.query('select activo, admin from usuarios where usuario = $1', [PRINCIPAL]) : { rows: [] };
    const principal = !PRINCIPAL ? 'falta ADMIN_USER' : !u ? 'no existe' : u.activo && u.admin ? 'activa' : 'pendiente';
    return json(res, 200, { servidor: true, base: true, principal, sesionesFijas: !!process.env.SESSION_SECRET });
  } catch (e) {
    return json(res, 200, { servidor: true, base: false, aviso: avisoBase(e) });
  }
}

// 42501 al preparar la base: DATABASE_URL es un usuario limitado y falta MIGRATION_URL (o no es el dueño de las tablas)
export const avisoBase = (e) => (e.code === '42501' ? 'Sin permiso para preparar las tablas: falta MIGRATION_URL (el usuario dueño) en Render, o regresa DATABASE_URL al dueño' : `No se pudo conectar a la base: ${e.code ?? 'error'}`);
