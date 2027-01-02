// Área WIP: /api/wip/ (rutas, flujo, HxH por día, subensambles, vínculos, total y cortes).
import { db, tx } from './base.js';
import { body, DAY, ESTATICO, json, RUTAS_EDITABLES, VE, visibles } from './comun.js';
import { aplicarCambios, cruceRep, movimientos, termina } from './hxh.js';
import { eventosWip } from './eventos.js';
import { validateCorte, validateRuta, validateSub, validateTotal, validateVinc, validateVinculos } from './validate.js';

/** Turno de un corte en SQL («2026-11-30T1»): T1 07:00–15:00, T2 15:00–22:30, T3 el resto (pendiente);
 * de 00:00 a 06:59 cuenta con la noche del día anterior, igual que claveTurno en src/lib/wip.ts. Se guardan las piezas del último de cada uno. */
const TURNO_SQL = (t) => `case when substr(${t}.corte, 12, 5) < '07:00' then to_char(${t}.corte::timestamp - interval '1 day', 'YYYY-MM-DD') else left(${t}.corte, 10) end || case when substr(${t}.corte, 12, 5) between '07:00' and '14:59' then 'T1' when substr(${t}.corte, 12, 5) between '15:00' and '22:29' then 'T2' else 'T3' end`;
// del mismo alcance (entre la mitad y el doble de piezas): un WIP de una orden no vacía las piezas de un total del mismo turno
const PIEZAS = (t) => `(${t}.piezas + ${t}.terminadas)`;
const HAY_OTRO_MAS_NUEVO = `exists (select 1 from wip_cortes y where y.dueno = x.dueno and ${TURNO_SQL('y')} = ${TURNO_SQL('x')} and (y.corte > x.corte or (y.corte = x.corte and y.id > x.id))
  and ${PIEZAS('y')} between ${PIEZAS('x')} / 2 and ${PIEZAS('x')} * 2)`;
/** HxH por día: suma los movimientos de este corte por hora (de su llegada) y anota las piezas en proceso de la hora del corte. */
async function sumarDias(db, dueno, corte, ms, piezas) {
  const h = new Map();
  for (const m of ms) {
    const k = (m.llego || corte).slice(0, 13), x = h.get(k) ?? h.set(k, { a: 0, t: 0, m: 0, i: 0, o: 0 }).get(k);
    const r = cruceRep(m); if (r > 0) x.i++; else if (r) x.o++;
    x.m++; if (m.desde && m.hacia && m.desde !== m.hacia) { x.a++; if (termina(m)) x.t++; }
  }
  const filas = [...h].map(([hora, x]) => ({ hora, avance: x.a, terminadas: x.t, movimientos: x.m, rep_in: x.i, rep_out: x.o }));
  if (filas.length) await db.query(`insert into wip_hxh_dias (dueno, hora, avance, terminadas, movimientos, rep_in, rep_out) select $1, x.* from jsonb_to_recordset($2) x(hora text, avance int, terminadas int, movimientos int, rep_in int, rep_out int)
    on conflict (dueno, hora) do update set avance = wip_hxh_dias.avance + excluded.avance, terminadas = wip_hxh_dias.terminadas + excluded.terminadas, movimientos = wip_hxh_dias.movimientos + excluded.movimientos,
      rep_in = case when wip_hxh_dias.movimientos = 0 then excluded.rep_in else wip_hxh_dias.rep_in + excluded.rep_in end, rep_out = case when wip_hxh_dias.movimientos = 0 then excluded.rep_out else wip_hxh_dias.rep_out + excluded.rep_out end`, [dueno, JSON.stringify(filas)]);
  await db.query(`insert into wip_hxh_dias (dueno, hora, en_proceso, corte) values ($1, $2, $3, $4)
    on conflict (dueno, hora) do update set en_proceso = excluded.en_proceso, corte = excluded.corte where (wip_hxh_dias.corte is null or wip_hxh_dias.corte <= excluded.corte) and (wip_hxh_dias.en_proceso is null or excluded.en_proceso >= wip_hxh_dias.en_proceso / 2)` /* un WIP de una orden no pisa al total */, [dueno, corte.slice(0, 13), piezas, corte]);
}

