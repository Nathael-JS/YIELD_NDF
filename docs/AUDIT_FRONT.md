# Auditoría del front (Fase 0)

Solo lectura: no se cambió código. Versión auditada: 2.67.2 (2026-12-29). El back está en [AUDIT_BACKEND.md](AUDIT_BACKEND.md) y el plan en [PLAN_IMPLEMENTACION.md](PLAN_IMPLEMENTACION.md). Los ejemplos usan datos inventados (`DEMO-A`, `MO-1`).

## Resumen

- **El front ya calcula todo.** Lee los Excel en el navegador (`src/lib/files.ts`, `src/lib/excel.worker.ts`) y saca las métricas con funciones puras de `src/lib`, con pruebas. Los componentes casi no traen fórmulas propias.
- **Hay muy poco código muerto.** `tsc` con `noUnusedLocals` y `noUnusedParameters` sale limpio y ninguna función exportada queda sin uso. Lo que sobra son restos de Pallets y algo de CSS.
- **Hay 10 diferencias de definición por resolver antes de migrar.** Están en [Discrepancias](#discrepancias-con-la-definición-de-negocio). Tres ya dan números distintos dentro de la app: D1 (NDF), D2 (Pareto) y D3 (turno de noche).

## Inventario de cálculos

### Yield y NDF

| Función | Fórmula | Entra → sale | Quién la usa |
| --- | --- | --- | --- |
| `readTcqs` (`src/lib/tcqs.ts:30`) | Fila válida si `INPUT = FIRST_PASS + FIRST_FAIL` y trae fecha, modelo y estación | TCQS → `Rec[]`, `missing`, `bad` | `useData` (`src/store.ts`), todo Yield |
| `totals` (`src/lib/tcqs.ts:113`) | FPY = ΣFP ÷ ΣIN · Retest = min(ΣSP, ΣFF) ÷ ΣIN · Final = FPY + Retest · Recuperado = min(ΣSP, ΣFF) ÷ ΣFF | `Rec[]` → `Totals` | Yield, Comparativas, Gráficos, Historial, Descargas |
| `by` (`src/lib/tcqs.ts:129`) | `totals` por estación, tester, modelo o periodo | `Rec[]` → `Totals[]` con `name` | Igual que `totals`, y `stations` de WIP |
| `rty` (`src/lib/tcqs.ts:142`) | Producto del FPY de cada estación con entradas | `Totals[]` → % | Yield |
| `diagnose` (`src/lib/tcqs.ts:147`) | Contra la meta FPY y el mínimo de entradas: OK, posible falsa falla, crítico o datos insuficientes | `Totals` → etiqueta y tono | Yield, `toWatch` |
| `alertasY` (`src/lib/tcqs.ts:195`) | Baja de 2 pts o más y de más de 3 desviaciones contra sus 14 días anteriores | día y días previos → alertas | Yield |
| `congruence` (`src/lib/tcqs.ts:62`) | Columnas de % del archivo contra las fórmulas, con ±0.6 pts | TCQS → `Congruencia` | Layout (se guarda), Validación |
| `daily` (`src/lib/tcqs.ts:213`) | Suma por día × modelo × estación | `Rec[]` → `DbRow[]` | Layout → `POST /api/resumen` |
| `classify` (`src/lib/fails.ts:43`) | Por orden × estación, p = min(SP, FF) ÷ FF. p = 1 es NDF; 0 < p < 1, mezcla; p = 0, real o pendiente según FAIL_QTY | FirstFail y TCQS → `Marked[]` | NDF, Descargas, Yield (`useUnidades`) |
| `ndfStations` (`src/lib/fails.ts:66`) | NDF = 2do pase con tope · Real = FAIL_QTY · Pendiente = FF − NDF − Real | `Rec[]` → filas por estación | NDF, Yield |
| `byLabel` (`src/lib/fails.ts:74`) | Cuenta por código; `est` = suma de probabilidades de NDF | `Marked[]` → filas | NDF |
| `top80` (`src/lib/fails.ts:85`) | Etiquetas con acumulado ≤ 80 %, y siempre la primera | filas → filas | NDF |
| `validarQm` (`src/lib/analisis.ts:52`) | QM contra TCQS por día × orden × estación | → iguales y diferencias | Yield, comparar archivos |
| `cruzarDfan` (`src/lib/analisis.ts:70`) | Cruce con FirstFail por serial + estación | → con falla, sin falla, sin analizar | Yield, comparar archivos |
| `pareto` (`src/lib/analisis.ts:78`) | Σ cantidad por etiqueta | → `{ name, total }[]` | `src/areas/yield/Defect.tsx` |

### WIP y hora por hora

| Función | Fórmula | Entra → sale | Quién la usa |
| --- | --- | --- | --- |
| `readWip` (`src/lib/wip.ts:57`) | Una pieza por serial: gana la llegada más reciente. Corte = máx(llegada + HOUR) o la hora de carga. Aparta terminadas (STOCKIN, SHIP) y empaque | WIP → piezas, `bad`, `repetidas`, `corte` | Todo WIP, Carga, Validación, Descargas |
| `estadoOf` (`src/lib/wip.ts:44`) | Prefijo de la estación: Línea, Hold, Reparación o Bonepile | estación → estado | WIP, Subensambles |
| `nivel` (`src/lib/tiempos.ts:8`), `urgente` (`src/lib/tiempos.ts:9`) | Horas en la estación: < 2, < 20, 20 o más y > 100 | horas → color | WIP, Piso, etiquetas |
| `stations` (`src/lib/wip.ts:161`) | Por estación: piezas, bloqueadas, máximo y FPY del TCQS | piezas y `Rec[]` → filas | WIP, Descargas |
| `cuello` (`src/lib/wip.ts:448`), `atasco` (`src/lib/wip.ts:458`) | Más del 25 % del WIP y promedio > 8 h, con 10 piezas o más | piezas → estación | Resumen, Flujo |
| `flujoDe` (`src/lib/wip.ts:244`) | Piezas por etapa → board → estación, color por la mediana | flujo y piezas → árbol | Resumen, Hora por hora |
| `resumenWip` (`src/lib/wip.ts:188`), `detalleWip` (`src/lib/wip.ts:239`) | Resumen por estación × modelo, y piezas con serial | → lo que se guarda del corte | Carga → `POST /api/wip/cortes` |
| `produccion` (`src/lib/wip.ts:346`) | Avance = movimientos con origen y destino distintos. Terminadas = de WC_KIT_PRESSURE a STOCKIN. Estado contra el promedio o la meta | movimientos por hora → `horas[]`, `prom` | Producción, Piso, HTML |
| `avance` (`src/lib/wip.ts:321`) | Último corte de cada hora y su cambio contra el anterior | cortes → serie | `src/areas/wip/useHoras.ts` |
| `reproducir` (`src/lib/wip.ts:399`) | Hora sin corte = anterior + entradas − salidas (estimada) | serie → real o estimado | HxHTable, Reproducir, HTML |
| `llegadas` (`src/lib/wip.ts:382`) | Con un solo WIP, cada pieza cuenta en la hora en que llegó | piezas → movimientos | Piso |
| `contra` (`src/lib/wip.ts:495`), `rumbo` (`src/lib/wip.ts:485`) | Cambio contra el turno anterior; ±5 % es estable | → cambio y dirección | Resumen |
| `bonepile` (`src/lib/wip.ts:594`), `reparacion` (`src/lib/wip.ts:606`) | Bonepile por día; entradas y salidas de reparación | cortes, días → series | Bonepile, Reparación |
| `subensambles` (`src/lib/wip.ts:544`) | WIP menos series ya vinculadas (SN_LINK) | WIP y vínculos → modelo × orden | Subensambles, Carga |
| `ensambles` (`src/lib/ensambles.ts:30`) | Consumidas (ASSY) y en stock (STOCKIN) por día y grupo | vínculos → métricas | Stock y ensamble, Subensambles, Carga |
| `readTotal` (`src/lib/empaque.ts:27`), `porEmpacar` (`src/lib/empaque.ts:59`) | Falta por empacar = sin SHIP_NO | total → grupos | VistaSub, Carga |

### Fallas

| Función | Fórmula | Entra → sale | Quién la usa |
| --- | --- | --- | --- |
| `readQc` (`src/lib/reparaciones.ts:22`) | Una fila por serial × prueba × código × RefDes × P/N × RC | QC → `Reparacion[]` | Fallas, Carga, Validación |
| `idFalla` (`src/lib/reparaciones.ts:39`) | Falla = serial × hora de prueba × código (varias filas, una falla) | fila → id | Todo Fallas |
| `reporte` (`src/lib/fallas.ts:59`) | Tasa = fallas ÷ entradas del TCQS de los mismos modelos y estaciones; Paretos y tablas top N | fallas y entradas → `Reporte` | Reporte, HTML, Descargas |
| `reporteRep` (`src/lib/reparaciones.ts:51`) | Reparadas, pendientes, mediana de horas y lentas (> 72 h) | → `ReporteRep` | Reporte, Validación, Descargas |
| `cambios` (`src/lib/fallas.ts:183`), `picos` (`src/lib/fallas.ts:195`) | Contra el periodo anterior: al menos el doble y 5 más | dos `Reporte` → cambios | Reporte |

### Clasificación de archivos (ya existe)

`src/lib/ml.ts` reconoce 10 tipos con reglas (columnas obligatorias) más Naive Bayes, busca la hoja y el renglón del encabezado, y aprende de cada carga correcta. En la base guarda solo rasgos, nunca valores. `evaluar` (`src/lib/ml.ts:108`) mide aciertos dejando fuera un ejemplo a la vez. Cubre buena parte de las fases 1 y 6.

## Contratos de métricas

Vinculantes para la Fase 4: mismos nombres y tipos. Los ejemplos salen de ejecutar las funciones actuales. **Los porcentajes de yield van de 0 a 100; `tasa`, `share`, `acum` y `ndf` (probabilidad) van de 0 a 1.** Sin denominador, yield da `NaN` («—»), que en JSON tendría que viajar como `null`.

### yield: `Totals`

`input, fp, ff, sp, extra, fpy, final, retest, recovered`, todos `number`; por grupo se agrega `name: string`. RTY es un número aparte.

```json
{"input":390,"fp":366,"ff":24,"sp":15,"extra":0,"fpy":93.846,"retest":3.846,"final":97.692,"recovered":62.5}
```

Desde la base (`GET /api/resumen` → `{ filas: DbRow[] }`):

```json
{"fecha":"2026-12-01","modelo":"DEMO-A","estacion":"ICT","entradas":200,"primer_pase":180,"primera_falla":20,"segundo_pase":12,"ordenes":"MO-1"}
```

### ndf: `ndfStations` y `Marked`

Por estación: `Totals` más `name: string` y `ndf, real, pend: number`. Por unidad: `date, model, mo, group, tester, serial, code, desc: string`, `estado: 'NDF' | 'Mezcla' | 'Real' | 'Pendiente' | 'Sin TCQS'` y `ndf: number`.

```json
{"name":"ICT","input":200,"fp":180,"ff":20,"sp":12,"extra":0,"fpy":90,"retest":6,"final":96,"recovered":60,"ndf":12,"real":8,"pend":0}
```

```json
{"date":"2026-12-01","model":"DEMO-A","mo":"MO-1","group":"ICT","tester":"T1","serial":"S0","code":"E10","desc":"x","estado":"Mezcla","ndf":0.6}
```

### wip: `Pieza`, resumen del corte y lista de cortes

`Pieza`: `serial, model, mo, section, station, prev, line, at: string`, `hours: number`, `blocked: boolean`, `estado: 'Línea' | 'Hold' | 'Reparación' | 'Bonpile'` (así está escrito en el código).

```json
{"serial":"S1","model":"DEMO-A","mo":"MO-1","section":"TEST","station":"ICT","at":"2026-12-01 08:10:00","hours":1.5,"prev":"AOI","line":"","blocked":false,"estado":"Línea"}
```

`GET /api/wip/cortes?id=` → `{ resumen, detalle?, fin? }`. Cada fila de `resumen`:

```json
{"estacion":"FT","modelo":"DEMO-A","piezas":1,"bloqueadas":1,"horas":2.6,"max":2.6}
```

`GET /api/wip/cortes` → `{ cortes: { id, archivo, usuario, dueno, corte, piezas, terminadas, subida, bloqueadas, bonepile[] }[] }` (tipo `WipCorte` en `src/lib/db.ts`).

### hxh: movimientos y producción

`GET /api/wip/hxh` → `{ movimientos: { desde, hacia, modelo, orden, hora: string, n: number }[] }`. `GET /api/wip/dias` → `{ dias: { dueno, hora, avance, terminadas, movimientos, en_proceso, rep_in, rep_out }[] }`; los tres últimos pueden ser `null`. `produccion()` devuelve:

```json
{"horas":[{"hora":"2026-12-01 09","avance":0,"terminadas":0,"estado":"muerto"},{"hora":"2026-12-01 10","avance":20,"terminadas":6,"estado":"alza"}],"prom":10}
```

`estado`: `muerto | baja | normal | alza | est | sin`. `hora`: `AAAA-MM-DD HH`, hora de planta sin zona.

### pareto: tres formas distintas

| Dónde | Forma | Ejemplo |
| --- | --- | --- |
| NDF (`byLabel`) | Objeto con desglose | `{"name":"E10","desc":"x","total":7,"est":4.2,"NDF":0,"Mezcla":7,"Real":0,"Pendiente":0,"Sin TCQS":0}` |
| Data Analysis (`pareto`) | `{ name, total }` | `{"name":"E10","total":7}` |
| Fallas (`reporte`) | Tuplas | `{"paretoPn":[["RES100",2],["CAP200",1]],"paretoRefdes":[["R10",3]]}` |

La gráfica (`ParetoChart`) recibe `{ label, value }[]` y calcula ella misma el acumulado. Otros campos de `reporte()`:

```json
{"total":3,"seriales":3,"entradas":200,"tasa":0.015,"periodos":[{"k":"2026-12-01","label":"1 dic","n":3,"ent":200,"tasa":0.015}]}
```

## Discrepancias con la definición de negocio

Hay que decidirlas antes de replicar o migrar. **D1, D2, D3 y D8 se corrigieron en 2.68.0**; la tabla describe la 2.67.2.

| # | Qué pasa hoy | Evidencia | Propuesta |
| --- | --- | --- | --- |
| **D1** | **El 2do pase cambia según el nivel en que se le pone el tope.** El total lo topa contra todas las fallas juntas; NDF, estación por estación. En la misma pantalla, Retest y Final Yield no cuadran con NDF | ICT con 5 fallas y 9 segundos pases, FT con 20 y 5: `totals` cuenta 14 y la suma por estación, 10. Final Yield 94.5 % contra 92.5 % | Tope por estación en todos. El tope general es el que documenta `docs/PLAN.md` según la guía. **Cambiarlo puede bajar el Final Yield ya reportado** |
| **D2** | **El Pareto 80 % se corta de dos maneras.** La gráfica incluye la barra que cruza el 80 %; la lista de NDF la deja fuera | 50, 25, 15, 10: la gráfica marca 3 y `top80` da 2 (`src/components/charts.tsx`, `src/lib/fails.ts`) | Incluir la que cruza |
| **D3** | **El turno de noche se agrupa distinto en front y back** | Detalle en [AUDIT_BACKEND.md](AUDIT_BACKEND.md#discrepancias-front-contra-back) | Definir el turno de 22:30 a 07:00 |
| D4 | HxH cuenta **piezas que avanzaron** por hora. El prompt pide **unidades de salida ÷ horas** | `produccion()` ya trae `terminadas` por hora | Conservar `avance`; el HxH pedido sale de `terminadas` como campo nuevo |
| D5 | NDF es una **probabilidad por orden × estación** (2do pase). El prompt supone un NDF verdadero o falso por falla | `classify()`; ningún archivo que lee la app trae esa columna | Confirmar si alguna familia la trae |
| D6 | `peso_ndf_en_yield` no existe hoy. Con un peso distinto de 0, el yield deja de cuadrar con el TCQS | `congruence()` compara contra el archivo | Peso 0 por defecto y, si se usa, un indicador con otro nombre |
| D7 | Con tiempos en conflicto gana el más reciente, como se pide, pero **no se distingue** repetida idéntica de conflicto, ni existe la ventana de ±5 min | `readWip()` solo cuenta `repetidas` | Agregar el aviso; no cambia los totales |
| D8 | Cada familia lee las fechas a su manera | `2026/12/01 08:00` la entiende WIP, pero QC, TCQS y FirstFail la dejan vacía (la fila se aparta). El número de serie de Excel lo leen WIP y FirstFail, no QC ni TCQS | Un solo lector de fechas |
| D9 | Un archivo reconocido **se carga solo**. El prompt pide que un administrador confirme el mapeo | `repartir()` en `src/pages/Carga.tsx` | Pedir confirmación solo para familias o columnas nuevas |
| D10 | Turno 2 dura 7.5 h, pero la ventana trae 8 columnas | `ventanaHoras()` | Dividir entre horas reales al calcular HxH |

## Código muerto o duplicado

> **2.76.0:** hecho todo lo de «Eliminar», `qty` y la copia repetida de `yc-crece` y `yc-pop` (se queda la que ya se veía). Fechas y corte de 80 %, desde 2.68. No se unifican la búsqueda de columnas ni las formas de Pareto: cambiarían qué archivos se aceptan o las cifras ya comprobadas.

Búsqueda global en `src`, `server`, `robot`, `docs`, `index.html` y configuración, con cadenas, `import()` dinámicos y clases armadas con plantillas.

### Eliminar (evidencia sólida)

| Qué | Evidencia | Riesgo |
| --- | --- | --- |
| Tipos `DN` y `TARIMAS` en `src/store.ts` | Solo aparecen en esa lista; Pallets se quitó en 2.5 | Bajo: un equipo con esos archivos guardados los conserva en IndexedDB hasta cerrar sesión |
| Íconos `pal`, `inicio` y `label` de `src/areas.ts` | Ningún `I.pal`, `I.inicio` ni `I.label`, ni acceso con `I[…]` | Ninguno |
| `@keyframes app-draw` en `src/styles/app.css` | Una sola mención en todo `src`: su definición | Ninguno |
| Regla `.app-db-chart` en `src/styles/app.css` | Ningún componente usa la clase. `.app-db-charts` y `.app-db-chart-t` **sí** se usan | Ninguno |
| Variables `--wip-ok/warn/bad`, sus `-bg`, `--pr-sin`, `--panel-hover`, `--brand-ring`, `--on-accent`, `--shadow-hover` | Se definen y ningún `var()` las lee | Bajo: buscar de nuevo antes de borrar |

### Unificar

| Qué | Evidencia | Riesgo |
| --- | --- | --- |
| `day` (`src/lib/tcqs.ts:22` y `src/lib/fails.ts:18`), `when` (`src/lib/wip.ts:36`) y `hora` (`src/lib/reparaciones.ts:13`) | Cuatro lectores de fecha con resultados distintos (D8) | **Medio:** entrarían filas que hoy se apartan. Con prueba |
| Buscar columnas por nombre | Seis copias del mismo `Object.fromEntries(… findIndex …)`; unas recortan espacios y otras no | Bajo |
| `qty` en `src/lib/tcqs.ts` y `src/lib/analisis.ts` | Idénticas | Ninguno |
| Tres formas de Pareto y dos cortes de 80 % | Ver contratos y D2 | **Medio:** cambia qué sale en la lista de NDF |
| `@keyframes yc-crece` y `yc-pop`, definidos dos veces en `src/styles/yc.css` | `yc-crece` es idéntico. `yc-pop` no: gana el segundo, y los menús usan una animación distinta de la que se escribió para ellos | **Toca animación:** no se cambia sin tu aprobación |

### Mantener

| Qué | Por qué |
| --- | --- |
| `GraficosWip` (`src/areas/wip/Graficos.tsx`) | Un escaneo simple lo marca sin uso, pero `src/pages/Pantalla.tsx` lo carga con `import()` |
| Estados `is-*` y colores `yc-*-pass`, `yc-badge-*`… | Se arman con plantillas (`yc-badge-${tone}`) |
| Barlow e IBM Plex (Sans y Mono) | Barlow y Plex Mono son la base de `tokens.css` (Piso y pantallas); Plex Sans la importa Piso |
| `FileChip` (`src/components/ui.tsx`) | Historial de Yield, Rutas, Base de datos y ML lo usan. En Cargar archivos lo reemplazaron las filas de 2.41 |
| Unas 40 funciones y tipos exportados que solo usa su propio archivo | No están muertos: sobra la palabra `export`. No vale el cambio |
| Reglas de HxH repetidas en `src/areas/wip/hxhReport.ts` | El HTML descargado corre sin la app y necesita su copia. Falta una prueba que la compare con `produccion()` |

## Inventario visual y de movimiento

**Las skills (unslop, ui/ux, impeccable) no están en el código.** Fueron guías al diseñar: sus decisiones viven en CSS y en `docs/rediseno/FINAL.md` y `PLAN.md`. Lo que hay que conservar es esto:

| Pieza | Dónde | De qué viene |
| --- | --- | --- |
| Fondo por área, luz del cursor, paneles de vidrio, `KpiCard`, `PageShell` | `src/design-system/` | Sistema de diseño 2.62 |
| Valores visuales de todas las páginas menos Piso y pantallas | `src/design-system/modulo.css`, con `data-ds` | Rediseño 2.62 a 2.67 |
| Semáforo de antigüedad, tablas densas, menú neutro | `src/styles/yc.css`, `src/styles/app.css` | unslop, dirección A |
| Vidrio, oscuro y luz de fondo | `src/styles/tokens.css`, `src/design-system/tokens.css` | ui-ux-pro-max, dirección C |
| Cargar archivos (filas, tira de columnas, zona para soltar) | `src/pages/Carga.tsx` | unslop, ejemplo B |

**Impeccable** no se menciona en el código ni en los documentos.

### Animaciones que no se tocan

| Dónde | Qué se mueve |
| --- | --- |
| Entrada de página, tablas y tarjetas | `app-in`, `yc-fade`, `yc-sube`, `yc-skel` |
| Login (framer-motion y `ds-respira`) | Entrada del panel, paso al código, foco que respira |
| Carrusel de gráficas | `yc-in-next`, `yc-in-prev`, `yc-ring`, rebote al soltar |
| Gráficas | `yc-draw`, `yc-grow-x`, `yc-grow-y`, `yc-pie-in`, `yc-crece` |
| Ampliar gráfica de Yield | `startViewTransition` con el nombre `yc-zoom` |
| Tabla hora por hora | `app-hx-cruza`, `app-hx-late`, `app-hx-llena`, `app-mv-in`, cifras que cuentan |
| Reproducir en TV | `app-rp-in`, `app-rp-out` |
| Producción por hora | `app-pr-cae`, `app-pr-pulso` |
| Piso | `app-piso-ola`, `app-piso-ve`, `app-piso-prog`, `app-piso-pulso`, `app-piso-late` y contador |
| Avisos, menús y carga | `app-ring`, `app-toast`, `yc-pop`, `yc-unit-pulse`, `yc-spin`, `yc-flota` |

Casi todas respetan «reducir movimiento», y así deben seguir.

### Estructura que no se rompe

- `Raiz` (fondo y luz, que no se desmontan) → `Layout` (barra, menú lateral plegable, buscador, campana) → página.
- `/login` y `/pantalla/:nombre` van fuera de `Layout`. Piso y las pantallas de TV no toman `modulo.css`.
- Props compartidas que no cambian: `ChartCarousel`, `KpiCard`, `KpiTile`, `Ampliable`, `Ventana`, `HxHTable` y las gráficas de `src/components/charts.tsx`.
- La página, el HTML descargado y el PDF usan los mismos componentes y CSS: un cambio en uno se ve en los tres.
