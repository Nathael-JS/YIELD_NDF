// WIP · Hora por hora, vista «Comparar días»: producción por hora (piezas que avanzaron, HxH) de un día contra otro, o de una semana contra otra (promedio de
// sus días con datos), por turno y por usuario. Sale de wip_hxh_dias: el HxH de cada día queda guardado aunque se vacíen los cortes.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart } from '../../components/charts.tsx';
import { Badge, Button, Segmented, Select, Esqueleto } from '../../components/ui.tsx';
import { TURNOS } from '../../lib/tiempos.ts';
import { loadWipCortes, loadWipDias, type WipDia } from '../../lib/db.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { comparar, semana } from '../../lib/wip.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import { n, VistasHoras } from './wipParts.tsx';

const OPCIONES: { value: 'T1' | 'T2' | 'dia'; label: string }[] = [{ value: 'T1', label: TURNOS.T1.corto }, { value: 'T2', label: TURNOS.T2.corto }, { value: 'dia', label: 'Todo el día' }];
const HORAS = { T1: [7, 8, 9, 10, 11, 12, 13, 14], T2: [15, 16, 17, 18, 19, 20, 21, 22], dia: Array.from({ length: 24 }, (_, i) => i) };
const hoy = () => new Date().toISOString().slice(0, 10), haceDias = (k: number) => new Date(Date.now() - k * 864e5).toISOString().slice(0, 10);
const fecha = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;

