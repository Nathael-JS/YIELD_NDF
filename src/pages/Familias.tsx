// Familias de archivo (2.69): el administrador confirma qué columna es cuál cuando un archivo no trae los nombres de siempre, o da de alta
// un reporte nuevo. El archivo se lee aquí, en el navegador: a la base solo van nombres de columnas.
import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Select } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { borrarFamilia, loadFamilias, saveFamilia } from '../lib/db.ts';
import { col, esNueva, familia, leerComo, PAPELES, ponerFamilias, sugerir, sugerirPapel, todasFamilias, type Familia, type Papel } from '../lib/familias.ts';
import { leerHojas } from '../lib/files.ts';
import { CONOCIDAS, leerEn, LISTA, OPCIONALES, reglas, RENGLONES, TIPOS, type Donde, type Hoja, type Lectura, type Tipo } from '../lib/ml.ts';
import { text } from '../lib/tcqs.ts';
import { Ventana } from './Layout.tsx';

/** El catálogo al día, o falla: antes de guardar, porque se manda la lista completa de columnas. */
const alDia = () => loadFamilias().then(ponerFamilias);
/** Trae el catálogo; sin base se queda el que había. */
export const traerFamilias = () => alDia().catch(() => {});
const areaDe = (t: Tipo) => TIPOS[t].ruta.split('/')[1] as Familia['area'];
const AREAS = [{ value: 'yield', label: 'Yield' }, { value: 'wip', label: 'WIP' }, { value: 'fallas', label: 'Fallas' }];
const PAPEL: Record<Papel, string> = { serial: 'Serial', modelo: 'Modelo', orden: 'Orden', etapa: 'Etapa o estación', entrada: 'Fecha y hora de entrada', salida: 'Fecha y hora de salida', falla: 'Fecha y hora de falla' };

/** Encabezados con nombre, sin repetir: «Columna 3» es una sin encabezado; las de más de 80 letras no son un nombre de columna. */
export const nombradas = (L?: Lectura) => [...new Map((L?.headers ?? []).filter((h) => h && h.length <= 80 && !/^Columna \d+$/.test(h)).map((h) => [col(h), h])).values()];
/** Una columna y su primer dato; con « = » el traductor no toca el nombre de la columna. */
export const muestra = (L: Lectura, h: string) => { const i = L.headers.indexOf(h), v = L.filas.slice(0, 20).map((f) => text(f[i] ?? null)).find(Boolean); return `${h} = ${v ? v.slice(0, 24) : '—'}`; };
/** De qué hoja y renglón se lee el archivo. */
export function HojaYRenglon({ hojas, L, leerDe }: { hojas: Hoja[]; L: Lectura; leerDe: (hoja: number, fila?: number) => void }) {
  const nHoja = hojas.findIndex((h) => h.nombre === L.hoja);
  return (
    <div className="app-fam-cols">
      {hojas.length > 1 && <Select label="Hoja" value={String(nHoja)} onChange={(v) => leerDe(+v)} options={hojas.map((h, i) => ({ value: String(i), label: h.nombre }))} />}
      <Select label="Renglón del encabezado" value={String(L.fila)} onChange={(v) => leerDe(nHoja, +v)}
        options={hojas[nHoja].filas.slice(0, Math.max(RENGLONES, L.fila + 1)).map((f, i) => ({ value: String(i), label: `${i + 1} = ${f.map((c) => text(c)).filter(Boolean).join(', ').slice(0, 60) || '—'}` }))} />
    </div>
  );
}

