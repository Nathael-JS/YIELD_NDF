// Hora por hora del WIP, por turno (T1 07:00–15:00, T2 15:00–22:30) o las últimas 8, 12 o 24 horas. Un listado por etapa → board →
// estación (no la ruta), con dos lecturas:
// - Avance entre cortes: por hora, las piezas de cada estación en el último corte guardado en esa hora y cuánto cambió contra el anterior
//   (FT 15 → 10: −5; las que salieron aparecen en la siguiente). Sale del resumen de cada corte (estación × modelo), sin seriales.
// - Llegadas: del último corte, cuántas llegaron en cada hora (IN_STATION_TIME) y siguen ahí; un clic abre sus seriales.
import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ampliable, Badge, Button, Segmented, Select, useCuenta, Esqueleto } from '../../components/ui.tsx';
import { loadWipCorte, loadWipHxh, type FiltrosPiso, type WipMov, type WipResumen } from '../../lib/db.ts';
import { avance, colsAnterior, desfasados, filtrar, flujoDe, lugarDe, porHora, turno, ventanaHoras, type Filtro, type VentanaHoras } from '../../lib/wip.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useFiltro } from '../../lib/filtro.ts';
import { porTurno, useDatos, type P } from './Dashboard.tsx';
import Produccion from './Produccion.tsx';
import { conIngles, useT } from '../../lib/i18n.ts';
import { useApp } from '../../store.ts';
import { FILTRO0, Filtros, n, QuitarFiltros, Seriales, VistasHoras } from './wipParts.tsx';

const VENTANAS: { value: VentanaHoras; label: string }[] = [{ value: 'T1', label: 'Turno 1 · 7–15' }, { value: 'T2', label: 'Turno 2 · 15–22:30' }, { value: '8', label: '8 h' }, { value: '12', label: '12 h' }, { value: '24', label: '24 h' }];
const VER = [{ value: 'avance' as const, label: 'Avance entre cortes' }, { value: 'reproducir' as const, label: 'Reproducir' }, { value: 'llegadas' as const, label: 'Llegadas' }];
const Reproducir = lazy(() => import('./Reproducir.tsx'));
const resumenes = new Map<number, Promise<WipResumen>>(); // un corte guardado no cambia: se pide una vez por sesión
const signo = (d: number) => (d > 0 ? `+${n(d)}` : d < 0 ? `−${n(-d)}` : '0');
const Cuenta = ({ n: x, f }: { n: number; f: (v: number) => string }) => <>{f(useCuenta(x))}</>;
const Cambio = ({ d }: { d?: number }) => (d ? <small className={`app-hh-d ${d > 0 ? 'is-up' : 'is-down'}`}>{signo(d)}</small> : null);

/** `dueno` y `pantalla` (pantallas de piso): de quién es el HxH y si arranca reproduciendo en bucle; `tabla`: solo la tabla (TV);
 * `filtros`: modelo, MO y estación elegidos en Pantallas. */
