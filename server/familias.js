// Lo que el servidor sabe de los archivos (2.89, antes en index.js): los ejemplos para reconocerlos y los nombres de sus columnas.
import { db, tx } from './base.js';
import { body, json } from './comun.js';
import { reentrenarSolo, versionMl } from './ml.js';
import { validateFamilia } from './validate.js';

/** ML (experimental): los ejemplos con los que el navegador entrena (cualquiera con acceso los lee y agrega; el administrador borra).
 * Solo rasgos (`h:palabra`, `f:forma`), nunca valores; tope de 5000 ejemplos. */
const ML_TIPOS = ['TCQS', 'FALLAS', 'WIP', 'QM', 'DFAN', 'WIPMO', 'BOM', 'QC', 'VINCULOS', 'SUBTOTAL'];

export async function mlEjemplos(req, res, me) {
  if (req.method === 'GET') {
    const { rows } = await db.query(`select id, tipo, rasgos, creado${me.admin ? ', usuario' : ''} from ml_ejemplos order by id desc limit 5000`); // quién lo enseñó: solo el administrador
    return json(res, 200, { ejemplos: rows, version: await versionMl() });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req);
  if (b.accion === 'borrar') {
    if (!me.admin) return json(res, 403, { error: 'Solo un administrador borra ejemplos' });
    await db.query('delete from ml_ejemplos where id = $1', [Number(b.id) || 0]);
    return json(res, 200, {});
  }
  const rs = Array.isArray(b.rasgos) ? b.rasgos : [];
  if (!ML_TIPOS.includes(b.tipo) || !rs.length || rs.length > 300 || !rs.every((x) => typeof x === 'string' && /^[hf]:[^\s]{1,40}$/.test(x)))
    return json(res, 400, { error: 'Ejemplo inválido' });
  // el asistente aprende de las cargas correctas de cualquier cuenta; enseñar a mano (confirmar o corregir) es del administrador
  const auto = b.auto === true;
  if (!auto && !me.admin) return json(res, 403, { error: 'Solo un administrador enseña a mano' });
  // de una carga basta con que sus columnas ya se conozcan: la forma de los datos cambia cada día y llenaría la tabla
  const conocido = auto ? rs.filter((x) => x.startsWith('h:')) : rs;
  // el mismo archivo confirmado otra vez (mismo tipo, mismos rasgos en cualquier orden) no se guarda: pesaría de más en el modelo
  const { rows: igual } = await db.query('select 1 from ml_ejemplos where tipo = $1 and rasgos @> $2::text[] and ($3 or rasgos <@ $2::text[]) limit 1', [b.tipo, conocido, auto]);
  if (igual.length) return json(res, 200, { repetido: true });
  const { rows: [{ n }] } = await db.query('select count(*)::int n from ml_ejemplos');
  if (n >= 5000) return json(res, 400, { error: 'Ya hay 5000 ejemplos: un administrador debe borrar algunos' });
  await db.query('insert into ml_ejemplos (tipo, rasgos, usuario) values ($1, $2, $3)', [b.tipo, rs, me.usuario]);
  reentrenarSolo().catch((e) => console.error(e)); // sin esperar: la carga ya terminó
  return json(res, 201, {});
}

/** Catálogo de familias de archivo (2.69): nombres de columnas, nunca datos. Lo leen todos; solo un administrador confirma, cambia o borra. */
export async function familias(req, res, me) {
  if (req.method === 'GET') return json(res, 200, { familias: (await db.query('select clave, nombre, area, es_wip_madre, es_pesada, columnas from familias_archivo order by nombre')).rows });
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo un administrador confirma las columnas de un archivo' });
  const b = await body(req);
  if (b.accion === 'borrar') {
    // de un reporte que la app ya lee solo se olvidan sus nombres (la fila dice cuál es el WIP madre)
    const clave = String(b.clave);
    if (clave.startsWith('X_')) await tx(async (c) => { for (const q of ['familias_archivo where clave', 'eventos_serial where fuente', 'eventos_serial_historico where fuente']) await c.query(`delete from ${q} = $1`, [clave]); });
    else await db.query(`update familias_archivo set columnas = '[]' where clave = $1`, [clave]);
    return json(res, 200, {});
  }
  const v = validateFamilia(b, ML_TIPOS);
  if (v.error) return json(res, 400, { error: v.error });
  await db.query(`insert into familias_archivo (clave, nombre, area, es_pesada, columnas, usuario) values ($1, $2, $3, $4, $5, $6)
    on conflict (clave) do update set nombre = excluded.nombre, area = excluded.area, es_pesada = excluded.es_pesada, columnas = excluded.columnas, usuario = excluded.usuario, guardada = now()`,
    [v.clave, v.nombre, v.area, v.es_pesada, JSON.stringify(v.columnas), me.usuario]);
  return json(res, 200, {});
}
