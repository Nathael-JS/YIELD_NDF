# Plan de implementación del back de ingesta

Resultado de la Fase 0 (2026-12-29). **Aprobado el mismo día: se amplía el back de Node** y valen las propuestas para D1, D2 y D3. Hechas la Fase 0.5 ([datos de prueba](../fixtures/README.md)) y la 0.6 (versión 2.68.0); lo demás está pendiente. Se basa en [AUDIT_FRONT.md](AUDIT_FRONT.md) y [AUDIT_BACKEND.md](AUDIT_BACKEND.md). Cada fase espera tu aprobación.

## Decisiones

Resueltas de la 1 a la 5; falta la 6. **La 2:** el navegador lee los Excel y al servidor solo llegan filas normalizadas, sin las columnas privadas.

| # | Decisión | Mi recomendación |
| --- | --- | --- |
| **1** | **Python/FastAPI o ampliar el back de Node** | **Ampliar Node** (abajo el porqué). El plan sirve para los dos |
| **2** | **¿Pueden salir del equipo los Excel completos?** Hoy se leen en el navegador y solo viaja un resumen | Que el navegador siga leyendo y mande filas normalizadas, sin las columnas privadas |
| **3** | **Diferencias D1, D2 y D3:** ¿qué definición vale? | D1: tope por estación. D2: incluir la barra que cruza. D3: la madrugada cuenta con el día anterior |
| **4** | Definiciones nuevas: HxH (D4), NDF verdadero o falso (D5) y peso del NDF (D6) | **Confirmado (30 dic):** D4, armado terminado ÷ horas transcurridas. D5, ningún archivo lo dice falla por falla: el NDF se queda por estación. D6, apagado (peso 0) |
| **5** | **¿Un solo WIP madre para la planta, o uno por cuenta como hoy?** | **Confirmado (30 dic):** uno por cuenta |
| 6 | La lista de las 15 a 20 familias, cuáles son pesadas y cuáles traen hora. La app reconoce 10 tipos | Tú la das; no la invento |

### Por qué recomiendo ampliar Node

| | Python/FastAPI, como pediste | Ampliar Node |
| --- | --- | --- |
| Fórmulas | Se reescriben unas 25 y hay que mantener dos copias iguales | El servidor importa las mismas de `src/lib`: front y back iguales por construcción |
| Sesión y permisos | Se vuelven a hacer en Python | Ya están |
| Despliegue | Segundo servicio, segundo entorno en la PC de planta, y Alembic junto a `server/base.js` | El mismo servicio |
| Clasificación | scikit-learn, con más algoritmos | El clasificador que ya funciona |
| A favor | pandas para archivos muy grandes; ecosistema de ML | Mucho menos código y menos puntos de falla |

Python vale la pena si después quieres modelos de ML más pesados o si otro equipo de Python lo va a mantener. Con las familias de hoy, que traen columnas fijas, no hace falta.

Si eliges Python: servicio aparte bajo `/api/v1`, detrás del mismo dominio, validando la misma cookie. Usa un esquema propio de PostgreSQL (`ingesta`) que solo maneja Alembic, y **no toca** las tablas actuales.

## Qué ya existe

| Pedido | Hoy | Falta |
| --- | --- | --- |
| Clasificar archivos | Reglas más Naive Bayes, hoja y encabezado automáticos | Familias nuevas y catálogo editable |
| Mapear columnas | Nombres fijos; si faltan, el asistente dice cuáles | Sinónimos y confirmación del administrador |
| Un serial, varias fuentes | WIP con TCQS, vínculos, FirstFail y Data Analysis | Reporte de conflictos y huérfanos |
| Progreso | «Leyendo», «Guardando» y resultado por archivo | Etapas visibles y reconexión |
| Métricas | En el navegador, con 133 pruebas | Versión del servidor y comparación |
| Vaciado | Vaciado, retención y respaldo | Archivar antes de borrar, simulacro |
| Retroalimentación del ML | Aprende de cada carga; un administrador corrige | Versiones y precisión por familia |

## Fases

El orden pedido, con lo mínimo de cada una.

| Fase | Entrega | Terminado cuando |
| --- | --- | --- |
| **0.5** (hecha) | Datos sintéticos: WIP madre (200 seriales), fallas (50), salidas (80) y sus casos límite, con README. Pruebas que fijan los contratos actuales | Las funciones de hoy corren con ellos y el resultado queda escrito |
| **0.6** (agregada, hecha) | Corregir D1, D2, D3 y D8 en el código actual, si apruebas la definición | Mismas cifras en toda la app |
| **1** ✔ 2.69.0 | Catálogo de familias (WIP madre y archivos pesados por metadato), sinónimos, confirmación solo del administrador, aviso con más de 5 archivos | Un usuario carga pero no mapea; un archivo desconocido no se guarda solo |
| **2** ✔ 2.70.0 | Trabajo en segundo plano con etapas y reconexión | Recargar la página no pierde el avance |
| **3** ✔ 2.71.0 | Eventos por serial, conflictos y reporte del administrador | Cada caso límite de la 0.5 sale en el reporte |
| **3.5** ✔ 2.72.0 | Archivo histórico con simulacro obligatorio | Los conteos de antes y después cuadran |
| **4** ✔ 2.73.0 (diferencia 0 también con archivos reales) | Métricas en el servidor, con el cálculo del navegador de respaldo | Diferencia 0 contra los datos de la 0.5 |
| **5** ✔ 2.74.0 | Qué archivos se pueden cruzar y con cuánta coincidencia | Reporte de conexiones |
| **6** ✔ 2.75.0 | Versiones del clasificador y precisión por familia | Un modelo nuevo no entra si es peor |
| **7** ✔ 2.76.0 | Limpieza del front | Fase 4 estable, a tu juicio |

