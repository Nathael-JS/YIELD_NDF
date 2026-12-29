# HxH · hora por hora del WIP

Cómo avanzan las piezas de un corte del WIP total al siguiente, por **etapa → board → estación** y por hora del turno.
Versiones en [CHANGELOG.md](CHANGELOG.md); la tabla, en [BASE_DE_DATOS.md](BASE_DE_DATOS.md).

## Función

- **Ventana:** Turno 1 (07:00–15:00), Turno 2 (15:00–22:30), o las últimas 8, 12 o 24 h hasta el último corte. De entrada, el turno del último corte.
- **Listado, no ruta:** etapa · board como grupos que se pliegan (con cuántas estaciones y piezas tienen), y debajo sus estaciones.
- **Avance entre cortes** (vista de entrada):
  - cada columna es el **último corte guardado en esa hora** («·» si no hay);
  - debajo, las piezas que **entraron** (↘) y **salieron** (↗) de la estación en esa hora, según su hora de llegada (tabla `wip_hxh`);
  - sin movimientos guardados, el cambio contra el corte anterior (+5 / −5);
  - columna **Cambio**: del primer al último corte de la ventana;
  - arriba: el último corte cargado y el **avance de la ventana** (por ejemplo, +65 piezas, de 3,585 a 3,650) y cuántos movimientos hay.
- **Llegadas:** del último corte, cuántas llegaron a cada estación en cada hora y siguen ahí; un clic abre sus seriales.
- **Filtros:** etapa, board, modelo, orden y estación; «Quitar filtros» también regresa la ventana, la vista y los grupos plegados. El avance no se separa por orden (el resumen del corte es estación × modelo).

## Producción por hora en HxH y HTML (0.65)

- El gráfico de Producción por hora también va en **Hora por hora**, arriba de la tabla. Responde a los filtros (un movimiento cuenta si llega a una estación que pasa el filtro) y, al **reproducir**, avanza con la hora en curso (resaltada); el resumen va hasta esa hora.
- **Día o turno anterior:** «Ver fecha y turno» abre el último corte de ese turno y se puede reproducir. Solo cuenta los movimientos hasta ese corte.
- **HTML descargable** («Descargar HTML»): un archivo, sin internet, con la tabla, el gráfico, los filtros (etapa, board, estación) y la reproducción. Lleva lo que se ve (con los filtros de la página) y la leyenda de versión demo. ~120 kB con un WIP total.

## Comparativas y HxH por día (0.66)

- **`wip_hxh_dias`:** por usuario y hora, las piezas que avanzaron, terminaron y se movieron, y las piezas en proceso del último corte de esa hora. Se suma con cada WIP cargado y el vaciado no la toca, así que los días anteriores siguen disponibles.
- **Comparativas** (menú derecho de WIP): un día contra otro o una semana contra otra (promedio de sus días con datos), por turno o todo el día, con gráfica, tabla de diferencias y horas sin movimiento.
- **Usuarios:** Hora por hora, Dashboard y Comparativas muestran por defecto tus datos (también siendo administrador) y dejan elegir otra cuenta que puedas ver; el HTML descargado lleva el HxH y el nombre del usuario elegido.

## En desarrollo

- **Animación tipo «tetris»** al llenar las gráficas (ver la respuesta del 1 dic: bloques que caen y se apilan; sin librería nueva, con CSS y React).

## Producción por hora (0.64, Dashboard)

- Barras animadas: cuántas piezas avanzaron de una estación a otra en cada hora del turno, por su hora de llegada (HxH). No cuentan las que entraron al WIP, las que salieron a empaque ni las que volvieron a la misma estación.
- **Color contra el promedio** de las horas con datos: alza (> 125 %), normal, baja (< 50 %) y sin movimiento (0 piezas: tiempo muerto). Después del último WIP: sin datos (gris), no tiempo muerto.
- **Horas estimadas** (naranja, rayadas): no hay un WIP cargado en esa hora. Se muestra lo que se sabe (la última llegada de cada pieza), pero no se califica como baja ni como tiempo muerto, y un aviso pide cargar un WIP cada hora. En un turno pasado solo cuentan los movimientos hasta su corte.
- Arriba: total, promedio por hora (la línea punteada), mejor hora y cuántas horas bajas o sin movimiento.
- Sale del corte que se ve en el Dashboard: el último o el que se elija en «Ver fecha y turno».

## Reproducir (0.62)

Tercera vista de Hora por hora: el turno paso a paso, una hora a la vez.

- **Controles:** Reproducir / Pausa, una línea de tiempo para moverse a cualquier hora con datos y velocidad 1×, 2× o 4×. Arriba: la hora, las piezas en proceso y el avance (movimientos hasta esa hora contra los de todas las horas). Funciona también en pantalla completa.
- **En la app (2.60), tabla estación × hora** (`HxHTable.tsx`): una línea cruza las horas; la hora en curso va resaltada y sus cifras cuentan desde la hora anterior. Las horas que ya pasaron llevan mapa de calor (raíz de la proporción contra la celda más alta) y las que siguen se ven tenues. Al pasar el cursor por una estación, cuántas entraron y salieron hasta esa hora.
- **En las pantallas de piso** (`Reproducir.tsx`), por estación en grupos etapa · board: una barra con sus piezas a esa hora y puntos que entran desde la izquierda (piezas que llegaron) o salen hacia la derecha (piezas que se fueron); un punto ≈ 5 piezas, máximo 6 por lado. Sin controles y en bucle.
- **Real o estimado:**
  - **Azul = real:** hay un WIP cargado en esa hora.
  - **Naranja = estimación:** no hay WIP en esa hora. El valor es el de la hora anterior más las que entraron y menos las que salieron según el HxH. Un recuadro naranja avisa que esa hora es una estimación y no un cambio real, y pide cargar el WIP de esa hora, con el botón «Cargar el WIP de las HH:00».
  - Antes del primer corte y después del último de la ventana no hay datos (no se inventa nada): la reproducción se detiene en la última hora con datos.
