# Robot del sitio externo

Corre en la laptop de planta, no en el servidor. Cada minuto le pregunta a Line Control qué tareas hay y corre las que tocan. Cada corrida abre un Chromium sin ventana, entra al sitio, descarga o carga y cierra sesión. El resultado queda en Line Control → **Robot**.

## Qué guarda cada lado

- **Servidor:** las tareas, la bitácora (nombre, tamaño y SHA-256 del archivo) y la credencial cifrada con AES-256-GCM. El servidor nunca la descifra.
- **Laptop:** los archivos, en `descargas/<tarea>` y `salida/<tarea>` dentro de `ROBOT_DIR` (`trabajo` por omisión, fuera del repositorio), y las capturas de las fallas en `failures/`. Al servidor solo van el nombre de la captura y, de cada descarga, las filas y el nombre y tipo de cada columna, sin valores. La captura del chequeo de una página sí va al servidor, que la borra a las 24 h.
- **Reintentos:** si una corrida falla, se repite hasta los reintentos de la tarea (2 por omisión). Cada intento entra y cierra sesión.
- **Salud:** el robot avisa al servidor cada minuto. `GET /api/health/scheduler` dice si está en marcha.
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
2. En Line Control → **Robot**, un administrador guarda la credencial del sitio y crea las tareas, cada una con su horario, días, zona horaria, área y cada cuántos minutos corre.
3. En **Robot → Sesión del sitio**, arma los pasos para entrar y salir (por ejemplo: ir a la dirección del login, usuario, contraseña, clic en «Entrar»).
4. En **Robot → Chequeo de una página**, escribe una dirección (http o https) y, si hace falta, marca «Con sesión». En el siguiente minuto aparecen sus controles con un selector y una vista previa (la captura se borra del servidor a las 24 h).
5. Con esos selectores arma los pasos de cada tarea: descargar (clic en el botón que baja el archivo) o subir (el archivo más nuevo de `salida/<tarea>` o uno por nombre).

## Correr

```bash
npm start
```

Para que arranque solo con Windows, usa el Programador de tareas con «Al iniciar sesión». El programa es `node`, los argumentos son `--env-file=.env worker.mjs` y la carpeta de inicio es `robot`.

## Límites

- Un solo robot a la vez. Con dos laptops, el servidor tendría que repartir las corridas con un candado.
- Las capturas y descargas se acumulan en la laptop; hay que borrarlas a mano.
- Los archivos descargados se quedan en la laptop. Mandarlos a un servicio interno es otro paso, que se agrega cuando se sepa cuál es.
