// Campana, metas, chat, caja de comentarios y visitas de cada página (2.89, antes en index.js).
import { db, METAS, tx } from './base.js';
import { body, json } from './comun.js';
import { PAGINAS_USO, validateFeedback } from './validate.js';

const RECORDATORIO = { activo: true, minutos: 60 };

/** Campana y recordatorio: avisos abiertos que la cuenta no ha vaciado, el ajuste del recordatorio y su último WIP cargado.
 * Administrador: programa y cierra avisos y cambia el recordatorio. */
export async function avisos(req, res, me) {
  if (req.method === 'GET') {
    const todos = me.admin && new URL(req.url, 'http://x').searchParams.has('todos'); // Cuentas: el administrador ve todos aunque haya vaciado su campana
    const [{ rows: av }, { rows: [aj] }, { rows: [u] }, { rows: resp }] = await Promise.all([
      db.query(`select a.id, a.tipo, a.texto, a.para, a.autor, a.creado from avisos a, usuarios u where u.usuario = $1 and a.cerrado is null and (a.tipo <> 'aviso' or a.para > now())
        and ($2 or a.creado > coalesce(u.avisos_limpios, '-infinity')) order by a.creado desc limit 20`, [me.usuario, todos]),
      db.query(`select valor from ajustes where clave = 'recordatorio'`),
      db.query('select max(subida) ultimo from wip_cortes where dueno = $1', [me.usuario]),
      // buzón: respuestas a sus comentarios de los últimos 30 días
      db.query(`select id, texto, respuesta, respondido, estado from comentarios where usuario = $1 and respondido > now() - interval '30 days' order by respondido desc limit 10`, [me.usuario]),
    ]);
    return json(res, 200, { avisos: av, recordatorio: { ...RECORDATORIO, ...aj?.valor }, ultimo: u.ultimo, respuestas: resp });
  }
  const b = await body(req);
  if (b.accion === 'limpiar') { await db.query('update usuarios set avisos_limpios = now() where usuario = $1', [me.usuario]); return json(res, 200, {}); }
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  if (b.accion === 'recordatorio') {
    if (typeof b.activo !== 'boolean' || !Number.isInteger(b.minutos) || b.minutos < 15 || b.minutos > 480) return json(res, 400, { error: 'Minutos entre 15 y 480' });
    await db.query(`insert into ajustes (clave, valor, usuario) values ('recordatorio', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`,
      [{ activo: b.activo, minutos: b.minutos }, me.usuario]);
    return json(res, 200, {});
  }
  if (b.accion === 'metas') {
    const wip = b.wip ?? 0;
    if (typeof b.fpy !== 'number' || !(b.fpy >= 50 && b.fpy <= 100) || !Number.isInteger(b.min) || b.min < 1 || b.min > 1000 || !Number.isInteger(wip) || wip < 0 || wip > 1e6) return json(res, 400, { error: 'Meta FPY entre 50 y 100 %, mínimo de entradas entre 1 y 1000 y tope de WIP de 0 (sin tope) a 1,000,000' });
    const v = { fpy: Math.round(b.fpy * 10) / 10, min: b.min, wip };
    await db.query(`insert into ajustes (clave, valor, usuario) values ('metas', $1, $2) on conflict (clave) do update set valor = excluded.valor, usuario = excluded.usuario, guardado = now()`, [v, me.usuario]);
    Object.assign(METAS, v); console.log(`Metas por ${me.usuario}:`, v);
    return json(res, 200, v);
  }
  if (b.accion === 'vaciado') {
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 500) : '', para = Date.parse(b.para);
    if (!texto || !Number.isFinite(para)) return json(res, 400, { error: 'Falta el texto o la fecha del vaciado' });
    const { rows: [a] } = await db.query(`insert into avisos (tipo, texto, para, autor) values ('vaciado', $1, $2, $3) returning id`, [texto, new Date(para), me.nombre]);
    return json(res, 200, a);
  }
  // 2.0: aviso general con día de salida (deja de verse ese día) y limpiar todos los avisos generales
  if (b.accion === 'aviso') {
    const texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 500) : '', para = Date.parse(b.para);
    if (!texto || !(para > Date.now())) return json(res, 400, { error: 'Falta el texto o el día de salida (debe ser futuro)' });
    const { rows: [a] } = await db.query(`insert into avisos (tipo, texto, para, autor) values ('aviso', $1, $2, $3) returning id`, [texto, new Date(para), me.nombre]);
    return json(res, 200, a);
  }
  if (b.accion === 'limpiarAvisos') { const r = await db.query(`update avisos set cerrado = now() where tipo = 'aviso' and cerrado is null`); return json(res, 200, { cerrados: r.rowCount }); }
  if (b.accion === 'cerrar' && Number.isInteger(b.id)) { await db.query('update avisos set cerrado = now() where id = $1', [b.id]); return json(res, 200, {}); }
  return json(res, 400, { error: 'Acción inválida' });
}

