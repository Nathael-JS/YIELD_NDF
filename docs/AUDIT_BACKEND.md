# Auditoría del back (Fase 0)

Solo lectura: no se cambió código. Versión auditada: 2.67.2 (2026-12-29). El front está en [AUDIT_FRONT.md](AUDIT_FRONT.md) y el plan en [PLAN_IMPLEMENTACION.md](PLAN_IMPLEMENTACION.md).

## Resumen

- **Ya hay un back en producción:** Node sin framework (`server/`), PostgreSQL, sesiones con cookie, MFA, áreas por cuenta y administradores. Sirve también la página.
- **Casi no calcula métricas.** Guarda resúmenes que hizo el navegador. Lo que sí calcula es el HxH entre dos cortes del WIP y «qué cambió» del QC.
- **No recibe Excel.** Recibe JSON ya leído. Mandar los archivos completos cambia lo que hoy promete la app («se leen en este equipo»).
- **Con lo guardado no se puede recalcular todo:** ver [Qué falta](#qué-falta-para-calcular-en-el-back).

## Endpoints

Todos piden sesión salvo `/api/salud`, el login y la entrada de pantallas. Ninguno cambia de firma en el plan.

| Ruta | Métodos | Para qué | Archivo |
| --- | --- | --- | --- |
| `/api/salud` | GET | Estado del servidor y de la base | `server/index.js` |
| `/api/login`, `/api/login/codigo`, `/api/logout`, `/api/me` | POST, GET | Sesión y MFA | `server/index.js` |
| `/api/seguridad/clave`, `/api/seguridad/mfa/iniciar`, `/api/seguridad/mfa/confirmar` | POST | Contraseña y MFA | `server/index.js` |
| `/api/usuarios`, `/api/accesos`, `/api/sesiones` | GET, POST | Cuentas, datos compartidos, sesiones abiertas | `server/index.js` |
| `/api/resumen` | GET, POST | Yield por día × modelo × estación | `server/index.js` |
| `/api/cargas`, `/api/respaldos` | GET, POST | Historial de Yield y respaldos de 7 días | `server/index.js` |
| `/api/reparaciones` | GET, POST, DELETE | QC, con entradas del TCQS y «qué cambió» | `server/index.js` |
| `/api/modelos` | GET, POST | Modelos del proyecto | `server/index.js` |
| `/api/base` | GET, POST | Espacio, respaldo general, vaciado, retención | `server/index.js` |
| `/api/ml/ejemplos` | GET, POST | Rasgos para reconocer archivos | `server/index.js` |
| `/api/pantallas`, `/api/pantallas/entrar` | GET, POST | Pantallas de piso | `server/index.js` |
| `/api/avisos`, `/api/chat`, `/api/comentarios`, `/api/feedback`, `/api/uso` | GET, POST | Campana, metas, chat, comentarios y visitas | `server/index.js` |
| `/api/wip/cortes` | GET, POST | Cortes del WIP: resumen, piezas y HxH | `server/wip.js` |
| `/api/wip/hxh`, `/api/wip/dias` | GET | Movimientos por hora; HxH por día | `server/wip.js` |
| `/api/wip/sub`, `/api/wip/vinculos`, `/api/wip/total` | GET, POST (`total` también DELETE) | Subensambles por día, total de vínculos, último total | `server/wip.js` |
| `/api/wip/rutas`, `/api/wip/flujo` | GET, POST (`flujo` solo GET) | Rutas y estructura de flujo | `server/wip.js` |

Agregados después de la auditoría (al 2 de enero, 2.86.1):

| Ruta | Métodos | Para qué | Archivo |
| --- | --- | --- | --- |
| `/api/v1/ingest`, `/api/v1/jobs/<id>` (`/stream`) | POST; GET | Guardar en segundo plano y seguir el avance; el trabajo solo lo ve quien lo pidió o un administrador | `server/ingesta.js` |
| `/api/v1/ingest/similarity` | POST; GET solo administrador | Con qué reportes se conecta un archivo | `server/conexiones.js` |
| `/api/v1/familias`, `/api/v1/parametros` | GET; POST solo administrador | Columnas de cada archivo; parámetros de análisis | `server/index.js`, `server/metricas.js` |
| `/api/v1/normalize/report` | GET, solo administrador | Qué no cuadra entre los archivos | `server/eventos.js` |
| `/api/v1/metrics/{yield,ndf,wip,hxh,pareto}` | GET | Métricas calculadas en el servidor | `server/metricas.js` |
| `/api/v1/ml/modelos`, `/api/v1/ml/retrain` | GET, POST; POST. Solo administrador | Versiones del clasificador | `server/ml.js` |
| `/api/ml/chat` | POST | Asistente de WIP | `server/chat.js` |
| `/api/wip/enlaces` | GET, POST, DELETE | Vínculos de series, solo los propios | `server/wip.js` |
| `/api/archivos` | GET, POST, DELETE | Último archivo de cada reporte de Yield y WIP, solo los propios | `server/archivos.js` |
| `/api/wip/graph/{health,tiempos,disjunctive,schedule}` | GET; GET y POST; POST; POST | Programa de WIP, con `ENABLE_DISJUNCTIVE_GRAPH` | `server/grafo.js` |

**Cada ruta se prueba sola** (`npm run test:db`, «todas las rutas»): sin sesión, sin el área, con la base vacía, con datos de otra cuenta, con datos malos y desde una pantalla de piso. Una ruta nueva que no esté en la tabla `RUTAS` de `server/base.prueba.js` hace fallar la prueba. Un dato malo da siempre 4xx con su explicación; un 500 es una falla del servidor.

Todos los endpoints tienen quien los llame en `src`. Además los usan `npm run check` (`server/check.js`) y el robot de la laptop, que carga por la página.

## Cálculos en el back

| Función | Fórmula | Entra → sale | Quién la usa |
| --- | --- | --- | --- |
| `movimientos` (`server/hxh.js:15`) | Serial que cambió de estación o de llegada, es nuevo o salió, entre dos cortes | piezas antes y ahora → movimientos | `POST /api/wip/cortes` → `wip_hxh` |
| `termina` (`server/hxh.js:9`) | Armado terminado: de WC_KIT_PRESSURE a STOCKIN o SHIP, sin HOLD | movimiento → sí o no | `sumarDias` |
| `cruceRep` (`server/hxh.js:14`) | +1 entra a reparación, −1 sale | movimiento → número | `sumarDias` |
| `aplicarCambios` (`server/hxh.js:28`) | Arma el corte completo con lo que cambió | corte base y cambios → piezas | `POST /api/wip/cortes` |
| `sumarDias` (`server/wip.js:14`) | Suma por hora: avance, terminadas, movimientos, reparación | movimientos → `wip_hxh_dias` | `POST /api/wip/cortes` |
| `cambioFallas` (`server/cambioFallas.js:21`) | Nuevas, reparadas y que ya no vienen, por falla | QC viejo y nuevo → conteos | `POST /api/reparaciones` |
| Consulta de `/api/resumen` | Mismo día × modelo × estación de varios dueños: vale la carga más reciente, no la suma | tabla → `filas` | Yield |
| `validate` (`server/validate.js:6`) y otras | Tipos, rangos y `FP + FF = IN` | JSON → error o datos limpios | Todos los POST |

Reglas de guardado que hay que respetar:

- Un corte más viejo que el último se guarda **sin HxH**.
- Solo se comparan cortes con entre la mitad y el doble de piezas.
- Si más de la mitad de las piezas «cambian», no se guarda ningún movimiento y la respuesta dice 0, sin explicar por qué.
- Cada carga es de una cuenta (`dueno`). No existe un WIP único para toda la planta.

## Discrepancias front contra back

| # | Qué pasa | Evidencia | Efecto |
| --- | --- | --- | --- |
| **D3** | **Turno de noche.** El front cuenta la madrugada con el día anterior; el back agrupa todo lo nocturno por fecha | Cortes del 1 dic a las 02:00 y a las 23:00: el front los pone en dos turnos (30 nov y 1 dic) y el back en el mismo (`2026-12-01T3`). `TURNO_SQL` en `server/wip.js`, `claveTurno` en `src/lib/wip.ts` | **Al cargar el de las 23:00 se vacían las piezas del de las 02:00**, que era el último de su turno. Queda su resumen |
| D11 | **Retenida dentro de reparación.** Para el back, `HOLD-R_ICT` y `HOLD-B28M` están en reparación; para el front son Hold | `enRep` en `server/hxh.js`, `estadoOf` en `src/lib/wip.ts` | Entradas y salidas de reparación no cuadran con el conteo de Reparación de la pantalla |
| D12 | Regla de reparación escrita dos veces en el back | `cruceRep` y el SQL de `server/base.js` | Hoy coinciden |
| D13 | Regla de armado terminado escrita cuatro veces | `server/hxh.js`, el SQL de `server/base.js`, `src/lib/wip.ts` y `src/areas/wip/hxhReport.ts` | Hoy coinciden |
| D14 | Metas por defecto repetidas (95, 10, 0) | `METAS` en `server/base.js` y dentro de `/api/base`; `src/lib/tcqs.ts` | Hoy coinciden |

Las diferencias D1, D2 y D4 a D10 están en [AUDIT_FRONT.md](AUDIT_FRONT.md#discrepancias-con-la-definición-de-negocio).

## Qué falta para calcular en el back

| Métrica | Qué está guardado | Qué falta |
| --- | --- | --- |
| Yield (FPY, Final, RTY) | Día × modelo × estación | Desglose por tester y por orden (las órdenes van como lista, sin cantidades) |
| NDF por estación | 2do pase | `FAIL_QTY`: sin él no se separan real y pendiente |
| NDF por unidad y Pareto de códigos | Nada | El FirstFail completo |
| WIP | Resumen de todos los cortes; seriales solo del último corte de cada turno | Alcanza para el estado actual |
| HxH | Movimientos con serial y totales por hora | Alcanza. Depende de cargar un WIP cada hora |
| Pareto de fallas | QC completo, sin datos personales ni de proveedor | Alcanza |
| QM y Data Analysis | Nada | Los archivos completos |

## Datos y tablas

- Tablas en `docs/BASE_DE_DATOS.md`. Las crea y ajusta `server/base.js` **cada vez que arranca**; no hay migraciones con versión.
- **Aquí choca con Alembic:** dos sistemas no pueden mandar sobre las mismas tablas.
- Ya existen vaciado, retención, respaldo general y respaldo automático antes de borrar un rango de Yield (`/api/base`). El vaciado del WIP **borra** `wip_hxh` viejo: no lo archiva.
- Hay una sola configuración. No existe la idea de «local» o «sandbox».

## Código muerto o duplicado

| Qué | Evidencia | Propuesta | Riesgo |
| --- | --- | --- | --- |
| Tabla `fallas` y su índice | Ningún `select`, `insert` ni `delete` en `server`. Sin uso desde 2.9 | **Mantener hasta confirmar** | **Alto si tiene datos:** revisar en producción y respaldar antes |
| Columna `usuarios.ml` | Solo la crea `server/base.js` y la revisa `server/check.js` | Mantener hasta confirmar | Bajo |
| Reglas repetidas en SQL (D12, D13) | El llenado inicial solo corre si faltan datos | Mantener | Ninguno |
| `docs/endpoints.*` y `docs/arquitectura.*` | Todavía mencionan Pallets, que ya no existe | Actualizar | Ninguno |

No hay funciones del servidor sin uso. `totp`, `TOTAL_COLUMNAS`, `MAX_ADJUNTO` y `TIPOS_COMENTARIO` se exportan sin necesidad, pero se usan en su archivo.

## Seguridad y confidencialidad

- La sesión es una cookie firmada con `SESSION_SECRET` y validada contra la tabla `sesiones`. Un segundo servicio tendría que validar lo mismo.
- Las piezas y movimientos guardados **llevan serial**. Archivarlos por más tiempo sube lo que se expone si alguien entra a la base.
- Del QC no se guarda quién reparó, proveedor, fecha ni lote. Una ingesta de archivo completo debe descartarlos antes de escribir.

## No verificado

La base de producción, Render, Neon y archivos reales: no tengo acceso. Los conteos y el uso real de las tablas hay que confirmarlos ahí.
