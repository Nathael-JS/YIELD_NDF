# Robot del sitio externo

Corre en la laptop de planta, no en el servidor. Se rehace por partes; esta es la **parte 1**:

- **Vista en vivo:** cada 3 s pregunta a Line Control si hay una vista por abrir. un administrador escribe una dirección en **Robot → Vista en vivo**. El robot la abre en un Chromium sin ventana y manda lo que ve (un JPEG cada ~0.4 s); el panel manda clics, rueda, teclas y texto. Si la página no se alcanza, el panel dice «No se alcanzó» con el motivo.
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

## Probar primero

```bash
npm run probar -- https://dirección-del-sitio
```

Dice si alcanza Line Control y si alcanza el sitio, y guarda la entrada en `trabajo/entrada.png` para verla en la laptop. Si Line Control no se alcanza, imprime el motivo:

- `ENOTFOUND`: la dirección de `LINE_CONTROL_URL` está mal escrita o la red no la resuelve.
- `ECONNREFUSED` o `ETIMEDOUT`: la red de planta no deja salir; si usa proxy, Node no pasa por él.
- Un error de certificado: la red revisa el tráfico con su propio certificado.

## Correr

```bash
npm start
```

Si no alcanza Line Control, la consola imprime el motivo. Si el panel dice «El robot no ha respondido», revisa esta consola.

Para que arranque solo con Windows, usa el Programador de tareas con «Al iniciar sesión». El programa es `node`, los argumentos son `--env-file=.env worker.mjs` y la carpeta de inicio es `robot`.

## Límites

- Una sola vista en vivo a la vez; se cierra sola si nadie la mira en 60 s o a los 30 min.
- Los archivos bajados se acumulan en la laptop; hay que borrarlos a mano.
