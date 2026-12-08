// Idioma de la interfaz (ES/EN). La clave es el texto en español tal como está en la app: lo que no esté aquí se queda en español,
// así se traduce por partes sin romper nada. El idioma se guarda en el equipo (store, `idioma`).
// shortcut: textos con datos dentro (conteos, nombres) siguen en español salvo los que se listan aquí; agregar al traducir cada página.
import { useApp } from '../store.ts';
import { MAS } from './en.ts';

export const EN: Record<string, string> = {
  // barra superior y rieles
  'Cuentas': 'Accounts', 'Base de datos': 'Database', 'Pantallas': 'Screens', 'Comentarios': 'Feedback', 'Salir': 'Sign out', 'Áreas': 'Areas',
  'Cambiar de área': 'Switch area', 'Notificaciones': 'Notifications', 'Seguridad de tu cuenta': 'Account security',
  'Carga de datos': 'Data upload', 'Validación': 'Validation', 'WIP · piezas': 'WIP · units', 'Dashboard': 'Dashboard', 'Hora por hora': 'Hour by hour',
  'Gráficos': 'Charts', 'Comparativas': 'Comparisons', 'Histórico': 'Trend', 'Historial': 'History', 'Descargas': 'Downloads', 'Inicio': 'Home',
  'Yield por estación': 'Yield by station', 'Seriales': 'Serials', 'Qué incluir': 'What to include', 'Cambiar cortes': 'Change cuts', 'Cambiar días': 'Change days', 'Cambiar semanas': 'Change weeks', 'Tabla por hora': 'Table by hour', 'Cambio por estación': 'Change by station', 'Cambiar corte': 'Change cut', 'Pide atención': 'Needs attention', 'Avanzaron este turno': 'Moved this shift', 'Producción por hora y más cifras': 'Output per hour and more figures', 'Desde que la pieza llegó a su estación': 'Since the unit reached its station', 'Ver piezas →': 'See units →', 'Cargar WIP →': 'Load WIP →', 'Ver por hora →': 'See by hour →', 'Con tu cuenta de la planta.': 'With your plant account.', 'Mostrar contraseña': 'Show password', 'Ocultar contraseña': 'Hide password',
  '⇪ Bloq Mayús está activado': '⇪ Caps Lock is on', 'Entrando…': 'Signing in…', 'Entrar con la cuenta de prueba': 'Sign in with the demo account',
  'Qué hay dentro': 'What is inside', 'Flujo WIP': 'WIP flow', 'Revisando el servidor…': 'Checking the server…', 'Servidor en línea': 'Server online',
  'Servidor sin base de datos': 'Server without database', 'Sin servidor: modo local': 'No server: local mode',
  'Escribe el código de 6 dígitos de tu app autenticadora.': 'Type the 6-digit code from your authenticator app.',
  'Las cuentas con verificación en dos pasos piden después el código de su app.': 'Accounts with two-step verification then ask for their app code.',
  'La cuenta de prueba entra sin servidor, con datos solo en este equipo.': 'The demo account works without a server, with data only on this computer.', 'Buscar orden, serial o página': 'Search order, serial or page', 'Buscar en WIP · piezas': 'Search in WIP · units', 'Fondo sólido (equipos lentos)': 'Solid background (slow PCs)', 'NDF': 'NDF', 'Pallets': 'Pallets', 'Tabla de Pallets': 'Pallets table', 'Conexión con WIP': 'WIP link', 'Etiquetas': 'Labels',
  'Flujo': 'Flow', 'Consultas': 'Views',
  // áreas
  'Dónde está cada pieza y desde hace cuánto: flujo por estación y línea de tiempo.': 'Where every unit is and for how long: flow by station and timeline.',
  'FPY, Final Yield y NDF por estación, con gráficas y comparativas.': 'FPY, Final Yield and NDF by station, with charts and comparisons.',
  'Shipping orders: un item por DN desde el export de SFC, con sus seriales y cartons.': 'Shipping orders: one item per DN from the SFC export, with its serials and cartons.',
  '¿En qué área trabajas?': 'Which area are you working in?', 'Sin archivos cargados': 'No files loaded',
  'Cada área tiene su carga, su validación, sus vistas, su historial y sus descargas. Gira con las flechas o haz clic en una tarjeta.': 'Each area has its own upload, validation, views, history and downloads. Use the arrows or click a card.',
  // campana y recordatorio
  'Recuerda cargar el WIP': 'Remember to upload the WIP', 'Cargar ahora': 'Upload now', 'Más tarde': 'Later', 'Vaciar notificaciones': 'Clear notifications',
  'Sin notificaciones nuevas.': 'No new notifications.', 'Ver las últimas versiones': 'See the latest versions', 'Cerrar': 'Close', 'Vaciado programado': 'Scheduled cleanup',
  // títulos de página
  'Dashboard · WIP': 'Dashboard · WIP', 'Hora por hora · WIP': 'Hour by hour · WIP', 'Gráficos · WIP': 'Charts · WIP', 'Comparativas · WIP': 'Comparisons · WIP', 'WIP': 'WIP',
  'Cuánto hay en proceso, desde hace cuánto y dónde está. Toca un ícono para ver sus seriales.': 'How much is in process, for how long and where. Tap an icon to see its serials.',
  'Por etapa, board y estación: cómo avanzan las piezas de un corte a otro en cada hora del turno.': 'By stage, board and station: how units move from one snapshot to the next, hour by hour.',
  'Producción por hora (piezas que avanzaron de estación) de un día contra otro o de una semana contra otra.': 'Hourly output (units that moved to the next station), one day against another or one week against another.',
  'Pantallas de piso': 'Floor screens', 'Seguridad': 'Security', 'Cuentas de usuario': 'User accounts',
  // Dashboard y Hora por hora
  'Último corte': 'Latest snapshot', 'Corte elegido': 'Selected snapshot', 'Ver fecha y turno': 'Date and shift', 'WIP de': 'WIP of', 'HxH de': 'Hour by hour of',
  'En proceso': 'In process', 'Bloqueadas': 'Blocked', 'Urgentes (> 100 h)': 'Urgent (> 100 h)', 'Tiempo promedio': 'Average time', 'Terminadas en el corte': 'Finished in snapshot',
  'Desde hace cuánto están en su estación': 'How long they have been at their station', 'Dónde están': 'Where they are', 'Por etapa y board': 'By stage and board',
  'Producción por hora': 'Hourly output', 'Avance en la ventana': 'Change in window', 'Horas': 'Hours', 'Ver': 'View', 'Avance entre cortes': 'Change between snapshots',
  'Reproducir': 'Play', 'Pausa': 'Pause', 'Repetir': 'Replay', 'Llegadas': 'Arrivals', 'Velocidad': 'Speed', 'Hora': 'Hour', 'Descargar HTML': 'Download HTML',
  'Quitar filtros': 'Clear filters', 'Turno anterior': 'Previous shift', 'Contra el turno anterior': 'Against the previous shift', 'Horas anteriores': 'Previous hours', 'turno anterior': 'previous shift', 'h anteriores': 'previous h', 'en las mismas horas': 'in the same hours', 'igual': 'same', 'Cuello de botella': 'Bottleneck', 'Cuello de botella en': 'Bottleneck at', 'piezas esperando': 'units waiting', 'del WIP': 'of WIP', 'en promedio': 'on average', 'el resto': 'the rest', 'Ver piezas': 'See units', 'Etapa': 'Stage', 'Board': 'Board', 'Modelo': 'Model', 'Orden': 'Order', 'Estación': 'Station', 'Todas': 'All', 'Todos': 'All',
  'Pantalla completa': 'Full screen', 'Salir de pantalla completa': 'Exit full screen', 'Alza': 'High', 'Normal': 'Normal', 'Baja': 'Low', 'Sin movimiento': 'No movement',
  'Estimado': 'Estimated', 'Sin datos': 'No data', 'En línea': 'Online', 'Reparación y hold': 'Repair and hold', 'Lista': 'List',
  'Ver pieza por pieza': 'Unit by unit', 'Cargar WIP': 'Upload WIP',
};

