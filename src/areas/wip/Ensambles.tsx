// Stock y ensamble: el Excel de vínculos en un titular, tres gráficas y tres hallazgos. Las reglas, el límite, la ventana y el umbral
// están en `src/lib/ensambles.ts` (CONFIG).
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendChart } from '../../components/charts.tsx';
import { Badge, Button, MultiSelect } from '../../components/ui.tsx';
import { loadCargasVinc, type CargaVinc } from '../../lib/db.ts';
import { CONFIG, desdeDia, ensambles, porCarga } from '../../lib/ensambles.ts';
import { facetas } from '../../lib/facetas.ts';
import { useFiltro } from '../../lib/filtro.ts';
import { text } from '../../lib/tcqs.ts';
import { useT } from '../../lib/i18n.ts';
import { PageHead } from '../../pages/Layout.tsx';
import { useApp } from '../../store.ts';
import { n } from './wipParts.tsx';

const d1 = (x: number) => x.toLocaleString('es-MX', { maximumFractionDigits: 1 });

const CAMPOS = ['MODEL_NAME', 'MO_NUMBER', 'GROUP_NAME'] as const, SIN: Record<(typeof CAMPOS)[number], string[]> = { MODEL_NAME: [], MO_NUMBER: [], GROUP_NAME: [] };
const ROTULO = { MODEL_NAME: ['Modelo', 'Todos'], MO_NUMBER: ['Órdenes', 'Todas'], GROUP_NAME: ['Estación', 'Todas'] } as const;

