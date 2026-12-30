// Base de datos (administrador): versiones del clasificador (2.75). Reentrenar hace una con todos los ejemplos y la mide por familia contra
// la que está en uso; si alguna familia se reconoce menos, no entra. Se puede volver a una anterior o a aprender al instante.
import { useEffect, useState } from 'react';
import { Badge, Button, type Tone } from '../components/ui.tsx';
import { loadModelosMl, reentrenarMl, usarModeloMl, type ModelosMl } from '../lib/db.ts';
import { TIPOS, type Tipo } from '../lib/ml.ts';
import { shortDate } from '../store.ts';

const pct = (x: number | null) => (x === null ? '—' : `${Math.floor(x * 100)} %`);

export default function VersionesMl() {
  const [d, setD] = useState<ModelosMl>(), [msg, setMsg] = useState<[Tone, string]>(), [ocupado, setOcupado] = useState(false);
  const traer = () => loadModelosMl().then(setD);
  useEffect(() => { traer().catch((e) => setMsg(['bad', e.message])); }, []);
  const hacer = async (f: () => Promise<[Tone, string]>) => {
    setOcupado(true);
    try { const m = await f(); await traer(); setMsg(m); } catch (e) { setMsg(['bad', e instanceof Error ? e.message : String(e)]); } finally { setOcupado(false); }
  };
  const reentrenar = () => hacer(async () => {
    const { id, entro, metricas: m } = await reentrenarMl();
    return entro ? ['ok', `La versión ${id} ya está en uso: acierta ${m.aciertos} de ${m.probados} ejemplos.`]
      : ['warn', `La versión ${id} no entró: reconoce menos que la que está en uso en ${m.bajan.map((t) => TIPOS[t as Tipo].nombre).join(', ')}. Revisa los ejemplos de Calidad del ML.`];
  });
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="ml-ver">
      <h2 id="ml-ver" className="app-h3">Versiones del clasificador</h2>
      <p className="app-muted">Reentrenar hace una versión con todos los ejemplos y la compara con la que está en uso. Si alguna familia se reconoce menos que antes, no entra. Mide solo lo aprendido: las reglas por columnas no cambian.</p>
      {d && <p><Badge tone={d.enUso ? 'ok' : 'info'}>{d.enUso ? 'Fija' : 'Al instante'}</Badge> <span>{d.enUso ? `En uso: versión ${d.enUso}. Ejemplos nuevos que cuentan al reentrenar: ${d.nuevos}.` : 'Sin versión: cada ejemplo nuevo cuenta en la siguiente lectura, sin medirlo antes.'}</span></p>}
      {msg && <p role={msg[0] === 'bad' ? 'alert' : 'status'}><Badge tone={msg[0]}>{msg[0] === 'ok' ? 'Listo' : msg[0] === 'warn' ? 'Revisar' : 'Error'}</Badge> <span>{msg[1]}</span></p>}
      <div className="yc-row">
        <Button variant="primary" disabled={ocupado || !d} onClick={reentrenar}>Reentrenar</Button>
        {!!d?.enUso && <Button variant="quiet" disabled={ocupado} onClick={() => hacer(async () => { await usarModeloMl(0); return ['ok', 'Sin versión: vuelve a aprender al instante.']; })}>Volver a aprender al instante</Button>}
      </div>
      {d?.versiones.map((v) => <details key={v.id} className="app-ml-rasgos" open={v.id === d.enUso}>
        <summary>{v.id === d.enUso && <Badge tone="ok">En uso</Badge>}{!v.entro && <Badge tone="warn">No entró</Badge>} <span>{`Versión ${v.id} · ${pct(v.metricas.aciertos / v.metricas.probados)} de aciertos · ${v.ejemplos} ejemplos`}</span></summary>
        <p className="app-muted"><span>{shortDate(new Date(v.creado))}</span> · <span translate="no">{v.usuario}</span>{v.metricas.antes !== null && <> · <span>{`La versión ${v.metricas.contra} acertaba ${v.metricas.antes} de los mismos ${v.metricas.probados}`}</span></>}</p>
        <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Precisión por familia"><table className="yc-table">
          <thead><tr><th>Familia</th><th className="num">Ejemplos</th><th className="num" title="De los que llamó así, cuántos lo eran">Precisión</th><th className="num" title="De los que lo son, cuántos reconoció">Cobertura</th></tr></thead>
          <tbody>{v.metricas.familias.map((f) => <tr key={f.tipo}><td>{TIPOS[f.tipo as Tipo].nombre}</td><td className="num">{f.ejemplos}</td><td className="num">{pct(f.precision)}</td><td className="num">{pct(f.cobertura)}</td></tr>)}</tbody>
        </table></div>
        {v.entro && v.id !== d.enUso && <Button variant="quiet" disabled={ocupado} onClick={() => hacer(async () => { await usarModeloMl(v.id); return ['ok', `La versión ${v.id} está en uso.`]; })}>Usar esta versión</Button>}
      </details>)}
    </section>
  );
}
