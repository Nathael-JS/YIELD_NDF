// Credenciales del sitio del robot: AES-256-GCM con CREDENTIALS_KEY (32 bytes en base64, solo en el entorno: Render y la laptop del robot).
// El servidor solo cifra; descifra el robot, en la laptop. La clave nunca vuelve al navegador ni a la bitácora.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** La llave de 32 bytes; sin ella (o con otro largo) no se cifra nada. */
export function llave(b64 = process.env.CREDENTIALS_KEY) {
  const k = Buffer.from(b64 ?? '', 'base64');
  if (k.length !== 32) throw new Error('CREDENTIALS_KEY debe ser de 32 bytes en base64 (node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))")');
  return k;
}

/** «iv.tag.datos» en base64: el tag de GCM detecta cualquier cambio al texto cifrado. */
export function cifrar(texto, k = llave()) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv), datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), datos].map((b) => b.toString('base64')).join('.');
}

export function descifrar(s, k = llave()) {
  const [iv, tag, datos] = s.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(datos), d.final()]).toString('utf8');
}
