# Errores encontrados y cómo se corrigieron

Cada entrada dice qué pasaba, cómo se detectó, la causa, la corrección y con qué se comprobó. Lo más reciente arriba. La versión indica dónde quedó corregido ([CHANGELOG.md](CHANGELOG.md)).

**Cómo se detectan:** pruebas con `node --test` (`npm test`), recorridos en el navegador con Playwright sobre los archivos reales (capturas en claro, oscuro, móvil y con movimiento reducido), revisión de código (*ponytail-review*), revisión de diseño (*design-review*) y comparación contra un cálculo independiente de los mismos archivos.

## Cálculo y datos

| # | Versión | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- | --- |
| E47 | 2.6.0 | En una base de datos vacía el servidor no creaba las tablas: «relation "comentarios" does not exist» | El `alter table comentarios` (0.123) estaba antes de su `create table` | Se movió después del `create` | Servidor contra una base nueva: arranca y deja las mismas llaves que la base migrada |
| E48 | 2.10.2 | Filtros, fechas y enlaces con el aspecto nativo del navegador (bajos, sin borde del tema) | La 2.5.0 borró `.yc-input` y `.yc-link` de `yc.css` junto con el login viejo, aunque toda la app los usa | Se restauraron en `yc.css` con un comentario que lo explica | Playwright: filtros del Reporte de fallas en modo oscuro con 36 px y borde del tema |
| E49 | 2.17.0 | Un valor del QC que empieza con = + - o @ (descripción, P/N, tester) se ejecutaba como fórmula al abrir el CSV en Excel | `Papa.unparse` sin `escapeFormulae` | `escapeFormulae: true`: esos valores salen con un apóstrofo delante (texto) | Revisión del PR; `Papa.unparse` con «=1+1» da «'=1+1» |
| E50 | 2.18.0 | Si el robot no podía descifrar la credencial, crear su carpeta o abrir Chromium, la corrida no quedaba en el panel y la tarea se repetía cada minuto | Esos pasos estaban antes del `try` de la corrida: el error no llegaba al POST y `pedida` no se limpiaba | Todo va dentro del `try`; la llave distinta da un mensaje claro | Revisión del PR; worker local con la credencial cifrada con otra llave: corrida «error» anotada y `pedida` limpia |
| E51 | 2.20.0 | El mapa del sitio podía mandar las opciones de una lista dentro de su etiqueta, guardar un mapa viejo como si fuera de la ruta nueva y fallar en sitios que consultan sin parar | La etiqueta se leía con `innerText` (incluye los controles anidados); el POST del mapa no decía a qué pedido respondía; `goto` esperaba «red quieta» | La etiqueta se lee de una copia sin controles; el robot devuelve el `pedido` y el servidor rechaza otro con 409; `goto` con «load» y la espera de red con 10 s de tope | Revisión del PR; Playwright con una lista dentro de su etiqueta (solo «Planta»), mapa viejo = 409 y el vigente = 200 |
| E52 | 2.22.0 | La vista en vivo podía quedar abierta para siempre con la laptop apagada, la abrían dos robots a la vez, se cerraba cuando una captura se trababa al navegar, no guardaba la dirección inicial y grababa «Escribir» sobre un enlace | «Cerrar» esperaba al robot; el GET del robot no marcaba quién la tomó; `screenshot` sin tope corto; la dirección inicial no se grababa; el texto se grababa sobre cualquier elemento con foco | «Cerrar» la termina en el servidor si no hay cuadros en 15 s; la toma un robot y otro solo tras 15 s sin cuadros; captura con 5 s de tope y se salta el cuadro; «Ir» inicial grabado; «Escribir» solo en campos | Playwright con un sitio falso local y dos robots encendidos |
| E53 | 2.22.0 | En inglés, la vista en vivo y varias etiquetas del robot salían en español | Al quitar claves con una expresión que también se comía el salto de línea, unas claves de la 2.18 quedaron pegadas al comentario y el bloque nuevo no encontró dónde entrar | Claves repuestas y bloque agregado; la comprobación es el panel en inglés | Playwright con el panel en inglés |
| E54 | 2.23.0 | Cualquiera podía vincularse primero como robot; el Enter llegaba antes que el texto; un robot con una vista cerrada alimentaba la nueva; un cambio de página cerraba la vista; la IP del vínculo se podía falsear | El vínculo entraba sin aprobación; las letras esperaban 300 ms y las teclas no; los POST no decían de qué vista eran; `page.title()` sin `catch`; se leía la primera IP de `x-forwarded-for` | Vínculo por aprobar; el texto pendiente sale antes de cada tecla (y a los 500 caracteres); id por vista; título con `catch`; última IP | Revisión del PR; curl: vínculo sin aprobar = 403, aprobado = 200; Playwright con un sitio falso local |
| E55 | 2.24.0 | En planta la laptop salía siempre «Desconectado» y no se veía la página | El robot dependía de alcanzar Line Control para mandar cuadros, y se tragaba ese error | Se quitó el paso por Line Control: el robot grabado corre solo en la laptop e imprime si alcanza el sitio o el motivo | Sitio falso: «sitio alcanzado» con HTTP 200 y descarga guardada; sitio caído: `ERR_CONNECTION_REFUSED` en una línea |
| E60 | 2.43.1 | Base de datos y Cuentas se salían de la pantalla en celular y tableta | La columna de `.app-main` era automática y crecía al ancho de la tabla más larga; además, el buscador de la barra superior no se encogía | `grid-template-columns: minmax(0, 1fr)` en `.app-main`, buscador como ícono hasta 960 px y menos espacio entre botones hasta 380 px | 25 páginas a 320, 390, 768, 961 y 1366 px con datos DEMO |
| E61 | 2.47.0 | Cuatro fallas de accesibilidad: encabezados de tabla (4.03) e iniciales de la cuenta (3.99) con poco contraste en oscuro, botón de área sin nombre en celular y lista de series sin teclado | El gris de texto se midió contra el fondo, no contra el encabezado; el nombre del área se oculta en celular; la lista con scroll no recibía el foco | Encabezado con más tinta, iniciales con el azul de texto, `aria-label` en el botón y `tabIndex` en la lista | axe (WCAG 2.2 AA) en Subensambles a 360, 390, 768 y 1440 px, claro y oscuro |
| E62 | 2.52.0 | El turno del login se quedaba viejo y la planta escrita en `.env` no aparecía | El turno se calculaba solo al dibujar; `npm run build` no carga `.env` | `useTurno` lo revisa cada minuto; `vite.config.ts` lee `PLANTA` con `loadEnv` | Navegador con reloj simulado y build con `PLANTA` solo en `.env` y solo en el sistema |
| E63 | 2.54.0 | «Por etapa y board» salía casi toda en rojo | El color de la estación era el de su pieza más vieja | `flujoDe` usa la pieza de en medio; las de más de 100 h se marcan aparte | Prueba «flujoDe» con dos piezas nuevas y una de 400 h |
| E64 | 2.54.0 | Con Shift+Tab, la estación enfocada quedaba detrás del resumen fijo de «Por etapa y board» | El navegador no cuenta lo que tapa un elemento fijo | `scroll-margin-top` en estaciones y filas | En navegador, 45 pasos con Shift+Tab: ninguno tapado |
| E65 | 2.55.0 | El servidor se caía cuando la base cerraba una conexión en reposo | El grupo de `pg` emite `error` y nadie lo atendía | Atender `error` en los grupos y en cada conexión | Prueba con `pg_terminate_backend`: sigue respondiendo |
| E66 | 2.55.0 | Un corte WIP que fallaba a medias perdía su HxH: al reintentar salía «repetido» | Se guardaba en varios pasos sin transacción | `tx()` con un turno por cuenta | Prueba con una falla a propósito: el reintento guarda sus movimientos |
| E67 | 2.55.0 | Al cambiar rápido de corte, el selector decía un día y las cifras eran de otro | La respuesta lenta del anterior pisaba a la nueva | El efecto de `useDatos` descarta lo que ya no corresponde | En navegador, con una respuesta retrasada 1.5 s |
| E68 | 2.55.0 | Un archivo que terminaba de leerse tarde quedaba guardado tras cerrar sesión, o pisaba a uno más nuevo | `load` no comprobaba la sesión ni si había otra lectura | Solo vale la última lectura de la misma sesión | En navegador, con una lectura retrasada 1.5 s |
| E69 | 2.55.0 | El límite de intentos del login se saltaba cambiando `x-forwarded-for` | Solo contaba por dirección | Contar también por cuenta | Prueba con direcciones inventadas: bloquea al intento 11 |
| E70 | 2.56.0 | El mismo QC subido varias veces a la vez daba error 500 | Dos transacciones insertaban las mismas filas | Un turno por cuenta dentro de la transacción | Prueba con 3 cargas a la vez: las tres responden bien |
| E71 | 2.56.0 | Con una sesión abierta se podía cambiar el código de verificación sin la contraseña | `/api/seguridad/mfa/iniciar` no la pedía | Pedirla, con límite de intentos | Prueba: sin contraseña responde 400 |
| E72 | 2.57.0 | En el Piso, la barra de controles tapaba las horas y la leyenda | Era `position: fixed` sobre la gráfica | Es una fila propia de la cuadrícula | Navegador: sin encimarse ni desplazarse a 1920×1080, 1366×768 y 1280×720 |
| E73 | 2.57.0 | «Actualizar» sacaba del modo TV y quitaba la pausa | Ese estado vivía en el componente que se vuelve a montar | Subirlo al componente de arriba | Navegador: llega un corte nuevo y sigue en modo TV |
| E74 | 2.58.0 | Al pedir acceso se podía averiguar si una cuenta existe y cómo se llama su dueño | La respuesta cambiaba si la cuenta no existía, y la lista traía los nombres de los pedidos sin aprobar | El pedido se guarda y se contesta igual en los dos casos; el nombre se ve al aprobarlo; hasta 20 pedidos sin respuesta por persona | `npm run test:db` |
| E75 | 2.58.0 | Una misma estación salía roja en la ruta y verde en «Por etapa y board» | `mapaDe` usaba la pieza más antigua y `flujoDe` la de en medio | `mapaDe` usa la de en medio; las urgentes se cuentan aparte | `src/lib/ruta.test.ts` |
| E76 | 2.58.0 | El globo de datos reaparecía al cerrar la ventana de seriales con Escape | Después de una tecla, el navegador da por visible el foco que regresa a la barra | El globo con teclado solo sale si se llegó con Tab | En el navegador: hover, clic, Escape y Tab |
| E77 | 2.58.0 | Una cuenta creada con el usuario de otra ya borrada veía lo que se compartía con ella | Al borrar una cuenta sus filas de `accesos` se quedan | Al crear la cuenta se quitan los accesos dados a ese usuario, en la misma instrucción | `npm run test:db` |
| E78 | 2.60.0 | En Hora por hora, con Reproducir en la hora 9 o posterior de «12 h» o «24 h», pasar a un turno de 8 horas dejaba la página en error | «Producción por hora» buscaba en la ventana nueva la hora de la anterior, que ya no existía | `Horas.tsx` solo pasa la hora si existe en la ventana | Navegador: 12 h en la última hora y después Turno 2, en español e inglés |
| E79 | 2.61.0 | En Hora por hora, el nombre de una estación de más de 21 caracteres tapaba las cifras de la primera hora | La columna de estación mide 190 px fijos y el nombre no se partía | El nombre se parte en dos renglones (`app.css`) | Navegador: estación de 29 caracteres a 1440 px |
| E80 | 2.61.0 | Al imprimir Hora por hora solo salían las estaciones visibles | La tabla se desliza dentro de una caja de alto máximo | Al imprimir, la caja no tiene alto máximo y se ocultan la línea y los controles | PDF desde el navegador con 40 estaciones: salen todas y el total una vez |
| E81 | 2.66.0 | En los carruseles, tras cambiar de lámina una vez, las flechas ya no respondían | La lámina recibía el foco y se desmonta en cada cambio | Antes de cambiar, el foco pasa al carrusel | En el navegador: dos flechas seguidas, y clic y luego flecha, avanzan dos láminas |
| E82 | 2.67.1 | En el PDF del reporte de Yield, cuatro gráficas salían vacías | Al imprimir se muestran las láminas ocultas y sus animaciones empiezan de cero; además el navegador quita los colores de fondo | Al imprimir no hay animaciones, las líneas salen completas y se conservan los colores | PDF de los cinco reportes con datos de prueba: todas las gráficas con barras y líneas |
| E83 | 2.67.2 | Los reportes HTML en inglés traían textos en español | Un texto que no está en el diccionario se queda igual, y la descripción de una gráfica cambia con sus datos, así que nunca coincidía | Textos añadidos a `en.ts`; `traducir.ts` traduce el título y el nombre de cada dato por separado | Los seis archivos descargados en inglés, sin textos en español; prueba `traducir.test.ts` |
| E84 | 2.68.0 | Al cargar el WIP de las 23:00 se vaciaban las piezas del de las 02:00 de la misma fecha | El servidor agrupaba la noche por fecha; la pantalla, la madrugada con el día anterior | La madrugada cuenta con la noche anterior también en el servidor | `server/base.prueba.js` carga los dos cortes contra PostgreSQL |
| E85 | 2.68.0 | Final Yield y Retest no cuadraban con NDF en la misma pantalla | El total topaba los segundos pases contra todas las fallas juntas; NDF, por estación | Tope por estación en `totals` | `tcqs.test.ts` y `contratos.test.ts` |
| E86 | 2.77.0 | Al cargar los vínculos de SMT desaparecían las piezas y órdenes de SWB y MGMT | La fila de vínculos guardaba un solo archivo y el nuevo reemplazaba al anterior | Los archivos se suman; por serie vale la fecha más reciente | `grafo.test.ts` (unirVinculos) y carga de dos archivos en el navegador |
| E87 | 2.85.0 | Con el yield leído de la base, filtrar por una orden daba menos filas o ninguna | La base guarda juntas las órdenes de un día × modelo × estación («O1,O2») y el filtro comparaba el texto completo | Cada orden de la fila es una opción y basta con que una coincida; un aviso dice que la fila trae otras | `analisis.test.ts` (filtrarY) y el recorrido en el navegador |
| E88 | 2.86.0 | Un dato malo (2026-02-31, un número enorme, un carácter nulo) daba «Error del servidor» 500 en 18 rutas | PostgreSQL rechaza el dato y `deError` tomaba cualquier error suyo como falla del servidor | Los códigos de dato inválido de PostgreSQL y la dirección mal formada contestan 400, en un solo lugar | `server/base.prueba.js` («todas las rutas») y 11,494 peticiones de prueba |
| E89 | 2.48.0 | Otra cuenta creada con el nombre de una borrada recibía su total de subensambles, con series | Borrar una cuenta quitaba sus vínculos pero no `wip_totales` | Los tres borrados van en una transacción; `archivos_cuenta` cae por su llave foránea | `server/base.prueba.js` («archivos de Yield y WIP») |
| E90 | 0.74 | El CSV de Yield en Base de datos podía llevar una fórmula de Excel en el modelo o la estación | Se armaba uniendo textos con comas, sin escapar | `Papa.unparse` con `escapeFormulae`, como el CSV de Fallas | Revisión del código |
| E59 | 2.42.0 | Una fila del TCQS con fecha imposible (mes 13) contaba como válida y dejaba sin abrir el Resumen de Yield | `day` aceptaba cualquier número de 8 dígitos; quedaba como el último día y restarle 30 días daba error | `day` devuelve vacío si la fecha no existe y la fila sale como inválida | Prueba `day` y carga de un TCQS DEMO con esa fila |
| E58 | 2.34.0 | La ventana de series se transparentaba y su encabezado estaba desacomodado, en todas las vistas | La limpieza de estilos de la 2.5.0 borró `.app-det` y `.app-det-head` con lo de Pallets, pero `Ventana` los seguía usando | Se recuperaron solo los estilos que `Ventana` usa | Capturas en claro, oscuro y celular con datos DEMO |
| E57 | 2.30.0 | Subensambles contaba como disponibles las piezas en STOCKIN con falla abierta | La estación decidía sola el estado; `ERROR_FLAG` no se miraba | La terminada con bandera va en «(con falla)», con las retenidas | Prueba en `wip.test.ts` |
| E56 | 2.29.0 | En una base nueva el servidor decía «No se pudo preparar la base: relation "ajustes" does not exist» | La limpieza de ajustes del robot (2.24) se agregó antes del `create table ajustes` | Se movió después de crearla | Servidor contra una base PostgreSQL vacía: arranca sin el error y guarda dos cargas DEMO |
| E46 | 2.4.1 | Las terminadas de Hora por hora contaban la misma pieza en cada STOCKIN (paradas antes de otra línea con cambio de serial, y STOCKIN-KANBAN_IN → STOCKIN-KANBAN_OUT), y HOLD-STOCKIN contaba como terminada | Toda llegada a una estación con «STOCKIN» sumaba como terminada | Solo cuenta el armado terminado: WC_KIT_PRESSURE (o su reparación) → STOCKIN; HOLD-STOCKIN queda en proceso | Pruebas de `termina` y `produccion`; dos WIP total reales con 10 min entre sí: 83 → 7 terminadas |
| E1 | 0.5.0 | Filas con 0 entradas se mostraban como 0 % de yield | División entre cero devuelta como 0 | Entradas 0 = sin dato (`NaN` → «—»); no entran a gráficas de porcentaje (guía, regla 2) | Prueba en `tcqs.test.ts`; 29 filas del TCQS real |
| E2 | 0.5.0 | En 17 filas FPY + Retest ≠ Final Yield; un retest de una unidad que entró antes del corte subía el yield | Se sumaban todos los segundos pases y solo se recortaba el Final a 100 % | Retest efectivo = min(Σ segundos pases, Σ primeras fallas) del grupo | Reproduce el ejemplo de la guía (1 ÷ 6 = 16.7 %); prueba `over.fpy + over.retest === over.final` |
| E3 | 0.5.0 | Los manifolds `SA016491/SA016492` quedaban fuera de Juliet | El BOM los nombra `MA016491/MA016492` | `modelKey` iguala MA y SA del mismo número de 6 dígitos; Validación muestra «en el BOM como MA…» | Prueba `modelKey`; 192 → 208 filas confirmadas con cálculo independiente |
| E4 | 0.5.0 | La comprobación «retests sin su 1ra falla» daba 0 sobre el periodo completo, donde se compensan | Se medía sobre el total y no por estación | Se cuenta por estación, como se leen las tablas | Recorrido en el navegador |
| E5 | 0.1.0 | Seriales como `00123` llegaban como `123` | `papaparse` con `dynamicTyping` convertía texto a número | El CSV se lee como texto; las cantidades se convierten al calcular | Prueba `parseFile … conserva ceros a la izquierda` |
| E6 | 0.1.0 | Un archivo con error dejaba activo el anterior y la comparación usaba datos viejos sin avisar | `setError` no quitaba el archivo previo | El error reemplaza al archivo (y desde 0.7.0 lo borra de lo guardado) | Recorrido: archivo .pdf en un espacio con archivo previo |
| E7 | 0.1.0 | Un CSV vacío mostraba un error de papaparse en inglés | Se mostraba el mensaje de la librería | Se ignoran los avisos de papaparse y se reporta «El archivo no tiene filas» | Prueba con archivo vacío |