export default function Ensambles() {
  const t = useT(), todo = useApp((s) => s.files.VINCULOS), [f, setF] = useFiltro('wip-ensambles', SIN);
  const { lista, opciones, activos } = useMemo(() => { const i = Object.fromEntries(CAMPOS.map((c) => [c, todo ? todo.headers.findIndex((h) => h.toUpperCase() === c) : -1])); return facetas(todo?.rows ?? [], CAMPOS, f, (x, c) => text(x[i[c]] ?? null)); }, [todo, f]);
  const r = useMemo(() => todo && ensambles({ headers: todo.headers, rows: lista }), [todo, lista]), m = r?.metricas;
  // los totales de cargas anteriores; sin base, la tendencia sale solo del archivo
  const [cargas, setCargas] = useState<CargaVinc[]>([]), ref = m?.ref;
  useEffect(() => { let vivo = true; if (ref) loadCargasVinc(desdeDia(ref)).then((x) => vivo && setCargas(x), () => {}); return () => { vivo = false; }; }, [ref]);
  const real = useMemo(() => (m?.ref && !activos ? porCarga(cargas, m) : undefined), [cargas, m, activos]); // lo guardado de otros días es el total: con filtros no se compara
  const head = <PageHead title="Stock y ensamble" sub="Piezas en stock y ya ensambladas, y desde cuándo"><Link className="yc-btn yc-btn-secondary" to="/wip/subensambles">Subensambles</Link></PageHead>;
  const carga = <Link to="/wip/carga">Cargar archivos</Link>;
  if (!r) return <>{head}<p className="yc-card app-empty">Falta el archivo de vínculos (qué series ya se usaron). Súbelo en {carga}.</p></>;
  if (!m) return <>{head}<p className="yc-card app-empty"><span>{`Al archivo le faltan columnas: ${r.missing.join(', ')}`}</span>. <span>Si lo cargaste antes de la 2.45, vuelve a cargarlo</span>: {carga}.</p></>;
  const filtros = <section className="yc-card app-wip-filters" aria-label="Filtros">
    {CAMPOS.map((k) => <MultiSelect key={k} label={ROTULO[k][0]} todos={ROTULO[k][1]} value={f[k]} options={opciones[k]} onChange={(v) => setF({ ...f, [k]: v })} />)}
    {activos > 0 && <Button variant="quiet" className="app-wip-clear" onClick={() => setF(SIN)}><span>Quitar filtros</span>{` (${activos})`}</Button>}
  </section>;
  if (!m.total && activos) return <>{head}{filtros}<p className="yc-card app-empty">Nada con estos filtros.</p></>;
  if (!m.total) return <>{head}<p className="yc-card app-empty">El archivo no trae piezas con serie. Revísalo en {carga}.</p></>;
  const pct = (x: number) => Math.round((x / m.total) * 100), mayor = Math.max(...m.porGrupo.map((g) => g.value));
  const grupo = m.grupoMayor, mo = m.moMayor;
  const avisos = [m.repetidas && `${n(m.repetidas)} filas repetidas`, m.sinSerie && `${n(m.sinSerie)} sin serie (no se cuentan)`, m.sinFecha && `${n(m.sinFecha)} sin fecha válida (sin antigüedad)`, m.sinLink && `${n(m.sinLink)} sin SN_LINK (cuentan como ASSY)`].filter((x) => !!x);
  const hallazgos = [
    { tono: 'info', i: 'i', a: `${grupo.label} es el grupo que más acumula: ${n(grupo.value)} piezas`, b: `${pct(grupo.value)} % del total · ${n(grupo.stockin)} en STOCKIN y ${n(grupo.assy)} en ASSY` },
    { tono: 'info', i: 'i', a: `La MO ${mo.label} es la que más tiene: ${n(mo.value)} piezas`, b: `${pct(mo.value)} % del total` },
    m.promedio !== null && { tono: m.alertaEdad ? 'bad' : 'info', i: m.alertaEdad ? '!' : 'i', a: m.alertaEdad ? `La antigüedad promedio pasa de ${d1(CONFIG.UMBRAL_DIAS)} días: revisa las más viejas` : `La antigüedad promedio está dentro de ${d1(CONFIG.UMBRAL_DIAS)} días`, b: `La más vieja lleva ${d1(m.viejas[0].dias!)} días` },
  ].filter((x) => !!x);
  return (
    <>
      {head}
      {filtros}
      <section className="app-db-hola" aria-label="Resumen">
        <div>
          <p className="app-db-frase app-wip-tit">{`WIP total = ${n(m.total)} (STOCKIN: ${n(m.stockin)} / ASSY: ${n(m.assy)})`}
            {m.sobreLimite > 0 && <span className="is-warn">{`, ${n(m.sobreLimite)} sobre el límite de ${n(CONFIG.WIP_LIMIT!)}`}</span>}
            {m.promedio !== null && <span className={m.alertaEdad ? 'is-warn' : undefined}>{`. Antigüedad promedio = ${d1(m.promedio)} días`}</span>}
            {`. Tendencia: ${real?.parcial ? 'sin comparar' : (real ? real.rumbo : m.rumbo) ?? 'sin periodo anterior'}.`}</p>
          <p className="app-muted">{m.ref && <span>{`Días contados hasta ${m.ref.slice(0, 16)}, la fecha más reciente del archivo`}</span>}{avisos.map((a) => <span key={a}>{' · '}<span>{a}</span></span>)}</p>
        </div>
      </section>
      {real?.parcial && <p className="app-muted" role="status"><Badge tone="warn">Archivo parcial</Badge> <span>{`Este WIP trae ${n(m.total)} piezas; uno anterior, ${n(real.previo)}`}</span>. <span>Puede ser de una sola orden o venir incompleto</span>.</p>}
      <div className="app-wip-dos">
        <section className="yc-card yc-pad app-db-acum" aria-labelledby="gr-t">
          <h2 id="gr-t" className="app-h3">{t('Piezas por grupo')}</h2>
          <ol>{m.porGrupo.map((g) => (
            <li key={g.label} className="app-acum-f">
              <span><span className="app-mono">{g.label}</span><small className="app-muted">{`STOCKIN ${n(g.stockin)} · ASSY ${n(g.assy)}`}</small></span>
              <span className="app-db-acum-bar" aria-hidden style={{ inlineSize: `${(g.value / mayor) * 100}%` }}>{g.stockin > 0 && <i className="is-stock" style={{ flexGrow: g.stockin }} />}{g.assy > 0 && <i className="is-assy" style={{ flexGrow: g.assy }} />}</span>
              <b className="app-mono">{n(g.value)}</b>
            </li>
          ))}</ol>
          <ul className="app-wip-ley" aria-label="Colores">{[['is-stock', 'STOCKIN'], ['is-assy', 'ASSY']].map(([k, l]) => <li key={k}><span className="app-db-acum-bar"><i className={k} /></span>{l}</li>)}</ul>
        </section>
        {m.viejas.length > 0 && (
          <section className="yc-card yc-pad app-db-acum" aria-labelledby="vj-t">
            <h2 id="vj-t" className="app-h3">{t('Las 5 con más días')}</h2>
            <ol>{m.viejas.map((x) => (
              <li key={x.serial} className="app-acum-f">
                <span className="app-mono" title={x.serial}><span>{x.serial}</span></span>
                <span className="app-db-acum-bar" aria-hidden style={{ inlineSize: `${m.viejas[0].dias ? (x.dias! / m.viejas[0].dias) * 100 : 0}%` }}><i className={x.dias! > CONFIG.UMBRAL_DIAS ? 'is-bad' : 'is-ok'} /></span>
                <b className="app-mono">{`${d1(x.dias!)} días`}</b>
              </li>
            ))}</ol>
          </section>
        )}
      </div>
      {real ? <TrendChart title={t('WIP por día de carga')} subtitle="Total del archivo en la última carga de cada día" yLabel="Piezas" targets={CONFIG.WIP_LIMIT ? [{ value: CONFIG.WIP_LIMIT, label: `Tope ${n(CONFIG.WIP_LIMIT)}`, arriba: true }] : []}
        categories={real.serie.map((x) => `${x.dia.slice(8, 10)}/${x.dia.slice(5, 7)}`)} lines={[{ name: 'Piezas', values: real.serie.map((x) => x.piezas), tone: 'second' }]} />
      : m.serie.length > 0 && <><TrendChart title={t('Piezas por día de entrada')} subtitle={`Últimos 7 días: ${n(m.ult7)} · los 7 anteriores: ${n(m.prev7)}`} yLabel="Piezas"
        categories={m.serie.map((x) => `${x.dia.slice(8, 10)}/${x.dia.slice(5, 7)}`)} lines={[{ name: 'Piezas', values: m.serie.map((x) => x.n), tone: 'second' }]} />
        <p className="app-muted">Son entradas, no el WIP de cada día: lo reciente pesa más. Con una carga de otro día se verá el total real.</p></>}
      <section className="yc-card app-db-aten" aria-labelledby="at-t">
        <h2 id="at-t" className="app-h3">{t('Qué atender')}</h2>
        <ul>{hallazgos.map((h) => <li key={h.a} className={`is-${h.tono}`}><i aria-hidden>{h.i}</i><span><strong>{h.a}</strong><small>{h.b}</small></span></li>)}</ul>
      </section>
    </>
  );
}
