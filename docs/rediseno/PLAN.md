# Rediseño visual · plan

Vistas previas, con datos inventados. Se abren en el navegador.
- [vista-previa.html](vista-previa.html): direcciones A y B. Arriba se cambia la dirección y el tema.
- [vista-previa-c.html](vista-previa-c.html): dirección C, «Premium oscuro», hecha con la skill `ui-ux-pro-max`.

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

## Dirección C · «Premium oscuro»

Más cerca de los sitios premiados: oscuro primero, con la luz de la marca sobre el fondo, paneles de vidrio y rejilla *bento*. La pidió el usuario después de ver A y B; la hice con la skill `ui-ux-pro-max`, que sugirió *glassmorphism* + *bento grid* para un dashboard de operaciones, con movimiento medio y densidad alta.

| Pieza | Cómo es |
|---|---|
| Fondo | Casi negro (`#07090a`) con dos luces difusas: verde azulado arriba a la izquierda y naranja abajo a la derecha, más una rejilla tenue que se desvanece. |
| Paneles | Vidrio: blanco al 3.5 %, borde al 8 %, desenfoque de 18 px y un brillo de 1 px arriba. Al pasar el mouse, una luz sigue al cursor. |
| Rejilla | Bento de 4 columnas: FPY grande (2×2) con medidor, KPIs chicos, fallas por estación, tendencia (3 columnas), flujo WIP y la tabla a todo lo ancho. |
| Tipografía | Geist para el texto y Geist Mono para códigos y etiquetas. Títulos de 44 px con letras más juntas y un degradado en la palabra clave. |
| Color | Se queda la idea: verde azulado = pasa, naranja = falla. En oscuro se aclaran (`#35d0b9`, `#ff9a4a`); los estados usan verde, ámbar y rojo con brillo. |
| Movimiento | Entrada con desenfoque y escala; números que cuentan; el medidor y las líneas se dibujan; el indicador de área y periodo se desliza con rebote; avisos con rebote; flujo WIP con pulso. Todo se apaga con «reducir movimiento». |
| Funciones nuevas | Paleta de comandos con Ctrl K (páginas, órdenes, seriales y acciones, navegable con flechas) y estado «TCQS al día» en el menú. |
| Claro | Tiene modo claro con las mismas piezas, para quien lo prefiera o para pantallas con mucha luz. |

**Costo frente a A:**
- Hay que agregar la fuente Geist con `@fontsource/geist-sans` y `@fontsource/geist-mono`.
- Se reacomodan las tarjetas de Yield, NDF y WIP en bento: no es solo cambiar tokens.
- El vidrio con desenfoque gasta más GPU; en equipos de planta viejos conviene un fondo sólido (se puede detectar o dejar como ajuste).

**Avance:** fase 1 (tokens, fuente, fondo y vidrio) en 0.79.0; fases 2 (componentes base) y 2b (bento en Yield y WIP) en 0.80.0; fase 3 (filtros en chips) en 0.81.0; fase 4 (menú lateral único, menú de áreas, menú de cuenta y Ctrl K) en 0.82.0; fase 5 (esqueletos, entrada escalonada, avisos) y la nueva entrada de áreas en bento en 0.83.0; fase 6 (contraste AA en claro y ajustes de celular) en 0.84.0. Gráficas dinámicas (vista previa en `graficas.html`) en 0.85.0. Fase 7 (seriales en Ctrl K, fondo sólido para equipos lentos y degradado en el encabezado) en 0.86.0. Login en bento (dirección C de `login.html`) en 0.87.0. Dashboard WIP simple (`paneles-wip-simple.html`) en 0.88.0. Hora por hora y WIP · piezas con el mismo patrón en 0.89.0. NDF ya era de dos columnas y solo tomó el vidrio. Comparativas e Histórico de WIP simples en 0.90.0. Historial y Descargas simples en 0.91.0. Inicio de Yield y Yield por estación simples en 0.92.0. Gráficos y Comparativas de Yield simples en 0.93.0. NDF e Historial de Yield simples en 0.94.0. Piso de producción (TV de la línea) y Pallets oculto en 0.95.0; ajustes para verse de lejos en 0.96.0; vistas que se turnan, barras horizontales y filtros en 0.97.0; panel lateral, grupos que se turnan, pausa y pantalla completa en 0.98.0; filtros por TV, aviso de WIP viejo y hora actual en 0.99.0; meta por hora y letra IBM Plex Sans en la TV en 0.100.0; seriales en IBM Plex Mono en 0.100.1; lista en celular en 0.100.2; aviso de cuello de botella en 0.101.0; hora por hora contra el turno anterior en 0.102.0; ML más claro en 0.103.0; WIP contra el turno anterior en 0.104.0; QR en la TV para el celular en 0.105.0; Piso con solo lo que se movió en el turno en 0.106.0; gráfica del Piso con rango aceptable en 0.107.0; pastel de WIP con menú para filtrar y reparto al 100 % en 0.108.0; Actualizar WIP, WIP por orden y Consumo SQL en 0.109.0; aviso del administrador de 14 días en 0.110.0; vidrio de vuelta en 0.110.1; contraseña temporal de 1 día o fija desde Cuentas en 0.111.0; Piso en modo TV, HxH solo tabla en la TV y filtros en todas las pantallas en 0.112.0; dashboard, HxH reproducible y gráficos para piso en 0.113.0; puerto 3001 y `.env` en 0.113.1; rutas en pasos y etapas ordenadas en 0.114.0; dashboard WIP sin señales de IA (unslop) en 0.115.0; diseño final, fase 1 (fondo, menú y botones; ver `FINAL.md`) en 0.116.0; login B con vidrio (fase 2) en 0.117.0; tablas y listas densas (fase 3) en 0.118.0; gráficos en semáforo (fase 4) en 0.119.0; Piso con la hora grande (fase 5) en 0.120.0; pulido 5.1 (teal, degradados y campana) en 0.120.1; Cuentas y base de datos en renglones (fase 6) en 0.121.0; chat «Línea» en panel lateral (fase 7) en 0.122.0; comentarios en tabla y buzón en la campana (fase 8) en 0.123.0.

**Fases con C:** las mismas 6, pero la fase 1 incluye la fuente, el fondo y el vidrio, y se agrega una fase 2b de **reacomodo en bento** por página.
