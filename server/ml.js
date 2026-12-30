// Fase 6 (2.75): versiones del clasificador de archivos. Una versión es la lista de ejemplos con los que aprende (`ml_ejemplos`): el modelo sale
// solo de ellos, así que no se guarda nada más. Sin ninguna en uso, todo ejemplo cuenta al instante, como antes. La que está en uso: `ajustes`, clave `ml_modelo`.
import { db } from './base.js';
import { body, json } from './comun.js';

const lib = () => import('../src/lib/ml.ts'); // se carga al pedirlo, como en metricas.js: un Node más viejo no tumba el servidor
export const versionMl = async () => (await db.query(`select id, ids from ml_modelos where id = (select (valor #>> '{}')::int from ajustes where clave = 'ml_modelo')`)).rows[0];
const usar = (id, usuario) => db.query(`insert into ajustes (clave, valor, usuario) values ('ml_modelo', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`, [JSON.stringify(id), usuario]);

/** Una versión nueva con todos los ejemplos; entra solo si ninguna familia se reconoce menos que con la que está en uso. */
async function reentrenar(usuario) {
  let m;
  const v = await versionMl();
  try { m = await lib(); } catch (e) { console.error(e); return { status: 503, error: 'Reentrenar necesita Node 22.18 o más nuevo' }; }
  const { rows: ejemplos } = await db.query('select id, tipo, rasgos from ml_ejemplos order by id'), ids = ejemplos.map((e) => e.id), en = new Set(v?.ids);
  if (v && ids.join() === v.ids.filter((x) => ids.includes(x)).join()) return { status: 409, error: 'No hay ejemplos nuevos desde la versión en uso' };
  const nueva = m.evaluar(ejemplos), antes = v && m.evaluar(ejemplos, ejemplos.filter((e) => en.has(e.id)));
  if (!nueva.filas.length) return { status: 409, error: 'Hacen falta al menos 2 ejemplos del mismo reporte para medirlo' };
  // por familia y no en total: ocho WIP confirmados como QC se dan la razón entre sí y suben el total mientras el WIP deja de reconocerse
  const familias = m.porFamilia(nueva.filas), previas = antes ? m.porFamilia(antes.filas) : [], bajan = familias.filter((f) => previas.some((x) => x.tipo === f.tipo && x.cobertura > f.cobertura)).map((f) => f.tipo), entro = !bajan.length;
  const metricas = { probados: nueva.filas.length, aciertos: nueva.aciertos, antes: antes ? antes.aciertos : null, contra: v?.id ?? null, familias, bajan };
  // los mismos ejemplos son la misma versión: se vuelve a medir, no se repite
  const p = [ids, metricas, entro, usuario], { rows: [ya] } = await db.query('update ml_modelos set metricas = $2, entro = $3, usuario = $4, creado = now() where ids = $1 returning id', p);
  const { id } = ya ?? (await db.query('insert into ml_modelos (ids, metricas, entro, usuario) values ($1, $2, $3, $4) returning id', p)).rows[0];
  if (entro) await usar(id, usuario);
  return { status: 200, id, entro, metricas };
}

const CADA = 5;
/** Tras guardar un ejemplo: con una versión en uso, cada 5 nuevos se reentrena solo. Sin versión no hace falta: cada ejemplo cuenta al instante. */
export async function reentrenarSolo() {
  const v = await versionMl();
  if (!v) return;
  const { rows: [{ n }] } = await db.query('select count(*)::int n from ml_ejemplos where not id = any($1)', [v.ids]);
  if (n && n % CADA === 0) await reentrenar('automático');
}

/** GET /api/v1/ml/modelos: las versiones. POST: `usar`, la que se pone en uso (0: ninguna). POST /api/v1/ml/retrain: una versión nueva con
 * todos los ejemplos (reentrenar). Solo administradores. */
export async function modelosMl(req, res, me, url) {
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  const entrena = url.pathname === '/api/v1/ml/retrain';
  if (req.method === 'GET' && !entrena) {
    const v = await versionMl();
    const { rows } = await db.query('select id, cardinality(ids) ejemplos, metricas, entro, usuario, creado from ml_modelos order by creado desc, id desc limit 50');
    const { rows: [{ n }] } = await db.query('select count(*)::int n from ml_ejemplos where not id = any($1)', [v?.ids ?? []]);
    return json(res, 200, { versiones: rows, enUso: v?.id ?? 0, nuevos: v ? n : 0 });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  if (!entrena) {
    const { usar: id } = await body(req);
    if (id === 0) { await db.query(`delete from ajustes where clave = 'ml_modelo'`); return json(res, 200, {}); }
    if (!Number.isInteger(id) || id < 0 || id > 2147483647 || !(await db.query('select 1 from ml_modelos where id = $1 and entro', [id])).rowCount) return json(res, 400, { error: 'Esa versión no existe o no entró' });
    await usar(id, me.usuario);
    return json(res, 200, {});
  }
  const { status, ...r } = await reentrenar(me.usuario);
  return json(res, status, r);
}
