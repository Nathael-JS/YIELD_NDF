// Filtros recordados por pestaña (sessionStorage): se quedan al cambiar de sección o recargar y se borran al cerrar sesión.
import { useEffect, useState } from 'react';

const PRE = 'yc-f:';

/** Como useState, pero recordado con `llave`. Sin llave (pantallas de piso con sus filtros fijos) no se guarda. */
export function useFiltro<T>(llave: string | null, inicial: T) {
  const [v, setV] = useState<T>(() => {
    if (llave) try { const s = sessionStorage.getItem(PRE + llave); if (s) return JSON.parse(s) as T; } catch { /* sin almacenamiento */ }
    return inicial;
  });
  useEffect(() => { if (llave) try { if (v === undefined) sessionStorage.removeItem(PRE + llave); else sessionStorage.setItem(PRE + llave, JSON.stringify(v)); } catch { /* sin almacenamiento: solo esta vez */ } }, [llave, v]);
  return [v, setV] as const;
}

export const borrarFiltros = () => {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith(PRE)).forEach((k) => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
};
