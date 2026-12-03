# Rediseño visual · plan

Vista previa: [vista-previa.html](vista-previa.html), con datos inventados. Se abre en el navegador; arriba se cambia la dirección (A o B) y el tema (claro u oscuro).

**Objetivo:** que la app se vea más moderna y cuidada, sin dejar de ser fácil de usar. Se mejoran animaciones, filtros, menús, botones y tipografía.

**Profundidad:** *Evolución*. Cambian los valores de los tokens y el estilo de los componentes. Las pantallas, los flujos y la estructura de datos no cambian.

## Qué se queda, qué evoluciona y qué se retira

| Rasgo | Hoy | Decisión | Por qué |
|---|---|---|---|
| Color de marca | Verde azulado `#0d6157` | **Se queda** | Ya es la identidad de la app, contrasta bien y se distingue del naranja de las fallas. |
| Tipografía | IBM Plex Sans y Mono | **Se queda, con nueva escala** | Ya está instalada y es técnica y legible. Falta jerarquía: hoy casi todo es 14 px. |
| Números de KPI | Mono 36 px | **Evoluciona** a Sans 600 con números tabulares | La mono en números grandes se ve de terminal; la Sans tabular se lee mejor y se alinea igual. |
| Etiquetas en MAYÚSCULAS | KPIs y títulos de tarjeta | **Se retira** (solo en grupos del menú) | Pesan visualmente y se leen más lento; se reemplazan por 13 px 500 en gris. |
| Radios | 4, 6 y 10 px | **Evoluciona** a 6, 8 y 14 px, y píldora en chips y segmentados | Las esquinas más suaves se ven actuales; la píldora distingue lo que se elige de lo que se presiona. |
| Sombras | Una sombra de 1 px | **Evoluciona** a dos capas, más una sombra de hover | Da profundidad sin verse pesado; la elevación al pasar el mouse indica qué se puede hacer clic. |
| Selects nativos (Modelo, Orden, Estación) | `<select>` y MultiSelect | **Evoluciona** a chips de filtro con conteo, búsqueda y etiquetas quitables | Los filtros activos se ven sin abrir nada, y quitar uno toma un clic. |
| Periodo (`PeriodTabs`, `Segmented`) | Recuadro con borde | **Evoluciona** a píldora con indicador que se desliza | Es más ligero, y el movimiento confirma el cambio. |
| Menú lateral | Riel de íconos que se expande al pasar el mouse | **Evoluciona** a menú con nombres y grupos (Datos / Análisis) en escritorio | Hoy hay que adivinar qué es cada ícono. En pantallas angostas se queda como riel. |
| Cambio de área | Botón «YIELD» | **Evoluciona** a menú desplegable con descripción y atajos 1, 2 y 3 | Se ve qué hay en cada área antes de entrar. |
| Barra superior | Blanca y sólida | **Evoluciona** a translúcida con desenfoque, más un buscador con Ctrl K | Se ve actual y deja lugar para buscar órdenes, seriales y páginas (fase 4). |
| Movimiento | Duraciones sueltas (`.15s`, `.22s`) | **Evoluciona** a tokens (`--dur-1/2/3`, `--ease-out`, `--ease-spring`) | Todo se mueve igual, y se respeta «reducir movimiento» del sistema. |
| Estados vacíos y de carga | Texto en una tarjeta | **Evoluciona** a esqueletos al cargar | La pantalla no salta y se entiende que algo viene. |
| Avisos (toast) | Tarjeta con borde izquierdo | **Evoluciona** a entrada con rebote corto e ícono | Se notan más sin ser molestos. |
| Modo oscuro | Existe | **Se queda** y se ajustan los tonos nuevos | Las mismas decisiones en los dos temas. |

**Dirección B (azul con Inter):** cambia el verde azulado por azul y Plex por Inter. Se ve más «SaaS genérico» y obliga a instalar otra fuente. La dejo solo para comparar: **recomiendo la A**.

## Fases

Cada fase va en su propio PR, con vista previa y tu visto bueno antes del merge.

1. **Tokens.** Se cambian `tokens.css` y el artefacto del sistema de diseño.
   - Radios, sombras en capas, `--ink-faint`, `--brand-ring`, `--surface-glass` y los tokens de movimiento.
   - Escala tipográfica: display 28, título 20, sección 16, cuerpo 14, etiqueta 13 y código en mono 12.5.
   - Anillo de foco con `box-shadow` (3 px).
   - Este cambio llega a toda la app de una vez.
2. **Componentes base.**
   - `Button`: estado presionado, estado cargando y variante de peligro.
   - `KpiTile`: número en Sans, cambio en píldora y una mini gráfica opcional.
   - `Segmented` y `PeriodTabs`: indicador que se desliza.
   - `Badge`: con punto de color.
   - `.yc-table`: encabezado fijo y fila resaltada al pasar el mouse.
3. **Filtros.** `MultiSelect` y `FiltrosY` pasan a chips con conteo, búsqueda y etiquetas quitables. Mismo comportamiento en cascada: Modelo → Orden → Estación.
4. **Navegación.**
   - Menú lateral con nombres y grupos.
   - Menú de áreas desplegable.
   - Barra superior translúcida.
   - Buscador con Ctrl K: busca páginas primero, y después órdenes y seriales si hay datos cargados.
5. **Movimiento y estados.** Entrada escalonada de las tarjetas, barras que crecen al cargar, esqueletos y avisos.
6. **Revisión.** `/ui-design-review:review` en Yield, NDF, WIP y Pallets. Contraste en los dos temas, a 390 px de ancho y con «reducir movimiento».

## Lo que no se hace

- No se agregan librerías nuevas. Las animaciones son CSS con tokens, sin `motion` ni Radix, porque lo que hay alcanza.
- No se cambian los colores de datos (verde azulado = pasa, naranja = falla, azul = 2do pase): la gente ya los lee así.
- No se cambian los textos ni el orden de las pantallas.
