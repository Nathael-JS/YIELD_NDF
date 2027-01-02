// Servidor real contra una base desechable: TEST_DATABASE_URL=postgres://…/algo_test npm run test:db
// No corre con `npm test`: necesita PostgreSQL. Crea tablas y cuentas; el nombre de la base debe terminar en «_test».
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import pg from 'pg';
import readXlsx from 'read-excel-file/node';
import { archivar } from '../scripts/archivar.mjs';
import { parseFile } from '../src/lib/files.ts';
import { metHxh, metNdf, metPareto, metWip, metYield } from '../src/lib/metricas.ts';
import { clavesDe } from '../src/lib/conexiones.ts';
import { daily, readTcqs } from '../src/lib/tcqs.ts';
import { eventosDe } from '../src/lib/familias.ts';
import { detalleWip, readWip, resumenWip } from '../src/lib/wip.ts';

const URL_BASE = process.env.TEST_DATABASE_URL ?? '', PORT = 3989, B = `http://127.0.0.1:${PORT}`;
assert.match(new URL(URL_BASE || 'x:').pathname, /_test$/, 'TEST_DATABASE_URL debe apuntar a una base desechable cuyo nombre termine en «_test»');
const q = new pg.Client(URL_BASE), CLAVE = 'yield2026';
let srv;
const arrancar = async (DEMO) => {
  srv = spawn(process.execPath, ['server/index.js'], { stdio: 'ignore', env: { ...process.env, DATABASE_URL: URL_BASE, MIGRATION_URL: '', PORT, DEMO, SESSION_SECRET: 'solo-para-pruebas', ADMIN_USER: 'jefa.prueba', ADMIN_PASSWORD: 'temporal-de-prueba', EDITAR_RUTAS: process.env.EDITAR_RUTAS ?? 'true' } });
  for (let i = 0; i < 100; i++) { if ((await fetch(`${B}/api/salud`).then((r) => r.json(), () => ({}))).base) return; await new Promise((r) => setTimeout(r, 100)); } // salud espera a que la base quede lista
  throw new Error('El servidor no arrancó');
};
const parar = () => new Promise((r) => { if (srv.exitCode !== null) return r(); srv.once('exit', r); srv.kill(); });
const post = (ruta, cuerpo, h = {}) => fetch(B + ruta, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(cuerpo) });
const entrar = (usuario, clave, ip = '10.0.0.1') => post('/api/login', { usuario, clave }, { 'x-forwarded-for': ip });

before(async () => { await q.connect(); await arrancar('1'); });
after(async () => { await parar(); await q.end(); });

test('un corte que falla a medias se puede volver a cargar con su HxH', async () => {
  const cookie = (await entrar('demo', CLAVE)).headers.get('set-cookie').split(';')[0];
  await q.query(`truncate wip_cortes, wip_hxh, wip_hxh_dias`);
  const corte = (h, est) => ({ archivo: `${h}.xlsx`, corte: `2026-12-01 ${h}`, piezas: 20, terminadas: 0, fin: [], resumen: [{ estacion: 'A', modelo: 'M1', piezas: 20, bloqueadas: 0, horas: 1, max: 1 }],
    detalle: Array.from({ length: 20 }, (_, i) => ({ serial: `S${i}`, model: 'M1', mo: 'O1', station: i < 8 ? est : 'A', prev: '', at: '2026-12-01 07:30:00', hours: 1, blocked: false })) });
  const subir = (c) => post('/api/wip/cortes', c, { cookie });
  assert.equal((await subir(corte('08:00', 'A'))).status, 200);
  await q.query(`create or replace function falla() returns trigger language plpgsql as $$ begin raise exception 'a propósito'; end $$`);
  await q.query('create trigger falla before insert on wip_hxh for each row execute function falla()');
  try { assert.equal((await subir(corte('09:00', 'B'))).status, 500); } finally { await q.query('drop trigger falla on wip_hxh'); }
  const r = await (await subir(corte('09:00', 'B'))).json();
  assert.deepEqual([r.repetido, r.movimientos], [false, 8]);
  assert.equal((await (await subir(corte('09:00', 'B'))).json()).repetido, true);
});

test('el límite del login cuenta por cuenta, aunque cambie la dirección', async () => {
  await q.query('delete from intentos');
  for (let i = 0; i < 10; i++) assert.equal((await entrar('jefa.prueba', 'mala', `10.1.0.${i}`)).status, 401);
  assert.equal((await entrar('jefa.prueba', 'mala', '10.1.0.99')).status, 429);
  assert.equal((await entrar('demo', CLAVE, '10.1.0.1')).status, 200); // las demás cuentas siguen entrando
  // desde la dirección de su último ingreso no la bloquean los fallos de otros; desde una desconocida, sí
  for (let i = 0; i < 10; i++) await entrar('demo', 'mala', `10.2.0.${i}`);
  assert.equal((await entrar('demo', CLAVE, '10.2.0.99')).status, 429);
  assert.equal((await entrar('demo', CLAVE, '10.1.0.1')).status, 200);
});

test('muchos intentos a la vez no se saltan el límite', async () => {
  await q.query('delete from intentos');
  const r = await Promise.all(Array.from({ length: 40 }, (_, i) => entrar('jefa.prueba', 'mala', `10.3.0.${i}`).then((x) => x.status)));
  assert.ok(r.filter((x) => x === 401).length <= 10, `${r.filter((x) => x === 401).length} comprobados`);
});

test('el mismo QC tres veces a la vez: las tres responden y no se duplica', async () => {
  const cookie = (await entrar('demo', CLAVE, '10.4.0.1')).headers.get('set-cookie').split(';')[0], vacio = { modelo: '', mo: '', tester: '', linea: '', descripcion: '', rc: '', rcDesc: '', refdes: '', pn: '', reparada: '' };
  const qc = { archivo: 'qc.xlsx', filas: Array.from({ length: 300 }, (_, i) => ({ ...vacio, prueba: '2026-12-01 08:00:00', serial: `R${i}`, estacion: 'FT', codigo: 'C' })) };
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => post('/api/reparaciones', qc, { cookie }).then((r) => r.status))), [200, 200, 200]);
  assert.equal((await q.query('select count(*)::int n from reparaciones')).rows[0].n, 300);
});

test('el MFA pide la contraseña y la lista de cuentas es solo del administrador', async () => {
  const cookie = (await entrar('demo', CLAVE, '10.4.0.1')).headers.get('set-cookie').split(';')[0], h = { cookie };
  assert.equal((await post('/api/seguridad/mfa/iniciar', {}, h)).status, 400);
  assert.equal((await post('/api/seguridad/mfa/iniciar', { actual: CLAVE }, h)).status, 200);
  const cuentas = async () => (await (await fetch(`${B}/api/accesos`, { headers: h })).json()).usuarios.map((u) => u.usuario);
  assert.deepEqual(await cuentas(), ['demo']);
  // pedir contesta y guarda lo mismo exista o no la cuenta, y no enseña su nombre hasta que se apruebe
  const pedir = async (dueno) => { const r = await post('/api/accesos', { accion: 'pedir', dueno }, h); return [r.status, await r.json()]; };
  assert.deepEqual(await pedir('nadie'), await pedir('jefa.prueba'));
  const { accesos } = await (await fetch(`${B}/api/accesos`, { headers: h })).json();
  assert.deepEqual(accesos.map((a) => [a.dueno, a.estado]).sort(), [['jefa.prueba', 'pedido'], ['nadie', 'pedido']]);
  assert.deepEqual(await cuentas(), ['demo']);
  await q.query("update accesos set estado = 'dado' where dueno = 'jefa.prueba'");
  assert.deepEqual((await cuentas()).sort(), ['demo', 'jefa.prueba']);
  assert.equal((await post('/api/accesos', { accion: 'quitar', dueno: 'nadie', lector: 'demo' }, h)).status, 200);
  for (let i = 0; i < 20; i++) assert.equal((await pedir(`x${i}`))[0], 200);
  assert.equal((await pedir('otra'))[0], 429);
  assert.equal((await pedir('x1'))[0], 200); // repetir uno no cuenta
  const { rows: [{ id }] } = await q.query("select id from usuarios where usuario = 'demo'");
  for (let i = 0; i < 11; i++) await entrar(`seg:${id}`, 'mala', '10.5.0.1'); // sin sesión no se gastan los intentos de otra cuenta
  assert.equal((await post('/api/seguridad/clave', { actual: 'mala' }, h)).status, 400);
  for (let i = 0; i < 10; i++) await post('/api/seguridad/clave', { actual: 'mala' }, h);
  assert.equal((await post('/api/seguridad/clave', { actual: 'mala' }, h)).status, 429);
});

test('una cuenta nueva no hereda los accesos de otra borrada con el mismo usuario', async () => {
  const cookie = (await entrar('demo', CLAVE, '10.4.0.1')).headers.get('set-cookie').split(';')[0];
  await q.query("update usuarios set admin = true, mfa = 'secreto' where usuario = 'demo'");
  await q.query("insert into accesos (dueno, lector, estado) values ('jefa.prueba', 'vuelve', 'dado'), ('jefa.prueba', 'otra', 'dado')");
  const r = await post('/api/usuarios', { accion: 'crear', usuario: 'vuelve', clave: 'Temporal-2026-x' }, { cookie });
  assert.equal(r.status, 201, await r.text());
  assert.deepEqual((await q.query("select lector from accesos where dueno = 'jefa.prueba' and lector in ('vuelve', 'otra')")).rows, [{ lector: 'otra' }]);
  await q.query("update usuarios set admin = false, mfa = null where usuario = 'demo'");
});

