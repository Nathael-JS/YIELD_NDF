# Subensambles por empacar: diseño

Usa el sistema visual de Line Control, sin dependencias nuevas. La página es `src/areas/wip/PorEmpacar.tsx` y el HTML descargable, `src/informe/subensambles.tsx`; los dos dibujan `src/areas/wip/VistaSub.tsx`.

## 1. Orden de la pantalla

| # | Bloque | Pregunta que contesta | Pieza de la app |
| --- | --- | --- | --- |
| 1 | Filtros | ¿De qué hablo? | `MultiSelect`, `app-wip-filters`, `QuitarFiltros` |
| 2 | Por empacar (principal) | ¿Cuánto falta y en qué estado? | Bloque nuevo con `useCuenta` y la barra que ya existe |
| 3 | En stock, Pares posibles, Con falla, Más de 100 h | ¿Qué hago primero? | `KpiTile` |
| 4 | Por orden, Dónde están, Cuánto llevan esperando | ¿Dónde está el atraso? | Filas con barra de Stock y ensamble |
| 5 | Orden por estación | El detalle | `MatrizSub`, con Total, Empacadas y Por empacar |
| 6 | Historial por día | ¿Cómo va? | `SubHistorial`, sin cambios |

Si no está cargado el archivo total, la página se queda como hoy.

## 2. Tokens

Ya existen en `src/styles/tokens.css`, con modo claro y oscuro.

| Uso | Token | Claro | Oscuro |
| --- | --- | --- | --- |
| Fondo, tarjeta | `--bg`, `--surface-000` | #f4f5f7, #ffffff | #0f172a, #1e293b |
| Texto secundario | `--ink-muted` | #5b6b82 | #94a3b8 |
| En stock | `--data-pass` | #2563eb | #3b82f6 |
| En proceso | `--data-second` | #0891b2 | #06b6d4 |
| Con falla | `--sem-bad` | #dc2626 | #ef4444 |

- Espacios: 4, 8, 12, 16, 24, 32 y 48. Radios: 6, 8 y 12. Sombra solo en lo que flota.
- Tipografía: Barlow para texto y números grandes, IBM Plex Mono para órdenes y cifras de tabla.
- Un color, un significado: azul es stock en toda la página, también en la tabla.

## 3. Filtros

| Filtro | Columna | Cómo se cambia |
| --- | --- | --- |
| Órdenes | MO_NUMBER | Lista o tocar una fila de «Por orden» |
| Estado | SHIP_NO, ERROR_FLAG, WIP_GROUP | Lista |
| Viene de | GROUP_NAME | Lista |
| Llegó desde, hasta | IN_STATION_TIME | Fechas |
| Estación | WIP_GROUP | Tocar una fila de «Dónde están» |
| Espera | HOUR | Tocar una fila de «Cuánto llevan esperando» |

Reglas:

1. Los filtros se suman y valen para toda la página, con dos excepciones: la 2 y la 3.
2. Cada gráfica conserva todas sus filas y resalta la elegida, para poder cambiarla.
3. Pares posibles usa el stock de todas las órdenes, porque un par puede mezclarlas.
4. Total, Empacadas y el avance solo cambian con Órdenes. Los demás filtros describen lo que falta.
5. Tocar otra vez la fila elegida quita el filtro.
6. Con un filtro que no sea Órdenes, el número grande dice «con estos filtros».

**Compartir una vista:** los filtros van en la dirección después de `#`. Esa parte no se envía al servidor, así que los números de orden no quedan en sus registros. Quien abre el enlace necesita tener cargado el mismo archivo: el enlace no lleva datos.

**Detalle:** tocar una tarjeta o un número de la tabla abre sus series en la ventana que ya existe. «Ver series», junto a las empacadas, las lista con su SHIP_NO.

## 4. Movimiento

| Qué | Cómo |
| --- | --- |
| Números que cambian | Cuentan hasta su valor, 600 ms (`useCuenta`) |
| Carga | `Esqueleto` |
| Barras y tarjetas al tocar | `--dur-1` 140 ms o `--dur-2` 240 ms, con `--ease-out` |
| Entrada de la página | Una sola vez, como en las demás |

Con «reducir movimiento» activo no se anima nada.

## 5. Accesibilidad

Revisión con axe (WCAG 2.0 a 2.2, A y AA) en la página real; el detalle está en [TESTS.md](TESTS.md). Se corrigieron cuatro fallas del marco de la app (E61 en [ERRORES.md](../ERRORES.md)).

- El color nunca va solo: cada barra lleva su número y cada estado su nombre.
- Los tres colores se distinguen con daltonismo rojo y verde. En oscuro, el cian queda un poco más claro de lo recomendado para gráficas; se conserva porque es el de toda la app.
- Cada fila y cada número es un botón con nombre completo para lector de pantalla y foco visible.

## 6. Lo que no se incluye

| Sugerido | Por qué no |
| --- | --- |
| Calor por hora y día | IN_STATION_TIME es la última llegada, no producción. «Cuánto llevan esperando» usa la misma columna y sirve para decidir |
| Dona de GROUP_NAME | Muchas estaciones con pocas piezas; en barras se comparan mejor |
| Barra y línea de ERROR_FLAG por orden | Son pocas piezas; el rojo en «Por orden» ya las muestra |
| Tailwind, Recharts, Framer Motion | Duplican lo que la app ya tiene |
