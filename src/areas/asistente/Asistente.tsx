import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icono, MlAssistantPanel } from './MlAssistantPanel.tsx';
import { MlAssistantProvider, useAsistente } from './MlAssistantProvider.tsx';

/** El botón del menú superior y su panel. `visible`: solo en WIP; al volver, la conversación sigue. */
function Boton({ visible }: { visible: boolean }) {
  const { abierto, abrir, ...a } = useAsistente(), boton = useRef<HTMLButtonElement>(null);
  if (!visible) return null;
  return (
    <>
      <button ref={boton} type="button" className="app-nov-btn" aria-expanded={abierto} aria-controls="app-ml" onClick={() => abrir(!abierto)} aria-label="Asistente de WIP" title="Asistente de WIP"><Icono /></button>
      {abierto && createPortal(<MlAssistantPanel {...a} onPreguntar={a.preguntar} onAccion={a.ejecutar} onCerrar={() => { abrir(false); boton.current?.focus(); }} />, document.body)}
    </>
  );
}
export default function Asistente({ visible }: { visible: boolean }) { return <MlAssistantProvider><Boton visible={visible} /></MlAssistantProvider>; }
