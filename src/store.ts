// Estado de la app. Sesión e historial en localStorage; el último archivo de cada tipo en IndexedDB (lib/saved.ts).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Period, Tone } from './components/ui.tsx';
import { useMemo } from 'react';
import type { ParsedFile } from './lib/files.ts';
import { apiLogout, apiMe, loadModelos, setOnExpired, type Modelos, type Sesion } from './lib/db.ts';
import { dropAll, dropFile, loadFiles, saveFile } from './lib/saved.ts';
import { borrarFiltros } from './lib/filtro.ts';
import { modelKey, readTcqs, setMetas } from './lib/tcqs.ts';

// Los modelos de Juliet (BOM) viven en la base (`modelos`); se actualizan en Base de datos.
// FALLAS = reporte de primeras fallas por unidad (códigos de error), para la página NDF; WIP = reporte WIP del MES por pieza
export const FILE_TYPES = ['TCQS', 'FALLAS', 'WIP', 'DN', 'TARIMAS', 'QM', 'DFAN', 'WIPMO', 'QC', 'VINCULOS'] as const; // QM y DFAN: DATA ANALYSIS y QM (Análisis)
export type FileType = (typeof FILE_TYPES)[number];

/** `cargado`: hora local de la carga («2026-11-23 10:15:00»); los archivos guardados antes de 0.27 no la traen. */
export interface LoadedFile extends ParsedFile { name: string; loadedAt: string; cargado?: string }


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
  errors: Partial<Record<FileType, string>>;
  /** Modelos del proyecto guardados en la base; null = sin lista (se usan todos los modelos del TCQS). */
  modelos: Modelos | null;
  /** Ya se preguntó a la base por la lista (con o sin respuesta): hasta entonces no se guarda nada. */
  modelosListos: boolean;
  reloadModelos: () => Promise<void>;
  /** Con la respuesta del servidor (POST /api/login). */
  login: (s: Sesion) => void;
  /** Solo deciden qué se muestra; los permisos los revisa el servidor en cada llamada. */
  admin: boolean;
  cuenta: Pick<Sesion, 'principal' | 'mfa' | 'debeCambiar' | 'mfaPendiente' | 'ml' | 'metas' | 'areas'> & { usuario?: string };
  logout: (avisar?: boolean) => void;
  setPeriod: (p: Period) => void;
  setFile: (t: FileType, f: LoadedFile) => void;
  setError: (t: FileType, msg: string) => void;
  /** Quita el archivo de la app y de lo guardado en este equipo (no toca la base). */
  removeFile: (t: FileType) => void;
  setDb: (db: [Tone, string] | null, savedKey?: string) => void;
}

export const shortDate = (d: Date) =>
  d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', '');

/** Última actividad (la lee pages/Inactividad.tsx en todas las pestañas). */
export const marcarActividad = () => { try { localStorage.setItem('yc-actividad', String(Date.now())); } catch { /* sin almacenamiento: cuenta esta pestaña */ } };

const NADA = { principal: false, mfa: false, debeCambiar: false, mfaPendiente: false };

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
      errors: {},
      admin: false,
      cuenta: NADA,
      modelos: null,
      modelosListos: false,
      reloadModelos: () => loadModelos().then((m) => { set({ modelos: m.modelos.length ? m : null }); }).finally(() => set({ modelosListos: true })),
      login: (s) => { setMetas(s.metas); set({ user: s.nombre, session: s.sesion, admin: s.admin, cuenta: s, db: null }); useApp.getState().reloadModelos().catch(() => {}); },
      // al salir se borran también los archivos guardados: el equipo puede ser compartido
      // lo que no se pudo subir a la base sale antes que el logout (la petición ya lleva la cookie de la sesión)
      logout: (avisar = true) => { if (avisar) canal?.postMessage('salir'); apiLogout().catch(() => {}); dropAll().catch(() => {}); borrarFiltros(); set({ user: null, admin: false, cuenta: NADA, files: {}, errors: {}, savedKey: '', modelos: null, modelosListos: false }); },
      setPeriod: (period) => set({ period }),
      setFile: (t, f) => { saveFile(t, f).catch(() => {}); set((s) => ({
        db: t === 'TCQS' ? null : s.db, // el aviso «Guardado en el historial» era del TCQS anterior
        files: { ...s.files, [t]: f },
        errors: { ...s.errors, [t]: undefined },
      })); },
      // un archivo con error reemplaza al anterior: no comparar con datos viejos sin avisar
      setDb: (db, savedKey) => set((s) => ({ db, savedKey: savedKey ?? s.savedKey })),
      removeFile: (t) => { dropFile(t).catch(() => {}); set((s) => ({ files: { ...s.files, [t]: undefined }, errors: { ...s.errors, [t]: undefined }, savedKey: '', db: null })); },
      setError: (t, msg) => { dropFile(t).catch(() => {}); set((s) => ({ errors: { ...s.errors, [t]: msg }, files: { ...s.files, [t]: undefined } })); },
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
if (typeof indexedDB !== 'undefined') {
  loadFiles().then((saved) => {
    if (useApp.getState().user) useApp.setState((s) => ({ files: { ...Object.fromEntries(FILE_TYPES.filter((t) => saved[t]).map((t) => [t, saved[t]])), ...s.files } }));
  }).catch(() => {});
}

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
