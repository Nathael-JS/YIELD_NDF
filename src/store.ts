// Estado de la app. Sesión e historial en localStorage; el último archivo de cada tipo en IndexedDB (lib/saved.ts).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Period, Tone } from './components/ui.tsx';
import { useMemo } from 'react';
import type { ParsedFile } from './lib/files.ts';
import { apiLogout, apiMe, loadArchivo, loadArchivos, loadModelos, loadTotales, loadVinculos, setOnExpired, type Copiado, type Modelos, type Sesion, olvidarTodo } from './lib/db.ts';
import { dropAll, dropFile, loadFiles, saveFile } from './lib/saved.ts';
import { cerrarPreguntas } from './lib/confirmar.ts';
import { borrarFiltros } from './lib/filtro.ts';
import { modelKey, readTcqs, setMetas } from './lib/tcqs.ts';

// Los modelos de Juliet (BOM) viven en la base (`modelos`); se actualizan en Base de datos.
// FALLAS = reporte de primeras fallas por unidad (códigos de error), para la página NDF; WIP = reporte WIP del MES por pieza
export const FILE_TYPES = ['TCQS', 'FALLAS', 'WIP', 'QM', 'DFAN', 'WIPMO', 'QC', 'VINCULOS', 'SUBTOTAL'] as const; // QM y DFAN: DATA ANALYSIS y QM (Análisis)
export type FileType = (typeof FILE_TYPES)[number];

/** `cargado`: hora local de la carga («2026-11-23 10:15:00»); los archivos guardados antes de 0.27 no la traen. */
export interface LoadedFile extends ParsedFile { name: string; loadedAt: string; cargado?: string; /** SUBTOTAL: la carga anterior, para ver qué cambió. */ antes?: LoadedFile; /** VINCULOS: trae piezas que aún no llegan a la base. */ pendiente?: boolean; /** Volvió de la base: su resumen ya está en el historial. */ enBase?: boolean }


interface State {
  user: string | null;
  period: Period;
  /** Idioma de la interfaz (src/lib/i18n.ts). */
  idioma: 'es' | 'en';
  setIdioma: (i: 'es' | 'en') => void;
  /** Una por inicio de sesión: agrupa las cargas del historial en Neon. */
  session: string;
  /** Última carga ya guardada en Neon (archivo + hora), para no guardarla dos veces. */
  savedKey: string;
  db: [Tone, string] | null;
  files: Partial<Record<FileType, LoadedFile>>;
  /** Modelos del proyecto guardados en la base; null = sin lista (se usan todos los modelos del TCQS). */
  modelos: Modelos | null;
  /** Ya se preguntó a la base por la lista (con o sin respuesta): hasta entonces no se guarda nada. */
  modelosListos: boolean;
  reloadModelos: () => Promise<void>;
  /** Con la respuesta del servidor (POST /api/login). */
  login: (s: Sesion) => void;
  /** Solo deciden qué se muestra; los permisos los revisa el servidor en cada llamada. */
  admin: boolean;
  cuenta: Pick<Sesion, 'principal' | 'mfa' | 'debeCambiar' | 'mfaPendiente' | 'metas' | 'areas' | 'rutasEditables'> & { usuario?: string };
  logout: (avisar?: boolean) => void;
  setPeriod: (p: Period) => void;
  setFile: (t: FileType, f: LoadedFile) => void;
  /** Quita el archivo de la app y de lo guardado en este equipo (no toca la base). */
  removeFile: (t: FileType) => void;
  setDb: (db: [Tone, string] | null, savedKey?: string) => void;
}

export const shortDate = (d: Date) =>
  d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', '');

/** Última actividad (la lee pages/Inactividad.tsx en todas las pestañas). */
export const marcarActividad = () => { try { localStorage.setItem('yc-actividad', String(Date.now())); } catch { /* sin almacenamiento: cuenta esta pestaña */ } };

