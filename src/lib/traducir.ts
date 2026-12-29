// El traductor de la página (ES/EN), sin nada del store: lo usan la app (`i18n.ts`) y el HTML de Subensambles.
import { MAS } from './en.ts';

export const EN: Record<string, string> = MAS;

// ---- Traducción de toda la página: con el idioma en inglés, un MutationObserver pasa por el diccionario cada texto y los
// atributos visibles (title, aria-label, placeholder, alt), y también confirm/alert. Lo que no esté en el diccionario se queda.
// `motor` no usa nada de fuera: el HTML descargado en inglés lo lleva dentro (`conIngles`) y traduce también lo que dibuja su script.

function motor(dic: Record<string, string>) {
  const num = /^[\d.,:%\s+−-]*$/;
  // `{}` cualquier texto, `{#}` un número; los más largos primero para que gane el más específico
  const pat = Object.entries(dic).filter(([k]) => k.includes('{')).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => ({
    lit: k.split(/\{#?\}/).sort((a, b) => b.length - a.length)[0], v, dos: k.includes(': '),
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
      const patron = (ps: typeof pat) => {
        for (const p of ps) {
          if (!t.includes(p.lit)) continue;
          const m = t.match(p.re);
          if (!m) continue;
          let i = 0;
          return p.v.replace(/\{(\d?)\}/g, (_, d: string) => aIngles(m[d ? +d : ++i] ?? ''));
        }
      };
      // lo que describe una gráfica, «título: dato 12, dato 8; dato 5»: título y nombre de cada dato por separado, salvo que haya
      // una frase con «: » para ese texto
      const g = r === undefined ? t.match(/^([^:]+): (.*[\d)%—])$/s) : null;
      if (g) r = patron(pat.filter((p) => p.dos));
      if (g && r === undefined && aIngles(g[1]) !== g[1]) r = `${aIngles(g[1])}: ${g[2].split(/([;,] )/).map((x) => {
        const e = aIngles(x);
        return e !== x ? e : x.replace(/^(.*?)((?: \(?[\d.,]+(?: %)?\)?)+)$/s, (_, nombre: string, valor: string) => aIngles(nombre) + valor);
      }).join('')}`;
      r ??= patron(pat);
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
