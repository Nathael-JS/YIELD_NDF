# Robot del sitio externo

Corre en la laptop de planta, no en el servidor. Cada minuto le pregunta a Line Control qué tareas hay y corre las que tocan. Cada corrida abre un Chromium sin ventana, entra al sitio, descarga o carga y cierra sesión. El resultado queda en Line Control → **Robot**.

## Qué guarda cada lado

- **Servidor:** las tareas, la bitácora (nombre, tamaño y SHA-256 del archivo) y la credencial cifrada con AES-256-GCM. El servidor nunca la descifra.
- **Laptop:** los archivos, en `trabajo/descargas/<tarea>` y `trabajo/salida/<tarea>`. Esa carpeta no va al repositorio.
- **Contraseña:** solo existe descifrada en memoria durante la corrida. Si aparece en un mensaje de error, se cambia por `***` antes de anotarlo.

## Instalar (una vez)

Necesita Node 22 o más nuevo.

```bash
cd robot
npm install
npx playwright install chromium
cp .env.example .env
```

## Configurar

1. Llena `robot/.env`. `ROBOT_TOKEN` y `CREDENTIALS_KEY` deben ser los mismos que en el entorno del servidor (Render).
   - Para generar la llave: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
   - Para generar el token: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`.
2. En Line Control → **Robot**, un administrador guarda la credencial del sitio y crea las tareas, cada una con su horario y cada cuántos minutos corre.
3. Programa los pasos del sitio en `sitio.mjs`: `login`, `descargar`, `cargar` y `logout`. Mientras falte alguno, la corrida queda como error con el nombre del paso.

## Correr

```bash
npm start
```

Para que arranque solo con Windows, usa el Programador de tareas con «Al iniciar sesión». El programa es `node`, los argumentos son `--env-file=.env worker.mjs` y la carpeta de inicio es `robot`.

## Límites

- Un solo robot a la vez. Con dos laptops, el servidor tendría que repartir las corridas con un candado.
- El horario es la hora de la laptop.
- Los archivos descargados se quedan en la laptop. Mandarlos a un servicio interno es otro paso, que se agrega cuando se sepa cuál es.