test('cada escritura en varias tablas guarda todo o nada', async () => {
  const h = { cookie: (await entrar('jefa.prueba', 'temporal-de-prueba', '10.6.0.1')).headers.get('set-cookie').split(';')[0] };
  await q.query("update usuarios set debe_cambiar = false, mfa = 'secreto' where usuario = 'jefa.prueba'");
  await q.query('truncate yield_cargas, yield_resumen, yield_respaldos, yield_modelos, wip_cortes, wip_hxh, wip_sub_dias, wip_totales, comentarios restart identity cascade');
  const ok = async (ruta, cuerpo) => { const r = await post(ruta, cuerpo, h), j = await r.json(); assert.equal(r.status, 200, `${ruta} ${JSON.stringify(j)}`); return j; };
  const n = async (tabla) => (await q.query(`select count(*)::int n from ${tabla}`)).rows[0].n;
  // si `tabla` no deja escribir, la respuesta es 500 y no queda nada a medias; el servidor sigue sirviendo con su grupo de 3 conexiones
  const falla = async (tabla, ruta, cuerpo) => {
    await q.query(`create or replace function falla() returns trigger language plpgsql as $$ begin raise exception 'a propósito'; end $$`);
    await q.query(`create trigger falla before insert or delete on ${tabla} for each row execute function falla()`);
    try { for (let i = 0; i < 4; i++) assert.equal((await post(ruta, cuerpo, h)).status, 500); } finally { await q.query(`drop trigger falla on ${tabla}`); }
  };

  const fila = (fecha) => ({ fecha, modelo: 'M1', estacion: 'A', entradas: 10, primer_pase: 9, primera_falla: 1, segundo_pase: 1 }), carga = { archivo: 'a.xlsx', filas: [fila('2026-12-01'), fila('2026-12-02')] };
  await falla('yield_resumen', '/api/resumen', carga);
  assert.equal(await n('yield_cargas'), 0);
  assert.deepEqual(await ok('/api/resumen', carga), { guardadas: 2 });

  await ok('/api/modelos', { archivo: 'bom.xlsx', modelos: ['SA000001'] });
  await falla('yield_modelos', '/api/modelos', { archivo: 'bom.xlsx', modelos: ['SA000002'] });
  assert.deepEqual(await ok('/api/modelos', { archivo: 'bom.xlsx', modelos: ['SA000002', 'SA000003'] }), { guardados: 2 });
  assert.equal(await n('yield_modelos'), 2);

  const rango = { accion: 'borrarRango', desde: '2026-12-02', hasta: '2026-12-02' };
  await falla('yield_resumen', '/api/base', rango);
  assert.equal(await n('yield_respaldos'), 0);
  assert.deepEqual(await ok('/api/base', rango), { borradas: 1 });
  const { rows: [{ id }] } = await q.query('select id from yield_cargas');
  await falla('yield_cargas', '/api/respaldos', { accion: 'borrar', carga: id });
  assert.deepEqual([await n('yield_respaldos'), await n('yield_resumen')], [1, 1]);
  assert.ok((await ok('/api/respaldos', { accion: 'borrar', carga: id })).vence);
  assert.deepEqual([await n('yield_respaldos'), await n('yield_resumen'), await n('yield_cargas')], [2, 0, 0]);

  const sub = (corte, stock) => ({ corte, vinculos: corte, filas: [{ modelo: 'M1', orden: 'O1', stock, proceso: 0, rep: 0, hold: 0, consumidas: 0, sin_iniciar: null }] });
  assert.deepEqual(await ok('/api/wip/sub', sub('2026-12-01 10:00', 100)), { dia: '2026-12-01', motivo: null });
  await falla('wip_sub_dias', '/api/wip/sub', sub('2026-12-01 11:00', 110));
  assert.equal((await ok('/api/wip/sub', sub('2026-12-01 11:00', 10))).motivo, 'parcial');
  assert.equal((await ok('/api/wip/sub', sub('2026-12-01 09:00', 100))).motivo, 'antiguo');
  assert.equal((await q.query('select stock from wip_sub_dias')).rows[0].stock, 100);

  const headers = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG', 'SHIP_NO'];
  const total = (corte) => ({ corte, nombre: 't.xlsx', cargado: '2026-12-03 10:00:00', headers, rows: [headers.map(() => 'x')] });
  for (const d of ['01', '02', '03']) assert.equal((await ok('/api/wip/total', total(`2026-12-${d} 10:00`))).antiguo, null);
  assert.equal((await ok('/api/wip/total', total('2026-12-01 10:00'))).antiguo, '2026-12-03 10:00');
  assert.equal(await n('wip_totales'), 2);

  // los vínculos: una fila por cuenta; solo se guarda sobre la versión que se leyó; `desde` evita bajarlos si el equipo ya los tiene
  const vinc = (cargado, sn) => ({ nombre: 'v.xlsx', cargado, headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'], rows: [[sn, 'M1', 'T1']] }), leeV = async (x = '') => (await (await fetch(`${B}/api/wip/enlaces${x}`, { headers: h })).json()).vinculos;
  assert.deepEqual(await ok('/api/wip/enlaces', vinc('2026-12-02 10:00:00', 'S2')), { piezas: 1, choque: false });
  const { version } = await leeV(), otra = (v) => ok('/api/wip/enlaces', { ...vinc('2026-12-02 10:00:00', 'S3'), version: v });
  assert.deepEqual([(await otra()).choque, (await otra(version)).choque, (await otra(version)).choque], [true, false, true]);
  assert.deepEqual([(await leeV()).datos.rows[0][0], await leeV('?desde=2026-12-02%2010:00:00'), await n('wip_vinculos')], ['S3', null, 1]);
  assert.equal((await fetch(`${B}/api/wip/enlaces`)).status, 401);
  await fetch(`${B}/api/wip/enlaces`, { method: 'DELETE', headers: h });
  assert.equal(await leeV(), null);

  const csv = { nombre: 'a.csv', datos: Buffer.from('a,b\n1,2\n').toString('base64') };
  await falla('comentario_archivos', '/api/feedback', { tipo: 'fallo', texto: 'hola', archivos: [csv] });
  assert.equal(await n('comentarios'), 0);
  assert.ok((await ok('/api/feedback', { tipo: 'fallo', texto: 'hola', archivos: [csv] })).id);

  for (const c of ['2026-12-01 08:00', '2026-12-01 09:00']) await ok('/api/wip/cortes', { archivo: `${c}.xlsx`, corte: c, piezas: 1, terminadas: 0, fin: [], resumen: [{ estacion: 'A', modelo: 'M1', piezas: 1, bloqueadas: 0, horas: 1, max: 1 }],
    detalle: [{ serial: 'S1', model: 'M1', mo: 'O1', station: 'A', prev: '', at: '2026-12-01 07:30:00', hours: 1, blocked: false }] });
  assert.equal((await ok('/api/base', { accion: 'vaciar' })).cortes, 1);

  // noche: 23:00 y 02:00 del día siguiente son un turno; 02:00 y 23:00 de la misma fecha, dos (antes se vaciaba el de las 02:00)
  await q.query('truncate wip_cortes, wip_hxh, wip_hxh_dias');
  const corte = (c) => ({ archivo: `${c}.xlsx`, corte: c, piezas: 1, terminadas: 0, fin: [], resumen: [{ estacion: 'A', modelo: 'M1', piezas: 1, bloqueadas: 0, horas: 1, max: 1 }],
    detalle: [{ serial: 'S1', model: 'M1', mo: 'O1', station: 'A', prev: '', at: '2026-11-30 07:30:00', hours: 1, blocked: false }] });
  for (const c of ['2026-12-01 02:00', '2026-12-01 23:00', '2026-12-02 02:00']) await ok('/api/wip/cortes', corte(c));
  assert.deepEqual((await q.query("select corte from wip_cortes where jsonb_array_length(detalle) > 0 order by corte")).rows.map((r) => r.corte), ['2026-12-01 02:00', '2026-12-02 02:00']);
  assert.equal((await post('/api/wip/cortes', corte('2026-13-01 02:00'), h)).status, 400);
  await q.query(`delete from wip_cortes where corte <> '2026-12-02 02:00'`);

  const respaldo = await (await fetch(`${B}/api/base?respaldo=1`, { headers: h })).arrayBuffer().then((b) => JSON.parse(gunzipSync(Buffer.from(b))));
  await ok('/api/base', { accion: 'borrarTodo' });
  assert.deepEqual([await n('wip_cortes'), await n('comentarios')], [0, 0]);
  await falla('comentarios', '/api/base', respaldo);
  assert.equal(await n('wip_cortes'), 0);
  assert.equal((await ok('/api/base', respaldo)).filas.wip_cortes, 1);
  assert.deepEqual([await n('wip_cortes'), await n('comentarios'), await n('comentario_archivos')], [1, 1, 1]);
});

test('familias: las leen todos, las cambia un administrador, el WIP madre no se pierde y van en el respaldo', async () => {
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] });
  await q.query("update usuarios set admin = usuario = 'jefa.prueba', debe_cambiar = false, mfa = null where usuario in ('demo', 'jefa.prueba')");
  const h = await con('jefa.prueba', 'temporal-de-prueba', '10.8.0.1'); await q.query("update usuarios set mfa = 'secreto' where usuario = 'jefa.prueba'"); // con MFA pediría el código
  const n = await con('demo', CLAVE, '10.8.0.2');
  const lista = async (x) => (await (await fetch(`${B}/api/v1/familias`, { headers: x })).json()).familias, manda = async (f, x = h) => (await post('/api/v1/familias', f, x)).status;
  assert.equal((await fetch(`${B}/api/v1/familias`)).status, 401);
  assert.deepEqual((await lista(n)).map((f) => [f.clave, f.es_wip_madre]), [['WIP', true]]);
  const wip = { clave: 'WIP', nombre: 'WIP del MES', area: 'wip', es_pesada: true, columnas: [{ campo: 'SERIAL_NUMBER', nombres: ['SN'] }] };
  assert.deepEqual([await manda(wip, n), await manda({ accion: 'borrar', clave: 'WIP' }, n), await manda({ ...wip, clave: 'NADA' }), await manda({ ...wip, es_wip_madre: false })], [403, 403, 400, 200]);
  const nueva = { clave: 'X_SALIDAS', nombre: 'Salidas', area: 'wip', es_pesada: false, columnas: ['SERIAL', 'MODELO', 'FECHA'].map((campo, i) => ({ campo, nombres: [], papel: ['serial', 'modelo', 'fecha'][i] })) };
  assert.deepEqual([await manda(nueva), await manda(nueva)], [200, 200]);
  const [s, w] = await lista(n);
  assert.deepEqual([s.clave, s.columnas.length, w.es_wip_madre, w.es_pesada, w.columnas[0].nombres], ['X_SALIDAS', 3, true, true, ['SN']]);
  const d = await (await fetch(`${B}/api/base?respaldo=1`, { headers: h })).arrayBuffer().then((b) => JSON.parse(gunzipSync(Buffer.from(b))));
  assert.deepEqual([await manda({ accion: 'borrar', clave: 'X_SALIDAS' }), await manda({ accion: 'borrar', clave: 'WIP' })], [200, 200]);
  assert.deepEqual((await lista(h)).map((f) => [f.clave, f.es_wip_madre, f.columnas.length]), [['WIP', true, 0]]);
  assert.equal((await post('/api/base', d, h)).status, 200);
  assert.deepEqual((await lista(h)).map((f) => [f.clave, f.columnas.length]), [['X_SALIDAS', 3], ['WIP', 1]]);
});