/** `dueno`: de quién muestra el HxH (pantallas de piso). */
export default function Comparativas({ dueno }: { dueno?: string } = {}) {
  const usuario = useApp((s) => s.cuenta.usuario);
  const [duenos, setDuenos] = useState<{ value: string; label: string }[]>([]), [quienDe, setQuien] = useFiltro<string | undefined>(dueno ? null : 'wip-comp-quien', dueno);
  const [dias, setDias] = useState<WipDia[]>(), [fallo, setFallo] = useState<string>();
  const [cambiar, setCambiar] = useState(false);
  // la pantalla de piso (con `dueno`) no recuerda nada
  const [{ modo, turno, a, b }, setF] = useFiltro<{ modo: 'dias' | 'semanas'; turno: 'T1' | 'T2' | 'dia'; a: string; b: string }>(dueno ? null : 'wip-comp', { modo: 'dias', turno: 'T1', a: '', b: '' });
  const pon = (x: Partial<{ modo: 'dias' | 'semanas'; turno: 'T1' | 'T2' | 'dia'; a: string; b: string }>) => setF((f) => ({ ...f, ...x }));
  // los dueños visibles salen del listado de cortes (el servidor solo da los propios, los compartidos y, al administrador, todos)
  useEffect(() => { loadWipCortes().then((cs) => setDuenos([...new Map(cs.map((c) => [c.dueno, c.usuario])).entries()].map(([value, nombre]) => ({ value, label: value ? `${nombre} (${value})${value === usuario ? ' · tú' : ''}` : 'Sin dueño (antes de 0.61)' }))), () => {}); }, [usuario]);
  const quien = dueno ?? (duenos.some((x) => x.value === quienDe) ? quienDe : undefined), de = quien ?? (duenos.some((x) => x.value === usuario) ? usuario : duenos[0]?.value);
  useEffect(() => { if (de === undefined) return;
    let vivo = true; setDias(undefined); setFallo(undefined);
    loadWipDias(haceDias(120), hoy(), de).then((x) => vivo && setDias(x), (e) => vivo && setFallo(e.message));
    return () => { vivo = false; };
  }, [de]);
  // días con datos (de más nuevo a más viejo) y sus semanas
  const fechas = useMemo(() => [...new Set((dias ?? []).filter((x) => x.avance || x.en_proceso != null).map((x) => x.hora.slice(0, 10)))].sort().reverse(), [dias]);
  const semanas = useMemo(() => { const m = new Map<string, { label: string; fs: string[] }>(); for (const f of fechas) { const [k, label] = semana(`${f} 00:00`); (m.get(k) ?? m.set(k, { label, fs: [] }).get(k)!).fs.push(f); } return [...m].map(([value, x]) => ({ value, label: x.label, fs: x.fs })); }, [fechas]);
  const ops = modo === 'dias' ? fechas.map((f) => ({ value: f, label: fecha(f) })) : semanas.map((s) => ({ value: s.value, label: `${s.label} · ${s.fs.length} día${s.fs.length === 1 ? '' : 's'}` }));
  const va = a && ops.some((o) => o.value === a) ? a : ops[0]?.value ?? '', vb = b && ops.some((o) => o.value === b) ? b : ops[1]?.value ?? ops[0]?.value ?? '';
  const fsDe = (v: string) => (modo === 'dias' ? [v] : semanas.find((s) => s.value === v)?.fs ?? []);
  const hs = HORAS[turno].map((h) => String(h).padStart(2, '0'));
  const filas = comparar(dias ?? [], fsDe(va), fsDe(vb), hs).filter((x) => turno !== 'dia' || x.a || x.b);
  const ta = filas.reduce((t, x) => t + x.a, 0), tb = filas.reduce((t, x) => t + x.b, 0), nombre = (v: string) => ops.find((o) => o.value === v)?.label.split(' · ')[0] ?? v;
  return (
    <>
      <PageHead title="Hora por hora" sub="Piezas que avanzaron por hora, un día o una semana contra otra"><VistasHoras /></PageHead>
      {/* simple (0.90): la respuesta en una frase; los días o semanas se cambian a pedido. */}
      {!!ops.length && (
        <section className="app-db-hola" aria-label="Resumen">
          <div>
            <p className="app-db-frase" role="status">{va === vb ? <>En {nombre(va)} avanzaron <em>{n(ta)} piezas</em>; hace falta otro {modo === 'dias' ? 'día' : 'semana'} con datos para comparar</> : <>{nombre(va)} {ta === tb ? <>avanzó lo mismo que {nombre(vb)}</> : <>avanzó <em className={ta < tb ? 'is-warn' : undefined}>{n(Math.abs(ta - tb))} piezas {ta > tb ? 'más' : 'menos'}</em> que {nombre(vb)}</>}{tb && ta !== tb ? ` (${ta > tb ? '+' : ''}${Math.round(((ta - tb) / tb) * 1000) / 10} %)` : ''}</>}.</p>
            <p className="app-muted">{n(ta)} contra {n(tb)} piezas · {modo === 'semanas' ? 'promedio por hora de los días con datos' : OPCIONES.find((t) => t.value === turno)!.label} · horas sin movimiento {filas.filter((x) => !x.a).length} / {filas.filter((x) => !x.b).length}</p>
          </div>
          <div className="yc-row"><Button aria-expanded={cambiar} onClick={() => setCambiar(!cambiar)}>{modo === 'dias' ? 'Cambiar días' : 'Cambiar semanas'}</Button></div>
        </section>
      )}
      {/* sin días se deja a la vista: el administrador elige otro dueño desde aquí */}
      {(cambiar || (dias !== undefined && !ops.length && duenos.length > 1)) && (
        <section className="yc-card app-db-head" aria-label="Qué comparar">
          {duenos.length > 1 && <Select label="HxH de" value={de ?? ''} onChange={(x) => setQuien(x)} options={duenos} />}
          {!!ops.length && <>
            <Select label={modo === 'dias' ? 'Día A' : 'Semana A'} value={va} onChange={(x) => pon({ a: x })} options={ops} />
            <Select label={modo === 'dias' ? 'Día B' : 'Semana B'} value={vb} onChange={(x) => pon({ b: x })} options={ops} />
          </>}
        </section>
      )}
      <section className="yc-card app-hh-bar" aria-label="Comparar y horas">
        <Segmented label="Comparar" value={modo} onChange={(x) => pon({ modo: x, a: '', b: '' })} options={[{ value: 'dias', label: 'Días' }, { value: 'semanas', label: 'Semanas' }]} />
        <Segmented label="Horas" value={turno} onChange={(x) => pon({ turno: x })} options={OPCIONES} />
      </section>
      {fallo && <p className="app-muted" role="alert"><Badge tone="bad">Error</Badge> {fallo}</p>}
      {dias === undefined ? <Esqueleto /> : !ops.length ? (
        <p className="yc-card app-empty">Faltan datos para comparar. Carga al menos dos WIP del mismo día en <Link to="/wip/carga">Cargar archivos</Link>.</p>
      ) : (
        <>
          <section className="yc-card yc-pad app-anim" aria-label="Gráfica comparativa">
            <BarChart title={`Piezas que avanzaron por hora · ${nombre(va)} contra ${nombre(vb)}`} subtitle={modo === 'semanas' ? 'Promedio por hora de los días con datos de cada semana' : OPCIONES.find((t) => t.value === turno)!.label}
              categories={filas.map((x) => `${x.h}:00`)} series={[{ name: nombre(va), values: filas.map((x) => x.a), tone: 'pass' }, { name: nombre(vb), values: filas.map((x) => x.b), tone: 'second' }]} yLabel="Piezas" />
          </section>
          <details className="yc-card app-db-mas">
            <summary><span><b>Tabla por hora</b> · {nombre(va)}, {nombre(vb)} y la diferencia</span></summary>
            <div className="app-db-mas-body"><div className="yc-table-wrap">
              <table className="yc-table">
                <thead><tr><th>Hora</th><th className="num">{nombre(va)}</th><th className="num">{nombre(vb)}</th><th className="num">Diferencia</th></tr></thead>
                <tbody>{filas.map((x) => <tr key={x.h}><td className="app-mono">{x.h}:00</td><td className="num">{n(x.a)}</td><td className="num">{n(x.b)}</td>
                  <td className={`num ${x.a > x.b ? 'app-hh-d is-up' : x.a < x.b ? 'app-hh-d is-down' : ''}`}>{x.a - x.b > 0 ? '+' : ''}{n(x.a - x.b)}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="app-muted">Cuenta las piezas que avanzaron de una estación a otra, por su hora de llegada (HxH). Entre más WIP total se carguen en el día (uno por hora), más exacta es la comparación.</p></div>
          </details>
        </>
      )}
    </>
  );
}
