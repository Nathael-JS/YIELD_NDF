// Lee una ruta del diagrama de ruta del MES (captura de pantalla) en el navegador, sin mandar la imagen a ningún lado.
// 1. Busca las cajas azul claro de las estaciones. 2. La fila de arriba es la línea principal (se lee el nombre de cada caja con OCR,
// recortada y ampliada); las cajas de abajo son reparaciones: van con la estación que tienen encima (no hace falta leerlas).
// 3. Una línea verde diagonal de una estación a la reparación de otra columna es un retorno; un arco azul marino encima de la
// línea es un salto (un arco que sale por el borde de una imagen y entra por la siguiente también). 4. `validar()` compara cada
// imagen con las rutas guardadas: coincide, cambia (con sus diferencias) o es nueva (nombrada por su última estación antes de STOCKIN).
// No se detecta una línea verde que pasa de una imagen a otra: si la ruta guardada la tiene, se avisa como nota.
import type { Ruta } from './ruta.ts';

export interface Caja { x0: number; y0: number; x1: number; y1: number }
type Px = { data: Uint8ClampedArray; width: number; height: number };

const relleno = (d: Uint8ClampedArray, i: number) => Math.abs(d[i] - 208) < 30 && Math.abs(d[i + 1] - 233) < 25 && d[i + 2] > 225;
const verde = (d: Uint8ClampedArray, i: number) => d[i + 1] > 200 && d[i] < 190 && d[i + 2] < 190;
const marino = (d: Uint8ClampedArray, i: number) => d[i + 2] - d[i] > 50 && d[i] < 170 && d[i + 1] < 170;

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

/** Fila de arriba (la línea) y la de abajo (reparaciones), cada una de izquierda a derecha. Lo que queda entre las dos (pedazos de
 * una caja que el ruido de un JPG partió) se ignora. */
export function filas(cs: Caja[]) {
  const arriba = Math.min(...cs.map((c) => c.y0)), abajo = Math.max(...cs.map((c) => c.y0)), x = (a: Caja, b: Caja) => a.x0 - b.x0;
  const linea = cs.filter((c) => c.y0 - arriba < 15).sort(x);
  return { linea, reps: abajo - arriba < 40 ? [] : cs.filter((c) => abajo - c.y0 < 15).sort(x) };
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

/** Saltos: arcos azul marino encima de la línea, como pares de índices de `linea`. Se ignora una franja de 8 px sobre las cajas para
 * separar arcos que llegan a la misma estación; si aun así quedan juntos (3+ extremos), un extremo de en medio por el que el arco
 * pasa por arriba va al último (AOI2_T > ROUTER y X_RAY_T > ROUTER); si no, en cadena (AOI1_B > AOI2_B > SPI_T).
 * `salidas`/`entradas`: estaciones de donde sale un arco por el borde derecho / a donde llega uno que entra por el izquierdo (sigue en
 * otra imagen); un arco que toca un borde no se encadena: todas sus estaciones son salidas o entradas. `borde`: cuántas líneas azules
 * y verdes cruzan cada borde (la misma cuenta a la derecha de una imagen y a la izquierda de otra = son seguidas). */
export function arcos({ data, width: W }: Px, linea: Caja[]) {
  const out = { saltos: [] as [number, number][], salidas: [] as number[], entradas: [] as number[] };
  const lim = Math.min(...linea.map((c) => c.y0)) - 8;
  if (lim < 6) return out;
  const visto = new Uint8Array(W * lim), pila: number[] = [];
  const caja = (x: number) => (x < 4 ? -1 : x > W - 5 ? -2 : encima(linea, { x0: x, x1: x, y0: 0, y1: 0 }));
  for (let k = 0; k < W * lim; k++) {
    if (visto[k] || !marino(data, k * 4)) continue;
    const pts: number[] = [];
    visto[k] = 1; pila.push(k);
    while (pila.length) {
      const q = pila.pop()!, x = q % W, y = (q - x) / W;
      pts.push(q);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, v = Y * W + X;
        if (X >= 0 && X < W && Y >= 0 && Y < lim && !visto[v] && marino(data, v * 4)) { visto[v] = 1; pila.push(v); }
      }
    }
    if (pts.length < 15) continue;
    const xy = pts.map((q) => [q % W, Math.floor(q / W)] as const), arriba = Math.min(...xy.map(([, y]) => y));
    // extremos: donde el arco toca el borde de abajo de la zona, agrupados (o el borde de la imagen)
    // la punta de cada extremo: la orilla del grupo que se aleja del centro del arco (el tramo bajo de un arco ancho es largo)
    const xs = xy.map(([x]) => x), medio = (Math.min(...xs) + Math.max(...xs)) / 2;
    const ex = [...new Set(xy.filter(([x, y]) => y >= lim - 1 || x < 4 || x > W - 5).map(([x]) => x))].sort((a, b) => a - b)
      .reduce<number[][]>((g, x) => (g.length && x - g.at(-1)!.at(-1)! <= 6 ? g.at(-1)!.push(x) : g.push([x]), g), [])
      .map((g) => (g[0] + g.at(-1)! < 2 * medio ? g[0] : g.at(-1)!))
      .filter((x, i, a) => i === 0 || caja(x) !== caja(a[i - 1]));
    const idx = ex.map(caja);
    if (idx.includes(-1) || idx.includes(-2)) { // cruza de imagen
      for (const i of idx) if (i >= 0) (idx.includes(-1) ? out.entradas : out.salidas).push(i);
      continue;
    }
    const pasa = (x: number) => xy.some(([X, Y]) => Math.abs(X - x) <= 2 && Y <= arriba + (lim - arriba) / 2);
    for (let i = 0; i < idx.length - 1; i++) {
      const a = idx[i], b = i < idx.length - 2 && !pasa(ex[i + 1]) ? idx[i + 1] : idx.at(-1)!;
      if (a !== b) out.saltos.push(a < b ? [a, b] : [b, a]);
    }
  }
  return out;
}

