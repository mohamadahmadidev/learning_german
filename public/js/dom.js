/**
 * Tiny DOM helpers. Everything goes through textContent, so vocabulary data is
 * never parsed as HTML.
 */

/**
 * @param {string} tag tag name, optionally with .classes (e.g. 'button.btn.btn-primary')
 * @param {Object} [props] attributes; `class`, `text`, `html` (static markup only),
 *   `dataset`, `on` (event map) and `aria*` are handled specially
 * @param {...(Node|string|null|undefined|false)} children
 */
export function el(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const node = document.createElementNS(
    name === 'svg' || name === 'path' || name === 'circle' || name === 'rect' || name === 'line' || name === 'polyline' || name === 'g'
      ? 'http://www.w3.org/2000/svg'
      : 'http://www.w3.org/1999/xhtml',
    name
  );

  if (classes.length) node.setAttribute('class', classes.join(' '));

  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') {
      node.setAttribute('class', [classes.join(' '), value].filter(Boolean).join(' '));
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(value)) {
        if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
      }
    } else if (key === 'on') {
      for (const [evt, handler] of Object.entries(value)) node.addEventListener(evt, handler);
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(node.style, value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }

  append(node, children);
  return node;
}

export function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function frag(...children) {
  return append(document.createDocumentFragment(), children);
}

/** Minimal inline SVG icon set, built as nodes so nothing is injected as HTML. */
const ICON_PATHS = {
  speaker: ['M11 5 6 9H3v6h3l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M18.5 5.5a9 9 0 0 1 0 13'],
  check: ['M20 6 9 17l-5-5'],
  lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'],
  arrowLeft: ['M19 12H5', 'M12 19l-7-7 7-7'],
  arrowRight: ['M5 12h14', 'M12 5l7 7-7 7'],
  chevronLeft: ['M15 18l-6-6 6-6'],
  chevronRight: ['M9 18l6-6-6-6'],
  chevronDown: ['M6 9l6 6 6-6'],
  sun: [
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    'M12 4V2',
    'M12 22v-2',
    'M4 12H2',
    'M22 12h-2',
    'M5.6 5.6 4.2 4.2',
    'M19.8 19.8l-1.4-1.4',
    'M5.6 18.4l-1.4 1.4',
    'M19.8 4.2l-1.4 1.4',
  ],
  moon: ['M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z'],
  globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3.6 9h16.8', 'M3.6 15h16.8', 'M12 3c2.5 2.5 2.5 15 0 18', 'M12 3c-2.5 2.5-2.5 15 0 18'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3.5 6h.01', 'M3.5 12h.01', 'M3.5 18h.01'],
  copy: ['M9 9h11v11H9z', 'M15 5H4v11'],
  home: ['M4 11 12 4l8 7v9H4z'],
  flip: ['M3 12a9 9 0 0 1 15-6.7L21 8', 'M21 4v4h-4', 'M21 12a9 9 0 0 1-15 6.7L3 16', 'M3 20v-4h4'],
  cloudOff: ['M3 3l18 18', 'M18.4 15.6A4 4 0 0 0 17 8h-1.3A7 7 0 0 0 6 6.3', 'M4.5 9.5A4.5 4.5 0 0 0 7 18h9'],
  spinner: ['M12 3a9 9 0 1 0 9 9'],
  sparkle: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z'],
  x: ['M18 6 6 18', 'M6 6l12 12'],
};

/**
 * @param {keyof typeof ICON_PATHS} name
 * @param {string} [className]
 */
export function icon(name, className = 'h-5 w-5') {
  const svg = el('svg', {
    class: className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  for (const d of ICON_PATHS[name] ?? []) svg.appendChild(el('path', { d }));
  return svg;
}

/** Accessible progress bar. */
export function progressBar(value, max, { label, className = '' } = {}) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return el(
    'div',
    {
      class: `h-2 w-full overflow-hidden rounded-full bg-ink-200 dark:bg-ink-800 ${className}`,
      role: 'progressbar',
      'aria-valuenow': String(value),
      'aria-valuemin': '0',
      'aria-valuemax': String(max),
      'aria-label': label,
    },
    el('div', {
      class: 'h-full rounded-full bg-brand-600 transition-[width] duration-500 dark:bg-brand-400',
      style: { width: `${pct}%` },
    })
  );
}

export function skeleton(className) {
  return el('div', { class: `skeleton ${className}`, 'aria-hidden': 'true' });
}