test('segundo plano: contesta 202, el avance llega al dueño y un reinicio a la mitad se avisa', async () => {
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] });
  await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba')");
  await q.query('truncate wip_cortes, wip_hxh, wip_hxh_dias, reparaciones');
  const h = await con('demo', CLAVE, '10.9.0.1'), otra = await con('jefa.prueba', 'temporal-de-prueba', '10.9.0.2');
  const c = { archivo: 'a.xlsx', corte: '2026-12-01 08:00', piezas: 1, terminadas: 0, fin: [], resumen: [{ estacion: 'A', modelo: 'M1', piezas: 1, bloqueadas: 0, horas: 1, max: 1 }],
    detalle: [{ serial: 'S1', model: 'M1', mo: 'O1', station: 'A', prev: '', at: '2026-12-01 07:30:00', hours: 1, blocked: false }] };
  const subir = async (tipo, datos) => { const r = await post(`/api/v1/ingest?tipo=${tipo}`, datos, h); return [r.status, (await r.json()).job_id]; };
  const fin = async (id) => { const r = await fetch(`${B}/api/v1/jobs/${id}/stream`, { headers: h }), t = await r.text(); return [r.headers.get('content-type'), JSON.parse(t.trim().split('data: ').at(-1))]; };
  const [codigo, id] = await subir('WIP', c), [clase, t] = await fin(id);
  assert.deepEqual([codigo, clase, t.terminado, t.codigo, t.resultado.repetido], [202, 'text/event-stream', true, 200, false]);
  assert.equal((await q.query('select count(*)::int n from wip_cortes')).rows[0].n, 1);
  assert.equal((await fin((await subir('WIP', c))[1]))[1].resultado.repetido, true);
  const [, mal] = await fin((await subir('WIP', { ...c, corte: 'x' }))[1]); // la misma validación de siempre
  assert.equal(mal.codigo, 400); assert.ok(mal.resultado.error);
  const ver = async (i, x) => (await fetch(`${B}/api/v1/jobs/${i}`, { headers: x })).status;
  assert.deepEqual([await ver(id, h), await ver(id, otra), await ver('no-es-un-id', h), await ver(id, {})], [200, 404, 404, 401]);
  assert.equal((await subir('BOM', c))[0], 400);
  await q.query("update usuarios set areas = '{wip}' where usuario = 'demo'");
  assert.equal((await subir('QC', c))[0], 403);
  await q.query('update ingesta_trabajos set terminado = null, codigo = null where id = $1', [id]);
  await parar(); await arrancar('1');
  const [, roto] = await fin(id);
  assert.deepEqual([roto.terminado, roto.codigo], [true, 503]);
});

test('historia por serial: cada caso límite de fixtures/ sale en el reporte, cargue antes el WIP o los demás', async () => {
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] });
  await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba')");
  await q.query('truncate wip_cortes, wip_hxh, wip_hxh_dias, reparaciones, eventos_serial, intentos');
  const h = await con('demo', CLAVE, '10.10.0.1'), jefa = await con('jefa.prueba', 'temporal-de-prueba', '10.10.0.2');
  await q.query("update usuarios set admin = true, mfa = 'secreto' where usuario = 'jefa.prueba'");
  const hoja = async (n) => { const [{ data: [headers, ...rows] }] = await readXlsx(`fixtures/${n}.xlsx`); return { headers: headers.map(String), rows }; };
  const subir = async (tipo, datos) => { const { job_id } = await (await post(`/api/v1/ingest?tipo=${tipo}`, datos, h)).json(); const t = JSON.parse((await (await fetch(`${B}/api/v1/jobs/${job_id}/stream`, { headers: h })).text()).trim().split('data: ').at(-1)); assert.equal(t.codigo, 200, JSON.stringify(t)); return t.resultado; };
  const reporte = async (x = jefa, v = '') => { const r = await fetch(`${B}/api/v1/normalize/report${v}`, { headers: x }); return [r.status, await r.json()]; };
  const familia = async (clave, archivo, papeles) => {
    const f = await hoja(archivo), columnas = f.headers.map((c, i) => ({ campo: c.toUpperCase(), nombres: [], ...(papeles[i] ? { papel: papeles[i] } : {}) })), fam = { clave, nombre: clave.slice(2), area: 'wip', es_pesada: false, columnas };
    assert.equal((await post('/api/v1/familias', fam, jefa)).status, 200);
    const { filas, malas } = eventosDe(fam, f.headers, f.rows); assert.equal(malas, 0);
    return () => subir(clave, { archivo: `${archivo}.xlsx`, filas });
  };
  const fallas = await familia('X_FALLAS', 'fallas_etapa_a', ['serial', 'modelo', 'orden', 'etapa', 'falla']), salidas = await familia('X_SALIDAS', 'salidas_etapa_b', ['serial', 'modelo', 'orden', 'etapa', 'entrada', 'salida']);
  await salidas();
  const r = readWip(await hoja('wip_madre')), corte = (c, extra = {}) => ({ archivo: 'wip.xlsx', corte: c, piezas: r.piezas.length, terminadas: r.terminadas.length, resumen: resumenWip(r), detalle: detalleWip(r.piezas), fin: detalleWip(r.terminadas),
    otras: [...r.otras, ...r.ocultas].map((p) => [p.serial, p.model, p.mo, p.station, p.at, p.prev]), ...extra });
  await subir('WIP', corte(r.corte.slice(0, 16)));
  await fallas(); await salidas(); // el mismo archivo otra vez no duplica
  const cuenta = (x) => Object.fromEntries(Object.entries(x.tipos).map(([t, v]) => [t, v.n])), [codigo, rep] = await reporte();
  assert.equal(codigo, 200, JSON.stringify(rep));
  assert.deepEqual(cuenta(rep), { fechas: 2, modelo: 1, orden: 1, repetida: 3, similar: 6, tiempo: 6 });
  const de = (t) => rep.tipos[t].filas.map((f) => f.serial).sort().map((s) => +s.slice(4));
  assert.deepEqual([de('repetida'), de('similar'), de('tiempo'), de('fechas'), de('modelo'), de('orden')], [[1, 2, 3], [4, 5, 6, 70, 71, 72], [7, 8, 9, 73, 74, 75], [76, 77], [59], [60]]);
  assert.deepEqual(rep.fuentes.map((f) => [f.clave, f.seriales, f.en_wip, f.faltan]), [['X_FALLAS', 50, 50, 150], ['X_SALIDAS', 80, 80, 120], ['WIP', 200, 200, 0]]);
  assert.deepEqual(cuenta((await reporte(jefa, '?ventana=30'))[1]).similar, 12);
  assert.deepEqual([(await reporte(h))[0], (await reporte(jefa, '?ventana=x'))[0], (await reporte({}))[0]], [403, 400, 401]);
  // el siguiente corte sin movimientos no agrega nada; MA/SA son el mismo modelo; el QC se compara sin copiarse
  const n = async () => (await q.query('select count(*)::int n from eventos_serial')).rows[0].n, antes = await n();
  await subir('WIP', corte('2026-12-01 16:00')); assert.equal(await n(), antes);
  await subir('WIP', corte('2026-12-01 17:00', { detalle: [{ serial: 'Q1', model: 'SA016491', mo: 'O1', station: 'FT', prev: '', at: '2026-12-01 16:30:00', hours: 1, blocked: false }], fin: [], otras: [] }));
  const qc = { prueba: '2026-12-01 15:00:00', serial: 'Q1', modelo: 'MA016491', mo: 'O2', estacion: 'FT', tester: '', linea: '', codigo: 'C', descripcion: '', rc: '', rcDesc: '', refdes: '', pn: '', reparada: '' };
  await subir('QC', { archivo: 'qc.xlsx', filas: [qc] });
  const c2 = cuenta((await reporte())[1]); assert.deepEqual([c2.modelo, c2.orden], [1, 2]);
  assert.equal((await post('/api/v1/ingest?tipo=X_NADA', {}, h)).status, 400);

  // por minuto, por visita y sin importar mayúsculas; dos estaciones no son el mismo movimiento; una corrección quita su conflicto
  await q.query('truncate wip_cortes, reparaciones, eventos_serial');
  const p = (serial, station, at, prev = '') => ({ serial, model: 'M', mo: 'O', station, prev, at: `2026-12-05 ${at}`, hours: 1, blocked: false }), w = (c, detalle, otras = []) => subir('WIP', corte(`2026-12-05 ${c}`, { detalle, fin: [], otras }));
  await w('09:00', [p('A1', 'FT', '08:00:42'), p('A2', 'VI', '08:30:00', 'Ict'), p('A3', 'FT', '08:00:00')], [['A3', 'M', 'O', 'ICT', '2026-12-05 07:00:00', '']]);
  await w('16:00', [p('A1', 'FT', '15:00:10')]);
  const e = (serial, etapa, entrada, salida = '') => ({ serial, modelo: 'M', orden: 'O', etapa, entrada: entrada && `2026-12-05 ${entrada}`, salida: salida && `2026-12-05 ${salida}`, falla: '' }), sal = (archivo, filas) => subir('X_SALIDAS', { archivo, filas });
  const hay = async () => Object.entries((await reporte())[1].tipos).flatMap(([t, v]) => v.filas.map((f) => [t, f.serial, f.minutos]));
  await sal('1.xlsx', [e('A1', 'FT', '15:00'), e('A2', 'ICT ', '09:00', '08:00'), e('A3', 'FT', '08:00')]);
  assert.deepEqual(await hay(), [['fechas', 'A2', 60], ['tiempo', 'A2', 30]]);
  await sal('2.xlsx', [e('A2', 'ICT ', '07:00', '08:00')]);
  assert.deepEqual(await hay(), [['tiempo', 'A2', 30]]);
  await sal('1.xlsx', [e('A3', 'FT', '08:00')]); // lo que también trajo 2.xlsx se queda
  assert.deepEqual((await q.query("select serial, tipo from eventos_serial where fuente = 'X_SALIDAS' order by 1, 2")).rows.map((x) => x.serial + x.tipo), ['A2entrada', 'A2salida', 'A3entrada']);
  // un archivo corregido reemplaza lo suyo aunque ya esté archivado; lo de otro archivo se queda
  await q.query(`insert into eventos_serial_historico (dueno, fuente, archivos, serial, modelo, orden, etapa, tipo, hora) values ('demo', 'X_SALIDAS', '{a.xlsx}', 'C1', 'M', 'O', 'FT', 'salida', '2026-01-01 08:00'), ('demo', 'X_SALIDAS', '{a.xlsx,b.xlsx}', 'C1', 'M', 'O', 'FT', 'entrada', '2026-01-01 07:00'), ('demo', 'X_SALIDAS', '{a.xlsx}', 'C2', 'M', 'O', 'FT', 'salida', '2026-01-01 08:00')`);
  await sal('a.xlsx', [e('C1', 'FT', '', '09:00')]);
  assert.deepEqual((await q.query("select serial || tipo x from eventos_serial_historico where fuente = 'X_SALIDAS' order by 1")).rows.map((r) => r.x), ['C1entrada', 'C2salida']);
  assert.equal((await post('/api/v1/familias', { accion: 'borrar', clave: 'X_SALIDAS' }, jefa)).status, 200);
  assert.equal((await q.query("select count(*)::int n from eventos_serial where fuente = 'X_SALIDAS'")).rows[0].n, 0);
});

