// Filtros recordados por pestaña (sessionStorage): se quedan al cambiar de sección o recargar y se borran al cerrar sesión.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const PRE = 'yc-f:';

/** Como useState, pero recordado con `llave`. Sin llave (pantallas de piso con sus filtros fijos) no se guarda. */
export function useFiltro<T>(llave: string | null, inicial: T) {
  const [v, setV] = useState<T>(() => {
    // un filtro de una versión anterior: los campos nuevos toman su valor inicial
    if (llave) try { const s = sessionStorage.getItem(PRE + llave); if (s) { const x = JSON.parse(s); return (inicial && typeof inicial === 'object' && !Array.isArray(inicial) ? { ...inicial, ...x } : x) as T; } } catch { /* sin almacenamiento */ }
    return inicial;
  });
  useEffect(() => { if (llave) try { if (v === undefined) sessionStorage.removeItem(PRE + llave); else sessionStorage.setItem(PRE + llave, JSON.stringify(v)); } catch { /* sin almacenamiento: solo esta vez */ } }, [llave, v]);
  return [v, setV] as const;
}

/** Filtros en la dirección, después de «#» (`#mo=A&mo=B`): se comparten con el enlace y esa parte no llega al servidor ni a sus registros.
 * `campos`: una lista constante, fuera del componente. */
export function useFiltroUrl<K extends string>(campos: readonly K[]) {
  const { hash } = useLocation(), ir = useNavigate();
  const f = useMemo(() => { const q = new URLSearchParams(hash.slice(1)); return Object.fromEntries(campos.map((k) => [k, q.getAll(k).filter(Boolean)])) as Record<K, string[]>; }, [hash, campos]);
  const set = (x: Record<K, string[]>) => ir({ hash: new URLSearchParams(campos.flatMap((k) => x[k].map((v) => [k, v]))).toString() }, { replace: true });
  return [f, set] as const;
}

/** Un dato recordado igual que un filtro, desde fuera de un componente (`undefined`: se olvida). */
export const recordar = (llave: string, v: unknown) => { try { if (v === undefined) sessionStorage.removeItem(PRE + llave); else sessionStorage.setItem(PRE + llave, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
export const recordado = <T>(llave: string): T | undefined => { try { return JSON.parse(sessionStorage.getItem(PRE + llave) ?? 'null') ?? undefined; } catch { return undefined; } };

export const borrarFiltros = () => {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith(PRE)).forEach((k) => sessionStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
};
