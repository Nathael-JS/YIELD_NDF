/** Como `confirm`, con la ventana de la app: el foco empieza en Cancelar y Escape cancela. `si`: qué dice el botón que acepta. */
export const confirmar = (pregunta: string, si = 'Borrar') => new Promise<boolean>((responder) => {
  const d = document.createElement('dialog');
  d.className = 'app-conf';
  d.setAttribute('role', 'alertdialog');
  d.setAttribute('aria-labelledby', 'conf-t');
  d.innerHTML = `<form method="dialog"><p id="conf-t"></p><div>
    <button class="yc-btn yc-btn-secondary">Cancelar</button><button class="yc-btn yc-btn-danger" value="si"></button></div></form>`;
  d.querySelector('p')!.textContent = pregunta;
  d.querySelector('[value=si]')!.textContent = si;
  // «Atrás» cambia de página: la pregunta ya no viene al caso
  const cancelar = () => d.close();
  addEventListener('popstate', cancelar);
  d.onclose = () => { removeEventListener('popstate', cancelar); d.remove(); responder(d.returnValue === 'si'); };
  document.body.append(d);
  d.showModal();
});

/** Al cerrar la sesión, una pregunta abierta queda sin respuesta. */
export const cerrarPreguntas = () => document.querySelectorAll<HTMLDialogElement>('dialog.app-conf').forEach((d) => d.close());