## Interfaz y diseño

| # | Versión | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- | --- |
| E8 | 0.6.0 | El menú marcaba ✓ en pasos no hechos (p. ej. Carga sin archivos) | `PipelineNav` marcaba ✓ por posición | Prop `done` con el estado real | Recorrido: sin archivos no hay ✓; con archivos sí |
| E9 | 0.5.0 | La línea de la ilustración del login pasaba detrás del texto del usuario de prueba | Gráfica alta y aviso sin fondo | Gráfica al 34 % de alto y `.yc-login-hint` con fondo | *design-review* sobre capturas |
| E10 | 0.5.0 | Mientras se «leían» archivos en el login aparecía «En comparación» | Se usaba el estado `comparing` de `FileChip` | Estado `empty` → `loaded` | Captura a mitad de la animación |
| E11 | 0.5.0 | Las iniciales de «Usuario de prueba» salían «UD» | Se tomaban todas las palabras, incluida «de» | Se ignoran palabras de 2 letras o menos | Captura del menú |
| E12 | 0.5.0 | Insignias de Validación estiradas a todo el ancho de la columna | `grid` estira a sus hijos | `justify-self: start` | Captura |
| E13 | 0.4.0 | Nombres largos (LEAKAGE_CHECK_AVI, testers) se enciman en el eje del Pareto | `ParetoChart` usaba un ancho fijo de 48 px por etiqueta | Espaciado según la etiqueta más larga, como `BarChart` (también en el artefacto) | Capturas de Gráficos |
| E14 | 0.4.0 | «Comparar» del historial llevaba a una página que ya no existe | Se quitó Comparación | Lleva a Carga | Revisión de código |

