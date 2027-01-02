// Área Yield (2.89, antes en index.js): guardar y leer el resumen del TCQS, su historial, los respaldos de 7 días, los modelos del proyecto y los comentarios de las gráficas.
import { db, purge, tx } from './base.js';
import { body, DAY, json, VE, visibles } from './comun.js';
import { leerResumen } from './metricas.js';
import { validate } from './validate.js';

/** Guarda una carga ya validada: resumen (upsert) + registro en el historial, en una transacción. Devuelve filas guardadas. */
async function store(v, dueno) {
  const col = (k) => v.filas.map((f) => f[k]);
  const sum = (k) => v.filas.reduce((t, f) => t + f[k], 0);
  const dias = col('fecha').sort();
  return tx(async (c) => {
    // registro de la carga para el historial por sesión (primero: sus filas del resumen llevan su id)
    const { rows: [carga] } = await c.query(`insert into yield_cargas (sesion, usuario, archivo, filas, entradas, primer_pase, primera_falla, segundo_pase, desde, hasta, congruencia, dueno)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning id`,
      [v.sesion, v.usuario, v.archivo, v.filas.length, sum('entradas'), sum('primer_pase'), sum('primera_falla'), sum('segundo_pase'), dias[0], dias.at(-1), v.congruencia, dueno]);
    // la carga más reciente de un mismo día × modelo × estación reemplaza a la anterior
    const r = await c.query(`insert into yield_resumen (fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes, archivo, carga, dueno)
      select f, m, e, i, p, ff, sp, o, $9, $10, $11 from unnest($1::date[], $2::text[], $3::text[], $4::int[], $5::int[], $6::int[], $7::int[], $8::text[]) as t(f, m, e, i, p, ff, sp, o)
      on conflict (dueno, fecha, modelo, estacion) do update set entradas = excluded.entradas, primer_pase = excluded.primer_pase,
        primera_falla = excluded.primera_falla, segundo_pase = excluded.segundo_pase, ordenes = excluded.ordenes, archivo = excluded.archivo, carga = excluded.carga, guardado_en = now()`,
      [col('fecha'), col('modelo'), col('estacion'), col('entradas'), col('primer_pase'), col('primera_falla'), col('segundo_pase'), v.filas.map((f) => f.ordenes ?? null), v.archivo, carga.id, dueno]);
    // en el registro del servidor solo si algo no cuadra (2da falla no cuenta: los retests de otro día la descuadran)
    const mal = Object.entries(v.congruencia?.campos ?? {}).filter(([k, c]) => k !== 'segunda_falla' && c.mal).map(([k, c]) => `${k} ${c.mal}`);
    if (mal.length) console.log(`Congruencia ${v.archivo}: no cuadran ${mal.join(', ')} filas`);
    return r.rowCount;
  });
}

/** La carga `id` con las filas del resumen que siguen siendo suyas (no las pisó otra carga): lo que va en un respaldo.
 * Filas guardadas antes de la columna `carga`: las de su rango y su archivo. */
async function snapshot(id) {
  const { rows: [carga] } = await db.query(`select id, archivo, usuario, dueno, to_char(desde, 'YYYY-MM-DD') desde, to_char(hasta, 'YYYY-MM-DD') hasta, guardado_en, congruencia
    from yield_cargas where id = $1`, [id]);
  if (!carga) return null;
  const { rows: filas } = await db.query(`select to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes
    from yield_resumen where (carga = $1 or (carga is null and fecha between $2 and $3 and archivo = $4)) order by fecha, modelo, estacion`, [carga.id, carga.desde, carga.hasta, carga.archivo]);
  return { tipo: 'yield-respaldo', v: 1, carga, filas: filas.map(({ ordenes, ...f }) => (ordenes ? { ...f, ordenes } : f)) };
}

const MAX_RESPALDOS = 20;

/** Respaldos del historial. Vencen a los 7 días (se purgan en cada consulta). Borrar una carga: solo administradores. */
export async function backups(req, res, me, url) {
  await purge();
  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('id'));
    if (id) {
      const { rows: [r] } = await db.query('select datos from yield_respaldos where id = $1 and ($2 or usuario = $3)', [id, me.admin, me.usuario]);
      return r ? json(res, 200, r.datos) : json(res, 404, { error: 'El respaldo ya no existe (vencen a los 7 días)' });
    }
    const { rows } = await db.query(`select id, motivo, usuario, creado, vence, datos->'carga'->>'archivo' archivo, datos->'carga'->>'desde' desde,
      datos->'carga'->>'hasta' hasta, jsonb_array_length(datos->'filas') filas from yield_respaldos where $1 or usuario = $2 order by creado desc`, [me.admin, me.usuario]);
    return json(res, 200, { respaldos: rows });
  }
  const b = await body(req);
  const restore = async (d) => {
    const v = validate({ archivo: d?.carga?.archivo, filas: d?.filas, congruencia: d?.carga?.congruencia, sesion: me.sid, usuario: me.nombre });
    if (v.error) return json(res, 400, { error: `Respaldo inválido: ${v.error}` });
    return json(res, 200, { guardadas: await store(v, me.usuario) });
  };
  if (b.accion === 'cargar') return restore(b.datos); // un respaldo descargado antes
  if (b.accion === 'restaurar' && Number.isInteger(b.id)) {
    const { rows: [r] } = await db.query('select datos from yield_respaldos where id = $1 and ($2 or usuario = $3)', [b.id, me.admin, me.usuario]);
    return r ? restore(r.datos) : json(res, 404, { error: 'El respaldo ya no existe' });
  }
  if ((b.accion === 'crear' || b.accion === 'borrar') && Number.isInteger(b.carga)) {
    if (b.accion === 'borrar' && !me.admin) return json(res, 403, { error: 'Solo un administrador borra registros del historial' });
    // tope para no llenar la base (la cuenta demo es pública): los automáticos de un borrado no cuentan
    const { rows: [{ n }] } = await db.query(`select count(*)::int n from yield_respaldos where usuario = $1 and motivo = 'manual'`, [me.usuario]);
    if (b.accion === 'crear' && n >= MAX_RESPALDOS) return json(res, 429, { error: `Tienes ${MAX_RESPALDOS} respaldos manuales; se liberan al vencer (7 días).` });
    const d = await snapshot(b.carga), vis = await visibles(me);
    if (!d || (vis && !vis.includes(d.carga.dueno))) return json(res, 404, { error: 'Esa carga ya no existe' });
    const guardado = await tx(async (c) => {
      // al borrar, primero el respaldo automático: si algo falla no se pierde nada
      const { rows: [r] } = await c.query('insert into yield_respaldos (motivo, usuario, datos) values ($1, $2, $3) returning id, vence', [b.accion === 'borrar' ? 'borrado' : 'manual', me.usuario, d]);
      if (b.accion === 'borrar') {
        await c.query('delete from yield_resumen where (carga = $1 or (carga is null and fecha between $2 and $3 and archivo = $4))', [b.carga, d.carga.desde, d.carga.hasta, d.carga.archivo]);
        await c.query('delete from yield_cargas where id = $1', [b.carga]);
      }
      return r;
    });
    return json(res, 200, guardado);
  }
  return json(res, 400, { error: 'Acción inválida' });
}

