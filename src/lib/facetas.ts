/** Filtros conectados: cada filtro ofrece solo lo que existe con lo elegido en los demás, sin importar en qué orden se eligió. Un campo puede
 * tener varios valores (una orden que se usa en dos ensambles). Una pasada: la fila que solo falla en un campo sigue siendo opción de ese campo. */
export function facetas<T, K extends string>(xs: T[], campos: readonly K[], f: Record<K, string[]>, de: (x: T, k: K) => string | string[]) {
  const lista: T[] = [], ops = Object.fromEntries(campos.map((k) => [k, new Set<string>()])) as Record<K, Set<string>>;
  const activos = campos.filter((k) => f[k].length), elegidos = Object.fromEntries(activos.map((k) => [k, new Set(f[k])])) as Record<K, Set<string>>;
  for (const x of xs) {
    const v = (k: K) => { const y = de(x, k); return Array.isArray(y) ? y : [y]; }, falla = activos.filter((k) => !v(k).some((y) => elegidos[k].has(y)));
    if (falla.length > 1) continue;
    for (const k of falla.length ? falla : campos) for (const y of v(k)) if (y) ops[k].add(y);
    if (!falla.length) lista.push(x);
  }
  return { lista, opciones: Object.fromEntries(campos.map((k) => [k, [...ops[k]].sort()])) as Record<K, string[]>, activos: activos.length };
}
