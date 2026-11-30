// HxH (hora por hora): de un corte del WIP al siguiente se guarda solo lo que cambió, no las 23 mil piezas.
// Una fila por serial que cambió de estación, volvió a llegar a la misma (otra hora de llegada), es nuevo (desde '') o salió (hacia '':
// a empaque o fuera del reporte). `llego`: su llegada a la estación nueva (la hora del movimiento).
export function movimientos(antes, ahora) {
  const a = new Map(antes.map((p) => [p.serial, p])), out = [];
  for (const p of ahora) {
    const x = a.get(p.serial);
    a.delete(p.serial);
    if (!x || x.station !== p.station || x.at !== p.at) out.push({ serial: p.serial, modelo: p.model, orden: p.mo, desde: x?.station ?? '', hacia: p.station, llego: p.at });
  }
  for (const x of a.values()) out.push({ serial: x.serial, modelo: x.model, orden: x.mo, desde: x.station, hacia: '', llego: '' });
  return out;
}
