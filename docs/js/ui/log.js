// BITÁCORA: toda tu evidencia en orden. Inspiración para ti hoy y testimonio para otros mañana.
import { AREAS } from '../data/config.js';
import { removeEvidenceFor } from '../domain/evidence.js';
import { h } from '../lib/dom.js';
import { fmtShort, parseKey } from '../lib/date.js';
import { getImage } from '../lib/images.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { confirmSheet } from './sheet.js';

function Photo(key) {
  const img = h('img', { alt: 'Evidencia', class: 'log__img', loading: 'lazy' });
  getImage(key).then((blob) => { if (blob) img.src = URL.createObjectURL(blob); else img.replaceWith(h('p', { class: 'muted' }, 'Imagen no disponible en este dispositivo.')); }).catch(() => {});
  return img;
}

export function Log() {
  const s = store.get();
  const list = [...s.evidence].sort((a, b) => b.createdAt - a.createdAt);
  const days = [...new Set(list.map((e) => e.date))];
  const fmt = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' });
  return h('div', { class: 'page' },
    h('div', { class: 'page__head' }, h('div', null, h('p', { class: 'eyebrow' }, `${list.length} pruebas`), h('h1', { class: 'h1' }, 'Bitácora'))),
    list.length ? days.map((d) => h('section', { class: 'block' },
      h('p', { class: 'eyebrow' }, fmt.format(parseKey(d))),
      h('ul', { class: 'log' }, list.filter((e) => e.date === d).map((e) => {
        const goal = s.goals.find((g) => g.id === e.goalId);
        return h('li', { class: 'card log__item', style: { '--area': goal ? AREAS[goal.area].color : 'var(--accent)' } },
          h('div', { class: 'log__top' }, h('b', null, e.title), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Eliminar prueba', onclick: async () => {
            if (await confirmSheet({ title: 'Eliminar prueba', message: 'Se borrará esta evidencia (la misión queda como cumplida).', confirmLabel: 'Eliminar', danger: true })) removeEvidenceFor({ id: e.id });
          } }, icon('trash', 16))),
          e.imageKey ? Photo(e.imageKey) : null,
          e.value != null ? h('p', { class: 'log__value num' }, `${e.value} ${e.unit || ''}`) : null,
          e.text ? h('p', { class: 'log__text' }, e.text) : null,
          goal ? h('small', { class: 'muted' }, goal.title) : null);
      })))) : h('div', { class: 'empty' },
      h('p', { class: 'empty__title' }, 'Aquí vivirá tu historia'),
      h('p', { class: 'muted' }, 'Cada misión que completes con una nota, foto o dato queda guardada aquí. Dentro de un año será tu mejor testimonio.'),
      h('a', { class: 'btn btn--primary', href: '#/hoy' }, 'Ir a las misiones de hoy')));
}