/** Firma de los bordes: «azules·verdes» que cruzan la columna a 2 px de cada orilla (el riel cuenta como una azul). */
export function borde({ data, width: W, height: H }: Px) {
  const cuenta = (x: number, f: (d: Uint8ClampedArray, i: number) => boolean) => {
    let n = 0, antes = false;
    for (let y = 0; y < H; y++) { const v = f(data, (y * W + x) * 4); if (v && !antes) n++; antes = v; }
    return n;
  };
  return { izq: `${cuenta(2, marino)}·${cuenta(2, verde)}`, der: `${cuenta(W - 3, marino)}·${cuenta(W - 3, verde)}` };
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
/** Un nombre leído con poca seguridad se ajusta a la estación conocida más parecida (hasta 2 letras de diferencia; uno de menos de
 * 5 letras, hasta 1): «SYS_ASSY_W1» → «SYS_ASSY_VI», «V1» → VI1 o VI según el contexto. Si empatan varias («AOI_T»: AOI1_T y AOI2_T), gana la que en
 * la estructura o en una ruta sigue a la estación anterior (`despues`); si no, se queda como se leyó y se marca para revisar. */
export function ajustar(t: string, conocidas: string[], despues: string[] = []) {
  if (!t || conocidas.includes(t)) return t;
  const max = t.length >= 5 ? 2 : 1;
  const cerca = conocidas.map((k) => [k, distancia(t, k)] as const).filter(([, d]) => d <= max).sort((a, b) => a[1] - b[1]);
  const mejores = cerca.filter(([, d]) => d === cerca[0]?.[1]), ctx = mejores.filter(([k]) => despues.includes(k));
  return mejores.length === 1 ? mejores[0][0] : ctx.length === 1 ? ctx[0][0] : t;
}

/** Letras que el OCR confunde, iguales: 8/B, 0/O, 1/I, 5/S. */
const parecida = (s: string) => s.replace(/8/g, 'B').replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S');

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

/** Lo que se lee de una imagen: su tramo de ruta y, si un arco sigue en otra imagen, de dónde sale o a dónde entra. */
export interface Fragmento {
  archivo: string; ruta: Ruta; /** arcos que siguen en otra imagen: de dónde salen y a dónde llegan */ salidas?: string[]; entradas?: string[];
  /** nombres leídos con poca seguridad */ dudas?: number; /** firma de los bordes (ver `borde`) */ izq?: string; der?: string;
}

/** Lee cada imagen por separado. `secuencias`: estaciones en orden (de la estructura y de las rutas guardadas), para ajustar lo que el
 * OCR lea mal: una lectura segura (80 %+) que no está en ellas se queda como estación nueva. */
export async function leerFragmentos(files: File[], secuencias: string[][] = []) {
  const conocidas = [...new Set(secuencias.flat())];
  const despues = (prev?: string) => (prev ? secuencias.flatMap((q) => q.flatMap((s, i) => (q[i - 1] === prev ? [s] : []))) : []);
  const { createWorker, PSM } = await import('tesseract.js');
  // todo sale del propio servidor (public/ocr, copiado en vite.config.ts): la CSP no deja cargar nada de fuera
  const w = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false });
  try {
    await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_', tessedit_pageseg_mode: PSM.SINGLE_LINE });
    const fragmentos: Fragmento[] = [], dudosas: string[] = [];
    for (const f of files) {
      const img = await createImageBitmap(f), lienzo = document.createElement('canvas');
      lienzo.width = img.width; lienzo.height = img.height;
      const g = lienzo.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, img.width, img.height), cs = cajas(px);
      if (!cs.length) { dudosas.push(`${f.name}: no se encontraron cajas de estación`); continue; }
      const { linea, reps } = filas(cs), nombres: string[] = [], antes = dudosas.length;
      for (const c of linea) {
        // dos lecturas (la original y en blanco y negro, ampliadas 4× con margen: el texto del MES es de ~9 px); vale la más segura
        // gana la lectura que es una estación conocida; si no, la más segura; a igual seguridad, la más larga
        const lect = (await Promise.all([false, true].map(async (bn) => (await w.recognize(recorte(lienzo, c, bn))).data)))
          .map((d) => ({ t: d.text.replace(/[^A-Z0-9_]/g, ''), c: d.confidence }))
          .sort((p, q) => Number(conocidas.includes(q.t)) - Number(conocidas.includes(p.t)) || q.c - p.c || q.t.length - p.t.length);
        const x = { confidence: lect[0].c }, leido = lect[0].t || lect[1].t, ya = (k: string) => !nombres.includes(k);
        // segura: solo se corrige una confusión típica del OCR («SPI_8» → SPI_B); dudosa: hasta 2 letras, con desempate por contexto.
        // Nunca a un nombre que ya salió en la imagen (PACKING_VI no es PACKING_AVI)
        const t = x.confidence >= 80 ? ajustar(leido, conocidas.filter((k) => ya(k) && parecida(k) === parecida(leido))) : ajustar(leido, conocidas.filter(ya), despues(nombres.at(-1)));
        if (!t || (x.confidence < 80 && !conocidas.includes(t))) dudosas.push(`${f.name}: ${t || '(sin texto)'} (${Math.round(x.confidence)} %)`);
        nombres.push(t || `ESTACION_${nombres.length + 1}`);
      }
      const r: Ruta = { model: '', estaciones: [...new Set(nombres)].map((station) => ({ station, rep: false })), retornos: [], saltos: [] };
      const de = (i: number) => r.estaciones.find((e) => e.station === nombres[i])!;
      for (const rc of reps) {
        const j = encima(linea, rc);
        de(j).rep = true;
        linea.forEach((c, i) => { if (i !== j && unidas(px, c, rc)) r.retornos.push([`R_${nombres[j]}`, nombres[i]]); });
      }
      const a = arcos(px, linea);
      r.saltos = a.saltos.map(([i, j]) => [nombres[i], nombres[j]]);
      fragmentos.push({ archivo: f.name, ruta: r, dudas: dudosas.length - antes, salidas: [...new Set(a.salidas.map((i) => nombres[i]))], entradas: [...new Set(a.entradas.map((i) => nombres[i]))], ...borde(px) });
    }
    return { fragmentos, dudosas };
  } finally { await w.terminate(); }
}