- **Límites:**
  - Entre más cortes, más real: con un WIP cada hora no hay estimaciones.
  - Una pieza que pasó por varias estaciones entre dos cortes se ve ir directo a la última.
  - Solo cortes comparables (WIP total contra WIP total de la misma cuenta).
  - Con «reducir movimiento», las barras cambian sin animación y los puntos no corren.
- Ejemplo con los WIP de las 07:10 y 10:11: las 07:00 y 10:00 son reales; las 08:00 y 09:00 salen naranjas (estimadas en 135 estaciones).

## Qué se guarda (y qué no)

Ejemplo real: los dos WIP total (07:10 y 10:11) tienen **23,527 y 23,676 seriales**. Entre ellos solo hubo:

- 626 que **cambiaron de estación**;
- 149 **nuevos** en el WIP;
- 50 que **volvieron a llegar** a la misma estación;
- 14 que **salieron** del reporte visible (empaque).

Por eso se guardan solo esos **825 movimientos** (280 kB), no las 23 mil filas otra vez:

| Dónde | Qué |
|---|---|
| Navegador, al cargar | De las 19 columnas del archivo solo salen 8 por pieza (serial, modelo, orden, estación, anterior, llegada, horas, bloqueada). Las repetidas se juntan y el empaque no se guarda. |
| `wip_cortes` | El resumen de cada corte (estación × modelo) siempre; las piezas con serial, del **último corte de cada turno** (desde 0.64; antes, solo del último en general). Al llegar uno nuevo, se vacían las de los anteriores del mismo turno. |
| `wip_hxh` | Una fila por serial que se movió, entró o salió entre el corte anterior y el nuevo (`server/hxh.js`). |

Carga de cada WIP total en local: ~3.5 s (leer, guardar y calcular el HxH).

## Reglas

- El HxH se calcula **solo si el corte nuevo es el más reciente**, contra el anterior que aún tiene sus piezas.
- **Datos antiguos** (un corte más viejo que el último guardado):
  - Al cargarlo, Carga avisa que son datos antiguos.
  - La base guarda solo su resumen, sin seriales ni HxH.
  - En **WIP · piezas** se ve como siempre, con la marca «Datos antiguos».
  - En el **Dashboard** sigue el último corte, con un botón «Ver datos antiguos» que muestra el archivo cargado en este equipo con su aviso.
- **Datos desfasados** en Hora por hora (un corte que se subió después de otro más nuevo):
  - De entrada no se muestran; un aviso dice cuántos hay en estas horas.
  - «Mostrar datos desfasados» pide confirmación. Si se acepta, entran con ⚠ en su columna y un aviso: no corresponden al HxH actual y están desfasados.
  - «Quitar filtros» los vuelve a ocultar.
- **Alcance:** solo se compara con el último corte del mismo alcance (entre la mitad y el doble de piezas). Un WIP de una orden no se compara con el total ni le vacía sus seriales; cada alcance conserva los de su último corte. Si aun así casi todo «cambia» (más de la mitad), no se guarda HxH.
- **Retención:** «Retener» en Base de datos también borra los movimientos HxH de más de esos días.
- Un serial que pasó por varias estaciones entre dos cortes cuenta solo de dónde estaba a dónde llegó.

## Cambios

| Versión | Cambio |
|---|---|
| 2.66.0 | Diseño nuevo: hora y total más grandes, barra de avance del ancho de la tabla y cifras de 12 px. Los datos y la reproducción no cambian. |
| 2.61.0 | **Avance entre cortes** usa la tabla de Reproducir (`HxHTable` con `detalle`), abre en la última hora y muestra en naranja la estimación de las horas sin WIP. |
| 2.60.0 | **Reproducir** en la app es la tabla estación × hora con cabezal, mapa de calor y línea de tiempo; las pantallas de piso conservan las barras. |
| 0.65.0 | Producción por hora en HxH (filtros y reproducción), HTML descargable de HxH y HxH de un día o turno anterior. |
| 0.64.0 | **Producción por hora** en el Dashboard; se guardan las piezas del último corte de cada turno (Dashboard por fecha y turno); envío comprimido y sin repetir. |
| 0.62.0 | Vista **Reproducir**: el turno hora por hora con barras y puntos que entran y salen; las horas sin WIP son estimaciones en naranja con aviso para cargar el archivo. |
| 0.60.0 | Datos antiguos (Carga, WIP, Dashboard) y desfasados (Hora por hora, con confirmación). Hora por hora por turno, listado por etapa · board plegable, avance entre cortes, tabla `wip_hxh`, vaciado de piezas de cortes viejos, tope de 50,000 piezas por corte (12 MB por carga). |
| 0.56.0 | Primera versión: llegadas del último corte por hora (últimas 8, 12 o 24 h). |

## Errores

| Error | Causa | Arreglo |
|---|---|---|
| Un WIP total (23.7 mil seriales) quedaba cerca del tope de 25,000 piezas y de los 5 MB por petición | El tope pensaba en el WIP en proceso, no en las terminadas | 50,000 piezas y 12 MB solo en `/api/wip/cortes` |
| Un WIP de una orden cargado después del total vaciaba los seriales del total y rompía el HxH siguiente (revisión de código) | El vaciado no miraba el alcance | Comparar y vaciar solo cortes del mismo alcance |
| En una hora sin corte pero con movimientos se mezclaban el cambio neto y las entradas | Dos números chicos distintos en la misma celda | Con HxH en la ventana se muestran solo entradas y salidas |