test('archivar: sin simulacro no aplica, los conteos cuadran y lo que sigue en el WIP se queda', async () => {
  await q.query('truncate eventos_serial, eventos_serial_historico, archivado_corridas, wip_cortes');
  const n = async (t) => (await q.query(`select count(*)::int n from ${t}`)).rows[0].n, pon = (s, dias, tipo = 'entrada') => q.query(`insert into eventos_serial (dueno, fuente, serial, modelo, orden, etapa, tipo, hora) values ('demo', 'WIP', $1, 'M', 'O', 'FT', $3, now() - make_interval(days => $2))`, [s, dias, tipo]);
  await pon('VIEJO', 300); await pon('VIEJO', 200, 'salida'); await pon('ACTIVO', 300); await pon('ACTIVO', 5, 'salida'); await pon('PARADO', 300);
  await q.query(`insert into wip_cortes (archivo, usuario, corte, piezas, terminadas, resumen, detalle, fin, dueno) values ('a', 'Ana Prueba', '2026-12-01 08:00', 1, 0, '[]', '[{"serial": "PARADO"}]', '[]', 'demo'), ('orden', 'Ana Prueba', '2026-12-01 09:00', 1, 0, '[]', '[{"serial": "ACTIVO"}]', '[]', 'demo')`); // el último es de una sola orden
  await assert.rejects(archivar(q, undefined, false), /simulacro/);
  await assert.rejects(archivar(q, 5, false), /30/);
  const s = await archivar(q, 180, true); // en pruebas se simula, no se aplica
  assert.deepEqual([s.antes, s.archivadas, s.despues, s.historico], [5, 2, 3, 2]);
  assert.deepEqual([await n('eventos_serial'), await n('eventos_serial_historico')], [5, 0]);
  await assert.rejects(archivar(q, undefined, true), /pruebas/);
  await pon('OTRO', 300);
  await assert.rejects(archivar(q, undefined, false), /Cambió/);
  assert.deepEqual([await n('eventos_serial'), await n('eventos_serial_historico')], [6, 0]);
  await archivar(q, 180, false); const r = await archivar(q, undefined, false);
  assert.deepEqual([r.simulacro, r.antes, r.archivadas, r.despues, r.historico], [false, 6, 3, 3, 3]);
  assert.deepEqual((await q.query('select distinct serial from eventos_serial order by 1')).rows.map((x) => x.serial), ['ACTIVO', 'PARADO']);
  await assert.rejects(archivar(q, undefined, false), /simulacro/); // un simulacro vale para una sola vez
  // un archivo viejo cargado otra vez vuelve a la activa y se archiva sin duplicarse
  await q.query(`insert into eventos_serial select ${'dueno, fuente, archivos, serial, modelo, orden, etapa, tipo, hora, previa, contra, veces'} from eventos_serial_historico where serial = 'OTRO'`);
  await archivar(q, 180, false); assert.deepEqual([(await archivar(q, undefined, false)).archivadas, await n('eventos_serial_historico')], [1, 3]);
});

test('métricas: lo del servidor es idéntico a lo del navegador con el mismo archivo', async () => {
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] });
  await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba')");
  await q.query("truncate wip_cortes, wip_hxh, wip_hxh_dias, reparaciones, yield_resumen, yield_cargas, eventos_serial, intentos; delete from ajustes where clave = 'parametros'");
  const h = await con('demo', CLAVE, '10.11.0.1'), jefa = await con('jefa.prueba', 'temporal-de-prueba', '10.11.0.2');
  await q.query("update usuarios set admin = true, mfa = 'secreto' where usuario = 'jefa.prueba'");
  const met = async (r, x = h) => { const s = await fetch(`${B}/api/v1/metrics/${r}`, { headers: x }); return [s.status, await s.json()]; }, plano = (x) => { const y = JSON.parse(JSON.stringify(x)); y.estaciones?.sort((a, b) => (a.name < b.name ? -1 : 1)); return y; }; // NaN → null; el orden de las estaciones es el de las filas
  const contiene = (todo, parte) => assert.deepEqual(Object.fromEntries(Object.keys(plano(parte)).map((k) => [k, plano(todo)[k]])), plano(parte));
  assert.deepEqual([(await met('yield'))[1].input, (await met('pareto'))[1].total, (await met('wip'))[0], (await met('nada'))[0], (await met('wip', {}))[0]], [0, 0, 404, 404, 401]); // sin datos

  // yield y NDF: lo que guarda la app del TCQS; otra carga de otros días no entra
  const { records } = readTcqs(await parseFile(new File([readFileSync('fixtures/tcqs.csv')], 'tcqs.csv'))), filas = daily(records);
  assert.equal((await post('/api/resumen', { archivo: 'tcqs.csv', filas }, h)).status, 200);
  assert.equal((await post('/api/resumen', { archivo: 'viejo.csv', filas: filas.map((f) => ({ ...f, fecha: '2026-01-05' })) }, h)).status, 200);
  const base = records.map(({ fail, ...r }) => r); // FAIL_QTY no se guarda
  for (const r of ['yield?archivo=tcqs.csv', 'yield', 'yield?desde=2026-12-01&hasta=2026-12-31']) contiene((await met(r))[1], metYield(records, 0));
  contiene((await met('ndf'))[1], metNdf(base));
  assert.equal((await met('yield?desde=ayer'))[0], 400);

  // WIP y HxH: con un solo WIP y con movimientos entre dos
  const [{ data: [headers, ...rows] }] = await readXlsx('fixtures/wip_madre.xlsx'), r = readWip({ headers: headers.map(String), rows }), resumen = resumenWip(r), detalle = detalleWip(r.piezas), fin = detalleWip(r.terminadas);
  const sube = async (corte, d) => assert.equal((await post('/api/wip/cortes', { archivo: 'wip.xlsx', corte, piezas: d.length, terminadas: fin.length, resumen, detalle: d, fin }, h)).status, 200);
  await sube('2026-12-01 13:00', detalle);
  contiene((await met('wip?archivo=wip.xlsx&corte=2026-12-01 13:00'))[1], metWip(resumen, fin.length));
  contiene((await met('hxh'))[1], metHxh('2026-12-01 13:00', undefined, [], [...r.piezas, ...r.terminadas]));
  await sube('2026-12-01 14:58', detalle.map((p, i) => (i < 20 ? { ...p, prev: p.station, station: 'NUEVA', at: '2026-12-01 14:30:00' } : p)));
  const [, x] = await met('hxh'), { movimientos } = await (await fetch(`${B}/api/wip/hxh?desde=2026-12-01 07&hasta=2026-12-01 14`, { headers: h })).json();
  assert.deepEqual([x.deWip, x.avance], [false, 20]);
  contiene(x, metHxh('2026-12-01 14:58', undefined, movimientos, [], new Set(['2026-12-01 13', '2026-12-01 14'])));
  assert.equal((await met('hxh?ventana=9'))[0], 400);
  assert.equal((await met(`wip?id=${x.id}`, await con('jefa.prueba', 'temporal-de-prueba', '10.11.0.3').catch(() => jefa)))[0], 200); // el administrador ve cualquiera

  // Pareto de fallas del QC, con la tasa contra las entradas guardadas; el umbral lo cambia un administrador
  const qc = Array.from({ length: 30 }, (_, i) => ({ prueba: `2026-12-01 08:${10 + i}:00`, serial: `S${i}`, modelo: 'DEMO-A', mo: 'O', estacion: 'ICT', tester: 'T1', linea: 'L1', codigo: 'E', descripcion: 'd', rc: '', rcDesc: '', refdes: `R${i % 4}`, pn: `P${i % 7}`, reparada: '' }));
  const g = await post('/api/reparaciones', { archivo: 'qc.xlsx', filas: qc }, h); assert.equal(g.status, 200, await g.text());
  const entradas = filas.filter((f) => f.estacion === 'ICT').map(({ fecha, modelo, estacion, entradas }) => ({ fecha, modelo, estacion, entradas }));
  contiene((await met('pareto'))[1], metPareto(qc, entradas, 80));
  const par = { umbral_pareto: 60, ventana_dias: 365, peso_ndf: 0.5, ventana_min: 15 };
  assert.equal((await post('/api/v1/parametros', par, h)).status, 403);
  assert.equal((await post('/api/v1/parametros', { ...par, peso_ndf: 2 }, jefa)).status, 400);
  assert.equal((await post('/api/v1/parametros', par, jefa)).status, 200);
  assert.deepEqual(await (await fetch(`${B}/api/v1/parametros`, { headers: h })).json(), par);
  contiene((await met('pareto?archivo=qc.xlsx'))[1], { corte: metPareto(qc, entradas, 60).corte });
  assert.equal((await met('yield'))[1].input, 2 * metYield(records, 0).input); // 365 días: entran las dos cargas
  assert.equal((await (await fetch(`${B}/api/v1/normalize/report`, { headers: jefa })).json()).ventana, 15);
  await q.query("update usuarios set areas = '{wip}' where usuario = 'demo'");
  assert.deepEqual([(await met('yield'))[0], (await met('pareto'))[0], (await met('wip'))[0]], [403, 403, 200]);
  assert.deepEqual([(await met('x/pareto'))[0], (await met('wip/yield'))[0], (await met('constructor'))[0]], [404, 404, 404]); // un tramo de más no se salta el área
  // sin piezas y solo con entradas (no son avance), el HxH no se inventa en 0
  await q.query("update wip_cortes set detalle = '[]', fin = '[]'; update wip_hxh set desde = ''");
  assert.deepEqual([(await met('hxh'))[0], (await met('wip'))[0]], [404, 200]);
});

