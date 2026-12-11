// Editor del camino: tú decides niveles, etapas, desafíos y recompensas. Fácil y práctico.
import { saveStages } from '../domain/goals.js';
import { uid } from '../lib/date.js';
import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { openSheet } from './sheet.js';

export function openStageEditor(goalId) {
  openSheet({
    title: 'Editar camino', kicker: store.get().goals.find((g) => g.id === goalId)?.title, wide: true,
    render(body, api) {
      let rows = store.get().goals.find((g) => g.id === goalId).stages.map((x) => ({ ...x }));
      const lastLevel = () => rows.at(-1)?.level || 'Nivel 1';
      const draw = () => {
        const move = (i, d) => { const j = i + d; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; draw(); };
        let prevLevel = null;
        body.replaceChildren(
          h('p', { class: 'muted' }, 'Cada etapa es un punto del mapa. Se desbloquean en orden. Las ya logradas quedan marcadas.'),
          h('div', { class: 'stack' }, rows.map((r, i) => {
            const levelHead = r.level !== prevLevel ? h('div', { class: 'stg stg--level' },
              h('span', { class: 'eyebrow' }, 'Nivel'),
              h('input', { class: 'input', value: r.level, maxlength: 40, 'aria-label': 'Nombre del nivel',
                onchange: (e) => { const old = r.level; rows.forEach((x) => { if (x.level === old) x.level = e.target.value.trim() || old; }); draw(); } })) : null;
            prevLevel = r.level;
            return h('div', { class: 'stack' }, levelHead,
              h('div', { class: 'stg' },
                h('div', { class: 'stg__row' },
                  h('input', { class: 'input', value: r.title, maxlength: 80, placeholder: 'Etapa', 'aria-label': 'Título de la etapa', oninput: (e) => { r.title = e.target.value; } }),
                  h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Subir', onclick: () => move(i, -1) }, h('span', { style: { transform: 'rotate(-90deg)', display: 'inline-flex' } }, icon('chevron', 18))),
                  h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Bajar', onclick: () => move(i, 1) }, h('span', { style: { transform: 'rotate(90deg)', display: 'inline-flex' } }, icon('chevron', 18))),
                  h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitar etapa', onclick: () => { rows.splice(i, 1); draw(); } }, icon('trash', 16))),
                h('input', { class: 'input', value: r.challenge || '', maxlength: 160, placeholder: 'Desafío: ¿qué debes lograr?', oninput: (e) => { r.challenge = e.target.value; } }),
                h('input', { class: 'input', value: r.reward || '', maxlength: 100, placeholder: 'Recompensa al lograrla (opcional)', oninput: (e) => { r.reward = e.target.value; } }),
                r.done ? h('small', { class: 'muted' }, 'Ya lograda') : null));
          })),
          h('div', { class: 'row row--wrap' },
            h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { rows.push({ id: uid(), title: '', challenge: '', reward: '', level: lastLevel() }); draw(); body.querySelector('.stack > .stack:last-child .input')?.focus(); } }, icon('plus', 16), 'Etapa'),
            h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { rows.push({ id: uid(), title: '', challenge: '', reward: '', level: `Nivel ${new Set(rows.map((x) => x.level)).size + 1}` }); draw(); } }, icon('plus', 16), 'Nivel nuevo')),
          h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { saveStages(goalId, rows); api.close(); } }, 'Guardar camino')));
      };
      draw();
    },
  });
}