/** Chat «Línea»: GET ?desde=<id> trae lo nuevo (los últimos 50 si desde=0); POST { texto } publica. La app pregunta cada 5 s. */
export async function chat(req, res, me, url) {
  if (req.method === 'GET') {
    const desde = Math.max(0, Number(url.searchParams.get('desde')) || 0);
    const { rows } = await db.query(`select * from (select id, usuario, nombre, texto, creado from chat where id > $1 and creado > now() - interval '30 days' order by id desc limit 50) x order by id`, [desde]);
    return json(res, 200, { mensajes: rows });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
  const b = await body(req), texto = typeof b.texto === 'string' ? b.texto.trim().slice(0, 500) : '';
  if (!texto) return json(res, 400, { error: 'Escribe un mensaje' });
  await db.query(`delete from chat where creado < now() - interval '30 days'`);
  const { rows: [m] } = await db.query(`insert into chat (usuario, nombre, texto) select usuario, coalesce(nullif(nombre, ''), usuario), $2 from usuarios where usuario = $1 returning id, usuario, nombre, texto, creado`, [me.usuario, texto]);
  return json(res, 200, m);
}

/** Caja de comentarios. Cada quien ve los suyos; el administrador, todos (y les cambia el estado o los borra). */
export async function feedback(req, res, me, url) {
  if (req.method === 'GET') {
    const id = Number(url.searchParams.get('archivo'));
    if (id) {
      const { rows: [a] } = await db.query(`select a.nombre, a.tipo, a.datos from comentario_archivos a join comentarios c on c.id = a.comentario where a.id = $1 and ($2 or c.usuario = $3)`, [id, me.admin, me.usuario]);
      if (!a) return json(res, 404, { error: 'Archivo no encontrado' });
      // las imágenes se ven en la página; lo demás se descarga. El nombre va codificado (sin comillas ni saltos que rompan la cabecera)
      res.writeHead(200, { 'content-type': a.tipo, 'content-disposition': `${a.tipo.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
        'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" });
      return res.end(a.datos);
    }
    const { rows } = await db.query(`select c.id, c.usuario, c.nombre, c.tipo, c.texto, c.estado, c.creado, c.respuesta, c.respondido,
      coalesce((select json_agg(json_build_object('id', a.id, 'nombre', a.nombre, 'tipo', a.tipo, 'bytes', a.bytes) order by a.id) from comentario_archivos a where a.comentario = c.id), '[]') archivos
      from comentarios c where $1 or c.usuario = $2 order by c.creado desc limit 200`, [me.admin, me.usuario]);
    return json(res, 200, { comentarios: rows });
  }
  const b = await body(req, 9 * 1024 * 1024); // 3 archivos de 2 MB en base64
  if (b.accion === 'estado' || b.accion === 'borrar' || b.accion === 'responder') {
    if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
    if (!Number.isInteger(b.id)) return json(res, 400, { error: 'Falta el comentario' });
    if (b.accion === 'responder') {
      const r = typeof b.respuesta === 'string' ? b.respuesta.trim().slice(0, 2000) : '';
      if (!r) return json(res, 400, { error: 'Escribe la respuesta' });
      await db.query(`update comentarios set respuesta = $2, respondido = now(), estado = case when estado = 'nuevo' then 'visto' else estado end where id = $1`, [b.id, r]);
    } else if (b.accion === 'borrar') await db.query('delete from comentarios where id = $1', [b.id]);
    else if (['nuevo', 'visto', 'resuelto'].includes(b.estado)) await db.query('update comentarios set estado = $2 where id = $1', [b.id, b.estado]);
    else return json(res, 400, { error: 'Estado inválido' });
    return json(res, 200, {});
  }
  const v = validateFeedback(b);
  if (v.error) return json(res, 400, { error: v.error });
  // tope por cuenta para no llenar la base (hay cuentas compartidas): 20 comentarios al día y 30 MB de adjuntos guardados
  const { rows: [t] } = await db.query(`select (select count(*) from comentarios where usuario = $1 and creado > now() - interval '1 day')::int n,
    (select coalesce(sum(a.bytes), 0) from comentario_archivos a join comentarios c on c.id = a.comentario where c.usuario = $1)::bigint b`, [me.usuario]);
  if (t.n >= 20 || Number(t.b) + v.archivos.reduce((s, a) => s + a.datos.length, 0) > 30 * 1024 * 1024) return json(res, 429, { error: 'Llegaste al tope de comentarios (20 al día, 30 MB de archivos). Intenta mañana o pide a un administrador que libere espacio.' });
  const guardado = await tx(async (c) => {
    const { rows: [n] } = await c.query('insert into comentarios (usuario, nombre, tipo, texto) values ($1, $2, $3, $4) returning id', [me.usuario, me.nombre, v.tipo, v.texto]);
    for (const a of v.archivos) await c.query('insert into comentario_archivos (comentario, nombre, tipo, bytes, datos) values ($1, $2, $3, $4, $5)', [n.id, a.nombre, a.tipo, a.datos.length, a.datos]);
    return n;
  });
  return json(res, 200, guardado);
}

/** Uso de las páginas: cada visita suma uno a su página y día, sin guardar quién; el administrador ve los últimos 30 días. */
export async function uso(req, res, me) {
  if (req.method === 'POST') {
    const { pagina } = await body(req);
    if (!PAGINAS_USO.has(pagina) || !me.areas?.includes(pagina.split('/')[1])) return json(res, 400, { error: 'Página desconocida' });
    await db.query(`insert into uso (dia, pagina) values ((now() at time zone 'America/Mexico_City')::date, $1) on conflict (dia, pagina) do update set visitas = uso.visitas + 1`, [pagina]);
    return json(res, 200, {});
  }
  if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
  if (!me.admin) return json(res, 403, { error: 'Solo para administradores' });
  const [{ rows }, { rows: [d] }] = await Promise.all([
    db.query(`select pagina, sum(visitas)::int visitas from uso where dia > (now() at time zone 'America/Mexico_City')::date - 30 group by pagina`),
    db.query(`select to_char(min(dia), 'YYYY-MM-DD') desde, coalesce((now() at time zone 'America/Mexico_City')::date - min(dia), 0)::int dias from uso`),
  ]);
  return json(res, 200, { paginas: rows, ...d });
}
