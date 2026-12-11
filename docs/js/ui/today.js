// HOY: tu asistente. Misiones del día (pocas), tu siguiente paso en el camino, y palabras que nutren.
import { AREAS } from '../data/config.js';
import { dailyPick } from '../data/content.js';
import { pickPhrase } from '../data/phrases.js';
import { addEvidence } from '../domain/evidence.js';
import { currentStage } from '../domain/goals.js';
import { dueHabits, habitCap, isDone, streak, toggleHabit } from '../domain/habits.js';
import { readyCount } from '../domain/rewards.js';
import { levelInfo, perfectStreak, totalXp } from '../domain/xp.js';
import { h } from '../lib/dom.js';
import { addDays, todayKey } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { openGoalDetail, openGoalWizard } from './goals.js';
import { openProofSheet } from './proof.js';
import { openSheet } from './sheet.js';

let justToggled = null;

function Ring({ done, total }) {
  const r = 34, c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  return h('div', { class: 'ring', role: 'img', 'aria-label': `${done} de ${total} misiones de hoy` },
    h('svg', { viewBox: '0 0 80 80', width: 88, height: 88 },
      h('circle', { cx: 40, cy: 40, r, class: 'ring__track' }),
      h('circle', { cx: 40, cy: 40, r, class: 'ring__bar', style: { strokeDasharray: c, strokeDashoffset: c * (1 - pct) } })),
    h('div', { class: 'ring__label' }, h('b', null, done), h('span', null, `/${total}`)));
}

function complete(hb, key) {
  const finish = (proof) => {
    justToggled = hb.id;
    toggleHabit(hb.id, key);
    if (proof) addEvidence({ ...proof, date: key, habitId: hb.id, goalId: hb.goalId, title: hb.name });
  };
  if (!hb.proof || hb.proof === 'ninguna') return finish(null);
  openProofSheet({ title: hb.name, kind: hb.proof, onDone: finish });
}

function Mission(s, hb, key) {
  const goal = s.goals.find((g) => g.id === hb.goalId);
  const area = AREAS[goal.area];
  const done = isDone(s, hb.id, key);
  const st = streak(s, hb, key);
  return h('li', { class: `habit${done ? ' is-done' : ''}${justToggled === hb.id ? ' just' : ''}`, style: { '--area': area.color } },
    h('button', {
      class: 'habit__check', type: 'button', 'aria-pressed': String(done),
      'aria-label': `${done ? 'Deshacer' : 'Completar'}: ${hb.name}`,
      onclick: () => (done ? (justToggled = null, toggleHabit(hb.id, key)) : complete(hb, key)),
    }, icon('check', 20)),
    h('div', { class: 'habit__main' },
      h('p', { class: 'habit__name' }, hb.name),
      hb.cue ? h('p', { class: 'habit__cue' }, hb.cue) : null,
      !done && hb.minimal ? h('p', { class: 'habit__min' }, `Versión mínima: ${hb.minimal}`) : null,
      h('p', { class: 'habit__meta' },
        h('span', { class: 'chip chip--area' }, area.label),
        !done && hb.proof && hb.proof !== 'ninguna' ? h('span', { class: 'chip' }, icon(hb.proof === 'foto' ? 'camera' : hb.proof === 'dato' ? 'hash' : 'edit', 12), ` Prueba: ${hb.proof}`) : null,
        st > 1 ? h('span', { class: 'streak' }, icon('flame', 14), ` ${st} días`) : null)));
}

function Level(s) {
  const info = levelInfo(totalXp(s));
  const streakN = perfectStreak(s, todayKey(), addDays);
  return h('div', { class: 'level' },
    h('div', { class: 'level__badge', 'aria-hidden': 'true' }, info.level),
    h('div', { class: 'level__main' },
      h('p', { class: 'level__t' }, h('b', null, info.title), h('span', { class: 'muted num' }, ` · ${info.xp} XP`)),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Progreso al siguiente nivel', 'aria-valuenow': Math.round(info.pct * 100) }, h('i', { style: { width: `${Math.round(info.pct * 100)}%` } })),
      h('p', { class: 'muted level__n' }, `${info.to - info.xp} XP para “${info.level >= 11 ? 'Cedro' : 'Nivel ' + (info.level + 1)}”`)),
    streakN ? h('div', { class: 'level__streak', title: 'Días perfectos seguidos' }, icon('flame', 18), h('b', { class: 'num' }, streakN)) : null);
}

function NextSteps(s) {
  const steps = s.goals.filter((g) => g.status === 'active' && g.area === 'suenos' && currentStage(g)).slice(0, 2);
  if (!steps.length) return null;
  return h('section', { class: 'block' },
    h('p', { class: 'eyebrow' }, 'Tu siguiente paso en el camino'),
    h('div', { class: 'stack' }, steps.map((g) => {
      const st = currentStage(g);
      return h('button', { class: 'card step', type: 'button', style: { '--area': AREAS.suenos.color }, onclick: () => openGoalDetail(g.id) },
        h('span', { class: 'step__pin' }, icon('flag', 18)),
        h('span', { class: 'step__main' }, h('small', null, `${g.title} · ${st.level}`), h('b', null, st.title), st.challenge ? h('span', { class: 'muted' }, st.challenge) : null),
        icon('chevron', 18));
    })));
}

