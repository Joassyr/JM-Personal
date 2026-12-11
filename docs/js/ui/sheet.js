// Hoja modal (bottom-sheet en móvil, tarjeta centrada en escritorio) sobre <dialog> nativo:
// foco, Escape y capa inerte vienen gratis del navegador.
import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';

export function openSheet({ title, kicker, render, onClose, wide = false }) {
  const body = h('div', { class: 'sheet__body' });
  const dlg = h('dialog', { class: `sheet${wide ? ' sheet--wide' : ''}` },
    h('div', { class: 'sheet__grip', 'aria-hidden': 'true' }),
    h('header', { class: 'sheet__head' },
      h('div', null,
        kicker ? h('p', { class: 'eyebrow' }, kicker) : null,
        h('h2', { class: 'sheet__title' }, title)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Cerrar', onclick: () => close() }, icon('x', 20))),
    body);

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    dlg.classList.add('is-leaving');
    const done = () => { dlg.close(); dlg.remove(); onClose?.(); };
    setTimeout(done, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160);
  }
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });

  document.body.append(dlg);
  dlg.showModal();
  const api = { close, body, setTitle: (t) => { dlg.querySelector('.sheet__title').textContent = t; } };
  render(body, api);
  return api;
}

export function confirmSheet({ title, message, confirmLabel = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (v, api) => { answered = true; api.close(); resolve(v); };
    openSheet({
      title,
      onClose: () => { if (!answered) resolve(false); },
      render: (body, api) => body.append(
        h('p', { class: 'muted' }, message),
        h('div', { class: 'row row--end' },
          h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => answer(false, api) }, 'Cancelar'),
          h('button', { class: `btn ${danger ? 'btn--danger' : 'btn--primary'}`, type: 'button', onclick: () => answer(true, api) }, confirmLabel))),
    });
  });
}
