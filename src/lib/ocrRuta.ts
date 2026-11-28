// Lee una ruta del diagrama de ruta del MES (captura de pantalla) en el navegador, sin mandar la imagen a ningún lado.
// 1. Busca las cajas azul claro de las estaciones. 2. La fila de arriba es la línea principal (se lee el nombre de cada caja con OCR,
// recortada y ampliada); las cajas de abajo son reparaciones: van con la estación que tienen encima (no hace falta leerlas).
// 3. Una línea verde diagonal de una estación a la reparación de otra columna es un retorno. Varias imágenes se pegan en orden.
// Los saltos (curva azul) y las líneas que pasan de una imagen a otra no se detectan: se agregan a mano en el texto.
import { rutaATexto, type Ruta } from './ruta.ts';

export interface Caja { x0: number; y0: number; x1: number; y1: number }
type Px = { data: Uint8ClampedArray; width: number; height: number };

const relleno = (d: Uint8ClampedArray, i: number) => Math.abs(d[i] - 208) < 30 && Math.abs(d[i + 1] - 233) < 25 && d[i + 2] > 225;
const verde = (d: Uint8ClampedArray, i: number) => d[i + 1] > 200 && d[i] < 190 && d[i + 2] < 190;

/** Cajas de estación (relleno azul claro, al menos 26×11 px), por manchas conectadas. */
export function cajas({ data, width: W, height: H }: Px): Caja[] {
  const visto = new Uint8Array(W * H), out: Caja[] = [], pila: number[] = [];
  for (let k = 0; k < W * H; k++) {
    if (visto[k] || !relleno(data, k * 4)) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    visto[k] = 1; pila.push(k);
    while (pila.length) {
      const q = pila.pop()!, x = q % W, y = (q - x) / W;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const v of [x > 0 ? q - 1 : -1, x < W - 1 ? q + 1 : -1, q - W, q + W]) if (v >= 0 && v < W * H && !visto[v] && relleno(data, v * 4)) { visto[v] = 1; pila.push(v); }
    }
    if (x1 - x0 > 25 && y1 - y0 > 10) out.push({ x0, y0, x1, y1 });
  }
  return out;
}

/** Fila de arriba (la línea) y las de abajo (reparaciones), cada una de izquierda a derecha. */
export function filas(cs: Caja[]) {
  const arriba = Math.min(...cs.map((c) => c.y0));
  const linea = cs.filter((c) => c.y0 - arriba < 15).sort((a, b) => a.x0 - b.x0);
  return { linea, reps: cs.filter((c) => !linea.includes(c)).sort((a, b) => a.x0 - b.x0) };
}

const cx = (c: Caja) => (c.x0 + c.x1) / 2;
/** La estación de la línea que está encima de una reparación (la de centro más cercano). */
export const encima = (linea: Caja[], r: Caja) => linea.reduce((m, c, i) => (Math.abs(cx(c) - cx(r)) < Math.abs(cx(linea[m]) - cx(r)) ? i : m), 0);

/** ¿Hay línea verde de la base de la caja `a` (línea) a la parte de arriba de `b` (reparación)? 85 % de los puntos, con 2 px de holgura. */
export function unidas({ data, width: W, height: H }: Px, a: Caja, b: Caja) {
  const [xa, ya, xb, yb] = [cx(a), a.y1 + 1, cx(b), b.y0 - 1], N = 40;
  let si = 0;
  for (let k = 4; k < N - 4; k++) {
    const x = Math.round(xa + ((xb - xa) * k) / N), y = Math.round(ya + ((yb - ya) * k) / N);
    let hay = false;
    for (let dy = -2; dy <= 2 && !hay; dy++) for (let dx = -2; dx <= 2 && !hay; dx++) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < W && Y < H && verde(data, (Y * W + X) * 4)) hay = true;
    }
    if (hay) si++;
  }
  return si / (N - 8) >= 0.85;
}

/** Distancia de edición (Levenshtein). */
export function distancia(a: string, b: string) {
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = nueva;
  }
  return fila[b.length];
}
/** Un nombre leído se ajusta a la estación conocida más parecida (hasta 2 letras de diferencia, 1 por cada 5 letras, y sin empate):
 * «SYS_ASSY_W1» → «SYS_ASSY_VI». Un nombre corto no se ajusta (FX no se vuelve FT). */
