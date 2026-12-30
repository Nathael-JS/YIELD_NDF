// Fase 5 (2.74): con qué se conecta un archivo antes de cargarlo: cuántos de sus seriales, modelos y órdenes ya están en lo guardado de cada
// reporte, y en cuántos seriales no dicen lo mismo. El archivo no se guarda; un administrador puede guardar el resultado (solo conteos, en `ajustes`).
import { db } from './base.js';
import { body, json, VE, visibles } from './comun.js';
import { validateConexion } from './validate.js';

// MA016491 y SA016491 son el mismo modelo (como en la vista `conflictos`, server/base.js)
const MODELO = (x) => `regexp_replace(upper(trim(${x})), '^MA(?=[0-9]{6}$)', 'SA')`, ORDEN = (x) => `upper(trim(${x}))`;
// el WIP sale del último corte de cada cuenta (hay servidores que no guardan la historia por serial) y de la historia. El TCQS no trae seriales
const SQL = `with f as materialized (select distinct serial, ${MODELO('modelo')} modelo, ${ORDEN('orden')} orden from unnest($1::text[], $2::text[], $3::text[]) t(serial, modelo, orden)),
  g as materialized (select fuente, serial, ${MODELO('modelo')} modelo, ${ORDEN('orden')} orden from (
    select 'WIP' fuente, p->>'serial' serial, p->>'model' modelo, p->>'mo' orden from (select distinct on (dueno) detalle, fin from wip_cortes where ${VE(4)} and jsonb_array_length(detalle) > 0 order by dueno, corte desc, id desc) c, jsonb_array_elements(detalle || fin) p
    union select fuente, serial, modelo, orden from eventos_serial where ${VE(4)}
    union select fuente, serial, modelo, orden from eventos_serial_historico where ${VE(4)}
    union select 'QC', serial, modelo, mo from reparaciones where ${VE(4)}
    union select 'TCQS', '', modelo, unnest(string_to_array(coalesce(nullif(ordenes, ''), ' '), ',')) from yield_resumen where ${VE(4)}) x),
  a as (select g.*, coalesce(k.nombre, g.fuente) nombre, case fuente when 'WIP' then 'wip' when 'QC' then 'fallas' when 'TCQS' then 'yield' else k.area end area from (select fuente, bool_or(serial <> '') con_serial, bool_or(modelo <> '') con_modelo, bool_or(orden <> '') con_orden from g group by 1) g left join familias_archivo k on k.clave = fuente),
  s as (select fuente, count(distinct f.serial)::int n from g join f on f.serial = g.serial where f.serial <> '' group by 1),
  m as (select fuente, count(*)::int n from (select distinct fuente, modelo from g) g join (select distinct modelo from f where modelo <> '') f using (modelo) group by 1),
  o as (select fuente, count(*)::int n from (select distinct fuente, orden from g) g join (select distinct orden from f where orden <> '') f using (orden) group by 1),
  -- un serial no coincide si ninguna de las veces que está guardado dice lo mismo que el archivo
  d as (select fuente, f.serial, f.modelo, f.orden, max(g.modelo) su_modelo, max(g.orden) su_orden, f.modelo <> '' and max(g.modelo) <> '' and not bool_or(g.modelo = f.modelo) dif_modelo, f.orden <> '' and max(g.orden) <> '' and not bool_or(g.orden = f.orden) dif_orden
    from f join g on g.serial = f.serial where f.serial <> '' group by 1, 2, 3, 4),
  e as (select fuente, count(distinct serial) filter (where dif_modelo)::int modelo, count(distinct serial) filter (where dif_orden)::int orden,
    (jsonb_agg(jsonb_build_array(serial, case when dif_modelo then modelo else orden end, case when dif_modelo then su_modelo else su_orden end) order by serial) filter (where dif_modelo or dif_orden)) ejemplos from d group by 1)
select a.fuente clave, a.nombre, a.area, case when con_serial then coalesce(s.n, 0) end seriales, case when con_modelo then coalesce(m.n, 0) end modelos, case when con_orden then coalesce(o.n, 0) end ordenes,
  coalesce(e.modelo, 0) dif_modelo, coalesce(e.orden, 0) dif_orden, coalesce(jsonb_path_query_array(e.ejemplos, '$[0 to 19]'), '[]') ejemplos
from a left join s using (fuente) left join m using (fuente) left join o using (fuente) left join e using (fuente) where a.area = any($5) order by a.fuente`;

// una comparación a la vez: tarda segundos con datos de planta y la base solo tiene 3 conexiones para toda la app
let turno = Promise.resolve();
const enFila = (f) => { const p = turno.then(f); turno = p.catch(() => {}); return p; };

export async function conexiones(req, res, me) {
  if (req.method === 'GET') {
    if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
    return json(res, 200, { guardadas: (await db.query(`select valor || jsonb_build_object('usuario', usuario, 'guardado', guardado) x from ajustes where clave like 'conexion:%' order by guardado desc limit 200`)).rows.map((r) => r.x) });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req, 32 * 1024 * 1024);
  if ((b.guardar || b.accion) && !me.admin) return json(res, 403, { error: 'Solo un administrador guarda o borra reportes de conexión' });
  if (b.accion === 'borrar') { await db.query('delete from ajustes where clave = $1', [`conexion:${b.archivo}`]); return json(res, 200, {}); }
  const v = validateConexion(b);
  if (v.error) return json(res, 400, v);
  const n = (i, f = (x) => x) => new Set(v.filas.map((r) => f(r[i].trim().toUpperCase())).filter(Boolean)).size;
  const ve = await visibles(me), c = await enFila(() => (res.destroyed ? undefined : db.query(SQL, [...[0, 1, 2].map((i) => v.filas.map((r) => r[i])), ve, me.areas])));
  if (!c) return; // ya nadie la espera: cambió de columna o cerró la ventana
  const { rows } = c;
  const r = { archivo: v.archivo, seriales: new Set(v.filas.map((f) => f[0]).filter(Boolean)).size, modelos: n(1, (m) => m.replace(/^MA(?=\d{6}$)/, 'SA')), ordenes: n(2), con: rows };
  if (v.guardar) await db.query(`insert into ajustes (clave, valor, usuario) values ($1, $2, $3) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`,
    [`conexion:${v.archivo}`, { ...r, con: rows.map(({ ejemplos, ...x }) => x) }, me.usuario]); // sin seriales
  return json(res, 200, r);
}
