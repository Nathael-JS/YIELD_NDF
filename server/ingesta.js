// Guardar en segundo plano (2.70): el navegador manda las filas ya leídas, recibe un número de trabajo y sigue su avance; recargar la página
// no lo pierde. El trabajo corre la misma ruta de siempre (/api/wip/cortes, /api/wip/total, /api/reparaciones; una familia nueva, server/eventos.js): valida y guarda igual.
import { randomUUID } from 'node:crypto';
import { setTimeout as espera } from 'node:timers/promises';
import { db } from './base.js';
import { bruto, deError, json } from './comun.js';

const MAX = 32 * 1024 * 1024; // el mayor de las rutas (el QC); cada una aplica además el suyo
const vivos = new Map(); // los que corren en este proceso: id → promesa
// shortcut: las filas esperan en memoria, no en la base; si el servidor se reinicia a la mitad hay que volver a cargar (el trabajo lo dice)

async function correr(id, [, ruta, guardar], headers, cuerpo, me) {
  let codigo = 500, r = { error: 'Error del servidor' };
  try {
    const req = { method: 'POST', url: ruta, headers, async *[Symbol.asyncIterator]() { yield cuerpo; } };
    await guardar(req, { writeHead(c) { codigo = c; }, end(s) { r = JSON.parse(s); } }, me, new URL(ruta, 'http://x'));
  } catch (e) { [codigo, r] = deError(e); }
  await db.query('update ingesta_trabajos set terminado = now(), codigo = $2, resultado = $3 where id = $1', [id, codigo, JSON.stringify(r)]);
}

async function leer(id, me) {
  const { rows: [t] } = await db.query(`select tipo, codigo, resultado, terminado is not null terminado, creado < now() - interval '15 minutes' viejo from ingesta_trabajos
    where id = $1 and (dueno = $2 or $3)`, [id, me.usuario, me.admin]);
  if (!t) return;
  const { viejo, ...x } = t; // no se pudo escribir cómo terminó: que nadie espere para siempre
  return !x.terminado && viejo && !vivos.has(id) ? { ...x, terminado: true, codigo: 503, resultado: { error: 'No se supo cómo terminó: vuelve a cargar el archivo.' } } : x;
}

export async function ingesta(req, res, me, url, destino) {
  if (url.pathname === '/api/v1/ingest') {
    if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido' });
    const tipo = url.searchParams.get('tipo') ?? '', d = await destino(tipo);
    if (!d) return json(res, 400, { error: 'Tipo de archivo desconocido' });
    if (!me.areas?.includes(d[0])) return json(res, 403, { error: `Tu cuenta no tiene el área ${d[0].toUpperCase()}: pídela a un administrador` });
    const cuerpo = await bruto(req, MAX), id = randomUUID();
    await db.query('insert into ingesta_trabajos (id, dueno, tipo) values ($1, $2, $3)', [id, me.usuario, tipo]);
    vivos.set(id, correr(id, d, req.headers, cuerpo, me).catch((e) => console.error(e)).finally(() => vivos.delete(id)));
    return json(res, 202, { job_id: id });
  }
  const [, id, vivo] = url.pathname.match(/^\/api\/v1\/jobs\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(\/stream)?$/) ?? [];
  if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido' });
  let t = id && await leer(id, me);
  if (!t) return json(res, 404, { error: 'Trabajo no encontrado' });
  if (!vivo) return json(res, 200, t);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' }); // Nginx: sin juntar los avisos
  try {
    while (!res.destroyed) {
      res.write(`data: ${JSON.stringify(t)}\n\n`);
      if (t.terminado) break;
      await (vivos.has(id) ? Promise.race([vivos.get(id), espera(15000)]) : espera(2000)); // de otro proceso: se mira en la base
      t = await leer(id, me) ?? { ...t, terminado: true, codigo: 404, resultado: { error: 'Trabajo no encontrado' } };
    }
  } catch (e) { console.error(e); } // ya se contestó: se corta y el navegador vuelve a conectarse solo
  res.end();
}