## Endpoints nuevos

Todos se agregan; ninguno actual cambia.

| Ruta | Fase | Quién |
| --- | --- | --- |
| `GET /api/v1/familias`, `POST /api/v1/familias` | 1 | Leer: todos. Cambiar: administrador |
| `POST /api/v1/ingest` → 202 con `job_id` (recibe filas, no el Excel) | 2 | Cuenta con el área |
| `GET /api/v1/jobs/{id}`, `GET /api/v1/jobs/{id}/stream` | 2 | Dueño del trabajo o administrador |
| `GET /api/v1/normalize/report` | 3 | Administrador |
| `GET /api/v1/metrics/{yield,ndf,wip,hxh,pareto}` | 4 | Cuenta con el área |
| `GET /api/v1/parametros`, `POST /api/v1/parametros` | 4 | Leer: todos. Cambiar: administrador |
| `GET /api/v1/ingest/similarity`, `POST /api/v1/ingest/similarity` | 5 | Comparar: todas, solo contra sus áreas. Guardar, ver lo guardado y borrar: administrador |
| `POST /api/v1/ml/retrain` | 6 | Administrador |

`POST /api/v1/ingest/classify` **ya no hace falta**: el archivo se clasifica en el navegador, donde se lee. `POST /api/v1/ingest/confirm` tampoco: confirmar es guardar la familia (`POST /api/v1/familias`).

## Tablas nuevas

| Tabla | Fase | Nota |
| --- | --- | --- |
| `familias_archivo` | 1 | Nombre, área, `es_wip_madre`, `es_pesada`, columnas y sinónimos |
| `ingesta_trabajos` | 2 | Dueño, tipo, resultado y cuándo terminó; sin las filas |
| `eventos_serial` | 3 | Serial, modelo, orden, estación, hora, fuente y dueño. Las fallas del QC no se copian: se leen de `reparaciones` |
| `conflictos` | 3 | Quedó como **vista**: tipo, serial, etapa, los dos valores y minutos. Siempre al día, llegue antes el WIP o el otro archivo |
| `eventos_serial_historico`, `archivado_corridas` | 3.5 | Lo archivado y cada corrida |
| `parametros_analisis` | 4 | No hizo falta: van en `ajustes` (clave `parametros`), como las metas. «Incluir NDF» no se agrega: ningún archivo dice falla por falla si es NDF (decisión 4) |
| Reportes de conexión | 5 | Sin tabla nueva: en `ajustes`, clave `conexion:<archivo>` |
| `ml_modelos` | 6 | Versión, precisión y activo |

- `modelos`, `ordenes_modelo` y `seriales` **no las propongo**: salen de `eventos_serial` con una consulta. Se agregan si una consulta real sale lenta.
- `mapeos_confirmados` tampoco: `familias_archivo` y `ml_ejemplos` ya cubren eso.

## Cambios en el front

