// Datos sintéticos de la Fase 0.5 (nada es real): `node scripts/datos-prueba.mjs` reescribe fixtures/*.xlsx, siempre iguales byte a byte.
// Qué trae cada archivo y qué caso límite es cada serial: fixtures/README.md. src/lib/contratos.test.ts los revisa.
import { writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';

const MIN = 6e4, H = 60 * MIN, hora = (t) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');
const INICIO = Date.parse('2026-12-01T07:00:00Z'), CORTE = Date.parse('2026-12-01T14:58:00Z'); // hora de planta, sin zona
const sn = (i) => `DEMO${String(i).padStart(4, '0')}`, modelo = (i) => ['DEMO-A', 'DEMO-B'][i % 2], orden = (i) => `MO-DEMO-${1 + (i % 4)}`;

// ── WIP madre: 200 seriales. 1–80 llegaron en el turno 1 (uno cada 6 min); 81–200, el día anterior
const RUTA = [['ICT', 'AOI', 'ICT', 0], ['FT', 'ICT', 'TEST', 0], ['R_FT', 'FT', 'TEST', 1], ['HOLD-FT', 'FT', 'TEST', 1], ['B28M', 'R_FT', 'TEST', 1],
  ['WC_KIT_PRESSURE', 'FT', 'ASSY_2', 0], ['STOCKIN', 'WC_KIT_PRESSURE', 'ASSY_2', 0], ['PACK_CTN', 'STOCKIN', 'SI', 0]];
const llego = (i) => (i <= 80 ? INICIO + (i - 1) * 6 * MIN : INICIO - 24 * H + (i - 81) * 6 * MIN);
const pieza = (i, t = llego(i)) => { const [st, prev, sec, err] = RUTA[(i - 1) % RUTA.length]; return [sn(i), modelo(i), orden(i), sec, st, hora(t), err, prev, 'L1', Math.round(((CORTE - t) / H) * 1e4) / 1e4]; };
const madre = Array.from({ length: 200 }, (_, k) => pieza(k + 1));
for (const i of [1, 2, 3]) madre.push(pieza(i)); // la misma fila otra vez
for (const i of [4, 5, 6]) madre.push(pieza(i, llego(i) - 3 * MIN)); // misma estación, 3 min antes
for (const i of [7, 8, 9]) madre.push(pieza(i, llego(i) - 30 * MIN)); // misma estación, 30 min antes

// ── Fallas de la etapa A: 50, una por serial (11–60). Los totales por tipo cruzan el 80 % en la tercera barra
const TIPOS = [['Corto', 'Soldadura', 22], ['Abierto', 'Soldadura', 13], ['Sin encender', 'Componente', 8], ['Comunicación', 'Fixture', 5], ['Cosmético', 'Manejo', 2]].flatMap(([t, c, n]) => Array(n).fill([t, c]));
const fallas = TIPOS.map(([tipo, causa], k) => {
  const i = k + 11;
  return [sn(i), i === 59 ? 'DEMO-Z' : modelo(i), i === 60 ? '???' : orden(i), 'A', hora(llego(i) - H), tipo, causa, k % 10 < 3]; // 3 de cada 10 son NDF
});

// ── Salidas de la etapa B: 80 (1–80). Salir de B es llegar a la estación donde está ahora: misma hora que el WIP madre, salvo los conflictos
const salidas = Array.from({ length: 80 }, (_, k) => {
  const i = k + 1, dif = i >= 70 && i <= 72 ? 3 : i >= 73 && i <= 75 ? 30 : 0, sale = llego(i) - dif * MIN;
  return [sn(i), modelo(i), orden(i), RUTA[(i - 1) % RUTA.length][1], hora(i === 76 || i === 77 ? sale + H : sale - H), hora(sale)];
});

// ── .xlsx mínimo (un ZIP sin comprimir con una hoja): evita agregar una librería solo para esto
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const celda = (v) => (typeof v === 'number' ? `<c><v>${v}</v></c>` : typeof v === 'boolean' ? `<c t="b"><v>${+v}</v></c>` : `<c t="inlineStr"><is><t>${esc(v)}</t></is></c>`);
const col = (n) => String.fromCharCode(65 + n); // shortcut: hasta 26 columnas
const NS = 'http://schemas.openxmlformats.org', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function xlsx(hoja, filas) {
  const datos = filas.map((f, r) => `<row r="${r + 1}">${f.map((v, c) => celda(v).replace('<c', `<c r="${col(c)}${r + 1}"`)).join('')}</row>`).join('');
  const partes = {
    '[Content_Types].xml': `<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets><sheet name="${hoja}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetData>${datos}</sheetData></worksheet>`,
  };
  const cuerpo = [], indice = []; let pos = 0;
  for (const [nombre, x] of Object.entries(partes)) {
    const n = Buffer.from(nombre), d = Buffer.from(XML + x), c = Buffer.alloc(26);
    c.writeUInt16LE(20, 0); c.writeUInt16LE(0x5c21, 8); // versión 2.0; fecha fija (2026-01-01) para que el archivo salga igual siempre
    c.writeUInt32LE(crc32(d), 10); c.writeUInt32LE(d.length, 14); c.writeUInt32LE(d.length, 18); c.writeUInt16LE(n.length, 22);
    const fin = Buffer.alloc(14); fin.writeUInt32LE(pos, 10);
    cuerpo.push(Buffer.from('PK\x03\x04'), c, n, d);
    indice.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), c, fin.subarray(0, 14), n);
    pos += 30 + n.length + d.length;
  }
  const dir = Buffer.concat(indice), eocd = Buffer.alloc(22), k = Object.keys(partes).length;
  eocd.write('PK\x05\x06', 'latin1'); eocd.writeUInt16LE(k, 8); eocd.writeUInt16LE(k, 10); eocd.writeUInt32LE(dir.length, 12); eocd.writeUInt32LE(pos, 16);
  return Buffer.concat([...cuerpo, dir, eocd]);
}

const guarda = (nombre, hoja, filas) => { writeFileSync(new URL(`../fixtures/${nombre}`, import.meta.url), xlsx(hoja, filas)); console.log(nombre, filas.length - 1, 'filas'); };
guarda('wip_madre.xlsx', 'WIP', [['SERIAL_NUMBER', 'MODEL_NAME', 'MO_NUMBER', 'SECTION_NAME', 'WIP_GROUP', 'IN_STATION_TIME', 'ERROR_FLAG', 'GROUP_NAME', 'LINE_NAME', 'HOUR'], ...madre]);
guarda('fallas_etapa_a.xlsx', 'Fallas', [['serial', 'modelo', 'orden_modelo', 'etapa', 'fecha_falla', 'tipo_falla', 'causa', 'ndf'], ...fallas]);
guarda('salidas_etapa_b.xlsx', 'Salidas', [['serial', 'modelo', 'orden_modelo', 'etapa', 'fecha_entrada', 'fecha_salida'], ...salidas]);