test('conexiones: con qué reportes se cruza un archivo sin cargarlo, y qué no cuadra', async () => {
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] });
  await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba')");
  await q.query("truncate wip_cortes, wip_hxh, wip_hxh_dias, reparaciones, yield_resumen, yield_cargas, eventos_serial, eventos_serial_historico, intentos; delete from ajustes where clave like 'conexion:%'");
  const h = await con('demo', CLAVE, '10.12.0.1'), jefa = await con('jefa.prueba', 'temporal-de-prueba', '10.12.0.2'), U = '/api/v1/ingest/similarity';
  await q.query("update usuarios set admin = true, mfa = 'secreto' where usuario = 'jefa.prueba'");
  const hoja = async (n) => { const [{ data: [headers, ...rows] }] = await readXlsx(`fixtures/${n}.xlsx`); return { headers: headers.map(String), rows }; };
  const f = await hoja('fallas_etapa_a'), filas = clavesDe(f.headers, f.rows, [0, 1, 2].map((i) => f.headers[i])), pide = async (x = h, extra = {}) => { const r = await post(U, { archivo: 'fallas.xlsx', filas, ...extra }, x); return [r.status, await r.json()]; };
  assert.deepEqual((await pide())[1].con, []); // sin nada guardado
  const r = readWip(await hoja('wip_madre'));
  assert.equal((await post('/api/wip/cortes', { archivo: 'wip.xlsx', corte: '2026-12-01 14:58', piezas: r.piezas.length, terminadas: r.terminadas.length, resumen: resumenWip(r), detalle: detalleWip(r.piezas), fin: detalleWip(r.terminadas),
    otras: r.ocultas.map((p) => [p.serial, p.model, p.mo, p.station, p.at, p.prev]) }, h)).status, 200);
  const [codigo, x] = await pide(), wip = x.con[0];
  assert.deepEqual([codigo, x.seriales, x.con.length, wip.clave, wip.area, wip.seriales, wip.dif_modelo, wip.dif_orden], [200, 50, 1, 'WIP', 'wip', 50, 1, 1]);
  assert.deepEqual(wip.ejemplos.map((e) => [+e[0].slice(4), e[1]]), [[59, 'DEMO-Z'], [60, '???']]);
  assert.deepEqual([wip.modelos, wip.ordenes], [x.modelos - 1, x.ordenes - 1]); // los que no están en el WIP
  assert.deepEqual((await Promise.all(Array.from({ length: 5 }, () => pide()))).map((y) => y[0]), [200, 200, 200, 200, 200]); // en fila, todas contestan
  // sin la historia por serial (servidor de pruebas), el WIP sale del último corte
  await q.query('truncate eventos_serial'); assert.ok((await pide())[1].con[0].seriales > 0);
  // el TCQS se cruza por orden y modelo; MA y SA son el mismo; una cuenta no ve lo de otra ni lo de un área que no tiene
  const dia = { fecha: '2026-12-01', modelo: 'MA016491', estacion: 'ICT', entradas: 1, primer_pase: 1, primera_falla: 0, segundo_pase: 0, ordenes: 'O1,O2' };
  assert.equal((await post('/api/resumen', { archivo: 't.csv', filas: [dia] }, h)).status, 200);
  const tcqs = (await pide(h, { filas: [['', 'SA016491', 'o2'], ['', 'SA016491', 'O9']] }))[1].con.find((c) => c.clave === 'TCQS');
  assert.deepEqual([tcqs.seriales, tcqs.modelos, tcqs.ordenes], [null, 1, 1]);
  await q.query("update usuarios set areas = '{yield}' where usuario = 'demo'");
  assert.deepEqual((await pide())[1].con.map((c) => c.clave), ['TCQS']);
  // guardar y borrar es del administrador, y lo guardado no lleva seriales
  assert.deepEqual([(await pide(h, { guardar: true }))[0], (await pide(h, { accion: 'borrar' }))[0], (await fetch(B + U, { headers: h })).status, (await pide({}))[0]], [403, 403, 403, 401]);
  assert.deepEqual([(await pide(h, { filas: [] }))[0], (await pide(h, { filas: [['', '', '']] }))[0], (await pide(h, { filas: [['a', 'b']] }))[0]], [400, 400, 400]);
  assert.equal((await pide(jefa, { guardar: true }))[0], 200);
  const lista = async () => (await (await fetch(B + U, { headers: jefa })).json()).guardadas, [g] = await lista();
  assert.deepEqual([g.archivo, g.con.length, g.usuario, JSON.stringify(g).includes('ejemplos')], ['fallas.xlsx', 2, 'jefa.prueba', false]);
  assert.equal((await pide(jefa, { accion: 'borrar' }))[0], 200); assert.deepEqual(await lista(), []);
});

test('clasificador: una versión peor no entra, se puede volver a otra y sin versión todo sigue igual', async () => {
  await q.query("truncate ml_ejemplos, ml_modelos, intentos restart identity; delete from ajustes where clave = 'ml_modelo'; update usuarios set admin = false, debe_cambiar = false, mfa = null where usuario in ('demo', 'jefa.prueba')");
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] }), h = await con('demo', CLAVE, '10.13.0.1'), jefa = await con('jefa.prueba', 'temporal-de-prueba', '10.13.0.2');
  await q.query("update usuarios set admin = true, mfa = 'secreto' where usuario = 'jefa.prueba'");
  const R = '/api/v1/ml/retrain', M = '/api/v1/ml/modelos', pide = async (ruta, c, x = jefa) => { const r = await post(ruta, c, x); return [r.status, await r.json()]; }, lee = async (ruta, x = jefa) => (await fetch(B + ruta, { headers: x })).json();
  const mete = (tipo, rasgos, n) => q.query('insert into ml_ejemplos (tipo, rasgos, usuario) select $1, $2, $3 from generate_series(1, $4)', [tipo, rasgos, 'x', n]), w = ['h:serial', 'h:model', 'h:wip', 'f:A9'], f = ['h:error', 'h:code', 'f:A9'];
  assert.deepEqual([(await pide(R, {}, h))[0], (await pide(M, { usar: 0 }, h))[0], (await fetch(B + M, { headers: h })).status, (await fetch(B + R, { headers: jefa })).status], [403, 403, 403, 405]);
  assert.equal((await pide(R, {}))[0], 409); // sin ejemplos que comparar
  await mete('WIP', w, 3); await mete('FALLAS', f, 2);
  assert.equal((await lee('/api/ml/ejemplos', h)).version, undefined);
  const [c1, v1] = await pide(R, {});
  assert.deepEqual([c1, v1.id, v1.entro, v1.metricas.aciertos, v1.metricas.probados, v1.metricas.antes], [200, 1, true, 5, 5, null]);
  assert.deepEqual((await lee('/api/ml/ejemplos', h)).version, { id: 1, ids: [1, 2, 3, 4, 5] }); // todas las cuentas reconocen con ella
  assert.equal((await pide(R, {}))[0], 409); // nada nuevo
  await mete('QC', w, 8); // ocho WIP confirmados como QC: se dan la razón entre sí y el total sube, pero los WIP de verdad dejan de reconocerse
  await mete('FALLAS', f, 1);
  const [, v2] = await pide(R, {});
  assert.deepEqual([v2.id, v2.entro, v2.metricas.aciertos > v2.metricas.antes, v2.metricas.bajan, (await lee(M)).enUso], [2, false, true, ['WIP'], 1]);
  await q.query("delete from ml_ejemplos where tipo = 'QC'");
  const [, v3] = await pide(R, {});
  assert.deepEqual([v3.entro, v3.metricas.aciertos, v3.metricas.probados], [true, 6, 6]);
  assert.deepEqual([(await pide(M, { usar: 1 }))[0], (await lee(M)).enUso, (await lee(M)).nuevos], [200, 1, 1]);
  assert.equal((await pide(R, {}))[1].id, v3.id); // los mismos ejemplos: la misma versión, medida otra vez
  assert.deepEqual([(await pide(M, { usar: 99 }))[0], (await pide(M, { usar: '1' }))[0]], [400, 400]);
  await q.query('update ml_modelos set entro = false where id = 1');
  assert.equal((await pide(M, { usar: 1 }))[0], 400); // la que no entró no se usa a mano
  // con una versión en uso, al quinto ejemplo nuevo de cualquier cuenta se reentrena solo
  await pide(M, { usar: v3.id });
  for (let i = 1; i <= 5; i++) {
    assert.equal((await lee(M)).enUso, v3.id);
    assert.equal((await post('/api/ml/ejemplos', { tipo: 'WIP', rasgos: [...w, `h:nueva${i}`], auto: true }, h)).status, 201);
  }
  for (let i = 0; i < 40 && (await lee(M)).enUso === v3.id; i++) await new Promise((r) => setTimeout(r, 50));
  const v4 = await lee(M);
  assert.deepEqual([v4.enUso > v3.id, v4.nuevos, v4.versiones[0].usuario], [true, 0, 'automático']);
  assert.equal((await pide(M, { usar: 0 }))[0], 200);
  assert.equal((await lee('/api/ml/ejemplos', h)).version, undefined);
  // respaldo: vuelve con sus versiones y la que estaba en uso; uno anterior a 2.75 no deja versiones con ejemplos que no son los suyos
  await pide(M, { usar: v3.id });
  const d = await (await fetch(`${B}/api/base?respaldo=1`, { headers: jefa })).arrayBuffer().then((b) => JSON.parse(gunzipSync(Buffer.from(b)))), antes = await lee('/api/ml/ejemplos');
  await q.query("truncate ml_ejemplos, ml_modelos restart identity; delete from ajustes where clave = 'ml_modelo'");
  assert.equal((await pide('/api/base', d))[0], 200);
  assert.deepEqual((await lee('/api/ml/ejemplos')).version, antes.version);
  assert.equal((await lee(M)).versiones.length, 4);
  d.tablas.ajustes = d.tablas.ajustes.filter((a) => a.clave !== 'ml_modelo'); delete d.tablas.ml_modelos;
  assert.equal((await pide('/api/base', d))[0], 200);
  assert.deepEqual([(await lee(M)).versiones, (await lee('/api/ml/ejemplos')).ejemplos.length], [[], antes.ejemplos.length]);
  await q.query('truncate ml_ejemplos, ml_modelos restart identity');
});