## Dependencias y entorno

| # | Versión | Qué pasaba | Causa | Corrección |
| --- | --- | --- | --- | --- |
| E15 | 0.1.0 | `npm audit`: avisos en react-router 6 (redirección abierta) y en esbuild/tinypool | Versiones con vulnerabilidades conocidas | react-router-dom 7, Vite 7; 0 vulnerabilidades |
| E16 | 0.1.0 | `npm install` fallaba con vitest 4 (`Cannot read properties of null (reading 'edgesOut')`) | Error interno de npm al resolver dependencias de vitest | Se quitó vitest y se usa el probador de Node (`node --test`): una dependencia menos |
| E17 | 0.1.0 | No se pudo instalar SheetJS (`xlsx`) | Su descarga oficial está bloqueada en este entorno y la versión de npm (0.18.5) es vieja y con vulnerabilidades | `read-excel-file` (.xlsx) + `papaparse` (.csv), mantenidas y sin vulnerabilidades |

## 0.8.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E18 | En el HTML descargado el título del carrusel y cada gráfica usaban la misma marca `data-title` | Mismo atributo para dos cosas; funcionaba solo por el orden del archivo | Marcas propias `data-show-title`/`data-show-kind` | Playwright sobre el archivo abierto con `file://` |
| E19 | Aviso de React «useLayoutEffect does nothing on the server» al generar el HTML | Las gráficas medían su ancho con `useLayoutEffect` | `useEffect` (en la app y en el artefacto) | Consola sin errores |
| E20 | El PDF partía con guion nombres como `WC_WASH_DRAIN_NI-TRO_FILL` | react-pdf separa palabras largas | `Font.registerHyphenationCallback` sin cortes y columna más ancha | PDF convertido a imagen con `pdftoppm` |
| E21 | El buscador del HTML no encontraba «critico» sin acento | Comparaba el texto tal cual | Compara sin mayúsculas ni acentos | Recorrido del HTML |
| E22 | `node --test server/` se quedaba colgado | Ejecutaba también `index.js`, que arranca el servidor | `npm test` corre solo `server/*.test.js` | `npm test` |