const MODEL = /^(?:\d{3}-[0-9A-Z]{5}-[0-9A-Z]{4}-[0-9A-Z]{3}|[A-Z]{2}\d{6})$/; // mismo formato que modelsFrom (src/lib/tcqs.ts)

/** Modelos de Juliet: todos los leen; solo un administrador reemplaza la lista (sube el Excel del BOM). */
export async function models(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query('select modelo, archivo, usuario, guardado_en from yield_modelos order by modelo');
    return json(res, 200, { modelos: rows.map((r) => r.modelo), archivo: rows[0]?.archivo ?? null, usuario: rows[0]?.usuario ?? null, guardado_en: rows[0]?.guardado_en ?? null });
  }
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador cambia los modelos' });
  const b = await body(req), list = b.modelos;
  if (typeof b.archivo !== 'string' || !b.archivo || b.archivo.length > 200 || !Array.isArray(list) || !list.length || list.length > 5000 || !list.every((m) => typeof m === 'string' && MODEL.test(m)))
    return json(res, 400, { error: 'Lista de modelos inválida' });
  // se reemplaza completa: la lista vieja no se mezcla con la del BOM nuevo
  await tx(async (c) => {
    await c.query('delete from yield_modelos');
    await c.query('insert into yield_modelos (modelo, archivo, usuario) select distinct unnest($1::text[]), $2, $3', [list, b.archivo, me.usuario]);
  });
  return json(res, 200, { guardados: new Set(list).size });
}

/** Comentarios de una gráfica: todos leen y escriben; cada uno firma con su usuario (lo pone el servidor). */
export async function comments(req, res, me, url) {
  if (req.method === 'GET') {
    const g = url.searchParams.get('grafica') ?? '';
    if (!g || g.length > 200) return json(res, 400, { error: 'Falta la gráfica' });
    const { rows } = await db.query('select id, usuario, texto, creado from yield_comentarios where grafica = $1 order by creado desc limit 100', [g]);
    return json(res, 200, { comentarios: rows });
  }
  const b = await body(req), texto = typeof b.texto === 'string' ? b.texto.trim() : '';
  if (typeof b.grafica !== 'string' || !b.grafica || b.grafica.length > 200 || !texto || texto.length > 2000) return json(res, 400, { error: 'Comentario vacío o demasiado largo (máx. 2000)' });
  const { rows: [c] } = await db.query('insert into yield_comentarios (grafica, usuario, texto) values ($1, $2, $3) returning id, usuario, texto, creado', [b.grafica, me.usuario, texto]);
  return json(res, 200, c);
}

/** Historial de cargas de Yield: las últimas 200 de las cuentas que ve. */
export async function cargas(res, s) {
  const { rows } = await db.query(`select id, sesion, usuario, archivo, filas, entradas, primer_pase, primera_falla, segundo_pase,
    to_char(desde, 'YYYY-MM-DD') desde, to_char(hasta, 'YYYY-MM-DD') hasta, guardado_en, congruencia, dueno from yield_cargas where ${VE(1)} order by guardado_en desc limit 200`, [await visibles(s)]);
  return json(res, 200, { cargas: rows });
}

/** Yield por día × modelo × estación: GET ?desde=&hasta= (opcionales: las de una carga del historial) · POST una carga. */
export async function resumen(req, res, s, url) {
  if (req.method === 'GET') {
    const desde = url.searchParams.get('desde') ?? '0001-01-01', hasta = url.searchParams.get('hasta') ?? '9999-12-31';
    if (!DAY.test(desde) || !DAY.test(hasta)) return json(res, 400, { error: 'Fechas inválidas' });
    return json(res, 200, { filas: await leerResumen(desde, hasta, await visibles(s)) });
  }
  if (req.method === 'POST') {
    const v = validate({ ...(await body(req)), sesion: s.sid, usuario: s.nombre }); // quién y en qué sesión lo pone el servidor
    if (v.error) return json(res, 400, { error: v.error });
    return json(res, 200, { guardadas: await store(v, s.usuario) });
  }
  return json(res, 405, { error: 'Método no permitido' });
}