/** Movimientos sumados por hora, estaciones, modelo y orden. `dueno` y `corte` (hasta ese corte) pueden ser null. */
export async function movimientosHora(desde, hasta, ve, dueno, corte) {
  const { rows } = await db.query(`select desde, hacia, modelo, orden, hora, count(*)::int n from (select *, left(coalesce(nullif(llego, ''), corte), 13) hora from wip_hxh where ${VE(3)} and ($4::text is null or dueno = $4) and ($5::text is null or corte <= $5)) m
    where hora between $1 and $2 group by 1, 2, 3, 4, 5`, [desde, hasta, ve, dueno, corte]);
  return rows;
}

/** WIP: historial de cortes. */
export async function wip(req, res, me, url) {
  if (url.pathname === '/api/wip/rutas') {
    if (req.method === 'GET') {
      const { rows } = await db.query('select ruta, usuario, guardada from wip_rutas order by modelo');
      return json(res, 200, rows.map((r) => ({ ...r.ruta, usuario: r.usuario, guardada: r.guardada })));
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    if (!me.admin) return json(res, 403, { error: 'Solo un administrador cambia las rutas' });
    if (!RUTAS_EDITABLES) return json(res, 403, { error: ESTATICO });
    const b = await body(req);
    // sin estaciones = borrar la guardada (vuelve a valer la base o lo que enseña el WIP)
    if (typeof b?.model === 'string' && Array.isArray(b.estaciones) && !b.estaciones.length) {
      if (!b.model.trim() || b.model.length > 80) return json(res, 400, { error: 'Modelo inválido' });
      await db.query('delete from wip_rutas where modelo = $1', [b.model]);
      return json(res, 200, { borrada: true });
    }
    const v = validateRuta(b);
    if (v.error) return json(res, 400, { error: v.error });
    await db.query(`insert into wip_rutas (modelo, ruta, usuario) values ($1, $2, $3)
      on conflict (modelo) do update set ruta = excluded.ruta, usuario = excluded.usuario, guardada = now()`, [v.model, JSON.stringify(v), me.nombre]);
    return json(res, 200, { guardada: true });
  }
  if (url.pathname === '/api/wip/flujo') {
    // solo lectura: la estructura se siembra al arrancar (server/semilla/flujo.json) y no se vuelve a cargar
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
    const { rows: [f] } = await db.query('select archivo, usuario, pasos, guardado_en from wip_flujo order by id desc limit 1');
    return json(res, 200, f ?? { pasos: [] });
  }
  if (url.pathname === '/api/wip/dias') {
    // HxH por día de un dueño visible (Comparativas y Hora por hora de un día anterior), entre dos fechas
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
    const [desde, hasta] = ['desde', 'hasta'].map((k) => url.searchParams.get(k) ?? '');
    if (![desde, hasta].every((x) => DAY.test(x))) return json(res, 400, { error: 'Fechas inválidas (AAAA-MM-DD)' });
    const { rows } = await db.query(`select dueno, hora, avance, terminadas, movimientos, en_proceso, rep_in, rep_out from wip_hxh_dias where ${VE(3)} and ($4::text is null or dueno = $4)
      and left(hora, 10) between $1 and $2 order by dueno, hora`, [desde, hasta, await visibles(me), url.searchParams.get('dueno')]);
    return json(res, 200, { dias: rows });
  }
  if (url.pathname === '/api/wip/sub') {
    // Subensambles por día: cada carga reemplaza la de ese día
    if (req.method === 'GET') {
      const desde = url.searchParams.get('desde') ?? '';
      if (!DAY.test(desde)) return json(res, 400, { error: 'Fecha inválida (AAAA-MM-DD)' });
      const { rows } = await db.query(`select * from wip_sub_dias where ${VE(2)} and dia >= $1 order by dueno, dia, modelo, orden`, [desde, await visibles(me)]);
      return json(res, 200, { filas: rows });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    const v = validateSub(await body(req));
    if (v.error) return json(res, 400, v);
    const dia = v.corte.slice(0, 10), n = v.filas.reduce((t, f) => t + f.stock + f.proceso + f.rep + f.hold + f.consumidas, 0);
    const motivo = await tx(async (c) => {
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`sub:${me.usuario}`]); // dos cargas a la vez: una espera a la otra
      const { rows: [ya] } = await c.query('select max(corte) corte, sum(stock + proceso + rep + hold + consumidas)::int n from wip_sub_dias where dueno = $1 and dia = $2', [me.usuario, dia]);
      // un WIP de una orden no pisa al total del día (menos de la mitad de piezas); uno más viejo tampoco, salvo que lo guardado fuera parcial
      const m = !ya.corte ? null : n * 2 < ya.n ? 'parcial' : v.corte < ya.corte && n <= ya.n * 2 ? 'antiguo' : null;
      if (!m) {
        await c.query('delete from wip_sub_dias where dueno = $1 and dia = $2', [me.usuario, dia]);
        await c.query(`insert into wip_sub_dias (dueno, dia, corte, vinculos, modelo, orden, stock, proceso, rep, hold, consumidas, sin_iniciar) select $1, $2, $3, $4, x.*
          from jsonb_to_recordset($5) x(modelo text, orden text, stock int, proceso int, rep int, hold int, consumidas int, sin_iniciar int)`, [me.usuario, dia, v.corte, v.vinculos, JSON.stringify(v.filas)]);
      }
      return m;
    });
    return json(res, 200, { dia, motivo });
  }
  if (url.pathname === '/api/wip/vinculos') {
    // total de cada carga de vínculos, solo las propias: el archivo que se ve es el del equipo de quien lo cargó
    if (req.method === 'GET') {
      const desde = url.searchParams.get('desde') ?? '';
      if (!DAY.test(desde)) return json(res, 400, { error: 'Fecha inválida (AAAA-MM-DD)' });
      const { rows } = await db.query('select corte, stockin, assy from wip_vinc_cargas where dueno = $1 and corte >= $2 order by corte', [me.usuario, desde]);
      return json(res, 200, { cargas: rows });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    const v = validateVinc(await body(req));
    if (v.error) return json(res, 400, v);
    // el mismo corte se guarda una vez: el corregido reemplaza; uno parcial (menos de la mitad) no pisa al completo
    const { rowCount } = await db.query(`insert into wip_vinc_cargas as t (dueno, corte, stockin, assy) values ($1, $2, $3, $4)
      on conflict (dueno, corte) do update set stockin = excluded.stockin, assy = excluded.assy where (excluded.stockin + excluded.assy) * 2 >= t.stockin + t.assy`, [me.usuario, v.corte, v.stockin, v.assy]);
    return json(res, 200, { corte: v.corte, parcial: !rowCount });
  }
  if (url.pathname === '/api/wip/enlaces') {
    // los vínculos ya sumados, solo los propios (traen series). `desde`: la carga que ya tiene el equipo; si no hay una más nueva, null
    if (req.method === 'GET') return json(res, 200, { vinculos: (await db.query('select nombre, cargado, datos, xmin::text version from wip_vinculos where dueno = $1 and cargado > $2', [me.usuario, url.searchParams.get('desde') ?? ''])).rows[0] ?? null });
    if (req.method === 'DELETE') return json(res, 200, { borradas: (await db.query('delete from wip_vinculos where dueno = $1', [me.usuario])).rowCount });
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    const b = await body(req, 32 * 1024 * 1024), v = validateVinculos(b);
    if (v.error) return json(res, 400, v);
    // `version`: la que leyó el equipo para sumar los suyos (xmin cambia con cada escritura). Si otro guardó entre tanto, no se pisa
    const { rowCount } = await db.query(`insert into wip_vinculos as t (dueno, nombre, cargado, datos) values ($1, $2, $3, $4)
      on conflict (dueno) do update set nombre = excluded.nombre, cargado = excluded.cargado, datos = excluded.datos where t.xmin::text = $5`, [me.usuario, v.nombre, v.cargado, JSON.stringify(v.datos), String(b.version ?? '')]);
    return json(res, 200, { piezas: v.datos.rows.length, choque: !rowCount });
  }
  if (url.pathname === '/api/wip/total') {
    // el último total de subensambles y el anterior, solo los propios (traen series): vuelven al iniciar sesión en cualquier equipo
    if (req.method === 'GET') {
      const { rows } = await db.query('select corte, nombre, cargado, datos from wip_totales where dueno = $1 order by corte desc limit 2', [me.usuario]);
      return json(res, 200, { cargas: rows });
    }
    if (req.method === 'DELETE') return json(res, 200, { borradas: (await db.query('delete from wip_totales where dueno = $1', [me.usuario])).rowCount });
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    const v = validateTotal(await body(req, 12 * 1024 * 1024));
    if (v.error) return json(res, 400, v);
    const antiguo = await tx(async (c) => {
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [`total:${me.usuario}`]); // dos cargas a la vez: una espera a la otra
      const { rows: [u] } = await c.query('select max(corte) corte from wip_totales where dueno = $1', [me.usuario]);
      if (u.corte > v.corte) return u.corte; // otro equipo ya guardó uno más nuevo
      await c.query(`insert into wip_totales (dueno, corte, nombre, cargado, datos) values ($1, $2, $3, $4, $5)
        on conflict (dueno, corte) do update set nombre = excluded.nombre, cargado = excluded.cargado, datos = excluded.datos`, [me.usuario, v.corte, v.nombre, v.cargado, JSON.stringify(v.datos)]);
      await c.query('delete from wip_totales where dueno = $1 and corte not in (select corte from wip_totales where dueno = $1 order by corte desc limit 2)', [me.usuario]);
      return null;
    });
    return json(res, 200, { corte: v.corte, antiguo });
  }
  if (url.pathname === '/api/wip/hxh') {
    // movimientos agregados por hora (de su llegada; las salidas, a la hora del corte), estación de salida y de llegada y modelo
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
    const [desde, hasta] = ['desde', 'hasta'].map((k) => url.searchParams.get(k) ?? '');
    if (![desde, hasta].every((x) => /^\d{4}-\d{2}-\d{2} \d{2}$/.test(x))) return json(res, 400, { error: 'Rango inválido (AAAA-MM-DD HH)' });
    return json(res, 200, { movimientos: await movimientosHora(desde, hasta, await visibles(me), url.searchParams.get('dueno'), url.searchParams.get('corte')) });
  }
  if (url.pathname !== '/api/wip/cortes') return json(res, 404, { error: 'No encontrado' });
  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('id'));
    if (id) {
      // las piezas (seriales) solo cuando se piden (Dashboard); Historial e Histórico usan el resumen
      const { rows: [c] } = await db.query(`select resumen${url.searchParams.get('detalle') ? ', detalle, fin' : ''} from wip_cortes where id = $1 and ${VE(2)}`, [id, await visibles(me)]);
      return c ? json(res, 200, c) : json(res, 404, { error: 'Corte no encontrado' });
    }
    // bloqueadas = suma del resumen (para la tendencia del Histórico); bonepile = sus piezas en B28M, B30M… (misma regla que estadoOf)
    const { rows } = await db.query(`select id, archivo, usuario, corte, piezas, terminadas, subida,
      (select coalesce(sum((r->>'bloqueadas')::int), 0) from jsonb_array_elements(resumen) r)::int bloqueadas,
      (select coalesce(jsonb_agg(jsonb_build_object('estacion', r->'estacion', 'modelo', r->'modelo', 'piezas', r->'piezas')), '[]'::jsonb) from jsonb_array_elements(resumen) r where r->>'estacion' ~ '^B[0-9]+M$') bonepile, dueno from wip_cortes where ${VE(1)} order by corte desc, id desc limit 500`, [await visibles(me)]); // el más reciente por hora del corte, no de subida
    return json(res, 200, { cortes: rows });
  }
  if (req.method === 'POST') {
    const b = await body(req, 32 * 1024 * 1024), v = validateCorte(b); // un WIP total trae ~25 mil piezas (~4 MB); el tope son 150 mil filas con las repetidas y empaque
    if (v.error) return json(res, 400, { error: v.error });
    // todo o nada: si algo falla a medias, el corte no queda guardado sin su HxH (al reintentar saldría «repetido»); dos a la vez, en fila
    const [codigo, r] = await tx(async (t) => {
      await t.query('select pg_advisory_xact_lock(hashtext($1))', [`corte:${me.usuario}`]);
      // «Actualizar»: llegan solo las piezas que cambiaron contra el corte guardado del WIP anterior (`base`); aquí se arma completo.
      // 409 si esa base ya no tiene sus piezas o los conteos no cuadran: el equipo envía entonces el corte completo.
      if (b.base) {
        const q = b.quitar;
        if (typeof b.base.archivo !== 'string' || b.base.archivo.length > 300 || typeof b.base.corte !== 'string' || b.base.corte.length > 20 || !Array.isArray(q) || q.length > 50000 || !q.every((x) => typeof x === 'string' && x.length <= 60)
          || !Array.isArray(b.total) || !b.total.every((x) => Number.isInteger(x) && x >= 0)) return [400, { error: 'Actualización inválida' }];
        const { rows: [base] } = await t.query(`select corte, detalle, fin from wip_cortes where dueno = $1 and archivo = $2 and left(corte, 16) = $3 and jsonb_array_length(detalle) > 0`, [me.usuario, b.base.archivo, b.base.corte.slice(0, 16)]);
        if (!base) return [409, { error: 'Sin base para actualizar' }];
        Object.assign(v, aplicarCambios(base, v, q));
        if (v.detalle.length !== b.total[0] || v.fin.length !== b.total[1] || v.detalle.length + v.fin.length > 50000) return [409, { error: 'La base no cuadra' }];
      }
      const { rows: [c] } = await t.query(`insert into wip_cortes (archivo, usuario, corte, piezas, terminadas, resumen, detalle, fin, dueno) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        on conflict (dueno, archivo, corte) do nothing returning id`, [v.archivo, me.nombre, v.corte, v.piezas, v.terminadas, JSON.stringify(v.resumen), JSON.stringify(v.detalle), JSON.stringify(v.fin), me.usuario]);
      if (!c) return [200, { id: null, repetido: true }];
      await eventosWip(t, me.usuario, v);
      // las pantallas con datos de esta cuenta se actualizan solas (en menos de 15 s)
      await t.query('update pantallas set actualizada = now() where coalesce(dueno, creador) = $1', [me.usuario]);
      // HxH: solo si es el corte más reciente, contra el anterior que aún tiene sus piezas. Luego se vacían las piezas de los anteriores
      // que no son el último de su turno (el resumen se queda).
      // shortcut: un corte más viejo que el último se guarda sin HxH; si se cargan desordenados, cargar en orden.
      // un corte más viejo que el último: datos antiguos. Se guarda su resumen (Hora por hora lo muestra como desfasado si se pide);
      // sus piezas no (se ven del archivo cargado, en WIP y Dashboard)
      // todo contra los cortes del mismo dueño: los de otro usuario no se tocan
      const { rows: [despues] } = await t.query('select max(corte) ultimo from wip_cortes where corte > $1 and dueno = $2', [v.corte, me.usuario]);
      if (despues.ultimo) {
        // solo si en su turno ya hay uno más nuevo: el último de un turno pasado se queda con sus piezas (Dashboard por fecha y turno)
        await t.query(`update wip_cortes x set detalle = '[]', fin = '[]' where id = $1 and ${HAY_OTRO_MAS_NUEVO}`, [c.id]);
        await sumarDias(t, me.usuario, v.corte, [], v.piezas);
        return [200, { id: c.id, repetido: false, movimientos: null, antiguo: despues.ultimo }];
      }
      // solo contra cortes del mismo alcance (entre la mitad y el doble de piezas): un WIP de una orden no se compara con el total
      // ni le vacía sus piezas, y cada alcance conserva las de su último corte
      const n = v.detalle.length + v.fin.length, alcance = `id <> $2 and dueno = $4 and jsonb_array_length(detalle) > 0 and jsonb_array_length(detalle) + jsonb_array_length(fin) between $3 / 2 and $3 * 2`;
      const { rows: [ant] } = await t.query(`select corte, detalle, fin from wip_cortes where corte <= $1 and ${alcance} order by corte desc, id desc limit 1`, [v.corte, c.id, n, me.usuario]);
      let ms = ant ? movimientos([...ant.detalle, ...ant.fin], [...v.detalle, ...v.fin]) : [];
      if (ms.length > 0.5 * n) ms = []; // aun así casi todo «cambia»: no son comparables
      if (ms.length) await t.query(`insert into wip_hxh (corte, serial, modelo, orden, desde, hacia, llego, dueno) select $1, x.*, $3 from jsonb_to_recordset($2) x(serial text, modelo text, orden text, desde text, hacia text, llego text) on conflict do nothing`, [v.corte, JSON.stringify(ms), me.usuario]);
      await sumarDias(t, me.usuario, v.corte, ms, v.piezas);
      // de los anteriores del mismo alcance, se vacían las piezas de los que no son el último de su turno
      await t.query(`update wip_cortes x set detalle = '[]', fin = '[]' where corte <= $1 and ${alcance} and ${HAY_OTRO_MAS_NUEVO}`, [v.corte, c.id, n, me.usuario]);
      return [200, { id: c.id, repetido: false, movimientos: ant ? ms.length : null }];
    });
    return json(res, codigo, r);
  }
  return json(res, 405, { error: 'Método no permitido' });
}
