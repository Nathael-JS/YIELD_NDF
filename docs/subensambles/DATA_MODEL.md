# Subensambles por empacar: modelo de datos

Fuente: el reporte «total» de subensambles (`.xlsx`, hoja `data`, una fila por pieza). No trae fórmulas ni macros: cada KPI es una definición propia. El cálculo está en `src/lib/empaque.ts`. Aquí no van cifras, órdenes ni series reales.

## Entidades

| Entidad | Clave | Nota |
| --- | --- | --- |
| Pieza | SERIAL_NUMBER | Llegada, horas y falla |
| Orden | MO_NUMBER | Un solo modelo |
| Modelo | MODEL_NAME | SWB o MGMT |
| Estación | nombre | `WIP_GROUP` es dónde está la pieza; `GROUP_NAME`, de dónde viene. Mismo catálogo |
| Empaque | SHIP_NO | Lleva una pieza de cada modelo |

```mermaid
erDiagram
  MODELO ||--|{ ORDEN : "tiene"
  ORDEN ||--|{ PIEZA : "produce"
  ESTACION ||--o{ PIEZA : "está en (WIP_GROUP)"
  ESTACION ||--o{ PIEZA : "viene de (GROUP_NAME)"
  EMPAQUE |o--|{ PIEZA : "lleva 1 o 2"
```

## Flujo

```mermaid
flowchart LR
  L["En proceso"] --> S["En stock, por empacar"]
  R["Con falla"] --> L
  L -. "si falla" .-> R
  S --> P["Empacada, con SHIP_NO"]
```

Las flechas son interpretación: el archivo es una foto y no trae la historia de cada pieza. PALLET_NO, CARTON_NO y QA_NO llegan en `N/A`, por eso no se usan.

## Estado de cada pieza

Se evalúa en este orden; cada pieza cae en uno solo.

| # | Estado | Condición |
| --- | --- | --- |
| 1 | Empacada | SHIP_NO no es vacío ni `N/A` |
| 2 | Con falla | ERROR_FLAG no es `0` ni vacío |
| 3 | En stock | WIP_GROUP empieza con `STOCKIN` |
| 4 | En proceso | Las demás |

## KPIs

`A` es `data!A2:A<última>`, y así con cada columna del reporte (P = ERROR_FLAG, R = SHIP_NO, F = WIP_GROUP, K = HOUR, B = MODEL_NAME).

| KPI | Equivalente en Excel | En `porEmpacar()` |
| --- | --- | --- |
| Total | `=COUNTA(A)` | `total` |
| Por empacar | `=COUNTIF(R,"N/A")` | `faltan` |
| Empacadas | total − por empacar | `empacadas` |
| En stock | `=COUNTIFS(R,"N/A",P,"0",F,"STOCKIN*")` | `estados['En stock']` |
| Con falla | `=COUNTIFS(R,"N/A",P,"<>0")` | `estados['Con falla']` |
| En proceso | por empacar − stock − falla | `estados['En proceso']` |
| Pares posibles | `=MIN(stock SWB, stock MGMT)` | `pares` |
| Más de 100 h | `=COUNTIFS(R,"N/A",K,">100")` | `viejas` |
| Empaques incompletos | `=SUMPRODUCT((R<>"N/A")*(COUNTIF(R,R)=1))` | `incompletos` de `readTotal()` |
| Faltaban | por empacar, con los mismos filtros, en la carga anterior | `conAntes()` |

El avance (empacadas / total) nunca dice 100 % si falta una pieza.

## Cuando algo no cuadra

| Caso | Qué hace la página |
| --- | --- |
| Serie repetida | Cuenta una vez, la llegada más reciente, y avisa |
| Serie con dos SHIP_NO | Cuenta como empacada y avisa |
| Empacada con falla | Cuenta como empacada y avisa |
| Fila sin serie, estación o fecha | No cuenta y avisa |
| Empaque sin la pieza del otro modelo | Se listan sus series |
| Falta una columna | No se carga; el asistente dice cuál |
| Archivo más viejo que el cargado | No se carga |
| Faltan más del 20 % de las piezas de antes | Pregunta antes de usarlo |

## Con qué se conecta (2.77)

Aplica a SMT, SWB y MGMT. Es un grafo por niveles, en `src/lib/grafo.ts`: modelo → orden → serie, y de la serie, por SN_LINK, a la serie del ensamble en el WIP, con su propia orden y modelo. Una orden es de un solo modelo, pero puede alimentar varias órdenes de ensamble.

Los filtros lo recorren en los dos sentidos (`src/lib/facetas.ts`): cada uno ofrece lo que existe con lo elegido en los demás.

## Qué cambió entre dos cargas

Se compara por serie, solo lo que falta por empacar. Cada pieza cae en un caso: se empacó, es nueva, ya no viene, perdió su SHIP_NO, se movió o sigue igual.

**La cuenta cierra:** antes − empacadas − ya no vienen + nuevas + perdieron su SHIP_NO = ahora. Igual por estación: antes + entraron − salieron = ahora.

«Se movió» es cambiar de estación o volver a llegar a la misma, como en Hora por hora. Si volvió a la misma, no cuenta como entrada ni salida. Dos archivos con la misma hora de datos son una corrección: el segundo reemplaza al primero.
