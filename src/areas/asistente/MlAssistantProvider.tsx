import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { loadProgramaWip, type GrafoWip } from '../../api/graphClient.ts';
import { explicar } from '../../lib/explica.ts';
import { useApp } from '../../store.ts';
import { compararPrioridad, contextoDe, preguntarMl, sugerencias, type Accion, type Prioridad, type Respuesta } from './contexto.ts';

export type Mensaje = { id: number; mio: true; texto: string } | { id: number; mio: false; r: Respuesta };
interface Valor { abierto: boolean; abrir: (si: boolean) => void; mensajes: Mensaje[]; ocupado: boolean; chips: string[]; preguntar: (q: string) => void; ejecutar: (a: Accion) => void }
const Ctx = createContext<Valor | null>(null);
export const useAsistente = () => useContext(Ctx)!;

/** Conversación y resumen del WIP cargado para el asistente. Solo lee: una acción corre cuando el usuario la pulsa. Se borra al salir de la sesión. */
export function MlAssistantProvider({ children }: { children: ReactNode }) {
  const w = useApp((s) => s.files.WIP), v = useApp((s) => s.files.VINCULOS), usuario = useApp((s) => s.cuenta.usuario), go = useNavigate();
  const [abierto, setAbierto] = useState(false), [mensajes, setMensajes] = useState<Mensaje[]>([]), [ocupado, setOcupado] = useState(false), [g, setG] = useState<{ de: unknown; g: GrafoWip }>();
  const cuenta = useRef(0), corre = useRef(false);
  // leer un WIP grande tarda: solo con el panel abierto
  const resumen = useMemo(() => (abierto && w ? explicar({ WIP: w, ...(v && { VINCULOS: v }) }, ['WIP']).WIP?.wip : undefined), [abierto, w, v]);
  const programa = g?.de === w ? g?.g : undefined; // el de otro WIP no vale

  const pon = (...xs: ({ texto: string } | { r: Respuesta })[]) => setMensajes((ms) => [...ms, ...xs.map((x): Mensaje => ('r' in x ? { id: ++cuenta.current, mio: false, r: x.r } : { id: ++cuenta.current, mio: true, texto: x.texto }))].slice(-60));
  const calcular = async (nuevo = false) => {
    if (!resumen || !w) return undefined;
    if (programa?.mode === 'disjunctive' && !nuevo) return programa;
    const x = await loadProgramaWip({ archivo: w.name, corte: resumen.corte || w.cargado || '', usuario }); setG({ de: w, g: x }); return x;
  };
  /** `hacer` devuelve la pregunta y con qué programa se contesta. */
  const turno = async (hacer: () => Promise<[string, GrafoWip | undefined, Prioridad?]>) => {
    if (corre.current) return;
    corre.current = true; setOcupado(true);
    try { const [q, x, p] = await hacer(); pon({ r: await preguntarMl(q, resumen && contextoDe(resumen, x, p)) }); }
    catch (e) { pon({ r: { tema: 'error', textos: [`No se pudo contestar: ${(e as Error).message}`], acciones: [] } }); }
    finally { corre.current = false; setOcupado(false); }
  };
  const preguntar = (q: string) => { if (corre.current || !q.trim()) return; pon({ texto: q.trim() }); turno(async () => [q.trim(), await calcular()]); };
  const ejecutar = (a: Accion) => {
    if (a.tipo === 'ir') { go(a.ir!); return; }
    turno(async () => {
      if (a.tipo === 'programar') return ['Muéstrame el camino crítico', await calcular(true)];
      const antes = await calcular(true), q = `¿Qué pasa si priorizo la orden ${a.orden}?`;
      if (antes?.mode !== 'disjunctive') return [q, antes];
      const despues = await loadProgramaWip({ archivo: w!.name, corte: resumen!.corte || w!.cargado || '', usuario }, { priority: a.orden });
      if (despues.mode !== 'disjunctive') throw new Error(despues.motivo ?? 'no se pudo calcular.');
      return [q, antes, compararPrioridad(a.orden!, antes, despues)];
    });
  };
  const chips = useMemo(() => sugerencias(resumen && contextoDe(resumen, programa)), [resumen, programa]);
  return <Ctx.Provider value={{ abierto, abrir: setAbierto, mensajes, ocupado, chips, preguntar, ejecutar }}>{children}</Ctx.Provider>;
}