/** Traduce un texto de la app al idioma elegido (hook). */
export function useT() {
  const idioma = useApp((s) => s.idioma);
  return (es: string) => (idioma === 'en' ? EN[es] ?? es : es);
}

// ---- Traducción de toda la página: con el idioma en inglés, un MutationObserver pasa por el diccionario cada texto y los
// atributos visibles (title, aria-label, placeholder, alt), y también confirm/alert. Lo que no esté en el diccionario se queda.
// `motor` no usa nada de fuera: el HTML descargado en inglés lo lleva dentro (`conIngles`) y traduce también lo que dibuja su script.
Object.assign(EN, MAS);

function motor(dic: Record<string, string>) {
  const num = /^[\d.,:%\s+−-]*$/;
  // `{}` cualquier texto, `{#}` un número; los más largos primero para que gane el más específico
  const pat = Object.entries(dic).filter(([k]) => k.includes('{')).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => ({
    lit: k.split(/\{#?\}/).sort((a, b) => b.length - a.length)[0], v,
    re: new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{#\}/g, '([\\d.,]+)').replace(/\{\}/g, '(.*?)')}$`, 's'),
  }));
  const cache = new Map<string, string>();
  /** Texto en español → inglés (con el diccionario y sus patrones); igual si no se conoce. Conserva los espacios de los lados. */
  const aIngles = (s: string): string => {
    const t = s.trim();
    if (!t || num.test(t)) return s;
    let r = cache.get(t);
    if (r === undefined) {
      r = dic[t];
      if (r === undefined) for (const p of pat) {
        if (!t.includes(p.lit)) continue;
        const m = t.match(p.re);
        if (!m) continue;
        let i = 0;
        r = p.v.replace(/\{(\d?)\}/g, (_, d: string) => aIngles(m[d ? +d : ++i] ?? ''));
        break;
      }
      // sin coincidencia: probar sin la puntuación de los lados («· 5 estaciones ·» → «estaciones»)
      const q = r === undefined ? t.match(/^([·:,.;()\s-]+)?(.*?)([·:,.;()\s-]+)?$/s) : null;
      if (q && (q[1] || q[3]) && q[2]) { const c = aIngles(q[2]); if (c !== q[2]) r = (q[1] ?? '') + c + (q[3] ?? ''); }
      if (cache.size > 5000) cache.clear();
      cache.set(t, r ??= t);
    }
    return r === t ? s : s.replace(t, () => r);
  };

  const ATR = ['title', 'aria-label', 'placeholder', 'alt'];
  const ES = new WeakMap<Node, string>(), PUESTO = new WeakMap<Node, string>(); // original y lo que pusimos (textos)
  const ES_ATR = new WeakMap<Element, Record<string, string>>();
  const saltar = (e: Element | null) => !!e?.closest('script,style,textarea,[translate=no],[contenteditable=true]');
  const texto = (n: Text) => {
    const v = n.nodeValue ?? '';
    if (PUESTO.get(n) === v || saltar(n.parentElement)) return;
    const en = aIngles(v);
    if (en === v) return;
    ES.set(n, v); PUESTO.set(n, en); n.nodeValue = en;
  };
  const atributos = (e: Element) => {
    if (saltar(e)) return;
    for (const a of ATR) {
      const v = e.getAttribute(a);
      if (v == null) continue;
      const g = ES_ATR.get(e) ?? {};
      if (g['>' + a] === v) continue; // es el que pusimos
      const en = aIngles(v);
      if (en === v) continue;
      g[a] = v; g['>' + a] = en; ES_ATR.set(e, g); e.setAttribute(a, en);
    }
  };
  const recorrer = (raiz: Node) => {
    if (raiz.nodeType === 3) return texto(raiz as Text);
    if (raiz.nodeType !== 1) return;
    atributos(raiz as Element);
    const w = document.createTreeWalker(raiz, 5); // elementos y textos
    for (let n = w.nextNode(); n; n = w.nextNode()) (n.nodeType === 3 ? texto(n as Text) : atributos(n as Element));
  };

  let obs: MutationObserver | undefined;
  const confirmar = window.confirm.bind(window), avisar = window.alert.bind(window);
  window.confirm = (m?: string) => confirmar(obs && m ? aIngles(m) : m);
  window.alert = (m?: string) => avisar(obs && m ? aIngles(m) : m);

  /** Prende o apaga la traducción de la página; al volver a español regresa cada texto que no haya cambiado desde entonces. */
  const traducir = (idioma: 'es' | 'en') => {
    if (idioma === 'en') {
      if (obs) return;
      obs = new MutationObserver((ms) => {
        for (const m of ms) {
          if (m.type === 'characterData') texto(m.target as Text);
          else if (m.type === 'attributes') atributos(m.target as Element);
          else m.addedNodes.forEach(recorrer);
        }
      });
      obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATR });
      recorrer(document.documentElement);
      return;
    }
    if (!obs) return; // nunca se tradujo: nada que regresar (se llama en cada cambio del store)
    obs.disconnect(); obs = undefined;
    const w = document.createTreeWalker(document.documentElement, 5);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 3) { const es = ES.get(n); if (es !== undefined && PUESTO.get(n) === n.nodeValue) n.nodeValue = es; ES.delete(n); PUESTO.delete(n); continue; }
      const g = ES_ATR.get(n as Element);
      if (g) { for (const a of ATR) if (a in g && (n as Element).getAttribute(a) === g['>' + a]) (n as Element).setAttribute(a, g[a]); ES_ATR.delete(n as Element); }
    }
  };
  return { aIngles, traducir };
}

export const { aIngles, traducir: traducirPagina } = motor(EN);

/** Un reporte HTML descargado, en inglés: lleva el diccionario y el traductor dentro (traduce al abrir, también lo que arma su script). */
// el reemplazo va en función: el código lleva «$&», que como texto de reemplazo se interpretaría
export const conIngles = (html: string) => html.replace(/<html lang="es"|<html/, '<html lang="en"').replace('</head>',
  () => `<script>(${motor.toString()})(${JSON.stringify(EN).replace(/</g, '\\u003c')}).traducir('en')</script></head>`);
