# Robot del sitio externo

Corre en la laptop de planta, no en el servidor. Cada minuto le pregunta a Line Control qué tareas hay y corre las que tocan. Cada corrida abre un Chromium sin ventana, entra al sitio, descarga o carga y cierra sesión. El resultado queda en Line Control → **Robot**.

## Qué guarda cada lado

- **Servidor:** las tareas, los pasos, la bitácora (nombre, tamaño y SHA-256 del archivo) y la huella del token del robot. La credencial del sitio nunca llega al servidor.
- **Laptop:** los archivos, en `descargas/<tarea>` y `salida/<tarea>` dentro de `ROBOT_DIR` (`trabajo` por omisión, fuera del repositorio), y las capturas de las fallas en `failures/`. Al servidor solo van el nombre de la captura y, de cada descarga, las filas y el nombre y tipo de cada columna, sin valores. Los cuadros de la vista en vivo pasan por la memoria del servidor y no se guardan; los archivos bajados en la vista quedan en `vivo/`.
- **Reintentos:** si una corrida falla, se repite hasta los reintentos de la tarea (2 por omisión). Cada intento entra y cierra sesión.
- **Salud:** el robot avisa al servidor cada minuto. `GET /api/health/scheduler` dice si está en marcha.
- **Contraseña:** solo está en `robot/.env` de la laptop. Si aparece en un mensaje de error, se cambia por `***` antes de anotarlo.

## Instalar (una vez)

Necesita Node 22 o más nuevo.

```bash
cd robot
npm install
npx playwright install chromium
cp .env.example .env
```

## Configurar

1. Llena `robot/.env`: `LINE_CONTROL_URL` y el usuario y la contraseña del sitio (`SITIO_USUARIO`, `SITIO_CLAVE`). El servidor no necesita ninguna variable para el robot.
   - **Vínculo:** la primera vez que arranca, el robot pide un token al servidor y lo guarda en `ROBOT_DIR/.token`. Desde ese momento solo ese robot entra. Para cambiar de laptop, un administrador pulsa «Desvincular» en **Robot → Acceso al sitio** y el siguiente robot que se conecte queda vinculado.
   - Revisa en **Acceso al sitio** que la fecha y la IP del vínculo sean las de la laptop. Si no, desvincúlalo y reinicia el robot.
2. En Line Control → **Robot**, un administrador crea las tareas, cada una con su horario, días, zona horaria, área y cada cuántos minutos corre.
3. En **Robot → Vista en vivo**, abre la dirección del login sin sesión. El navegador del robot se ve en el panel: haz clic, escribe y usa «Escribir usuario» y «Escribir contraseña». Cada acción queda como paso; pásalos a «Entrar» y guarda. Arma igual «Cerrar sesión» en **Acceso al sitio**.
4. Abre otra vista, ahora con sesión, y haz lo que hará la tarea: un clic que baja un archivo queda como «Descargar»; un clic en un campo de archivo queda como «Subir» (sin abrir el diálogo). Pasa los pasos a la tarea y guárdala.
5. «Cerrar sesión» en la vista corre los pasos de salir y cierra el navegador. Si nadie mira la vista por 60 s, o pasan 30 min, se cierra sola. Mientras está abierta, las tareas esperan.

## Correr

```bash
npm start
```

Para que arranque solo con Windows, usa el Programador de tareas con «Al iniciar sesión». El programa es `node`, los argumentos son `--env-file=.env worker.mjs` y la carpeta de inicio es `robot`.

## Límites

- Un solo robot a la vez. Con dos laptops, el servidor tendría que repartir las corridas con un candado.
- Una sola vista en vivo a la vez, unos 2 cuadros por segundo.
- Las capturas y descargas se acumulan en la laptop; hay que borrarlas a mano.
- Los archivos descargados se quedan en la laptop. Mandarlos a un servicio interno es otro paso, que se agrega cuando se sepa cuál es.
