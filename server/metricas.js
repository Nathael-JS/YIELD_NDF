// Fase 4 (2.73): métricas calculadas en el servidor con las mismas fórmulas del navegador (src/lib/metricas.ts), desde lo guardado en la base.
import { db } from './base.js';
import { body, DAY, json, parametros, VE, visibles } from './comun.js';
import { validateParametros } from './validate.js';
import { movimientosHora } from './wip.js';

// Node quita los tipos al cargarlo (22.18, o --experimental-strip-types). Se carga al pedirlo: con un Node más viejo falla esto, no el servidor
const lib = () => import('../src/lib/metricas.ts');
/** Área que pide cada métrica: la revisa api() con el mismo nombre que se atiende aquí (todo lo que sigue a /metrics/). */
export const AREA_METRICA = { __proto__: null, yield: 'yield', ndf: 'yield', wip: 'wip', hxh: 'wip', pareto: 'fallas' };
const VENTANAS = ['T1', 'T2', '8', '12', '24'];

/** Yield guardado. Varios dueños con el mismo día × modelo × estación (el mismo TCQS cargado por dos): vale la carga más reciente, no la suma.
 * `archivo`: solo las filas que siguen siendo de ese archivo. */
export const leerResumen = async (desde, hasta, ve, archivo = null) => (await db.query(`select fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, ordenes from (
  select distinct on (fecha, modelo, estacion) to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas, primer_pase, primera_falla, segundo_pase, coalesce(ordenes, '') ordenes, archivo
  from yield_resumen where fecha between $1 and $2 and ${VE(3)} order by fecha, modelo, estacion, guardado_en desc) x where $4::text is null or archivo = $4 order by fecha, modelo, estacion`, [desde, hasta, ve, archivo])).rows;

/** Fallas del QC sin repetir y las entradas de sus estaciones en el TCQS guardado (el mismo cargado por dos: la carga más reciente). */
export async function leerQc(ve, desde = '0001-01-01', hasta = '9999-12-30', archivo = null) {
  const { rows: filas } = await db.query(`select * from (select distinct on (serial, prueba, codigo, refdes, pn, rc) to_char(prueba, 'YYYY-MM-DD HH24:MI:SS') prueba, serial, modelo, mo,
    estacion, tester, linea, codigo, descripcion, rc, rc_desc "rcDesc", refdes, pn, coalesce(to_char(reparada, 'YYYY-MM-DD HH24:MI:SS'), '') reparada, archivo, dueno
    from reparaciones where ${VE(1)} and prueba >= $2::date and prueba < $3::date + 1 order by serial, prueba, codigo, refdes, pn, rc, subida desc) x where $4::text is null or archivo = $4 order by prueba`, [ve, desde, hasta, archivo]);
  const { rows: entradas } = await db.query(`select distinct on (fecha, modelo, estacion) to_char(fecha, 'YYYY-MM-DD') fecha, modelo, estacion, entradas from yield_resumen
    where ${VE(1)} and fecha between $2 and $3 and estacion in (select distinct estacion from reparaciones where ${VE(1)}) order by fecha, modelo, estacion, guardado_en desc`, [ve, desde, hasta]);
  return { filas, entradas };
}

/** GET /api/v1/metrics/{yield,ndf,wip,hxh,pareto}. Yield, NDF y Pareto: ?desde=&hasta=&archivo= (sin fechas ni archivo, los últimos
 * `ventana_dias` con datos). WIP y HxH: ?id= o ?archivo=&corte= (sin ellos, el último corte de la cuenta) y ?ventana= (T1, T2, 8, 12, 24). */
