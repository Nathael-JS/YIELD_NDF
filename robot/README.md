# Robot del sitio externo

Corre en la laptop de planta, la única que alcanza el sitio. No pasa por Line Control ni por el panel: es un script de Playwright grabado con su grabadora (`codegen`).

- **Grabar:** `npm run grabar` abre un Chrome; tú das clics y escribes como siempre, y Playwright escribe el código de cada paso.
- **Correr:** `npm start` abre `SITIO_URL`, repite los pasos grabados y guarda lo que baje en `ROBOT_DIR` (`trabajo` por omisión, fuera del repositorio). Al final deja `ultima.png`, una captura de cómo quedó la página.
- **Credencial:** el usuario y la contraseña del sitio van solo en `robot/.env` (`SITIO_USUARIO`, `SITIO_CLAVE`). Si un error trae la contraseña, se imprime `***`.

## Instalar (una vez)

Necesita Node 22 o más nuevo.

```bash
cd robot
npm install
npx playwright install chromium
cp .env.example .env
```

Llena `robot/.env` con `SITIO_URL` y, si el sitio pide entrar, `SITIO_USUARIO` y `SITIO_CLAVE`.

## Probar que alcanza el sitio

```bash
npm start
```

Sin pasos grabados, solo abre la entrada: imprime «sitio alcanzado» con el código HTTP y el título, y guarda la entrada en `trabajo/ultima.png`. Si no la alcanza, imprime el motivo.

## Grabar los pasos

```bash
npm run grabar -- https://dirección-del-sitio
```

1. Entra, navega y descarga lo que necesites en el Chrome que se abre.
2. En la ventana del inspector, copia las líneas `await page…`, sin el `page.goto` inicial.
3. Pégalas en `robot.mjs`, entre las dos líneas `=====`.
4. Donde quedó tu usuario o tu contraseña escritos (`.fill('…')`), pon `SITIO_USUARIO` o `SITIO_CLAVE`. No guardes la contraseña en el archivo.
5. Corre `npm start`. Con `VER=1` en `.env` se abre la ventana y ves lo que hace.

## Que corra solo

Usa el Programador de tareas de Windows con la hora que quieras. El programa es `node`, los argumentos son `--env-file=.env robot.mjs` y la carpeta de inicio es `robot`.

## Límites

- Si el sitio cambia sus botones o textos, hay que volver a grabar.
- Los archivos bajados se acumulan en la laptop; hay que borrarlos a mano. Todavía no se suben a Line Control.
