# Base de datos PostgreSQL: despliegue

Cómo crear desde cero la base de Yield Control en PostgreSQL, conectarla y dejarla lista: en tu máquina, en Neon con Render, o en un servidor propio. También cómo comprobarla, respaldarla y dejarla limpia otra vez.

> Los valores de esta guía son de ejemplo. Las contraseñas y la cadena de conexión reales van **solo** en las variables del servidor (Render → Environment, o el archivo de entorno del servicio), nunca en el repositorio ni en un chat.

## Índice

1. [Cómo se conecta la app a la base](#1-cómo-se-conecta-la-app-a-la-base)
2. [Requisitos](#2-requisitos)
3. [Crear la base](#3-crear-la-base)
4. [Variables de entorno](#4-variables-de-entorno)
5. [Compilar y arrancar](#5-compilar-y-arrancar)
6. [Cuenta principal y MFA](#6-cuenta-principal-y-mfa)
7. [Tablas](#7-tablas)
8. [Despliegue en Render con Neon](#8-despliegue-en-render-con-neon)
9. [Respaldos y restauración](#9-respaldos-y-restauración)
10. [Entorno limpio](#10-entorno-limpio)
11. [Comprobaciones](#11-comprobaciones)
12. [Problemas comunes](#12-problemas-comunes)
13. [Servidor propio con Nginx](#13-servidor-propio-con-nginx)

---

## 1. Cómo se conecta la app a la base

```
Navegador ──► server/index.js ──► PostgreSQL
 (lee los         │  (API con sesión; DATABASE_URL vive solo aquí)
  archivos)       ▼
               dist/ (la app compilada)
```

- **Solo el servidor** habla con PostgreSQL, con `pg` y una sola variable: `DATABASE_URL`. La conexión, las tablas y `tx()` están en `server/base.js`. El navegador nunca ve la conexión.
- Los Excel y CSV **se leen en el navegador**. A la base solo llega lo que hace falta guardar: el resumen de Yield, los cortes de WIP, la estructura de flujo y las cuentas.
- **Al arrancar, el servidor crea las tablas** que falten y agrega las columnas nuevas (`create table if not exists` y `alter table … add column if not exists`). No hay migraciones que correr a mano.
- **Sin `DATABASE_URL`, la app funciona igual** con lo que carga cada equipo, y los botones que guardan en la base avisan que no hay conexión.
- **Si la base no responde al arrancar,** el servidor sigue en pie y `/api/salud` dice qué pasa.

## 2. Requisitos

| Qué | Versión |
|---|---|
| Node.js | 22 o más nuevo (Render usa `NODE_VERSION=22`) |
| PostgreSQL | 13 o más nuevo (Neon, Render Postgres, Supabase, RDS o uno propio) |
| npm | el que trae Node |

```bash
git clone https://github.com/Nathael-JS/YIELD_NDF.git
```
```bash
cd YIELD_NDF
```
```bash
npm ci
```

## 3. Crear la base

Como usuario `postgres`, una sola vez. Usa un usuario **solo para la app**, no el dueño del servidor, y cambia `CAMBIAR` por una contraseña larga:

```bash
sudo -u postgres psql -c "create role yield_app login password 'CAMBIAR'" -c "create database yield owner yield_app"
```

- La app crea las tablas sola en el paso 5; no hace falta ningún script SQL.
- Si al conectar sale `Peer authentication failed` o `password authentication failed`: en `pg_hba.conf`, cambia el método de las líneas `local` y `host 127.0.0.1/32` a `scram-sha-256` y reinicia:
  ```bash
  sudo systemctl restart postgresql
  ```

## 4. Variables de entorno

| Variable | Para qué | Ejemplo |
|---|---|---|
| `DATABASE_URL` | Conexión: `postgres://USUARIO:CLAVE@SERVIDOR:PUERTO/BASE`. Fuera de la red del servidor, agrega `?sslmode=require` | `postgres://yield_app:CAMBIAR@localhost:5432/yield` |
| `MIGRATION_URL` | Opcional (0.74): conexión del **dueño** de las tablas, solo para crearlas y migrarlas al arrancar, vaciar y compactar. Con ella, `DATABASE_URL` puede ser un usuario de permisos mínimos ([Dos usuarios](#dos-usuarios-074)) | `postgres://neondb_owner:…` |
| `ADMIN_USER` | Usuario de la **cuenta principal** (super administrador). Ningún otro administrador puede desactivarla ni quitarle el rol | `nombre.apellido@empresa.com` |
| `ADMIN_PASSWORD` | Contraseña **temporal** para crear la cuenta principal la primera vez. Después se borra | una clave larga |
| `APP_ENV` | Opcional (2.71): `sandbox` en un servidor de pruebas (Render y Neon): no guarda la historia por serial. Sin ella, sí | `sandbox` |
| `ENABLE_DISJUNCTIVE_GRAPH` | Opcional (2.80): `true` enciende el grafo disyuntivo de WIP. Sin ella, todo sigue igual |
| `EDITAR_RUTAS` | Opcional (2.87): `true` deja que un administrador cambie las rutas y los tiempos de WIP. Sin ella están en modo estático: solo se ven |
| `DEMO` | Opcional (2.55): `1` activa la cuenta de prueba `demo`, con contraseña pública. Sin ella se desactiva al arrancar y se cierran sus sesiones. Nunca en producción | vacío |
| `SESSION_SECRET` | Firma las sesiones. Sin ella, las sesiones se pierden al reiniciar. En Render se genera sola | 64 caracteres al azar |
| `PORT` | Puerto (Render lo pone solo) | `3001` |
| `LISTEN_HOST` | Opcional (0.78.1): en qué dirección escucha Node. `127.0.0.1` detrás de Nginx; sin ella, en todas | `127.0.0.1` |
| `NODE_ENV` | Con `production` (o en Render), las cookies van solo por HTTPS | `production` |

**Caracteres especiales en la contraseña de la base.** En `DATABASE_URL` hay que codificar `@ # / : % ? &`; por ejemplo, `Clave@2026#` se escribe `Clave%402026%23`. Para codificarla sin que quede en el historial:

```bash
read -rs CLAVE; node -e 'console.log(encodeURIComponent(process.argv[1]))' "$CLAVE"; unset CLAVE
```

Para generar un `SESSION_SECRET`:

```bash
node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))'
```

## 5. Compilar y arrancar

```bash
npm run build
```
```bash
DATABASE_URL='postgres://yield_app:CAMBIAR@localhost:5432/yield' ADMIN_USER=admin ADMIN_PASSWORD='Clave-Temporal-Larga' SESSION_SECRET='…' npm start
```

Abre `http://localhost:3001`. En el log debe salir:

```
Yield Control en el puerto 3001 con base de datos
Cuenta principal: admin creada; pedirá cambiar la contraseña y configurar el MFA
```

> Las variables escritas antes de `npm start` quedan en el historial de la terminal. En una máquina compartida, ponlas en un archivo `.env` (permisos `600`) en la carpeta de la app: `npm start` y `npm run check` lo leen solos. El archivo `.env` no se sube al repositorio.

## 6. Cuenta principal y MFA

**Cómo nace la cuenta principal.** En cada arranque:

- si la cuenta `ADMIN_USER` **no existe** y hay `ADMIN_PASSWORD`, se crea como administradora y con la contraseña marcada como temporal;
- si **ya existe** (por ejemplo, creada desde «Crear cuenta»), se activa como administradora y **conserva su contraseña**;
- sin `ADMIN_USER`, el log avisa «falta ADMIN_USER».

**Primer inicio de sesión:**

1. Entra con `ADMIN_USER` y la contraseña temporal.
2. La app pide cambiar la contraseña.
3. Luego pide vincular la app autenticadora (Google o Microsoft Authenticator) con el QR. El secreto **se guarda solo cuando el primer código de 6 dígitos es correcto**.
4. Borra `ADMIN_PASSWORD` del entorno: ya no hace falta.

**Las demás cuentas** se piden desde el login («Crear cuenta») y un administrador las activa en **Cuentas**. Los administradores siempre usan MFA.

**Dónde queda el MFA.** En la tabla `usuarios`, columna `mfa` (el secreto confirmado) y `mfa_nuevo` (uno en configuración). El MFA es **por base**: tu base local y la de Render tienen cada una su registro, y en el teléfono quedan dos entradas (conviene renombrarlas, por ejemplo «Yield local» y «Yield Render»).

> La columna `mfa` es tan sensible como una contraseña: con ella se generan códigos válidos. No la copies ni la compartas.

**Reiniciar el MFA (teléfono perdido o cambiado):**

- **Cualquier cuenta:** un administrador, en **Cuentas → Reiniciar MFA**. En el siguiente inicio de sesión vuelve a salir el QR.
- **La cuenta principal, si nadie más puede entrar:** directo en la base.
  ```bash
  psql "$DATABASE_URL" -c "update usuarios set mfa = null, mfa_nuevo = null where usuario = 'correo-de-la-cuenta-principal'"
  ```

**Para ver quién tiene MFA**, sin mostrar los secretos:

```bash
psql "$DATABASE_URL" -c "select usuario, activo, admin, mfa is not null as mfa from usuarios order by admin desc, usuario"
```

**Cuenta de prueba.** Solo existe con `DEMO=1` (2.55). Sin esa variable, el servidor la desactiva en cada arranque; lo que haya guardado se conserva.

**Límite de intentos:** en 15 minutos, 10 contraseñas o códigos incorrectos de una cuenta la bloquean, y 50 desde la misma dirección bloquean esa dirección. El límite por cuenta no aplica desde la dirección de su último ingreso, para que nadie la bloquee desde fuera. Se libera al pasar los 15 minutos.

## 7. Tablas

El servidor las crea al arrancar; `npm run check` revisa que estén todas con sus columnas.

| Tabla | Qué guarda |
|---|---|
| `usuarios` | Cuentas: usuario, nombre, contraseña cifrada, activo, administrador, contraseña temporal y MFA; **áreas** que usa (WIP y Yield; 0.74) y **departamento** (Calidad, Producto, Pruebas, IT, Producción) |
| `yield_resumen` | Resumen de Yield por día × modelo × estación (entradas, primer pase, primera falla, segundo pase y órdenes) |
| `fallas` | Sin uso desde 2.9 (queda por los datos guardados). Fallas del DATA ANALYSIS (2.8): fecha, línea, serial, modelo, orden, P/N, estación, código, descripción, cantidad, archivo y quién lo subió. Sin precios ni direcciones. Una fila por dueño × fecha × serial × estación × código × descripción × P/N |
| `reparaciones` | Fallas del reporte QC para el Reporte de fallas (2.9): hora de prueba y de reparación, serial, modelo, orden, estación, tester, línea, código, descripción, código RC, RefDes, P/N, archivo y quién lo subió. Sin quién reparó, proveedor, date code ni lote |
| `yield_cargas` | Cada carga de Yield: quién, cuándo, el rango de fechas, los totales y la congruencia |
| `yield_respaldos` | Respaldos de 7 días antes de reemplazar datos; se borran solos al vencer |
| `yield_modelos` | Modelos de Juliet (BOM) |
| `yield_comentarios` | Comentarios en las gráficas ampliadas: Gráficos de Yield y Reporte de fallas (`grafica` = `fallas\|gráfica\|desde\|hasta\|filtros`, los filtros como código corto) |
| `wip_cortes` | Cada WIP cargado: el resumen por estación × modelo; las piezas en proceso (`detalle`) y terminadas (`fin`) del último corte de cada turno (fecha + T1/T2/resto, y la madrugada cuenta con la noche del día anterior; las demás se vacían al llegar uno nuevo del mismo turno) |
| `wip_flujo` | Estructura de flujo (Process Stage → Board → Model → Station) del reporte de yield W48. Se **siembra sola** al arrancar si está vacía (`server/semilla/flujo.json`) y no se vuelve a cargar |
| `wip_rutas` | Rutas de flujo (línea, reparaciones, retornos, saltos y, desde la 2.85, `modelos`: quién la sigue; sin él es general). Se siembran las cuatro generales (`server/semilla/rutas.json`); un administrador agrega más desde la imagen del MES o un `.txt` |
| `wip_hxh` | HxH: una fila por serial que cambió entre un corte y el siguiente (de qué estación, a cuál, y a qué hora llegó). Solo se escribe al guardar el corte más reciente ([HxH.md](HxH.md)) |
| `accesos` | Acceso compartido (0.61): quién (lector) ve los WIP y el Yield de quién (dueño); `pedido` hasta que un administrador lo da |
| `ajustes` | Ajustes del sistema: el recordatorio de carga del WIP (activo y cada cuántos minutos) y, desde 0.73, `metas` (meta FPY y mínimo de entradas; las cambia un administrador en Base de datos) y, desde 2.19, `robot_latido` (último aviso del robot, versión de Playwright y si Chromium está listo). Desde 2.24 el robot no guarda nada más: `robot_mapa`, `robot_login` y `robot_vinculo` se borran al arrancar, y desde 2.25 también `robot_latido` |
| `avisos` | Avisos a todos (vaciado programado): hacen brillar la campana; `usuarios.avisos_limpios` guarda cuándo vació cada quien la suya |
| `comentarios` | Caja de comentarios: feedback, recomendaciones y fallos de cada cuenta, con su estado |
| `comentario_archivos` | Adjuntos de los comentarios (imágenes y Excel, 2 MB c/u, hasta 3): se borran con su comentario y en el vaciado a los 90 días |
| `sesiones` | Sesiones abiertas (0.63): la cookie solo vale si su sesión sigue aquí; cerrar sesión o restablecer la contraseña la borra. Desde 0.67 guarda IP, navegador y última actividad (Sesiones activas); desde 0.68, `pantalla` marca las sesiones de solo lectura de una TV |
| `intentos` | Intentos fallidos de entrar, por cuenta (`cuenta`, 2.55; 10 en 15 min bloquean) y por dirección (50); se limpian solos al día |
| `wip_hxh_dias` | HxH por día (0.66): por usuario y hora, piezas que avanzaron, terminaron y se movieron,, en proceso, y las que entraron y salieron de reparación (`rep_in`, `rep_out`; 2.31, null = hora anterior sin ese dato). Se suma con cada WIP; el vaciado no la borra (Comparativas y días anteriores) |
| `wip_sub_dias` | Subensambles por día (2.32): por usuario, día, modelo y orden, piezas en stock, proceso, reparación, retenidas, consumidas y sin iniciar (null = sin WIP por orden), con la hora del WIP y de los vínculos usados. Sin series. La última carga del día reemplaza a la anterior |
| `wip_vinc_cargas` | Total de cada carga de vínculos (2.46): por usuario y corte (la fecha más reciente del archivo), piezas en STOCKIN y en ASSY. Sin series ni órdenes. El mismo corte se guarda una vez |
| `wip_totales` | Último total de subensambles y el anterior (2.48), por usuario y corte: nombre, hora de carga y las 9 columnas que se usan, **con series**. Solo los lee su cuenta desde la app; al guardar uno nuevo se borra el más viejo de los tres. Entra en el respaldo general |
| `wip_vinculos` | Vínculos de subensambles ya sumados (2.78): una fila por usuario con nombre, hora de carga y las 6 columnas que se usan, **con series**. Solo los lee su cuenta; hasta 200,000 piezas. Se borran con «Borrar archivo» o con la cuenta. Entra en el respaldo general |
| `archivos_cuenta` | Último archivo de cada reporte de Yield y WIP (2.87): una fila por cuenta y tipo (llave primaria `dueno`, `tipo`) con nombre, hora de carga y las columnas que se usan, **con series**. Solo lo lee su cuenta. `dueno` es llave foránea a `usuarios`: se borra con la cuenta. No entra en el respaldo general (se vuelve a cargar); «Borrar todo» sí lo quita |
| `pantallas` | Pantallas de piso (0.67, en pruebas): qué vista muestra cada una, de qué usuario, la etapa, el mensaje, quién la creó, la huella de su enlace (0.68, nunca la llave) y cuándo se vio por última vez. Máximo 8 |
| `uso` | Visitas por día y página (2.43), **sin usuario**. Se borran a los 90 días y no entran en el respaldo general. Lo que cada quien suele abrir se queda en su navegador |
| `ml_ejemplos` | ML (0.71, experimental): ejemplos confirmados con su tipo y **solo rasgos** (palabras de los encabezados y formas como `A9`), nunca valores; tope de 5000. Desde 2.40 aprende de cada carga correcta y `usuarios.ml` ya no se usa. Su calidad y los ejemplos dudosos se ven y se borran en Base de datos (0.72) |
| `ml_modelos` | Versiones del clasificador (2.75): los `id` de los ejemplos con los que aprende cada una, sus aciertos, su precisión y cobertura por familia, si entró, quién y cuándo. La que está en uso va en `ajustes`, clave `ml_modelo`; sin ella, todo ejemplo cuenta al instante. Entra en el respaldo general y no se borra con los datos |
| `familias_archivo` | Catálogo de familias de archivo (2.69): clave (la del reporte, o `X_…` si es nueva), nombre, área, `es_wip_madre` (solo una puede serlo), `es_pesada` y las columnas con sus otros nombres. **Solo nombres de columnas**, nunca datos. La cambia un administrador; entra en el respaldo general y no se borra con los datos |
| `ingesta_trabajos` | Guardados en segundo plano (2.70): dueño, tipo, código y respuesta de cada uno, **sin las filas del archivo**. Uno sin terminar cuando arranca el servidor se marca como interrumpido. Se borran a los 7 días y no entran en el respaldo general |
| `eventos_serial` | Historia por serial (2.71): por usuario y fuente (la clave de la familia), serial, modelo, orden, etapa, tipo (entrada, salida o falla) y hora. **Con series.** Una pieza que no se movió no agrega filas. `contra`: la hora con la que se compara en su propio archivo. `archivos`: cuáles la trajeron. **No va en el respaldo general** y borrar todo no la toca: respáldala con `pg_dump` y vacíala en Limpieza por tabla |
| `eventos_serial_historico` | Lo archivado de `eventos_serial` (2.72), con la fecha en que se archivó. **Con series.** No va en el respaldo general ni caduca ([ARCHIVADO.md](ARCHIVADO.md)) |
| `archivado_corridas` | Cada simulacro y cada archivado (2.72): días, fecha límite y conteos de antes y después. Sin series |
| `conflictos` | **Vista**, no tabla (2.71): lo que no cuadra entre el WIP y los demás archivos de la misma cuenta. Se calcula al leerla. Las fallas del QC las toma de `reparaciones` |

**Qué no se guarda nunca:** precios unitarios, direcciones de clientes, pedimentos ni cuentas. Esos datos se quedan en el navegador de quien carga el archivo.

## 8. Despliegue en Render con Neon

1. En [Neon](https://neon.tech), crea un proyecto y copia su *connection string* (`postgres://…?sslmode=require`).
2. En Render: **New → Blueprint** con este repositorio, rama `main`. Lee `render.yaml` y crea el **Web Service** `yield-control` (Node). No uses un *Static Site*: no tiene servidor y la API respondería con la página.
3. En **Environment** del servicio:
   - `DATABASE_URL`: la cadena de Neon;
   - `ADMIN_USER`: el correo de la cuenta principal;
   - `ADMIN_PASSWORD`: una contraseña temporal;
   - `SESSION_SECRET`: Render la genera sola.
4. Espera el deploy («Live») y abre `https://<servicio>.onrender.com/api/salud`. Debe responder JSON con `"base": true`.
5. Entra con la cuenta principal, cambia la contraseña y vincula el MFA. Luego **borra `ADMIN_PASSWORD`** en Render.

**Con PostgreSQL propio en lugar de Neon:** crea la base como en el paso 3 y pon su cadena en `DATABASE_URL`. Para pasar los datos desde Neon (una vez):

```bash
pg_dump --no-owner --no-acl "$NEON_URL" | psql "$NUEVA_URL"
```

## 9. Respaldos y restauración

**Respaldo** (diario, con cron del servidor o un Cron Job de Render):

```bash
pg_dump -Fc "$DATABASE_URL" -f yield-$(date +%F).dump
```

**Restaurar:**

```bash
pg_restore --clean --no-owner -d "$DATABASE_URL" yield-AAAA-MM-DD.dump
```

- El respaldo incluye la columna `mfa`: guárdalo cifrado o en un lugar con acceso restringido.
- Al restaurar en otra base, el MFA viaja con él y sirve la misma entrada del teléfono.
- Aparte, la app guarda **respaldos de 7 días** en `yield_respaldos` antes de reemplazar datos de Yield (Base de datos → Respaldos). No sustituyen a `pg_dump`.

## 10. Entorno limpio

**Opción A: vaciar los datos y conservar las cuentas.** Es la recomendada para volver a probar. Primero saca un respaldo (paso 9); después:

```bash
psql "$DATABASE_URL" -c "truncate yield_resumen, yield_cargas, yield_respaldos, yield_modelos, yield_comentarios, wip_cortes, wip_hxh, accesos, ajustes, avisos, comentarios, comentario_archivos, pallet_cargas, pallet_tarimas, pallet_items restart identity"
```

**Opción B: borrar la base completa.** Se pierde todo, incluidas las cuentas y el MFA:

```bash
sudo -u postgres psql -c "drop database yield" -c "create database yield owner yield_app"
```

Al arrancar, la app vuelve a crear las tablas, la cuenta principal (paso 5), la estructura de flujo y la ruta base.

**Pruebas:** `npm test` no toca la base; usa datos inventados. Para probar la app completa en local, usa **otra** base (por ejemplo `yield_pruebas`) y bórrala al terminar. Nunca dejes en ella datos reales de producción.

## 11. Comprobaciones

| Qué | Cómo | Resultado esperado |
|---|---|---|
| La app responde | `curl -s http://localhost:3001/api/salud` | `{"servidor":true,"base":true,…}` |
| Tablas, columnas, índice y cuentas | `DATABASE_URL=… npm run check` | todo `OK` (es **solo lectura**; sale con código 1 si algo falla) |
| La API pide sesión | `npm run check -- --api https://<servicio>.onrender.com` | `/api/salud` abierto, lo demás 401, y los rechazos 405 y 415 |
| Tablas creadas | `psql "$DATABASE_URL" -c "\dt"` | las tablas de la sección 7 |
| Los datos se guardan | cargar un WIP, reiniciar el servidor y abrir el Dashboard | el corte sigue ahí |

En Render: *Shell* del servicio → `npm run check` (ya tiene `DATABASE_URL`).

> `npm run check` no prueba contraseñas, para no activar el límite de intentos.

## 12. Problemas comunes

| Síntoma | Causa | Solución |
|---|---|---|
| `TypeError: Invalid URL` al arrancar | La contraseña de `DATABASE_URL` tiene `@ # / : % ? &` | Codifícala (paso 4) |
| `ECONNREFUSED 127.0.0.1:5432` | PostgreSQL no está corriendo | `sudo systemctl start postgresql` |
| `password authentication failed` | Usuario o clave mal, o `pg_hba.conf` en `peer` | Paso 3 |
| `database "…" does not exist` | No se creó la base | Paso 3 |
| `no pg_hba.conf entry … SSL off` o `connection is insecure` | La base pide SSL | Agrega `?sslmode=require` a `DATABASE_URL` |
| «El servidor respondió una página y no la API» | En Render el servicio es un Static Site | Crea el Web Service con el Blueprint (paso 8) y borra el sitio estático |
| `/api/salud` dice `"base": false` | Falta `DATABASE_URL` o la base no respondió al arrancar | Revisa la variable y el log («No se pudo preparar la base: …») |
| «Cuenta principal: … no existe» en el log | Falta `ADMIN_PASSWORD` la primera vez | Ponla, reinicia, entra y luego bórrala |
| Todos salen de su sesión al reiniciar | Falta `SESSION_SECRET` | Ponla en el entorno (Render la genera) |
| El código de 6 dígitos no pasa | Hora desfasada, o la entrada del teléfono es de otra base | Revisa `timedatectl` (`System clock synchronized: yes`) y la hora automática del teléfono; o reinicia el MFA (paso 6) |
| «Demasiados intentos. Espera 15 minutos.» | 10 contraseñas incorrectas de la cuenta, o 50 desde la misma dirección | Espera 15 min |
| La página sale en blanco | Falta compilar | `npm run build` |
| «Archivo demasiado grande (máx. 5 MB)» al guardar | El cuerpo de la petición pasa de 5 MB | Un WIP guarda hasta 25,000 piezas por corte |

## 13. Servidor propio con Nginx

Cómo correr la app sin Render ni Neon: Nginx al frente, Node como servicio y PostgreSQL en el mismo servidor. Diagrama: [servidor-propio.html](servidor-propio.html). Los endpoints y las tablas son los mismos: [endpoints.html](endpoints.html).

```
Navegador / Pantalla TV ──HTTPS 443──▶ Nginx ──/api──▶ Node 127.0.0.1:3001 ──yc_app──▶ PostgreSQL 127.0.0.1:5432
                                         └── dist/ (la app compilada)
```

**1. PostgreSQL solo en el servidor.** En `postgresql.conf`, `listen_addresses = 'localhost'`. Crea el dueño de las tablas (`yield_owner`), el usuario limitado (`yc_app`) y la base. Cambia cada `CAMBIAR` por una clave larga distinta:

```bash
sudo -u postgres psql -c "create role yield_owner login password 'CAMBIAR'" -c "create role yc_app login password 'CAMBIAR'" -c "create database yield owner yield_owner"
```

Después, conectado a `yield` como `yield_owner`, corre los `grant` de [Dos usuarios](#dos-usuarios-074), cambiando `neondb` por `yield` y `neondb_owner` por `yield_owner`.

**2. Variables** en `/etc/yield-control.env` (dueño `root`, permisos `600`):

```bash
NODE_ENV=production
PORT=3001
LISTEN_HOST=127.0.0.1   # Node solo escucha dentro del servidor; sin ella, en todas las interfaces
DATABASE_URL=postgres://yc_app:CAMBIAR@localhost:5432/yield
MIGRATION_URL=postgres://yield_owner:CAMBIAR@localhost:5432/yield
SESSION_SECRET=…   # fijo: si cambia, todos vuelven a iniciar sesión
ADMIN_USER=…       # ADMIN_PASSWORD solo la primera vez; luego se borra
```

- `NODE_ENV=production` marca la cookie como `Secure`. En Render se activa sola; aquí no.
- Sin `SESSION_SECRET` fijo, cada reinicio cierra todas las sesiones.

**3. Node como servicio.** Primero el usuario del servicio: `sudo useradd --system yield`. Revisa con `which node` que la ruta de `ExecStart` sea la tuya.

Archivo `/etc/systemd/system/yield-control.service`:

```ini
[Unit]
Description=Yield Control
After=network.target postgresql.service

[Service]
User=yield
WorkingDirectory=/opt/yield-control
EnvironmentFile=/etc/yield-control.env
ExecStart=/usr/bin/node server/index.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now yield-control
```

**4. Nginx** (`/etc/nginx/sites-available/yield-control`). Node también sirve `dist/`, así que basta con mandarle todo.

Primero saca el certificado con solo el bloque del puerto 80 (`sudo certbot certonly --nginx -d yield.ejemplo.com`, o usa el de la empresa). Después agrega el bloque 443: si el certificado aún no existe, `nginx -t` falla.

```nginx
server { listen 80; server_name yield.ejemplo.com; return 301 https://$host$request_uri; }
server {
  listen 443 ssl;
  http2 on;   # nginx 1.25+; en versiones anteriores: listen 443 ssl http2;
  server_name yield.ejemplo.com;
  ssl_certificate     /etc/letsencrypt/live/yield.ejemplo.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/yield.ejemplo.com/privkey.pem;
  client_max_body_size 80m;   # el tope más alto de la app (Base de datos: restaurar)
  location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;   # fija la IP real: la app usa la primera para los intentos de login
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

- Usa `$remote_addr`, no `$proxy_add_x_forwarded_for`: con este último, quien llame podría inventar su IP y saltarse el límite de intentos de login.

**5. Firewall:** solo SSH, 80 y 443 abiertos; el 3001 y el 5432 cerrados hacia fuera. Permite SSH **antes** de activarlo, o pierdes el acceso al servidor:

```bash
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

**6. Respaldos:** Neon los hacía solo; aquí no. Programa el `pg_dump` del [paso 9](#9-respaldos-y-restauración) cada noche y copia el archivo **fuera del servidor**:

```bash
sudo install -d -o postgres -m 700 /var/backups/yield
```
```bash
# crontab -e del usuario postgres
30 2 * * * pg_dump -Fc yield -f /var/backups/yield/yield-$(date +\%F).dump && find /var/backups/yield -name '*.dump' -mtime +14 -delete
```

**7. Comprobar:**
- `ls /var/backups/yield` al día siguiente: debe haber un `.dump` (si no, el cron falló sin avisar).
- `https://yield.ejemplo.com/api/salud` responde JSON con `"base": true`.
- `curl http://IP-DEL-SERVIDOR:3001` desde otra máquina **no** responde.
- Inicias sesión, la cookie trae `Secure` y, al reiniciar el servicio, la sesión sigue abierta.

## Dueño de cada carga (0.61)

`wip_cortes`, `wip_hxh`, `yield_cargas` y `yield_resumen` tienen `dueno` (el usuario de la cuenta que cargó). Cada cuenta ve lo suyo, lo que le compartieron (`accesos`) y lo de antes de 0.61 que no tuvo dueño (`''`); un administrador ve todo. Al arrancar 0.61 por primera vez, el servidor asigna el dueño de lo que ya existe por el nombre visible de quien lo cargó y cambia las llaves: `yield_resumen (dueno, fecha, modelo, estacion)`, `wip_hxh (dueno, corte, serial)` y `wip_cortes` única por `(dueno, archivo, corte)`. Si en el registro aparece «Nombres repetidos», revisa a mano el dueño de las cargas viejas de esas cuentas:

```sql
select dueno, usuario, count(*) from wip_cortes group by 1, 2;
update wip_cortes set dueno = 'cuenta.correcta' where usuario = 'Nombre Repetido' and archivo = '…';
```

**Vaciado completo** (Base de datos, super administrador): borra los cortes WIP viejos (deja el último de cada dueño) y su HxH, los respaldos vencidos y los adjuntos de comentarios de más de 90 días. Antes, «Avisar a todos» deja un aviso con fecha en la campana.

## Respaldo general (0.66)

En **Base de datos** (super administrador):
- **Descargar respaldo general:** un `.json.gz` con todas las tablas de datos. No lleva cuentas, sesiones, intentos ni los respaldos de 7 días.
- **Borrar todos los datos:** libera espacio. Se quedan las cuentas, la estructura de flujo, las rutas, los ajustes y los accesos. Pide escribir BORRAR.
- **Cargar respaldo general:** reemplaza los datos por los del archivo, en una transacción (si falla, todo queda como estaba), y los contadores `id` siguen después del más alto cargado. Tope: 80 MB descomprimido.

## Limpieza por tabla y compactar (0.67)

En **Base de datos** (super administrador), «Limpieza por tabla» vacía solo las tablas elegidas. Antes descarga el respaldo general y deja la configuración: cuentas, estructura de flujo, rutas, ajustes y accesos. **Compactar la base** corre `VACUUM (FULL, ANALYZE)` tabla por tabla, para devolver el espacio de lo borrado: borrar solo lo marca como libre. Cada tabla queda bloqueada unos segundos mientras se reescribe.

## Métricas del servidor (2.73)

Solo lectura, con sesión y el área de cada una. Usan las fórmulas de `src/lib` y lo guardado en la base; un valor sin denominador llega en `null`.

| Ruta | Parámetros |
| --- | --- |
| `GET /api/v1/metrics/yield` y `/ndf` (área Yield) | `desde`, `hasta`, `archivo` |
| `GET /api/v1/metrics/pareto` (área Fallas) | `desde`, `hasta`, `archivo` |
| `GET /api/v1/metrics/wip` y `/hxh` (área WIP) | `id`, o `archivo` y `corte`; `ventana`: `T1`, `T2`, `8`, `12` o `24` |
| `GET` y `POST /api/wip/graph/tiempos` | Segundos por pieza de cada estación (2.82). Los lee quien tiene WIP; los cambia un administrador. Van en `ajustes`, clave `tiempos`. Solo con `ENABLE_DISJUNCTIVE_GRAPH` |
| `POST /api/ml/chat` | Asistente de WIP (2.84): `{ pregunta, contexto? }` → `{ tema, textos, tabla?, fuente?, acciones }`. `contexto` es el resumen del WIP, sin seriales. Pide el área WIP; 422 si no cuadra. No lee ni guarda nada en la base |
| `GET` y `POST /api/v1/parametros` | Todos los leen; los cambia un administrador. Van en `ajustes`, clave `parametros` |

- Sin fechas ni archivo, los últimos `ventana_dias` con datos. Sin corte, el último de la cuenta.
- NDF real y pendiente salen en `null`: `FAIL_QTY` no se guarda.
- Necesitan Node 22.18 o más nuevo, o arrancar con `npm start`. Con uno más viejo contestan 503 y lo demás sigue funcionando.
- El Pareto de 50 mil fallas tarda cerca de 1 segundo, y mientras tanto el servidor no atiende otra cosa: pide un rango si hay más.

## Conexiones de un archivo (2.74)

`POST /api/v1/ingest/similarity` recibe `{ archivo, filas: [[serial, modelo, orden], …] }`, hasta 50 mil filas distintas. Contesta, por cada reporte guardado, cuántos de esos seriales, modelos y órdenes ya tiene y cuántos seriales no dicen lo mismo.

- Compara con el último corte del WIP de cada cuenta, la historia por serial (también la archivada), el QC y el TCQS (que no trae seriales). Solo entran las áreas de la cuenta y los datos que puede ver.
- Las filas no se guardan. Con `guardar: true` (administrador) queda el resultado en `ajustes`, clave `conexion:<archivo>`, sin seriales. `GET` los lista y `accion: 'borrar'` los quita.
- Con 350 mil eventos y 50 mil filas tarda de 2 a 5 segundos.
- No compara vínculos, WIP por orden ni el total de subensambles.

## Dos usuarios (0.74)

La app ya no necesita permisos de dueño para trabajar: solo para crear y migrar tablas al arrancar, vaciar (`truncate`) y compactar (`vacuum`). Con dos usuarios, si alguien se llevara `DATABASE_URL` no podría borrar ni cambiar tablas.

1. En Neon → **Roles** → *New role*: `yc_app`. Copia su contraseña.
2. En Neon → **SQL Editor**, con el rol dueño (`neondb_owner`):

   ```sql
   grant connect on database neondb to yc_app;
   grant usage on schema public to yc_app;
   grant select, insert, update, delete on all tables in schema public to yc_app;
   grant usage, select, update on all sequences in schema public to yc_app;
   -- las tablas que la app cree después (al actualizarse) también
   alter default privileges for role neondb_owner in schema public grant select, insert, update, delete on tables to yc_app;
   alter default privileges for role neondb_owner in schema public grant usage, select, update on sequences to yc_app;
   ```

3. En Render → **Environment**:
   - `MIGRATION_URL`: la cadena actual (la de `neondb_owner`);
   - `DATABASE_URL`: la misma cadena con `yc_app` y su contraseña.
4. Guarda (Render reinicia) y abre `/api/salud`: debe decir `"base": true`. Prueba cargar un WIP y compactar en Base de datos.

**Para regresar:** borra `MIGRATION_URL` y pon otra vez la cadena del dueño en `DATABASE_URL`.

**Rama de pruebas:** en Neon → **Branches** → *Create branch* desde `main`. Su cadena va en un servicio de Render aparte (o en tu equipo), nunca en el de producción. **Restauración a un punto en el tiempo:** Neon → **Restore**: elige la hora antes del error; pruébala primero en una rama.
