# Registro de versiones

Todas las versiones de **Yield Control**: la app (este repositorio) y su **sistema de diseño** (artefacto *Yield Control*). Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones con [SemVer](https://semver.org/lang/es/): mientras sea `0.x`, una versión menor puede cambiar comportamiento.

Cada cambio dice en qué capa cae, en el orden en que se publica (de abajo hacia arriba):
**Fundamentos** (tokens) → **Componentes** (sistema de diseño) → **Cálculo** (`src/lib`) → **Pantallas** (`src/pages`).
Un cambio de componente se publica primero en el artefacto y después se copia a `src/components` y `src/styles/yc.css`.

Los errores encontrados y cómo se corrigieron están en [ERRORES.md](ERRORES.md); las mejoras y cómo se hicieron, en [MEJORAS.md](MEJORAS.md).

## [2.89.0] — 2027-01-02

### Seguridad
- **Las respuestas de la API no quedan en la caché del navegador**: los equipos son compartidos.
- **Un Excel con macros no se puede adjuntar** en Comentarios: lo abre un administrador.
- El CSV de Yield en Base de datos ya no deja pasar fórmulas en el modelo o la estación.
- Ni buscadores ni robots de IA que respeten las reglas entran al sitio (`robots.txt` y `X-Robots-Tag`).

### Cambiado
- `server/index.js` dividido por tema (`sesion`, `cuentas`, `yield`, `fallas`, `datos`, `pantallas`, `avisos` y `familias`): pasó de 932 a unas 140 líneas. Ninguna ruta cambia.
- Diagrama de endpoints al día (`docs/endpoints.html`), con el archivo y las tablas de cada grupo.

### Corregido
- Quitar de la carga un periodo abierto desde el historial ya no borra de tu cuenta el último TCQS.

## [2.88.0] — 2027-01-02

### Agregado
- **Enlaces de orden en Hora por hora y Subensambles**: con una orden en los filtros salen «Ver su yield» y «Ver sus fallas», como en las demás páginas. En «Sin usar en un ensamble» también cuentan las órdenes del ensamble. El HTML descargado no los lleva.

## [2.87.0] — 2027-01-02

### Agregado
- **Los archivos de Yield y WIP se quedan en tu cuenta**: TCQS, fallas, TCQS por línea, fallas DFAN, WIP por pieza y WIP por orden vuelven al iniciar sesión, en este equipo o en otro. Se guarda el último de cada uno, solo con las columnas que la app usa. Si no hay conexión, se avisa y se reintenta al abrir la app. Tabla `archivos_cuenta` y ruta `/api/archivos`; solo los ve su cuenta.

### Cambiado
- **Rutas y tiempos de WIP en modo estático**: se ven y se usan, pero nadie los cambia, ni un administrador. Se vuelven a abrir con `EDITAR_RUTAS=true` en el servidor.
- Quitar un archivo de Yield o WIP lo borra también de tu cuenta; el historial no cambia.

### Corregido
- **Al borrar una cuenta quedaba su total de subensambles** (con series), y otra creada con el mismo nombre lo recibía. Ahora se va todo junto con la cuenta.

## [2.86.1] — 2027-01-02

### Corregido
- **Datos malos en la API**: una fecha que no existe, un número que no cabe o un carácter nulo daban «Error del servidor» en 18 rutas, entre ellas el inicio de sesión. Ahora se rechazan con un aviso de que el dato no es válido, sin llenar el registro de errores. Lo mismo con una dirección mal formada.

### Agregado
- Prueba de todas las rutas de la API: permisos, base vacía, datos de otra cuenta, datos malos y pantallas de piso. Una ruta nueva sin anotar la hace fallar.

## [2.86.0] — 2027-01-02

### Agregado
- **De una orden a sus otras áreas**: con una orden en los filtros, WIP, Yield, NDF y Fallas muestran «Ver su WIP», «Ver su yield» y «Ver sus fallas», y abren la otra página con esa orden ya puesta. Solo aparecen las áreas de la cuenta. El buscador (Ctrl K) también abre una orden en Fallas.
- **Fallas**: filtro de orden (una o varias) y «Quitar filtros». Con una orden puesta no hay tasa: las entradas no se separan por orden.

### Cambiado
- **Filtros de Fallas conectados**, como en WIP y Yield: cada uno ofrece solo lo que hay con los demás. Si lo elegido no pasó por ICT, la página no se queda en ICT con cero fallas.

### Corregido
- **Yield desde la base**: elegir una orden dejaba fuera las filas donde venía junto con otras. Ahora se encuentran, y un aviso dice que esas cifras incluyen a las demás órdenes de la fila.

## [2.85.0] — 2027-01-02

### Agregado
- **Rutas por modelo**: una ruta puede decir qué modelos la siguen (renglón «modelos: A B»); sin él, sigue siendo general. Un modelo va en una sola ruta.
- **Varias rutas a la vez**: en Base de datos un administrador sube un `.txt` con todas las rutas, ve qué cambia en cada una y las guarda juntas.
- **Máquinas separadas**: en los tiempos, «@nombre» al final dice que esa máquina no se comparte con otras de la misma estación.

### Cambiado
- **Programa de WIP**: de un modelo con ruta cuenta todo lo que le falta para terminar, no solo la estación donde está. Las piezas pasan de una en una: la siguiente estación empieza sin esperar al lote entero. Un modelo sin ruta se calcula como antes; con demasiados lotes para la ruta completa también, y la pantalla lo avisa.
- El mapa de una ruta con modelos solo cuenta las piezas de esos modelos.
- `GET` y `POST /api/wip/rutas` traen `modelos` cuando la ruta lo tiene; las flechas conjuntivas del grafo pueden traer `espera` (minutos).

## [2.84.0] — 2026-12-30

### Agregado
- **Asistente de WIP**: un panel a la derecha, en las páginas de WIP. Explica el cuello de botella, el camino crítico, las piezas viejas, las fallas y el resumen, con la fuente de cada respuesta. Trabaja con reglas propias en el servidor (`POST /api/ml/chat`): no usa ningún servicio externo, recibe un resumen sin seriales y no cambia ningún cálculo.
- **Priorizar una orden**: el asistente calcula el programa con esa orden primero en cada estación y dice cuándo terminaría y cómo queda el total. Es una simulación. `POST /api/wip/graph/schedule` acepta `priority` (opcional); sin él contesta igual que antes.

### Cambiado
- En celular la barra superior junta sus botones para que quepa el del asistente.

## [2.83.0] — 2026-12-30

### Agregado
- **Resumen del WIP** en Cargar archivos: en proceso, terminadas, ensambles conectados y cuello de botella, cada uno con su fórmula y su fuente. Son los números de siempre.
- **Programa sugerido** (solo con `ENABLE_DISJUNCTIVE_GRAPH`): tiempo total, estación que manda y camino crítico del WIP guardado. Si el servidor no puede calcularlo, dice por qué y siguen las rutas de siempre.
- «Ver el detalle» abre un cajón con las filas del archivo y sus comprobaciones; «Historial» muestra los últimos WIP guardados sin salir de la página.
- Prueba que congela los resultados de las fórmulas de WIP (`src/lib/formulas.test.ts`) y pruebas de los componentes de la carga.

### Cambiado
- **Cargar archivos en tarjetas** (WIP, Yield y Fallas): cada reporte dice si es obligatorio y si está cargado, faltante, con error o validando; arriba, cuántos van. Se puede soltar el archivo en su tarjeta o en cualquier parte.
- **«Validar datos»** revisa columnas y filas ahí mismo y luego ofrece la validación completa. Sin los archivos obligatorios no se puede usar.

### Quitado
- `VITE_ENABLE_DISJUNCTIVE_GRAPH`: la pantalla le pregunta al servidor si el grafo está encendido, y basta una bandera.

## [2.82.0] — 2026-12-30

### Agregado
- **Tiempos por estación en la base**: en Base de datos, un administrador escribe los segundos por pieza de cada estación (y de un modelo, si es distinto). El grafo de WIP usa esos cuando no se le mandan otros. Rutas `GET` y `POST /api/wip/graph/tiempos`. La tarjeta y las rutas solo existen con `ENABLE_DISJUNCTIVE_GRAPH` encendida en el servidor.

## [2.81.0] — 2026-12-30

### Agregado
- **Grafo disyuntivo de WIP y búsqueda local**, detrás de `ENABLE_DISJUNCTIVE_GRAPH` (apagada de fábrica). Cada operación es un lote: las piezas de una orden y modelo en una estación; dura piezas × segundos por pieza. Las flechas conjuntivas son el orden de la ruta y las disyuntivas, los lotes que esperan la misma estación. Primera solución con SPT, FIFO o cuello de botella; después se voltean flechas de la ruta crítica mientras baje el total.
- Rutas `GET /api/wip/graph/health`, `POST /api/wip/graph/disjunctive` y `POST /api/wip/graph/schedule`. Apagada, solo contesta `health`. Cliente en `src/api/graphClient.ts`. Ninguna pantalla lo usa todavía.

### Quitado
- `POST /api/v1/wip/graph` (2.80), que ninguna pantalla usaba: la reemplazan las tres de arriba.

## [2.80.0] — 2026-12-30

### Agregado
- Base del **grafo disyuntivo de WIP**, apagada de fábrica (`ENABLE_DISJUNCTIVE_GRAPH` en el servidor y `VITE_ENABLE_DISJUNCTIVE_GRAPH` en la pantalla). Tipos en `src/domain/graph/`, un adaptador que da la misma forma con las rutas de siempre o con el grafo, y la ruta `POST /api/v1/wip/graph` (422 si el grafo viene mal). Todavía no hay búsqueda local: aun encendida contesta `mode: "legacy"` y ninguna pantalla la usa.
- Prueba de contrato: 36 respuestas de WIP congeladas con la 2.79.0 (`server/contrato-wip.json`), idénticas con la bandera apagada y encendida.

## [2.79.0] — 2026-12-30

### Agregado
- El **asistente explica cada archivo en frases** en Cargar archivos: qué trae, con qué otros archivos cargados se conecta (órdenes en común y, entre el WIP y los vínculos, ensambles) y qué atender primero, con un enlace a su página. Los nueve reportes, en español e inglés. Se calcula en el navegador con las mismas funciones que usan las pantallas; no predice ni envía nada.

## [2.78.0] — 2026-12-30

### Agregado
- Los **vínculos de subensambles se guardan en la base**: vuelven al iniciar sesión, en este equipo o en otro. Cada carga se suma a lo que ya tenía la cuenta, aunque la haya subido otro equipo. Tabla `wip_vinculos` y ruta `/api/wip/enlaces`; solo los ve su cuenta.

### Cambiado
- «Borrar archivo» en Vínculos los quita también de la base. Borrar una cuenta borra sus vínculos.

## [2.77.0] — 2026-12-30

### Agregado
- **SMT en Subensambles**, junto con SWB y MGMT. Los archivos de vínculos se suman en vez de reemplazarse; por serie vale la fecha más reciente. «Borrar archivo» los quita todos.
- Subensambles: selector «Por empacar» o «Sin usar en un ensamble» cuando están los dos archivos. Filtros por modelo, en qué se usa, orden y orden del ensamble. Piezas **embarcadas**: las usadas en un ensamble que ya no viene en el WIP. Lista de órdenes usadas o embarcadas.
- «Ensambles posibles» por cada grupo de modelos que van juntos. Antes solo salía con dos modelos.
- Stock y ensamble: filtros por modelo, orden y estación.
- Ctrl K encuentra las órdenes de subensamble.
- El asistente lee solo las columnas que vienen con otro nombre casi igual, si no hay duda, y dice cuáles fueron. De un archivo que no conoce dice qué trae y con qué coincide.

### Cambiado
- **Filtros conectados** en WIP y Yield: cada uno ofrece solo lo que existe con los demás, en cualquier orden. Cambiar uno ya no borra los otros.
- Cargar archivos ya no pide confirmar columnas ni abre la ventana de conexiones. Los administradores tienen las dos en Validación del WIP, «Conexiones entre archivos».
- Con una versión del clasificador en uso, se reentrena solo cada 5 ejemplos nuevos. Sigue sin entrar la que reconozca menos.

### Corregido
- Una pieza ya usada en un ensamble que el WIP muestra de vuelta en proceso, reparación o retenida se ocultaba como consumida. Ahora cuenta en su estación.
- En Subensambles, «En reparación» es solo estaciones R_; el bonepile (B30M) cuenta en proceso.
- Cargar los vínculos de SMT borraba los de SWB y MGMT (E86).

## [2.76.0] — 2026-12-30

### Cambiado
- Una sola función para leer cantidades (`qty`), en vez de dos iguales.

### Quitado
- Restos de Pallets: los tipos de archivo `DN` y `TARIMAS`, un ícono, tres traducciones y su parte en los diagramas de `docs`. Un archivo de esos que siga guardado en un equipo ya no se lee.
- Estilos, variables y animaciones que nada usaba. No cambia nada visible.

## [2.75.0] — 2026-12-30

### Agregado
- **Versiones del clasificador**, en Base de datos (administradores). «Reentrenar» hace una versión con todos los ejemplos confirmados y la mide contra la que está en uso, con los mismos ejemplos. Si alguna familia se reconoce menos que antes, no entra.
- Cada versión muestra su precisión y su cobertura por familia. Se puede volver a una anterior o a aprender al instante.
- Tabla `ml_modelos`, `POST /api/v1/ml/retrain` y `GET/POST /api/v1/ml/modelos`. Entra en el respaldo general.

### Cambiado
- Con una versión en uso, los ejemplos nuevos se guardan pero cuentan hasta reentrenar. Mientras nadie reentrene, todo sigue como antes.

## [2.74.0] — 2026-12-30

### Agregado
- **Ver con qué se conecta**, en Cargar archivos: cuando un archivo no se reconoce, dice con qué reportes y áreas comparte seriales, órdenes y modelos, con su porcentaje, y cuántos seriales tienen otro modelo u otra orden. El archivo no se carga.
- El administrador decide: confirmar sus columnas y cargarlo, o guardar solo el reporte de conexión.
- **Conexiones entre archivos**, en Validación del WIP (administradores): revisar cualquier archivo sin cargarlo y ver los reportes guardados.
- `GET/POST /api/v1/ingest/similarity`. Del archivo solo recibe serial, modelo y orden, y no los guarda.

## [2.73.0] — 2026-12-30

### Agregado
- **Métricas calculadas en el servidor:** yield, NDF, WIP, HxH y Pareto de fallas (`/api/v1/metrics/…`), con las mismas fórmulas del navegador y lo guardado en la base.
- **Navegador y servidor**, en Validación de cada área (administradores): los dos valores y su diferencia para el archivo cargado. Las pantallas siguen con el cálculo del navegador.
- **HxH como piezas de armado terminado por hora**, con las horas reales del turno (el 2 dura 7.5). Es un dato aparte: el avance por hora no cambia.
- **Parámetros de análisis**, en Base de datos: corte del Pareto, días por omisión, peso del NDF y minutos de horas parecidas. El corte del Pareto solo vale en el servidor; las gráficas siguen en 80 %.

### Cambiado
- El reporte de Historia por serial empieza con los minutos de horas parecidas que dicen los parámetros.
- Las métricas del servidor necesitan Node 22.18 o más nuevo; `npm start` funciona desde 22.9.

## [2.72.0] — 2026-12-29

### Agregado
- **Archivar la historia por serial** (`npm run archivar`, en el servidor): pasa a un histórico los seriales sin movimiento en los días que elijas. Primero hace un simulacro obligatorio, que dice cuántos eventos se moverían; aplicarlo pide que nada haya cambiado y que los conteos cuadren, o no mueve nada. Cómo se usa: [ARCHIVADO.md](ARCHIVADO.md).
- Tablas `eventos_serial_historico` y `archivado_corridas`. Con `APP_ENV=sandbox` solo se simula.

### Cambiado
- Borrar una familia borra también sus datos archivados.

## [2.71.0] — 2026-12-29

### Agregado
- **Historia por serial** (Validación de WIP, solo administrador): qué no cuadra entre el WIP y los demás archivos. Salidas antes de la entrada, horas distintas para el mismo movimiento, otro modelo u otra orden que en el WIP y filas repetidas, cada una con sus seriales. También cuántos seriales de cada archivo están en el WIP y cuántos faltan.
- **Horas parecidas:** hasta 5 minutos (se puede cambiar a 10, 15, 30 o 60) es una posible discrepancia; más, una hora que no coincide. En los dos casos vale la más reciente y la otra se conserva.
- **Familias nuevas:** sus archivos ya se guardan al soltarlos en Cargar archivos. Al confirmar sus columnas se elige también la etapa y qué fecha es de entrada, de salida o de falla.
- Tabla `eventos_serial`, vista `conflictos` y `GET /api/v1/normalize/report`. La tabla no va en el respaldo general (crece con cada carga) y borrar todo no la toca: se vacía en Limpieza por tabla. Borrar una familia borra sus datos.
- `APP_ENV=sandbox`: un servidor de pruebas no guarda la historia por serial. `render.yaml` lo trae puesto.

### Cambiado
- El WIP manda también las filas repetidas y las de empaque. No cambian el corte ni sus cifras: solo van a la historia. El tope del cuerpo sube de 12 a 32 MB.
- Las familias nuevas confirmadas en 2.69 decían «fecha» sin decir de qué: la app pide confirmarlas de nuevo.
- `fixtures/salidas_etapa_b.xlsx`: la etapa es la estación que el WIP marca como anterior, no «B».

## [2.70.0] — 2026-12-29

### Agregado
- **Guardar en segundo plano** (Cargar archivos: WIP, Total de subensambles y QC): el servidor contesta en cuanto recibe las filas y sigue solo. Recargar o cambiar de página ya no pierde el avance ni el resultado.
- `POST /api/v1/ingest?tipo=`, `GET /api/v1/jobs/{id}` y `GET /api/v1/jobs/{id}/stream` (SSE). Un trabajo lo ven su dueño y el administrador.
- Tabla `ingesta_trabajos`: en qué va y cómo terminó cada guardado, sin las filas. Se borra a los 7 días y no entra en el respaldo.

### Cambiado
- La fila dice «Enviando…» y después «Guardando en la base…», con el indicador girando. La validación y lo que se guarda son los de siempre; las rutas anteriores siguen igual.
- Si el servidor se reinicia a la mitad, la fila lo avisa y hay que volver a cargar el archivo.

## [2.69.0] — 2026-12-29

### Agregado
- **Confirmar columnas** (Cargar archivos, solo administrador): si a un archivo le faltan columnas o no se reconoce, se elige cuál es cuál, con un ejemplo de cada una; solo se sugiere la que casi se llama igual. Se puede cambiar la hoja y el renglón del encabezado, y antes de guardar una familia nueva se ven los nombres exactos que se guardan. Queda confirmado para todos y el archivo se carga. Un usuario normal ve el aviso y el archivo no se guarda.
- **Familias de archivo** (página de ML, solo administrador): reportes que la app reconoce, con los otros nombres de sus columnas, cuáles son pesados y cuál es el **WIP madre**. Se puede dar de alta una familia nueva desde un archivo que no se reconoce: se reconoce la próxima vez, pero **sus datos todavía no entran a las métricas**.
- **Más de 5 archivos a la vez**: la app pregunta antes de leerlos.
- Tabla `familias_archivo` y `GET/POST /api/v1/familias`. Entra en el respaldo general y no se borra con los datos.

### Cambiado
- El reconocimiento acepta los nombres de columna confirmados. Los archivos con los nombres de siempre se cargan solos, igual que antes.

## [2.68.0] — 2026-12-29

### Cambiado
- **Final Yield, Retest y Recuperado**: el tope del segundo pase va por estación, igual que en NDF. Los retests de más de una estación ya no cubren las fallas de otra. **Pueden bajar** respecto de lo ya reportado cuando una estación trae más segundos pases que fallas; FPY y RTY no cambian.
- **Pareto 80 % de NDF**: la lista de códigos incluye el que cruza el 80 %, como la gráfica.
- **Fechas**: todos los archivos se leen igual, con guion, diagonal, fecha o número de Excel. En QC, TCQS y FirstFail pueden entrar filas que antes se apartaban por su fecha. Una fecha con hora que no existe, como el mes 13, ahora se aparta también en el WIP.

### Corregido
- **Turno de noche**: al cargar el WIP de las 23:00 ya no se vacían las piezas del de las 02:00 de esa misma fecha, que es del turno anterior. «Ver fecha y turno» y la tendencia por turno los muestran por separado. Lo ya vaciado no se recupera.

### Agregado
- **Datos de prueba** inventados (`fixtures/`) y pruebas que fijan los campos y las cifras de yield, NDF, WIP, HxH y Pareto.

## [2.67.2] — 2026-12-29

### Corregido
- **Reportes HTML en inglés**: quedaban textos en español en los de Yield, WIP, Fallas y Hora por hora: notas al pie, subtítulos, unidades y encabezados de tablas. También se traduce lo que un lector de pantalla dice de cada gráfica.

## [2.67.1] — 2026-12-29

### Corregido
- **Reportes guardados como PDF**: en Yield, cuatro de las cinco gráficas salían vacías y la tabla podía quedar encima de la última. Ahora salen todas. Los cinco reportes conservan el color de barras, mapas de calor y etiquetas, y Hora por hora ya no termina con una hoja en blanco.
- **Reporte de Fallas en rojo**: como en la app. En modo oscuro los números del mapa de calor no se leían sobre el ámbar.
- **Nombre del eje en las gráficas**: los largos, como «Primeras fallas», ya no se cortan a la izquierda.
- **Reportes en celular y con teclado**: los botones y el aviso ya no quedan pegados a la orilla, y las tablas anchas se deslizan con el teclado.

## [2.67.0] — 2026-12-29

### Cambiado
- **El diseño nuevo en toda la app**: Inicio, Cuentas, Base de datos, Seguridad, Comentarios, Pantallas, Robot y ML usan la misma letra, colores y fondo que WIP, Yield y Fallas. Piso y las pantallas de TV siguen con su propio diseño.
- **Una sola escala de letra**: 12, 14, 16, 18, 24, 32 y 48 px. El texto de 11 px o menos sube a 12, también en las gráficas y en los reportes que se descargan.

### Corregido
- **Contraste en modo oscuro**: «Entrar» en las tarjetas de Inicio y la etiqueta «Sin cargar» se leen mejor.
- **Lector de pantalla y teclado**: los títulos de Gráficos e Historial siguen el orden correcto, y las tablas de Base de datos se pueden deslizar con el teclado.

## [2.66.0] — 2026-12-29

### Cambiado
- **Hora por hora con el diseño nuevo.** La hora en curso y las piezas en proceso van más grandes, y la barra de avance ocupa todo el ancho de la tabla. La tabla y su reproducción funcionan igual.
- **Entradas y salidas más legibles.** Las cifras de entrada (↘) y salida (↗), las horas de la línea de tiempo y, en celular, los nombres de estación suben de 11 a 12 px.
- **Sin datos.** Si no hay cortes o piezas con los filtros elegidos, el aviso sale centrado y con ícono, como en los otros módulos.

### Corregido
- **Carruseles con teclado.** Al cambiar de lámina con ← → o con un clic, el foco se queda en el carrusel y las flechas siguen funcionando.
- **Singular.** Un grupo con una sola estación dice «1 estación · 1 pieza ahora», también en inglés.

## [2.65.0] — 2026-12-29

### Agregado
- **`Cambio`.** Muestra ▲/▼ contra otro periodo dentro de un `KpiCard`; lo usan Yield y Fallas.

### Cambiado
- **Fallas con el diseño nuevo.** Reporte de fallas, Historial, Validación, Cargar archivos y Descargas usan el mismo sistema que WIP y Yield, con el rojo como acento.
- **Indicadores siempre a la vista.** Fallas de componente, sin reparación, mediana a reparar y seriales con fallas repetidas salen del carrusel y quedan arriba. Los otros seis siguen en la lámina «Más indicadores», y el carrusel abre en el resumen del análisis.
- **Rojo para las fallas.** En este módulo las gráficas y los mapas de calor de fallas pasan de ámbar a rojo. El reporte HTML no cambia.
- **Indicadores en celular.** En Yield y Fallas van de dos en dos.

### Corregido
- **Láminas y tablas.** El contenido del carrusel empieza bajo su título, sin hueco, y las cifras de las tablas van alineadas a la derecha.
- **Accesibilidad.** Las láminas largas se recorren con el teclado, la columna de acciones de Historial tiene encabezado y el origen de los datos ya sale en inglés.

## [2.64.0] — 2026-12-29

### Cambiado
- **Yield con el diseño nuevo.** Resumen, NDF, Comparar periodos, Gráficos, Historial, Validación, Cargar archivos y Descargas usan las tarjetas de vidrio, las fuentes y la escala de WIP, con el verde como acento del módulo.
- **Indicadores en Resumen.** El titular y los siete indicadores iguales pasan a dos niveles: FPY, Final Yield, RTY y estaciones bajo meta en grande; entradas, retest, recuperado y NDF en la franja de abajo. El FPY va en verde si cumple la meta y en rojo si no.
- **Vacíos y carga.** Si los filtros no dejan entradas se dice en lugar de mostrar indicadores vacíos, y Comparar periodos e Historial muestran el contorno de la página mientras leen la base.

### Corregido
- **Hueco en Gráficos.** La gráfica va justo debajo de su título.
- **Accesibilidad.** Los enlaces en azul ya cumplen el contraste en oscuro, la tabla por estación se desliza con el teclado en celular y la columna «Ver códigos» de NDF tiene encabezado para lectores de pantalla.

## [2.63.0] — 2026-12-29

### Cambiado
- **WIP con el diseño nuevo.** Resumen, Flujo y acumulación, Hora por hora, Historial, Subensambles, Stock y ensamble, Cargar archivos y Descargas comparten tarjetas de vidrio, Inter y JetBrains Mono, la escala de texto y el acento ámbar del módulo. Las tablas, los menús y las ventanas van sobre fondo sólido para que se lean bien. Piso (TV) sigue igual.
- **Indicadores en Resumen.** El titular pasa a tres cifras: en proceso, más de 100 h sin moverse y el cambio contra el turno anterior. Cada una abre sus seriales. El cambio contra el turno anterior ya no se repite en «Qué atender».
- **Vacíos y carga.** Los avisos sin datos llevan un ícono, y mientras llega el último corte se ve el contorno de la página en vez de un texto.
- **`KpiCard`.** Acepta `onClick`: con él es un botón que abre su detalle.

## [2.62.0] — 2026-12-29

### Agregado
- **Sistema de diseño.** `src/design-system/`: tokens (cuadrícula de 8, escala de texto 12 a 48, vidrio en tres niveles, acentos por módulo), Tailwind configurado sobre ellos y los componentes `AppBackground`, `AmbientGlow`, `GlassPanel`, `PageShell`, `SectionHeader`, `KpiCard` y `DataTable`. Por ahora solo Login los usa; las demás pantallas se cambian una por una.
- **Fondo por módulo.** Un degradado propio para WIP, Yield y Fallas y una luz que sigue al cursor, montados una sola vez para toda la app. No salen en las pantallas de piso ni al imprimir, y la luz no aparece con «reducir movimiento».

### Cambiado
- **Login.** Un panel de vidrio al centro, con campos que se iluminan al enfocarlos y las fuentes Inter y JetBrains Mono. Conserva el código de verificación, recordar usuario, el aviso de mayúsculas, el idioma, el estado del servidor, el turno y la planta.

### Quitado
- **Vista de ejemplo del login.** La ruta con cifras inventadas que estaba a la derecha.

## [2.61.0] — 2026-12-29

### Cambiado
- **Avance entre cortes en Hora por hora.** La vista con la que abre la página usa la misma tabla que Reproducir: línea que avanza, mapa de calor, controles y encabezados fijos. Abre en la última hora, con todo a la vista. Conserva las entradas y salidas de cada hora, el cambio, el total, los grupos que se cierran y los seriales al tocar una estación. Las pantallas de piso siguen igual.
- **Horas sin WIP.** Antes salían como «·»; ahora muestran la estimación en naranja, igual que en Reproducir. Antes del primer corte y después del último siguen en «·».

### Corregido
- **Nombres largos de estación.** Se parten en dos renglones; tapaban las cifras de la primera hora, también en Reproducir.
- **Impresión de Hora por hora.** Sale la tabla completa, sin la línea ni los controles; solo salían las filas visibles.

## [2.60.0] — 2026-12-29

### Cambiado
- **Reproducir en Hora por hora.** Ahora es la tabla de estaciones por hora, no una lista de barras. Una línea cruza las horas de izquierda a derecha, la hora en curso va resaltada y sus cifras cuentan hasta su valor. Las horas que faltan se ven tenues en lugar de vacías. Las pantallas de piso y el HTML descargado siguen igual.
- **Mapa de calor.** Más piezas, más color. Usa la raíz de la proporción: junto a una estación con miles, las de decenas también se distinguen.
- **Controles.** Botón con icono, línea de tiempo con las horas marcadas y velocidad. La pausa detiene la línea donde va y continúa desde ahí.
- **Más ligera al reproducir.** La lista de estaciones ya no se vuelve a calcular en cada hora, y solo se animan las filas a la vista.

### Agregado
- **Barra de avance.** Movimientos hasta la hora en curso contra los de todas las horas. No son piezas producidas: la misma pieza cuenta en cada estación por la que pasa.
- **Entradas y salidas por estación.** Al pasar el cursor por una fila se ve cuántas entraron y salieron hasta esa hora. Los encabezados de hora, etapa y estación quedan fijos al deslizar.

### Corregido
- **Cambio de ventana al reproducir.** Pasar de 12 h o 24 h a un turno podía dejar la página en error (E78).
- **Conteos interrumpidos.** Si una cifra cambia antes de terminar de contar, sigue desde donde iba, sin saltar hacia atrás.

## [2.59.0] — 2026-12-29

### Cambiado
- **Servidor por partes.** `server/index.js` pasa de 1,361 a unas 890 líneas. La conexión, las tablas y las transacciones van en `server/base.js`; lo común de las rutas, en `server/comun.js`; el área WIP, en `server/wip.js`. Las direcciones, las respuestas y las tablas son las mismas.
- **Una sola forma de guardar todo o nada.** Las 9 transacciones escritas a mano usan `tx()`. Si la conexión se cae a la mitad, el registro del servidor muestra el error original y no el de deshacer.

### Agregado
- **Prueba de escritura.** `npm run test:db` hace fallar a la mitad 7 operaciones (guardar Yield, cambiar modelos, borrar un rango, borrar una carga, subensambles por día, comentarios con archivos y cargar el respaldo general) y revisa que no quede nada a medias. También recorre el total de subensambles, el vaciado y el borrado completo.

## [2.58.0] — 2026-12-28

### Agregado
- **Ventana propia para confirmar.** Antes de borrar, vaciar o reemplazar, la app pregunta con su propia ventana y no con el aviso del navegador. El foco empieza en «Cancelar» y Escape cancela. Se traduce al inglés.

### Cambiado
- **Color de las rutas de flujo.** Cada estación toma el color de su pieza de en medio, como en «Por etapa y board». Antes, una sola pieza vieja pintaba toda la estación de rojo. Las de más de 100 h se siguen marcando aparte.
- **Filtros recordados.** «Comparar días» (días o semanas, turno, fechas y cuenta) y la gráfica de reparación (día o semana y cuenta) conservan lo elegido al cambiar de página o recargar. Se borran al cerrar sesión.
- **Pedir acceso a otra cuenta.** La respuesta es la misma exista o no la cuenta. Cada persona puede tener hasta 20 pedidos sin respuesta.
- **Barra «sin cargar un WIP».** Va pegada al borde de abajo: ya no asoma un renglón cortado debajo de ella.

### Corregido
- **Nombres de otras cuentas.** Al pedir acceso ya no se ve el nombre del dueño antes de que un administrador lo apruebe.
- **Cuentas nuevas.** Una cuenta creada con el usuario de otra ya borrada no hereda sus accesos compartidos.
- **Borrar archivo.** Se desactiva mientras se lee otro archivo, para no borrar el que está entrando.
- **Globo de datos.** Ya no reaparece al cerrar la ventana de seriales con Escape.
- **«!» en estaciones críticas.** Aparece siempre que haya piezas de más de 100 h.
- **«Expandir todo».** Se desactiva cuando no hay nada cerrado en el corte que se ve.
- **Página en inglés.** Se tradujeron las frases de resumen, los menús, los avisos y las preguntas que seguían en español.
- **Comparar días.** Al cambiar de cuenta con prisa ya no se queda la respuesta de la anterior.

## [2.57.0] — 2026-12-28

### Agregado
- **Escala en la gráfica del Piso:** eje con números, franja del rango que cruza toda la gráfica y línea de promedio (o meta), las dos con su nombre.
- **Modelos en cada barra:** los tres que más avanzaron en el turno llevan letra y el resto va junto; el desglose por hora sale con el cursor o el teclado.
- **Cifras que se tocan:** En proceso, Urgentes y Bloqueadas muestran en qué estaciones están sus piezas. Al minuto vuelve la gráfica, salvo en pausa.
- **Estado a la vista:** «En vivo» solo con datos de menos de 2 h, «Datos atrasados», «Archivo de este equipo» (sin la base) o «PAUSADO».
- **Trae solo el WIP nuevo:** la vista revisa cada minuto si hay otro corte; en pausa espera.

### Cambiado
- **Tres bandas en el Piso:** cabecera, gráfica y pie. Los filtros y botones van en el pie; en modo TV solo quedan Pausa y Salir, al mover el mouse.
- **Orden de las cifras:** En proceso, Urgentes, Bloqueadas y Avanzaron, más chicas y con su contexto.
- **El subtítulo son etiquetas:** turno, corte, antigüedad y horas que quedan. El aviso de datos atrasados es una barra con «Cargar WIP».
- **Horas sin datos:** línea base con «Sin corte»; la hora en curso va rayada y no se califica.

### Corregido
- **La barra de controles tapaba las horas y la leyenda.**
- **«Actualizar» sacaba del modo TV y quitaba la pausa.**
- **El modo TV dentro de `/pantalla` dejaba la leyenda fuera de la pantalla.**
- **En `/pantalla`, el Piso no llenaba el alto y el QR podía tapar la gráfica:** ahora llena la pantalla y el QR va bajo las cifras.

## [2.56.0] — 2026-12-28

### Agregado
- **«Ver más» en la ventana de seriales:** se abre con las 200 piezas de más tiempo y suma de 200 en 200, sin tope.

### Cambiado
- **Configurar el código de verificación pide tu contraseña,** aunque la sesión ya esté abierta. Tras 10 contraseñas incorrectas en Seguridad hay que esperar 15 minutos.
- **La lista de cuentas solo la ve un administrador.** Para pedir acceso a los archivos de otra cuenta se escribe su usuario.
- **Buscar un serial** filtra al dejar de teclear: con muchas piezas ya no se siente lento al escribir.
- **Los cortes de 2, 20 y 100 h y los turnos** salen de un solo archivo (`src/lib/tiempos.ts`). La leyenda del Resumen dice lo mismo que la de Flujo y acumulación.

### Corregido
- **El mismo QC subido dos veces a la vez** ya no da error.

### Quitado
- **El aviso del cambio de enlace,** que venció el 22 de diciembre, y código y estilos sin uso.

## [2.55.0] — 2026-12-28

### Agregado
- **Pruebas del servidor con base de datos** (`npm run test:db`, con `TEST_DATABASE_URL`): corte que falla a medias, límite del login, cuenta de prueba y conexión cerrada.

### Cambiado
- **La cuenta de prueba queda desactivada** salvo que el servidor tenga `DEMO=1`. Su botón y su contraseña ya no llegan al navegador; solo salen en desarrollo.
- **El límite de intentos del login es por cuenta:** 10 en 15 minutos. Por red sube de 5 a 50, para que los errores de una persona no bloqueen a toda la planta. Desde la red de tu último ingreso, los fallos de otros no te bloquean.

### Corregido
- **Un corte WIP se guarda todo o nada.** Si algo falla a medias, se puede volver a cargar sin perder su HxH.
- **El servidor sigue en pie** cuando la base cierra una conexión en reposo.
- **Al cambiar rápido de corte o de cuenta,** se queda el último elegido, no la respuesta que llegó tarde.
- **Un archivo que se estaba leyendo al cerrar sesión** ya no queda guardado en el equipo.
- **Si se suelta otro archivo mientras se lee uno,** se queda el último.
- **La lista de cortes** se olvida al cerrar sesión.
- **Una petición mal formada** responde 400 y no 500.

## [2.54.0] — 2026-12-28

### Agregado
- **Etapas y boards que se pliegan** en «Por etapa y board», con «Expandir todo» y «Colapsar todo». Lo plegado se recuerda en la pestaña.
- **Barra por etapa** con la proporción de piezas por tiempo: menos de 2 h, 2 a 20, 20 a 100 y más de 100.
- **Resumen fijo arriba del árbol:** piezas, etapas, estaciones activas, piezas de cada color y buscador de estación.
- **Detalle al pasar o enfocar una estación:** piezas, horas de la mitad y de la más antigua, y piezas por tiempo. También sale en pantalla completa, donde antes no se veía el de las gráficas.

### Cambiado
- **El color de cada estación es el de la mitad de sus piezas,** no el de la más vieja: una pieza olvidada ya no pinta de rojo una estación que fluye. Si trae alguna de más de 100 h, lleva «!».
- **Estaciones en columnas iguales,** con el número primero y el nombre después; las de 5 piezas o menos van atenuadas. El color lleva también una forma.
- **El recordatorio de carga del WIP** pasa a la barra superior y ya no tapa la página: a los 10 s queda en ícono y a los 30 s se va. En celular sigue abajo, en una línea.

## [2.53.0] — 2026-12-28

### Agregado
- **Buscar sin tapar la página.** Ctrl K escribe en la barra y los resultados bajan a un lado, sin velo; la página se acomoda para que el WIP se siga leyendo.
- **Buscador por grupos.** Recientes, vistas principales, análisis, operación y acciones rápidas (buscar un serial, cambiar corte, exportar). Un serial sale antes que las páginas.
- **Ctrl 1, 2 y 3** abren las vistas principales del área. 1, 2 y 3 solos siguen cambiando de área.
- **Nombres en el menú contraído** al pasar el cursor o al enfocar con el teclado.
- **Cifras que se tocan en el Resumen.** El total y las piezas con más de 100 h abren sus seriales.
- **Valores en la gráfica del Resumen**, cuando caben.

### Cambiado
- **Menú lateral con los mismos grupos que el buscador.** Hora por hora pasa a vistas principales y Subensambles a análisis.
- **Un solo menú Acciones en el Resumen** con filtros, corte, pieza por pieza y descargas; Cargar WIP queda como botón principal.
- **El aviso de horas sin cargar un WIP** pasa a una barra abajo que se puede ocultar.
- **Barra superior más baja**, de 56 a 48 px.
- **Estaciones y seriales completos** en «Dónde se acumula» y «Las 5 más antiguas», con una flecha que indica que se abren.

## [2.52.0] — 2026-12-28

### Agregado
- **Recordar mi usuario.** Guarda solo el usuario en el equipo, nunca la contraseña, y solo si la contraseña fue correcta.
- **¿Olvidaste tu contraseña?** Explica cómo pedir una temporal al administrador.
- **Turno y planta en el pie del login.** La planta sale de la variable `PLANTA` al compilar; sin ella no aparece.

### Cambiado
- **Login rediseñado.** Campos con más contraste, botón Entrar más grande, cuenta de prueba como botón discreto e idioma arriba con los dos nombres.
- **Vista de ejemplo más grande.** Barras por estación con su antigüedad, cuello de botella siempre a la vista y leyenda con los cuatro rangos de WIP.
- **Los campos vacíos avisan en su lugar**, con el foco en el primero que falta. El estado del servidor se anuncia al lector de pantalla.

## [2.51.0] — 2026-12-28

### Agregado
- **Flujo y acumulación.** Piezas y Hora por hora quedan en una sola página (`/wip/piezas`): lo que hay ahora y cómo se movió en el turno, con un selector de corte, uno de horas y un botón Exportar.
- **Avance del último corte.** Cuántas piezas pasaron de una estación a otra desde el corte anterior. Se toca para ver las horas.
- **Flujo del turno en la tabla.** Por estación, ↘ entraron, ↗ salieron y la diferencia. El detalle se cambia entre Resumen, Por antigüedad y Hora por hora.
- **Totales por grupo.** Cada etapa · board muestra estaciones, piezas, la más antigua, bloqueadas y flujo, y se puede cerrar.
- **Próximo corte estimado.** Con un solo corte en el turno aparece un aviso con la hora esperada, en lugar de columnas vacías.
- **Stock bajo Producción por hora.** Las piezas en proceso en el corte de cada hora, con las mismas columnas que las barras.

### Cambiado
- **«0» y «sin datos» se distinguen.** Una hora sin corte sale rayada; una hora con corte y sin piezas dice 0.
- **Bloqueadas tiene su columna**, que se puede ordenar.
- **Hora por hora y Comparar días salen del menú.** Se abren desde el pie de la tabla; las pantallas de TV siguen igual.
- **El nombre del archivo, los movimientos y los cortes** pasan al panel (i).

## [2.50.0] — 2026-12-28

### Agregado

- **Piezas: lo urgente primero.** Arriba, cuántas piezas llevan más de 100 h, qué parte del total son y cuál es la más antigua; un botón deja solo esas en la tabla.
- **Tarjetas que filtran.** «En proceso» muestra en una barra sus tres partes, que suman el total: en línea, retenidas, y reparación y bonepile. Esas y «Bloqueadas» filtran la tabla al tocarlas.
- **Filtros a la vista.** Cada filtro activo sale como etiqueta junto al buscador, se quita al tocarla y la barra sigue visible al bajar.
- **Tabla de flujo por estación.** Barra con la proporción de cada tiempo, fila de totales, orden por columna y la estación que más frena resaltada. La línea de tiempo ahora está en la misma tabla, con mapa de calor. Tocar «bloqueadas» deja solo esas y abre la estación.
- **Origen de los datos y glosario** en el botón «i».

### Cambiado

- **Piezas abre con todas las piezas en proceso**, no solo las de la línea. Las retenidas y las de reparación van al final, en su propio grupo.
- **Un solo nombre para cada estado**: «Retenidas» en vez de «Hold» y «Bonepile» en vez de «Bonpile», también en el Resumen y en el reporte HTML.
- **«Más antigua» distingue lo urgente**: solo lo que pasa de 100 h lleva fondo rojo; de 20 a 100 h, solo el ícono.
- **Pantallas dice «Conectada»** en vez de «En línea», que ahora es solo el estado de una pieza.
- **La columna FPY no aparece sin un TCQS cargado.** Con él, una estación sin prueba dice «Sin datos».

## [2.49.0] — 2026-12-28

### Agregado

- **El HTML de Subensambles trae el reporte completo.** Ahora tiene lo mismo que la página: todos los filtros, el resumen, las tres gráficas y la tabla por orden y estación. Tocar una gráfica filtra todo, y cada número abre sus series.
- **Faltaban, en la tabla por orden y estación.** Con una carga anterior, la tabla dice cuántas faltaban y cuántas faltan. Una orden que tenía pendientes y ya no viene sigue saliendo, para que la suma cierre.
- **Botón English / Español en la página y en el HTML.** Cambia todo al momento. En la página es el mismo idioma del menú de tu cuenta; el HTML abre en el idioma en que se descargó o se guardó la copia.

### Corregido

- **Imprimir el HTML.** Salen los colores de las barras, los encabezados ya no tapan un renglón y arriba dice con qué filtros se imprimió.
- **Textos que seguían en español en la versión en inglés**: el resumen de los filtros, «Elegir todas» y el mes de la carga.

## [2.48.0] — 2026-12-28

### Agregado

- **El último total de subensambles vuelve al iniciar sesión.** Se guarda en la base, por cuenta, con la carga anterior para compararlas. Solo las 9 columnas que se usan, y nadie más las ve en la app. Al salir se sigue borrando de este equipo. «Borrar archivo» lo quita también de la base.
- **Qué cambió contra la carga anterior.** Subensambles dice cuántas piezas se empacaron, llegaron, se movieron o ya no vienen, cuántas entraron y salieron de cada estación, y de dónde a dónde. Cada número abre sus series y respeta el filtro de órdenes.
- **HTML de Subensambles que se actualiza.** «Descargar HTML» baja un archivo que funciona sin internet, con las mismas cuentas que la app. Desde él se carga otro total, se ve qué cambió y se guarda una copia. Trae las series: compártelo solo con quien pueda verlas.

### Cambiado

- **Un total más viejo que el cargado ya no lo reemplaza**, y si a un archivo le faltan más del 20 % de las piezas que ya había, pregunta antes de usarlo.

## [2.47.0] — 2026-12-28

### Agregado

- **Subensambles: lo que falta por empacar.** Con el archivo nuevo «Total de subensambles» (WIP → Cargar archivos), la página dice cuántas piezas faltan por empacar, en qué estado, en qué orden y estación, y cuánto llevan esperando. Sin ese archivo, se queda como antes.
- **Filtros que se comparten.** Tocar una fila de las gráficas filtra toda la página. Los filtros van en la dirección después de `#`: se copian con el enlace y no llegan al servidor. Quien lo abre necesita tener cargado el mismo archivo. Si no ha entrado, los conserva al iniciar sesión; al salir se borran.
- **Total, Empacadas y Por empacar en la tabla.** Cada número abre sus series; las empacadas salen con su SHIP_NO.

### Corregido

- **Contraste y lector de pantalla.** Los encabezados de tabla y las iniciales de la cuenta se leían poco en modo oscuro, el botón de área no tenía nombre en celular y la lista de series no se podía recorrer con teclado.

## [2.46.0] — 2026-12-26

### Agregado

- **Total por carga de vínculos.** Cada carga guarda cuántas piezas hay en STOCKIN y en ASSY, sin series. Con cargas de dos días o más, la tendencia de Stock y ensamble (titular y gráfica) usa ese total; antes de eso sigue con las entradas por día y lo aclara. Un archivo parcial se avisa y no se compara.

## [2.45.0] — 2026-12-26

### Agregado

- **Stock y ensamble.** Página nueva (se abre desde Subensambles o con Ctrl K) que sale del archivo de vínculos: un titular, piezas por grupo (STOCKIN y ASSY), las 5 con más días, entradas por día de los últimos 14 y tres puntos por atender. El límite, la ventana y el umbral de días se ajustan en `src/lib/ensambles.ts`.

### Cambiado

- **Vínculos.** Ahora también se guardan en el equipo la MO, el grupo y la fecha. Un archivo cargado antes hay que volver a cargarlo para ver la página nueva.

## [2.44.0] — 2026-12-26

### Cambiado

- **Resumen de WIP al punto.** Un titular dice si el WIP sube, baja o sigue estable, si pasa del tope y cuántas piezas llevan más de 100 h. Abajo, tres gráficas (tendencia por turno contra el tope, dónde se acumula y las 5 piezas más antiguas) y hasta tres puntos por atender.
- **Más detalle.** Los gráficos, el flujo por etapa y las rutas están en una sola sección, cerrada al entrar.
- **Piezas.** La línea de tiempo empieza oculta; se abre con su botón.

### Quitado

- **Tarjetas repetidas del Resumen.** Producción por hora sigue en Hora por hora; las piezas en STOCKIN, en Piezas. El tiempo promedio de todo el WIP se quitó. El cuello de botella pasa a «Qué atender» y ya no sale en Piezas.

## [2.43.1] — 2026-12-26

### Corregido

- **Base de datos y Cuentas en celular.** Ya caben en la pantalla; las tablas anchas se deslizan dentro de su recuadro.
- **Barra superior en tableta y celulares angostos.** El buscador pasa a ícono hasta 960 px y los botones se juntan en celulares angostos, así que ya no se sale de la pantalla en ninguna página. El ícono dice qué busca al pasar el cursor y a los lectores de pantalla.

## [2.43.0] — 2026-12-26

### Agregado

- **Lo que sueles abrir a esta hora.** Áreas muestra hasta 3 accesos directos a las páginas que abres a esa hora (2 horas antes o después), cuando ya lo hiciste en 3 días distintos o más de los últimos 28. Se aprende en tu navegador y no sale de él.
- **Uso de las páginas.** Base de datos muestra al administrador las visitas de cada página en 30 días y, con 14 días de conteo, cuáles del menú nadie abrió. Solo se guarda el conteo por día y página, sin usuario, durante 90 días.

## [2.42.0] — 2026-12-26

### Agregado

- **Alertas de datos en Yield.** «Pide atención» compara cada estación del último día con sus propios 14 días anteriores (del archivo y de la base) y avisa si su FPY cayó más de lo que suele variar, aunque siga sobre la meta. También avisa, en una sola fila, qué estaciones venían a diario y ya no traen entradas.
- **Alertas de datos en WIP.** «Pide atención» avisa si el último WIP trae menos de la mitad de piezas que el anterior y si, dentro del turno, llevas 2 horas o más sin cargar uno.

### Corregido

- **Fechas imposibles en el TCQS.** Una fila con mes 13 o día 40 contaba como válida y se tomaba como el último día. Ahora queda como fila inválida.

## [2.41.0] — 2026-12-26

### Cambiado

- **Cargar archivos es una lista, una fila por reporte.** Cada fila dice si es necesario u opcional, qué archivo tiene y qué revisó el asistente. Una tira muestra las columnas obligatorias; un hueco es una columna que no vino.
- **Suelta varios reportes juntos, en cualquier parte de la página.** El asistente reconoce cada uno y lo pone en su fila. También con «Elegir archivos».

### Corregido

- **Un archivo ilegible o de otro formato ya no quita al que estaba cargado.**

## [2.40.0] — 2026-12-26

### Agregado

- **Asistente en Cargar archivos.** Si un archivo no trae sus columnas donde se esperan, el asistente lo revisa: lee los datos de otra hoja o renglón, avisa si es otro reporte y ofrece «Cargarlo ahí», o dice qué columnas faltan. Un archivo de otra casilla o sin sus columnas ya no se carga ni reemplaza al que estaba.
- **El ML aprende solo.** Cada carga correcta guarda los nombres de sus columnas y la forma de los datos, nunca los valores, y solo si trae columnas nuevas. Ahora también conoce QC y Vínculos.

### Cambiado

- **La página de ML es solo para administradores.** El asistente es para todas las cuentas, así que se quitan «Dar ML» y «Quitar ML» de Cuentas.

## [2.39.0] — 2026-12-26

### Cambiado

- **Los gráficos de WIP están dentro de Resumen.** El botón «Gráficos» los abre y los oculta, y usan los mismos filtros y corte que el resto de la página. Dejan de ser una página del menú: siguen en Ctrl K y en la TV, y la dirección anterior (`/wip/graficos`) abre Resumen con los gráficos a la vista.

## [2.38.0] — 2026-12-26

### Cambiado

- **Hora por hora tiene dos vistas: Un turno y Comparar días.** Comparar días deja de ser una página aparte en el menú. Conserva su dirección y sigue en Ctrl K y en la TV.
- **Yield en una sola página.** Resumen junta lo que estaba en Inicio y en Yield por estación: el periodo, sus cifras, lo que pide atención, la tabla por estación y la tendencia. «Ver estación» lleva a su fila en la misma página, y la dirección anterior (`/yield/estaciones`) abre Resumen.
- **Resumen de Yield empieza en el último periodo con datos.** Antes mostraba todo el rango; se elige en Periodo › Todo el rango.

### Quitado

- **Gráficas repetidas del Resumen de Yield.** Primeras fallas por estación y FPY contra meta ya están en las gráficas de la página; el carrusel completo sigue en Gráficos.

## [2.37.0] — 2026-12-26

### Cambiado

- **Resumen de WIP más corto.** El flujo por etapa y estación sube a la primera pantalla, justo después del cuello de botella. Lo demás (cifras, turno anterior, lo que pide atención y antigüedad) queda debajo.
- **Rutas completas, a pedido.** Los mapas de ruta con todas sus estaciones se abren al final de la página, en «Rutas completas».
- **El flujo enseña solo dónde hay piezas.** Las etapas vacías van en una línea y un botón muestra todas las estaciones. También en la TV con la vista Resumen.

### Quitado

- **«Bloqueadas» repetida.** Salía en las cifras, en «Pide atención» y otra vez en Producción por hora; se quita de esta última.

## [2.36.0] — 2026-12-26

### Cambiado

- **Menú en tres grupos: Hoy, Análisis y Datos.** Es igual en WIP, Yield y Fallas. Dashboard ahora se llama Resumen; WIP · piezas, Piezas; Carga de datos, Cargar archivos; y Comparativas, Comparar días (WIP) o Comparar periodos (Yield).
- **Validación y Piso salen del menú.** Validación se abre con «Validar datos» en Cargar archivos; Piso, desde Piso y pantallas (TV) en el menú de cuenta. Las dos siguen en Ctrl K y con la misma dirección.
- **Tema más sobrio.** Fondo gris liso, tarjetas blancas con borde fino y azul solo en lo activo. Se van las manchas de color, el vidrio, los brillos y los rebotes.
- **Títulos y notas más cortos.** Dicen qué hacer en la página en lugar de explicar cómo funciona.

### Corregido

- **Celular: la página ya no se mueve de lado.** La barra de arriba medía 20 px más que la pantalla.

### Quitado

- **Opción «Fondo sólido».** Ya no hace falta: el fondo es sólido para todos.

## [2.35.0] — 2026-12-26

### Cambiado

- **Historial de WIP: bonepile por día.** Cuántas piezas había en B28M, B30M y las demás B##M en el último WIP de cada día, en columnas, con el cambio por modelo contra el día anterior. Sale de los cortes ya guardados: se ven también los días de antes de esta versión.

## [2.34.0] — 2026-12-26

### Cambiado

- **Subensambles: ver las series.** Cada número de la tabla y las tarjetas En stock, En proceso, En reparación y Retenidas abren la lista de sus series, con su estación y el tiempo que llevan ahí. Respeta el filtro de órdenes. La columna Total no se abre: suma lo no iniciado, que aún no tiene serie.

### Corregido

- **La ventana de series se transparentaba.** Se veía la página detrás de la lista y «Cerrar» quedaba suelto a la izquierda, en todas las vistas que la usan. Ahora tiene fondo sólido y encabezado fijo.

## [2.33.0] — 2026-12-26

### Cambiado

- **Subensambles: filtro de órdenes.** Se pega una lista de MO (de Excel, con comas, espacios o renglones) y la tabla, los totales y el historial por día muestran solo esas. También se pueden buscar y marcar.
- **Los filtros dicen qué no encontraron.** Al pegar varios valores en cualquier filtro de la app, se eligen los que existen sin dar Enter y se listan los que no están.

### Corregido

- **Historial de Subensambles: un día sin el modelo elegido ya no se salta.** Se ve en 0, con su baja.

## [2.32.0] — 2026-12-26

### Cambiado

- **Subensambles: historial por día.** Al cargar el WIP y los vínculos se guarda un resumen del día por modelo y orden (stock, proceso, reparación, retenidas, consumidas y sin iniciar), sin series. En la pantalla, una columna por día; al elegir una se ve cada orden y su cambio contra el día guardado anterior.
- **Otra carga del mismo día la reemplaza**, salvo que traiga menos de la mitad de las piezas (WIP de una orden) o sea más vieja. Cargar los vínculos o el WIP por orden de hoy no cambia los días anteriores. La pantalla avisa si los vínculos son de otro día o si el WIP parece parcial.

## [2.31.0] — 2026-12-26

### Cambiado

- **Reparación: entradas y salidas.** En Historial de WIP, cuántas piezas entraron a reparación (R_, REPAIR, bonepile) y cuántas salieron, por día o por semana, para todos los modelos. Sale de los movimientos entre cargas; los días de antes se llenan si aún conservan sus movimientos y, si no, dicen «incompleto».

### Corregido

- **Subensambles: el stock con falla ya no cuenta como disponible.** Una pieza en STOCKIN con `ERROR_FLAG` distinto de 0 pasa a Retenidas, en su propia columna «(con falla)», y no suma a En stock ni a Ensambles posibles.

## [2.30.0] — 2026-12-26

### Cambiado

- **WIP › Subensambles.** Pantalla nueva con las piezas (SWB, MGMT tray) que aún no se usan en un ensamble, por orden y estación, como la tabla dinámica que planta llevaba en Excel: reparación en rojo, stock en verde y retenidas en ámbar (el Excel las ocultaba). Arriba, lo que hay en stock, en proceso, en reparación y retenido, y cuántos ensambles se pueden armar.
- **Carga de vínculos de subensambles.** Archivo nuevo en WIP → Carga de datos, con `SERIAL_NUMBER`, `MODEL_NAME` y `SN_LINK`: dice qué series ya se consumieron. Se queda en el equipo, no se guarda en la base. Con el WIP por orden cargado se agregan la cantidad de la orden y lo que falta por iniciar.

## [2.29.0] — 2026-12-23

### Cambiado

- **Fallas: cambio contra la carga anterior.** Igual que en WIP y Yield, cada carga del QC se compara por falla (serie × prueba × código) con lo que había en la base en el mismo rango y estaciones: cuántas son nuevas, cuántas pasaron a reparadas y cuántas ya no vienen, más dónde se juntan las nuevas (estación, modelo y P/N). Se ve en el mensaje de Carga, plegado en una línea arriba del Reporte de fallas y en el HTML descargado (abre sin JavaScript). Se guarda en `ajustes` (`fallas_cambio:<usuario>`), solo conteos y nombres; no guarda filas.
- **Historial de fallas más ligero.** Ya no baja todas las filas para contarlas: la base devuelve un renglón por archivo (`/api/reparaciones?resumen`). La columna de reparadas cuenta las filas con reparación.

### Corregido

- **Base nueva sin error al preparar.** La limpieza de los ajustes viejos del robot corría antes de crear la tabla `ajustes` y fallaba en una base vacía.
- **Números alineados a la derecha en el Historial de fallas.** Usaba una clase que no existe.

## [2.28.0] — 2026-12-23

### Cambiado

- **Reportes HTML: PDF e imagen por separado.** El botón «Imprimir / Guardar como PDF» se separa en «Guardar como PDF» (la impresión del navegador, como antes) y «Descargar imagen», que baja un PNG de lo que se ve: en fallas, la sección elegida, sin las listas ni los botones. Funciona sin internet. Aplica a todos los reportes HTML (fallas, WIP, HxH y yield).

## [2.27.1] — 2026-12-22

### Corregido

- **Indicadores del reporte de fallas sin hueco arriba.** El carrusel tiene alto fijo y centraba cada lámina; las tarjetas de indicadores quedaban a media altura con un hueco bajo el título. Ahora van arriba (16 px del título); las gráficas siguen centradas.

## [2.27.0] — 2026-12-22

### Cambiado

- **HTML de fallas «Todas»: se elige modelo y estación en el archivo.** Antes traía una sección por estación, una tras otra; ahora trae una por estación × modelo (más «Todos los modelos») y dos listas, Modelo y Estación, que muestran solo la elegida. Si esa combinación no tiene fallas lo dice. Al imprimir sale solo la sección elegida. Con un filtro de modelo en Descargas, solo ese modelo.
- **Página de fallas: Modelo y Estación al frente.** Los mismos dos selectores que el HTML van primero; descripción, línea, RC, tester, Top N y fechas pasan a «Más filtros», que se abre solo si alguno está puesto. De entrada se ven todas las descripciones (antes, la más frecuente).

### Corregido

- **Responsabilidad por modelo: cada barra sobre su modelo.** Las series sin ninguna falla (p. ej. «Parte» y «Proceso» en cero) ya no apartan lugar. Si queda una sola, su nombre va en el subtítulo porque la gráfica no dibuja leyenda.

## [2.26.0] — 2026-12-21

### Corregido

- **HTML de fallas: tarjetas pegadas** — los indicadores, el resumen, las tablas y «Más detalle» tienen el mismo espacio entre sí que en la página.
- **HTML descargable: ejes ilegibles** — las gráficas van una por fila; a dos columnas se encogían y el texto de los ejes quedaba en ~6 px.
- **Al imprimir: tablas cortadas** — las tablas anchas se ajustan a la hoja (letra de 10 px y texto en varias líneas) en vez de perder columnas.
- **Al imprimir: tarjetas encimadas** — el cuerpo y las gráficas van en bloque: Chromium dibujaba encima lo que seguía a una cuadrícula partida entre hojas.

## [2.25.1] — 2026-12-21

### Cambiado

- **Robot en pausa, solo para administradores** — vuelve al menú de Administración como «Robot (en desarrollo)», con una página que dice que está en pausa hasta que la laptop pueda instalar Node y Playwright.

## [2.25.0] — 2026-12-21

### Cambiado

- **Robot grabado** — el robot es un script de Playwright que corre solo en la laptop de planta, sin Line Control de por medio. `npm run grabar` abre la grabadora de Playwright (`codegen`); los pasos grabados se pegan en `robot/robot.mjs` y `npm start` los repite. Guarda lo que baje y una captura final (`ultima.png`) en `ROBOT_DIR`.
- **El robot dice por qué no alcanza el sitio** — imprime «sitio alcanzado» con el código HTTP y el título, o el motivo en una línea, sin la contraseña.

### Quitado

- **Página Robot y vista en vivo** — del menú, del panel y del servidor (`/api/robot/vivo`, `/api/robot/worker/vivo`).
- **Latido del robot** — `POST /api/robot/worker`, `GET /api/health/scheduler` y el ajuste `robot_latido` (se borra al arrancar).
- **`LINE_CONTROL_URL` en el robot** — el robot ya no habla con Line Control.

## [2.24.0] — 2026-12-18

### Cambiado

- **Robot por partes, parte 1** — Robot muestra solo si la laptop está **en línea** (latido cada 30 s) y la **vista en vivo**: escribes una dirección y se ve si el robot la **alcanza** («Página alcanzada» o «No se alcanzó» con el motivo), y la manejas a distancia sin grabar ni asignar nada.
- **Abierto** — el robot ya no usa token ni vínculo. La credencial del sitio sigue solo en `robot/.env`.

### Corregido

- **«Desconectado» con la vista abierta** — el latido tiene su propio reloj y sigue mientras la vista en vivo está abierta.

### Quitado

- **Tareas, movimientos, auditoría y acceso al sitio** — del panel, del servidor y del robot (horario, pasos, corridas, encabezados, pasos grabados). Las tablas `robot_tareas`, `robot_corridas` y `robot_auditoria` y los ajustes `robot_login` y `robot_vinculo` se borran al arrancar.

## [2.23.0] — 2026-12-18

### Cambiado

- **Robot sin variables en el servidor** — se quitan `CREDENTIALS_KEY` y `ROBOT_TOKEN`. El usuario y la contraseña del sitio van solo en `robot/.env` de la laptop (`SITIO_USUARIO`, `SITIO_CLAVE`) y nunca pasan por el servidor.
- **Vínculo del robot** — el primer robot que se conecta recibe un token al azar, que guarda en la laptop; el servidor guarda solo su huella. Nadie más se vincula mientras exista, y no entra hasta que un administrador lo **aprueba** en **Acceso al sitio** (con su fecha e IP). «Desvincular» deja que se vincule el siguiente.

### Corregido

- **Inglés de la vista en vivo** — las claves de la 2.22 no habían entrado al diccionario, y unas de la 2.18 quedaron comentadas.
- **Revisión de la vista en vivo** — el Enter ya no se adelanta al texto escrito; cada vista tiene su id, así que un robot con una vista ya cerrada no alimenta la nueva; un cambio de página ya no cierra la vista; la IP del vínculo es la que pone el proxy.

### Quitado

- **Credencial en el panel** — el formulario, la tabla `robot_credencial` (se borra al arrancar) y `server/cifra.js`.

## [2.22.0] — 2026-12-18

### Cambiado

- **Vista en vivo** — en Robot, un administrador abre una dirección (con o sin sesión) y el navegador del robot se ve en el panel como una pestaña: clic, rueda y teclado sobre la imagen. «Escribir usuario» y «Escribir contraseña» llenan el campo con la credencial guardada sin que pase por el panel.
- **Grabar la ruta** — cada acción queda como paso (ir, clic, escribir, usuario, contraseña, tecla); un clic que baja un archivo queda como «Descargar» y un clic en un campo de archivo como «Subir». Los pasos se pasan a la tarea o a «Entrar» con un botón.
- **Paneles por estado** — arriba, el robot (en línea o desconectado), las tareas y la vista (cerrada, en espera, en vivo, cerrando sesión). «Cerrar sesión» corre los pasos de salir y cierra el navegador. Después: tareas, acceso al sitio, movimientos y auditoría.
- **Paso «Tecla»** — Enter, Tab, Escape, flechas y página arriba o abajo.

### Corregido

- **Cerrar una vista que el robot no atiende** — con la laptop apagada, «Cerrar sesión» la cierra en el servidor y deja abrir otra.
- **Una vista, un robot** — con dos robots encendidos, solo uno toma la vista; otro la toma si el primero deja de mandar cuadros 15 s.

### Quitado

- **Chequeo con captura** — lo reemplaza la vista en vivo. Los cuadros viven en la memoria del servidor y nunca en la base; la última captura guardada (`robot_mapa`) se borra al arrancar.

## [2.21.0] — 2026-12-18

### Cambiado

- **Pasos del robot desde el panel (mapeo)** — cada tarea tiene su lista de pasos: ir a una dirección, clic, escribir, usuario, contraseña, esperar, descargar y subir archivo. Se arman en Robot con los selectores del chequeo, sin tocar código. «Usuario» y «Contraseña» escriben la credencial cifrada, que solo el robot descifra.
- **Sesión del sitio** — una lista «Entrar» y otra «Salir», comunes a todas las tareas. Cada corrida entra, hace sus pasos y sale.
- **Chequeo de cualquier página** — en lugar de una ruta dentro del sitio, cualquier dirección `http://` o `https://`, con sesión si se marca. Llegan sus controles con un selector y una **vista previa**: una captura de lo visible. El servidor guarda solo la última y la borra a las 24 h.

### Quitado

- **`robot/sitio.mjs` y `SITIO_URL`** — los pasos ya no se programan: se arman en el panel.

## [2.20.1] — 2026-12-18

### Cambiado

- **Robot en el menú de la cuenta** — la página Robot (tareas, movimientos y Mapa del sitio) tiene su entrada junto a «Pantallas»; antes solo se llegaba con la búsqueda (Ctrl K).

## [2.20.0] — 2026-12-18

### Cambiado

- **Mapa del sitio sin datos** — en Robot, un administrador escribe una ruta del sitio (por ejemplo `#/Login`) y pide «Explorar». El robot de la laptop abre esa pantalla sin iniciar sesión y manda solo sus controles visibles: tipo, texto visible (etiqueta, nombre del botón o enlace) y un selector para programar `sitio.mjs`. No manda lo escrito en los campos, las opciones de las listas ni capturas. La ruta no puede salir del sitio de `SITIO_URL`: el servidor rechaza direcciones completas y el robot lo vuelve a revisar. Queda en la auditoría.

## [2.19.0] — 2026-12-18

### Cambiado

- **Horario del robot por días y zona** — cada tarea tiene días de la semana, zona horaria (por omisión `America/Mexico_City`, no la hora de la laptop), área (Yield, WIP o Fallas) y reintentos (0 a 5, por omisión 2). Fuera de su horario o en un día no permitido sale como «Omitida» con el motivo, y la tabla muestra el último éxito, la última falla y la próxima corrida. Si dos tareas del mismo tipo se cruzan en horario, el panel lo avisa.
- **Pasos y evidencia de cada corrida** — los movimientos guardan cada paso con su tiempo (login, descarga o carga, logout, reintento), los intentos y el usuario del sitio enmascarado (`us***@dominio`). Si falla, el robot toma una captura de la página antes de cerrar sesión y la deja solo en la laptop (`failures/`); el panel muestra su nombre y la dirección sin parámetros.
- **Columnas del archivo, sin datos** — de cada descarga se guardan las filas y el nombre y tipo de cada columna (número, fecha, texto o vacía) de CSV, TXT, XLSX o JSON. Ningún valor sale de la laptop.
- **Auditoría, filtros y páginas** — quién creó, cambió, borró, pausó o pidió una tarea y quién cambió la credencial. Los movimientos se filtran por fechas, tarea y resultado, de 50 en 50.
- **Salud del robot** — `GET /api/health/scheduler` dice si el robot está en marcha (avisó hace menos de 150 s) y cuántas tareas están activas, pausadas o con falla. El administrador ve además cada tarea, la base de datos, el último aviso y si Chromium está instalado.
- **Usuario estándar por área** — ve solo las tareas de sus áreas, sin horario, credencial, cuenta, capturas ni detalle del error.

## [2.18.0] — 2026-12-18

### Cambiado

- **Robot del sitio externo (esqueleto)** — un worker en `robot/` corre en la laptop de planta. Cada minuto pregunta a Line Control qué tareas tocan según su horario (rango que puede cruzar la medianoche, cada N minutos, o «Correr ahora»). Abre un Chromium sin ventana con Playwright, entra, descarga o carga, cierra sesión y anota la corrida. Los pasos del sitio (`robot/sitio.mjs`) quedan por programar.
- **Página Robot** — todos ven las tareas, la última corrida y los movimientos (archivo, tamaño, SHA-256, error). Solo un administrador crea, edita, borra o pide una tarea y guarda la credencial del sitio.
- **Credencial cifrada** — AES-256-GCM con `CREDENTIALS_KEY`, en el entorno del servidor y de la laptop. El servidor solo la cifra, no la devuelve nunca, y el usuario del sitio solo lo ve un administrador. El robot entra a la API con `ROBOT_TOKEN`, no con una cuenta. Si la contraseña aparece en un error, sale como `***` en la bitácora.

## [2.17.0] — 2026-12-18

### Cambiado

- **CSV de las tablas del Reporte de fallas** — «Top posiciones» y «Top P/N discretos» tienen un botón «Exportar CSV» con la tabla como se ve, pero con los números sin formato para trabajarla en Excel (UTF-8 con BOM, para que se lean los acentos). El nombre del archivo lleva el rango de fechas. Solo en la página.

## [2.16.0] — 2026-12-18

### Cambiado

- **Alerta de pico en el Reporte de fallas** — el resumen empieza con los P/N discretos o posiciones que al menos duplicaron sus fallas contra el periodo anterior (con 5 o más de diferencia, para que 1 → 2 no cuente). Muestra los 3 que más subieron, «antes → ahora». Sale solo cuando hay comparación; también en el HTML y el PDF.

## [2.15.0] — 2026-12-18

### Cambiado

- **Clic en las tablas para filtrar el Reporte de fallas** — en «Top posiciones» y «Top P/N discretos», el P/N, la posición, el tester, el código RC y el modelo son enlaces: un clic filtra todo el reporte por ese valor y el carrusel vuelve a los indicadores. P/N y posición son filtros nuevos; aparecen junto a las fechas con una ✕ para quitarlos. También cuentan en el HTML descargable.

## [2.14.0] — 2026-12-18

### Cambiado

- **HTML de fallas con todas las estaciones** — en Descargas, «Estaciones: Todas, una sección por estación» arma un solo HTML con un índice arriba (cada estación con sus fallas y un enlace) y el reporte completo de cada estación, con los mismos filtros de modelo, línea, código RC, tester y fechas, y todas sus descripciones. Al imprimir, cada estación empieza en hoja nueva. También en inglés.

## [2.13.0] — 2026-12-18

### Cambiado

- **«Ampliar» en las gráficas del Reporte de fallas** — cada gráfica del carrusel abre, como en Gráficos de Yield, la vista dividida: la gráfica grande, su tabla (valor, fallas, % y % acumulado), comentarios guardados por gráfica, rango de fechas y filtros, y «Descargar imagen». Los mapas de calor y las tablas no lo llevan: ya son tablas.

## [2.12.0] — 2026-12-18

### Cambiado

- **Reporte de fallas: comparación con el periodo anterior** — con un rango de fechas, el reporte se compara con los mismos días justo antes y con los mismos filtros. Fallas, P/N y SN repetidos muestran el cambio (en rojo si sube). La lámina nueva «Qué cambió» dice qué P/N discretos, posiciones y testers entran o salen del top y cuáles suben o bajan más. Sale también en el HTML descargable.
- **Solo con el periodo anterior completo** — si el periodo anterior empieza antes que los datos cargados, no se compara y se dice por qué (antes daba una subida falsa). Los filtros y la comparación solo se recalculan cuando cambia un filtro o los datos.

## [2.11.1] — 2026-12-17

### Cambiado

- **Altura fija del carrusel del Reporte de fallas** — todas las láminas miden lo mismo (alto de la pantalla menos el encabezado, mínimo 440 px), así que la página ya no salta al cambiarlas; el resumen y las tablas largas se recorren dentro de la lámina.

### Corregido

- **Texto y tablas dentro del carrusel** — el resumen y las tablas se pueden seleccionar y copiar, y arrastrar una tabla ya no cambia de lámina.

## [2.11.0] — 2026-12-17

### Cambiado

- **Reporte de fallas en carrusel** — en la página todo el reporte va en un carrusel de una sección a la vez: indicadores, resumen, gráficas, mapas de calor y tablas (hasta 21 láminas); se cambia con arrastre, clic a un lado o ← →. El HTML y el PDF descargables siguen como documento seguido.
- **Animación líquida del carrusel** (Componentes) — la gráfica entra estirada, inclinada y desenfocada, rebota un poco y se aclara; al arrastrar se inclina y desenfoca según la distancia. Aplica también a los carruseles de Yield y WIP; sin animación con «reducir movimiento».

## [2.10.2] — 2026-12-17

### Corregido
- **Campos y selectores con su estilo otra vez**: la 2.5.0 borró sin querer el estilo de `.yc-input` (y de `.yc-link`) junto con el login viejo; los filtros, fechas y enlaces se veían nativos del navegador. Ahora miden 36 px, con borde, fondo del tema y cambio de borde al pasar el cursor.
- **Descripciones con «\n»** en el filtro y en el alcance del reporte se muestran separadas con «·».
- **PDF del Reporte de fallas sin media hoja en blanco**: el resumen se parte por renglón al imprimir.

### Cambiado
- **Reporte de fallas en inglés completo**: resumen, acciones, recuadros, títulos, subtítulos, categorías y fechas de los periodos («2 dic» → «Dec 2», «Sem 49» → «Wk 49») en el HTML descargado y en la app.

## [2.10.1] — 2026-12-17

### Corregido
- **Recuadros con texto largo**: el modelo y el TOP1 P/N discreto ya no se salen del recuadro.
- **Centro del pastel de categorías**: dice «registros», porque una falla con componentes de dos categorías cuenta en las dos.
- **Porcentajes del Reporte de fallas con un decimal fijo** (por ejemplo «% acum.»).

## [2.10.0] — 2026-12-17

### Cambiado
- **Recuadros del Reporte de fallas como el reporte original**: Fallas de componente (con la tasa contra el TCQS), P/N de componente, Modelo (el de más fallas), Tasa de daño del modelo, TOP1 P/N discreto (resistores, capacitores, diodos, inductores y LEDs) y SN con fallas repetidas. La tasa de daño es fallas ÷ entradas del TCQS del modelo; sin entradas (o con filtro de línea, RC o tester) es la probabilidad de repetir: seriales del modelo con 2 o más fallas ÷ seriales con falla. Los de reparación (sin reparación, mediana, más de 72 h, con RefDes) quedan en una segunda fila.
- **Resumen del análisis como el reporte original**: alcance, cobertura (P/N, RefDes, testers, líneas, modelos), concentración por modelo, tasa de falla de la estación filtrada con pico y mínimo, categorías, TOP1 P/N discreto con su modelo y RC principal, responsabilidad parte contra proceso (por palabras de REASON_DESC), posiciones y testers con más fallas, repetidos y tendencia (avisa si el último periodo está incompleto). Etiqueta en su columna y los datos en negritas.
- **Acciones de mejora por prioridad**: posición, componente, trazabilidad del tester (cuenta las fallas con tester vacío o igual a la estación), repetidos, registro y seguimiento, cada una con meta; las de reparación con su propia etiqueta.
- **Gráficas y tablas del reporte original**: P/N discretos, top N posiciones, responsabilidad por modelo, P/N discretos × periodo, posición × periodo, tester × periodo, top N posiciones y top N P/N discretos (con P/N, tester, RC y modelo principal). Selector «Top N» (por omisión 12 · 20 · 15). Los paretos por P/N, tester, RC, descripción y línea quedan en «Más detalle».

## [2.9.0] — 2026-12-17

### Cambiado
- **El QC es el archivo del Reporte de fallas**: el área FALLAS ahora lee el reporte QC (prueba y reparación de cada falla) en lugar del DATA ANALYSIS, que sigue en Yield. Se guarda en la tabla `reparaciones` sin quién reparó, proveedor, date code ni lote. El reporte conserva su forma (KPIs, resumen y acciones, fallas y tasa por periodo, Pareto por P/N, pastel por categoría, Paretos por descripción y línea, mapas de calor y P/N principales) y suma RefDes, tester, código RC y tiempos: KPIs de sin reparación, mediana a reparar, más de 72 h y con RefDes; Paretos por RefDes, tester y código RC; mapa RefDes × tester; RefDes y tester principal por P/N; filtros «Código RC» y «Tester» (con ellos o con línea no hay tasa, porque el TCQS no se separa así).

### Quitado
- **`/api/fallas`**: el DATA ANALYSIS ya no se guarda en FALLAS. La tabla `fallas` se queda por los datos de 2.8; borrarla en producción queda a decisión del usuario.

## [2.8.0] — 2026-12-17

### Cambiado
- **Área FALLAS · Reporte de fallas**: nueva área con Carga, Validación, Reporte de fallas, Historial y Descargas. El DATA ANALYSIS (DFAN) cargado aquí se guarda en la tabla `fallas` (fecha, línea, serial, modelo, orden, P/N, estación, código, descripción y cantidad; sin precios ni direcciones). El reporte filtra por estación (ICT si hay), descripción (`ERROR_DESC`, la más frecuente), modelo, línea y fechas, y muestra KPIs, tasa contra las entradas del TCQS de la base (día × modelo × estación), resumen y acciones sugeridas, Paretos por P/N, descripción y línea, categorías por prefijo del P/N, mapas de calor P/N × periodo, línea × periodo y P/N × línea, y los P/N principales. Descargas genera el mismo reporte en HTML. Un administrador da el área en Cuentas; la cuenta de prueba ya la tiene.

## [2.7.0] — 2026-12-16

### Cambiado
- **Filtros recordados**: los filtros de Dashboard, WIP · piezas, Hora por hora, Gráficos y Piso de WIP, y de Inicio, Yield por estación, NDF y las comparativas de archivos de Yield, se quedan al cambiar de sección o recargar (por pestaña, en `sessionStorage`). Se borran al cerrar sesión. «Quitar filtros (n)» sigue mostrando cuántos hay activos. Las pantallas de piso conservan sus filtros fijos.
- **Cierre por inactividad**: la sesión se cierra tras 45 min sin usar la app en ninguna pestaña. Un minuto antes aparece «Tu sesión se cierra en … s» con «Seguir aquí». Con Piso abierto (`/wip/piso`, vista de TV) la sesión cuenta como en uso y no se cierra.

## [2.6.1] — 2026-12-15

### Cambiado
- **Librerías al día (parches)**: vite 8.4.4, @vitejs/plugin-react 6.3.1, papaparse 5.7.2, read-excel-file 9.3.28, fuentes IBM Plex y tipos de React y papaparse. `tesseract.js` se queda en 5 (la 7 es versión mayor; sin avisos de seguridad).

## [2.6.0] — 2026-12-15

### Quitado
- **Menos es más (puntos 5–8)**: sin la dependencia `motion` (la línea de tiempo y sus filas aparecen con CSS; el número de Piso sube con `requestAnimationFrame`); sin PDF ni `@react-pdf/renderer`: los reportes HTML traen el botón «Imprimir / Guardar como PDF»; «Histórico» de WIP se juntó en **Historial** (tendencia y cambio por estación arriba; `/wip/historico` redirige); sin el bloque de migración de 0.61 (las tablas nuevas ya nacen con `dueno` en sus llaves; una base anterior a 0.61 ya no se actualiza sola).

### Corregido
- **Base nueva sin arrancar**: en una base vacía, el servidor fallaba con «relation "comentarios" does not exist» porque se alteraba la tabla antes de crearla.

## [2.5.0] — 2026-12-15

### Quitado

- **Menos es más**: se borró el área de Pallets completa (pantallas, items por DN, etiquetas 4×6 con su Code128, tabla de piso, conexión con WIP, sus endpoints `/api/pallets/*`, validaciones, pruebas y estilos; la impresión global que solo dejaba ver la etiqueta). Las cuentas que tenían el área Pallets se quedan con WIP y Yield. Las tablas `pallet_*` ya no se crean ni entran al respaldo; si existen en la base, se pueden borrar a mano. También se quitaron componentes sin uso (`Gauge`, `LoginPanel`, `SerialInput`), el lector de QR sin uso con su dependencia `jsqr`, y el diccionario de inglés de `i18n.ts` se unió a `en.ts` (51 textos estaban en los dos). En total, unas 2,000 líneas menos.

## [2.4.1] — 2026-12-15

### Corregido

- **Terminadas contadas varias veces**: casi todos los STOCKIN (y STOCKIN-KANBAN_OUT, el pase a CTO / CUST) son paradas antes de otra línea donde la pieza cambia de serial, así que la misma pieza sumaba como terminada en cada parada (83 en 10 minutos de un WIP total real). Ahora las terminadas de Hora por hora, del Dashboard y del reporte descargable cuentan solo el armado terminado: de WC_KIT_PRESSURE (o R_WC_KIT_PRESSURE) a STOCKIN (7 en esos 10 minutos). HOLD-STOCKIN deja de contar como terminada: es una pieza retenida y queda en proceso. El indicador «Terminadas en el corte» del Dashboard pasa a llamarse «En STOCKIN» (una foto del WIP no dice de dónde llegó cada pieza). Comprobado también con un tercer WIP total, 72 minutos después: 258 → 33 terminadas.

## [2.4.0] — 2026-12-11

### Cambiado

- **Tope de WIP y tiempo en estación en semáforo**: en Base, junto a la meta FPY, un «Tope de WIP en proceso»; la tendencia del Histórico de WIP lo marca con una línea punteada y una zona roja tenue arriba (opción A). En Gráficos de WIP, las barras de «Tiempo en estación» van en semáforo: verde < 2 h, ámbar < 20 h, rojo 20 h o más.

## [2.3.0] — 2026-12-11

### Cambiado

- **Optimización**: índice de HxH por dueño y corte (las consultas de HxH filtradas por dueño, como las de acceso compartido o de una cuenta sin rol de administrador, ya no recorren toda la tabla); Pantallas y Sesiones activas dejan de preguntar al servidor con la pestaña oculta.

## [2.2.0] — 2026-12-11

### Cambiado

- **Vista previa de las pantallas de piso**: cada pantalla tiene «Vista previa», que muestra en Pantallas lo mismo que ve la TV, a escala; solo se carga mientras está abierta y no marca la TV como «En línea».

## [2.1.0] — 2026-12-11

### Cambiado

- **Acciones de cuentas en un selector y último archivo de Yield**: las acciones de cada cuenta (activar, contraseña, ML, MFA, admin, borrar) pasan de 8 botones a un selector; el inicio de Yield muestra en su subtítulo el último archivo guardado en la base, como WIP.

## [2.0.0] — 2026-12-11

### Cambiado

- **Cuentas con último ingreso y notificaciones**: la tabla de cuentas muestra el último inicio de sesión de cada una; nueva sección «Notificaciones» para mandar un aviso a la campana de todos con día de salida (se quita solo al terminar ese día) y «Limpiar notificaciones» para quitarlos todos.

## [0.144.0] — 2026-12-11

### Cambiado

- **Paleta Ctrl K sin «Esc» repetido**: «Esc» queda solo en el pie y la flecha del resultado elegido tiene sitio fijo a la derecha, sin bajar de renglón.

## [0.143.0] — 2026-12-11

### Cambiado

- **Fechas del chat en el idioma de la app**: la hora y el separador de día de Línea siguen el idioma elegido, el campo de escribir se traduce completo («Write to the line») y se quitaron reglas de estilo viejas del chat.

## [0.142.0] — 2026-12-11

### Cambiado

- **PDF en slate + azul y «Leyendo»**: el PDF usa la misma paleta que la app; la zona de carga dice «Leyendo» mientras lee en vez de «En comparación».

## [0.141.0] — 2026-12-11

### Cambiado

- **Inicio con tarjetas lado a lado**: con dos áreas ya no van a lo ancho; cada tarjeta tiene pie con estado y «Entrar», y se ilumina al pasar el mouse.

## [0.140.0] — 2026-12-11

### Cambiado

- **Paleta Ctrl K con cristal**: lupa y «Esc» en el campo, flecha en el resultado elegido, vacío con ícono y pie con fondo propio.

## [0.139.0] — 2026-12-11

### Cambiado

- **Línea con burbujas**: los mensajes propios van a la derecha en azul y los demás a la izquierda; los seguidos del mismo autor se juntan sin repetir nombre ni avatar, y cada día lleva su separador.

## [0.138.0] — 2026-12-11

### Cambiado

- **Panel Línea renovado**: cristal, encabezado con ícono y cerrar con X, vacío con ícono y texto, caja de escritura en píldora con botón de enviar redondo.

## [0.137.0] — 2026-12-11

### Cambiado

- **Carga con giro y flecha**: la zona muestra un giro mientras lee el archivo y «Validar datos» lleva una flecha que avanza al pasar el mouse.

## [0.136.0] — 2026-12-11

### Cambiado

- **Piso: esqueleto de carga y error con «Reintentar»**: mientras llega el último WIP se ve la forma del Piso (tarjetas a la izquierda y barras de la gráfica) brillando, sin salto al cargar; si el servidor falla, una tarjeta a todo lo ancho con ícono, el motivo y el botón «Reintentar». Sin datos simulados ni dependencias nuevas.

## [0.135.0] — 2026-12-11

### Cambiado

- **Piso con selector y cifras con ícono**: la tarjeta «Mostrando» abre una lista para elegir toda la línea o una estación (marca la elegida, la flecha gira); Bloqueadas, Urgentes, Avanzaron y En proceso llevan ícono en caja de su color, el número arriba y el nombre abajo, y se elevan un poco al pasar el mouse; la gráfica tiene una luz azul en la esquina y el aviso de datos viejos lleva ícono. Sin dependencias nuevas.

## [0.134.0] — 2026-12-11

### Cambiado

- **Login renovado**: logo arriba, formulario al centro y estado del servidor abajo; ícono de usuario y candado en los campos; ojo en lugar de «Mostrar»; «Entrar» con flecha que avanza y brillo azul; vista de ejemplo con luces detrás del cristal, esquina de 24px, ícono de caja, etiqueta «Vista de ejemplo» y el aviso de cuello de botella con flecha bajo ASSY. Sin dependencias nuevas.

## [0.133.0] — 2026-12-11

### Cambiado

- **Zonas de carga de cristal**: esquina de 24px, desenfoque y resplandor azul al pasar; al arrastrar un archivo el borde se vuelve sólido y aparece una nube que flota sobre el panel; con archivo cargado el borde va en verde; abajo, «Arrastra el archivo o haz clic para cargar» con ícono. «Validar datos» deshabilitado queda gris con borde y, ya listo, brilla en azul. Sin dependencias nuevas.

## [0.132.0] — 2026-12-11

### Cambiado

- **Menú lateral de cristal**: el menú es más translúcido que la barra (blanco al 3 % en oscuro), con un desenfoque de 40px, un brillo de 1px arriba y una sombra hacia la derecha. Mide 260px y 80px contraído, y el ancho y el contenido cambian con resorte. Los ítems tienen esquinas de 16px y el ícono crece un poco al pasar el cursor. El activo lleva un borde azul al 20 % y una barra izquierda redondeada de 4px. La flecha de «Contraer» gira en lugar de cambiar, y «Fondo sólido» también apaga el cristal del menú.

## [0.131.0] — 2026-12-11

### Cambiado

- **Liquid glass**: el fondo lleva luz azul y cian suave y una textura de ruido al 5 % contra las bandas. Las tarjetas son translúcidas, con borde claro al 10 % y un reflejo arriba a la izquierda. El desenfoque queda solo en el menú, la barra y los diálogos, para no pesar en equipos lentos. Radio de tarjeta de 16px y esquina squircle donde el navegador lo soporta. La tarjeta de carga crece un poco con resorte al pasar el cursor y el texto del menú entra después del ancho. «Fondo sólido» y «menos transparencia» lo siguen apagando.

## [0.130.0] — 2026-12-11

### Cambiado

- **Modo claro/oscuro, menú y carga**: hay un botón de luna en la barra superior; la elección se guarda (`yc-tema`) y, si no hay elección, se sigue al sistema. En el menú lateral, los íconos tienen trazo 2, el ítem activo un fondo azul al 15 %, los títulos de grupo van en mayúsculas chicas y, al contraer el menú, los íconos quedan centrados. En la carga de datos, la tarjeta se pone azul al pasar el cursor, el estado lleva ✓ o !, las extensiones se ven en `code` y un archivo de otro formato se rechaza con un mensaje. La campana muestra cuántas novedades hay y el contenido tiene 40px a los lados.

## [0.129.0] — 2026-12-11

### Cambiado

- **La app se llama Line Control**: el nombre cambia en el título de la pestaña, el encabezado, el login, la pantalla de piso, los reportes, los PDF y el emisor de 2FA. El identificador interno del respaldo (`yield-control-respaldo-general`) no cambia, para que los respaldos anteriores se sigan cargando.

## [0.128.0] — 2026-12-11

### Cambiado

- **Bordes de inputs e ícono nuevo**: los campos de texto usan un borde propio (`--line-input`: #8492A6 en claro, #64748B en oscuro) que llega a 3:1 según WCAG 1.4.11. El ícono pasa a fondo slate con barras grises y la barra más alta en azul.

## [0.127.0] — 2026-12-11

### Cambiado

- **Paleta slate + azul (60-30-10)**: fondos slate neutros, bordes #E2E8F0/#334155 y azul #2563EB/#3B82F6 solo para acciones y selección. El semáforo pasa a verde #16A34A, ámbar #D97706 y rojo #DC2626 (más claros en modo oscuro) y las gráficas usan 3 series. En el menú lateral, el ítem activo lleva fondo azul suave, texto azul y una barra izquierda de 3px, y conserva el vidrio. Botones: el primario lleva sombra sm, el secundario es outline transparente y el ghost tiene hover neutro. Radio de 8px.

## [0.126.0] — 2026-12-11

### Cambiado

- **Tipografía y esquinas (unslop, opción B):** la letra de la interfaz pasa de Geist (la de Vercel/v0) a Barlow, de estilo señalética, y las cifras y seriales de Geist Mono a IBM Plex Mono; las esquinas bajan a 6 px en controles y 12 px en tarjetas; el selector de áreas, el buscador y ES/EN dejan la forma de píldora.

## [0.125.0] — 2026-12-10

### Cambiado

- **Piso solo con la gráfica:** se quita la vista «Bloqueadas y urgentes» (lista de seriales que bajaba) y sus pestañas; Piso muestra únicamente «Piezas por hora», que vuelve a crecer cada 20 s y se turna por grupo si hay varios. Las cifras de bloqueadas y urgentes siguen en el panel. Pausa, Seguir y Modo TV llevan iconos de línea en vez de caracteres, y el estado de la hora un punto de color.

## [0.124.0] — 2026-12-10

### Cambiado

- **Vidrio y animaciones (unslop):** las tarjetas, KPIs y gráficas dejan el desenfoque (el vidrio queda en la barra superior, la lateral, menús, ventanas y el login); al pasar el mouse KPIs, archivos y áreas solo marcan el borde, sin inclinarse ni levantarse; la unidad urgente pulsa 3 veces sin brillo rojo; los movimientos de HxH y las barras de piso y de reproducir entran sin rebote.

## [0.123.0] — 2026-12-10

### Cambiado

- **Diseño final · fase 8 (comentarios y buzón):** Comentarios pasa a tabla con estado (punto de color), filtros Todos/Abiertos/Resueltos y columna de respuesta; el administrador responde y la respuesta llega al buzón de quien lo escribió. La campana abre un buzón a la derecha con pestañas Todo/Avisos/Respuestas/Versiones; el chip flotante «Aviso: nuevo enlace» pasa al buzón, y la campana vuelve a sonar con cada aviso o respuesta nueva.

## [0.122.0] — 2026-12-10

### Cambiado

- **Diseño final · fase 7 (chat «Línea»):** botón de globo junto a la campana con el número de mensajes nuevos; abre un panel a la derecha sin salir de la página, con los avisos del administrador fijos arriba. Un solo canal para todos; la app pregunta cada 5 s con el panel abierto y cada 30 s cerrado. Tabla `chat` y `/api/chat` nuevos; los mensajes se borran solos a los 30 días.

## [0.121.0] — 2026-12-10

### Cambiado

- **Diseño final · fase 6 (Cuentas y base de datos):** los ajustes de Base de datos y Cuentas pasan de tarjetas a renglones: título y descripción a la izquierda, controles a la derecha, separados por una línea fina. Los «Guardar» ya no son botón principal; el vaciado lleva línea y botón «Avisar a todos» en rojo; Sesiones muestra 5 y «y N sesiones más · Ver todas»; la etiqueta «Modelos · Juliet» en minúsculas.

## [0.120.1] — 2026-12-10
### Cambiado
- **Pulido 5.1 (diseño final)** — El teal queda solo en la acción principal y la selección: el botón de área de arriba, los botones discretos («Ver», «Pantalla completa», «Gráficos») y las palomitas del menú pasan a tinta y verde de estado. Sin degradados de color en las barras de fallas ni en la barra de la TV de Hora por hora; la campana suena dos veces y se queda en ámbar, ya no sin parar; el punto de estado del menú sin halo.

## [0.120.0] — 2026-12-10
### Cambiado
- **Piso (diseño final, fase 5, opción A hora grande)** — La hora en curso va en grande con la meta o el rango al lado; el color sale del ritmo (lo que va llevado a 60 min, desde el minuto 10) y dice cuántas faltan. A la izquierda cuatro contadores (bloqueadas, urgentes, llegaron, en proceso) en mono. Barras en semáforo: verde en rango o arriba, rojo abajo; la banda del rango, la hora en curso, las pestañas y la barra de avance salen del teal.

## [0.119.0] — 2026-12-10
### Cambiado
- **Gráficos (diseño final, fase 4, opción B semáforo)** — En el Pareto del WIP cada barra va partida por antigüedad en su estación (verde < 2 h, ámbar < 20 h, rojo ≥ 20 h) con su cifra arriba y la leyenda abajo; la ayuda de la barra trae las tres cifras. En los Pareto de fallas todas las barras van en el mismo rojo y se quita la zona teal del 80 %: el color es el estado.

## [0.118.0] — 2026-12-10

### Cambiado
- **Tablas y listas (diseño final, fase 3, opción A densa)** — rayado suave en filas, encabezados de grupo en minúscula sin teal, selección con raya teal, ícono de unidad sin pastilla en tablas, 4 KPIs que piden atención y En línea, Hold y Terminadas en una línea discreta. Sin etiquetas en mayúsculas fuera de las etiquetas de pallet.

## [0.117.0] — 2026-12-10
### Cambiado
- **Login (diseño final, fase 2, opción B)** — Formulario a la izquierda y, a la derecha, una vista de ejemplo de la ruta en vidrio con el semáforo y un chip de vidrio que flota encima. Se quitan los mosaicos (aro de la meta, barras de colores, «Qué hay dentro»); el estado del servidor, la versión y EN/ES van al pie. En celular solo el formulario. Antes de entrar no hay sesión: las cifras de la vista son de ejemplo y lo dice.

## [0.116.0] — 2026-12-10
### Cambiado
- **Diseño final, fase 1 (dirección A «Tablero andon», [FINAL.md](rediseno/FINAL.md))** — Fondo sólido sin manchas de color ni rejilla; la opción activa del menú es un paso de superficie (sin teal); el foco sin halo; logo del login plano; sin brillos que laten (campana, «Servidor en línea», aro de la meta, luz de las tarjetas de áreas).

## [0.115.0] — 2026-12-10
### Cambiado
- **Dashboard WIP (unslop A + B)** — Una sola acción principal (Cargar WIP); Gráficos como enlace discreto y Pieza por pieza como secundario. El cuello de botella va en superficie neutra (el rojo queda en el ícono y la barra). Junto a «Desde hace cuánto», la lista «Dónde se acumula» con las 6 estaciones con más piezas, cada barra partida por antigüedad; al tocarla se ven sus seriales. Leyenda de las rutas al día (raya del tiempo, ↩, ↷).
- **Componentes** — Sin mayúsculas espaciadas en el menú lateral, las bandas de ruta y los boards; el botón principal sin sombra de color; los botones-enlace toman su color (antes el del enlace).

## [0.114.0] — 2026-12-10
### Cambiado
- **Componentes** — `RouteMap` (Dónde están) en pasos: una tarjeta por estación en el orden de la ruta, numerada y con la raya del color de la antigüedad, agrupadas por etapa · board y acomodadas a lo ancho (sin scroll ni líneas cruzadas). La reparación va como chip «↩ n → paso» y los saltos como «↷ paso».
- **Componentes** — `FlowMap` (Por etapa y board): las estaciones de cada board van de más a menos piezas y las vacías se juntan en «+n sin piezas» (al tocarlo se ven todas en el orden de la ruta).

## [0.113.1] — 2026-12-10
### Cambiado
- **Servidor** — Puerto por defecto 3001 (antes 3000); `PORT` sigue mandando (Render lo pone solo). `npm run dev` reenvía `/api` al 3001.
- **Servidor** — `npm start` lee `.env` si existe (`node --env-file-if-exists=.env`); sin `.env` (Render) arranca igual. `.env` queda en `.gitignore`.

## [0.113.0] — 2026-12-09
### Cambiado
- **Pantallas** — Dashboard en la TV: solo «Por etapa y board».
- **Pantallas** — HxH reproducible en la TV: hora grande, total y movimientos, línea de horas con avance; la animación corre sola y el admin elige cuánto tiempo se repite («Repetir la animación»: siempre, 5 min … 2 h; columna `pantallas.repetir`).
- **Pantallas** — Gráficos en la TV: sin encabezado ni filtros y más grandes (`zoom` 1.25, 1.8 en pantallas ≥ 1600×900).
- **Pantallas** — Optimización: la pantalla no consulta el servidor mientras la pestaña está oculta y se pone al día al volver.

## [0.112.0] — 2026-12-09
### Cambiado
- **Piso: modo TV y controles que se ocultan** — Los filtros, Pausa, Modo TV y Actualizar pasan a una barra flotante abajo que aparece al mover el mouse o tocar y se oculta a los 4 s (no mientras el puntero o el foco están en ella); la columna izquierda queda solo con las cifras. «Modo TV» (antes «Pantalla completa») quita la barra de arriba, el menú lateral y el chip de aviso y pone pantalla completa; Esc lo quita.
- **Pantallas: HxH solo con la tabla** — En la TV, «Hora por hora» y «Hora por hora · reproducir» muestran solo la tabla (o la reproducción), con letra más grande.
### Agregado
- **Pantallas: filtros en todas las vistas** — Modelo, MO y estación ya se eligen también para Dashboard, Hora por hora y Gráficos (no Comparativas). En Piso varios valores se turnan; en las demás se muestran juntos.

## [0.111.0] — 2026-12-08
### Agregado
- **Contraseñas desde Cuentas** — El administrador puede dar una **contraseña temporal** (generada, pide cambiarla al entrar y **vence en 1 día**) o **cambiar la contraseña** escribiéndola él (queda fija: no vence ni pide cambiarla). Las dos cierran las sesiones abiertas de esa cuenta. Una temporal vencida ya no deja entrar ni mantiene la sesión; la tabla muestra cuándo vence o «Temporal vencida». Las cuentas nuevas también nacen con temporal de 1 día. Columna nueva `usuarios.clave_vence`; las temporales de antes no vencen.

## [0.110.1] — 2026-12-08
### Corregido
- **Vidrio y desenfoque de vuelta** — Los cuadros se veían planos, sin el desenfoque del fondo. El minificador de CSS de Vite 8 (Lightning CSS) dejaba solo `-webkit-backdrop-filter` cuando el CSS traía las dos formas, y el Chrome actual ignora la forma con prefijo. Se quitó el prefijo escrito a mano: ahora el minificador genera las dos.

## [0.110.0] — 2026-12-08
### Agregado
- **Aviso del administrador (14 días)** — Ventana azul al entrar (una vez por sesión, con «Ocultar») y un chip abajo a la derecha para volver a abrirla; la × oculta el chip en esa sesión. Avisa que la página de Render pasa a ser un entorno de pruebas y da el enlace del sistema local. Desde el 22 de diciembre de 2026 (00:00, hora de México) ya no aparece. Está en el código (`AvisoAdmin` en `Layout.tsx` y `.app-aviso` en `app.css`), no en la base: se borra quitando ese bloque.

## [0.109.0] — 2026-12-08
### Agregado
- **WIP · Carga · Actualizar** — Carga el WIP madre nuevo y lo compara con el anterior de este equipo. Al historial solo van las piezas nuevas o que cambiaron (estación, modelo, orden, estación anterior, llegada o retenida) y los seriales que salieron. El servidor arma el corte completo sobre el corte guardado del WIP anterior y suma el tiempo entre los dos cortes a las piezas que no cambiaron. Si ese corte ya no tiene sus piezas o los conteos no cuadran (409), se envía completo. En la prueba: 641 bytes contra 2,443.
- **WIP por orden (MES)** — El .xls del MES por orden (una fila por MO con piezas por estación) se carga en WIP → Carga de datos (WIP POR ORDEN) o desde ML con «Cargar en…». Se ve en WIP · piezas: orden, modelo, cantidad, buenas, hold, sin iniciar y piezas por estación. Se queda en el equipo, como los demás archivos.
### Cambiado
- **Base de datos** — El mosaico «Del plan gratis de Neon» ahora dice **Consumo SQL (de 512 MB)**.

## [0.108.0] — 2026-12-08
### Cambiado
- **WIP · Gráficos · Pastel** — Dona más grande, con una barra por fila en la leyenda que crece al entrar. Las rebanadas se dibujan una tras otra. Al tocar una rebanada o una fila se abre un menú con **Ver N piezas** y **Filtrar por …**. «Filtrar» usa los mismos Filtros de arriba (Estación, Modelo u Orden), aparece ahí y se quita con «Quitar filtros». El menú se cierra con Esc o con un clic fuera.
- **Reparto al 100 %** (diapositiva nueva del carrusel) — Una barra apilada de lado a lado y una tarjeta por grupo, cada una con **Ver** y **Filtrar**.

## [0.107.0] — 2026-12-08
### Cambiado
- **Piso de producción** — Gráfica nueva (propuesta A): barras más anchas con el número grande arriba, la **franja del rango aceptable** detrás de cada hora y una etiqueta *en rango / abajo / arriba* (verde, ámbar, azul). La hora en curso dice *en curso* y no se califica. Las barras suben con un rebote, una tras otra, y el total de arriba cuenta desde 0 (`motion`); con «reducir movimiento», sin animación.
- **Rango** — Por defecto, la meta ±15 % (sin meta, el promedio ±15 %). En **Pantallas**, con la vista Piso, se pueden poner **Rango mínimo** y **Rango máximo** para cambiarlo.
- **Cálculo** — `rangoPiso()` y `enRango()` en `src/lib/wip.ts`, con prueba.

## [0.106.0] — 2026-12-08
### Cambiado
- **Piso de producción** — La gráfica y la frase de arriba ya no muestran el WIP completo cargado. Con dos o más WIP del turno usan el HxH (piezas que avanzaron); con uno solo, las piezas que **llegaron** a su estación en cada hora del turno (IN_STATION_TIME). El recuadro dice «Llegaron/Avanzaron en el turno · N en proceso».
- **Cálculo** — `llegadas()` en `src/lib/wip.ts`, con prueba.

## [0.105.0] — 2026-12-08
### Agregado
- **Pantallas de piso** — **QR en la TV** para verla en el celular: tarjeta en la esquina con botón **Ver QR / Ocultar QR** (se recuerda en esa TV; en el celular no aparece). Por pantalla, en **QR en la TV**: *Sin QR*, *Sin cuenta (12 h)* o *Con cuenta*.
- **Sin cuenta** — Clave propia del QR, aparte de la de la TV: sesión de solo lectura de 12 h y un celular no marca la TV como en línea. **Nuevo QR** la cambia y desconecta los celulares sin tocar la TV.
- **Con cuenta** — El QR lleva a la misma vista dentro de la app; sin sesión pide iniciarla y regresa ahí (`/login?next=`, solo rutas propias).

## [0.104.0] — 2026-12-08
### Agregado
- **Pantallas · Dashboard WIP** — Franja **Contra el turno anterior**: el WIP del último corte del turno anterior contra el de ahora (por ejemplo 120 → 140 ▲ +20) y las estaciones que más subieron y bajaron. Usa los mismos filtros (sin orden); subir va en ámbar porque es más acumulado.
- **Cálculo** — `contra()` en `src/lib/wip.ts`, con prueba.

## [0.103.0] — 2026-12-08
### Cambiado
- **Pantallas · ML** — Pasos a la vista (sube, revisa, confirma); el aviso «en prueba» es una franja en la página y ya no una ventana en cada visita; ejemplos aprendidos como chips por tipo; el resultado en grande con a dónde va y solo los 3 tipos más parecidos en un renglón; «Sí, es …» o «No, es otro…» (propone el siguiente más parecido); los rasgos quedan plegados en «Qué aprende».
- **Pantallas · Calidad del ML** — La matriz de confusión es un mapa de calor: aciertos en verde y errores en rojo, más intenso con más ejemplos.
### Corregido
- **ML** — En celular la página ya no se sale de la pantalla (la tabla ensanchaba todo).
- **Servidor** — El mismo archivo confirmado otra vez (mismo tipo y mismos rasgos) ya no se guarda de nuevo: avisa «Ya lo sabía».

## [0.102.0] — 2026-12-07
### Agregado
- **Pantallas** — **Producción por hora** (Dashboard y Hora por hora) se compara con el **turno anterior** (T1 contra el T2 de ayer, T2 contra el T1; en 8, 12 o 24 h, contra las horas justo antes): una marca por hora con lo que hizo el turno anterior y el total de las mismas horas con su diferencia (▲/▼ y %). En Hora por hora usa los mismos filtros.
- **Cálculo** — `colsAnterior()` en `src/lib/wip.ts`, con prueba.

## [0.101.0] — 2026-12-07
### Agregado
- **Pantallas** — Aviso de **cuello de botella** arriba en Dashboard y WIP: la estación con más piezas, si junta más del 25 % del WIP y su promedio pasa de 8 h (con 10 piezas o más). Dice cuántas piezas, qué parte del WIP y su promedio contra el resto; «Ver piezas» abre la lista.
- **Cálculo** — `cuello()` en `src/lib/wip.ts`, con prueba.

## [0.100.2] — 2026-12-07
### Corregido
- **Piso · lista** — el serial nunca se parte: si no cabe, se recorta el inicio y los últimos 5 dígitos siempre se ven; en celular el tiempo va junto al serial; la etiqueta HOLD y las estaciones largas ya no se rompen (nombre completo al pasar el mouse); la lista se acomoda por su propio ancho (en 1024 con el panel lateral usa dos renglones).
- **Pantallas** — una sola descarga del WIP por dueño aunque varias pantallas lo usen.

## [0.100.1] — 2026-12-04
### Cambiado
- **Piso · lista** — seriales y MO en IBM Plex Mono; el serial va sombreado, en una columna más ancha y con sus últimos 5 dígitos resaltados; la estación es una etiqueta (HOLD en rojo, KANBAN en azul, el resto neutra).

## [0.100.0] — 2026-12-04
### Agregado
- **Pantallas · Piso** — meta de piezas por hora por TV (`pantallas.meta`): las barras dicen si cada hora llegó a la meta y la línea punteada marca la meta en lugar del promedio.
### Cambiado
- **Piso** — los filtros guardados que ya no vienen en el WIP se quitan solos (`vigentes()`); las opciones de filtro en Pantallas salen del último WIP de quien da los datos a esa TV.
- **Piso / TV** — letra IBM Plex Sans (autoalojada, solo en esta vista) para leerse mejor de lejos.

## [0.99.0] — 2026-12-04
### Agregado
- **Pantallas** — cada TV de piso guarda sus filtros (modelo, MO, estación); se eligen al editar la pantalla y la TV arranca con ellos (columna `pantallas.filtros`).
- **Piso** — aviso grande en rojo cuando el WIP tiene más de 2 h; la hora actual se marca en la gráfica y se dice cuántas horas quedan del turno.
- **Yield · Inicio** — filtro por MO junto al de modelo (las MO salen del modelo elegido).

## [0.98.0] — 2026-12-04
### Cambiado
- **Piso de producción con panel lateral**: a la izquierda el grupo en turno, bloqueadas / urgentes / en proceso, los filtros y los botones; a la derecha la gráfica o la lista. Más compacto: cabe sin scroll en 1920×1080 y 1366×768.
- **Filtros de varios valores** (modelo, MO, estación) con el selector de los filtros del Dashboard. Con varios valores en un filtro, cada valor es un grupo y se turnan uno por uno: gráfica 20 s → lista → siguiente grupo.
- **Dos tiempos**: la gráfica 20 s; la lista baja despacio, un renglón cada 2 s (de 20 a 90 s); si cabe completa, 20 s.
- **Barras verticales** otra vez, con ola al aparecer, cifra arriba y leyenda.
- **Pausa** (detiene el turno y la animación) y **Pantalla completa**.

## [0.97.0] — 2026-12-04
### Cambiado
- **Piso de producción, vistas que se turnan**: abajo de las cifras, cada 30 s cambia entre «Piezas por hora» (barras horizontales que crecen en ola, con la línea del promedio) y «Bloqueadas y urgentes» (serial, estación, MO y tiempo; si no caben, la lista sube sola). Una barra arriba marca los 30 s; tocar una pestaña cambia de vista. Sale «Dónde están atoradas» (la lista ya dice estación y tiempo).
- **Filtros en Piso**: modelo, estación y MO, para las cifras, las barras y la lista. El HxH (`/api/wip/hxh`) ahora trae la orden para filtrar por MO.
- **Ícono de Piso**: una TV, distinto al del Dashboard.

## [0.96.0] — 2026-12-04
### Cambiado
- **Piso de producción en la TV**: la pantalla usa todo el ancho (antes se encogía al contenido); dice el turno; cada estación atorada dice cuánto lleva la pieza más vieja; la gráfica por hora con letra más grande para verse de lejos.

## [0.95.0] — 2026-12-04
### Añadido
- **Piso de producción** (`/wip/piso` y vista «Piso de producción (simple)» en Pantallas): para la TV de la línea, letra grande y pocas cifras del último WIP guardado: cuántas piezas avanzaron este turno y por hora (barras), dónde están atoradas (estaciones con más piezas de más de 20 h) y bloqueadas / urgentes. No carga archivos: «Actualizar» vuelve a pedir el último corte; en una pantalla también se actualiza sola con cada WIP nuevo.
### Cambiado
- **Pallets oculto**: sale del menú de áreas y sus direcciones llevan al inicio. El código y la base se quedan.

## [0.94.0] — 2026-12-04

- **NDF.** Una frase arriba («128 de 203 primeras fallas fueron NDF: el 63.1 % pasó al re-probar sin reparación») con el SPY, la estación con más NDF y el código más repetido; la cifra grande del panel lateral sale (ya está en la frase).
- **Historial de Yield.** Una frase con cuántas cargas hay y su rango, y «Ver todo el histórico» junto a ella; los respaldos en un desplegable (abierto si hay alguno).

## [0.93.0] — 2026-12-04

- **Gráficos de Yield.** Una frase con lo que dice el Pareto («ICT y FT juntan el 64 % de las 203 primeras fallas») sobre el carrusel.
- **Comparativas de Yield (Periodos).** Una frase con el FPY del día o semana y su cambio contra el anterior, y cuántas estaciones bajaron 2 pts o más; los KPIs en franja; la tabla por estación y «Datos que no cuadran» en desplegables (el resumen dice si todo cuadra).
- Las cifras resaltadas de las frases ya no se parten en dos líneas.

## [0.92.0] — 2026-12-04

- **Inicio de Yield simple.** Abre con una frase («FPY de 97.8 % en 9,388 entradas; todas las estaciones están en meta» o «…y 2 estaciones piden atención»), tres cifras (FPY, Final Yield, RTY), «Pide atención» con cada estación bajo meta y su acción, y las gráficas en un desplegable. El modelo se elige con «Filtros».
- **Yield por estación.** Una frase con el FPY del periodo, su cambio contra el anterior y cuántas estaciones están bajo meta; los siete KPIs en una franja.
- Arreglo: «Dónde mirar primero» y las barras de fallas llevaban a `/yield#estación` (el Inicio) en vez de `/yield/estaciones#estación`.

## [0.91.0] — 2026-12-04

- **Historial de WIP simple.** Abre con una frase del último corte («El último corte, de las 09:00 del 08/12, tiene 125 piezas en proceso, −15 contra el anterior») y una línea chica con cuántos cortes y días hay; cada día es un desplegable con su tabla (el más nuevo, abierto).
- **Descargas simple.** Cada tarjeta dice en una frase qué se va a descargar («WIP del 08/12 a las 09:00 con 125 piezas»); modelo, orden, periodo e idioma pasan a «Qué incluir», con una insignia de cuántos cambiaste. La insignia de «en proceso» sale (ya está en la frase).

## [0.90.0] — 2026-12-04

- **Comparativas e Histórico de WIP, simples.** Comparativas abre con una frase («El 02/12 avanzó 512 piezas menos que el 01/12 (−15.1 %)»); los días o semanas se cambian con «Cambiar días» y la tabla por hora se abre a pedido. Las cuatro tarjetas de cifras salen (quedan en la frase y la línea chica). Histórico abre con «Entre los dos cortes el WIP bajó N piezas», con la línea chica de cortes, bloqueadas y la estación donde más subió; los cortes se cambian con «Cambiar cortes» y el cambio por estación se abre a pedido.
- CSS sin uso fuera (`.app-hh-ctrl`, `.app-hc-sel`).

## [0.89.0] — 2026-12-04

Hora por hora y WIP · piezas con el mismo patrón simple del Dashboard WIP.

### Cambiado
- Hora por hora: arriba, una frase con el avance de la ventana («Entre las 07:00 y las 14:59 el WIP subió 122 piezas») y en letra chica el corte, de cuánto a cuánto y los movimientos guardados. «Filtros», «Cambiar corte» y «Descargar HTML» van en botones; las horas y la vista (Avance, Reproducir, Llegadas) quedan a la vista en una barra.
- WIP · piezas: arriba, «Hay N piezas en proceso y M llevan más de 100 h» con el tiempo contado y el último movimiento. El buscador de serial queda a la vista junto a «Filtros»; los chips y «Llegaron en la última» se abren a pedido.
- Los 7 KPIs de WIP · piezas van en una sola franja de cifras (antes, una tarjeta alta por cifra).

## [0.88.0] — 2026-12-03

Dashboard WIP simple (vista previa en `docs/rediseno/paneles-wip-simple.html`).

### Cambiado
- Arriba va una frase con la respuesta («Hay 140 piezas en proceso y 15 llevan más de 100 h») y, en letra chica, el corte, el turno, la semana y hace cuánto.
- Los filtros y el cambio de corte (WIP de, fecha y turno) se abren con los botones «Filtros» y «Cambiar corte». El botón de filtros dice cuántos hay puestos.
- Tres cifras: en proceso (con el cambio desde el corte anterior), avanzaron este turno (o bloqueadas si no hay movimientos) y tiempo promedio.
- «Pide atención»: urgentes y bloqueadas con las dos estaciones donde más se juntan, horas sin movimiento y horas estimadas, cada una con su acción. El aviso grande de horas estimadas pasa aquí.
- La producción por hora, bloqueadas y terminadas van en «Producción por hora y más cifras», que se abre a pedido y se recuerda abierto o cerrado en el equipo.

## [0.87.0] — 2026-12-03

Rediseño del login: dirección C (bento) de `docs/rediseno/login.html`.

### Cambiado
- El login es un bento: formulario a la izquierda y mosaicos con la meta FPY, el estado del servidor, las áreas y un flujo WIP decorativo.
- El formulario lleva logo, título grande, campos de 44 px, botón «Mostrar» la contraseña, aviso de Bloq Mayús, «Entrando…» mientras responde el servidor y el botón «Entrar con la cuenta de prueba».
- El mosaico del servidor consulta `/api/salud`: dice si está en línea, sin base o si no hay servidor (modo local).

### Quitado
- La escena 3D, la gráfica animada y el panel «¿Qué es Yield Control?» del login (el mosaico de áreas lo explica). Se quitó la dependencia `three`.

## [0.86.0] — 2026-12-03

### Agregado
- Ctrl K busca seriales: con 4 caracteres o más ofrece «Buscar en WIP · piezas» y abre WIP con el serial ya en el filtro.
- Menú de cuenta: «Fondo sólido (equipos lentos)» quita el vidrio, el desenfoque, las luces y la rejilla. Se recuerda en el equipo. También se aplica solo si el sistema pide menos transparencia.

### Cambiado
- La cifra del encabezado de Yield lleva el degradado de la dirección C (marca → azul).

## [0.85.0] — 2026-12-03

Rediseño: gráficas más dinámicas (las de `docs/rediseno/graficas.html`).

### Componentes
- Todas las gráficas: tooltip de vidrio que sigue al cursor (sustituye al `title` del navegador) y barras con degradado y esquinas redondeadas. Si cambian los filtros, las barras se mueven a su nuevo valor.
- Barras y tendencia: la columna bajo el cursor se resalta y muestra su valor; las líneas tienen guía vertical y punto. La segunda línea va punteada y la meta lleva su texto.
- Tendencia (solo líneas): el eje empieza cerca del mínimo, con área bajo la primera línea y banda tenue bajo la meta.
- Pareto: la zona de las barras que suman el 80 % va sombreada; el resto, en tono tenue.
- Dona: la rebanada o la fila de la leyenda bajo el cursor se resaltan juntas y el centro muestra su valor y %.
- Nuevo `BulletList`: valor contra meta con zonas mal / revisar / bien.

### Pantallas
- Yield · Inicio: «FPY contra meta, por estación» (bullet).
- WIP · Hora por hora: mapa de calor más intenso, con celdas separadas.

## [0.84.0] — 2026-12-03

Rediseño, fase 6: revisión de contraste y de pantallas chicas.

### Fundamentos
- Tema claro: `--ink-faint` pasa a `#636d67` y `--brand` a `#0a7467`, para llegar a 4.5:1 sobre las superficies y sobre `--brand-tint`. El tema oscuro ya cumplía.

### Componentes
- Filtro de varias opciones: cerca del borde derecho, la lista se abre hacia la izquierda y ya no se sale de la pantalla.
- Historial: en celular el nombre y los datos del archivo van en su propia fila, y los botones quedan arriba a la derecha.

### Documentación
- `docs/rediseno/graficas.html`: vista previa de gráficas más dinámicas (tooltip de vidrio, guía que sigue al cursor, transiciones, Pareto con zona del 80 %, dona interactiva, bullet y mapa de calor), con datos inventados.

## [0.83.0] — 2026-12-03

### Cambiado
- **Pantallas:** nueva entrada de áreas. El menú giratorio 3D (había que girar para ver WIP y Pallets) pasa a un bento con las tres a la vista: saludo, ícono, descripción, archivos cargados de cada área, atajo 1/2/3 y luz que sigue al cursor. La última usada va primero, a lo ancho y marcada «Última».
- **Componentes:** rediseño, fase 5 ([plan](rediseno/PLAN.md)). `Esqueleto` (barras que brillan) reemplaza los «Cargando…» de espera; el número del `Gauge` sube junto con el arco; entrada escalonada de las tarjetas en bentos y rejillas de KPIs; el aviso de «Recuerda cargar el WIP» entra con rebote y lleva ícono (y fondo sólido: sobre el contenido no se leía).
- Revisión: el medidor cuenta desde 0 al aparecer; «Última» se guarda al entrar a un área por cualquier camino (tarjeta, menú, Ctrl K o atajo); el saludo va con mayúscula.

### Quitado
- **Componentes:** `AreaWheel` y `lib/wheel.ts` (con su prueba): ya no se usan.

## [0.82.0] — 2026-12-03

### Cambiado
- **Pantallas:** rediseño, fase 4: menú ([plan](rediseno/PLAN.md)).
  - Los dos rieles de íconos (flujo a la izquierda, consultas a la derecha) pasan a **un solo menú lateral** con nombres y grupos (Flujo / Consulta), el ✓ de cada paso hecho y abajo qué archivos del área están cargados. Se contrae a íconos (se recuerda en el equipo); en pantallas de 900 px o menos es un cajón que abre ☰.
  - El botón del área pasa a **menú de áreas** con la descripción de cada una y atajos de teclado 1, 2 y 3.
  - **Barra superior más limpia:** Comentarios, Pantallas, ML, Cuentas, Base de datos, idioma y Salir van en el menú de la cuenta.
  - **Buscador con Ctrl K:** páginas de las áreas permitidas, órdenes del TCQS cargado (abre Yield por estación ya filtrado por esa orden) y acciones (idioma, salir). Se maneja con flechas, Enter y Esc.
  - Revisión: elegir la misma orden dos veces vuelve a filtrar y recargar no la repone; Esc cierra el cajón; los menús se cierran al elegir algo aunque no cambie la página.

## [0.81.0] — 2026-12-03

### Cambiado
- **Componentes:** rediseño, fase 3 ([plan](rediseno/PLAN.md)). `MultiSelect` pasa a chip de filtro: nombre y valor en una píldora («Modelo · 2 elegidos»), con borde de marca cuando filtra y una × que lo quita de un clic. Lo elegido aparece como etiquetas quitables arriba del buscador. La cascada Modelo → Orden → Estación no cambia.
- **Pantallas:** las barras de filtros de Yield, WIP y Comparar acomodan los chips en fila, con «Quitar filtros» al final.

### Corregido
- **Componentes:** `PeriodTabs` se salía de la pantalla en celular (cada opción conservaba su ancho mínimo de 150 px).

## [0.80.0] — 2026-12-03

### Cambiado
- **Componentes:** rediseño, fases 2 y 2b ([plan](rediseno/PLAN.md)). `Button` con estado presionado, variante `danger` y `loading` (giro y `aria-busy`); `Badge` en píldora con punto; `KpiTile` con etiqueta sin mayúsculas, cambio en píldora y opciones `spark` (mini tendencia) y `sub`; `Segmented` y `PeriodTabs` con indicador que se desliza; `.yc-table` con encabezado translúcido y fila resaltada.
- **Componentes:** nuevos `Gauge` (medidor de porcentaje con meta) y `Spark` (mini gráfica).
- **Pantallas:** Yield (inicio) en bento: FPY grande con medidor, Final Yield y RTY con tendencia por día, y primeras fallas por estación (las 5 con más; clic abre la estación). WIP: «En proceso» grande junto a los demás KPIs.

## [0.79.0] — 2026-12-03

### Cambiado
- **Fundamentos:** rediseño, fase 1 de la dirección C «Premium oscuro» ([plan](rediseno/PLAN.md)). Mismos nombres de tokens, valores nuevos: fondo casi negro con luces de marca y rejilla tenue, paneles de vidrio con desenfoque, marca `#35d0b9` en oscuro, radios 6/10/18, sombras en capas y tokens de movimiento (`--dur-1/2/3`, `--ease-out`, `--ease-spring`).
- **Fundamentos:** fuente Geist Sans y Geist Mono (`@fontsource`) en lugar de IBM Plex. Números grandes (KPIs, totales) en Sans 600 tabular.
- **Fundamentos:** anillo de foco con `--brand-ring`; barra superior y menú translúcidos.

## [0.78.1] — 2026-12-03

### Documentación
- Todos los `.md` (menos el README) pasan a `docs/`, junto a los diagramas. El README y Novedades apuntan ahí.
- BASE_DE_DATOS: sección **13. Servidor propio con Nginx**. Cubre PostgreSQL solo en localhost con dos usuarios, el archivo de entorno, el servicio de systemd, Nginx con TLS y `X-Forwarded-For` fijo, el firewall, `pg_dump` nocturno y las comprobaciones.
- Servidor: `LISTEN_HOST` opcional, para que Node escuche solo en `127.0.0.1` detrás de Nginx. Sin ella todo sigue igual (Render).
- Diagramas con archify: `docs/arquitectura.html`, `docs/endpoints.html` y `docs/servidor-propio.html`, con su fuente `.json`.

## [0.78.0] — 2026-12-03

### Cálculo
- ML: tipo nuevo **WIP por orden (MES)** (`WIPMO`), con firma `MO`, `MODEL`, `SAP_MODEL_NAME`, `PLAN_CODE`, `MO QTY` y `ON_LINE`. El .xls por orden del MES ya no sale «Desconocido». Solo se reconoce: todavía no se carga en ninguna sección, así que el panel no muestra «Cargar en…». El servidor acepta ejemplos de `WIPMO`.

## [0.77.0] — 2026-12-03

### Agregado
- Se lee el **.xls que exporta el MES**, que en realidad es una tabla HTML. Funciona en el ML y en las casillas de Carga. Un .xls de Excel 97-2003 avisa que hay que guardarlo como .xlsx.

### Corregido
- **ML:** un reporte con órdenes (MO) que trae números de modelo ya no sale como «Modelos de Juliet (BOM)». El resumen de WIP del MES salía como BOM al 90 %, y el QM y el DfAn también tenían BOM al 90 %.

## [0.76.0] — 2026-12-03

### Agregado
- **Comparativas** con tres vistas: **Periodos** (la de antes), **TCQS vs QM** y **Defect vs FirstFail**. Cada vista trae, en este orden: filtros, KPIs, barras de los dos archivos por estación, lo más notorio y la tabla de diferencias. La de Defect muestra serial, orden, estación y código.
- **Filtros como los de WIP** en Yield, NDF y Comparativas: Modelo → Orden → Estación, con varios valores y buscador en cada uno.

### Cambiado
- Cada archivo va en su sección. El QM se revisa en Validación · Yield y el Pareto de 2do nivel del DATA ANALYSIS está en NDF.
- Se quitó la página «Análisis QM · DfAn».
- En el cruce de Defect con FirstFail, un serial repetido en la misma estación cuenta una sola vez.

## [0.75.1] — 2026-12-03

### Corregido
- Si la base no se pudo preparar al arrancar, el login decía «Error del servidor». Ahora dice por qué, igual que `/api/salud`. Por ejemplo, con `DATABASE_URL` limitado y sin `MIGRATION_URL`: «Sin permiso para preparar las tablas…».

## [0.75.0] — 2026-12-03

### Agregado
- **QM y DATA ANALYSIS** (punto 3): dos casillas nuevas en Yield → Carga de datos (.xlsx o .csv) y la página **Análisis QM · DfAn**:
  - QM contra TCQS por día × orden × estación (entradas, 1er pase, 1ra falla y 2do pase), solo en los días de los dos archivos; lista de diferencias.
  - DATA ANALYSIS contra las primeras fallas por serial + estación: analizadas con su falla, sin ella y fallas sin analizar.
  - Pareto de 2do nivel: código de prueba → location o descripción del error, con «todas» o «con su 1ra falla».
  - Se leen en el equipo; nada va a la base.
- **ML lee CSV** además de Excel, y conoce los tipos QM y DATA ANALYSIS (con «Cargar en» a su casilla). Modelos de Juliet también acepta .csv.

## [0.74.0] — 2026-12-03

### Seguridad
- **Áreas por cuenta:** en Cuentas, el administrador marca qué áreas usa cada cuenta (WIP, Yield, Pallets). El servidor rechaza las rutas de un área sin permiso, la rueda de inicio solo muestra las suyas y entrar a una sin permiso regresa al inicio. Las cuentas que ya existían quedan con las tres; los administradores, siempre todas.
- **Departamento** por cuenta (Calidad, Producto, Pruebas, IT, Producción), en una lista en Cuentas.
- Sin el área WIP no se crean ni se abren pantallas (su enlace no salta el permiso).
- **Dos usuarios de base:** con `MIGRATION_URL` (el dueño) la app crea y migra tablas, vacía y compacta; `DATABASE_URL` puede ser un usuario con solo leer y escribir filas. Pasos y SQL en BASE_DE_DATOS.md («Dos usuarios»).

## [0.73.0] — 2026-12-03

### Pantallas
- **Base de datos → Meta FPY y muestra mínima** (administradores): la meta FPY (95 %) y el mínimo de entradas para juzgar una estación (10) ya no están fijos en el código. Aplican a los diagnósticos de Yield, los cuellos de botella del WIP, la línea punteada de las gráficas, el PDF y las pantallas de piso (al recargar). Meta entre 50 y 100 %, mínimo entre 1 y 1000.

### Servidor
- Las metas se guardan en `ajustes` (clave `metas`), se leen al arrancar y llegan con la sesión (`/api/me`).

## [0.72.2] — 2026-12-02

### Descargas
- **HTML de Hora por hora:** Producción por hora con bloques que caen y se apilan, como en la app (24 en la columna más alta); al reproducir solo caen los de la hora nueva. Con «reducir movimiento», sin animación.

## [0.72.1] — 2026-12-02

### Corregido
- **Pantallas de piso:** Gráficos y Comparativas muestran los datos del dueño de la pantalla (y Gráficos, su etapa), como el Dashboard; antes tomaban los de la cuenta.

## [0.72.0] — 2026-12-02

### Pantallas
- **Base de datos → Calidad del ML** (administradores): ejemplos por tipo, % de aciertos (cada ejemplo probado contra los demás, solo con lo aprendido), matriz de confusión y los ejemplos dudosos (o todos) con botón para borrarlos; se olvidan al instante.
- Revisión: el único ejemplo de un tipo queda «sin comparar» (no sale dudoso); la sección solo se muestra a administradores; borrar ya no vuelve a bajar todos los ejemplos; se avisa cuando la lista pasa de 200.

### Cálculo
- `ml.ts`: el modelo se entrena una vez y cada ejemplo se descuenta para probarlo (`evaluar`), sin volver a entrenar; con prueba.

## [0.71.0] — 2026-12-02

### Pantallas
- **ML (experimental)** en la barra superior (administradores y cuentas con acceso): aviso de versión en prueba al entrar; sube un Excel (.xlsx) y muestra lo que leyó (hoja, renglón de encabezado, primeras filas), qué parece con su % por tipo (TCQS, primeras fallas, WIP, BOM; sin Pallets), dónde encaja (modelos de Juliet, estaciones del flujo y seriales de tu último WIP) y «Cargar en…», que manda el archivo a su Carga con la hoja y el encabezado correctos. Lo que no se parece a nada queda «desconocido».
- **Cuentas:** «Dar ML / Quitar ML» por cuenta.
- Revisión: lo aprendido no se borra con «Borrar todo» y un respaldo viejo sin una tabla la deja como está; quién enseñó cada ejemplo solo lo ve el administrador; «Cargar en…» usa el tipo enseñado; la lectura espera a los ejemplos.

### Cálculo
- `src/lib/ml.ts`: encabezado en cualquier renglón y hoja, rasgos (palabras de encabezados y formas, sin valores), reglas por firma y Naive Bayes con cobertura; con prueba.

### Servidor
- Tabla `ml_ejemplos` y `usuarios.ml`; `/api/ml/ejemplos` (leer y agregar con acceso; borrar, administrador). Entra en el respaldo general.

## [0.70.0] — 2026-12-02

### Corregido
- **Abrir el enlace de una pantalla ya no cierra la sesión de la cuenta** en ese navegador: la pantalla usa su propia cookie (`yc_pantalla`), que solo manda la página de la TV (encabezado `x-yc-pantalla`); un 401 en la TV ya no cierra las demás pestañas.
- Revisión de código: la página de la TV nunca usa la sesión de una cuenta (sin su enlace, lo pide); los comentarios no se traducen (`translate="no"`); en español ya no se recorre la página en cada cambio.

### Pantallas
- **Descargas:** selector «Idioma del HTML y PDF» (Español / English). El HTML en inglés lleva el traductor dentro (también traduce lo que arma su script); el PDF pasa cada texto por el diccionario. El HTML de Hora por hora sale en el idioma de la app.

## [0.69.0] — 2026-12-02

### Pantallas
- **Toda la app en inglés** con el botón ES/EN (también en el inicio de sesión y en las pantallas de piso): páginas de Yield, NDF, WIP, Pallets, Base de datos, Cuentas, Comentarios, Pantallas, avisos, confirmaciones y mensajes del servidor.

### Cálculo
- `src/lib/en.ts`: diccionario español → inglés (~800 textos) con datos dentro (`{}` texto, `{#}` número), que también se traducen.
- `src/lib/i18n.ts`: `traducirPagina()` traduce en la página cada texto y los atributos `title`, `aria-label`, `placeholder` y `alt` (un `MutationObserver`), además de `confirm`/`alert`; al volver a español regresa el texto original. Lo que no esté en el diccionario se queda en español.

## [0.68.0] — 2026-12-02

### Agregado
- **Pantallas sin inicio de sesión:** «Crear enlace» da un enlace secreto (`/pantalla/<nombre>?k=…`).
  - La TV lo abre una vez y queda con una **sesión de solo lectura** de 30 días.
  - Esa sesión solo puede leer el WIP del dueño de la pantalla y su propia configuración; todo lo demás responde 403.
  - La llave se quita de la barra de direcciones al entrar.
- **Las pantallas se actualizan solas al cargar un WIP** de su dueño, en menos de 15 s.
- **Botones Actualizar y Eliminar.** «Eliminar» también desconecta la TV, y **«Nuevo enlace»** invalida el anterior.
- **Filtro de etapa** por pantalla.
- **Cualquier cuenta** (por ejemplo, la de demo) crea y maneja **sus** pantallas, con sus datos. El administrador ve y maneja todas y puede elegir los datos de cualquier cuenta. «Pantallas» va en la barra superior para todos.
- Las sesiones de pantalla aparecen en Sesiones activas como «Pantalla <nombre>».

### Seguridad
- **Enlace de la pantalla:**
  - llave aleatoria de 24 bytes; en la base solo queda su huella (SHA-256), comparada en tiempo constante;
  - 5 intentos fallidos en 15 min bloquean la dirección;
  - regenerar o eliminar la pantalla cierra la sesión de la TV.
- **Máximo 8 pantallas** en el sistema. Cada una pregunta cada 15 s; con más, conviene pasar a un aviso por WebSocket.
- En celular, la barra superior se desplaza por dentro en lugar de desbordar la página.

## [0.67.0] — 2026-12-02

### Agregado
- **Limpieza por tabla** (Base de datos, super administrador): se eligen las tablas de datos a vaciar (antes se descarga solo el respaldo general) y **Compactar la base** devuelve de verdad el espacio de lo borrado, con el tamaño antes y después.
- **Sesiones activas:** en Seguridad cada quien ve sus sesiones (navegador, IP, última actividad) y las cierra; en Cuentas el administrador ve las de todos y las cierra a distancia. Cerrar sesión en una pestaña cierra las demás del mismo navegador al instante.
- **Pantallas de piso (en pruebas):** una TV abre `/pantalla/<nombre>` con una cuenta. En «Pantallas» (menú de administración), el administrador elige qué muestra (Dashboard, Hora por hora, reproducir en bucle, Gráficos o Comparativas), de qué usuario y un mensaje. La pantalla cambia en menos de 15 s y recarga sus datos cada 5 min.
- **Inglés (ES/EN):** botón en la barra superior, que se recuerda en el equipo. Traduce la barra, los menús, los títulos de página, las áreas, los avisos, el Dashboard, Hora por hora, Producción por hora y los filtros; lo demás sigue en español y se irá traduciendo con el mismo diccionario (`src/lib/i18n.ts`).
- **Producción por hora con bloques:** las columnas se llenan con bloques que caen y se apilan (tipo tetris), del color del estado de la hora; al reproducir caen solo los de la hora nueva. Con «reducir movimiento», sin animación.

### Cambiado
- **El Excel se lee fuera de la página** (Web Worker): con un WIP de 16 MB, la página ya no se congela (antes ~3 s; ahora bloqueos de menos de 0.1 s).
- **HTML y PDF:** llevan la leyenda de versión demo (en el PDF, en el pie de cada página), y el HTML se imprime limpio: fondo blanco, sin botones ni filtros, y sin cortar tarjetas ni filas.
- **Yield y NDF:**
  - el recordatorio de carga del WIP solo aparece dentro del área WIP;
  - los códigos de error con «\n» se ven como « · »;
  - «Sin filtro de proyecto» queda alineado con los botones.

## [0.66.0] — 2026-12-01

### Agregado
- **Comparativas de WIP** (menú derecho): producción por hora de un **día contra otro** o de una **semana contra otra** (promedio de sus días con datos), por turno y por usuario, con gráfica de barras y tabla de diferencias.
- **Tabla `wip_hxh_dias`:** el HxH de cada día (por hora: piezas que avanzaron, terminaron y se movieron, y las piezas en proceso del último corte de la hora). Se suma con cada WIP cargado, se llena sola con el HxH que ya existía y **no se borra con el vaciado**: los días anteriores se pueden ver y comparar.
- **HxH de otros usuarios:** «HxH de» en Hora por hora y «WIP de» en el Dashboard. Solo aparecen las cuentas que el servidor deja ver: la propia, las compartidas y, al administrador, todas.
- **HTML de HxH por usuario:** el archivo lleva el HxH del usuario elegido y su nombre en el título.
- **Respaldo general del sistema** (Base de datos, super administrador): descarga todos los datos en un `.json.gz` (sin cuentas), **borra todos los datos** para liberar espacio (se quedan las cuentas, la estructura de flujo, las rutas, los ajustes y los accesos) y **vuelve a cargar** el respaldo en una sola transacción. Los adjuntos de comentarios vuelven idénticos.

### Cambiado
- **Los datos del administrador van aparte:** el Dashboard y Hora por hora muestran por defecto tus propios cortes (también siendo administrador); los de otras cuentas se eligen en el selector.
- Histórico de WIP con ícono propio (tendencia).

## [0.65.0] — 2026-12-01

### Agregado
- **Producción por hora en Hora por hora:** el mismo gráfico del Dashboard, arriba de la tabla.
  - Responde a los filtros: un movimiento cuenta si llega a una estación que pasa el filtro.
  - Al **reproducir**, avanza con la hora: las barras y el resumen llegan hasta la hora en curso, que va resaltada.
- **HTML descargable de Hora por hora** (botón «Descargar HTML»): un archivo que se abre sin internet con la tabla, el gráfico, los filtros (etapa, board, estación) y la reproducción. Las horas estimadas van en naranja, como en la app, y lleva la leyenda de versión demo.
- **Hora por hora de un día o turno anterior:** «Ver fecha y turno» (como en el Dashboard) y se puede reproducir; solo cuenta los movimientos hasta ese corte.

### Cambiado
- **Filtros:** las casillas de la lista quedan alineadas a la izquierda con su texto en todos los filtros (sistema de diseño v51).
- **Más rápido:** el listado de cortes se pide una vez por minuto entre todas las pantallas (Dashboard, Hora por hora, WIP y Carga) y se renueva al guardar un WIP o vaciar.

## [0.64.0] — 2026-12-01

### Agregado
- **Producción por hora** (Dashboard): barras animadas con las piezas que avanzaron de estación en cada hora del turno (HxH).
  - Color de cada hora contra el promedio del turno: alza (más de 125 %), normal, baja (menos de 50 %) y **sin movimiento** (tiempo muerto, en rojo).
  - Las horas después del último WIP salen como «sin datos», no como tiempo muerto.
  - Las horas sin un WIP cargado salen **estimadas** (naranja, rayadas) y no se califican: una pieza que se movió dos veces entre cortes separados cuenta solo su última llegada. Con un WIP cada hora, todo es real.
  - Arriba: total, promedio por hora, mejor hora y cuántas horas bajas o sin movimiento.
- **Dashboard por fecha y turno:** «Ver fecha y turno» abre el último corte de cada turno guardado (el día anterior o un turno pasado).
- **WIP · piezas sin pedir archivo:** si no cargaste un WIP en este equipo, muestra tu último corte guardado en la base (también en Descargas).

### Cambiado
- **Se guardan las piezas del último corte de cada turno** (fecha + T1/T2/resto), no solo del último en general: así se puede ver un turno pasado. Cada corte pesa unos 90 kB comprimido.
- **Carga más ligera:**
  - el WIP se envía comprimido (gzip): unos 300 kB en lugar de unos 4 MB;
  - un corte que ya está guardado no se vuelve a enviar;
  - en el equipo solo se guardan las columnas del WIP que se usan (de 19, 10 o menos).

## [0.63.0] — 2026-12-01

### Cambiado
- **Filtro «Turno» de WIP · piezas** con los turnos de planta: T1 desde las 07:00 y T2 desde las 15:00 (antes 6, 14 y 22 h). Fuera de ellos cuenta desde las 22:30; ese turno sigue pendiente.
- **Estación en dos boards** (WIP · piezas): sale en cada etapa · board con sus piezas (SPI_T: 211 + 301), y cada fila abre solo las suyas.
- **Rutas sembradas:** cada ruta de la semilla se pone una sola vez; si un administrador la quita, ya no regresa al reiniciar.

### Seguridad
- **Sesiones en la base:** cerrar sesión revoca la sesión de verdad (la cookie copiada ya no entra). Si un administrador restablece la contraseña o el MFA de una cuenta, se cierran todas sus sesiones; si cambias la tuya, se cierran las de otros equipos. Al subir esta versión, todos vuelven a iniciar sesión una vez.
- **Límite de intentos en la base** (5 en 15 min por dirección): sigue valiendo tras reiniciar el servidor y entre instancias.

### Agregado
- `scripts/etiquetas.sh`: crea las etiquetas de git por versión (v0.1.0 … v0.63.0) para subirlas con `git push origin --tags`.

## [0.62.0] — 2026-11-30

### Agregado
- **Hora por hora · Reproducir:** el turno paso a paso. Cada estación es una barra con sus piezas a esa hora, y los puntos muestran las que entraron y salieron (HxH). Tiene Reproducir y Pausa, una barra para moverse por las horas y velocidad 1×, 2× o 4×; funciona también en pantalla completa.
- **Estimaciones en naranja:** una hora sin WIP cargado se estima con el corte anterior y los movimientos guardados. Un recuadro naranja avisa que es una estimación y no un cambio real, y pide cargar el WIP de esa hora. Ver [HxH.md](HxH.md).

## [0.61.1] — 2026-11-30

### Agregado
- **Leyenda de versión demo en pantalla completa** (Hora por hora, Gráficos y «Por etapa y board»): «VERSION DEMO DEL SISTEMA "LINE CONTROL", NO ES UN SISTEMA 100% AUTOMATICO | SIGUE SUJETO A CAMBIOS.» Solo aparece en pantalla completa (`Ampliable`).

## [0.61.0] — 2026-11-30

### Agregado
- **Cada quien ve sus archivos:** los WIP y el Yield tienen dueño, la cuenta que los cargó. Un usuario ve lo suyo y lo que le compartieron; un administrador ve todo. Lo que ya existía se asigna por el nombre de quien lo cargó.
- **Acceso compartido:** en Seguridad se pide ver los archivos de otra cuenta y en Cuentas un administrador lo aprueba, lo da o lo quita.
- **Filtros de varios valores con buscador** en todo WIP (etapa, board, modelo, orden y estación): se marcan varios, se busca dentro de la lista y se pueden pegar varios valores separados por coma o espacio.
- **Pantalla completa** en la tabla de Hora por hora, en Gráficos y en «Por etapa y board» del Dashboard.
- **Recordatorio de carga del WIP:** dentro del turno, un aviso temporal si tu último WIP tiene más de 60 min. Un administrador ve el cronómetro junto a la campana y cambia los minutos o lo apaga en Base de datos.
- **Avisos y vaciado:** un administrador avisa a todos de un vaciado con fecha (la campana brilla y pide respaldar) y después vacía lo viejo: deja el último corte WIP de cada usuario y todo el resumen de Yield.
- **Vaciar notificaciones** en el panel de la campana.
- **Comentarios** en el menú superior: feedback, recomendaciones y fallos, con hasta 3 imágenes o Excel de 2 MB.
- Sistema de diseño: `MultiSelect`, `Ampliable` y `useCuenta`.

### Cambiado
- Ícono del Dashboard: medidor.
- Animaciones: el avance de Hora por hora y el total del pastel cuentan hasta su valor, las filas entran escalonadas, los movimientos destellan y la rebanada señalada se ensancha (sin animación con «reducir movimiento»).
- Hora por hora, el Dashboard y WIP · piezas siguen la serie de un solo dueño: con acceso compartido o como administrador, no mezclan los cortes de dos cuentas.

### Seguridad
- Los respaldos de Yield solo los ve y restaura quien los hizo (o un administrador), y solo se respalda una carga que se puede ver.
- Tope de comentarios por cuenta: 20 al día y 30 MB de adjuntos. Los adjuntos se revisan por sus primeros bytes y se sirven aislados (las imágenes se ven; lo demás se descarga).

## [0.60.0] — 2026-11-30

### Agregado
- **HxH (hora por hora con movimientos):** tabla `wip_hxh`. Al guardar un WIP, el servidor compara con el corte anterior y guarda solo los seriales que cambiaron de estación, entraron o salieron. Con los dos WIP total del 30/11: 825 filas en lugar de 23 mil. Ver [HxH.md](HxH.md).
- **Gráficos del WIP como módulo propio** (`/wip/graficos`, en el menú): las mismas dimensiones y filtros, ahora con un **pastel** (las 5 mayores y «Otros»). Un carrusel cambia solo entre barras, pastel y datos, con un anillo contador y pausa.
- **Datos antiguos y desfasados:** un WIP más viejo que el último corte guardado se marca como datos antiguos (Carga, WIP · piezas y un botón en el Dashboard); en Hora por hora, los cortes cargados fuera de orden quedan ocultos y se muestran solo si se confirma, con ⚠ y aviso.
- **Reparación y hold aparte** en WIP · piezas y en el Dashboard: un selector «En línea / Reparación y hold» las saca de la lista normal.
- Sistema de diseño (v49): `PieChart` y `ChartCarousel` con `auto` (anillo contador, pausa, se detiene con el puntero o el foco y empieza en pausa con «reducir movimiento»).

### Cambiado
- **Hora por hora:** por turno (T1 07:00–15:00, T2 15:00–22:30) o 8, 12 o 24 h. Ahora es un listado por etapa → board (grupos plegables) → estación, con dos vistas: avance entre cortes y llegadas. Arriba, solo el último corte y el avance total de la ventana. «Quitar filtros» regresa todo.
- **Menos datos en la base:** las piezas con serial se guardan solo del último corte; las de los anteriores se vacían (su resumen se queda).
- Tope por corte: 50,000 piezas entre en proceso y terminadas, y 12 MB por carga en `/api/wip/cortes`. Un WIP total ya traía 23,700.
- El Dashboard ya no trae los gráficos; tiene un botón a «Gráficos».

## [0.59.0] — 2026-11-28

### Agregado
- **Dos rutas nuevas, validadas desde las capturas del MES:**
  - **ICT** (SMT largo, 2 imágenes): 25 estaciones, 21 reparaciones, 7 retornos y 3 saltos.
  - **CHK_PALT** (empaque, 2 imágenes): 20 estaciones, 17 reparaciones, 5 retornos y 4 saltos.
  - Junto con KANBAN_IN y VI, están las 8 capturas. El servidor las siembra si faltan.
  - Lo que cruza de una imagen a otra se agregó revisando las capturas: los 3 retornos de PRESS_FIT y el salto PACK_CTN_WEIGHT → PACK_PALT.

### Cambiado
- **Validar ruta con varias rutas nuevas a la vez.** Las imágenes se emparejan por su **firma de borde**: lo que cruza el borde derecho de una (arcos azules y líneas verdes) es lo que entra por el izquierdo de la otra. Así, 14 → 13 y 16 → 15 no se cruzan aunque se suban en otro orden.
- **Varios arcos entre dos imágenes** (de PACK_CTN_WEIGHT y OOBA a FAI y PACK_PALT) se emparejan en orden, con una nota para revisarlos. Si cruzan retornos, una nota dice cuántos hay que agregar a mano.
- **Lectura de nombres:**
  - de las dos lecturas de cada caja gana la que es una estación conocida;
  - una lectura segura solo se corrige por confusiones típicas del OCR (8/B, 0/O, 1/I, 5/S);
  - nunca se corrige a un nombre que ya salió en la misma imagen (PACKING_VI no se vuelve PACKING_AVI);
  - un nombre corto dudoso se ajusta a 1 letra con contexto (VI1, VI2).

## [0.58.0] — 2026-11-28

### Cambiado
- **«Validar ruta» en lugar de «cargar ruta»** (Base de datos → Rutas de flujo · WIP). Se suben las capturas del MES de una o varias rutas; cada una se lee y se compara con las guardadas:
  - **Coincide:** las imágenes son de una ruta guardada y no cambia nada. Lo que la ruta tiene y no se ve (una línea que cruza de una imagen a otra) va como nota.
  - **Cambia:** lista cada diferencia (estación nueva o que falta, orden, reparación, retorno o salto nuevo) y permite actualizarla. Se conservan los retornos y saltos guardados que la imagen no muestra.
  - **Nueva:** se agrega con el nombre de su última estación antes de STOCKIN.
  - Varias imágenes de la misma ruta se juntan (también dos capturas de la ruta nueva).
- **Las rutas se llaman por su última estación:** «KANBAN_IN» (antes «Final Assy · SA029400») y «VI» (SMT, nueva: 14 estaciones, 12 reparaciones y 4 saltos). El servidor renombra la guardada y siembra las que falten.
- **Ruta en el Dashboard:**
  - Arriba de cada ruta, **«Dónde se acumula»**: las 3 paradas con más piezas, a la vista aunque la ruta no quepa. Un clic lleva a su columna y abre sus seriales.
  - Las estaciones vacías ya no muestran «0».

### Agregado
- **El OCR detecta los saltos** (arcos azul marino), también uno que sale por el borde de una imagen y entra por la siguiente (FATP_VI → KANBAN_IN).
  - Cuando un nombre mal leído empata entre dos estaciones (AOI1_T y AOI2_T), gana la que sigue a la anterior en la estructura o en una ruta.
  - Una lectura segura que no está en ninguna se queda como estación nueva.

### Corregido
- **OCR con capturas en JPG:** los pedazos de una caja que el ruido parte ya no cuentan como reparaciones, y los extremos de un arco se toman en su punta.
- **Menos peticiones:** la estructura y las rutas se piden una vez por sesión (las rutas se vuelven a pedir al guardar), y Hora por hora usa el listado de cortes que ya pidió el Dashboard.
- **Revisión de código:**
  - «Editar antes de guardar» en una ruta que cambia abre esa ruta y se puede guardar.
  - Una ruta nueva en dos capturas se junta en una sola.
  - De dos capturas iguales vale la que tuvo menos nombres dudosos.
  - Las rutas se vuelven a pedir cada 10 minutos, así llegan las que agregue otro administrador.
  - El ícono dentro de «Dónde se acumula» es decorativo para el lector de pantalla.
  - Segunda revisión (PR 40):
    - una ruta nueva en 3 o más imágenes se encadena completa, y dos rutas nuevas no se cruzan;
    - «Editar antes de guardar» en una ruta nueva no reemplaza otra con el mismo nombre;
    - una lectura segura a 1 letra de una estación conocida («SPI_8») se corrige a esa estación.


## [0.57.0] — 2026-11-28

### Cambiado
- **La estructura de flujo vive en la base y no se vuelve a cargar.**
  - El servidor la siembra al arrancar si la base no la tiene (yield W48: 81 estaciones, 6 etapas), también en Render.
  - Cada WIP se ubica con ella al cargarlo.
  - Base de datos solo la muestra.
- **Las rutas son generales (para todos los modelos) y viven en la base.**
  - El servidor siembra la de SA029400 («Final Assy · SA029400»).
  - El Dashboard dibuja **todas** las rutas, **siempre completas**: los filtros cambian los conteos, no las estaciones.
  - El árbol también muestra todo el flujo aunque haya filtros.
- **Árbol del flujo rediseñado** («Dónde están · por etapa y board»):
  - cada etapa es un tronco con su total y cuántas estaciones tienen piezas;
  - cada board, una rama con su conteo;
  - cada estación, un chip con el ícono de semáforo que se acomoda a lo ancho.
  - Se acaban la columna estirada y el scroll de lado.
- Las bandas de etapa y board de una ruta ya no alternan con «Sin etapa»: una estación fuera de la estructura toma la de su vecina.

### Agregado
- **Nueva ruta desde la imagen del MES** (Base de datos → Rutas de flujo · WIP). Se sube la captura del diagrama (varias, en orden, si no cabe en una) y se lee en el navegador, sin mandarla a ningún lado.
  - Cada caja de estación se lee con OCR. Lo que no coincide con una estación conocida (de la estructura o de las rutas) se ajusta a la más parecida.
  - Las reparaciones (fila de abajo) van con su estación.
  - Las líneas verdes diagonales se vuelven retornos.
  - Con el diagrama de SA029400 lee las 21 estaciones, las 18 reparaciones y 6 de los 7 retornos. El que cruza de una imagen a otra y los saltos se agregan a mano en el texto antes de guardar.
  - Las rutas también se pueden renombrar y quitar.

## [0.56.0] — 2026-11-27

### Agregado
- **Sistema de diseño, versión 44:**
  - `RouteMap` nuevo, con README, tipos y vista previa en claro y oscuro.
  - `KpiTile` acepta `onClick` (abre sus unidades) y `deltaLabel` (contra qué compara).
  - El README del sistema describe la línea de tiempo nueva y la hora por hora.
- **WIP · Hora por hora** (`/wip/horas`, en el riel de consulta):
  - Por estación, en el orden del flujo (etapa → board → ruta), cuántas piezas llegaron en cada una de las últimas 8, 12 o 24 horas y **siguen ahí**, con «Antes» y el total.
  - La intensidad de la celda es neutra: es cuántas llegaron, no cuánto esperan.
  - Un clic abre sus seriales.
  - Arriba, el total en proceso de los cortes guardados en cada hora y su cambio. Al pie, el total de llegadas por hora.
  - Tiene los mismos filtros que el Dashboard.

### Corregido (revisión de código de la fase 2)
- **La ruta ya no rompe el Dashboard** cuando una pieza regresa de la reparación de una estación que la ruta no tiene. Los holds (`HOLD-X`) cuentan como su estación; un anterior desconocido no dibuja líneas fuera del mapa.
- **Un WIP con muchas terminadas se sigue guardando:** si en proceso más terminadas pasan de 25,000, el corte se guarda sin la lista de terminadas.
- **Hora por hora** ya no repite las piezas de una estación que está en dos boards: cada fila cuenta solo las suyas. La fila de cortes muestra el total de cada uno sin compararlos, porque uno puede ser de una sola orden.
- **Paneles con unidades:** el lector de pantalla lee el valor y el cambio, más «Ver unidades».
- **Borrar una ruta** valida el modelo como al guardarla.
- **Sistema de diseño, versión 45:** `KpiTile` accesible.

## [0.55.0] — 2026-11-27

### Cambiado
- **WIP · la línea de tiempo es más simple y se puede tocar:**
  - Una fila por estación y una columna por rango de tiempo en la estación (< 2 h, 2–8 h, 8–20 h, 20–48 h, 2–4 d, 4–7 d, 1–2 sem y > 2 sem).
  - En cada celda, el **ícono de semáforo con su conteo**; un clic abre esos seriales.
  - El color del encabezado marca la zona del semáforo.
  - Antes eran burbujas sin número que no se podían tocar.
- **WIP · las estaciones se agrupan por Process Stage · Board** (como el Dashboard) en la línea de tiempo y en la tabla, con la estructura de flujo. Sin ella, siguen por sección del MES.
- La animación de entrada dura como máximo 0.25 s y respeta «reducir movimiento».

## [0.54.0] — 2026-11-27

### Agregado
- **Ruta del modelo en el Dashboard** («Dónde están · por etapa»), debajo de las columnas por etapa. Aparece al elegir un modelo o con un WIP de una sola orden, y es como el diagrama de ruta del MES:
  - arriba, las bandas de **Process Stage** y **Board**;
  - la **línea principal** de estaciones en orden, con el ícono de semáforo y el conteo;
  - debajo, la **reparación (R_)** de cada estación;
  - los **retornos** de una reparación a otra estación (punteados) y los **saltos** de la línea (arco), por ejemplo FATP_VI → KANBAN_IN.
  - Un clic en una estación o reparación abre sus seriales; los holds (HOLD-X) cuentan en su estación.
- **La ruta se arma sola** con tres fuentes:
  1. la ruta guardada (o la base de SA029400, tomada del diagrama del MES);
  2. las estaciones de la estructura de yield en su orden;
  3. lo que enseña el WIP (`GROUP_NAME` → `WIP_GROUP`): estaciones nuevas, reparaciones, retornos y saltos.
- **Base de datos → Rutas por modelo:** un administrador ve y edita la ruta de cada modelo como texto, con vista previa. Por ejemplo, `FT R` (estación con reparación), `R_FT > J_TAG` (retorno) y `FATP_VI > KANBAN_IN` (salto). La guarda para todos o quita la guardada.
- **Sistema de diseño:** componente `RouteMap`.
- **Base de datos:** tabla `wip_rutas` y `GET/POST /api/wip/rutas` (solo un administrador cambia).

## [0.53.0] — 2026-11-27

### Agregado
- **Paneles con sus unidades:** al tocar un panel se abre la lista de sus piezas.
  - **Dashboard:** En proceso, Bloqueadas, Urgentes y Terminadas en el corte.
  - **WIP:** En proceso, En línea, Hold, Reparación y bonpile, Bloqueadas, Urgentes y **Terminadas** (panel nuevo).
  - **Yield** (Inicio y Estaciones): FPY abre las primeras fallas con serial del FirstFail y NDF abre las NDF. Se respeta el modelo y el periodo elegidos. Sin FirstFail cargado, los paneles siguen siendo números y un aviso dice qué cargar.
- **El corte del WIP guarda también las terminadas (STOCKIN),** para abrirlas desde el Dashboard sin el archivo. Los cortes anteriores muestran solo el número.

### Cambiado
- Una ventana de unidades dibuja hasta 2,000 filas (las de más tiempo). Si hay más, un aviso pide usar los filtros.

## [0.52.0] — 2026-11-27

### Agregado
- **Filtros por etapa (Process Stage), board, modelo, orden y estación** en el Dashboard y en WIP · piezas.
  - Etapa y board salen de la estructura de flujo (yield W48), con la misma regla que el Dashboard: reparaciones y holds van con su estación, y una estación fuera del reporte va al board de su modelo.
  - Los filtros van en cascada: cada lista solo ofrece lo que queda con los anteriores.

### Corregido
- **El cambio de «En proceso» compara lo comparable:**
  - Usa el corte anterior con los mismos filtros y solo los modelos del corte actual. Antes, un WIP de una sola orden se comparaba con el general (por ejemplo, «▼ 1,968»).
  - Dice contra qué corte compara.
  - Con un filtro de orden no se muestra, porque el resumen guardado es por estación × modelo.
- **Verificado:** el Dashboard abre un WIP de una sola orden (`wip_unico.xlsx`: 97 piezas, SA029400). El filtro Estación = KANBAN_IN da 30.

## [0.51.0] — 2026-11-27

### Cambiado
- **Versiones al día:**
  - React 19 (`react`, `react-dom` y sus tipos);
  - Vite 8 con `@vitejs/plugin-react` 6;
  - TypeScript 7;
  - three 0.187;
  - motion 14.14;
  - parches de `@react-pdf/renderer`, `react-router-dom`, `read-excel-file`, `papaparse` y `html-to-image`.
  El build pasa más rápido (de ~6 s a ~0.7 s).
- **La app carga más rápido:**
  - El servidor manda los archivos de la app comprimidos con Brotli: el paquete principal pasa de 360 kB a 100 kB por la red.
  - Los archivos de `assets/` (llevan su hash en el nombre) se guardan en el navegador un año; `index.html` se revisa siempre.
  - Las respuestas grandes de la API (el detalle de un corte, el resumen de Yield) van con gzip.

### Documentación
- **`BASE_DE_DATOS.md`:** cómo crear la base en PostgreSQL desde cero. Cubre:
  - las variables de entorno y la cuenta principal con su MFA;
  - las 11 tablas;
  - Render con Neon o un PostgreSQL propio;
  - respaldos, el entorno limpio, las comprobaciones y los problemas comunes.
- **`WIP2.md`:** el plan de la fase 2 de WIP (ruta por modelo, filtros por etapa y board, paneles con unidades, flujo por estación nuevo y hora por hora).

## [0.50.0] — 2026-11-27

### Agregado
- **Novedades:** una campana en la barra superior.
  - Tiene un punto cuando hay una versión que todavía no has visto.
  - Al abrirla, muestra las últimas 8 versiones con sus cambios y marca «Nuevo» lo que llegó desde tu última visita.
  - Sale del mismo `CHANGELOG.md`: no hay otra lista que mantener.
  - El panel se carga solo al abrirlo; la carga inicial casi no cambia (+0.9 kB).
  - La versión que ya viste se guarda en este navegador.
- **Correcciones de la revisión de código del PR 36:**
  - El Dashboard y el Historial usan el corte más reciente **por hora del corte**, no por hora de subida. Antes, subir un WIP viejo lo mostraba como el último.
  - El Dashboard ya no se queda en «Cargando» si falla leer el corte: muestra el WIP del equipo o dice que no se pudo leer.
  - El Histórico pide cada corte una sola vez y avisa si no lo pudo leer.
  - Historial e Histórico ya no descargan los seriales del corte (`?detalle=1` solo para el Dashboard).
  - El corte acepta hasta 25,000 piezas, lo que cabe en los 5 MB, con un mensaje claro si son más.
  - La campana compara versiones: volver a una versión anterior ya no sale como «nueva».
- **Cierre de WIP (W7):** el sistema de diseño (versión 43) documenta dónde se usa `UnitIcon`, el patrón «ventana de seriales» y cómo `FlowMap` ubica las piezas. `WIP.md` marca W1–W7 como terminados y deja los pendientes.

## [0.49.0] — 2026-11-27

### Cambiado
- **WIP · piezas (W6):** la barra de colores del tiempo en la estación ahora son **íconos de producto** con su conteo: verde (< 2 h), ámbar (< 20 h) y rojo (≥ 20 h). El rojo late si hay urgentes.
  - **Cada ícono abre la ventana con los seriales** de ese nivel en esa estación.
  - El tiempo de cada pieza y la leyenda también usan el ícono, en lugar del punto de color.
  - El reporte HTML de Descargas lleva los mismos íconos.
- La ventana de seriales es una sola para el Dashboard y para la vista pieza por pieza.

### Quitado
- Los puntos de color, la barra de tiempo y sus animaciones de CSS.

## [0.48.0] — 2026-11-27

### Agregado
- **Histórico de WIP (W5)**, una vista nueva en el riel derecho:
  - **Tendencia por turno o por semana:** usa el último corte de cada uno y muestra las piezas en proceso (barras) y las bloqueadas (línea).
  - **Filtro de turno:** Ambos, T1 (07:00–15:00) y T2 (15:00–22:30). El botón de **22:30–07:00** se ve pero está inactivo (pendiente), y esos cortes no entran en la tendencia por turno.
  - **Comparativa de dos cortes:** eliges «Antes» y «Después» y ves el total, el cambio y una tabla por estación con el cambio y las bloqueadas.
- `GET /api/wip/cortes` también trae las **bloqueadas** de cada corte.
- `tendencia()` y `cambioPorEstacion()`, con prueba.

## [0.47.0] — 2026-11-27

### Agregado
- **Gráficos en el Dashboard de WIP (W4)**, con un selector «Por»:
  - **Pareto** por estación, modelo, orden y última estación registrada.
  - **Barras** por rango de tiempo en la estación (de «< 2 h» a «> 2 sem»).
  - **Los 20 seriales** con más tiempo en su estación.
  - Al lado va una tabla con piezas, % y «Ver». Un clic en una barra o en «Ver» abre los seriales de ese grupo.
  - «Última estación» usa la columna `GROUP_NAME`, que solo trae el reporte WIP por orden; con el reporte general se muestra un aviso.
- `agrupar()`, con prueba.

## [0.46.0] — 2026-11-27

### Agregado
- **Dashboard de WIP (W3).** Es la vista de entrada del área: al elegir WIP abre aquí.
  - Usa el **último corte guardado** en la base; sin base, el WIP cargado en el equipo.
  - **Encabezado:** fecha y hora del corte, turno (T1, T2 o pendiente), semana, hace cuánto y archivo.
  - **KPIs:** en proceso (con el cambio contra el corte anterior), bloqueadas, urgentes, tiempo promedio y terminadas.
  - **Semáforo de tiempo en la estación:** barra e íconos de producto (< 2 h, 2–20 h, 20–100 h y > 100 h urgente, que late). **Al tocar uno se abre la lista de sus seriales**, con el tiempo, la estación, el estado, el modelo y la orden.
  - **Flujo por etapa** (`FlowMap`): Process Stage → Board → estaciones en el orden de la ruta, cada una con su ícono y su conteo. Tocar una estación abre sus seriales.
  - **Filtro por modelo.**
- **Sistema de diseño (versión 42):** componentes nuevos `UnitIcon` y `FlowMap`, con README, tipos y vista previa.

### Cambiado
- **La página WIP pieza por pieza** pasa a `/wip/piezas` («WIP · piezas» en el riel).
- **Ubicación en el flujo:**
  - Las reparaciones y holds (`R_…`, `HOLD-…`) van junto a su estación.
  - Las estaciones que el reporte de yield no trae van al board de su modelo.
- **Los colores del tiempo en la estación** ya se ven también fuera de la página WIP (en el Dashboard y sus ventanas).
- **`MEJORAS.md`** tiene las mejoras de 0.43 a 0.46.

## [0.45.0] — 2026-11-27

### Agregado
- **El corte del WIP guarda sus piezas en proceso (W2):**
  - Guarda serial, modelo, orden, estación, estación anterior, llegada, horas y si está bloqueada.
  - Así el Dashboard, la ventana de seriales y los gráficos funcionan con el último corte guardado, sin el archivo.
  - Con el WIP real de 2,065 piezas ocupa 51 KB.
  - Los cortes anteriores quedan con la lista vacía.
- `turno()` (T1 07:00–15:00, T2 15:00–22:30, pendiente de 22:30 a 07:00) y `semana()` (ISO) de cada corte, con prueba.
- El servidor valida las piezas del corte (hasta 30,000), con prueba. `npm run check` revisa la columna `detalle`.

### Cambiado
- `ML.md` (carga inteligente) queda como **pendiente**. No había entrado a `main` porque el PR 35 se fusionó antes de ese commit; se recuperó aquí.

## [0.44.0] — 2026-11-27

### Agregado
- **Estructura de flujo del WIP (W1):** se carga el reporte de yield de producción en **Base de datos → Estructura de flujo · WIP**.
  - Solo se usan las columnas Process Stage, Board Name, Model y Station.
  - El encabezado no tiene que estar en el primer renglón, y una celda vacía hereda la de arriba, como en el Excel.
  - Queda en la base para todos y se ve agrupada por etapa y board.
  - Solo un administrador la cambia.
- `readFlujo()` y `ubicar()` (dónde va cada estación del WIP: por modelo + estación, o solo por estación), con prueba.
- Tabla `wip_flujo`, `GET/POST /api/wip/flujo` con validación y prueba, y `npm run check` la revisa.
- Base de datos también lista las tablas `pallet_items`, `wip_cortes` y `wip_flujo`, con sus filas y su espacio.

## [0.43.0] — 2026-11-26

### Agregado
- **Historial de WIP en la base:**
  - Cada WIP que se carga guarda su **corte** con un resumen por estación × modelo: piezas en proceso, bloqueadas y horas promedio y máxima. **No guarda seriales.**
  - El mismo archivo con el mismo corte no se duplica.
  - Si no hay conexión, el WIP se sigue usando en el equipo, con aviso.
- **Página Historial de WIP:**
  - Muestra los cortes por día, con las piezas en proceso, el **cambio contra el corte anterior**, las terminadas, el archivo y quién lo subió.
  - **Ver** abre el resumen por estación × modelo.
  - Ya no dice «se activa al conectar la base de datos».
- Tabla `wip_cortes` y `GET/POST /api/wip/cortes`, con validación y prueba. `npm run check` revisa la tabla.

## [0.42.0] — 2026-11-26

### Cambiado
- **Etiquetas muestra todos los DN**, no solo los completos.
  - Los que faltan se ven como **vista previa**: sus etiquetas llevan el sello MUESTRA, dicen qué les falta y se pueden **editar**.
  - El PDF sigue saliendo solo cuando el DN está completo y con sus datos llenos.
  - El item ampliado tiene el enlace «Vista previa de etiqueta».
- **Una sola regla para «lista para imprimir»** (`paraImprimir`): pallets completos o liberados y datos llenos. La usan la lista de Etiquetas, la página y el enlace del item; antes la lista decía «completo» y la página «vista previa».
- **El sello MUESTRA va arriba del QR,** sin taparlo, para poder escanear la vista previa. El sistema de diseño se actualizó a la versión 41.

## [0.41.0] — 2026-11-26

### Agregado
- **PISO vs SISTEMA (T2)** en la Tabla de Pallets:
  - Cada renglón escaneado dice al instante si **cuadra**, si la pieza está **movida** (en otro pallet o DN, y cuál), si el **carton** es otro, si **sobra** o si está **repetida**.
  - Hay un resumen con los conteos y las vistas **Diferencias** (con «Ir» al renglón) y **Faltan en piso**.
  - Busca por el serial MT… o por el SN, entre todos los DN.

### Corregido
- La 0.40 (Tabla de Pallets, liberar pallet y edición de piezas) no había entrado a `main`: el PR 31 se fusionó antes de que llegara ese commit. Se recuperó aquí.

## [0.40.0] — 2026-11-26

### Agregado
- **Tabla de Pallets (T1)** (botón en el riel de Pallets):
  - Muestra la tabla de piso por DN: un bloque por pallet con 9 renglones, File (sistema) junto a Physical y Carton ID (piso), y el Pallet ID de piso en el encabezado.
  - **Captura:** escáner o teclado (Enter avanza), pegar columnas desde Excel, cargar xlsx o CSV, y exportar CSV.
  - Se guarda en la base dentro de cada item, y otro equipo ve la misma tabla.
- **Liberar pallet:** permite que un pallet (por ejemplo, el último de la DN) vaya con menos de 9 piezas.
- **Edición de piezas:**
  - Cada pieza se puede editar: SN, Carton ID, Pallet ID y **DN**. Cambiar el DN mueve la pieza, y si el DN no existe, se crea.
  - Cada pallet se puede **renombrar**.
- El servidor valida `liberados` y `piso`, con prueba.

## [0.39.0] — 2026-11-26

### Cambiado
- **Pallets por grupos de 9 (G1):** la regla pasa de «9 piezas por DN» a **9 por pallet**, como en la hoja de piso (una DN de 154 = 17 pallets de 9 + 1 de 1).
  - El item ampliado muestra sus piezas **en bloques por Pallet ID**, cada uno con su avance (x / 9) y su estado: Completo, n de 9, «N de más» o «Sin Pallet ID».
  - **Un DN está listo para etiqueta** cuando todas sus piezas tienen carton y Pallet ID y ningún pallet pasa de 9. Etiquetas da una por pallet.
  - Las tarjetas de Pallets muestran piezas con pallet (x / total), cuántos pallets y cuántos están completos.
  - La marca dice qué falta: «N sin pallet o carton» o «Pallet con más de 9».
  - Al cargar el SFC se informa cuántos pallets hay y cuáles tienen más de 9.
- **Regla confirmada: un DN tiene varios Pallet ID y cada pallet lleva 9 seriales y 9 cartons distintos.**
  - Un pallet con menos de 9, con más de 9, sin carton o con un carton repetido queda «por completar».
  - El DN pasa a Etiquetas solo con todos sus pallets completos.
- **Conexión con WIP** también lista los pallets por completar («PALFX…: faltan 2», «1 de más», «carton repetido»).

### Corregido (revisión de código)
- El escáner tomaba «N/A» como un Pallet ID o un carton real.
- La tarjeta decía «3 pallets · 2 de 9»; ahora dice «2/3 pallets completos».
- Un item sin piezas decía «Faltan datos».
- Las etiquetas usan la misma agrupación que el item (`grupos`).
- Conexión con WIP y Etiquetas no traían los items de la base en una sesión nueva u otro equipo; ahora sí.

## [0.38.0] — 2026-11-26

### Agregado
- **Etiqueta 4×6 in de Pallets:**
  - Hay una etiqueta por Pallet ID de cada DN completo, con vista previa en Etiquetas y **Descargar PDF** (una página por pallet).
  - Lleva Project y Model, el Pallet ID con su Code128, DN, Customer DN, PO, Customer PO, Sales Order, Shipped day, el Part number NVIDIA y el del SFC, Qty, Cartons, hazmat, COO y «Pallet i de N».
  - El QR lleva los datos y los seriales.
  - No lleva precios.
  - El PDF se descarga cuando el DN no tiene datos pendientes.
  - El código de barras y el QR se leen desde el PDF a 300 y 203 dpi.
- **Historial de Pallets:** los items de la base por día, con quién los creó y quién los editó al último. Antes la página decía «se activa al conectar la base de datos».

### Cambiado
- `PalletLabel` usa los datos del modelo nuevo y ya no tiene variantes; el sistema de diseño se actualizó a la versión 40.
- `GET /api/pallets/items` también trae quién editó cada item al último.

### Quitado
- `src/lib/pallets.ts` (el modelo anterior de tarimas) y sus llamadas a la API, que estaban en pausa.

## [0.37.0] — 2026-11-26

### Agregado
- **Conexión con WIP** (Pallets):
  - Muestra las piezas pendientes (sin Carton ID o Pallet ID) y los DN con piezas faltantes.
  - Cada pieza trae su estado en línea según el WIP cargado (en línea, hold, reparación, empaque o terminada), su estación y cuánto lleva ahí.
  - Una vigencia (hora, día, semana o mes) dice si el WIP está actualizado o desactualizado.
- **Etiquetas habilitada:**
  - Muestra los DN completos (9 piezas con serial, carton y Pallet ID) con los datos de su etiqueta, y tiene **Editar**.
  - El item completo tiene el enlace «Ver etiqueta».
  - La etiqueta 4×6 in se diseña después.
- **SN** (`SERIAL_NUMBER` del SFC) en cada pieza: es la llave para cruzar con el WIP.
- **El escáner (en pruebas) también toma el Pallet ID:** serial → carton → Pallet ID.
- `FALLOS.md`, para anotar los fallos de las pruebas.

### Cambiado
- **Una pieza cuenta como completa con serial, carton y Pallet ID** (antes bastaba el carton).
- Pallets ya no muestra el estado de WIP de cada pieza; ahora está en Conexión con WIP.
- Un DN con piezas de más dice «N de más».

### Quitado
- El constructor de etiquetas anterior y sus estilos (`.app-pal-*`).
- Descargas y Validación de Pallets ya no apuntan al flujo de tarimas: Descargas avisa que ahí irá el Shipping report CTO, y Validación lleva a Conexión con WIP.

### Corregido (revisión de código)
- **Sincronización:** al abrir Pallets se volvían a subir todos los items nunca editados, y la base anotaba como editor a quien solo los vio.
- **Etiquetas:** si al editar un DN quedaba incompleto, el diálogo saltaba a otro DN.
- **Al cerrar sesión** se perdían los items que no se habían podido subir; ahora se suben antes de salir.
- **Servidor:**
  - Un DN repetido en la misma petición daba 500; ahora da 400.
  - Quien creó el item lo pone el servidor; el navegador ya no puede cambiarlo.
- **Conexión con WIP:** un WIP sin fecha decía «Infinity días».

## [0.36.0] — 2026-11-26

### Agregado
- **Los items de Pallets se guardan en la base** (tabla `pallet_items`, un DN por fila):
  - Se guardan al cargar el SFC y al cerrar un item ampliado.
  - Otro equipo ve los mismos items, con lo escrito a mano.
  - Volver a cargar el SFC conserva lo escrito a mano aunque venga de otro equipo.
  - Sin conexión se trabaja en el equipo con aviso, y se sube al volver a abrir Pallets.
  - `GET/POST /api/pallets/items`, con validación y prueba.
  - `npm run check` revisa la tabla.
- **El Unit price no va a la base:** el servidor lo descarta y se queda en el navegador de quien lo escribió.

### Cambiado
- Los items se ordenan igual en todos los equipos: los más nuevos primero y luego por DN.

## [0.35.0] — 2026-11-25

### Cambiado
- **Pallets, nueva estructura** (plan en [PALLETS.md](PALLETS.md)):
  - **Carga → «Nuevo Pallet / Shipping Order»:** se carga el export de SFC y cada DN se vuelve un item. Un DN que ya existe se actualiza y conserva lo escrito a mano.
  - **Pallets** muestra los items en una cuadrícula de 5 × 3: DN, avance de piezas (9 por DN), Pallet IDs, quién lo creó y la fecha y hora. Tiene búsqueda (DN, PO, serial, carton, Pallet ID), un filtro (todos, incompletos, listos) y páginas.
  - **Ampliar un item:** muestra lo que llenó el SFC y los campos a mano (Sales Order, PN NVIDIA, Shipped day, Customer PO y DN de 8 dígitos). Los datos del modelo (Project, Model, Hazmat, COO, Unit price) se copian al siguiente item del mismo PN. El Total price se calcula.
  - **Piezas:** las faltantes se marcan en la tabla. El escáner (en pruebas) agrega un serial o corrige su carton.
  - **Etiquetas** pasa a otra opción, **en desarrollo** (la versión anterior).
- **Backend de Pallets en pausa** (`PALLETS_DB` en `src/lib/db.ts`): no se borran tablas ni endpoints. Los items viven en el navegador y se borran al cerrar sesión.

### Quitado
- Las páginas Tarimas e Historial de Pallets (dependían de la base). El listado de entregas y el CSV de tarimas ya no se cargan en Pallets.

## [0.34.0] — 2026-11-27

### Agregado
- **Pallets en la base de datos** (primer paso de la conexión):
  - Tablas `pallet_cargas` (cada listado de entregas, con fecha y hora de subida) y `pallet_tarimas` (Pallet # único en toda la base).
  - Endpoints `/api/pallets/cargas` y `/api/pallets/tarimas`, con validación y pruebas. Un Pallet # nuevo y repetido responde 409; renombrar una tarima a un Pallet # que ya existe también da 409 y se deshace todo.
  - `npm run check` revisa las tablas nuevas.
- **Carga:** cada listado de entregas se guarda solo en el histórico de la base.
- **Historial de Pallets:** los listados guardados, con «Usar este listado».
- **Página Tarimas** (botón en Pallets y en el riel): todas las tarimas por fecha y hora de subida, quién las subió, su estado y «Abrir». También las que solo están en este equipo.
- **Tarimas:** se guardan en la base y en el equipo; sin conexión, solo en el equipo, con aviso. Nueva columna «Creada» (fecha y hora).

### Cambiado
- **Pallets siempre muestra todas las casillas**, aunque no haya archivo cargado («Tarima en blanco»).
- **Ya no se carga el shipping report:** todo se llena desde el listado. Solo el DN y el NVIDIA DN se escriben a mano (marcados «a mano»); otra forma de cargarlos queda en desarrollo.
- La marca «del listado» es una etiqueta discreta, en lugar de un distintivo azul en cada campo.
- Sin Pallet # la etiqueta ya no muestra el aviso del código de barras.

## [0.33.0] — 2026-11-27

### Cambiado (optimización)
- **Carga inicial sin cambios de tamaño** (279.6 kB): `text()` vive en `tcqs.ts`. Si estuviera en `files.ts`, el arranque cargaría las librerías de Excel y CSV (unos 290 kB).
- **Una sola librería de QR:** el QR del MFA (Seguridad) usa `qrcode-generator`, la misma de las etiquetas, y se carga solo al configurarlo. Se desinstalan `qrcode` y `@types/qrcode`.
- **Helpers repetidos unificados:** `text()` (antes 3 copias) y el formato de enteros `num` (antes 4 copias).
- **Código muerto quitado:**
  - El menú anterior (`PipelineNav`, `STEPS`) y sus estilos; sigue disponible en el sistema de diseño.
  - Una variable sin usar en Yield.
  - Tres clases CSS sin uso y dos reglas que otra posterior anulaba.
- **`tsconfig`:** `noUnusedLocals` y `noUnusedParameters` activados. El build falla si queda una variable o un parámetro sin usar.

### Corregido
- La validación de Pallets ya no dice que el DN viene del listado (se escribe a mano).

## [0.32.0] — 2026-11-26

### Agregado
- **`npm run check`:** verificación de solo lectura.
  - **Base:** tablas, columnas, índice, filas, respaldos vencidos y cuentas, incluidos los administradores sin MFA.
  - **API** (opcional, con `--api <url>`): salud, 401 sin sesión, 405 y 415.
  - Se puede correr en el Shell de Render.
- El QR de la etiqueta lleva también el cliente, el destino y la nota de batería (CUST, DEST, BATT).

### Corregido
- Una tarima con seriales repetidos fuera del modo prueba ya no queda «Lista para imprimir».
- Al apagar el modo ×9, las piezas vuelven a la cantidad de la entrega.
- WIP general y por orden cargados juntos: las piezas del reporte por orden ya no salen con 0 h.
- Una tarima abierta con «Cargar QR» completa lo que falte desde el shipping report o el listado. Cliente y destino son obligatorios para imprimir.
- La medición escáner/teclado se reinicia al borrar lo escrito o al pegar.

## [0.31.0] — 2026-11-26

### Agregado
- **Pallets:**
  - El **FXNN DN** y el **NVIDIA DN** se escriben a mano. El DN del listado se ve como guía dentro del campo. El NVIDIA DN va en la etiqueta, el QR, el CSV y el PDF; el T/O pasa a la variante «Más texto».
  - **Uno o varios archivos** en Carga para el listado de entregas y el WIP. Se unen por nombre de columna y una entrega repetida queda una sola vez.
  - **QR:** «Descargar QR (PNG)» y «Cargar QR», que lee la imagen de una etiqueta (jsQR) y abre esa tarima.
  - **Escáner:** cada lectura dice si vino del escáner (con los ms por carácter) o del teclado. Si escaneas el QR de una etiqueta en el campo de seriales, avisa.
  - **Modo prueba ×9:** cada lectura entra 9 veces y la etiqueta sale marcada **PRUEBA**, también impresa. El QR lleva `TEST:1`.
- Endpoints de la API revisados con una prueba de humo (20 casos: sin sesión, login con MFA, cada endpoint con sesión, salir).

### Corregido
- Guardar una tarima con un Pallet # repetido ya no reemplaza a la otra.
- El CSV de tarimas escribe los números largos como `="…"`: Excel ya no los convierte en 6.20610E+13.
- Las descargas de Pallets solo imprimen las etiquetas completas.
- El Internal Ref sugerido continúa la numeración del shipping report.
- El Pallet # repetido se detecta aunque traiga espacios.

## [0.30.0] — 2026-11-25

### Agregado
- **Áreas: WIP, YIELD y PALLETS.**
  - El inicio (`/`) es un **menú giratorio** (`AreaWheel`): tarjetas en carrusel 3D que se manejan con ← →, clic o Enter, y recuerda la última área.
  - En la barra superior, un botón con el área actual regresa al menú.
  - Cada área tiene sus rieles, su **Carga** (solo sus archivos), su **Validación**, su **Historial** y sus **Descargas**, en rutas `/área/…`.
  - Las direcciones anteriores (`/carga`, `/graficos`…) redirigen a YIELD.
- **Validación de Pallets:** entregas leídas, tarimas del shipping report y filas sin Pallet #, y tarimas del equipo.
- **Descargas de Pallets:** CSV de tarimas y todas sus etiquetas en un PDF, una por página.
- Código separado por carpeta: `src/areas/{yield,wip,pallets}`. Las áreas se definen en `src/areas.ts` y las poses del menú en `src/lib/wheel.ts`, con pruebas.

### Pendiente
- Historial de WIP y Pallets: se activa con la base de datos.
- Permisos por área: por ahora todos los usuarios ven las tres.

## [0.29.0] — 2026-11-25

### Agregado
- **Pallets · fase B (funcional):** se cargan en Carga el **listado de entregas** (SAP), el **shipping report** (FINISH GOOD) y un **CSV de tarimas**.
  - Al elegir una entrega, la tarima se llena con el DN, SO, T/O, PO, modelo, piezas, cliente, destino y pesos.
  - Del shipping report salen el HTS, COO, batería, medidas, Incoterm y Carrier de ese número de parte. Se propone el siguiente Internal Ref (FGNS-AAAAMMDD-NNN).
- **Validaciones:**
  - Campos obligatorios.
  - El peso neto no puede ser mayor que el bruto.
  - Formato del Pallet # (PALFX…) y que no esté repetido en las tarimas del equipo ni en el shipping report.
  - Seriales = piezas.
  - Cruce con el WIP como aviso: seriales que siguen en línea o que no aparecen en el WIP. Terminadas y empaque (FG, PACK) cuentan como listas.
- **Etiqueta con códigos reales:**
  - QR (nivel M) con todos los datos y los seriales.
  - Code128 propio con el Pallet #.
  - **PDF de 4×6 in** (288×432 pt). Ambos códigos se leen desde el PDF a 203 dpi.
- **Tarimas guardadas en este equipo** con su estado (guardada, impresa y fecha). Se pueden reimprimir y editar, también las que vienen del shipping report. **Exportar tarimas (CSV)** da un archivo limpio y editable que se vuelve a cargar en Carga.
- Dependencia `qrcode-generator` 2.0.4 (MIT, sin dependencias).

### Corregido
- Las secciones de la tarima ya no se cierran solas al llenar sus campos obligatorios.

## [0.28.0] — 2026-11-24

### Agregado
- **Pallets · fase A (diseño, datos de ejemplo):** página nueva en el riel izquierdo. Tiene tres columnas:
  - Entregas del listado, con buscador.
  - La tarima por áreas del shipping report (Shipping, Fulfillment, ITC), con avance y campos «del listado» llenos de antemano.
  - Vista previa de la etiqueta en vivo.
- Estados de la tarima: incompleta, lista para imprimir e impresa. Validación de pesos (el neto no puede ser mayor que el bruto) y de seriales (deben cuadrar con las piezas).
- **Etiqueta 4×6 in** (`PalletLabel`): blanco y negro para impresora térmica, con dos variantes (QR grande o más texto). Al imprimir sale una sola hoja de 4×6 in exactas. El QR y el Code128 son de muestra; los reales entran en la fase B.
- **`SerialInput`:** captura con escáner o teclado (Enter o pegar varios), contador contra las piezas, el duplicado no entra y tiembla.

## [0.27.0] — 2026-11-23

### Agregado
- **WIP por orden:** se lee también el reporte del MES de una sola orden (sin HOUR). Las horas en la estación se cuentan hasta la **hora de carga** del archivo y se muestran el corte y el **último movimiento**. Con GROUP_NAME → WIP_GROUP se deduce la ruta: las estaciones se ordenan ruta por ruta (subensambles primero) en la tabla, la línea de tiempo y los reportes.
- **Línea de tiempo del WIP** (Motion, solo en la página WIP): una fila por estación en el orden del flujo; cada punto junta las piezas con un tiempo parecido en la estación (escala logarítmica, de minutos a meses), con zonas verde/naranja/roja y las urgentes latiendo. Botón «Mostrar/Ocultar línea de tiempo»; clic en una estación abre sus piezas. Respeta «reducir movimiento».
- **Vista por orden** en WIP (en proceso por estado, terminadas, la más antigua; «Ver flujo» filtra esa orden) y «Quitar filtros».
- **Descargas** (riel derecho): Yield en HTML y PDF (antes en la página Yield) y **WIP en HTML y PDF**: resumen y semáforo, flujo por estación, urgentes y bloqueadas, y por orden.
- **Validación del WIP** aparte del TCQS: filas repetidas e inválidas, formato, hasta qué hora se cuenta el tiempo. «Validar datos» se activa con el TCQS o con el WIP.
- Dependencia `motion` 14.10.1 (≈ 50 kB comprimidos, solo en la página WIP).

### Corregido
- Las correcciones de la revisión de 0.26 (horas con coma decimal, horas de Excel al segundo, filtros que se reinician, sección por mayoría, TARGET_QTY opcional) y la carga de páginas al visitarlas llegaron después del merge del PR #20; quedan en esta versión.

## [0.26.0] — 2026-11-19

### Agregado
- **WIP** (riel izquierdo, paso 4): se carga el reporte WIP del MES por pieza (`wip_total.xlsx`). Se quitan las filas repetidas del MES y se cuentan solo las piezas en proceso: las terminadas (STOCKIN) y las de empaque (FG, PACK_CTN, PACK_PALT) no se muestran. Filtros por modelo, orden, serial y por llegada a la estación (última hora, turno, día, semana).
- **Flujo por estación** agrupado por sección (SMT → … → SI): piezas, barra por tiempo en la estación (verde < 2 h, naranja < 20 h, rojo desde 20 h), la más antigua, FPY de la estación según el TCQS y avisos de hold, reparación, bonpile, bloqueadas (ERROR_FLAG) y **cuello de botella** (FPY bajo meta con 10 o más piezas). Las piezas de más de 100 h laten como urgentes. «Ver piezas» abre las piezas de esa estación, las más antiguas primero.
- Cruce con el TCQS: órdenes con piezas en proceso sin TCQS y órdenes del TCQS sin piezas en proceso.
- Tokens `--sem-ok`, `--sem-warn`, `--sem-bad` (semáforo, claro y oscuro).

- **App más ligera al abrir:** cada página se descarga al visitarla; la carga inicial bajó de 427 kB a 289 kB (141 → 97 kB comprimido).
- WIP: horas con coma decimal («20,5») en CSV; horas de Excel redondeadas al segundo (también en primeras fallas); los filtros se reinician al cargar otro archivo; la estación va en la sección de la mayoría de sus piezas; TARGET_QTY ya no se exige.
- Terminadas y empaque se cuentan con los mismos filtros de la página; la barra de tiempo se anuncia en lectores de pantalla; secciones nuevas del MES quedan juntas.

### Cambiado
- **Carga:** se quitan la tarjeta de modelos de Juliet y QM; la lista de modelos se actualiza solo en Base de datos («Actualizar modelos»).

## [0.25.0] — 2026-11-18

### Cambiado
- **Menú nuevo:** barra superior solo con Cuentas, Base de datos (administrador) y el perfil. A la izquierda un **riel** con el flujo (Carga, Validación, Yield, con ✓ en los pasos hechos); a la derecha otro con las consultas (Inicio, Gráficos, Comparativas, NDF, Historial). Cada riel muestra solo íconos (56 px) y se desliza a 216 px sobre el contenido al pasar el mouse o con el teclado; los dos son independientes y no se empujan. En móvil son dos franjas horizontales.
- **Gráficos:** una gráfica a la vez en un carrusel a la escala de la pantalla; «Ampliar» sigue abriendo datos y comentarios.
- **Nombres de las gráficas en vertical** (estaciones, códigos de error) cuando no caben derechos; al pasar por la gráfica se desenfocan y queda nítido el de la barra señalada. Aplica a Pareto y barras/líneas en todo el proyecto.
- Entrada suave de las secciones y tarjetas con relieve al pasar el mouse (CSS; respeta «reducir movimiento»).

### Agregado
- **Inicio por modelo:** selector «Modelo» que filtra el FPY, las tarjetas y el carrusel.

### Corregido
- El contador del carrusel («2 / 6») se partía en dos líneas en móvil.
- Revisión de código: el desenfoque solo actúa al señalar una barra y solo en nombres de categoría (los ejes de histograma y dispersión ya no se desenfocan); el ✓ de los pasos se anuncia como «hecho» en lectores de pantalla; sin enlaces de administración no queda un menú vacío; el título del eje X ya no se encima con los nombres verticales.

## [0.24.0] — 2026-11-18 · sistema de diseño v28

### Agregado
- **Tarjeta NDF** junto a las de yield (Yield, HTML y PDF): NDF y su % de las primeras fallas, sumado por estación igual que en la página NDF.
- **PDF · página 3 NDF:** resumen (NDF de las primeras fallas, % recuperado, SPY, barra NDF / real / pendiente), las 15 estaciones con más NDF, Pareto de los 10 códigos principales (% acumulado sobre todos) y los códigos del 80 % con descripción y testers principales. **Anexo** con los seriales de los códigos del 80 % (filas compactas). En la tabla de estaciones de la página 2, columna NDF. Tarjetas 4 por fila.
- **HTML · sección NDF nueva:** resumen con la barra de reparto junto a las estaciones (cuadro compacto) y la **estación con más NDF** de cada modelo con su Pareto de códigos, el 2do nivel y sus seriales en un desplegable. El archivo bajó de ~680 KB a ~510 KB.
- Sistema de diseño: **`SplitBar`** (reparto de un total) y **`Segmented`** (opciones excluyentes a la vista), usados en la página NDF y el HTML.

## [0.23.0] — 2026-11-18

### Cambiado
- **NDF con panel a la derecha:** las gráficas ocupan el ancho y apiladas (1er nivel, unidades del código elegido, 2do nivel). El panel fijo de la derecha reúne el resumen (NDF grande, % que se recupera, SPY y una barra NDF / real / pendiente), los filtros Modelo, Estación y Tester con «Quitar filtros», el selector del 2do nivel y el aviso de cuadre con el TCQS. En pantallas de menos de 1100 px el panel va arriba.
- **Lista de códigos guardada** en un desplegable («Todos los códigos (N)»): las gráficas ya muestran los principales; la lista queda para buscar uno y como acceso con teclado.
- 2do nivel por tester también limitado a 20 barras.

### Corregido
- Con códigos de ICT de cientos de letras, la tabla de códigos se ensanchaba y las demás columnas quedaban fuera de la vista. La celda del código se corta con «…» (completo al pasar el mouse).

## [0.22.0] — 2026-11-18

### Cambiado
- **NDF · gráficas primero:** el orden es filtros → KPIs → gráficas y códigos → estaciones. La lista de estaciones va en un contenedor compacto (320 px, desplazamiento propio con encabezado fijo).
- **Gráficas que se animan:** en NDF, cada cambio de modelo, estación, tester o vista vuelve a dibujar las barras (crecen) y la línea acumulada, como en el carrusel; con «reducir movimiento» no hay animación.
- **2do nivel con dos vistas:** «Testers de los códigos del 80 %» (como el Excel) y «Códigos de los testers del 80 %» (al revés: los testers que suman el 80 % de las fallas y qué códigos les salen). Clic en una barra abre sus unidades.
- Ancho máximo de las páginas: 1920 px (antes 1600) para monitores anchos; probado sin desplazamiento horizontal de 390 a 2560 px.

## [0.21.0] — 2026-11-18 · sistema de diseño v27

### Agregado
- **NDF interactivo:** clic en una barra del Pareto (o «Ver unidades» en la tabla) abre las unidades de ese código: serial, fecha, estación, tester, orden, modelo y estado (NDF, NDF probable con su %, real, pendiente). El tooltip trae la descripción del error y el NDF estimado; clic en un tester del 2do nivel filtra por ese tester.
- **Filtros desplegables:** Modelo, Estación y Tester (todos o uno). Cada filtro reinicia los de abajo. KPIs, tablas y Paretos siguen la selección.
- **NDF por modelo** (general o por separado).
- **HTML descargable · sección NDF** en cada modelo: estaciones, Pareto de códigos y, por código, sus seriales en un desplegable (funciona sin internet). Mismo periodo y modelo que el resto del reporte.

### Cambiado
- `ParetoChart`: `onPick`/`picked` (clic en barra), `limit` (solo las primeras N barras; el % acumulado sigue sobre el total) y `hint` en el tooltip. Las etiquetas del eje se cortan a 24 letras (también en `BarChart`): un código de ICT de cientos de letras hacía la gráfica de 14 000 px de alto.
- Pareto de códigos limitado a 20 barras (todas en la tabla).

### Corregido (revisión de código)
- SPY total de NDF sin las entradas de estaciones sin fallas (salía 1.3 % en vez de 1.1 %).
- El HTML clasificaba las fallas contra todo el rango y no contra el periodo del reporte.
- El archivo del TCQS se leía dos veces en NDF y Yield; el NDF estimado por código recorría todas las fallas una vez por código.
- Un resumen largo en el HTML ensanchaba la columna y con ella las gráficas (carrusel de 4 000 px).

## [0.20.0] — 2026-11-17

### Agregado
- **NDF** (menú): primeras fallas, NDF, reales y pendientes por estación con el método validado contra el Excel «Yield TE – NDF»: NDF = 2do pase del TCQS (falló y pasó al re-probar sin reparación), real = FAIL_QTY, pendiente = lo que falta re-probar. El Excel contaba como NDF las pendientes (FT wk44: 11 en vez de 7).
- **Primeras fallas** en Carga (reporte FirstFail, .csv o .xlsx): códigos de error por unidad. Pareto por código (marca de 80 %) y por tester, filtrados por estación (el Excel no filtraba el 2do nivel). «NDF estimado» por código: el TCQS dice cuántas pasaron al re-probar por orden × estación, no cuáles.
- Al cargarlo se comprueba que cuadre con FIRST_FAIL_QTY por día × orden × estación × tester (con los archivos reales del 9–14 nov: 101 de 105 grupos; las 4 diferencias son de WC_KIT_PRESSURE).

### Corregido
- CSV con comillas escapadas como `\"` (reporte FirstFail): se corrían columnas en las descripciones de varias líneas de ICT; ahora se leen las 257 filas.

## [0.19.1] — 2026-11-10 · revisión de código

### Corregido
- **Historial duplicado al recargar:** el guardado ahora espera a saber si hay lista de modelos; antes, al recargar, guardaba una vez con todos los modelos (metía filas de otros proyectos) y otra con Juliet.
- **Borrar un registro borraba datos de otra carga con el mismo nombre de archivo:** cada fila del resumen guarda qué carga la escribió (`yield_resumen.carga`) y borrar o respaldar toca solo esas filas.
- **Base de datos borraba sin respaldo:** borrar una carga va por el mismo camino que Historial (respaldo automático de 7 días) y borrar un rango del resumen también deja respaldo.
- **Respaldos sin límite:** máximo 20 manuales por usuario a la vez (la cuenta demo es pública).
- **Respaldos vencidos** se purgan también al arrancar el servidor y al ver Base de datos, no solo al abrir Historial.
- **Comparativas:** revisa la carga que cubre todo el rango elegido (no la más reciente que lo toque) y sigue al último día del archivo cargado.
- **Yield:** el aviso «Guardado en el historial» ya no se queda del archivo anterior.
- **Validación:** la congruencia se calcula una vez por archivo, no en cada pintada.

## [0.19.0] — 2026-11-10

### Agregado
- **Comparativas · Datos que no cuadran:** cuántas filas no cuadran por columna en todo el archivo y los ejemplos guardados del rango elegido (fila, fecha, estación, valor del archivo y de la fórmula). Sin revisión para ese rango, pide cargar el TCQS. La congruencia ahora guarda el detalle de cada ejemplo, no solo el n.º de fila.
- **Comparativas por semana:** lunes a sábado (sin domingo) contra la semana anterior; al elegirla aparece el aviso «En desarrollo».
- **Carga:** «Cambiar archivo» y «Borrar archivo» (quita el archivo de la app; lo del historial no se toca).
- **Historial · respaldos** (tabla `yield_respaldos`): «Crear respaldo» en cada registro y «Borrar» (administradores), que antes crea un respaldo automático. Los respaldos vencen a los 7 días; se pueden **descargar** (.json), **restaurar** y **cargar** de nuevo desde el archivo (el servidor lo valida como una carga nueva).

### Cambiado
- **Yield → historial:** la carga se guarda en el historial aunque no haya lista de modelos (antes se esperaba al BOM y no se guardaba nada); Yield muestra «Guardado en el historial» con enlace.
- `HistoryList` acepta `extra` (más acciones por fila).

## [0.18.0] — 2026-11-10

### Agregado
- **Congruencia del TCQS** (no se muestra): al guardar cada carga se compara fila por fila el archivo con las fórmulas —entradas = 1er pase + 1ra falla, FPRATE = 1er pase / entradas, RETESTRATE = 2do pase / entradas, FINAL_YIELD_RATE = (1er + 2do pase) / entradas topado a 100 %, 2da falla (REFAIL_QTY) = 1ra falla − 2do pase— y el resultado (filas que cuadran, que no y ejemplos) se guarda en `yield_cargas.congruencia`. El servidor lo anota en su registro si algo no cuadra (la 2da falla no cuenta: los retests de otro día la descuadran). Con el TCQS real: 179/179 filas de Juliet cuadran en FPY, retest, Final y entradas.
- **Validación · Estimado real:** FPY, retest y Final con las fórmulas de la guía junto a lo que reportan las columnas del archivo (ponderadas por entradas) y la diferencia en puntos.
- **Comparativas** (menú): un día contra el día anterior, los dos leídos de la base; KPIs con ▲/▼ y tabla por estación con el cambio de FPY y Final. Si falta alguno de los dos días (nunca se cargó o se borró), lo dice y lleva a Carga.

## [0.17.0] — 2026-11-10 · sistema de diseño v26

### Agregado
- **Fondo 3D en el login** (three.js): una línea de producción abstracta; las unidades pasan por cinco estaciones y se encienden en verde (pasa) o naranja (primera falla; se recuperan en la estación siguiente, como el retest). Reemplaza la gráfica de barras de la franja inferior; las tarjetas y el formulario no cambian.
- Sin costo para la app: three.js va en un archivo aparte (118 KB comprimido) que se descarga solo en /login y después de pintar el formulario; el arranque sigue en ~128 KB.
- Colores de los tokens (claro y oscuro), resolución máxima 1.5×, se pausa con la pestaña oculta y se quita al entrar. Con «reducir movimiento» o sin WebGL queda la ilustración 2D de antes (y three.js ni se descarga).

### Sistema de diseño
- `ChartCarousel` con el rebote y el gesto rápido de 0.16.0; README de `LoginPanel` con las reglas del fondo 3D.

## [0.16.0] — 2026-11-10

### Agregado
- **Ampliar con transición:** en Gráficos la tarjeta se convierte en el panel ampliado y regresa a su lugar al cerrar (botón o Esc), con View Transitions del navegador: 0 KB extra. Sin soporte o con «reducir movimiento», abre y cierra al instante como antes.
- **Carrusel con rebote:** un arrastre corto regresa a su lugar con un rebote suave (antes saltaba); un gesto rápido de 20 px o más cambia de gráfica aunque no llegue a 60 px.

## [0.15.1] — 2026-11-10 · sistema de diseño v25

### Corregido
- **Órdenes en «Entradas»:** también en **Yield** (y en el HTML y el PDF), no solo en Inicio.
- **Órdenes desde la base:** lo abierto desde Historial mostraba solo entradas porque la base no guardaba órdenes. Ahora `yield_resumen.ordenes` guarda las órdenes de cada día × modelo × estación y se cuentan sin repetir (`countOrders`). Las cargas guardadas antes de esta versión no las traen: vuelve a cargar el TCQS una vez para completarlas.

### Sistema de diseño
- `Badge` con `title` (explicación al pasar el mouse, subrayado punteado), en código, tipos, README y vista previa.

## [0.15.0] — 2026-11-09

### Agregado
- **Gráficos · Ampliar:** cada gráfica abre en pantalla dividida: la gráfica grande (fija al bajar), la tabla con los datos que dibuja (Pareto con % y % acumulado, estaciones, periodos, testers) y **comentarios** guardados en la base (tabla `yield_comentarios`, por gráfica y rango de fechas, firmados por el servidor). Se cierra con Esc o «Cerrar».
- **Descargar imagen (PNG):** el mismo panel —gráfica, resumen y comentarios, con el diseño y las fuentes— a doble resolución, sin botones ni formulario. `html-to-image`, cargado solo al descargar.
- **Inicio:** «Entradas / órdenes»: entradas y órdenes distintas (MO_NUMBER, sin repetir) del archivo. Lo abierto desde la base no trae órdenes y muestra solo entradas.

### Cambiado
- «Muestra insuficiente» → **«Datos insuficientes»**, subrayado punteado; al pasar el mouse explica que los datos del archivo no bastan para un muestreo completo (menos de 10 entradas). `Badge` acepta `title`.
- CSP: `base-uri 'self'` (antes `'none'`), necesario para incrustar las fuentes en la imagen.

## [0.14.0] — 2026-11-09 · sistema de diseño v24

### Agregado
- **Modelos de Juliet en la base** (tabla `yield_modelos`): un administrador sube el Excel del BOM una vez en **Base de datos** y la lista filtra el TCQS de todos. Ya no se carga en cada sesión; Carga solo pide el TCQS.
- **Reporte HTML con todos los modelos:** lista «Modelo» arriba; cada modelo trae sus KPIs, carrusel y tabla del mismo periodo. Abre con el modelo que se veía en pantalla.

### Cambiado
- **FPY y Final Yield por estación apaisada:** columnas a lo ancho en pantallas anchas; en el celular (≤ 760 px) barras acostadas con el nombre completo. Las páginas usan hasta 1600 px.
- Nombres largos del eje X (estaciones, testers) se inclinan en vez de saltarse (barras y Pareto).
- Los textos de la app dicen «la base» en vez de «Neon»: funciona con cualquier PostgreSQL.
- Menú en el celular: los enlaces no se parten en dos líneas.
- Sistema de diseño (v23–v24): BarChart y ParetoChart con etiquetas inclinadas, README de BarChart con el patrón apaisada/acostada, vista previa de la Pantalla de Yield responsiva y menú sin cortes. Vistas previas revisadas en el navegador a 1200 y 390 px.

## [0.13.0] — 2026-11-09 · sistema de diseño v22

### Agregado
- **MFA (TOTP):** códigos de 6 dígitos de una app autenticadora (RFC 6238, `node:crypto`, probado con los vectores del estándar). Obligatorio para administradores; opcional para los demás. Login en dos pasos con ticket de 5 min.
- **Seguridad** (`/seguridad`, desde el chip de usuario): cambiar contraseña (mínimo 12) y configurar MFA con QR o clave escrita. Con contraseña temporal o administrador sin MFA, la app y la API solo permiten esto.
- **Cuentas:** crear cuentas con contraseña temporal al azar, editar nombre, activar/desactivar, restablecer contraseña, quitar MFA; el **super administrador** (cuenta principal) además da o quita el rol de administrador y borra cuentas.
- **Base de datos** (`/base`, administradores): espacio usado y porcentaje del plan gratis de Neon, filas y espacio por tabla, exportar el resumen a CSV, historial de cargas; el super administrador borra cargas, borra un rango del resumen y aplica retención (90/180/365 días). Archivos guardados en este equipo, con opción de borrarlos.
- **Logo:** cuadro `brand` con tres barras ascendentes; favicon y marca del menú y del login.
- La cuenta principal creada desde `ADMIN_PASSWORD` nace con contraseña temporal: pide cambiarla y configurar MFA al primer inicio.

### Cambiado
- Login: «cuenta desactivada» en vez de «pendiente».

## [0.12.0] — 2026-11-08

### Cambiado
- **Login:** vuelve la cuenta de prueba **demo**, siempre activa. Con servidor es una cuenta real (se crea al arrancar) y usa Neon; sin servidor (sitio estático, sin base o sin conexión) entra en modo local, sin Neon.

### Quitado
- «Crear cuenta» en el login y `POST /api/signup`. Las cuentas se manejan desde Cuentas (administradores) y la cuenta principal desde Render.

## [0.11.2] — 2026-11-08

### Agregado
- **Servidor · `/api/salud`:** diagnóstico sin secretos (¿hay base?, ¿conecta?, estado de la cuenta principal, ¿`SESSION_SECRET` fija?). Se abre en el navegador.
- **Servidor:** al arrancar escribe en los logs qué hizo con la cuenta principal (activada, creada o no existe).

### Corregido
- **Login:** si el servidor responde HTML (sitio estático, página de error) o no hay conexión, la app lo dice en lugar de quedarse sin hacer nada.
- **Servidor:** una base que no responde al arrancar ya no tumba el proceso.

## [0.11.1] — 2026-11-08

### Cambiado
- **Cuenta principal (super administrador):** la de `ADMIN_USER`. Si ya existe (creada desde «Crear cuenta»), al arrancar queda activa y administradora con su propia contraseña; si no, se crea con `ADMIN_PASSWORD`. Ningún otro administrador puede desactivarla ni quitarle el rol; en Cuentas aparece como «Principal».

## [0.11.0] — 2026-11-08

### Agregado
- **Pantallas · Cuentas** (solo administradores): activar o desactivar cuentas y dar o quitar el rol de administrador. Hecha con `yc-table`, `Badge` y `Button`, sin componentes nuevos.
- **Servidor:** `GET/POST /api/usuarios` solo para administradores; nadie cambia su propia cuenta (evita quedarse sin administradores).

### Cambiado
- **Servidor:** cada llamada protegida revisa en la base que la cuenta siga activa y su rol: desactivar o quitar el rol vale al instante, aunque la cookie siga vigente.

## [0.10.0] — 2026-11-08

### Agregado
- **Servidor · cuentas reales:** tabla `usuarios`; contraseñas con `scrypt` y sal; sesión en cookie firmada (HMAC) `HttpOnly`, `SameSite=Strict`, `Secure` en Render, 12 h. `POST /api/login`, `/api/logout`, `/api/signup`, `GET /api/me`.
- **Servidor:** toda la API de datos exige sesión; el usuario y la sesión de cada carga los pone el servidor (ya no el navegador).
- **Servidor:** 5 intentos fallidos por dirección en 15 min bloquean el login; los POST solo aceptan JSON (junto con `SameSite`, frena CSRF); `/api/…` desconocido da 404.
- **Servidor:** cabeceras de seguridad: CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS en Render.
- **Primer administrador** desde `ADMIN_USER` / `ADMIN_PASSWORD`; «Crear cuenta» deja la cuenta pendiente hasta que la active el encargado.
- **Pantallas · Login:** entra contra el servidor; al vencer la sesión la app vuelve al login.

### Quitado
- Usuario de prueba (`demo`) y la lista local de solicitudes.

## [0.9.0] — 2026-11-08 · sistema de diseño v21

### Agregado
- **Servidor:** tabla `yield_cargas` (una fila por carga: sesión, usuario, archivo, rango y totales), `GET /api/cargas` y `GET /api/resumen?desde=&hasta=`. El resumen y la carga se guardan en una sola transacción.
- **Pantallas · Neon en directo:** con el TCQS y el BOM cargados, el resumen se guarda solo, una vez por carga (no se repite al recargar la página). Validación muestra el estado.
- **Pantallas · Historial:** las cargas de Neon agrupadas por sesión (cada inicio de sesión es una); *Abrir* lleva esa carga a Yield y *Ver todo el histórico* trae todo.
- **Pantallas · Login:** las gráficas del fondo siguen moviéndose cada 3.5 s (barras con `scaleY` y línea con transición de `d`); quietas con movimiento reducido.
- **Componentes · `ChartCarousel`:** se arrastra con mouse o dedo (la gráfica sigue al puntero) o se hace clic a un lado; también en el reporte HTML.
- **Componentes · `HistoryList`:** `action` (texto del botón) y `onBackup` opcional.

### Cambiado
- **Estado:** cada pantalla lee del almacén solo lo que usa (selectores de zustand), en lugar de todo el estado.

### Quitado
- Botones ‹ › del carrusel, el respaldo JSON del historial y el historial local (`history` en el almacén); `Guardar en Neon` manual.

## [0.8.0] — 2026-11-07 · sistema de diseño v20

### Agregado
- **Componentes · `BarChart`:** prop `horizontal`, una fila por estación con el nombre completo. Se usa en «FPY y Final Yield por estación».
- **Componentes · `ChartCarousel`:** la gráfica entra del lado al que se navega, las barras crecen y las líneas se dibujan; flechas ← → del teclado. Nada con `prefers-reduced-motion`.
- **Pantallas · Yield:** ▲/▼ también en RTY y «Recuperado en retest» (`change()` genérico).
- **Pantallas · Yield:** *Descargar reporte HTML*: un solo archivo con estilos, indicadores, carrusel de gráficas y buscador de estaciones; funciona sin internet.
- **Pantallas · Yield:** *Descargar PDF* (react-pdf): A4 de 2 páginas con resumen, estaciones a revisar, gráficas y tabla. Se carga solo al pedirlo.
- **Servidor (`server/`):** sirve la app y `/api/resumen` con Postgres/Neon (`pg`). Tabla `yield_resumen`: conteos por día × modelo × estación; la carga más reciente de cada combinación reemplaza a la anterior.
- **Pantallas · Validación:** *Guardar en Neon*. **Historial:** *Cargar histórico*, que entra como un TCQS y lo leen todas las pantallas.
- **Cálculo:** `daily()`, `fromDb()` y `toWatch()` en `src/lib/tcqs.ts`, con prueba de ida y vuelta.

### Cambiado
- **Render:** el sitio estático pasa a un servicio Node (`npm start`) con la variable `DATABASE_URL`.
- **Componentes · gráficas:** miden su ancho con `useEffect`, para poder dibujarse también a HTML estático.

## [0.7.0] — 2026-11-07

### Agregado
- **Pantallas · Yield:** selector *Periodo* (último día, semana o mes con datos, o *Todo el rango*). Los indicadores muestran ▲/▼ contra el periodo anterior; el retest que sube sale en rojo. Sin cambio si alguno de los dos periodos tiene menos de 10 entradas.
- **Cálculo:** `periodsOf` y `change` en `src/lib/tcqs.ts`, con prueba.
- **Pantallas · Datos:** el último archivo de cada tipo se guarda en el navegador (IndexedDB, `src/lib/saved.ts`) y vuelve al recargar. Se borra al salir.
- Este registro, [ERRORES.md](ERRORES.md) y [MEJORAS.md](MEJORAS.md).

### Cambiado
- **Pantallas · Historial:** el texto explica que el último archivo de cada tipo queda guardado hasta salir.

## [0.6.0] — 2026-11-07 · sistema de diseño v19

### Agregado
- **Componentes · `PipelineNav`:** prop `done` para marcar ✓ por estado real. Sin ella se comporta como antes.
- **Pantallas · Inicio:** las tarjetas de «Dónde mirar primero» abren `/yield#ESTACIÓN`, que resalta la fila (`aria-current`) y la lleva a la vista.

### Cambiado
- **Pantallas · Menú:** Carga se marca ✓ con el TCQS leído y Validación con filas válidas de Juliet, no por haber pasado por el paso.

## [0.5.0] — 2026-11-07 · sistema de diseño v17–18

### Agregado
- **Componentes · `LoginPanel`:** prop `backdrop` (ilustración detrás del formulario, oculta a lectores de pantalla).
- **Pantallas · Login:** ilustración animada (barras, línea de FPY, archivos que pasan a «Cargado»); una vez, quieta con `prefers-reduced-motion`.
- **Pantallas · Inicio:** landing con titular del FPY, indicadores, «Dónde mirar primero» y carrusel de gráficas.
- **Pantallas · Validación:** comprobaciones de la guía (fórmula 1, regla 2, fórmula 10).
- **Pantallas · Menú:** enlace a Inicio y chip de usuario con iniciales.

### Cambiado
- **Cálculo:** retest ponderado y nunca mayor que las primeras fallas, así FPY + Retest = Final Yield siempre (guía *YieldRateSFC y RetestRate*). Entradas 0 = sin dato («—»). Filas con entradas ≠ 1er pase + 1ra falla se apartan. «NDF» pasa a «Recuperado en retest» (fórmula 11).
- **Cálculo:** `MA016491/MA016492` del BOM cuentan como `SA016491/SA016492`: Juliet pasa de 192 a 208 filas.
- **Componentes · `PipelineNav`:** fijo arriba; en móvil los pasos van en una fila que se desliza.
- **Componentes · `.yc-login-hint`:** con fondo, para leerse sobre la ilustración.
- **Fundamentos · Movimiento:** la regla del sistema admite la ilustración del login; las pantallas de trabajo no se animan.

## [0.4.0] — 2026-11-07 · sistema de diseño v15–16

### Agregado
- **Cálculo:** lectura del TCQS, extracción de modelos del BOM, FPY, Final Yield, retest, RTY y diagnóstico (`src/lib/tcqs.ts`), verificados contra las tasas del propio archivo.
- **Pantallas:** Carga (TCQS + Excel de modelos), Validación (filas y modelos del proyecto), Yield (indicadores, tabla, tendencia día/semana/mes, Pareto), Gráficos con datos reales.

### Cambiado
- **Componentes · `ParetoChart`:** las etiquetas del eje X se espacian según la más larga.
- El flujo pasa a un solo archivo: Carga → Validación → Yield.

### Quitado
- Comparación y Match por columna llave (de 0.3.0) y los datos de ejemplo. DATA ANALYSIS y QM quedan pendientes, con llave serial + estación.

## [0.3.0] — 2026-11-07

### Agregado
- Validación y Match por una columna llave elegida entre las columnas en común (quitado en 0.4.0).

## [0.2.0] — 2026-11-07 · sistema de diseño v12–14

### Agregado
- **Componentes · `FileChip`:** zona de carga (`onFile`, `accept`, arrastrar y soltar).
- **Componentes · `LoginPanel`:** `children` para avisos debajo del formulario.
- Despliegue en Render (`render.yaml`): sitio estático con Node 22 y vistas previas por pull request.

## [0.1.0] — 2026-11-07

### Agregado
- Proyecto Vite + React 18 + TypeScript con los tokens (claro/oscuro) y los 15 componentes del sistema de diseño portados a TSX.
- Login con usuario de prueba, carga local de archivos (.xlsx/.csv), comparación inicial, gráficos e historial con respaldo.