function Closing(kind, key, name) {
  const p = pickPhrase(kind, key);
  return h('section', { class: `closing closing--${kind}` },
    h('p', { class: 'eyebrow' }, kind === 'victoria' ? 'Día completo' : 'Cierre del día'),
    h('blockquote', { class: 'closing__text' }, `“${p.text}”`),
    h('p', { class: 'quote__by' }, p.by === 'Rumbo' ? `— Para ti${name ? `, ${name}` : ''}` : `— ${p.by} · RVR1960`));
}

function openClose(key, name, allDone) {
  openSheet({ title: 'Cerrar mi día', kicker: 'Reflexión',
    render(body, api) {
      body.append(Closing(allDone ? 'victoria' : 'constancia', key, name),
        h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { store.update((s) => { s.closed[key] = true; }); api.close(); } }, 'Descansar')));
    } });
}

function Metrics(s, key) {
  const m = s.metrics[key];
  if (!m || !Object.keys(m).length) return null;
  return h('p', { class: 'metrics' }, Object.entries(m).map(([k, v]) => h('span', { class: 'chip' }, `${k}: ${v}`)));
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
  const name = s.settings.name;
  const pending = due.length - done;
  const say = !due.length ? 'Hoy no tienes misiones. Crea una para empezar.'
    : allDone ? 'Misiones cumplidas. Hoy ya ganaste.'
      : done === 0 ? `Hoy tienes ${due.length} ${due.length === 1 ? 'misión' : 'misiones'}. Empieza por la que más te cuesta.`
        : `Vas bien: ${pending === 1 ? 'te falta 1' : `te faltan ${pending}`}.`;

  return h('div', { class: 'page page--today' },
    h('section', { class: 'hero' },
      h('p', { class: 'eyebrow' }, 'Palabra de hoy'),
      h('blockquote', { class: 'verse' },
        h('p', { class: 'verse__text' }, `“${verse.text}”`),
        h('footer', { class: 'verse__ref' }, `${verse.ref} · RVR1960`))),
    h('section', { class: 'quote' },
      h('p', { class: 'quote__text' }, `“${quote.text}”`),
      h('p', { class: 'quote__by' }, h('b', null, quote.author), ' · ', quote.work)),
    Level(s),
    h('section', { class: 'today' },
      h('div', { class: 'today__head' },
        h('div', null,
          h('p', { class: 'eyebrow' }, 'Misiones de hoy'),
          h('h2', { class: 'h2' }, name ? `${greet}, ${name}` : greet),
          h('p', { class: 'muted' }, say)),
        due.length ? Ring({ done, total: due.length }) : null),
      due.length
        ? h('ul', { class: 'habits' }, due.map((hb) => Mission(s, hb, key)))
        : EmptyToday(s),
      Metrics(s, key),
      allDone ? Closing('victoria', key, name)
        : s.closed[key] ? Closing('constancia', key, name)
          : done > 0 || hour >= 20 ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openClose(key, name, false) }, 'Cerrar mi día') : null,
      s.settings.gate && due.length
        ? h('div', { class: `gate${allDone ? ' is-open' : ''}` },
          icon(allDone ? 'unlock' : 'lock', 20),
          h('p', null, allDone
            ? h('span', null, h('b', null, 'Redes ganadas.'), ' Has cumplido tu día; úsalas con intención.')
            : h('span', null, h('b', null, 'Redes en pausa.'), ` Te faltan ${pending} para ganarlas.`)))
        : null,
      h('p', { class: 'cap' }, `Carga diaria: hasta ${cap} misiones activas.`,
        toNext ? ` Faltan ${toNext} días perfectos para desbloquear una más.` : ' Has llegado al máximo.')),
    NextSteps(s),
    h('div', { class: 'row row--wrap link-log' },
      h('a', { class: 'btn btn--ghost', href: '#/premios' }, icon('suenos', 16), readyCount(s) ? `Premios (${readyCount(s)} por reclamar)` : 'Premios'),
      h('a', { class: 'btn btn--ghost', href: '#/bitacora' }, icon('book', 16), 'Bitácora')));
}

function EmptyToday(s) {
  const hasDreams = s.goals.some((g) => g.status === 'active');
  return h('div', { class: 'empty' },
    h('p', { class: 'empty__title' }, hasDreams ? 'Falta un hábito pequeño' : 'Empieza con un sueño'),
    h('p', { class: 'muted' }, 'Define el propósito, el camino y un hábito de 2 minutos. Lo demás vendrá después.'),
    h('a', { class: 'btn btn--primary', href: '#/suenos' }, icon('suenos', 18), hasDreams ? 'Ir a Sueños' : 'Crear o sembrar mis sueños'));
}
