// Cuándo le toca a una tarea: dentro de su rango horario (hora de la laptop) y pasados `cada_min` desde la última, o si la pidieron «ahora».
const min = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Rango [desde, hasta]; si desde > hasta cruza la medianoche (22:00–06:00). */
export function enRango(desde, hasta, ahora = new Date()) {
  const a = ahora.getHours() * 60 + ahora.getMinutes(), d = min(desde), h = min(hasta);
  return d <= h ? a >= d && a <= h : a >= d || a <= h;
}

export function toca(t, ahora = new Date()) {
  if (t.pedida && (!t.ultima || Date.parse(t.pedida) > Date.parse(t.ultima))) return true;
  return enRango(t.desde, t.hasta, ahora) && (!t.ultima || +ahora - Date.parse(t.ultima) >= t.cada_min * 60e3);
}
