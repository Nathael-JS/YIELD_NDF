// Cuándo le toca a una tarea: en uno de sus días (1 = lunes … 7 = domingo), dentro de su rango horario en su zona
// (America/Mexico_City por defecto) y pasados `cada_min` desde la última, o si la pidieron «ahora». Lo usan el robot y el servidor.
const DIAS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const min = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Día de la semana y minuto del día en la zona de la tarea. */
export function local(ahora, zona = 'America/Mexico_City') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zona, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(ahora).map((x) => [x.type, x.value]));
  return { dia: DIAS[p.weekday], min: Number(p.hour) * 60 + Number(p.minute) };
}

/** Rango [desde, hasta]; si desde > hasta cruza la medianoche (22:00–06:00) y el día es el del inicio. */
export function enRango(desde, hasta, ahora = new Date(), zona, dias = [1, 2, 3, 4, 5, 6, 7]) {
  const { dia, min: a } = local(ahora, zona), d = min(desde), h = min(hasta);
  if (d <= h) return dias.includes(dia) && a >= d && a <= h;
  return (dias.includes(dia) && a >= d) || (dias.includes(dia === 1 ? 7 : dia - 1) && a <= h);
}

/** Por qué no corre ahora (o '' si está en su horario). */
export function motivo(t, ahora = new Date()) {
  if (!t.activa) return 'pausada';
  if (enRango(t.desde, t.hasta, ahora, t.zona, t.dias)) return '';
  return (t.dias ?? []).includes(local(ahora, t.zona).dia) ? 'fuera de horario' : 'día no permitido';
}

export function toca(t, ahora = new Date()) {
  if (t.pedida && (!t.ultima || Date.parse(t.pedida) > Date.parse(t.ultima))) return true;
  return t.activa !== false && enRango(t.desde, t.hasta, ahora, t.zona, t.dias) && (!t.ultima || +ahora - Date.parse(t.ultima) >= t.cada_min * 60e3);
}

/** La próxima vez que le toca (minuto a minuto, hasta 8 días); null si está pausada o no hay ninguna. */
export function proxima(t, ahora = new Date()) {
  if (t.pedida && (!t.ultima || Date.parse(t.pedida) > Date.parse(t.ultima))) return ahora;
  if (t.activa === false) return null;
  const desde = Math.max(+ahora, t.ultima ? Date.parse(t.ultima) + t.cada_min * 60e3 : 0);
  // shortcut: busca minuto a minuto (≤ 11 520 pasos por tarea); con muchas tareas, saltar directo al inicio del rango
  for (let x = Math.ceil(desde / 60e3) * 60e3, fin = +ahora + 8 * 864e5; x <= fin; x += 60e3) if (enRango(t.desde, t.hasta, new Date(x), t.zona, t.dias)) return new Date(x);
  return null;
}
