// HOY: versículo, frase, y solo lo que toca hoy. Poco, claro, ordenado.
import { AREAS } from '../data/config.js';
import { dailyPick } from '../data/content.js';
import { dueHabits, habitCap, isDone, streak, toggleHabit } from '../domain/habits.js';
import { h } from '../lib/dom.js';
import { todayKey } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { openGoalWizard } from './goals.js';

let justToggled = null;

function Ring({ done, total }) {
  const r = 34, c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  return h('div', { class: 'ring', role: 'img', 'aria-label': `${done} de ${total} hábitos de hoy` },
    h('svg', { viewBox: '0 0 80 80', width: 88, height: 88 },
      h('circle', { cx: 40, cy: 40, r, class: 'ring__track' }),
      h('circle', { cx: 40, cy: 40, r, class: 'ring__bar', style: { strokeDasharray: c, strokeDashoffset: c * (1 - pct) } })),
    h('div', { class: 'ring__label' }, h('b', null, done), h('span', null, `/${total}`)));
}

function HabitRow(s, hb, key) {
  const goal = s.goals.find((g) => g.id === hb.goalId);
  const area = AREAS[goal.area];
  const done = isDone(s, hb.id, key);
  const st = streak(s, hb, key);
  return h('li', { class: `habit${done ? ' is-done' : ''}${justToggled === hb.id ? ' just' : ''}`, style: { '--area': area.color } },
    h('button', {
      class: 'habit__check', type: 'button', 'aria-pressed': String(done),
      'aria-label': `${done ? 'Desmarcar' : 'Completar'}: ${hb.name}`,
      onclick: () => { justToggled = hb.id; toggleHabit(hb.id, key); },
    }, icon('check', 20)),
    h('div', { class: 'habit__main' },
      h('p', { class: 'habit__name' }, hb.name),
      hb.cue ? h('p', { class: 'habit__cue' }, hb.cue) : null,
      !done && hb.minimal ? h('p', { class: 'habit__min' }, `Versión mínima: ${hb.minimal}`) : null,
      h('p', { class: 'habit__meta' },
        h('span', { class: 'chip chip--area' }, goal.title),
        st > 1 ? h('span', { class: 'streak' }, icon('flame', 14), ` ${st} días`) : null)));
}

export function Today() {
  const s = store.get();
  const key = todayKey();
  const { verse, quote } = dailyPick();
  const due = dueHabits(s, key);
  const done = due.filter((hb) => isDone(s, hb.id, key)).length;
  const allDone = due.length > 0 && done === due.length;
  const { cap, toNext } = habitCap(s);
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';

  const view = h('div', { class: 'page page--today' },
    h('section', { class: 'hero' },
      h('p', { class: 'eyebrow' }, 'Palabra de hoy'),
      h('blockquote', { class: 'verse' },
        h('p', { class: 'verse__text' }, `“${verse.text}”`),
        h('footer', { class: 'verse__ref' }, `${verse.ref} · RVR1960`))),
    h('section', { class: 'quote' },
      h('p', { class: 'quote__text' }, `“${quote.text}”`),
      h('p', { class: 'quote__by' }, h('b', null, quote.author), ' · ', quote.work)),
    h('section', { class: 'today' },
      h('div', { class: 'today__head' },
        h('div', null,
          h('p', { class: 'eyebrow' }, 'Tu día'),
          h('h2', { class: 'h2' }, s.settings.name ? `${greet}, ${s.settings.name}` : greet),
          h('p', { class: 'muted' }, due.length
            ? (allDone ? 'Todo cumplido. Hoy ya ganaste.' : 'Pocas cosas bien hechas valen más que muchas a medias.')
            : 'Sin hábitos para hoy.')),
        due.length ? Ring({ done, total: due.length }) : null),
      due.length
        ? h('ul', { class: 'habits' }, due.map((hb) => HabitRow(s, hb, key)))
        : EmptyToday(s),
      s.settings.gate && due.length
        ? h('div', { class: `gate${allDone ? ' is-open' : ''}` },
          icon(allDone ? 'unlock' : 'lock', 20),
          h('p', null, allDone
            ? h('span', null, h('b', null, 'Redes ganadas.'), ' Has cumplido tu día; úsalas con intención.')
            : h('span', null, h('b', null, 'Redes en pausa.'), ` Te faltan ${due.length - done} para ganarlas.`)))
        : null,
      h('p', { class: 'cap' }, `Carga diaria: hasta ${cap} hábitos activos.`,
        toNext ? ` Faltan ${toNext} días perfectos para desbloquear uno más.` : ' Has llegado al máximo.')));
  return view;
}

function EmptyToday(s) {
  return h('div', { class: 'empty' },
    h('p', { class: 'empty__title' }, s.goals.some((g) => g.status === 'active') ? 'Esta meta aún no tiene un sistema' : 'Empieza con una sola meta'),
    h('p', { class: 'muted' }, 'Define el propósito, el punto de llegada y un hábito pequeño. Lo demás vendrá después.'),
    h('button', { class: 'btn btn--primary', type: 'button', onclick: () => openGoalWizard() }, icon('plus', 18), 'Crear mi primera meta'));
}
