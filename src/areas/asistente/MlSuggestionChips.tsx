/** Preguntas sugeridas según el WIP cargado. */
export function MlSuggestionChips({ chips, disabled, onElegir }: { chips: string[]; disabled?: boolean; onElegir: (q: string) => void }) {
  return <div className="app-ml-chips" role="group" aria-label="Preguntas sugeridas">{chips.map((q) => <button key={q} type="button" className="app-ml-chip" disabled={disabled} onClick={() => onElegir(q)}>{q}</button>)}</div>;
}
