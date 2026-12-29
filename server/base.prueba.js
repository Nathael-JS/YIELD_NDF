// Servidor real contra una base desechable: TEST_DATABASE_URL=postgres://…/algo_test npm run test:db
// No corre con `npm test`: necesita PostgreSQL. Crea tablas y cuentas; el nombre de la base debe terminar en «_test».
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import pg from 'pg';

const URL_BASE = process.env.TEST_DATABASE_URL ?? '', PORT = 3989, B = `http://127.0.0.1:${PORT}`;
assert.match(new URL(URL_BASE || 'x:').pathname, /_test$/, 'TEST_DATABASE_URL debe apuntar a una base desechable cuyo nombre termine en «_test»');
const q = new pg.Client(URL_BASE), CLAVE = 'yield2026';
let srv;
const arrancar = async (DEMO) => {
  srv = spawn(process.execPath, ['server/index.js'], { stdio: 'ignore', env: { ...process.env, DATABASE_URL: URL_BASE, MIGRATION_URL: '', PORT, DEMO, SESSION_SECRET: 'solo-para-pruebas', ADMIN_USER: 'jefa.prueba', ADMIN_PASSWORD: 'temporal-de-prueba' } });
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

test('una conexión que cierra la base no tumba el servidor', async () => {
  await fetch(`${B}/api/salud`);
  await q.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await fetch(`${B}/api/salud`)).status, 200);
});

test('sin DEMO=1 la cuenta de prueba no entra y sus sesiones se cierran', async () => {
  const cookie = (await entrar('demo', CLAVE)).headers.get('set-cookie').split(';')[0];
  await parar(); await arrancar('');
  assert.equal((await entrar('demo', CLAVE)).status, 403);
  assert.equal((await fetch(`${B}/api/me`, { headers: { cookie } })).status, 401);
});