export default function Horas({ dueno, pantalla, etapa, tabla, filtros, hasta }: { dueno?: string; pantalla?: boolean; etapa?: string; tabla?: boolean; filtros?: FiltrosPiso; hasta?: number } = {}) {
  const t = useT();
  const [quien, setQuien] = useState<string | undefined>(dueno), [sel, setSel] = useState(0), { d, pasos, fallo, cortes, duenos } = useDatos(sel, quien), [paso, setPaso] = useState<number>(); // un día o turno anterior: `sel`
  const guarda = dueno === undefined && !pantalla; // las pantallas de piso traen sus filtros fijos
  const [f, setF] = useFiltro<Filtro>(guarda ? 'wip-horas' : null, { ...FILTRO0, ...filtros, stage: etapa ? [etapa] : [] }), [win, setWin] = useFiltro<VentanaHoras | undefined>(guarda ? 'wip-horas-win' : null, undefined), [ver, setVer] = useFiltro<'avance' | 'reproducir' | 'llegadas'>(guarda ? 'wip-horas-ver' : null, pantalla ? 'reproducir' : 'avance');
  const [panel, setPanel] = useState<'' | 'filtros' | 'corte'>('');
  const [cerrados, setCerrados] = useState<Set<string>>(new Set()), [abrir, setAbrir] = useState<{ titulo: string; ps: NonNullable<typeof d>['piezas'] }>();
  const [res, setRes] = useState<Map<number, WipResumen>>(new Map()), [movs, setMovs] = useState<WipMov[]>([]), [movsAnt, setMovsAnt] = useState<WipMov[]>([]);
  const v = win ?? (d && turno(d.corte) === 'T2' ? 'T2' : 'T1'); // de entrada, el turno del último corte
  const { ini, horas } = d ? ventanaHoras(d.corte, v) : { ini: 0, horas: 8 };
  const { cols } = porHora([], ini, horas);
  // el último corte de cada hora de la ventana: solo esos se piden
  // los desfasados (cargados fuera de orden) quedan fuera, salvo que se pidan
  const [verDesf, setVerDesf] = useState(false), desf = useMemo(() => desfasados(cortes), [cortes]);
  const enHoras = cortes.filter((x) => cols.includes(x.corte.slice(0, 13))), nDesf = enHoras.filter((x) => desf.has(x.id)).length;
  const enVentana = useMemo(() => cols.map((c) => enHoras.filter((x) => x.corte.slice(0, 13) === c && (verDesf || !desf.has(x.id))).sort((a, b) => b.corte.localeCompare(a.corte))[0]).filter(Boolean), [cortes, cols.join(), verDesf, desf]);
  const colDesf = new Set(enVentana.filter((c) => desf.has(c.id)).map((c) => c.corte.slice(0, 13)));
  useEffect(() => {
    let vivo = true;
    Promise.all(enVentana.map((c) => (resumenes.get(c.id) ?? resumenes.set(c.id, loadWipCorte(c.id).then((r) => r.resumen).catch((e) => { resumenes.delete(c.id); throw e; })).get(c.id)!).then((r) => [c.id, r] as const)))
      .then((xs) => vivo && setRes(new Map(xs)), () => {});
    return () => { vivo = false; };
  }, [enVentana]);
  // de un turno pasado, solo los movimientos hasta su corte
  useEffect(() => {
    let vivo = true; setMovs([]); setMovsAnt([]);
    if (d) { const ca = colsAnterior(cols, v); loadWipHxh(cols[0], cols.at(-1)!, d.dueno, sel ? d.corte : undefined).then((m) => vivo && setMovs(m), () => {}); loadWipHxh(ca[0], ca.at(-1)!, d.dueno, sel ? d.corte : undefined).then((m) => vivo && setMovsAnt(m), () => {}); }
    return () => { vivo = false; };
  }, [d, cols.join(), v]);
  // Producción por hora con los mismos filtros: un movimiento cuenta si llega a una estación que pasa el filtro (sin orden)
  const [movsF, movsAntF] = useMemo(() => {
    const pasa = new Map<string, boolean>(), ok = (model: string, station: string) => pasa.get(model + '|' + station) ?? pasa.set(model + '|' + station, filtrar([{ model, mo: '', station }], pasos, { ...f, mo: [] }).ps.length > 0).get(model + '|' + station)!;
    return [movs, movsAnt].map((xs) => xs.filter((m) => m.hacia && ok(m.modelo, m.hacia)));
  }, [movs, movsAnt, pasos, f]);
  const filtrado = useMemo(() => filtrar(d?.piezas ?? [], pasos, f), [d, pasos, f]);
  // HxH: por etapa · board · estación y hora, cuántas piezas entraron y salieron (con los mismos filtros, sin orden)
  const mov = useMemo(() => {
    const m = new Map<string, { e: number; s: number }>(), lado = (station: string, model: string, hora: string, k: 'e' | 's', q: number) => {
      if (!station || !filtrar([{ model, mo: '', station }], pasos, { ...f, mo: [] }).ps.length) return;
      const l = lugarDe(pasos, model, station), key = `${l.stage}|${l.board}|${station}|${hora}`, x = m.get(key) ?? m.set(key, { e: 0, s: 0 }).get(key)!;
      x[k] += q;
    };
    for (const x of movs) { if (x.desde !== x.hacia) lado(x.desde, x.modelo, x.hora, 's', x.n); lado(x.hacia, x.modelo, x.hora, 'e', x.n); }
    return { de: (k: string, hora: string) => m.get(`${k}|${hora}`), total: movs.reduce((t, x) => t + x.n, 0) };
  }, [movs, pasos, f]);
  // resumen de cada corte con los mismos filtros (por orden no se puede: el resumen es estación × modelo); clave = etapa · board · estación
  const av = useMemo(() => {
    const filas = enVentana.filter((c) => res.has(c.id)).map((c) => {
      const rs = filtrar(res.get(c.id)!.map((r) => ({ model: r.modelo, mo: '', station: r.estacion, piezas: r.piezas })), pasos, { ...f, mo: [] }).ps;
      return { corte: c.corte, filas: rs.map((r) => { const l = lugarDe(pasos, r.model, r.station); return { k: `${l.stage}|${l.board}|${r.station}`, piezas: r.piezas, model: r.model, station: r.station }; }) };
    });
    return { a: avance(filas, cols), ubicar: filas.flatMap((x) => x.filas).map((r): P => ({ serial: '', model: r.model, mo: '', station: r.station, prev: '', at: '', hours: 0, blocked: false })) };
  }, [enVentana, res, pasos, f, cols.join()]);

  if (d === undefined) return <><PageHead title="Hora por hora"><VistasHoras /></PageHead><p className="app-muted">Cargando el último corte…</p></>;
  if (!d) return (
    <>
      <PageHead title="Hora por hora"><VistasHoras /></PageHead>
      <p className="yc-card app-empty">{fallo ? `No se pudo leer el último corte de la base (${fallo}). ` : 'Aún no hay un WIP guardado. '}Carga el reporte en <Link to="/wip/carga">Cargar archivos</Link>.</p>
    </>
  );

  const { a } = av, esAvance = ver !== 'llegadas'; // Reproducir usa los mismos datos que el avance
  // listado etapa → board → estación; en avance también las estaciones que solo traen los cortes anteriores
  const flujo = flujoDe(pasos, filtrado.ps, esAvance ? av.ubicar : []);
  const grupos = flujo.stages.flatMap((s) => s.boards.map((b) => {
    const titulo = b.board ? `${s.stage} · ${b.board}` : s.stage;
    const filas = b.stations.map((x) => {
      const k = `${s.stage}|${b.board}|${x.station}`, ps = flujo.piezasDe(s.stage, b.board, x.station);
      return { station: x.station, k, ps, serie: a.de(k), llegadas: porHora(ps, ini, horas).filas.get(x.station) };
    }).filter((x) => (esAvance ? a.claves.has(x.k) || x.ps.length || cols.some((c) => mov.de(x.k, c)) : x.ps.length));
    return { titulo, filas, piezas: filas.reduce((t, x) => t + x.ps.length, 0) };
  })).filter((g) => g.filas.length);
  const todas = grupos.flatMap((g) => g.filas);
  const llegaron = cols.map((_, i) => todas.reduce((t, x) => t + (x.llegadas?.horas[i].length ?? 0), 0));
  const tope = Math.max(1, ...todas.flatMap((x) => (esAvance ? x.serie.map((s) => s.v ?? 0) : x.llegadas?.horas.map((h) => h.length) ?? [])));
  const hora = (c: string) => `${c.slice(11, 13)}:00`;
  const fin = (xs: { v?: number }[]) => { const h = xs.filter((x) => x.v !== undefined); return h.length > 1 ? h.at(-1)!.v! - h[0].v! : undefined; };
  // HTML de lo que se ve (con los filtros de la página): tabla y producción, con filtros y reproducción dentro del archivo
  const descargar = async () => {
    const { hxhHtml } = await import('./hxhReport.ts'), { download } = await import('../../lib/download.ts');
    const filas = grupos.flatMap((g) => g.filas.map((x) => { const [stage, board] = x.k.split('|'), m = cols.map((c) => mov.de(x.k, c));
      return { stage, board, st: x.station, serie: x.serie.map((s) => s.v ?? null), e: m.map((y) => y?.e ?? 0), s: m.map((y) => y?.s ?? 0) }; }));
    const movsD = movsF.map((m) => ({ ...lugarDe(pasos, m.modelo, m.hacia), desde: m.desde, hacia: m.hacia, hora: m.hora, n: m.n }));
    const quienEs = duenos.find((x) => x.value === d.dueno)?.label.split(' · ')[0], titulo = `Hora por hora · ${VENTANAS.find((x) => x.value === v)!.label} · ${d.corte.slice(0, 10)}${quienEs ? ` · ${quienEs}` : ''}`;
    download(`hora-por-hora-${d.corte.slice(0, 10)}-${v}.html`, new Blob([(useApp.getState().idioma === 'en' ? conIngles : String)(hxhHtml({ titulo, sub: `Último corte ${d.corte} · ${d.archivo}${filtrado.activos ? ` · con ${filtrado.activos} filtros de la página` : ''}`,
      cols, conCorte: [...new Set(cortes.map((c) => c.corte.slice(0, 13)))], hasta: d.corte.slice(0, 13), filas, movs: movsD }))], { type: 'text/html' }));
  };
  const alternar = (t: string) => setCerrados((c) => { const x = new Set(c); if (!x.delete(t)) x.add(t); return x; });
  const limpiar = () => { setF(FILTRO0); setWin(undefined); setVer('avance'); setCerrados(new Set()); setVerDesf(false); };
  const activos = filtrado.activos + (win ? 1 : 0) + (ver === 'avance' ? 0 : 1) + (cerrados.size ? 1 : 0);

  return (
    <>
      {/* en la TV (`tabla`), solo la tabla o la reproducción */}
      {!tabla && <>
      <PageHead title="Hora por hora" sub="Cómo avanzan las piezas en cada hora del turno"><VistasHoras /></PageHead>
      {/* simple (0.89): una frase con el avance; filtros y corte a pedido; las horas y la vista quedan a la vista */}
      {/* shortcut: la frase lleva cifras dentro y se queda en español con el idioma en inglés */}
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          <p className="app-db-frase" role="status">{a.cambio === undefined ? <>Se necesitan dos cortes en estas horas para ver el avance.</>
            : <>Entre las {hora(cols[0])} y las {hora(cols.at(-1)!).replace(':00', ':59')} el WIP {a.cambio > 0 ? 'subió' : a.cambio < 0 ? 'bajó' : 'no cambió'}{a.cambio ? <> <em className={a.cambio > 0 ? 'is-warn' : undefined}><Cuenta n={Math.abs(a.cambio)} f={n} /> piezas</em></> : null}{filtrado.activos ? ' con los filtros' : ''}.</>}</p>
          <p className="app-muted">{t(sel ? 'Corte elegido' : 'Último corte')} <span className="app-mono">{d.corte}</span> · {d.archivo}
            {a.cambio !== undefined && <> · de {n(a.total.find((x) => x.v !== undefined)!.v!)} a {n(a.total.filter((x) => x.v !== undefined).at(-1)!.v!)} en proceso</>}
            {mov.total > 0 && <> · {n(mov.total)} movimientos guardados</>}</p>
        </div>
        <div className="yc-row">
          <Button aria-expanded={panel === 'filtros'} onClick={() => setPanel(panel === 'filtros' ? '' : 'filtros')}>{t('Filtros')}{filtrado.activos + (cerrados.size ? 1 : 0) > 0 && <b className="app-db-n">{filtrado.activos + (cerrados.size ? 1 : 0)}</b>}</Button>
          {(duenos.length > 1 || porTurno(cortes).length > 1) && <Button aria-expanded={panel === 'corte'} onClick={() => setPanel(panel === 'corte' ? '' : 'corte')}>{t('Cambiar corte')}</Button>}
          <Button onClick={() => descargar()} aria-label={`Descargar HTML${duenos.length > 1 ? ` de ${duenos.find((x) => x.value === d.dueno)?.label.split(' (')[0] ?? ''}` : ''}`}>Descargar HTML</Button>
        </div>
      </section>
      {panel === 'corte' && (
        <section className="yc-card app-db-head" aria-label="Corte">
          {duenos.length > 1 && <Select label={t('HxH de')} value={d.dueno ?? ''} onChange={(x) => { setQuien(x); setSel(0); setWin(undefined); }} options={duenos} />}
          {porTurno(cortes).length > 1 && <Select label={t('Ver fecha y turno')} value={String(sel)} onChange={(x) => { setSel(Number(x)); setWin(undefined); }} options={[{ value: '0', label: 'Último corte' }, ...porTurno(cortes)]} />}
        </section>
      )}
      <section className="yc-card app-hh-bar" aria-label="Horas y vista">
        <Segmented label={t('Horas')} value={v} onChange={setWin} options={VENTANAS} />
        <Segmented label={t('Ver')} value={ver} onChange={setVer} options={VER.map((o) => ({ ...o, label: t(o.label) }))} />
        <QuitarFiltros n={activos} onClick={limpiar} />
      </section>
      {panel === 'filtros' && (
        <section className="yc-card app-wip-filters" aria-label="Filtros">
          <Filtros f={f} set={setF} opciones={filtrado.opciones} conFlujo={pasos.length > 0} />
        </section>
      )}
      {d.aviso && <p className="app-muted" role="status"><Badge tone="warn">Aviso</Badge> {d.aviso}</p>}
      {nDesf > 0 && (
        <p className="app-muted yc-row" role="status">
          <Badge tone={verDesf ? 'warn' : 'info'}>Datos desfasados</Badge>
          {verDesf ? `${nDesf === 1 ? 'Se muestra 1 corte cargado' : `Se muestran ${nDesf} cortes cargados`} fuera de orden (marcados con ⚠): no corresponden al HxH actual y están desfasados.`
            : `${nDesf === 1 ? '1 corte de estas horas se cargó' : `${nDesf} cortes de estas horas se cargaron`} después de uno más nuevo: no tienen HxH y no se muestran.`}
          <Button variant="quiet" onClick={() => (verDesf ? setVerDesf(false) : confirm('Estos cortes se cargaron fuera de orden: no corresponden al HxH actual y están desfasados. ¿Mostrarlos de todos modos?') && setVerDesf(true))}>
            {verDesf ? 'Ocultar datos desfasados' : 'Mostrar datos desfasados'}</Button>
        </p>
      )}
      </>}
      {/* también en la TV: el avance no se filtra por orden */}
      {esAvance && f.mo.length > 0 && <p className="app-muted" role="status"><Badge tone="info">Orden</Badge> El avance entre cortes no se separa por orden (cada corte guarda estación × modelo): se muestra sin ese filtro.</p>}

      {!tabla && d.fuente === 'base' && <Produccion corte={d.corte} conCorte={new Set(cortes.map((c) => c.corte.slice(0, 13)))} movs={movsF} antes={movsAntF} paso={ver === 'reproducir' ? paso : undefined}
        ventana={{ cols, nombre: VENTANAS.find((x) => x.value === v)!.label, v }} />}
      <section className="yc-card yc-pad app-hh-sec">
        {!todas.length ? <p className="app-muted">{esAvance ? 'No hay cortes guardados en estas horas con estos filtros.' : 'Ninguna pieza con estos filtros.'}</p> : ver === 'reproducir' ? (
          <Ampliable label="la reproducción"><Suspense fallback={<Esqueleto />}><Reproducir grupos={grupos} cols={cols} mov={mov.de} onPaso={setPaso} auto={pantalla} hasta={hasta} /></Suspense></Ampliable>
        ) : (
        <Ampliable label="la tabla de estaciones">
        <div className="yc-table-wrap">
          <table className="yc-table app-hh" aria-label={esAvance ? 'Piezas por estación en cada corte' : 'Llegadas por estación y hora'}>
            <thead>
              <tr><th>Estación</th>{!esAvance && <th className="num" title="Llegaron antes de estas horas y siguen ahí">Antes</th>}
                {cols.map((c) => <th key={c} className="num" title={colDesf.has(c) ? 'Corte desfasado: cargado fuera de orden, no corresponde al HxH actual' : `${hora(c)} a ${c.slice(11, 13)}:59`}>{colDesf.has(c) && esAvance ? '⚠ ' : ''}{hora(c)}</th>)}<th className="num">{esAvance ? 'Cambio' : 'Total'}</th></tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const cerrado = cerrados.has(g.titulo);
                return (
                  <Fragment key={g.titulo}>
                    <tr className="app-wip-sec"><th colSpan={cols.length + (esAvance ? 2 : 3)} scope="colgroup">
                      <button type="button" className="app-hh-grupo" aria-expanded={!cerrado} onClick={() => alternar(g.titulo)}>
                        <span aria-hidden>{cerrado ? '▸' : '▾'}</span> {g.titulo} <span className="app-muted">· {g.filas.length} estaciones · {n(g.piezas)} piezas ahora</span>
                      </button>
                    </th></tr>
                    {!cerrado && g.filas.map((x, i) => (
                      <tr key={x.station} style={{ '--i': i } as React.CSSProperties}>
                        <td className="code">{x.ps.length ? <button type="button" className="app-hh-st" onClick={() => setAbrir({ titulo: `${x.station} · ${g.titulo} · último corte`, ps: x.ps })} aria-label={`${x.station}: ${x.ps.length} piezas en el último corte. Ver seriales`}>{x.station}</button> : x.station}</td>
                        {esAvance ? <>
                          {x.serie.map((s, i) => {
                            const m = mov.de(x.k, cols[i]);
                            return (
                              <td key={cols[i]} className="num app-hh-c" style={{ '--hh': (s.v ?? 0) / tope } as React.CSSProperties}
                                title={m ? `${x.station}, ${hora(cols[i])}: entraron ${m.e}, salieron ${m.s}` : undefined}>
                                {s.v === undefined ? <span className="app-muted">·</span> : n(s.v)}
                                {m ? <small className="app-hh-mv" aria-label={`entraron ${m.e}, salieron ${m.s}`}>{m.e > 0 && <span className="is-in">↘{m.e}</span>}{m.s > 0 && <span className="is-out">↗{m.s}</span>}</small> : !mov.total && <Cambio d={s.d} />}
                              </td>
                            );
                          })}
                          <td className="num"><Cambio d={fin(x.serie)} />{!fin(x.serie) && <span className="app-muted">0</span>}</td>
                        </> : <>
                          <td className="num app-muted">{n(x.llegadas?.antes ?? 0)}</td>
                          {x.llegadas?.horas.map((h, i) => (
                            <td key={cols[i]} className="num app-hh-c" style={{ '--hh': h.length / tope } as React.CSSProperties}>
                              {h.length > 0 && <button type="button" onClick={() => setAbrir({ titulo: `${x.station} · llegaron de ${hora(cols[i])} a ${cols[i].slice(11, 13)}:59`, ps: h })} aria-label={`${x.station}, ${hora(cols[i])}: ${h.length} piezas. Ver seriales`}>{h.length}</button>}
                            </td>
                          ))}
                          <td className="num">{n(x.llegadas?.horas.reduce((t, h) => t + h.length, 0) ?? 0)}</td>
                        </>}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot><tr><th>{esAvance ? 'En proceso' : 'Llegaron en total'}</th>
              {esAvance ? <>{a.total.map((s, i) => <td key={cols[i]} className="num">{s.v === undefined ? <span className="app-muted">·</span> : <>{n(s.v)}<Cambio d={s.d} /></>}</td>)}<td className="num"><Cambio d={a.cambio} /></td></>
                : <><td />{llegaron.map((t, i) => <td key={cols[i]} className="num">{n(t)}</td>)}<td className="num">{n(llegaron.reduce((x, y) => x + y, 0))}</td></>}
            </tr></tfoot>
          </table>
        </div>
        </Ampliable>
        )}
        {ver !== 'reproducir' && !tabla && <p className="app-muted">{esAvance
          ? 'Cada columna es el último corte guardado en esa hora («·»: sin corte). Debajo, las piezas que entraron (↘) y salieron (↗) de la estación en esa hora, según su hora de llegada (HxH); sin movimientos guardados, el cambio contra el corte anterior. Toca una estación para ver los seriales del último corte.'
          : 'Del último corte: cuántas piezas llegaron a cada estación en cada hora y siguen ahí. «Antes»: llegaron antes de estas horas.'}</p>}
      </section>
      {abrir && <Seriales titulo={abrir.titulo} ps={abrir.ps} onClose={() => setAbrir(undefined)} />}
    </>
  );
}
