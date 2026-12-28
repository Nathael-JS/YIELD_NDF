// Áreas de la app: cada una con sus archivos, su menú y sus páginas.
// Las rutas van con el área delante: /yield/carga, /wip/validacion…
import { useLocation } from 'react-router-dom';
import type { FileType } from './store.ts';

export type AreaId = 'yield' | 'wip' | 'fallas';
/** `alias`: otras palabras con las que se busca (Ctrl K); `grupo`: en qué grupo del buscador sale una página que no está en el menú. */
export type Item = { label: string; to: string; icon: string; alias?: string; grupo?: 'Análisis' | 'Operación' };
export interface Area {
  id: AreaId; name: string; hint: string; icon: string;
  /** Archivos que se cargan en esta área (Cargar archivos y Validación muestran solo estos). */
  files: FileType[];
  /** Menú lateral y buscador: vistas principales (Ctrl 1, 2, 3), análisis y operación. */
  menu: { titulo: string; items: Item[] }[];
  /** Páginas fuera del menú: Validación se abre desde Cargar archivos, Comparar días desde Flujo y acumulación, Stock y ensamble desde Subensambles, Gráficos (WIP) desde Resumen y Piso desde Pantallas; todas salen en Ctrl K. */
  otras: Item[];
}

// íconos de trazo (24×24): uno por página, para los rieles cerrados
export const I = {
  carga: 'M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3', valid: 'M9 12l2 2 4-4M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
  yield: 'M4 19h16M7 16V9m5 7V5m5 11v-5', wip: 'M3 12h4l2-6 4 12 2-6h6', dl: 'M12 4v11m0 0-4-4m4 4 4-4M4 19h16', pal: 'M4 8l8-4 8 4-8 4-8-4zm0 0v8l8 4 8-4V8M12 12v8',
  inicio: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', graf: 'M4 20V10m6 10V4m6 16v-8m4 8H2', label: 'M4 5h16v14H4zM8 9v6m3-6v6m3-6v6m3-6v6',
  comp: 'M7 7h13m0 0-3-3m3 3-3 3M17 17H4m0 0 3-3m-3 3 3 3', ndf: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', hist: 'M12 7v5l3 3M12 21a9 9 0 1 0-9-9', reloj: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  cuentas: 'M16 19v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 19v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6', base: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  areas: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', dash: 'M3 17a9 9 0 0 1 18 0M12 17l4-6M12 17h.01M3 20h18', tabla: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14', tv: 'M3 5h18v11H3zM8 20h8M12 16v4', falla: 'M12 9v4m0 4h.01M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z',
};

const menu = (a: AreaId, vistas: Item[], analisis: Item[] = []) => [
  { titulo: 'Vistas principales', items: vistas },
  { titulo: 'Análisis', items: [{ label: 'Historial', to: `/${a}/historial`, icon: I.hist }, ...analisis] },
  { titulo: 'Operación', items: [{ label: 'Cargar archivos', to: `/${a}/carga`, icon: I.carga, alias: 'subir' }, { label: 'Descargas', to: `/${a}/descargas`, icon: I.dl, alias: 'exportar' }] },
];
const valid = (a: AreaId): Item => ({ label: 'Validación', to: `/${a}/validacion`, icon: I.valid, grupo: 'Operación' });

export const AREAS: Area[] = [
  { id: 'wip', name: 'WIP', hint: 'Dónde está cada pieza y desde hace cuánto', icon: I.wip, files: ['WIP', 'WIPMO', 'VINCULOS', 'SUBTOTAL'],
    menu: menu('wip', [{ label: 'Resumen', to: '/wip', icon: I.dash }, { label: 'Flujo y acumulación', to: '/wip/piezas', icon: I.wip, alias: 'piezas' }, { label: 'Hora por hora', to: '/wip/horas', icon: I.reloj, alias: 'hxh' }],
      [{ label: 'Subensambles', to: '/wip/subensambles', icon: I.tabla }]),
    otras: [valid('wip'), { label: 'Comparar días', to: '/wip/comparativas', icon: I.comp, grupo: 'Análisis' }, { label: 'Stock y ensamble', to: '/wip/ensambles', icon: I.dash, grupo: 'Análisis' }, { label: 'Gráficos', to: '/wip#graficos', icon: I.graf, grupo: 'Análisis' }, { label: 'Piso', to: '/wip/piso', icon: I.tv, grupo: 'Operación', alias: 'tv pantalla' }] },
  { id: 'yield', name: 'Yield', hint: 'FPY, Final Yield y NDF por estación', icon: I.yield, files: ['TCQS', 'FALLAS', 'QM', 'DFAN'],
    menu: menu('yield', [{ label: 'Resumen', to: '/yield', icon: I.dash }, { label: 'NDF', to: '/yield/ndf', icon: I.ndf }],
      [{ label: 'Comparar periodos', to: '/yield/comparativas', icon: I.comp }, { label: 'Gráficos', to: '/yield/graficos', icon: I.graf }]),
    otras: [valid('yield')] },
  { id: 'fallas', name: 'Fallas', hint: 'Qué componentes fallan, dónde y cuánto tardan en repararse', icon: I.falla, files: ['QC'],
    menu: menu('fallas', [{ label: 'Reporte de fallas', to: '/fallas', icon: I.falla }]), otras: [valid('fallas')] },
];

export const areaById = (id?: string) => AREAS.find((a) => a.id === id);
/** El área de una ruta («/wip/carga» → WIP); fuera de un área (inicio, cuentas…) no hay. */
export const areaOf = (path: string) => areaById(path.split('/')[1]);
/** Áreas que usa una cuenta (las marca un administrador en Cuentas); sin dato (sesión de antes de 0.74), las tres. */
export const areasDe = (permitidas?: AreaId[]) => (permitidas ? AREAS.filter((a) => permitidas.includes(a.id)) : AREAS);

/** Área de la página actual (las páginas compartidas —Carga, Validación, Historial, Descargas— la toman de la ruta). */
export const useArea = () => areaOf(useLocation().pathname) ?? AREAS[1];