/** `tipo`: lo que parece el archivo (vacío: ninguno). `onListo`: ya se guardó; de un reporte conocido dice cuál y dónde están sus datos. */
export function ConfirmarColumnas({ file, tipo, onListo, onClose }: { file: File; tipo?: Tipo; onListo: (r: { tipo?: Tipo; nombre: string; donde: Donde }) => void; onClose: () => void }) {
  const [hojas, setHojas] = useState<Hoja[]>(), [aMano, setAMano] = useState<{ hoja: number; fila?: number }>(), [cual, setCual] = useState<Tipo | ''>(tipo ?? ''), [elegidas, setElegidas] = useState<Record<string, string>>({});
  const [nombre, setNombre] = useState(''), [area, setArea] = useState<string>(tipo ? areaDe(tipo) : 'wip'), [pesada, setPesada] = useState(false), [error, setError] = useState<string>(), [guardando, setGuardando] = useState(false);
  useEffect(() => { Promise.all([leerHojas(file), traerFamilias()]).then(([h]) => setHojas(h.filter((x) => x.filas.length)), (e) => setError(e instanceof Error ? e.message : String(e))); }, [file]);
  // la hoja que más se parece al reporte elegido (o, si ninguna, la de más columnas), salvo que se elija a mano
  const ops = useMemo(() => hojas?.map((h) => leerEn(h)), [hojas]);
  const mejor = useMemo(() => {
    const nota = ops?.map((l) => (cual ? reglas(l.headers, l.filas)[cual] : 0) + l.headers.length / 1e5) ?? [];
    return nota.indexOf(Math.max(...nota));
  }, [ops, cual]);
  const nHoja = aMano?.hoja ?? mejor, L = useMemo(() => (aMano?.fila === undefined ? ops?.[nHoja] : leerEn(hojas![nHoja], aMano.fila)), [ops, hojas, nHoja, aMano]);
  const leerDe = (hoja: number, fila?: number) => { setAMano({ hoja, fila }); setElegidas({}); };
  const headers = nombradas(L);
  const firma: readonly string[] = cual ? TIPOS[cual].firma : [], vienen = new Set(cual ? leerComo(cual, headers).map(col) : []);
  const pide = cual ? firma.filter((c) => !vienen.has(c)) : [...PAPELES], sueltas = headers.filter((h, i) => !cual || ![...firma, ...(OPCIONALES[cual] ?? [])].some((c) => c === col(h) || c === col(leerComo(cual, headers)[i])));
  const valor = (c: string) => elegidas[c] ?? (cual ? sugerir(c, sueltas.filter((h) => !CONOCIDAS.has(col(h)))) : sugerirPapel(c as Papel, headers));
  const usadas = pide.map(valor).filter(Boolean), repetida = usadas.find((x, i) => usadas.indexOf(x) !== i), clave = `X_${col(nombre).normalize('NFD').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)}`;
  const falta = repetida ? `«${repetida}» está elegida dos veces.` : cual ? (pide.some((c) => !valor(c)) ? 'Elige una columna para cada una.' : '')
    : clave === 'X_' ? 'Ponle nombre.' : !valor('serial') ? 'Elige cuál es el serial.' : headers.length < 3 ? 'Necesita al menos 3 columnas con nombre.' : '';

  async function guardar() {
    setGuardando(true); setError(undefined);
    try {
      await alDia(); // otro administrador pudo cambiarla mientras tanto
      const antes = familia(cual || clave);
      if (cual) {
        const nuevas = new Map(pide.map((c) => [c, col(valor(c))])), otras = new Set(nuevas.values());
        const columnas = [...new Set([...(antes?.columnas.map((c) => c.campo) ?? []), ...pide])].map((campo) => ({ campo,
          nombres: [...(antes?.columnas.find((c) => c.campo === campo)?.nombres.filter((n) => !otras.has(n)) ?? []), ...(nuevas.has(campo) ? [nuevas.get(campo)!] : [])] }));
        await saveFamilia({ clave: cual, nombre: TIPOS[cual].nombre, area: areaDe(cual), es_pesada: antes?.es_pesada ?? false, columnas });
      } else {
        if (antes && !(await confirmar(`Ya existe la familia «${antes.nombre}». ¿Cambiar sus columnas por las de este archivo?`, 'Cambiar'))) return;
        await saveFamilia({ clave, nombre: nombre.trim(), area: area as Familia['area'], es_pesada: pesada,
          columnas: headers.map((h) => { const papel = PAPELES.find((p) => valor(p) === h); return { campo: col(h), nombres: [], ...(papel ? { papel } : {}) }; }) });
      }
      await traerFamilias();
      onListo({ tipo: cual || undefined, nombre: cual ? TIPOS[cual].nombre : nombre.trim(), donde: { hoja: L!.hoja, fila: L!.fila } });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setGuardando(false); }
  }
  return (
    <Ventana titulo="Confirmar columnas" cuenta={file.name} onClose={onClose}>
      <div className="app-fam">
        {!L ? !error && <p className="app-muted">{hojas ? 'El archivo no tiene filas' : 'Leyendo…'}</p> : <>
          <p className="app-muted">{`${headers.length} columnas con nombre. El archivo no sale de este equipo: solo se guardan los nombres de sus columnas.`}</p>
          <Select label="¿Qué reporte es?" value={cual} onChange={(v) => { setCual(v as Tipo | ''); setElegidas({}); }} options={[...LISTA.filter((t) => t !== 'BOM').map((t) => ({ value: t, label: TIPOS[t].nombre })), { value: '', label: 'Otro reporte (familia nueva)' }]} />
          <HojaYRenglon hojas={hojas!} L={L} leerDe={leerDe} />
          {!cual && <div className="app-fam-cols">
            <label className="yc-field">Nombre<input className="yc-input" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Salidas de la etapa B" /></label>
            <Select label="Área" value={area} onChange={setArea} options={AREAS} />
            <label className="app-fam-check"><input type="checkbox" checked={pesada} onChange={(e) => setPesada(e.target.checked)} /> Archivo pesado</label>
          </div>}
          {pide.length ? <div className="app-fam-cols">{pide.map((c) => (
            <Select key={c} label={cual ? c : PAPEL[c as Papel]} value={valor(c)} onChange={(v) => setElegidas((x) => ({ ...x, [c]: v }))}
              options={[{ value: '', label: cual ? 'Elige la columna' : 'No la trae' }, ...sueltas.map((h) => ({ value: h, label: muestra(L, h) }))]} />
          ))}</div> : <p>Ya trae todas sus columnas: vuelve a cargarlo.</p>}
          {!cual && <div><p>Se guardan estos nombres y los ven todas las cuentas. Si aquí hay datos y no nombres, elige otro renglón de encabezado:</p><p className="app-ser-sn code" translate="no">{headers.join(', ')}</p></div>}
          {!cual && <p className="app-muted">Con serial y al menos una fecha con hora, sus datos entran a la historia por serial. Todavía no entran a las métricas.</p>}
          {pide.length > 0 && <div className="yc-row"><Button variant="primary" disabled={!!falta || guardando} onClick={guardar}>{cual ? 'Confirmar y cargar' : 'Guardar familia'}</Button>{falta && <span className="app-muted">{falta}</span>}</div>}
        </>}
        {error && <p role="alert"><Badge tone="bad">No se guardó</Badge> {error}</p>}
      </div>
    </Ventana>
  );
}