## 0.9.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E23 | Cada recarga con los archivos guardados volvería a guardar la misma carga en Neon | El guardado automático no sabía qué ya se había guardado | `savedKey` (archivo + hora + BOM) guardado en el navegador; solo se guarda una vez | Recarga en Playwright: 1 fila en `yield_cargas` |
| E24 | El texto de Carga decía que nada se enviaba a un servidor | Desde 0.8.0 el resumen va a Neon | Texto corregido | Revisión |

## 0.10.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E25 | Cualquiera con la dirección podía leer y escribir en `/api/resumen` y `/api/cargas` | La API no tenía cuentas | Sesión obligatoria (cookie firmada) | `curl` sin cookie → 401; cookie alterada → 401 |
| E26 | El navegador decía qué usuario y sesión guardaban cada carga | Venían en el cuerpo del POST | Los toma el servidor de la sesión | Revisión y recorrido |
| E27 | Cualquier `/api/…` desconocido se trataba como `/api/resumen` | Faltaba comprobar la ruta | 404 | `curl /api/otra` |

## 0.11.2

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E28 | El botón Entrar podía no hacer nada sin mostrar error | Si el servidor respondía HTML con 200 (sitio estático), la respuesta se tomaba como éxito vacío | Se exige respuesta JSON; si no, mensaje claro | Playwright con respuesta HTML simulada |
| E29 | Con la base inaccesible al arrancar, el servidor se caía | Promesa rechazada sin manejar en Node 22 | Se registra el error y el servidor sigue; `/api/salud` lo explica | Servidor con contraseña de base errónea |

