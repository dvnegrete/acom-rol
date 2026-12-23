/* Área útil de la hoja: carta menos los márgenes de @page (ver App.css). */
const PAGE_WIDTH = '17.59cm';
const PAGE_HEIGHT = '25.54cm';

/** Holgura: la impresora puede medir el texto un poco distinto que la pantalla. */
const SAFETY = 0.97;

/** Si hay que reducir más que esto, el programa va a tamaño normal en varias hojas. */
const MIN_ZOOM = 0.9;

/** Estilos de la página tal como quedan al imprimir. */
function printStyles(): string {
  const read = (rules: CSSRuleList): string =>
    Array.from(rules, (rule) => {
      if (!(rule instanceof CSSMediaRule)) return rule.cssText;
      if (rule.media.mediaText === 'print') return read(rule.cssRules);
      return rule.media.mediaText.includes('screen') ? '' : rule.cssText;
    }).join('\n');

  return Array.from(document.styleSheets, (sheet) => {
    try {
      return read(sheet.cssRules);
    } catch {
      return ''; // Hoja de otro origen, p. ej. de una extensión del navegador
    }
  }).join('\n');
}

/** Escala con la que el programa cabe en una hoja; null si no cabe sin reducirlo demasiado. */
function fitZoom(source: HTMLElement): number | null {
  // Se mide en un marco aparte: la página sigue con los estilos de pantalla
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText =
    `position:fixed;left:-9999px;top:0;border:0;visibility:hidden;width:${PAGE_WIDTH};height:${PAGE_HEIGHT}`;
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const style = doc.createElement('style');
    style.textContent = `${printStyles()}\nhtml { overflow: hidden; }`;
    doc.head.append(style);
    const page = doc.createElement('div');
    page.className = 'app-main';
    const copy = doc.importNode(source, true);
    page.append(copy);
    doc.body.append(page);

    const limit = frame.clientHeight * SAFETY;
    let zoom = 1;
    // Al reducir, el texto se acomoda distinto: se vuelve a medir hasta que quepa
    for (let i = 0; i < 8; i++) {
      copy.style.setProperty('zoom', String(zoom));
      const height = page.getBoundingClientRect().height;
      if (height <= limit) return zoom;
      zoom = Math.floor(zoom * Math.min(limit / height, 0.995) * 1000) / 1000;
      if (zoom < MIN_ZOOM) return null;
    }
    return zoom;
  } finally {
    frame.remove();
  }
}

/** Ajusta el programa a la hoja cada vez que se imprime, con el botón o con Ctrl+P. */
export function fitOnPrint(): () => void {
  const onBeforePrint = () => {
    const source = document.querySelector<HTMLElement>('.schedule-document');
    const zoom = source ? fitZoom(source) : 1;
    const root = document.documentElement;
    root.style.setProperty('--print-zoom', String(zoom ?? 1));
    // En varias hojas, el título se repite junto con los encabezados de la tabla
    root.toggleAttribute('data-print-multipage', zoom === null);
  };
  window.addEventListener('beforeprint', onBeforePrint);
  return () => window.removeEventListener('beforeprint', onBeforePrint);
}
