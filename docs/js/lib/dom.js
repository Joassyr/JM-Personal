// Mini helper para crear DOM sin framework: h('div', {class:'x', onclick}, 'texto', hijo)
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden']);

const SVG_TAGS = new Set(['svg', 'circle', 'path', 'g', 'line', 'rect']);

export function h(tag, props, ...kids) {
  const isSvg = SVG_TAGS.has(tag);
  const el = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') (isSvg ? el.setAttribute('class', v) : (el.className = v));
    else if (k === 'style' && typeof v === 'object') {
      // Las variables CSS (--area) solo se pueden fijar con setProperty.
      for (const [sk, sv] of Object.entries(v)) {
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export const frag = (...kids) => {
  const f = document.createDocumentFragment();
  append(f, kids);
  return f;
};

/** Campo de formulario con etiqueta y pista opcional. */
export function field(label, control, hint) {
  return h('label', { class: 'field' },
    h('span', { class: 'field__label' }, label),
    control,
    hint ? h('span', { class: 'field__hint' }, hint) : null);
}

export const lines = (text) => String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