test('una conexión que cierra la base no tumba el servidor', async () => {
  await fetch(`${B}/api/salud`);
  await q.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await fetch(`${B}/api/salud`)).status, 200);
});

test('archivos de Yield y WIP: vuelven a su cuenta, solo con sus áreas y columnas, y se van con ella', async () => {
  await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba'); delete from intentos");
  const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] }), h = await con('demo', CLAVE, '10.16.0.1'), jefa = await con('jefa.prueba', 'temporal-de-prueba', '10.16.0.2');
  const pide = async (r = '', x = h, method = 'GET') => { const y = await fetch(`${B}/api/archivos${r}`, { method, headers: x }); return [y.status, await y.json()]; }, manda = async (b, x = h) => { const r = await post('/api/archivos', b, x); return [r.status, (await r.json()).antiguo]; };
  const hs = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG'], wip = (cargado, serie = 'S1') => ({ tipo: 'WIP', nombre: 'w.xlsx', cargado, headers: hs, rows: [[serie, 'M1', 'O1', 'SI', 'FT', '2026-12-01T07:30:00.000Z', 0]] });
  assert.deepEqual(await manda(wip('2026-12-01 10:00:00')), [200, false]);
  assert.deepEqual(await manda(wip('2026-12-01 09:00:00', 'VIEJA')), [200, true]); // llegó después pero se cargó antes
  assert.deepEqual(await manda(wip('2026-12-01 11:00:00', 'S2')), [200, false]);
  assert.deepEqual((await pide())[1].archivos, [{ tipo: 'WIP', cargado: '2026-12-01 11:00:00' }]);
  assert.equal((await pide('?tipo=WIP'))[1].archivo.datos.rows[0][0], 'S2');
  // columnas privadas, hora futura, notas del WIP por orden y tipos raros no entran
  for (const mal of [{ ...wip('2026-12-01 12:00:00'), headers: [...hs, 'EMP_NO'], rows: [[...wip('').rows[0], 'x']] }, wip('2999-01-01 00:00:00'), wip('x'), { ...wip('2026-12-01 12:00:00'), tipo: 'QC' }, { ...wip('2026-12-01 12:00:00'), tipo: 'constructor' },
    { tipo: 'WIPMO', nombre: 'm', cargado: '2026-12-01 12:00:00', headers: ['MO', 'MODEL', 'SAP_MODEL_NAME', 'PLAN_CODE', 'MO QTY', 'ON_LINE', 'NOTE'], rows: [[1, 2, 3, 4, 5, 6, 'x']] }]) assert.equal((await manda(mal))[0], 400);
  assert.equal((await manda({ tipo: 'WIPMO', nombre: 'm', cargado: '2026-12-01 12:00:00', headers: ['MO', 'MODEL', 'SAP_MODEL_NAME', 'PLAN_CODE', 'MO QTY', 'ON_LINE', 'FT'], rows: [['O1', 'M1', '', '', '5', '', '2']] }))[0], 200);
  // otra cuenta no los ve, tampoco un administrador; sin el área, ni leer, ni guardar, ni borrar
  await q.query("update usuarios set admin = true, mfa = 'x' where usuario = 'jefa.prueba'");
  assert.deepEqual([(await pide('', jefa))[1].archivos, (await pide('?tipo=WIP', jefa))[1].archivo, (await pide('?tipo=WIP', jefa, 'DELETE'))[1].borradas], [[], null, 0]);
  await q.query("update usuarios set areas = '{yield}' where usuario = 'demo'");
  assert.deepEqual([(await pide())[1].archivos, (await pide('?tipo=WIP'))[0], (await pide('?tipo=WIP', h, 'DELETE'))[0], (await manda(wip('2026-12-01 12:00:00')))[0]], [[], 403, 403, 403]);
  await q.query("update usuarios set areas = '{wip,yield,fallas}' where usuario = 'demo'");
  assert.deepEqual([(await pide('?tipo=WIP', h, 'DELETE'))[1].borradas, (await pide('?tipo=WIP'))[1].archivo], [1, null]);
  // al borrar la cuenta se va todo lo suyo con series: otra con el mismo nombre no lo hereda
  const { rows: [t] } = await q.query("insert into usuarios (usuario, nombre, clave) values ('temporal', 't', 'x') returning id");
  await q.query("insert into archivos_cuenta (dueno, tipo, nombre, cargado, datos) values ('temporal', 'WIP', 'w', '2026-12-01 10:00:00', '{}'); insert into wip_totales values ('temporal', '2026-12-01 10:00', 'w', '2026-12-01 10:00:00', '{}'); insert into wip_vinculos values ('temporal', 'w', '2026-12-01 10:00:00', '{}')");
  assert.equal((await post('/api/usuarios', { accion: 'borrar', id: t.id }, jefa)).status, 200);
  assert.deepEqual((await q.query("select (select count(*)::int from archivos_cuenta where dueno = 'temporal') a, (select count(*)::int from wip_totales where dueno = 'temporal') t, (select count(*)::int from wip_vinculos where dueno = 'temporal') v")).rows[0], { a: 0, t: 0, v: 0 });
});

test('modo estático: las rutas y los tiempos se leen pero ni un administrador los cambia', async () => {
  await parar(); process.env.EDITAR_RUTAS = ''; process.env.ENABLE_DISJUNCTIVE_GRAPH = 'true'; await arrancar('1');
  try {
    await q.query("update usuarios set admin = false, mfa = null, debe_cambiar = false where usuario = 'jefa.prueba'; delete from intentos");
    const e = await entrar('jefa.prueba', 'temporal-de-prueba', '10.17.0.1'), h = { cookie: e.headers.get('set-cookie').split(';')[0] }, n = async () => (await q.query("select (select count(*)::int from wip_rutas) r, (select count(*)::int from ajustes where clave = 'tiempos') t")).rows[0], antes = await n();
    assert.equal((await e.json()).rutasEditables, false);
    await q.query("update usuarios set admin = true, mfa = 'x' where usuario = 'jefa.prueba'");
    const ruta = { model: 'RX', estaciones: [{ station: 'A', rep: false }], retornos: [], saltos: [] };
    for (const [u, b] of [['/api/wip/rutas', ruta], ['/api/wip/rutas', { ...ruta, estaciones: [] }], ['/api/wip/graph/tiempos', { tiempos: [{ station: 'A', segundos: 1 }] }]]) { const r = await post(u, b, h); assert.equal(r.status, 403); assert.match((await r.json()).error, /modo estático/); }
    assert.deepEqual([await n(), (await fetch(`${B}/api/wip/rutas`, { headers: h })).status, (await fetch(`${B}/api/wip/graph/tiempos`, { headers: h })).status], [antes, 200, 200]);
  } finally { delete process.env.EDITAR_RUTAS; delete process.env.ENABLE_DISJUNCTIVE_GRAPH; await parar(); await arrancar('1'); }
});

