import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { build, defineConfig, loadEnv, type Rolldown } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// la versión de la app (para «Novedades»): solo el número, no todo el package.json en el navegador
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// OCR de rutas (Base de datos → Rutas): el worker, el núcleo y el idioma se sirven desde /ocr (la CSP no deja cargarlos de un CDN).
// Se copian a public/ocr (fuera de git) al arrancar Vite; solo se descargan cuando un administrador lee una imagen.
const ocr = { name: 'ocr', buildStart() {
  mkdirSync('public/ocr', { recursive: true });
  for (const [de, a] of [['tesseract.js/dist/worker.min.js', 'worker.min.js'], ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
    ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'], ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz']]) copyFileSync(`node_modules/${de}`, `public/ocr/${a}`);
} };

// El HTML descargable de Subensambles es una página aparte, en un solo script: se compila aquí y la app lo recibe como texto (`import('virtual:informe')`).
const informe = { name: 'informe', resolveId: (id: string) => (id === 'virtual:informe' ? '\0informe' : undefined), async load(id: string) {
  if (id !== '\0informe') return;
  const [r] = [await build({ configFile: false, publicDir: false, logLevel: 'error', plugins: [react()], define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: 'src/informe/subensambles.tsx', formats: ['iife'], name: 'informe' } } })].flat() as Rolldown.RolldownOutput[];
  return `export default ${JSON.stringify(r.output[0].code)}`;
} };

// en desarrollo la API la sirve `npm start` (server/index.js) en el puerto 3001
export default defineConfig({
  plugins: [react(), tailwindcss(), ocr, informe], define: { __VERSION__: JSON.stringify(version), __PLANTA__: JSON.stringify(loadEnv('production', '.', 'PLANTA').PLANTA ?? '') }, server: { proxy: { '/api': 'http://localhost:3001' } },
  // los dos pesados (PDF y la escena 3D del login) se cargan aparte, solo cuando se usan
  build: { chunkSizeWarningLimit: 1300 },
});