## 0.13.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E30 | Las acciones de Cuentas rompían las filas de la tabla | `display: flex` puesto en la celda (`td`) | El flex va en un `div` dentro de la celda | Captura |
| E31 | «Cargas registradas» mostraba 0 con cargas guardadas | `n_live_tup` de Postgres se actualiza con retraso | Conteo exacto por tabla | Consulta directa |

## 0.15.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E32 | La imagen descargada dejaba un hueco abajo | Filtrar botones y formulario no quitaba su espacio | Se ocultan con una clase mientras se toma la imagen | PNG revisado |
| E33 | 56 avisos de CSP al crear la imagen | `base-uri 'none'` bloqueaba el documento temporal de `html-to-image` | `base-uri 'self'` | Consola sin errores |

## 0.15.1

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E34 | «Entradas» no mostraba las órdenes en Yield | Solo se cambió Inicio | También en Yield (HTML y PDF salen de ahí) | Playwright |
| E35 | Tampoco en Inicio con datos abiertos desde la base | La base no guardaba MO_NUMBER | Columna `ordenes` en `yield_resumen` | Prueba de ida y vuelta + Playwright (755 / 11 desde archivo y desde la base) |

## 0.19.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E36 | El historial quedaba vacío si no se había subido el BOM | El guardado esperaba la lista de modelos | Se guarda con todos los modelos si no hay lista | Playwright sin `yield_modelos` |
| E37 | «Todo cuadra» en un día sin ejemplos guardados aunque el archivo tenía diferencias | Solo se guardan 10 ejemplos por columna | Siempre se muestran los totales del archivo; los ejemplos, si hay | Playwright 2 y 5 nov |

