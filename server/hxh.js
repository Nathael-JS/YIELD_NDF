// HxH (hora por hora): de un corte del WIP al siguiente se guarda solo lo que cambió, no las 23 mil piezas.
// Una fila por serial que cambió de estación, volvió a llegar a la misma (otra hora de llegada), es nuevo (desde '') o salió (hacia '':
// a empaque o fuera del reporte). `llego`: su llegada a la estación nueva (la hora del movimiento).
// terminada: STOCKIN o SHIP, sin las retenidas (HOLD-STOCKIN). La misma regla está en readWip (src/lib/wip.ts)
export const terminada = (st) => /STOCKIN|SHIP/.test(st) && !st.startsWith('HOLD-');
// armado terminado: solo de WC_KIT_PRESSURE (o su reparación) a STOCKIN. Los demás STOCKIN y STOCKIN-KANBAN_OUT son paradas antes de
// otra línea con cambio de serial: contarlos sumaría la misma pieza dos veces. La misma regla está en src/lib/wip.ts (terminaArmado)
// shortcut: estación fija de la planta; si otro producto termina en otra estación, hacerla un ajuste
export const termina = (m) => /WC_KIT_PRESSURE$/.test(m.desde ?? '') && terminada(m.hacia);

// en reparación: R_…, REPAIR… y bonepile (B28M, B30M…), también retenidas ahí. `cruceRep`: 1 = entró a reparación, -1 = salió, 0 = ni lo uno ni lo otro
// (una serie nueva o que dejó el reporte no cuenta: no se sabe de dónde vino o a dónde fue). El llenado inicial en server/index.js repite la regla en SQL
const enRep = (st) => /^(HOLD-)?(R_|REPAIR|B\d+M$)/.test(st);
export const cruceRep = (m) => (m.desde && m.hacia ? enRep(m.hacia) - enRep(m.desde) : 0);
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

// «Actualizar» en Carga: el equipo envía solo las piezas que cambiaron contra el WIP anterior (`detalle`/`fin`) y los seriales que salieron
// (`quitar`); aquí se arma el corte completo sobre el guardado de ese WIP. A las que no cambiaron se les suma el tiempo entre los dos cortes.
export function aplicarCambios(base, v, quitar) {
  const fuera = new Set([...quitar, ...v.detalle.map((p) => p.serial), ...v.fin.map((p) => p.serial)]);
  const dh = (Date.parse(`${v.corte.slice(0, 16).replace(' ', 'T')}Z`) - Date.parse(`${base.corte.slice(0, 16).replace(' ', 'T')}Z`)) / 36e5;
  const sigue = (xs) => xs.filter((p) => !fuera.has(p.serial)).map((p) => ({ ...p, hours: Math.round((p.hours + dh) * 10) / 10 }));
  return { detalle: [...sigue(base.detalle), ...v.detalle], fin: [...sigue(base.fin), ...v.fin] };
}