export function ajustar(t: string, conocidas: string[]) {
  if (!t || conocidas.includes(t)) return t;
  const cerca = conocidas.map((k) => [k, distancia(t, k)] as const).filter(([, d]) => d <= Math.min(2, Math.floor(t.length / 5))).sort((a, b) => a[1] - b[1]);
  return cerca.length && (cerca.length === 1 || cerca[0][1] < cerca[1][1]) ? cerca[0][0] : t;
}

/** Recorte de una caja, ampliado 4× con margen blanco; `bn`: en blanco y negro. */
function recorte(lienzo: HTMLCanvasElement, c: Caja, bn: boolean) {
  const z = document.createElement('canvas'), A = 4, M = 16, w0 = c.x1 - c.x0 - 2, h0 = c.y1 - c.y0 - 2;
  z.width = w0 * A + 2 * M; z.height = h0 * A + 2 * M;
  const g = z.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, z.width, z.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(lienzo, c.x0 + 2, c.y0 + 2, w0, h0, M, M, w0 * A, h0 * A);
  if (bn) {
    const d = g.getImageData(0, 0, z.width, z.height);
    for (let k = 0; k < d.data.length; k += 4) d.data[k] = d.data[k + 1] = d.data[k + 2] = 0.3 * d.data[k] + 0.59 * d.data[k + 1] + 0.11 * d.data[k + 2] < 150 ? 0 : 255;
    g.putImageData(d, 0, 0);
  }
  return z;
}

/** Lee la ruta de las imágenes (en orden) y la devuelve como el texto editable de Base de datos, con lo que hay que revisar.
 * `conocidas`: estaciones de la estructura y de las rutas guardadas, para ajustar lo que el OCR lea mal. */
export async function leerRuta(nombre: string, files: File[], conocidas: string[] = []) {
  const { createWorker, PSM } = await import('tesseract.js');
  // todo sale del propio servidor (public/ocr, copiado en vite.config.ts): la CSP no deja cargar nada de fuera
  const w = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false });
  try {
    await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_', tessedit_pageseg_mode: PSM.SINGLE_LINE });
    const r: Ruta = { model: nombre, estaciones: [], retornos: [], saltos: [] }, dudosas: string[] = [];
    for (const f of files) {
      const img = await createImageBitmap(f), lienzo = document.createElement('canvas');
      lienzo.width = img.width; lienzo.height = img.height;
      const g = lienzo.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, img.width, img.height), cs = cajas(px);
      if (!cs.length) { dudosas.push(`${f.name}: no se encontraron cajas de estación`); continue; }
      const { linea, reps } = filas(cs), nombres: string[] = [];
      for (const c of linea) {
        // dos lecturas (la original y en blanco y negro, ampliadas 4× con margen: el texto del MES es de ~9 px); vale la más segura
        const [x, y] = await Promise.all([false, true].map(async (bn) => (await w.recognize(recorte(lienzo, c, bn))).data))
          .then(([a, b]) => [a, b].sort((p, q) => q.confidence - p.confidence));
        const leido = x.text.replace(/[^A-Z0-9_]/g, '') || y.text.replace(/[^A-Z0-9_]/g, ''), t = ajustar(leido, conocidas);
        if (!t || (x.confidence < 70 && !conocidas.includes(t))) dudosas.push(`${t || '(sin texto)'} (${Math.round(x.confidence)} %)`);
        nombres.push(t || `ESTACION_${r.estaciones.length + nombres.length + 1}`);
      }
      for (const s of nombres) if (!r.estaciones.some((e) => e.station === s)) r.estaciones.push({ station: s, rep: false });
      const de = (i: number) => r.estaciones.find((e) => e.station === nombres[i])!;
      for (const rc of reps) {
        const j = encima(linea, rc);
        de(j).rep = true;
        linea.forEach((c, i) => { if (i !== j && unidas(px, c, rc)) r.retornos.push([`R_${nombres[j]}`, nombres[i]]); });
      }
    }
    return { texto: rutaATexto(r), dudosas };
  } finally { await w.terminate(); }
}