## 0.19.1 (revisión de código)

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E38 | Cada recarga agregaba 2 cargas al historial, una con modelos de otros proyectos | `modelos` era `null` tanto «cargando» como «sin lista» | `modelosListos` | Playwright: 2 recargas → 1 carga, 0 filas fuera de Juliet |
| E39 | Borrar una carga borraba datos de otra con el mismo nombre | Se borraba por rango + nombre de archivo | Columna `carga` en el resumen | Dos cargas `yield_tcqs.csv`: borrar la vieja deja las 27 filas de la nueva |
| E40 | El servidor no arrancaba (durante el desarrollo) | `purge` usada antes de declararse | Declarada antes | Arranque local |

## 0.20.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E41 | 6 filas del reporte FirstFail con columnas corridas | Comillas escapadas como `\\"` dentro de descripciones de varias líneas | Se convierten a `""` antes de leer | 257/257 filas con los archivos reales |
| E42 | Casi todas las fallas salían «Pendiente» al clasificarlas | El retest queda registrado otro día o en otro tester | Clasificación por orden × estación en todo el rango | Prueba `classify` + archivos reales |

## 0.21.0

| # | Qué pasaba | Causa | Corrección | Comprobación |
| --- | --- | --- | --- | --- |
| E43 | Pareto de códigos de 14 000 px de alto | Códigos de error de ICT de cientos de letras y etiquetas inclinadas | Etiquetas cortadas a 24 letras (completa en el tooltip) | Altura medida en el HTML: 473 px |
| E44 | Gráficas del HTML escaladas de más | Un `summary` sin salto de línea ensanchaba la cuadrícula | `min-width: 0` en los hijos | Carrusel 4 032 → 650 px |
| E45 | SPY total de NDF inflado | Entradas solo de estaciones con fallas | Entradas de todas las estaciones | 1.1 %, igual que Yield |

