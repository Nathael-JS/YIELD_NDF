# Yield Control

App web para cargar, comparar, validar y cruzar los archivos de prueba de producción (TCQS, DATA ANALYSIS, QM) y ver yield, WIP, unidades y Pareto de fallas. Los archivos se leen en el navegador; a la base solo llega lo que se guarda (resúmenes, piezas del WIP, reparaciones y el último total de subensambles): [qué se guarda](docs/BASE_DE_DATOS.md).

## Uso

```bash
npm install
```

```bash
npm run dev
```

Abre http://localhost:5173, usa el botón de la cuenta de prueba (solo sale en desarrollo; con base, pon `DEMO=1`) o tu cuenta, y carga el TCQS (.csv o .xlsx) y el Excel del build con el BOM de Juliet.

```bash
npm test
```

```bash
npm run build
```

## Estructura

```
src/
  components/ui.tsx      componentes del sistema de diseño (botones, menú, KPIs, login…)
  components/charts.tsx  gráficas SVG (Pareto, barras, tendencia, histograma, dispersión)
  styles/                tokens.css (claro/oscuro), yc.css (componentes), app.css (páginas)
  lib/                   lectura de archivos, cálculos del TCQS y escalas de gráficas, con sus pruebas
  pages/                 una página por ruta
  store.ts               sesión, archivos e historial
```

## Neon y Render

1. En [Neon](https://neon.tech) crea un proyecto y copia su *connection string* (`postgres://…`).
2. En Render: **New → Blueprint** con este repositorio. Lee `render.yaml` y crea el servicio `yield-control`. En **Environment** pon `DATABASE_URL` (la cadena de Neon), `ADMIN_USER` (correo de la cuenta principal, super administrador) y `ADMIN_PASSWORD` (contraseña **temporal** para crearla: al primer inicio pide cambiarla y configurar el MFA; después bórrala de Render). Nunca pongas contraseñas en el repositorio. `SESSION_SECRET` la genera Render.

Si al entrar sale «respondió una página y no la API», el servicio de Render es un **Static Site**: crea el Web Service con el Blueprint y borra el sitio estático.

**Cuentas:** la de prueba (`demo`) solo existe si el servidor tiene `DEMO=1`; sin ella se desactiva al arrancar. Los administradores manejan las demás en **Cuentas** (menú superior).
3. La tabla `yield_resumen` se crea sola al arrancar. Sin `DATABASE_URL` la app funciona igual y los botones de Neon avisan que falta.

En local, con un Postgres o la misma cadena de Neon:

```bash
DATABASE_URL=postgres://… ADMIN_USER=admin ADMIN_PASSWORD=una-clave-larga npm start
```

```bash
npm run dev
```

`npm run dev` reenvía `/api` al servidor del puerto 3001.

## PostgreSQL sin depender de Neon

El servidor usa `pg` con una sola variable, `DATABASE_URL`: sirve cualquier PostgreSQL 13 o más nuevo (Neon, Render Postgres, Supabase, AWS RDS o uno propio). Las tablas se crean solas al arrancar.

1. Crear la base y un usuario solo para la app (no el dueño del servidor):

```sql
create user yield_app with password 'una-clave-larga';
create database yield owner yield_app;
```

2. Poner en Render `DATABASE_URL=postgres://yield_app:…@host:5432/yield` (con `?sslmode=require` si la base está fuera de Render).
3. Pasar los datos desde Neon (una vez):

```bash
pg_dump --no-owner --no-acl "$NEON_URL" | psql "$NUEVA_URL"
```

4. Respaldo diario (cron del servidor o un Cron Job de Render):

```bash
pg_dump -Fc "$DATABASE_URL" -f yield-$(date +%F).dump
```

Restaurar: `pg_restore --clean --no-owner -d "$DATABASE_URL" yield-AAAA-MM-DD.dump`.

## Documentos

- Plan de trabajo y fórmulas: [PLAN.md](docs/PLAN.md)
- Versiones: [CHANGELOG.md](docs/CHANGELOG.md)
- Errores encontrados y cómo se corrigieron: [ERRORES.md](docs/ERRORES.md)
- Mejoras hechas, cómo y con qué; pendientes: [MEJORAS.md](docs/MEJORAS.md)
- Base de datos en PostgreSQL (crear, desplegar, respaldar y limpiar): [BASE_DE_DATOS.md](docs/BASE_DE_DATOS.md)
- Subensambles por empacar: [modelo y KPIs](docs/subensambles/DATA_MODEL.md), [supuestos](docs/subensambles/ASSUMPTIONS.md), [diseño](docs/subensambles/DESIGN.md) y [pruebas](docs/subensambles/TESTS.md)
- WIP: [WIP.md](docs/WIP.md) y la fase 2, [WIP2.md](docs/WIP2.md)

## Verificar la base y la API

`npm run check` revisa, **solo lectura**, la base de `DATABASE_URL`: las tablas y columnas que espera la app, el índice, las filas por tabla, los respaldos vencidos y las cuentas (cuántas, administradores, con o sin MFA), sin mostrar datos ni secretos. Con `-- --api https://…` revisa también los endpoints públicos de un servidor: `/api/salud`, que todo lo demás pida sesión (401), y los rechazos 405 y 415. No prueba contraseñas, para no activar el límite de intentos por IP.

```
DATABASE_URL=… npm run check
npm run check -- --api https://tu-servicio.onrender.com
```

En Render: *Shell* del servicio → `npm run check` (ya tiene `DATABASE_URL`). Sale con código 1 si algo falla.
