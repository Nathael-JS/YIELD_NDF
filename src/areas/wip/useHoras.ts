// Los datos por hora del WIP, para la página Flujo y acumulación y para Hora por hora (reproducción, llegadas y TV):
// el último corte guardado en cada hora, los movimientos (HxH) y las piezas de cada estación, con los filtros de quien lo usa.
import { useEffect, useMemo, useState } from 'react';
import { TURNOS } from '../../lib/tiempos.ts';
import { loadWipCorte, loadWipHxh, type WipCorte, type WipMov, type WipResumen } from '../../lib/db.ts';
import { avance, colsAnterior, desfasados, filtrar, porHora, ventanaHoras, type Filtro, type Paso, type VentanaHoras } from '../../lib/wip.ts';
import { conIngles } from '../../lib/i18n.ts';
import { useApp } from '../../store.ts';

export const VENTANAS_HORAS: { value: VentanaHoras; label: string }[] = [{ value: 'T1', label: TURNOS.T1.corto }, { value: 'T2', label: TURNOS.T2.corto }, { value: '8', label: '8 h' }, { value: '12', label: '12 h' }, { value: '24', label: '24 h' }];
const resumenes = new Map<number, Promise<WipResumen>>(); // un corte guardado no cambia: se pide una vez por sesión

/** `clave`: a qué fila va una estación de un modelo ('' = no cuenta); constante entre dibujos. `sel`: un turno pasado (solo sus movimientos). */
export function useHoras(d: { corte: string; dueno?: string } | null | undefined, cortes: WipCorte[], pasos: Paso[], f: Filtro, v: VentanaHoras, sel: number, clave: (model: string, station: string) => string) {
  const [res, setRes] = useState<Map<number, WipResumen>>(new Map()), [movs, setMovs] = useState<WipMov[]>([]), [movsAnt, setMovsAnt] = useState<WipMov[]>([]);
  const { ini, horas } = d ? ventanaHoras(d.corte, v) : { ini: 0, horas: 8 };
  const { cols } = porHora([], ini, horas);
  // el último corte de cada hora de la ventana: solo esos se piden
  // los desfasados (cargados fuera de orden) quedan fuera, salvo que se pidan
  const [verDesf, setVerDesf] = useState(false), desf = useMemo(() => desfasados(cortes), [cortes]);
  const enHoras = cortes.filter((x) => cols.includes(x.corte.slice(0, 13))), nDesf = enHoras.filter((x) => desf.has(x.id)).length;
  const enVentana = useMemo(() => cols.map((c) => enHoras.filter((x) => x.corte.slice(0, 13) === c && (verDesf || !desf.has(x.id))).sort((a, b) => b.corte.localeCompare(a.corte))[0]).filter(Boolean), [cortes, cols.join(), verDesf, desf]);
  const colDesf = new Set(enVentana.filter((c) => desf.has(c.id)).map((c) => c.corte.slice(0, 13)));
  useEffect(() => {
    let vivo = true;
    Promise.all(enVentana.map((c) => (resumenes.get(c.id) ?? resumenes.set(c.id, loadWipCorte(c.id).then((r) => r.resumen).catch((e) => { resumenes.delete(c.id); throw e; })).get(c.id)!).then((r) => [c.id, r] as const)))
      .then((xs) => vivo && setRes(new Map(xs)), () => {});
    return () => { vivo = false; };
  }, [enVentana]);
  // de un turno pasado, solo los movimientos hasta su corte
  useEffect(() => {
    let vivo = true; setMovs([]); setMovsAnt([]);
    if (d) { const ca = colsAnterior(cols, v); loadWipHxh(cols[0], cols.at(-1)!, d.dueno, sel ? d.corte : undefined).then((m) => vivo && setMovs(m), () => {}); loadWipHxh(ca[0], ca.at(-1)!, d.dueno, sel ? d.corte : undefined).then((m) => vivo && setMovsAnt(m), () => {}); }
    return () => { vivo = false; };
  }, [d, cols.join(), v]);
  // los filtros de la página, sin orden (el resumen de un corte es estación × modelo)
  const pasa = useMemo(() => {
    const m = new Map<string, boolean>();
    return (model: string, station: string) => m.get(model + '|' + station) ?? m.set(model + '|' + station, !!clave(model, station) && filtrar([{ model, mo: '', station }], pasos, { ...f, mo: [] }).ps.length > 0).get(model + '|' + station)!;
  }, [pasos, f, clave]);
  // Producción por hora: un movimiento cuenta si llega a una estación que pasa el filtro
  const [movsF, movsAntF] = useMemo(() => [movs, movsAnt].map((xs) => xs.filter((m) => m.hacia && pasa(m.modelo, m.hacia))), [movs, movsAnt, pasa]);
  // HxH: por fila y hora, cuántas piezas entraron y salieron
  const mov = useMemo(() => {
    const m = new Map<string, { e: number; s: number }>(), claves = new Set<string>(), lado = (station: string, model: string, hora: string, k: 'e' | 's', q: number) => {
      if (!station || !pasa(model, station)) return;
      const c = clave(model, station), key = `${c}|${hora}`, x = m.get(key) ?? m.set(key, { e: 0, s: 0 }).get(key)!;
      claves.add(c); x[k] += q;
    };
    for (const x of movs) { if (x.desde !== x.hacia) lado(x.desde, x.modelo, x.hora, 's', x.n); lado(x.hacia, x.modelo, x.hora, 'e', x.n); }
    return { de: (k: string, hora: string) => m.get(`${k}|${hora}`), claves, total: movs.reduce((t, x) => t + x.n, 0) };
  }, [movs, pasa, clave]);
  const av = useMemo(() => {
    const filas = enVentana.filter((c) => res.has(c.id)).map((c) => ({ corte: c.corte, filas: res.get(c.id)!.filter((r) => pasa(r.modelo, r.estacion)).map((r) => ({ k: clave(r.modelo, r.estacion), piezas: r.piezas, model: r.modelo, station: r.estacion })) }));
    return { a: avance(filas, cols), filas: filas.flatMap((x) => x.filas) };
  }, [enVentana, res, pasa, clave, cols.join()]);
  return { ini, horas, cols, enVentana, nCortes: enHoras.length - (verDesf ? 0 : nDesf), nDesf, colDesf, verDesf, setVerDesf, pasa, movsF, movsAntF, mov, ...av };
}

/** HTML de lo que se ve por hora (con los filtros de la página): tabla y producción, con filtros y reproducción dentro del archivo. */
export async function descargarHoras({ d, v, cols, cortes, quien, activos, filas, movs }: { d: { corte: string; archivo: string }; v: VentanaHoras; cortes: WipCorte[]; quien?: string; activos: number } & Pick<import('./hxhReport.ts').HxhDatos, 'cols' | 'filas' | 'movs'>) {
  const { hxhHtml } = await import('./hxhReport.ts'), { download } = await import('../../lib/download.ts');
  const titulo = `Hora por hora · ${VENTANAS_HORAS.find((x) => x.value === v)!.label} · ${d.corte.slice(0, 10)}${quien ? ` · ${quien}` : ''}`;
  download(`hora-por-hora-${d.corte.slice(0, 10)}-${v}.html`, new Blob([(useApp.getState().idioma === 'en' ? conIngles : String)(hxhHtml({ titulo, sub: `Último corte ${d.corte} · ${d.archivo}${activos ? ` · con ${activos} filtros de la página` : ''}`,
    cols, conCorte: [...new Set(cortes.map((c) => c.corte.slice(0, 13)))], hasta: d.corte.slice(0, 13), filas, movs }))], { type: 'text/html' }));
}
