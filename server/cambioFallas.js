// «Qué cambió contra la carga anterior» del QC: por falla (serial × hora de prueba × código, como el reporte), dentro del rango
// y las estaciones que la carga nueva reemplaza. `viejas` vacío = no había carga anterior de ese rango.
const id = (x) => [x.serial, x.prueba, x.codigo].join('\u0000');

function porFalla(xs) {
  const m = new Map();
  for (const x of xs) {
    const f = m.get(id(x));
    if (f) { f.rep = f.rep && !!x.reparada; f.pns.add(x.pn); } else m.set(id(x), { estacion: x.estacion, modelo: x.modelo, rep: !!x.reparada, pns: new Set([x.pn]) });
  }
  return m;
}

/** Los más repetidos primero (empate: por nombre), sin vacíos. */
function top(xs, max = 8) {
  const m = new Map();
  for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, max);
}

export function cambioFallas(viejas, nuevas) {
  const a = porFalla(viejas), b = porFalla(nuevas);
  const nuevasF = [...b].filter(([k]) => !a.has(k)).map(([, f]) => f);
  return {
    antes: a.size, ahora: b.size, nuevas: nuevasF.length,
    salieron: [...a.keys()].filter((k) => !b.has(k)).length,
    // pendientes en la carga anterior que ya traen reparación en todas sus filas
    reparadas: [...b].filter(([k, f]) => f.rep && a.has(k) && !a.get(k).rep).length,
    porEstacion: top(nuevasF.map((f) => f.estacion)), porModelo: top(nuevasF.map((f) => f.modelo)), porPn: top(nuevasF.flatMap((f) => [...f.pns])),
  };
}