const NADA = { principal: false, mfa: false, debeCambiar: false, mfaPendiente: false };

/** Del total de subensambles se guardan en la base las dos últimas cargas, y de los vínculos la suma: al entrar vuelven, en este equipo o en otro. */
let recuperado: Promise<void> = Promise.resolve();
/** Antes de cargar otro total u otros vínculos: que ya estén los que había. */
export const totalListo = () => recuperado;
export const deBase = (x: { nombre: string; cargado: string; datos: ParsedFile }): LoadedFile => ({ ...x.datos, name: x.nombre, cargado: x.cargado, loadedAt: shortDate(new Date(x.cargado.replace(' ', 'T'))) });
async function recuperar(s: Sesion) {
  if (!s.areas?.includes('wip')) return;
  await locales;
  // los vínculos solo bajan si la base tiene unos más nuevos: pesan varios MB y esto corre en cada recarga
  const [xs, v] = await Promise.all([loadTotales().catch(() => []), loadVinculos(useApp.getState().files.VINCULOS?.cargado).catch(() => undefined)]), st = useApp.getState(), [ultimo, antes] = xs.map(deBase);
  // gana la carga más reciente: la de este equipo pudo no llegar a la base; y si ya salió o entró otra cuenta, no se pone nada
  if (st.session !== s.sesion || !st.user) return;
  const files = { ...st.files };
  if (ultimo && ultimo.cargado! > (files.SUBTOTAL?.cargado ?? '')) files.SUBTOTAL = { ...ultimo, antes };
  if (v && !files.VINCULOS?.pendiente && v.cargado > (files.VINCULOS?.cargado ?? '')) saveFile('VINCULOS', files.VINCULOS = deBase(v)).catch(() => {}); // al recargar ya no se vuelve a bajar
  useApp.setState({ files });
}
/** Yield y WIP: el último archivo de cada reporte. Baja solo el que la base tenga más nuevo que este equipo; el que no alcanzó a subir se reintenta. */
async function recuperarArchivos(s: Sesion) {
  const aqui = await locales, sigue = () => { const st = useApp.getState(); return st.session === s.sesion && !!st.user; };
  // al ver una carga del historial («Base · …») se queda esa; y si mientras bajaba se cargó otro, gana el nuevo
  const falta = (tipo: FileType, cargado: string) => { const f = useApp.getState().files[tipo]; return sigue() && !f?.name.startsWith('Base ·') && cargado > (f?.cargado ?? ''); };
  await Promise.all((await loadArchivos()).filter((a) => falta(a.tipo, a.cargado)).map(async ({ tipo }) => {
    const x = await loadArchivo(tipo).catch(() => null);
    if (!x || !falta(tipo, x.cargado)) return;
    const f: LoadedFile = { ...deBase(x), enBase: true };
    useApp.setState((st) => ({ files: { ...st.files, [tipo]: f } }));
    saveFile(tipo, f).catch(() => {});
  }));
  const quedan = Object.keys(aqui ?? {}).filter((k) => k.startsWith('copia:')).map((k) => k.slice(6) as Copiado);
  if (!quedan.length || !sigue()) return;
  const { guardarCopia } = await import('./lib/archivos.ts');
  for (const t of quedan) { const f = useApp.getState().files[t]; if (f && sigue() && f.cargado === aqui![`copia:${t}`]) await guardarCopia(t, f, () => useApp.getState().files[t] === f).catch(() => {}); }
}