// Todas las rutas de la API: [área que piden, GET y POST {} de una cuenta con las tres áreas y la base vacía]. Una ruta nueva va aquí
const RUTAS = {
  accesos: ['', 200, 400], archivos: ['', 200, 400], avisos: ['', 200, 403], base: ['', 403, 403], cargas: ['yield', 200, 404], chat: ['', 200, 400], comentarios: ['', 400, 400], feedback: ['', 200, 400],
  'ml/chat': ['wip', 405, 422], 'ml/ejemplos': ['', 200, 400], modelos: ['', 200, 403], pantallas: ['', 200, 400], reparaciones: ['fallas', 200, 400], respaldos: ['yield', 200, 400], resumen: ['yield', 200, 400],
  'seguridad/clave': ['', 405, 400], 'seguridad/mfa/iniciar': ['', 405, 400], 'seguridad/mfa/confirmar': ['', 405, 400], sesiones: ['', 200, 400], uso: ['', 403, 400], usuarios: ['', 403, 403],
  'v1/familias': ['', 200, 403], 'v1/ingest': ['', 405, 400], 'v1/ingest/similarity': ['', 403, 400], 'v1/jobs/00000000-0000-4000-8000-000000000000': ['', 404, 405],
  'v1/metrics/yield': ['yield', 200, 405], 'v1/metrics/ndf': ['yield', 200, 405], 'v1/metrics/wip': ['wip', 404, 405], 'v1/metrics/hxh': ['wip', 404, 405], 'v1/metrics/pareto': ['fallas', 200, 405],
  'v1/ml/modelos': ['', 403, 403], 'v1/ml/retrain': ['', 403, 403], 'v1/normalize/report': ['', 403, 405], 'v1/parametros': ['', 200, 403],
  'wip/cortes': ['wip', 200, 400], 'wip/dias': ['wip', 400, 405], 'wip/enlaces': ['wip', 200, 400], 'wip/flujo': ['wip', 200, 405], 'wip/hxh': ['wip', 400, 405], 'wip/rutas': ['wip', 200, 403],
  'wip/sub': ['wip', 400, 400], 'wip/total': ['wip', 200, 400], 'wip/vinculos': ['wip', 400, 400], 'wip/graph/health': ['wip', 200, 405], 'wip/graph/tiempos': ['wip', 200, 403],
  'wip/graph/disjunctive': ['wip', 405, 422], 'wip/graph/schedule': ['wip', 405, 422], nada: ['', 404, 404], 'wip/nada': ['wip', 404, 404],
};
const SIN_CUENTA = ['salud', 'login', 'login/codigo', 'logout', 'me', 'pantallas/entrar'];
test('todas las rutas: permisos, base vacía y datos malos', async () => {
  // ninguna ruta del servidor fuera de la tabla
  const codigo = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.js') && !/prueba|test/.test(f)).map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n'), anotadas = [...Object.keys(RUTAS), ...SIN_CUENTA];
  const suyas = [...codigo.matchAll(/(?:pathname|path|req\.url)\)? === '\/api\/([^']+)'/g)].map((m) => m[1]);
  assert.ok(suyas.length > 30); assert.deepEqual(suyas.filter((r) => !anotadas.includes(r)), []);

  // ni la API se queda en la caché del navegador ni los buscadores o robots de IA entran
  const salud = await fetch(`${B}/api/salud`); assert.deepEqual([salud.headers.get('cache-control'), salud.headers.get('x-content-type-options')], ['no-store', 'nosniff']);

  await parar(); process.env.ENABLE_DISJUNCTIVE_GRAPH = 'true'; await arrancar('1');
  try {
    await q.query("truncate wip_cortes, wip_hxh, wip_hxh_dias, wip_sub_dias, wip_vinc_cargas, wip_totales, wip_vinculos, wip_rutas, reparaciones, yield_resumen, yield_cargas, yield_respaldos, accesos, pantallas; delete from intentos; delete from ajustes");
    await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba')");
    const con = async (u, c, ip) => ({ cookie: (await entrar(u, c, ip)).headers.get('set-cookie').split(';')[0] }), h = await con('demo', CLAVE, '10.15.0.1'), jefa = await con('jefa.prueba', 'temporal-de-prueba', '10.15.0.2');
    const lee = (r, x = h) => fetch(`${B}/api/${r}`, { headers: x }).then((y) => y.status), manda = (r, c, x = h) => post(`/api/${r}`, c, x).then((y) => y.status), todas = Object.entries(RUTAS);
    const cada = async (f) => Object.fromEntries(await Promise.all(todas.map(async ([r, v]) => [r, await f(r, v)])));

    assert.deepEqual(await cada(async (r) => [await lee(r, {}), await manda(r, {}, {})]), await cada(() => [401, 401])); // sin sesión
    assert.deepEqual(await cada(async (r, [a]) => [a, await lee(r), await manda(r, {})]), RUTAS); // base vacía
    await q.query("update usuarios set areas = '{}' where usuario = 'demo'"); // sin áreas: ni leer ni escribir
    assert.deepEqual(await cada(async (r, [a]) => a && [await lee(r), await manda(r, {})]), await cada((r, [a]) => a && [403, 403]));
    assert.deepEqual(await Promise.all(['WIP', 'SUBTOTAL', 'VINCULOS', 'QC'].map((t) => manda(`v1/ingest?tipo=${t}`, {}))), [403, 403, 403, 403]);
    await q.query("update usuarios set areas = '{wip,yield,fallas}' where usuario = 'demo'");

    // lo de otra cuenta no se lee ni se borra, aunque se sepa su número
    await q.query("insert into reparaciones (dueno, prueba, serial, modelo, mo, estacion, tester, linea, codigo, descripcion, rc, rc_desc, refdes, pn, archivo, usuario) values ('jefa.prueba', '2026-12-01', 'S1', 'M1', 'O1', 'FT', '', '', 'E1', '', '', '', '', '', 'qc.csv', 'x')");
    const { rows: [corte] } = await q.query("insert into wip_cortes (archivo, usuario, corte, piezas, terminadas, resumen, dueno) values ('w', 'x', '2026-12-01 08:00', 0, 0, '[]', 'jefa.prueba') returning id");
    const { rows: [resp] } = await q.query("insert into yield_respaldos (motivo, usuario, datos) values ('manual', 'jefa.prueba', '{}') returning id");
    const { rows: [job] } = await q.query("insert into ingesta_trabajos (id, dueno, tipo) values (gen_random_uuid(), 'jefa.prueba', 'QC') returning id");
    assert.deepEqual([await lee(`wip/cortes?id=${corte.id}`), await lee(`v1/metrics/wip?id=${corte.id}`), await lee(`respaldos?id=${resp.id}`), await manda('respaldos', { accion: 'restaurar', id: resp.id }), await lee(`v1/jobs/${job.id}`)], [404, 404, 404, 404, 404]);
    const borra = await fetch(`${B}/api/reparaciones?archivo=qc.csv&dueno=jefa.prueba`, { method: 'DELETE', headers: h });
    assert.deepEqual([(await borra.json()).borradas, (await (await fetch(`${B}/api/reparaciones`, { headers: h })).json()).filas, await lee(`wip/cortes?id=${corte.id}`, jefa)], [0, [], 200]);

    // datos malos, también de un administrador: siempre 4xx con su explicación, nunca «Error del servidor»
    await q.query("update usuarios set admin = true, mfa = 'x' where usuario = 'jefa.prueba'");
    const nulo = 'x\u0000', acciones = [undefined, 'crear', 'borrar', 'restaurar', 'cerrar', 'pedir', 'dar', 'quitar', 'enlace', 'editar'];
    const malos = ['null', '[]', '5', '{', '', ...acciones.flatMap((accion) => [{ accion, id: 9e18, carga: 9e18, sid: nulo, usuario: nulo, nombre: nulo, texto: nulo, tipo: 'X_\u0000', clave: nulo, para: nulo, grafica: nulo, dueno: nulo, lector: nulo, archivo: nulo, modelos: [nulo], areas: [nulo] },
      { accion, id: {}, carga: [], sid: {}, usuario: [], nombre: 5, texto: {}, tipo: [], clave: {}, para: 7, filas: [null], rows: [null], headers: [null], resumen: [null], detalle: [null], tiempos: [null], corte: '2026-02-31 10:00' }])].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
    const consultas = ['?id=99999999999999999999', '?id=abc', '?desde=2026-02-31&hasta=2026-02-31', '?desde=x', '?archivo=%00&corte=%00&dueno=%00&con=%00&grafica=%00&nombre=%00&tipo=%00'], fallas = [];
    const ve = async (r, que, res) => { const t = await res.text(); if (res.status >= 500 || (res.status >= 400 && !JSON.parse(t).error)) fallas.push(`${r} ${que.slice(0, 80)} → ${res.status}`); };
    for (const x of [h, jefa]) await Promise.all([...Object.keys(RUTAS), ...SIN_CUENTA.filter((r) => r !== 'logout' && r !== 'salud')].map(async (r) => {
      for (const c of consultas) await ve(r, c, await fetch(`${B}/api/${r}${c}`, { headers: x }));
      for (const body of malos) await ve(r, body, await fetch(`${B}/api/${r}`, { method: 'POST', headers: { ...x, 'content-type': 'application/json' }, body }));
    }));
    assert.deepEqual(fallas, []);

    // una pantalla de piso (enlace sin contraseña) solo lee el WIP de su dueño
    const pan = (c) => post('/api/pantallas', { nombre: 'tv-prueba', ...c }, jefa); assert.equal((await pan({ accion: 'crear' })).status, 200);
    const { k } = await (await pan({ accion: 'enlace' })).json(), e = await post('/api/pantallas/entrar', { nombre: 'tv-prueba', k }, { 'x-forwarded-for': '10.15.0.3' });
    const tv = { cookie: e.headers.get('set-cookie').split(';')[0], 'x-yc-pantalla': '1' }, puede = ['wip/cortes', 'wip/hxh', 'wip/dias', 'wip/flujo', 'wip/rutas'];
    assert.deepEqual(await cada(async (r) => [await lee(r, tv), await manda(r, {}, tv)]), await cada((r, [, get]) => [puede.includes(r) ? get : 403, 403]));
  } finally { delete process.env.ENABLE_DISJUNCTIVE_GRAPH; }
});

