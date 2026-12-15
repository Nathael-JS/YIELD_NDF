// Código QR en SVG (enlaces de pantallas de piso y alta de MFA).
import qrcode from 'qrcode-generator';

/** Módulos del QR (nivel M: aguanta ~15 % de daño); `null` si el texto no cabe. */
export function qrModules(text: string) {
  try {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount();
    return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x)));
  } catch { return null; }
}

/** QR real con margen blanco de 4 módulos. */
export function Qr({ text, label = 'Código QR' }: { text: string; label?: string }) {
  const m = qrModules(text);
  if (!m) return <p className="yc-label-k">QR: demasiados datos</p>;
  const n = m.length, rects = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) rects.push(<rect key={`${x}.${y}`} x={x} y={y} width={1.02} height={1.02} />);
  return <svg className="yc-label-qr" viewBox={`-4 -4 ${n + 8} ${n + 8}`} role="img" aria-label={label}>{rects}</svg>;
}
