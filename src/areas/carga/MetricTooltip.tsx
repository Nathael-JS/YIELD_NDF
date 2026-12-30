import { useId, useState } from 'react';

/** «i» junto a un dato: su fórmula y de dónde sale. Se abre con el puntero, el foco o un clic; Esc la cierra. */
export function MetricTooltip({ de, formula, fuente }: { de: string; formula: string; fuente: string }) {
  const id = useId(), [abierto, setAbierto] = useState(false);
  return (
    <span className="app-tip" onMouseEnter={() => setAbierto(true)} onMouseLeave={() => setAbierto(false)}>
      <button type="button" aria-label={`Cómo se calcula: ${de}`} aria-describedby={abierto ? id : undefined} onClick={() => setAbierto(true)} onFocus={() => setAbierto(true)} onBlur={() => setAbierto(false)}
        onKeyDown={(e) => { if (e.key === 'Escape' && abierto) { e.stopPropagation(); setAbierto(false); } }}>i</button>
      {abierto && <span role="tooltip" id={id}><span>{formula}</span><span className="app-tip-f">{`Fuente: ${fuente}`}</span></span>}
    </span>
  );
}

/** Un dato con su fórmula a la vista. */
export function Dato({ label, valor, nota, formula, fuente }: { label: string; valor: string; nota?: string; formula: string; fuente: string }) {
  return <div className="app-dato"><dt>{label}<MetricTooltip de={label} formula={formula} fuente={fuente} /></dt><dd>{valor}</dd>{nota && <dd className="app-dato-n">{nota}</dd>}</div>;
}
