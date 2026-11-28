import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// la versión de la app (para «Novedades»): solo el número, no todo el package.json en el navegador
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// OCR de rutas (Base de datos → Rutas): el worker, el núcleo y el idioma se sirven desde /ocr (la CSP no deja cargarlos de un CDN).
// Se copian a public/ocr (fuera de git) al arrancar Vite; solo se descargan cuando un administrador lee una imagen.
const ocr = { name: 'ocr', buildStart() {
  mkdirSync('public/ocr', { recursive: true });
  for (const [de, a] of [['tesseract.js/dist/worker.min.js', 'worker.min.js'], ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
    ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'], ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz']]) copyFileSync(`node_modules/${de}`, `public/ocr/${a}`);
} };

// en desarrollo la API la sirve `npm start` (server/index.js) en el puerto 3000
export default defineConfig({
  plugins: [react(), ocr], define: { __VERSION__: JSON.stringify(version) }, server: { proxy: { '/api': 'http://localhost:3000' } },
  // los dos pesados (PDF y la escena 3D del login) se cargan aparte, solo cuando se usan
  build: { chunkSizeWarningLimit: 1300 },
});