export async function metricas(req, res, me, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
  const cual = url.pathname.slice('/api/v1/metrics/'.length), p = (k) => url.searchParams.get(k), ve = await visibles(me), par = await parametros();
  if (!Object.hasOwn(AREA_METRICA, cual)) return json(res, 404, { error: 'No encontrado' });
  let m;
  try { m = await lib(); } catch (e) { console.error(e); return json(res, 503, { error: 'Las métricas del servidor necesitan Node 22.18 o más nuevo' }); }

  if (cual === 'wip' || cual === 'hxh') {
    const id = Number(p('id') ?? 0), ventana = p('ventana') ?? undefined;
    if (!Number.isInteger(id) || id < 0 || id > 2147483647 || (ventana && !VENTANAS.includes(ventana))) return json(res, 400, { error: 'Corte o ventana inválidos' });
    const { rows: [c] } = await db.query(`select id, archivo, dueno, corte, terminadas, resumen${cual === 'hxh' ? ', detalle, fin' : ''} from wip_cortes where ${VE(1)}
      and case when $2 > 0 then id = $2 else dueno = $3 and ($4::text is null or archivo = $4) and ($5::text is null or left(corte, 16) = $5) end order by corte desc, id desc limit 1`, [ve, id, me.usuario, p('archivo'), p('corte')]);
    if (!c) return json(res, 404, { error: 'Corte no encontrado' });
    const de = { id: c.id, archivo: c.archivo, dueno: c.dueno, corte: c.corte };
    if (cual === 'wip') return json(res, 200, { ...de, ...m.metWip(c.resumen, c.terminadas) });
    const { cols } = m.horasDe(c.corte, ventana), movs = await movimientosHora(cols[0], cols.at(-1), ve, c.dueno, c.corte), ps = [...c.detalle, ...c.fin];
    const { rows } = await db.query('select distinct left(corte, 13) h from wip_cortes where dueno = $1 and left(corte, 13) between $2 and $3', [c.dueno, cols[0], cols.at(-1)]);
    const h = m.metHxh(c.corte, ventana, movs, ps, new Set(rows.map((r) => r.h)));
    // un corte viejo pierde sus piezas (queda el resumen): sin avance entre cortes no hay de dónde sacar el HxH, y 0 sería mentira
    if (h.deWip && !ps.length) return json(res, 404, { error: 'Ese corte ya no tiene sus piezas ni movimientos' });
    return json(res, 200, { ...de, ...h });
  }

  const archivo = p('archivo');
  let desde = p('desde'), hasta = p('hasta');
  if ([desde, hasta].some((x) => x !== null && !(DAY.test(x) && !Number.isNaN(Date.parse(x))))) return json(res, 400, { error: 'Fechas inválidas (AAAA-MM-DD)' });
  if (!archivo && !desde) {
    const { rows: [u] } = await db.query(`select to_char(coalesce($2::date, max(${cual === 'pareto' ? 'prueba' : 'fecha'})), 'YYYY-MM-DD') hasta, to_char(coalesce($2::date, max(${cual === 'pareto' ? 'prueba' : 'fecha'}))::date - $3::int, 'YYYY-MM-DD') desde
      from ${cual === 'pareto' ? 'reparaciones' : 'yield_resumen'} where ${VE(1)}`, [ve, hasta, par.ventana_dias - 1]);
    ({ desde, hasta } = u);
  }
  desde ??= '0001-01-01'; hasta ??= '9999-12-30';
  const de = { desde, hasta, archivo, parametros: par };
  if (cual === 'pareto') { const { filas, entradas } = await leerQc(ve, desde, hasta, archivo); return json(res, 200, { ...de, ...m.metPareto(filas, entradas, par.umbral_pareto) }); }
  const rs = m.deBase(await leerResumen(desde, hasta, ve, archivo));
  return json(res, 200, { ...de, ...(cual === 'ndf' ? m.metNdf(rs) : m.metYield(rs, par.peso_ndf)) });
}

/** Parámetros de análisis: todos los leen, un administrador los cambia. Van en `ajustes`, como las metas. */
export async function parametrosApi(req, res, me) {
  if (req.method === 'GET') return json(res, 200, await parametros());
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador cambia los parámetros' });
  const v = validateParametros(await body(req));
  if (v.error) return json(res, 400, v);
  await db.query(`insert into ajustes (clave, valor, usuario) values ('parametros', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`, [v, me.usuario]);
  return json(res, 200, v);
}