export const useApp = create<State>()(
  persist(
    (set) => ({
      user: null,
      period: 'semana', idioma: 'es',
      setIdioma: (idioma) => { set({ idioma }); document.documentElement.lang = idioma; },
      session: '',
      savedKey: '',
      db: null,
      files: {},
      admin: false,
      cuenta: NADA,
      modelos: null,
      modelosListos: false,
      reloadModelos: () => loadModelos().then((m) => { set({ modelos: m.modelos.length ? m : null }); }).finally(() => set({ modelosListos: true })),
      login: (s) => { setMetas(s.metas); set({ user: s.nombre, session: s.sesion, admin: s.admin, cuenta: s, db: null }); useApp.getState().reloadModelos().catch(() => {}); recuperado = recuperar(s); recuperarArchivos(s).catch(() => {}); },
      // al salir se borran también los archivos guardados: el equipo puede ser compartido
      // lo que no se pudo subir a la base sale antes que el logout (la petición ya lleva la cookie de la sesión)
      logout: (avisar = true) => { if (avisar) canal?.postMessage('salir'); apiLogout().catch(() => {}); dropAll().catch(() => {}); borrarFiltros(); cerrarPreguntas(); olvidarTodo(); history.replaceState(history.state, '', location.pathname + location.search); /* los filtros después de «#» tampoco pasan a la siguiente cuenta */ set({ user: null, admin: false, cuenta: NADA, files: {}, savedKey: '', modelos: null, modelosListos: false }); },
      setPeriod: (period) => set({ period }),
      setFile: (t, f) => { saveFile(t, f).catch(() => {}); set((s) => ({
        db: t === 'TCQS' ? null : s.db, // el aviso «Guardado en el historial» era del TCQS anterior
        files: { ...s.files, [t]: f },
      })); },
      // un archivo con error reemplaza al anterior: no comparar con datos viejos sin avisar
      setDb: (db, savedKey) => set((s) => ({ db, savedKey: savedKey ?? s.savedKey })),
      removeFile: (t) => { dropFile(t).catch(() => {}); set((s) => ({ files: { ...s.files, [t]: undefined }, savedKey: '', db: null })); },
    }),
    { name: 'yield-control', partialize: ({ user, admin, cuenta, period, session, savedKey, idioma }) => ({ user, admin, cuenta, period, session, savedKey, idioma }) },
  ),
);

// La sesión de verdad la tiene el servidor: si venció (o la cookie no está), se vuelve al login.
setOnExpired(() => { if (useApp.getState().user) useApp.getState().logout(); });
// cerrar sesión en una pestaña la cierra en las demás del mismo navegador (comparten la cookie, que el servidor ya borró)
const canal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('yc-sesion') : null;
if (canal) canal.onmessage = (e) => { if (e.data === 'salir' && useApp.getState().user) useApp.getState().logout(false); };
setMetas(useApp.getState().cuenta.metas); // las del último inicio de sesión, hasta que responda /api/me
if (useApp.getState().user) apiMe().then((s) => { if (useApp.getState().user) useApp.getState().login(s); }).catch(() => {}); // no revive una sesión cerrada por inactividad mientras respondía

// Recupera los archivos guardados al abrir la app (sin pisar uno que se haya cargado mientras tanto).
// Fallar aquí solo significa volver a cargarlos.
const locales = typeof indexedDB === 'undefined' ? undefined
  : loadFiles().then((saved) => {
    if (useApp.getState().user) useApp.setState((s) => ({ files: { ...Object.fromEntries(FILE_TYPES.filter((t) => saved[t]).map((t) => [t, saved[t]])), ...s.files } }));
    return saved;
  }).catch(() => undefined);

/** Filas del TCQS ya filtradas a los modelos del proyecto (si hay lista en la base). */
export function useData() {
  const TCQS = useApp((s) => s.files.TCQS), MODELOS = useApp((s) => s.modelos);
  return useMemo(() => {
    const read = TCQS ? readTcqs(TCQS) : null;
    const bom = MODELOS?.modelos ?? [];
    const models = MODELOS ? new Set(bom.map(modelKey)) : null;
    const all = read?.records ?? [];
    const records = models ? all.filter((r) => models.has(modelKey(r.model))) : all;
    const dates = records.map((r) => r.date).sort();
    return { read, bom, models, all, records, from: dates[0], to: dates.at(-1) };
  }, [TCQS, MODELOS]);
}
