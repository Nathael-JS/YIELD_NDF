# Fase 4 · limpieza, sesiones y pantallas, inglés, animación y Yield (plan, 2 dic)

Sigue a [WIP3.md](WIP3.md) y [HxH.md](HxH.md). Un solo PR.

> **Avance:** L1–L7 hechos (0.67.0); toda la app en inglés (0.69.0, `src/lib/en.ts`). HTML y PDF en inglés y cookie propia de las pantallas (0.70.0). Gráficos y Comparativas en una pantalla usan su dueño (0.72.1) y el HTML de Hora por hora trae los bloques (0.72.2): WIP4 completo.

## Decisiones (con el usuario)

- **Vaciado:** limpieza **por tabla** (con respaldo general antes) y **compactar** la base para que el espacio se libere de verdad.
- **Inglés:** mecanismo de idioma (ES/EN, se recuerda en el equipo) y traducción de menús, login y páginas principales; lo demás, en PRs siguientes con el mismo mecanismo.
- **Sesiones:** sesiones activas con IP, navegador y última actividad; cada quien cierra las suyas y el administrador cualquiera. Cerrar sesión en una pestaña cierra las demás.
- **Control remoto de pantallas (en pruebas):** una pantalla de piso abre `/pantalla/<nombre>` y el administrador elige desde un panel qué muestra (Dashboard, Hora por hora, Reproducir, Gráficos) y un mensaje; la pantalla cambia sola.

## Crítica de diseño (Yield, NDF y Hora por hora, con datos reales)

**Lo que funciona:** la jerarquía de Inicio (la cifra de FPY manda), las tarjetas «Dónde mirar primero» con su diagnóstico, el semáforo con palabra y no solo color, y el panel lateral de NDF con su barra dividida.

| # | Dónde | Hallazgo | Severidad | Arreglo |
|---|---|---|---|---|
| 1 | Todas las áreas | El recordatorio de carga del WIP sale también en Yield y Pallets, tapando gráficas | Moderada | Mostrarlo solo dentro del área WIP |
| 2 | Yield por estación | La gráfica de barras deja ~150 px vacíos bajo los nombres girados | Menor | Reservar solo el alto del nombre más largo |
| 3 | Yield · Inicio | «Sin filtro de proyecto» queda más abajo que los botones vecinos | Menor | Alinear al centro de la fila |
| 4 | NDF | Códigos de error con `\n` literal (`Step=724\nName=…`) en el eje y la tabla | Moderada | Mostrar el salto como « · » |
| 5 | Pareto (Yield y NDF) | Todas las barras del mismo naranja: no destaca la mayor como dice el sistema de diseño | Menor | La mayor en `accent` (clase `is-top`) |
| 6 | Gráficas | La entrada es un crecimiento de 0.45 s igual para todas: no comunica el «llenado» | Mejora | Animación por bloques (abajo) |

**Animación de llenado tipo bloques («tetris»):** cada barra se arma con bloques que caen y se apilan (1 bloque ≈ N piezas, tope de ~30 por columna), escalonados por columna; al reproducir, solo caen los nuevos. Sin librería: React genera los bloques y CSS los anima (`transform` + `animation-delay`), con `prefers-reduced-motion` como barra normal. Se aplica a Producción por hora (app y HTML).

## Fases

| Fase | Qué |
|---|---|
| L1 | Limpieza por tabla + compactar (VACUUM) con tamaños antes y después |
| L2 | Sesiones activas (IP, navegador, última actividad, cerrar a distancia) y cerrar sesión en todas las pestañas |
| L3 | Pantallas remotas en pruebas: `/pantalla/<nombre>`, panel del administrador y tabla `pantallas` |
| L4 | Idioma ES/EN: diccionario y selector; menús, login y páginas principales |
| L5 | Animación por bloques y hallazgos 1–5 de la crítica |
| L6 | HTML y PDF: leyenda de versión demo, impresión limpia y PDF de Hora por hora |
| L7 | Optimización: leer el Excel en un *Web Worker* (`read-excel-file/web-worker`) para que la página no se congele |

## Pantallas sin inicio de sesión (0.68)

- **Enlace secreto por pantalla:** abre una sesión de solo lectura (30 días) que solo lee el WIP del dueño.
- **Se actualiza sola** al cargar un WIP; también con «Actualizar» o al editarla.
- **Eliminar** desconecta la TV, y **«Nuevo enlace»** invalida el anterior.
- **Máximo 8** pantallas, con filtro de etapa.
- **Cualquier cuenta** maneja las suyas; el administrador, todas.
- **Cookie propia** (`yc_pantalla`, 0.70): abrir el enlace en el navegador de una cuenta no la desconecta.
- **Pendiente:** aviso inmediato por WebSocket si un día hacen falta más de 8 pantallas o cambios en menos de 15 s.