/** El catálogo, en la página de ML (administrador). */
export function CatalogoFamilias() {
  const [, pinta] = useState(0), [msg, setMsg] = useState<string>(), recargar = () => traerFamilias().then(() => pinta((n) => n + 1));
  useEffect(() => { recargar(); }, []);
  const filas: Familia[] = [...LISTA.filter((t) => t !== 'BOM').map((t) => familia(t) ?? { clave: t, nombre: TIPOS[t].nombre, area: areaDe(t), es_wip_madre: false, es_pesada: false, columnas: [] }), ...todasFamilias().filter((f) => esNueva(f.clave))];
  const hacer = (p: Promise<unknown>, ok: string) => p.then(() => { setMsg(ok); return recargar(); }, (e) => setMsg(e.message));
  // con las columnas de la base, no las de la página: pudieron cambiar o no haber cargado
  const cambiar = ({ clave, nombre, area, es_pesada }: Familia) => hacer(alDia().then(() => saveFamilia({ clave, nombre, area, columnas: familia(clave)?.columnas ?? [], es_pesada: !es_pesada })), `${nombre}: ${es_pesada ? 'ya no está marcada como pesada' : 'marcada como pesada'}.`);
  const borrar = async (f: Familia) => await confirmar(esNueva(f.clave) ? `¿Borrar la familia «${f.nombre}»? La app deja de reconocerla y se borran sus datos de la historia por serial.` : `¿Olvidar los otros nombres de columnas de ${f.nombre}?`) && hacer(borrarFamilia(f.clave), esNueva(f.clave) ? `${f.nombre}: borrada.` : `${f.nombre}: solo se aceptan sus nombres de siempre.`);
  return (
    <section className="yc-card yc-pad" aria-labelledby="fam-t">
      <h2 id="fam-t" className="app-h3">Familias de archivo</h2>
      <p className="app-muted">Los reportes que la app reconoce. Los otros nombres se confirman en Cargar archivos, cuando llega uno con columnas distintas.</p>
      {msg && <p role="status" className="app-muted">{msg}</p>}
      <div className="yc-table-wrap" tabIndex={0} role="region" aria-label="Familias de archivo"><table className="yc-table">
        <thead><tr><th>Familia</th><th>Área</th><th>Columnas</th><th>Pesada</th><th /></tr></thead>
        <tbody>{filas.map((f) => { const otros = f.columnas.filter((c) => c.nombres.length); return (
          <tr key={f.clave}>
            <td>{f.nombre} {f.es_wip_madre && <Badge tone="info">WIP madre</Badge>} {esNueva(f.clave) && <Badge tone="neutral">Sin métricas</Badge>}</td>
            <td>{AREAS.find((a) => a.value === f.area)?.label}</td>
            <td className="code" translate="no">{esNueva(f.clave) ? f.columnas.map((c) => c.campo).join(', ') : otros.map((c) => `${c.campo} = ${c.nombres.join(' / ')}`).join(', ') || '—'}</td>
            <td><input type="checkbox" aria-label={`${f.nombre}: archivo pesado`} checked={f.es_pesada} onChange={() => cambiar(f)} /></td>
            <td>{(esNueva(f.clave) || otros.length > 0) && <Button variant="quiet" onClick={() => borrar(f)}>{esNueva(f.clave) ? 'Borrar' : 'Olvidar nombres'}</Button>}</td>
          </tr>); })}</tbody>
      </table></div>
    </section>
  );
}
