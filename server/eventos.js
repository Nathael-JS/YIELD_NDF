// Historia por serial (2.71): cada entrada, salida o falla con su fuente. Nada se sobrescribe: cuando dos horas no coinciden vale la más
// reciente y la otra se queda para el reporte. Los conflictos los saca la vista `conflictos` (server/base.js); las fallas del QC, de `reparaciones`.
import { db, tx } from './base.js';
import { body, json } from './comun.js';
import { horaReal, validateEventos } from './validate.js';

// APP_ENV=sandbox (Render y Neon, de pruebas): no se escribe la historia
const ESCRIBE = process.env.APP_ENV !== 'sandbox';
const seg = (h) => (h?.length === 16 ? `${h}:00` : h || null); // la misma hora con y sin segundos es el mismo evento
const llave = (e) => [e.serial, e.etapa, e.tipo, e.hora].join('\u0000');

const guardar = (c, dueno, fuente, archivo, evs) => evs.length && c.query(`insert into eventos_serial as e (dueno, fuente, archivo, serial, modelo, orden, etapa, tipo, hora, previa, contra, veces)
  select $1, $2, $3, x.* from jsonb_to_recordset($4) x(serial text, modelo text, orden text, etapa text, tipo text, hora timestamp, previa text, contra timestamp, veces int)
  on conflict (dueno, fuente, serial, etapa, tipo, hora) do update set veces = greatest(e.veces, excluded.veces), contra = coalesce(e.contra, excluded.contra)
  where excluded.veces > e.veces or (e.contra is null and excluded.contra is not null)`, [dueno, fuente, archivo, JSON.stringify(evs)]);

/** Un corte del WIP: dónde está cada pieza y desde cuándo. `v.otras`: empaque y las filas que perdieron contra una más reciente del mismo serial.
 * Una pieza que no se movió da el mismo evento, así que solo se agregan cambios. */
export async function eventosWip(c, dueno, v) {
  if (!ESCRIBE) return;
  const evs = new Map(), gana = new Map();
  const filas = [...v.detalle, ...v.fin].map((p) => [p.serial, p.model, p.mo, p.station, p.at, p.prev]).concat(v.otras).filter((f) => horaReal(f[4]));
  for (const [serial, modelo, orden, etapa, h, previa] of filas) {
    const hora = seg(h), e = { serial, modelo, orden, etapa, tipo: 'entrada', hora, previa, contra: null, veces: 1 }, ya = evs.get(llave(e)), g = gana.get(serial);
    if (ya) { ya.veces++; continue; }
    evs.set(llave(e), e);
    if (!g || g.hora < hora) gana.set(serial, e);
  }
  for (const e of evs.values()) { const g = gana.get(e.serial); if (g !== e) e.contra = g.hora; }
  await guardar(c, dueno, 'WIP', v.archivo, [...evs.values()]);
}

/** Un archivo de una familia nueva (?tipo=X_…). El mismo archivo otra vez reemplaza lo suyo. */
export async function eventos(req, res, me, url) {
  const v = validateEventos(await body(req, 32 * 1024 * 1024)), fuente = url.searchParams.get('tipo');
  if (v.error) return json(res, 400, v);
  if (!ESCRIBE) return json(res, 200, { filas: 0, simulado: true });
  const evs = new Map();
  for (const { entrada, salida, falla, ...f } of v.filas) for (const [tipo, hora, contra] of [['entrada', entrada, ''], ['salida', salida, entrada], ['falla', falla, '']]) {
    const e = { ...f, tipo, hora: seg(hora), previa: '', contra: seg(contra), veces: 1 };
    if (hora && !evs.has(llave(e))) evs.set(llave(e), e);
  }
  await tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [`eventos:${me.usuario}:${fuente}`]);
    await c.query('delete from eventos_serial where dueno = $1 and fuente = $2 and archivo = $3', [me.usuario, fuente, v.archivo]);
    await guardar(c, me.usuario, fuente, v.archivo, [...evs.values()]);
  });
  return json(res, 200, { filas: v.filas.length });
}

/** Qué no cuadra entre los archivos (administrador). `ventana`: hasta cuántos minutos es solo una posible discrepancia. */
export async function reporte(req, res, me, url) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  const ventana = Number(url.searchParams.get('ventana') ?? 5);
  if (!Number.isInteger(ventana) || ventana < 0 || ventana > 1440) return json(res, 400, { error: 'Ventana inválida (0 a 1440 minutos)' });
  const [{ rows }, { rows: fuentes }] = await Promise.all([
    // el mismo conflicto en dos cuentas cuenta una vez; 200 ejemplos de cada tipo, primero los de más diferencia
    db.query(`select tipo, serial, etapa, fuente, valor, wip, minutos, n from (
      select *, count(*) over (partition by tipo)::int n, row_number() over (partition by tipo order by minutos desc, serial, etapa) k from (
        select distinct case when c.tipo = 'tiempo' and minutos <= $1 then 'similar' else c.tipo end tipo, serial, etapa, coalesce(f.nombre, c.fuente) fuente, valor, wip, minutos
        from conflictos c left join familias_archivo f on f.clave = c.fuente) x) y where k <= 200 order by tipo, k`, [ventana]),
    db.query(`with s as (select dueno, fuente, serial from eventos_serial union select dueno, 'QC', serial from reparaciones)
      select s.fuente clave, coalesce(max(f.nombre), s.fuente) nombre, count(distinct s.serial)::int seriales, count(distinct w.serial)::int en_wip
      from s left join s w on w.fuente = 'WIP' and w.dueno = s.dueno and w.serial = s.serial left join familias_archivo f on f.clave = s.fuente group by s.fuente order by 2`),
  ]);
  const tipos = {};
  for (const { tipo, n, ...f } of rows) (tipos[tipo] ??= { n, filas: [] }).filas.push(f);
  return json(res, 200, { ventana, escribe: ESCRIBE, tipos, fuentes });
}
