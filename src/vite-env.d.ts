/** Versión de la app (package.json), la pone vite.config.ts. */
declare const __VERSION__: string;
/** Nombre de la planta (variable PLANTA al compilar); vacío si no está. */
declare const __PLANTA__: string;
/** El script del HTML descargable de Subensambles, ya compilado (vite.config.ts). */
declare module 'virtual:informe' { const js: string; export default js; }
