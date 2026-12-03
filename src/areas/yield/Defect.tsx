// DATA ANALYSIS (Defect) en NDF: Pareto de 2do nivel, código de prueba → location o descripción del error.
// El cruce con el FirstFail está en Comparativas → Defect vs FirstFail.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Segmented } from '../../components/ui.tsx';
import { ParetoChart } from '../../components/charts.tsx';
import { pareto, readDfan, type Dfan } from '../../lib/analisis.ts';
import { useApp } from '../../store.ts';

const TOP = 20, NADA: Dfan[] = [];

export function DefectPareto() {
  const DF = useApp((s) => s.files.DFAN), df = useMemo(() => DF && readDfan(DF), [DF]);
  const [code, setCode] = useState<string>(), [nivel2, setNivel2] = useState('location');
  const rows = df && !df.missing.length ? df.rows : NADA;
  const codes = useMemo(() => pareto(rows, (x) => x.code), [rows]);
  const lvl2 = useMemo(() => (code ? pareto(rows.filter((x) => x.code === code), (x) => (nivel2 === 'location' ? x.location : x.desc || '(sin descripción)')) : []), [rows, code, nivel2]);
  if (!df) return null;
  return (
    <section className="yc-card yc-pad app-sec" aria-labelledby="ndf-defect">
      <h2 id="ndf-defect" className="app-h3">DATA ANALYSIS · Pareto de 2do nivel <span className="app-muted">· {rows.length.toLocaleString('es-MX')} unidades analizadas · <Link to="/yield/comparativas">compararlo con el FirstFail</Link></span></h2>
      {df.missing.length ? <p className="app-empty"><Badge tone="bad">Faltan columnas</Badge> <span className="app-mono">{df.missing.join(', ')}</span></p> : <>
        <Segmented label="2do nivel" value={nivel2} onChange={setNivel2} options={[{ value: 'location', label: 'Location' }, { value: 'desc', label: 'Descripción del error' }]} />
        {codes.length ? <div className="app-ndf-charts">
          <ParetoChart title="Unidades analizadas por código" level={1} limit={TOP} picked={code} onPick={(c) => setCode(c === code ? undefined : c)}
            subtitle={`1er nivel${codes.length > TOP ? ` · ${TOP} de ${codes.length} códigos` : ''} · clic en una barra para ver su 2do nivel`} data={codes.map((c) => ({ label: c.name, value: c.total }))} />
          {code && <ParetoChart title={`${nivel2 === 'location' ? 'Locations' : 'Descripciones'} de ${code}`} level={2} limit={TOP} subtitle="2do nivel" data={lvl2.map((c) => ({ label: c.name, value: c.total }))} />}
        </div> : <p className="app-muted">Sin unidades para el Pareto.</p>}
      </>}
    </section>
  );
}