const est = (r: Ruta) => r.estaciones.map((e) => e.station);
const par = (xs: [string, string][], x: [string, string]) => xs.some(([a, b]) => a === x[0] && b === x[1]);
const unir = (xs: [string, string][], ys: [string, string][]) => ys.reduce((o, y) => (par(o, y) ? o : [...o, y]), xs);
/** Nombre de una ruta nueva: su última estación antes de STOCKIN. */
export const nombreDe = (r: Ruta) => { const e = est(r); return (e.at(-1) === 'STOCKIN' ? e.at(-2) : e.at(-1)) ?? 'RUTA'; };

/** Junta tramos en orden: estaciones sin repetir, reparaciones, retornos y saltos; un arco que sale de un tramo y entra al siguiente es un salto. */
export function juntar(fs: Fragmento[], model = ''): Ruta {
  const r: Ruta = { model, estaciones: [], retornos: [], saltos: [] };
  fs.forEach((f, i) => {
    for (const e of f.ruta.estaciones) { const x = r.estaciones.find((y) => y.station === e.station); if (x) x.rep ||= e.rep; else r.estaciones.push({ ...e }); }
    r.retornos = unir(r.retornos, f.ruta.retornos); r.saltos = unir(r.saltos, f.ruta.saltos);
    // arcos entre imágenes: una salida con cada entrada (o en orden si hay varias de las dos)
    const sal = f.salidas ?? [], ent = fs[i + 1]?.entradas ?? [];
    const pares: [string, string][] = sal.length === 1 || ent.length === 1 ? sal.flatMap((a) => ent.map((b) => [a, b] as [string, string])) : sal.slice(0, ent.length).map((a, k) => [a, ent[k]]);
    r.saltos = unir(r.saltos, pares);
  });
  return r;
}