// El texto exacto de cada respuesta de WIP, congelado con la 2.79.0 (server/contrato-wip.json). Lo que cambia en cada corrida (id, horas, versión) va como «*».
// Solo si se cambia el contrato a propósito: ACTUALIZAR_CONTRATO=1 npm run test:db
async function contratoWip() {
  await q.query("update usuarios set admin = false, debe_cambiar = false, mfa = null, areas = '{wip,yield,fallas}' where usuario in ('demo', 'jefa.prueba'); delete from intentos");
  const h = { cookie: (await entrar('demo', CLAVE, '10.14.0.1')).headers.get('set-cookie').split(';')[0] }, jefa = { cookie: (await entrar('jefa.prueba', 'temporal-de-prueba', '10.14.0.2')).headers.get('set-cookie').split(';')[0] }, out = {};
  await q.query("update usuarios set admin = true, mfa = 'secreto' where usuario = 'jefa.prueba'");
  await q.query('truncate wip_cortes, wip_hxh, wip_hxh_dias, wip_sub_dias, wip_vinc_cargas, wip_totales, wip_vinculos, wip_rutas, wip_flujo');
  await q.query(`insert into wip_flujo (archivo, usuario, pasos) values ('f.xlsx', 'sistema', '[{"stage":"E1","board":"B1","model":"M1","station":"A"}]')`);
  const anota = async (nombre, r) => { out[nombre] = `${r.status} ${(await r.text()).replace(/"(id|subida|guardada|guardado_en|version|job_id)":("[^"]*"|\d+)/g, '"$1":"*"')}`; };
  const ve = (ruta) => fetch(B + ruta, { headers: h }).then((r) => anota(`GET ${ruta}`, r)), manda = (nombre, ruta, c, x = h) => post(ruta, c, x).then((r) => anota(`POST ${ruta} · ${nombre}`, r));
  const pieza = (i, station, at) => ({ serial: `S${i}`, model: 'M1', mo: 'O1', station, prev: '', at, hours: 1, blocked: i === 0 }), corte = (hora, est) => ({ archivo: `${hora}.xlsx`, corte: `2026-12-01 ${hora}`, piezas: 6, terminadas: 1,
    resumen: [{ estacion: 'A', modelo: 'M1', piezas: 5, bloqueadas: 1, horas: 1, max: 1 }, { estacion: 'B28M', modelo: 'M1', piezas: 1, bloqueadas: 0, horas: 1, max: 1 }],
    detalle: Array.from({ length: 6 }, (_, i) => (i < 2 ? pieza(i, est, `2026-12-01 ${hora}:00`) : pieza(i, 'A', '2026-12-01 07:30:00'))), fin: [pieza(9, 'STOCKIN', '2026-12-01 07:00:00')] });
  await manda('primero', '/api/wip/cortes', corte('08:00', 'A')); await manda('siguiente', '/api/wip/cortes', corte('09:00', 'R_A')); await manda('repetido', '/api/wip/cortes', corte('09:00', 'R_A')); await manda('antiguo', '/api/wip/cortes', corte('07:00', 'A'));
  await manda('mal', '/api/wip/cortes', {}); await manda('sin base', '/api/wip/cortes', { ...corte('10:00', 'B'), base: { archivo: 'no', corte: '2026-12-01 01:00' }, quitar: [], total: [6, 1] });
  await ve('/api/wip/cortes'); const { rows: [{ id }] } = await q.query("select id from wip_cortes where corte like '%09:00%'");
  for (const x of ['', '&detalle=1']) await fetch(`${B}/api/wip/cortes?id=${id}${x}`, { headers: h }).then((r) => anota(`GET /api/wip/cortes?id=*${x}`, r));
  await ve('/api/wip/hxh?desde=2026-12-01%2007&hasta=2026-12-01%2010'); await ve('/api/wip/hxh'); await ve('/api/wip/dias?desde=2026-12-01&hasta=2026-12-01'); await ve('/api/wip/dias');
  const ruta = { model: 'RUTA', estaciones: [{ station: 'A', rep: true }, { station: 'B', rep: false }, { station: 'C', rep: false }], retornos: [['R_A', 'B']], saltos: [['A', 'C']] };
  await manda('sin permiso', '/api/wip/rutas', ruta); await manda('guardar', '/api/wip/rutas', ruta, jefa); await manda('mal', '/api/wip/rutas', { ...ruta, saltos: [['X', 'Y']] }, jefa); await ve('/api/wip/rutas'); await ve('/api/wip/flujo');
  const sub = { corte: '2026-12-01 10:00', vinculos: '2026-12-01 10:00', filas: [{ modelo: 'M1', orden: 'O1', stock: 3, proceso: 2, rep: 1, hold: 0, consumidas: 4, sin_iniciar: null }] };
  await manda('día', '/api/wip/sub', sub); await ve('/api/wip/sub?desde=2026-12-01'); await manda('carga', '/api/wip/vinculos', { corte: '2026-12-01 10:00', stockin: 5, assy: 7 }); await ve('/api/wip/vinculos?desde=2026-12-01');
  await manda('guardar', '/api/wip/enlaces', { nombre: 'v.xlsx', cargado: '2026-12-02 10:00:00', headers: ['SERIAL_NUMBER', 'MODEL_NAME', 'SN_LINK'], rows: [['S1', 'M1', 'T1']] }); await ve('/api/wip/enlaces'); await ve('/api/wip/enlaces?desde=2026-12-03');
  const cols = ['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'WIP_GROUP', 'IN_STATION_TIME', 'HOUR', 'ERROR_FLAG', 'SHIP_NO'];
  await manda('guardar', '/api/wip/total', { corte: '2026-12-01 10:00', nombre: 't.xlsx', cargado: '2026-12-03 10:00:00', headers: cols, rows: [cols.map(() => 'x')] }); await ve('/api/wip/total');
  for (const r of ['enlaces', 'total', 'sub']) await fetch(`${B}/api/wip/${r}`, { method: 'DELETE', headers: h }).then((x) => anota(`DELETE /api/wip/${r}`, x));
  await manda('encargo', '/api/v1/ingest?tipo=WIP', corte('11:00', 'B')); await manda('tipo', '/api/v1/ingest?tipo=NO', {});
  for (const m of ['wip', 'hxh']) await ve(`/api/v1/metrics/${m}?archivo=09:00.xlsx&corte=2026-12-01%2009:00`);
  await ve('/api/wip/otra'); await fetch(`${B}/api/wip/cortes`).then((r) => anota('GET /api/wip/cortes · sin sesión', r));
  return out;
}
test('el contrato de WIP es idéntico con ENABLE_DISJUNCTIVE_GRAPH apagado y encendido', async () => {
  const ref = new URL('./contrato-wip.json', import.meta.url);
  try {
    for (const valor of ['', 'true']) {
      await parar(); process.env.ENABLE_DISJUNCTIVE_GRAPH = valor; await arrancar('1');
      const hoy = await contratoWip();
      if (!valor && process.env.ACTUALIZAR_CONTRATO) writeFileSync(ref, `${JSON.stringify(hoy, null, 1)}\n`);
      assert.deepEqual(hoy, JSON.parse(readFileSync(ref, 'utf8')));
      const h = { cookie: (await entrar('demo', CLAVE, '10.14.0.3')).headers.get('set-cookie').split(';')[0] }, U = '/api/wip/graph', tiempos = [{ station: 'A', segundos: 60 }, { station: 'B', segundos: 30 }];
      const pide = async (cual, c, x = h) => { const r = await post(`${U}/${cual}`, c, x); return [r.status, await r.json()]; }, salud = await (await fetch(`${B}${U}/health`, { headers: h })).json();
      if (!valor) { // apagado: solo contesta health
        assert.deepEqual([salud, (await pide('disjunctive', { tiempos }))[0], (await pide('schedule', {}))[0], (await fetch(`${B}${U}/tiempos`, { headers: h })).status, (await pide('tiempos', { tiempos }))[0]], [{ schemaVersion: 1, mode: 'legacy', enabled: false }, 404, 404, 404, 404]);
        continue;
      }
      assert.deepEqual(salud, { schemaVersion: 1, mode: 'disjunctive', enabled: true });
      await q.query('truncate wip_cortes, wip_hxh, wip_hxh_dias');
      const pz = (serial, mo, station) => ({ serial, model: 'M1', mo, station, prev: '', at: '2026-12-01 07:30:00', hours: 1, blocked: false }), detalle = [pz('S1', 'O1', 'A'), pz('S2', 'O1', 'B'), pz('S3', 'O2', 'A'), pz('S4', 'O2', 'R_A'), pz('S5', 'O2', 'C')];
      assert.equal((await post('/api/wip/cortes', { archivo: 'g.xlsx', corte: '2026-12-01 12:00', piezas: 5, terminadas: 0, fin: [], detalle, resumen: [{ estacion: 'A', modelo: 'M1', piezas: 5, bloqueadas: 0, horas: 1, max: 1 }] }, h)).status, 200);
      const [ok, { graph, fuera, corte }] = await pide('disjunctive', { tiempos }), [ok2, r] = await pide('schedule', { graph, rule: 'FIFO' });
      assert.deepEqual([ok, corte.archivo, graph.nodes.length, graph.conjunctiveArcs.length, graph.disjunctiveArcs.length, fuera], [200, 'g.xlsx', 3, 1, 1, { noLinea: 1, sinTiempo: { C: 1 }, sinOrden: 0 }]);
      assert.deepEqual([ok2, r.schemaVersion, r.mode, r.makespan, r.topologicalOrder.length, Object.keys(r.orientations)], [200, 1, 'disjunctive', 2, 3, ['d0']]);
      const mo = graph.nodes[0].jobId.split('|')[0];
      assert.deepEqual([(await pide('schedule', { graph, priority: mo }))[1].mode, await pide('schedule', { graph, priority: 'NO-ESTA' })], ['disjunctive', [422, { error: 'La orden NO-ESTA no tiene lotes en este grafo' }]]);
      const ciclo = { ...graph, conjunctiveArcs: [...graph.conjunctiveArcs, { ...graph.conjunctiveArcs[0], id: 'x', from: graph.conjunctiveArcs[0].to, to: graph.conjunctiveArcs[0].from }] }, crudo = (body) => fetch(`${B}${U}/schedule`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body }).then((x) => x.status);
      assert.deepEqual([(await pide('schedule', { graph: ciclo })), (await pide('schedule', {}))[0], (await pide('schedule', { graph, rule: 'X' }))[0], await crudo('null'), await crudo('{')], [[422, { error: 'El grafo tiene un ciclo' }], 422, 422, 422, 422]);
      assert.deepEqual([(await pide('disjunctive', {}))[0], (await pide('disjunctive', { tiempos: [{ station: 'Z', segundos: 1 }] }))[0], (await pide('disjunctive', { id: 2147483647, tiempos }))[0], (await pide('otra', {}))[0], (await fetch(`${B}${U}/schedule`, { headers: h })).status, (await pide('schedule', {}, {}))[0]], [422, 422, 404, 404, 405, 401]);
      // tiempos en la base: los lee la cuenta, los cambia un administrador y sin mandarlos el grafo usa los guardados
      const leer = async () => (await (await fetch(`${B}${U}/tiempos`, { headers: h })).json()).tiempos;
      assert.deepEqual([(await pide('tiempos', { tiempos }))[0], await leer(), (await pide('disjunctive', {}))[0]], [403, [], 422]);
      await q.query("update usuarios set admin = true where usuario = 'demo'");
      const jefe = { cookie: (await entrar('demo', CLAVE, '10.14.0.5')).headers.get('set-cookie').split(';')[0] };
      await q.query("update usuarios set mfa = 'x' where usuario = 'demo'");
      assert.deepEqual([(await pide('tiempos', { tiempos }, jefe))[0], (await pide('tiempos', { tiempos: [] }, jefe))[0], await leer(), (await pide('disjunctive', {}))[1].graph?.nodes.length], [200, 422, tiempos, 3]);
      await q.query("update usuarios set admin = false, mfa = null where usuario = 'demo'");
      const chat = async (body, hh = h) => (await fetch(`${B}/api/ml/chat`, { method: 'POST', headers: { ...hh, 'content-type': 'application/json' }, body })).status;
      const una = await (await fetch(`${B}/api/ml/chat`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: '{"pregunta":"hola"}' })).json();
      assert.deepEqual([una.tema, await chat('{}'), await chat('null'), await chat('{'), await chat('{"pregunta":"hola"}', {}), (await fetch(`${B}/api/ml/chat`, { headers: h })).status], ['sin-wip', 422, 422, 422, 401, 405]);
      await q.query("update usuarios set areas = '{yield}' where usuario = 'demo'"); assert.deepEqual([(await pide('disjunctive', { tiempos }))[0], await chat('{"pregunta":"hola"}')], [403, 403]);
    }
  } finally { delete process.env.ENABLE_DISJUNCTIVE_GRAPH; }
});

test('sin DEMO=1 la cuenta de prueba no entra y sus sesiones se cierran', async () => {
  const cookie = (await entrar('demo', CLAVE)).headers.get('set-cookie').split(';')[0];
  await parar(); await arrancar('');
  assert.equal((await entrar('demo', CLAVE)).status, 403);
  assert.equal((await fetch(`${B}/api/me`, { headers: { cookie } })).status, 401);
});