| Fase | Qué cambia | Qué se conserva |
| --- | --- | --- |
| 0.6 | `totals`, `top80`, `day` y `hora` en `src/lib` | Todo lo visual: solo cambian números |
| 1 | `src/pages/Carga.tsx`: el aviso del asistente ofrece confirmar columnas; aviso con más de 5 archivos | Filas, tira de columnas, zona para soltar y `yc-flota`. Dirección unslop B |
| 2 | `src/pages/Carga.tsx`: las etapas van donde hoy dice «Guardando…» | La estructura de cada fila. Reutiliza `yc-spin`, sin animación nueva |
| 3 y 5 | Una sección en Validación para los reportes; en la 5, además, un botón en el aviso del asistente (`src/pages/Carga.tsx`) | Tarjetas, tablas y la ventana de Confirmar columnas |
| 4 | Validación muestra los dos valores (2.73). `src/store.ts` y `src/areas/wip/useHoras.ts` leerán del servidor cuando la diferencia sea 0 con archivos reales | Todas las páginas, props y animaciones: reciben los mismos campos |
| 7 | Quitar lo de «Eliminar» y unificar lo aprobado en [AUDIT_FRONT.md](AUDIT_FRONT.md#código-muerto-o-duplicado) | `yc-pop` no se toca sin aprobación aparte |

**Antes de tocar un componente:** leerlo completo, anotar sus animaciones y estructura, y comparar capturas en claro, oscuro, celular y PDF.

**No propongo borrar el cálculo del navegador en la Fase 7.** Es el respaldo si el servidor no responde y lo que usan los HTML descargados.

## Durante la transición

- El cálculo del navegador sigue mandando hasta que la Fase 4 dé diferencia 0 con archivos reales.
- Con la marca encendida se ven los dos valores y su diferencia; solo para administradores.
- El guardado actual (`/api/resumen`, `/api/wip/cortes`, `/api/reparaciones`) sigue igual.

## Ambientes

| | Local (producción) | Render y Neon (pruebas) |
| --- | --- | --- |
| `APP_ENV` | `local` | `sandbox` |
| Eventos canónicos | Se escriben | Desactivados: solo clasificar y simular |
| Archivar | Sí, tras un simulacro | Solo simulacro |
| Tablas | Después de probarlas en Neon | Primero |

- Falta confirmar los límites actuales del plan gratis de Render (memoria, suspensión y tiempo de conexión) antes de la Fase 2.
- Si se suspende a la mitad, un trabajo se pierde: por eso su estado va en la base y no en memoria. Las filas sí esperan en memoria: la fila avisa y hay que volver a cargar (2.70).

## Riesgos

| Riesgo | Cómo se cubre |
| --- | --- |
| Corregir D1 puede bajar el Final Yield ya reportado | Comparar antes y después con un TCQS real y avisar en el CHANGELOG |
| D3 vacía piezas de la madrugada hoy | Primera corrección de la 0.6. Lo ya vaciado no se recupera |
| `eventos_serial` crece sin control | Guardar solo cambios, como `wip_hxh`, y archivar en 3.5 |
| Dos sistemas cambiando el esquema | Uno solo por tabla |
| Datos privados del QC | Se descartan antes de escribir, con prueba |

## Grafo y asistente (aprobado el 30 dic)

| Entrega | Qué | Estado |
| --- | --- | --- |
| 1 | WIP conectado: SMT con SWB y MGMT, filtros conectados, carga sin ventanas | Hecha en la 2.77.0 |
| 2 | Guardar los vínculos en la base (se perdían al cerrar sesión) | Hecha en la 2.78.0 |
| 3 | Asistente que explica en frases lo que trae cada archivo | Hecha en la 2.79.0 |
| 4 | Yield y Fallas con las mismas conexiones | Pendiente |
| 5 | Endpoints: en cada entrega, y repaso al final | En curso |

## Grafo disyuntivo de WIP (terminado; sigue la entrega 4)

En Node, con ruta propia; las rutas `/api/wip/` no cambian. JSON en camelCase, el mismo tipo en los dos lados.

| Parte | Qué | Estado |
| --- | --- | --- |
| 1 | Mapa de WIP, bandera, tipos, adaptador y prueba de contrato | Hecha en la 2.80.0 |
| 2 | Construir el grafo desde el WIP y ordenarlo con búsqueda local; tres rutas detrás de la bandera | Hecha en la 2.81.0 |
| 2b | Tiempos por estación en la base, los cambia un administrador | Hecha en la 2.82.0 |
| 3a | Cargar archivos en tarjetas, resumen del WIP y programa sugerido | Hecha en la 2.83.0 |
| 3b | Asistente de WIP con reglas propias (`POST /api/ml/chat`) y prioridad de una orden en el programa | Hecha en la 2.84.0 |
| Extra | Rutas completas por modelo y programa con todo lo que falta de la ruta | Hecha en la 2.85.0 |

Duraciones: tiempo estándar por pieza del estudio (hoja Juliet, segundos), ya entre piezas por ciclo y máquinas; se guardan en la base (`ajustes`, clave `tiempos`). El de una línea SMT vale para sus estaciones de SPI a IPQC. `ASSY_VI` y `LINK_CARRIER_B` siguen en su ruta sin tiempo. Falta confirmar qué operación del estudio es cada estación del MES. El estudio no va en el repositorio.

Rutas: un modelo que está en una ruta (`modelos`) recorre todo lo que le falta de ella; si no está en ninguna, solo cuenta la estación donde está y su orden se deduce de las guardadas. Cuando una estación del MES junta varias operaciones del estudio, vale la más lenta. Las operaciones que el estudio trae por separado son máquinas separadas (`@nombre`), como ICT, que es una por tarjeta. Las rutas y los tiempos reales los carga un administrador.

Si la ruta completa pasa de 50 mil flechas (unas 72 órdenes al inicio de la misma ruta de 20 estaciones), cuenta solo la estación actual y lo avisa.

Límites: cada lote pasa por la línea principal entera, sin los saltos; un ensamble no espera a sus subensambles; los dos lados de una misma línea SMT cuentan como máquinas distintas; las estaciones sin tiempo no suman; las piezas en reparación, hold o bonepile quedan fuera (`fuera` las cuenta).

## Fuera de alcance

El ML no predice qué pieza va a fallar, no cambia métricas, no decide familias sin confirmación y no define el WIP madre.
