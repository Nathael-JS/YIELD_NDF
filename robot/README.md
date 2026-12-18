# Robot del sitio externo

Corre en la laptop de planta, no en el servidor. Se rehace por partes; esta es la **parte 1**:

- **En línea:** cada 30 s avisa a Line Control que está encendido. En **Robot** se ve «En línea» o «Desconectado» (sin aviso en 150 s).
- **Vista en vivo:** un administrador escribe una dirección en **Robot → Vista en vivo**. El robot la abre en un Chromium sin ventana y manda lo que ve (un JPEG cada ~0.4 s); el panel manda clics, rueda, teclas y texto. Si la página no se alcanza, el panel dice «No se alcanzó» con el motivo.
- **Credencial:** el usuario y la contraseña del sitio van solo en `robot/.env` (`SITIO_USUARIO`, `SITIO_CLAVE`). «Escribir usuario» y «Escribir contraseña» los escriben en el campo con foco sin que pasen por el servidor.
- **Archivos:** lo que se baje en la vista se queda en `vivo/` dentro de `ROBOT_DIR` (`trabajo` por omisión, fuera del repositorio).
- **Abierto:** el robot no usa token. Cualquiera que conozca la dirección de Line Control podría hacerse pasar por el robot; antes de manejar datos reales hay que volver a cerrarlo.

## Instalar (una vez)

Necesita Node 22 o más nuevo.

```bash
cd robot
npm install
npx playwright install chromium
cp .env.example .env
```

Llena `robot/.env` con `LINE_CONTROL_URL` y, si el sitio pide entrar, `SITIO_USUARIO` y `SITIO_CLAVE`.

## Correr

```bash
npm start
```

Para que arranque solo con Windows, usa el Programador de tareas con «Al iniciar sesión». El programa es `node`, los argumentos son `--env-file=.env worker.mjs` y la carpeta de inicio es `robot`.

## Límites

- Una sola vista en vivo a la vez; se cierra sola si nadie la mira en 60 s o a los 30 min.
- Los archivos bajados se acumulan en la laptop; hay que borrarlos a mano.
