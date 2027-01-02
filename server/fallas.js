// Área Fallas (2.89, antes en index.js): el QC guardado.
import { db, tx } from './base.js';
import { cambioFallas } from './cambioFallas.js';
import { body, json, VE, visibles } from './comun.js';
import { leerQc } from './metricas.js';
import { validateReparaciones } from './validate.js';

/** Reporte de fallas (2.9): las fallas del QC con su reparación y, para la tasa, las entradas del TCQS guardado (mismo día × modelo × estación).
 * Recargar reemplaza lo de la cuenta en el rango y las estaciones del archivo. shortcut: GET devuelve todo de una vez; si pasa de ~100 mil filas, filtrar por fechas en SQL. */
export async function reparaciones(req, res, s, url) {
  if (req.method === 'GET') {
    const ve = await visibles(s);
    // Historial: por archivo, contado en la base (antes bajaban todas las filas solo para contarlas)
    if (url.searchParams.has('resumen')) {
      const { rows } = await db.query(`select archivo, dueno, count(*)::int filas, count(reparada)::int reparadas, to_char(min(prueba), 'YYYY-MM-DD') desde,
        to_char(max(prueba), 'YYYY-MM-DD') hasta from reparaciones where ${VE(1)} group by archivo, dueno order by max(prueba) desc`, [ve]);
      return json(res, 200, { archivos: rows });
    }
    const { filas, entradas } = await leerQc(ve);
    // el cambio de la última carga de las cuentas visibles (se guarda al subir; clave fallas_cambio:<dueño>)
    const { rows: [ult] } = await db.query(`select valor from ajustes where clave like 'fallas_cambio:%' and ($1::text[] is null or substr(clave, 15) = any($1))
      order by guardado desc limit 1`, [ve]);
    return json(res, 200, { filas, entradas, cambio: ult?.valor ?? null });
  }
  if (req.method === 'POST') {
    const v = validateReparaciones(await body(req, 32 * 1024 * 1024)); // 50 mil filas del QC pasan de 16 MB sin comprimir
    if (v.error) return json(res, 400, v);
    const horas = v.filas.map((f) => f.prueba).sort(), estaciones = [...new Set(v.filas.map((f) => f.estacion))];
    const cambio = await tx(async (c) => {
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`qc:${s.usuario}`]); // el mismo QC dos veces a la vez: en fila
      // lo que había en el rango y las estaciones que se reemplazan: la carga anterior, para «qué cambió»
      const { rows: viejas } = await c.query(`select to_char(prueba, 'YYYY-MM-DD HH24:MI:SS') prueba, serial, codigo, pn, estacion, modelo, reparada is not null reparada
        from reparaciones where dueno = $1 and prueba between $2 and $3 and estacion = any($4)`, [s.usuario, horas[0], horas.at(-1), estaciones]);
      const cambio = { ...cambioFallas(viejas, v.filas), archivo: v.archivo, desde: horas[0].slice(0, 10), hasta: horas.at(-1).slice(0, 10), estaciones, subida: new Date().toISOString(), usuario: s.nombre };
      await c.query(`delete from reparaciones where dueno = $1 and prueba between $2 and $3 and estacion = any($4)`, [s.usuario, horas[0], horas.at(-1), estaciones]);
      await c.query(`insert into reparaciones (dueno, prueba, serial, modelo, mo, estacion, tester, linea, codigo, descripcion, rc, rc_desc, refdes, pn, reparada, archivo, usuario)
        select $1, x.prueba::timestamp, x.serial, x.modelo, x.mo, x.estacion, x.tester, x.linea, x.codigo, x.descripcion, x.rc, x.rc_desc, x.refdes, x.pn, x.reparada::timestamp, $3, $4
        from jsonb_to_recordset($2) x(prueba text, serial text, modelo text, mo text, estacion text, tester text, linea text, codigo text, descripcion text, rc text, rc_desc text,
          refdes text, pn text, reparada text)`, [s.usuario, JSON.stringify(v.filas), v.archivo, s.nombre]);
      await c.query(`insert into ajustes (clave, valor, usuario) values ($1, $2, $3) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`,
        [`fallas_cambio:${s.usuario}`, JSON.stringify(cambio), s.usuario]);
      return cambio;
    });
    return json(res, 200, { filas: v.filas.length, cambio });
  }
  if (req.method === 'DELETE') {
    const archivo = url.searchParams.get('archivo') ?? '', dueno = url.searchParams.get('dueno') ?? '';
    const r = await db.query(`delete from reparaciones where archivo = $1 and dueno = $2 and ($3 or dueno = $4)`, [archivo, dueno, !!s.admin, s.usuario]);
    return json(res, 200, { borradas: r.rowCount });
  }
  return json(res, 405, { error: 'Método no permitido' });
}