/** Varios arcos de un lado y del otro entre dos imágenes: se emparejan en orden y hay que revisarlos. */
const AMBIGUO = 'Varios saltos cruzan de una imagen a otra: se emparejaron en orden, revísalos antes de guardar.';
const ambiguo = (fs: Fragmento[]) => fs.some((f, i) => (f.salidas?.length ?? 0) > 1 && (fs[i + 1]?.entradas?.length ?? 0) > 1);
/** Líneas verdes (retornos) que cruzan de una imagen a la siguiente: no se leen, se agregan a mano. */
const verdesQueCruzan = (fs: Fragmento[]) => fs.slice(0, -1).reduce((t, f) => t + Number(f.der?.split('·')[1] ?? 0), 0);
const notaVerdes = (fs: Fragmento[]) => { const n = verdesQueCruzan(fs); return n ? [`${n} ${n === 1 ? 'retorno cruza' : 'retornos cruzan'} de una imagen a otra y no se leen: agrégalos a mano.`] : []; };

export interface Resultado { estado: 'coincide' | 'cambia' | 'nueva'; nombre: string; ruta: Ruta; archivos: string[]; diferencias: string[]; notas: string[] }

/** Compara lo leído con las rutas guardadas. Una imagen va con la ruta que tiene al menos el 60 % de sus estaciones; las de una
 * misma ruta se juntan en el orden de esa ruta. Las demás son rutas nuevas (iguales entre sí se juntan). Lo que la ruta guardada tiene
 * y la imagen no muestra (retornos o saltos que cruzan de una imagen a otra) va como nota, no como diferencia. */
