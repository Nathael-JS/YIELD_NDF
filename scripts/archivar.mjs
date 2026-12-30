// Archiva la historia por serial (docs/ARCHIVADO.md): npm run archivar -- 180 (simulacro, no mueve nada) y después npm run archivar -- aplicar
import { pathToFileURL } from 'node:url';
import pg from 'pg';

// seriales completos cuyo último evento es de antes de `hasta`, salvo los que siguen en el WIP de su cuenta (llevan mucho parados):
// en cualquier corte con piezas de los 7 días anteriores al último, porque el último puede ser de una sola orden
const VIEJOS = `with vigentes as (select distinct c.dueno, p->>'serial' serial from (select w.dueno, w.detalle || w.fin piezas from wip_cortes w
    join (select dueno, max(corte)::timestamp ultimo from wip_cortes group by 1) u on u.dueno = w.dueno and w.corte::timestamp >= u.ultimo - interval '7 days') c, jsonb_array_elements(c.piezas) p),
  viejos as (select dueno, serial from eventos_serial group by 1, 2 having max(hora) < $1::timestamp except select dueno, serial from vigentes)`;
const COLUMNAS = 'dueno, fuente, archivos, serial, modelo, orden, etapa, tipo, hora, previa, contra, veces';

/** `dias` simula; sin él aplica el último simulacro. Todo en una transacción: si los conteos no cuadran, no se mueve nada. */
export async function archivar(c, dias, sandbox = process.env.APP_ENV === 'sandbox') {
  if (dias !== undefined && (!Number.isInteger(dias) || dias < 30 || dias > 3650)) throw new Error('Los días van de 30 a 3650');
  if (dias === undefined && sandbox) throw new Error('APP_ENV=sandbox: en un servidor de pruebas solo se simula');
  const simulacro = dias !== undefined, n = async (q, v) => (await c.query(q, v)).rows[0].n;
  await c.query('begin');
  try {
    await c.query('lock table eventos_serial in share row exclusive mode'); // las cargas esperan: los conteos no cambian a la mitad
    let hasta;
    if (!simulacro) {
      const { rows: [s] } = await c.query(`select *, hasta::text, creada > now() - interval '1 day' reciente from archivado_corridas order by id desc limit 1`);
      if (!s?.simulacro || !s.reciente) throw new Error('Primero haz un simulacro (vale 24 horas y para una sola vez): npm run archivar -- 180');
      ({ dias, hasta } = s);
      const ahora = await n(`${VIEJOS} select count(*)::int n from eventos_serial join viejos using (dueno, serial)`, [hasta]);
      if (ahora !== s.archivadas) throw new Error(`Cambió desde el simulacro: eran ${s.archivadas} eventos y ahora son ${ahora}. Haz otro.`);
    } else ({ rows: [{ hasta }] } = await c.query(`select date_trunc('day', now() at time zone 'America/Mexico_City' - make_interval(days => $1))::text hasta`, [dias]));
    const antes = await n('select count(*)::int n from eventos_serial');
    // el simulacro hace lo mismo y lo deshace: lo que cuenta es lo que va a pasar
    await c.query('savepoint mover');
    const copiadas = (await c.query(`${VIEJOS} insert into eventos_serial_historico as h (${COLUMNAS}) select ${COLUMNAS} from eventos_serial join viejos using (dueno, serial)
      on conflict (dueno, fuente, serial, etapa, tipo, hora) do update set archivos = excluded.archivos, modelo = excluded.modelo, orden = excluded.orden, previa = excluded.previa, contra = excluded.contra, veces = excluded.veces, archivado = now()`, [hasta])).rowCount;
    const borradas = (await c.query(`${VIEJOS} delete from eventos_serial e using viejos v where e.dueno = v.dueno and e.serial = v.serial`, [hasta])).rowCount;
    const despues = await n('select count(*)::int n from eventos_serial'), historico = await n('select count(*)::int n from eventos_serial_historico');
    if (copiadas !== borradas || antes - borradas !== despues) throw new Error(`Los conteos no cuadran (antes ${antes}, copiadas ${copiadas}, borradas ${borradas}, después ${despues}): no se movió nada`);
    if (simulacro) await c.query('rollback to savepoint mover');
    const r = { simulacro, dias, hasta, antes, archivadas: copiadas, despues, historico };
    await c.query('insert into archivado_corridas (simulacro, dias, hasta, antes, archivadas, despues, historico) values ($1, $2, $3, $4, $5, $6, $7)', Object.values(r));
    await c.query('commit');
    return r;
  } catch (e) { await c.query('rollback'); throw e; }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [que] = process.argv.slice(2), url = process.env.MIGRATION_URL || process.env.DATABASE_URL;
  if (!url || !(que === 'aplicar' || /^\d+$/.test(que ?? ''))) { console.error(url ? 'Uso: npm run archivar -- 180 (simulacro) · npm run archivar -- aplicar' : 'Falta DATABASE_URL'); process.exit(1); }
  const c = new pg.Client(url);
  try {
    await c.connect();
    const r = await archivar(c, que === 'aplicar' ? undefined : Number(que));
    console.log(`${r.simulacro ? 'SIMULACRO, no se movió nada' : 'ARCHIVADO'} · seriales sin movimiento desde ${r.hasta.slice(0, 10)} (${r.dias} días)`);
    console.log(`Eventos activos: ${r.antes} → ${r.despues} · al histórico: ${r.archivadas} · histórico: ${r.historico}`);
    if (r.simulacro) console.log('Si está bien, respalda la base y corre: npm run archivar -- aplicar');
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { await c.end(); }
}
