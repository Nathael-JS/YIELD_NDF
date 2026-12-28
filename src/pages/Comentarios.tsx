// Caja de comentarios (menú superior): feedback, recomendaciones y fallos o bugs, con hasta 3 imágenes o Excel de 2 MB.
// Cada quien ve los suyos; el administrador ve todos, les responde (llega al buzón de la campana), les cambia el estado y los borra. Se guardan en la base (tablas comentarios).
import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Segmented, type Tone } from '../components/ui.tsx';
import { confirmar } from '../lib/confirmar.ts';
import { archivoUrl, feedbackAccion, loadFeedback, sendFeedback, type Feedback, type TipoComentario } from '../lib/db.ts';
import { shortDate, useApp } from '../store.ts';
import { PageHead } from './Layout.tsx';

const TIPOS: { value: TipoComentario; label: string }[] = [{ value: 'feedback', label: 'Feedback' }, { value: 'recomendacion', label: 'Recomendación' }, { value: 'fallo', label: 'Fallo o bug' }];
const ESTADO: Record<Feedback['estado'], [Tone, string]> = { nuevo: ['info', 'Nuevo'], visto: ['warn', 'En revisión'], resuelto: ['ok', 'Resuelto'] };
const ACEPTA = '.png,.jpg,.jpeg,.gif,.webp,.xlsx,.xls,.csv', MAX = 2 * 1024 * 1024;
const base64 = (f: File) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => mal(r.error); r.readAsDataURL(f); });
const kb = (b: number) => (b < 1024 * 1024 ? `${Math.ceil(b / 1024)} kB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export default function Comentarios() {
  const admin = useApp((s) => s.admin);
  const [lista, setLista] = useState<Feedback[]>(), [tipo, setTipo] = useState<TipoComentario>('feedback'), [texto, setTexto] = useState(''), [files, setFiles] = useState<File[]>([]);
  const [msg, setMsg] = useState<[Tone, string]>(), [busy, setBusy] = useState(false), [filtro, setFiltro] = useState<'todos' | 'abiertos' | 'resueltos'>('todos');
  const vista = lista?.filter((c) => filtro === 'todos' || (filtro === 'resueltos') === (c.estado === 'resuelto'));
  const recargar = () => loadFeedback().then(setLista, (e) => setMsg(['bad', e.message]));
  useEffect(() => { recargar(); }, []);
  const agregar = (fs: FileList | null) => {
    const nuevos = [...(fs ?? [])], grande = nuevos.find((f) => f.size > MAX);
    if (grande) return setMsg(['warn', `«${grande.name}» pesa ${kb(grande.size)}: el máximo es 2 MB por archivo.`]);
    setFiles((x) => [...x, ...nuevos].slice(0, 3));
  };
  async function enviar(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(undefined);
    try {
      await sendFeedback({ tipo, texto, archivos: await Promise.all(files.map(async (f) => ({ nombre: f.name, datos: await base64(f) }))) });
      setTexto(''); setFiles([]); setMsg(['ok', 'Gracias: tu comentario quedó guardado.']); recargar();
    } catch (err) { setMsg(['bad', (err as Error).message]); } finally { setBusy(false); }
  }
  const act = (a: Parameters<typeof feedbackAccion>[0]) => feedbackAccion(a).then(recargar, (e) => setMsg(['bad', e.message]));
  return (
    <>
      <PageHead title="Comentarios" sub="Qué mejorar o qué falló. Puedes adjuntar capturas o el Excel." />
      <form className="yc-card yc-pad app-sec app-fb-form" onSubmit={enviar}>
        <Segmented label="Tipo" value={tipo} onChange={setTipo} options={TIPOS} />
        <label className="yc-field">Comentario<textarea className="yc-input app-fb-txt" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} rows={5} required
          placeholder={tipo === 'fallo' ? 'Qué hiciste, qué esperabas y qué pasó (página, archivo, hora)…' : 'Escribe aquí…'} /></label>
        <div className="app-fb-files">
          <label className="yc-btn yc-btn-secondary">Adjuntar imágenes o Excel<input type="file" accept={ACEPTA} multiple hidden disabled={files.length >= 3} onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} /></label>
          <span className="app-muted">Hasta 3 archivos de 2 MB: PNG, JPG, GIF, WebP, XLSX, XLS o CSV.</span>
          {files.length > 0 && <ul>{files.map((f, i) => <li key={f.name + i}><span className="app-mono">{f.name}</span> <span className="app-muted">{kb(f.size)}</span> <Button variant="quiet" type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Quitar ${f.name}`}>Quitar</Button></li>)}</ul>}
        </div>
        <div className="yc-row"><Button variant="primary" type="submit" disabled={busy || !texto.trim()}>{busy ? 'Enviando…' : 'Enviar comentario'}</Button></div>
        {msg && <p className="app-muted" role="status"><Badge tone={msg[0]}>Comentarios</Badge> {msg[1]}</p>}
      </form>
      <section className="app-sec" aria-labelledby="fb-t">
        <div className="yc-row app-fb-filtro">
          <h2 id="fb-t" className="app-h3">{admin ? 'Todos los comentarios' : 'Tus comentarios'}</h2>
          {lista && <Segmented label="Filtrar" value={filtro} onChange={setFiltro} options={[{ value: 'todos', label: `Todos ${lista.length}` }, { value: 'abiertos', label: `Abiertos ${lista.filter((c) => c.estado !== 'resuelto').length}` }, { value: 'resueltos', label: `Resueltos ${lista.filter((c) => c.estado === 'resuelto').length}` }]} />}
        </div>
        {lista && !lista.length && <p className="yc-card app-empty">Aún no hay comentarios.</p>}
        {!!vista?.length && (
          <div className="yc-table-wrap">
            <table className="yc-table app-fb-tabla">
              <thead><tr><th>Estado</th><th>Tipo</th><th>Comentario</th>{admin && <th>De</th>}<th>Fecha</th><th>Respuesta</th>{admin && <th />}</tr></thead>
              <tbody>{vista.map((c) => (
                <tr key={c.id}>
                  <td><span className={`app-fb-estado is-${c.estado}`}>{ESTADO[c.estado][1]}</span></td>
                  <td className={c.tipo === 'fallo' ? 'app-fb-fallo' : 'app-muted'}>{TIPOS.find((t) => t.value === c.tipo)?.label}</td>
                  <td><p className="app-fb-texto" translate="no">{c.texto}</p>
                    {c.archivos.length > 0 && (
                      <div className="app-fb-adj">{c.archivos.map((a) => (a.tipo.startsWith('image/')
                        ? <a key={a.id} href={archivoUrl(a.id)} target="_blank" rel="noreferrer"><img src={archivoUrl(a.id)} alt={a.nombre} loading="lazy" /></a>
                        : <a key={a.id} className="yc-btn yc-btn-quiet" href={archivoUrl(a.id)} download={a.nombre}>{a.nombre} · {kb(a.bytes)}</a>))}</div>
                    )}</td>
                  {admin && <td className="app-muted">{c.nombre}</td>}
                  <td className="app-mono app-muted">{shortDate(new Date(c.creado))}</td>
                  <td>{c.respuesta ?? <span className="app-muted">—</span>}</td>
                  {admin && (
                    <td className="app-fb-acc">
                      <Button variant="quiet" onClick={() => { const r = prompt('Respuesta (le llega al buzón de quien lo escribió)', c.respuesta ?? ''); if (r?.trim()) act({ accion: 'responder', id: c.id, respuesta: r }); }}>Responder</Button>
                      {(['nuevo', 'visto', 'resuelto'] as const).filter((e) => e !== c.estado).map((e) => <Button key={e} variant="quiet" onClick={() => act({ accion: 'estado', id: c.id, estado: e })}>Marcar {ESTADO[e][1].toLowerCase()}</Button>)}
                      <Button variant="quiet" onClick={async () => await confirmar('¿Borrar este comentario y sus archivos?') && act({ accion: 'borrar', id: c.id })}>Borrar</Button>
                    </td>
                  )}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