export function validar(fs: Fragmento[], rutas: Ruta[]): Resultado[] {
  // cada imagen va al grupo (ruta guardada o ruta nueva ya vista) con el que comparte al menos el 60 % de sus estaciones
  const grupos: { contra?: Ruta; fs: Fragmento[]; sig?: (typeof grupos)[number]; dentro?: boolean }[] = [];
  for (const f of fs) {
    const e = est(f.ruta), parte = (r: Ruta) => e.filter((s) => est(r).includes(s)).length / Math.max(1, e.length);
    const mejor = grupos.map((g) => ({ g, p: parte(g.contra ?? g.fs[0].ruta) })).sort((a, b) => b.p - a.p)[0];
    if (mejor && mejor.p >= 0.6) mejor.g.fs.push(f);
    else {
      const r = rutas.map((x) => ({ x, p: parte(x) })).sort((a, b) => b.p - a.p)[0];
      grupos.push({ contra: r && r.p >= 0.6 ? r.x : undefined, fs: [f] });
    }
  }
  // una ruta nueva en varias imágenes: un grupo nuevo que no termina en STOCKIN sigue en otro grupo nuevo. Se busca primero el
  // siguiente en el orden de subida que recibe un arco (salida → entrada); si no, el único grupo nuevo libre que termina en STOCKIN.
  // Las cadenas pueden ser de 3+ imágenes (a → b → c); con dudas no se encadena
  const fin = (g: (typeof grupos)[number]) => est(g.fs[0].ruta).at(-1) === 'STOCKIN';
  for (const [i, a] of grupos.entries()) {
    if (a.contra || fin(a)) continue;
    const libres = grupos.filter((b) => b !== a && !b.contra && !b.dentro && b.sig !== a);
    // primero la que tiene en su borde izquierdo lo mismo que cruza el borde derecho de `a` (si algo cruza: más que el riel)
    const cruza = (g: (typeof grupos)[number]) => g.fs[0].der && g.fs[0].der !== '1·0' && g.fs[0].der !== '0·0';
    // mismas verdes y azules ±1 (el ruido de un JPG puede partir una línea en dos)
    const igual = (p = '', q = '') => { const [a1, v1] = p.split('·').map(Number), [a2, v2] = q.split('·').map(Number); return v1 === v2 && Math.abs(a1 - a2) <= 1; };
    const misma = cruza(a) ? libres.filter((x) => igual(x.fs[0].izq, a.fs[0].der)) : [];
    const con = a.fs[0].salidas?.length ? libres.filter((x) => x.fs[0].entradas?.length) : [];
    const b = (misma.length === 1 ? misma[0] : undefined) ?? con.find((x) => grupos.indexOf(x) > i) ?? (con.length === 1 ? con[0] : undefined) ?? (libres.filter(fin).length === 1 ? libres.find(fin) : undefined);
    if (b) { a.sig = b; b.dentro = true; }
  }
  return grupos.filter((g) => !g.dentro).map(({ contra, fs: g, sig }) => {
    const cadena = [g]; for (let x = sig; x; x = x.sig) cadena.push(x.fs);
    const archivos = cadena.flat().map((f) => f.archivo);
    if (!contra) {
      // de varias capturas iguales vale la que tuvo menos nombres dudosos
      const mejor = (xs: Fragmento[]) => [...xs].sort((p, q) => (p.dudas ?? 0) - (q.dudas ?? 0))[0];
      const ruta = juntar(cadena.map(mejor)), nombre = nombreDe(ruta);
      const notas = [...(est(ruta).at(-1) === 'STOCKIN' ? [] : ['No termina en STOCKIN: si la ruta sigue en otra imagen, súbelas juntas.']), ...(ambiguo(cadena.map(mejor)) ? [AMBIGUO] : []), ...notaVerdes(cadena.map(mejor))];
      return { estado: 'nueva' as const, nombre, ruta: { ...ruta, model: nombre }, archivos, diferencias: [], notas };
    }
    const orden = (f: Fragmento) => est(contra).indexOf(est(f.ruta).find((s) => est(contra).includes(s))!);
    const m = juntar([...g].sort((a, b) => orden(a) - orden(b)), contra.model), d: string[] = [], n: string[] = [];
    const comunes = est(m).filter((s) => est(contra).includes(s));
    for (const s of est(contra)) if (!est(m).includes(s)) d.push(`No está en la imagen: ${s}`);
    for (const s of est(m)) if (!est(contra).includes(s)) d.push(`Nueva en la imagen: ${s}`);
    if (comunes.join() !== est(contra).filter((s) => comunes.includes(s)).join()) d.push('Cambia el orden de las estaciones');
    for (const s of comunes) {
      const a = contra.estaciones.find((e) => e.station === s)!.rep, b = m.estaciones.find((e) => e.station === s)!.rep;
      if (a !== b) d.push(`${s}: ${b ? 'ahora tiene' : 'ya no tiene'} reparación`);
    }
    for (const [k, xs, ys] of [['Retorno', m.retornos, contra.retornos], ['Salto', m.saltos, contra.saltos]] as const) {
      for (const x of xs) if (!par(ys, x)) d.push(`${k} nuevo: ${x[0]} > ${x[1]}`);
      for (const y of ys) if (!par(xs, y)) n.push(`${k} ${y[0]} > ${y[1]}: no se ve en la imagen (puede cruzar de una imagen a otra)`);
    }
    // al actualizar se conservan los retornos y saltos guardados que la imagen no muestra
    const ruta = { ...m, retornos: unir(m.retornos, contra.retornos), saltos: unir(m.saltos, contra.saltos) };
    if (ambiguo(g)) n.push(AMBIGUO);
    return { estado: d.length ? 'cambia' as const : 'coincide' as const, nombre: contra.model, ruta, archivos, diferencias: d, notas: n };
  });
}