## Abiertos

- **HTML con seriales:** cada modelo repite sus tablas de seriales (≈660 KB con 257 fallas). Con miles de fallas convendría guardar los seriales una vez como datos y filtrarlos en el script.

- **NDF por unidad:** el TCQS da cuántas pasaron al re-probar por orden × estación, no cuáles; por código se muestra un estimado. Un reporte de 2do pase por serial lo haría exacto.
- **Código `100` / «Test passed»** en PHD_AOI y ELECTRICAL_TEST aparece como primera falla; por confirmar con planta si se excluye.

- **Ejemplos de lo que no cuadra:** se guardan 10 por columna para todo el archivo; para otros días se ven los totales, no las filas.
- **Respaldos:** vencen a los 7 días y se purgan al consultar Historial o los respaldos (no hay tarea programada); los guardados antes de 0.19.0 no existen.

- **Fondo 3D del login:** si se cambia entre tema claro y oscuro con el login abierto, la escena conserva los colores con los que cargó hasta recargar la página. No medido en un equipo real de planta (solo 60 fps en Chromium con CPU 4× más lento).

- **Comentarios:** no se editan ni se borran desde la app (sí desde la base).

- **Etiquetas inclinadas muy largas en muy poco ancho:** la primera puede salirse por la izquierda de la tarjeta. En el celular no pasa porque la gráfica de estaciones usa barras acostadas; si otra gráfica lo necesita, dar más margen izquierdo.

- **Un código MFA se puede reusar dentro de sus 30 s** (no se guarda el último usado). Riesgo bajo: también hace falta la contraseña.
- **Cambiar la contraseña no cierra las otras sesiones** (desactivar la cuenta sí).
- **`ADMIN_PASSWORD` en Render** ya no se usa cuando la cuenta principal existe: borrarla después del primer inicio.

- **El límite de intentos** vive en la memoria del servidor: se reinicia al reiniciar y no se comparte si hubiera varias instancias.
- **Cerrar sesión** borra la cookie del navegador, pero una cookie copiada sigue valiendo hasta que vence (12 h), salvo que se desactive la cuenta (desde 0.11.0 corta el acceso al instante).

- **Lo abierto desde Neon no trae testers** (se guarda día × modelo × estación): faltan el Pareto 2do nivel y el histograma por tester (5 gráficas en vez de 6).

- **Plan gratis de Render:** el servicio se duerme y el primer acceso tarda cerca de un minuto.

- La regla MA = SA podría confundir dos partes distintas que compartan número. Confirmar con el BOM si aparece un caso.
- Un enlace guardado `/yield#ESTACIÓN` no resalta nada si la estación cambia de nombre en otro TCQS.
- No verificado en Safari.
