// Robot del sitio externo, por partes. Parte 1: saber si la laptop de planta está en línea y ver una página a distancia (vista en vivo),
// sin tareas ni pasos guardados. El robot corre en la laptop (robot/), no en el servidor.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { Badge, Button, type Tone } from '../components/ui.tsx';
import { loadSaludRobot, loadVivo, vivoAccion, type RobotOrden, type RobotSalud, type RobotVivo } from '../lib/db.ts';
import { useApp } from '../store.ts';

const fecha = (s: string | number | null | undefined) => (s ? new Date(s).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—');
// iguales a robot/pasos.mjs (ese archivo es del robot y del servidor)
const TECLAS = ['Enter', 'Tab', 'Escape', 'Backspace', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'], VISTA = { width: 1366, height: 768 };
/** Estado de la vista: cerrada, esperando al robot, con cuadros recientes (página alcanzada), cerrando o sin alcanzar. */
const vistaEstado = (v: RobotVivo | null | undefined): [Tone, string] => !v || (v.fin && !v.error) ? ['neutral', 'Cerrada'] : v.fin ? ['bad', 'No se alcanzó'] : v.cerrar ? ['warn', 'Cerrando'] : v.hace !== null && v.hace < 10e3 ? ['ok', 'Página alcanzada'] : ['info', 'Esperando al robot'];

export default function Robot() {
  const admin = useApp((s) => s.admin);
  const [salud, setSalud] = useState<RobotSalud>(), [msg, setMsg] = useState<string>(), [vivo, setVivo] = useState<RobotVivo | null>();
  const abierta = !!vivo && !vivo.fin;
  useEffect(() => { const leer = () => document.hidden || loadSaludRobot().then(setSalud, () => {}); leer(); const i = setInterval(leer, 15e3); return () => clearInterval(i); }, []);
  useEffect(() => { // la vista abierta se pide seguido (es lo que la mantiene viva en el servidor); cerrada, cada 5 s
    if (!admin) return;
    const leer = () => document.hidden || loadVivo().then((r) => setVivo(r.vivo), () => {});
    leer(); const i = setInterval(leer, abierta ? 700 : 5e3); return () => clearInterval(i);
  }, [admin, abierta]);
  const vAct = (a: Parameters<typeof vivoAccion>[0]) => vivoAccion(a).then(() => { setMsg(undefined); return loadVivo().then((r) => setVivo(r.vivo)); }).catch((err: Error) => setMsg(err.message));
  const sc = salud?.scheduler, enLinea = sc?.state === 'running', ve = vistaEstado(vivo), up = sc?.uptimeSeconds ?? 0;
  return (
    <>
      <section className="yc-card yc-pad app-sec" aria-labelledby="rb-t">
        <h2 id="rb-t" className="app-h3">Robot del sitio externo</h2>
        <p className="app-muted">Corre en la laptop de planta y abre el sitio en su navegador. Aquí se ve si la laptop está en línea y si alcanza una página.</p>
        <dl className="app-robot-estado">
          <div><dt>Laptop</dt><dd>{sc ? <Badge tone={enLinea ? 'ok' : 'bad'}>{enLinea ? 'En línea' : 'Desconectado'}</Badge> : '—'}</dd>
            {sc && admin && <dd className="app-muted">{enLinea ? `encendido hace ${up < 3600 ? `${Math.round(up / 60)} min` : `${Math.round(up / 3600)} h`}` : `último aviso ${fecha(sc.lastSeen)}`}</dd>}</div>
          {admin && <div><dt>Vista en vivo</dt><dd><Badge tone={ve[0]}>{ve[1]}</Badge></dd>{abierta && <dd className="app-muted">{`por ${vivo.por} · desde ${fecha(vivo.desde)}`}</dd>}</div>}
          {admin && salud?.browser && <div><dt>Navegador</dt><dd className="app-muted">{`Playwright ${salud.browser.playwrightVersion} · ${salud.browser.chromiumAvailable ? 'Chromium listo' : 'sin Chromium'}`}</dd></div>}
        </dl>
        {admin && sc?.db === 'error' && <p><Badge tone="bad">Base con error</Badge></p>}
        {msg && <p className="app-muted" role="status"><Badge tone="bad">Robot</Badge> {msg}</p>}
      </section>
      {admin && <Vivo vivo={vivo} abierta={abierta} enLinea={enLinea} vAct={vAct} />}
    </>
  );
}

/** Vista en vivo: el cuadro que manda el robot; clic, rueda y teclado sobre él se vuelven órdenes. Nada se graba ni se guarda. */
function Vivo({ vivo, abierta, enLinea, vAct }: { vivo: RobotVivo | null | undefined; abierta: boolean; enLinea: boolean; vAct: (a: Parameters<typeof vivoAccion>[0]) => unknown }) {
  const [dir, setDir] = useState(''), [ir, setIr] = useState(''), buf = useRef(''), tm = useRef(0), rueda = useRef(0), img = useRef<HTMLImageElement>(null);
  const orden = (o: RobotOrden) => vAct({ accion: 'orden', orden: o });
  const clic = (ev: MouseEvent<HTMLImageElement>) => { const r = ev.currentTarget.getBoundingClientRect(); orden({ tipo: 'clic', x: (ev.clientX - r.left) * VISTA.width / r.width, y: (ev.clientY - r.top) * VISTA.height / r.height }); };
  const soltar = () => { clearTimeout(tm.current); if (buf.current) orden({ tipo: 'texto', texto: buf.current }); buf.current = ''; };
  const tecla = (ev: KeyboardEvent) => { // las letras se juntan y van en una sola orden (hasta 500); las teclas especiales, solas y después del texto
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key.length === 1) { buf.current += ev.key; clearTimeout(tm.current); if (buf.current.length >= 500) soltar(); else tm.current = window.setTimeout(soltar, 300); }
    else if (TECLAS.includes(ev.key)) { soltar(); orden({ tipo: 'tecla', tecla: ev.key }); }
    else return;
    ev.preventDefault();
  };
  useEffect(() => { // rueda: no pasiva para que no se mueva la página del panel; una orden cada 200 ms como mucho
    const el = img.current; if (!el) return;
    const fn = (ev: WheelEvent) => { ev.preventDefault(); if (Date.now() - rueda.current > 200) { rueda.current = Date.now(); orden({ tipo: 'rueda', dy: Math.max(-3000, Math.min(3000, ev.deltaY * 3)) }); } };
    el.addEventListener('wheel', fn, { passive: false }); return () => el.removeEventListener('wheel', fn);
  });
  const abrir = (ev: FormEvent) => { ev.preventDefault(); vAct({ accion: 'abrir', url: dir }); };
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="rb-v">
      <h2 id="rb-v" className="app-h3">Vista en vivo</h2>
      {!abierta ? (
        <>
          <p className="app-muted">El robot abre la dirección en su navegador y aquí se ve como una pestaña: haz clic, usa la rueda y escribe sobre la imagen. Nada de lo que se ve se guarda.</p>
          {!enLinea && <p><Badge tone="warn">Robot desconectado</Badge> La vista abre cuando la laptop vuelva a estar en línea.</p>}
          {vivo?.error && <p><Badge tone="bad">No se alcanzó</Badge> {vivo.error}</p>}
          <form className="app-wip-filters" onSubmit={abrir}>
            <label className="yc-field app-wip-win">Dirección<input className="yc-input app-mono" required maxLength={500} placeholder="https://" value={dir} onChange={(x) => setDir(x.target.value)} /></label>
            <Button type="submit">Abrir</Button>
          </form>
        </>
      ) : (
        <>
          <form className="app-robot-barra" onSubmit={(ev) => { ev.preventDefault(); orden({ tipo: 'ir', url: ir }); }}>
            <input className="yc-input app-mono" aria-label="Dirección" maxLength={500} placeholder={vivo?.pagina || 'https://'} value={ir} onChange={(x) => setIr(x.target.value)} />
            <Button type="submit" variant="secondary">Ir</Button>
            <Button variant="secondary" onClick={() => orden({ tipo: 'cred', campo: 'usuario' })}>Escribir usuario</Button>
            <Button variant="secondary" onClick={() => orden({ tipo: 'cred', campo: 'clave' })}>Escribir contraseña</Button>
            <Button onClick={() => vAct({ accion: 'cerrar' })} disabled={vivo?.cerrar}>Cerrar vista</Button>
          </form>
          {vivo?.cuadro
            ? <img ref={img} className="app-robot-vivo" tabIndex={0} src={`data:image/jpeg;base64,${vivo.cuadro}`} alt={vivo.titulo || 'Página del sitio'} width={VISTA.width} height={VISTA.height} onClick={clic} onKeyDown={tecla} />
            : <div className="app-robot-vivo app-robot-vacio">{vivo?.cerrar ? 'Cerrando…' : 'Esperando al robot…'}</div>}
          <p className="app-muted">{vivo?.titulo ? `${vivo.titulo} · ` : ''}Clic en la imagen para escribir sobre ella. «Escribir usuario» y «Escribir contraseña» llenan el campo con foco con la credencial de la laptop.</p>
        </>
      )}
    </section>
  );
}
