// METAS: crear (asistente guiado), ver, editar, tachar y eliminar.
// Método: Propósito (por qué) → Punto de llegada (medible, con fecha) → Ruta (hitos)
//         → Delimitaciones (lo que NO es visión es distracción) → Sistema (hábito diario).
import { AREAS, AREA_IDS, LIMITS, WEEKDAYS } from '../data/config.js';
import { activeGoals, canAddGoal, createGoal, progress, removeGoal, setMetricCurrent, toggleComplete, toggleMilestone, updateGoal } from '../domain/goals.js';
import { addHabit, canAddHabit, habitCap, removeHabit } from '../domain/habits.js';
import { field, h, lines } from '../lib/dom.js';
import { daysBetween, fmtShort, todayKey } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { confirmSheet, openSheet } from './sheet.js';

let filter = 'todas';

export function Goals() {
  const s = store.get();
  const list = s.goals.filter((g) => filter === 'todas' || g.area === filter);
  const active = list.filter((g) => g.status === 'active');
  const done = list.filter((g) => g.status === 'done');

  return h('div', { class: 'page' },
    h('div', { class: 'page__head' },
      h('div', null, h('p', { class: 'eyebrow' }, 'Rumbo'), h('h1', { class: 'h1' }, 'Metas')),
      h('button', { class: 'btn btn--primary btn--fab-desktop', type: 'button', onclick: () => openGoalWizard() }, icon('plus', 18), 'Nueva meta')),
    h('div', { class: 'tabs', role: 'tablist' },
      ['todas', ...AREA_IDS].map((id) => h('button', {
        class: `tab${filter === id ? ' is-on' : ''}`, role: 'tab', type: 'button', 'aria-selected': String(filter === id),
        style: id !== 'todas' ? { '--area': AREAS[id].color } : null,
        onclick: () => { filter = id; store.update(() => {}); },
      }, id === 'todas' ? 'Todas' : AREAS[id].label))),
    active.length
      ? h('div', { class: 'stack' }, active.map(GoalCard))
      : h('div', { class: 'empty' },
        h('p', { class: 'empty__title' }, filter === 'todas' ? 'Aún no tienes metas' : `Sin metas en ${AREAS[filter].label}`),
        h('p', { class: 'muted' }, filter === 'todas' ? 'Una meta clara vale más que diez deseos.' : AREAS[filter].hint),
        h('button', { class: 'btn btn--primary', type: 'button', onclick: () => openGoalWizard(filter === 'todas' ? undefined : filter) }, icon('plus', 18), 'Crear meta')),
    done.length ? h('section', { class: 'done-block' },
      h('p', { class: 'eyebrow' }, `Logradas · ${done.length}`),
      h('div', { class: 'stack' }, done.map(GoalCard))) : null,
    h('button', { class: 'fab', type: 'button', 'aria-label': 'Nueva meta', onclick: () => openGoalWizard() }, icon('plus', 26)));
}

function Progress(pct) {
  return h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': Math.round(pct * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 },
    h('i', { style: { width: `${Math.round(pct * 100)}%` } }));
}

function GoalCard(g) {
  const area = AREAS[g.area];
  const pct = progress(g);
  const left = g.deadline ? daysBetween(todayKey(), g.deadline) : null;
  return h('button', { class: `card goal${g.status === 'done' ? ' is-done' : ''}`, type: 'button', style: { '--area': area.color }, onclick: () => openGoalDetail(g.id) },
    h('div', { class: 'goal__top' },
      h('span', { class: 'chip chip--area' }, area.label),
      left != null && g.status === 'active'
        ? h('span', { class: `chip${left < 0 ? ' chip--warn' : ''}` }, left < 0 ? `Venció ${fmtShort(g.deadline)}` : left === 0 ? 'Vence hoy' : `${left} días`)
        : null),
    h('h3', { class: 'goal__title' }, h('span', { class: 'strike' }, g.title)),
    h('p', { class: 'goal__purpose' }, g.purpose),
    h('div', { class: 'goal__foot' }, Progress(pct), h('span', { class: 'num' }, `${Math.round(pct * 100)}%`)));
}

/* ───────────── Detalle ───────────── */

export function openGoalDetail(id) {
  openSheet({
    title: store.get().goals.find((g) => g.id === id)?.title || 'Meta',
    kicker: 'Meta',
    wide: true,
    render(body, api) {
      const draw = () => {
        const s = store.get();
        const g = s.goals.find((x) => x.id === id);
        if (!g) { api.close(); return; }
        const area = AREAS[g.area];
        const habits = s.habits.filter((hb) => hb.goalId === id);
        body.replaceChildren(
          h('div', { class: 'detail', style: { '--area': area.color } },
            h('div', { class: 'row' }, h('span', { class: 'chip chip--area' }, area.label),
              g.deadline ? h('span', { class: 'chip' }, `Meta para ${fmtShort(g.deadline)}`) : null,
              g.status === 'done' ? h('span', { class: 'chip chip--ok' }, 'Lograda') : null),
            Block('Propósito · ¿para qué?', g.purpose),
            Block('Punto de llegada', g.finish),
            g.metric ? h('div', { class: 'block' },
              h('p', { class: 'eyebrow' }, 'Avance medible'),
              h('div', { class: 'metric' },
                h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: 0, value: g.metric.current, 'aria-label': 'Valor actual',
                  onchange: (e) => setMetricCurrent(id, e.target.value) }),
                h('span', { class: 'muted' }, `de ${g.metric.target} ${g.metric.unit}`)),
              Progress(progress(g))) : null,
            g.milestones.length ? h('div', { class: 'block' },
              h('p', { class: 'eyebrow' }, 'Ruta de llegada'),
              h('ul', { class: 'ms' }, g.milestones.map((m) => h('li', null,
                h('label', { class: `ms__item${m.done ? ' is-done' : ''}` },
                  h('input', { type: 'checkbox', checked: m.done, onchange: () => toggleMilestone(id, m.id) }),
                  h('span', { class: 'ms__box' }, icon('check', 14)),
                  h('span', { class: 'ms__text' }, m.text)))))) : null,
            g.boundaries.length ? h('div', { class: 'block block--fence' },
              h('p', { class: 'eyebrow' }, 'Fuera de la visión · es distracción'),
              h('ul', { class: 'fence' }, g.boundaries.map((b) => h('li', null, b)))) : null,
            h('div', { class: 'block' },
              h('p', { class: 'eyebrow' }, 'Sistema diario'),
              habits.length
                ? h('ul', { class: 'mini' }, habits.map((hb) => h('li', null,
                  h('div', null, h('b', null, hb.name), hb.cue ? h('span', { class: 'muted' }, ` · ${hb.cue}`) : null),
                  h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar hábito ${hb.name}`,
                    onclick: async () => { if (await confirmSheet({ title: 'Quitar hábito', message: `¿Quitar “${hb.name}”?`, confirmLabel: 'Quitar', danger: true })) removeHabit(hb.id); } }, icon('trash', 18)))))
                : h('p', { class: 'muted' }, 'Sin hábitos aún. Una meta sin sistema es solo un deseo.'),
              g.status === 'active' ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openHabitForm(id) }, icon('plus', 16), 'Agregar hábito') : null),
            h('div', { class: 'row row--end row--wrap actions' },
              h('button', { class: 'btn btn--danger-ghost', type: 'button', onclick: async () => {
                if (await confirmSheet({ title: 'Eliminar meta', message: `Se borrará “${g.title}” y sus hábitos. No se puede deshacer.`, confirmLabel: 'Eliminar', danger: true })) { removeGoal(id); api.close(); }
              } }, icon('trash', 16), 'Eliminar'),
              h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { api.close(); openGoalWizard(undefined, id); } }, icon('edit', 16), 'Editar'),
              h('button', { class: 'btn btn--primary', type: 'button', onclick: () => toggleComplete(id) },
                icon('check', 16), g.status === 'done' ? 'Reabrir meta' : 'Tachar: la logré'))));
      };
      draw();
      const off = store.subscribe(draw);
      const orig = api.close;
      api.close = () => { off(); orig(); };
    },
  });
}

const Block = (label, text) => h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, label), h('p', { class: 'block__text' }, text));

/* ───────────── Formulario de hábito ───────────── */

export function openHabitForm(goalId) {
  openSheet({
    title: 'Nuevo hábito', kicker: 'Sistema',
    render(body, api) {
      const s = store.get();
      if (!canAddHabit(s)) {
        const { cap, toNext } = habitCap(s);
        body.append(
          h('p', null, `Ya tienes ${cap} hábitos activos, tu límite de hoy.`),
          h('p', { class: 'muted' }, `Para no sobrecargarte, el límite sube con constancia: te faltan ${toNext} días perfectos para desbloquear uno más. Quita uno o espera.`),
          h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: api.close }, 'Entendido')));
        return;
      }
      const days = new Set([0, 1, 2, 3, 4, 5, 6]);
      const name = h('input', { class: 'input', placeholder: 'Ej.: Leer 1 capítulo de Juan', maxlength: 80, required: true });
      const cue = h('input', { class: 'input', placeholder: 'Ej.: Después de mi café de la mañana', maxlength: 100 });
      const minimal = h('input', { class: 'input', placeholder: 'Ej.: Leer 1 versículo', maxlength: 80 });
      const dayBtns = WEEKDAYS.map((d) => h('button', { type: 'button', class: 'day is-on', 'aria-pressed': 'true', 'aria-label': d.long,
        onclick: (e) => { days.has(d.n) ? days.delete(d.n) : days.add(d.n); const on = days.has(d.n); e.currentTarget.classList.toggle('is-on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, d.short));
      body.append(h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        if (!name.value.trim() || !days.size) return;
        addHabit({ goalId, name: name.value, cue: cue.value, minimal: minimal.value, days: [...days] });
        api.close();
      } },
        field('¿Qué vas a hacer?', name),
        field('Disparador (intención de implementación)', cue, '“Después de ___, haré ___” es el mejor predictor de que ocurra.'),
        field('Versión mínima (2 minutos)', minimal, 'Lo que haces incluso en tu peor día. Así no se rompe la cadena.'),
        h('div', { class: 'field' }, h('span', { class: 'field__label' }, 'Días'), h('div', { class: 'days' }, dayBtns)),
        h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'submit' }, 'Guardar hábito'))));
      name.focus();
    },
  });
}

/* ───────────── Asistente de meta (crear / editar) ───────────── */

export function openGoalWizard(presetArea, editId) {
  const s0 = store.get();
  const editing = editId ? s0.goals.find((g) => g.id === editId) : null;
  const d = editing ? {
    area: editing.area, title: editing.title, purpose: editing.purpose, finish: editing.finish, deadline: editing.deadline,
    useMetric: !!editing.metric, mTarget: editing.metric?.target ?? '', mCurrent: editing.metric?.current ?? 0, mUnit: editing.metric?.unit ?? '',
    milestones: editing.milestones.map((m) => m.text).join('\n'), boundaries: editing.boundaries.join('\n'), habit: { name: '', cue: '', minimal: '' },
  } : {
    area: presetArea || AREA_IDS.find((a) => canAddGoal(s0, a)) || 'espiritual', title: '', purpose: '', finish: '', deadline: '',
    useMetric: false, mTarget: '', mCurrent: 0, mUnit: '', milestones: '', boundaries: '', habit: { name: '', cue: '', minimal: '' },
  };
  const steps = ['Meta', 'Propósito', 'Llegada', 'Límites', ...(editing ? [] : ['Sistema'])];
  let step = 0;

  openSheet({
    title: editing ? 'Editar meta' : 'Nueva meta', kicker: `Paso ${1} de ${steps.length}`, wide: true,
    render(body, api) {
      const draw = () => {
        const sheetKicker = body.parentElement.querySelector('.eyebrow');
        if (sheetKicker) sheetKicker.textContent = `Paso ${step + 1} de ${steps.length} · ${steps[step]}`;
        const err = h('p', { class: 'error', role: 'alert', hidden: true });
        const fail = (m) => { err.textContent = m; err.hidden = false; };
        let content;
        let collect = () => true;
        const s = store.get();

        if (step === 0) {
          const title = h('input', { class: 'input input--lg', value: d.title, placeholder: 'Ej.: Leer la Biblia completa este año', maxlength: 90 });
          const full = (a) => !editing && !canAddGoal(s, a);
          content = h('div', { class: 'form' },
            h('div', { class: 'field' }, h('span', { class: 'field__label' }, 'Área de vida'),
              h('div', { class: 'areas' }, AREA_IDS.map((a) => h('button', {
                type: 'button', class: `area${d.area === a ? ' is-on' : ''}`, style: { '--area': AREAS[a].color }, disabled: editing ? a !== d.area : false,
                onclick: () => { d.title = title.value; d.area = a; draw(); },
              }, h('b', null, AREAS[a].label), h('small', null, full(a) ? `Lleno (${LIMITS.goalsPerArea}/${LIMITS.goalsPerArea})` : AREAS[a].hint))))),
            field('¿Qué quieres lograr?', title, `Ideas: ${AREAS[d.area].ejemplos.join(' · ')}`));
          collect = () => {
            d.title = title.value.trim();
            if (!d.title) return fail('Ponle nombre a tu meta.'), false;
            if (full(d.area)) return fail(`Ya tienes ${LIMITS.goalsPerArea} metas activas en ${AREAS[d.area].label}. Termina o tacha una primero: enfoque es decir no.`), false;
            return true;
          };
        } else if (step === 1) {
          const purpose = h('textarea', { class: 'input', rows: 5, placeholder: 'Porque… / Si lo logro, mi vida cambia en…', maxlength: 400 }, d.purpose);
          content = h('div', { class: 'form' },
            h('p', { class: 'lead' }, 'Un porqué fuerte sostiene lo que la motivación no puede.'),
            field('Propósito: ¿para qué es importante?', purpose, 'Escribe lo que ganarás tú, y a quiénes bendecirá.'));
          collect = () => { d.purpose = purpose.value.trim(); return d.purpose ? true : (fail('Escribe el propósito: es lo que te sostendrá.'), false); };
        } else if (step === 2) {
          const finish = h('textarea', { class: 'input', rows: 3, placeholder: 'Sabré que llegué cuando…', maxlength: 300 }, d.finish);
          const deadline = h('input', { class: 'input', type: 'date', value: d.deadline, min: todayKey() });
          const metricBox = h('div', { class: 'metric-form', hidden: !d.useMetric });
          const mt = h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: 0, value: d.mTarget, placeholder: 'Meta' });
          const mc = h('input', { class: 'input num', type: 'number', inputmode: 'decimal', min: 0, value: d.mCurrent, placeholder: 'Hoy' });
          const mu = h('input', { class: 'input', value: d.mUnit, placeholder: 'Unidad: USD, libros, kg…', maxlength: 14 });
          metricBox.append(field('Meta', mt), field('Hoy', mc), field('Unidad', mu));
          const toggle = h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: d.useMetric, onchange: (e) => { d.useMetric = e.target.checked; metricBox.hidden = !d.useMetric; } }), h('span', { class: 'switch__ui' }), h('span', null, 'Se mide con un número'));
          const ms = h('textarea', { class: 'input', rows: 4, placeholder: 'Un hito por línea\nMes 1: …\nMes 3: …', maxlength: 600 }, d.milestones);
          content = h('div', { class: 'form' },
            field('Punto de llegada', finish, 'Concreto y verificable. Sin “mejorar”, con “lograr”.'),
            field('¿Para cuándo?', deadline),
            toggle, metricBox,
            field('Ruta: hitos en el camino', ms, 'De 2 a 5 hitos. Dividir la meta la hace caminable.'));
          collect = () => {
            d.finish = finish.value.trim(); d.deadline = deadline.value;
            d.mTarget = mt.value; d.mCurrent = mc.value; d.mUnit = mu.value.trim(); d.milestones = ms.value;
            if (!d.finish) return fail('Define cómo sabrás que llegaste.'), false;
            if (d.useMetric && !(Number(d.mTarget) > 0)) return fail('Si se mide con número, indica la meta.'), false;
            return true;
          };
        } else if (step === 3) {
          const b = h('textarea', { class: 'input', rows: 5, placeholder: 'Una por línea\nNo aceptaré proyectos que…\nNo gastaré en…', maxlength: 500 }, d.boundaries);
          content = h('div', { class: 'form' },
            h('p', { class: 'lead' }, 'Lo que no es visión es distracción. Decide ahora lo que NO harás.'),
            field('Delimitaciones', b, 'Opcional, pero es lo que protege tu enfoque.'));
          collect = () => { d.boundaries = b.value; return true; };
        } else {
          if (!canAddHabit(s)) {
            const { cap } = habitCap(s);
            content = h('div', { class: 'form' }, h('p', { class: 'lead' }, `Ya tienes ${cap} hábitos activos, tu máximo por ahora.`),
              h('p', { class: 'muted' }, 'Guarda la meta; agrega su hábito cuando liberes espacio o desbloquees más con constancia.'));
          } else {
            const name = h('input', { class: 'input', value: d.habit.name, placeholder: 'Ej.: Leer 1 capítulo', maxlength: 80 });
            const cue = h('input', { class: 'input', value: d.habit.cue, placeholder: 'Después de mi café de la mañana', maxlength: 100 });
            const minimal = h('input', { class: 'input', value: d.habit.minimal, placeholder: 'Leer 1 versículo', maxlength: 80 });
            content = h('div', { class: 'form' },
              h('p', { class: 'lead' }, 'Tu meta se cumple con lo que haces cada día. Elige UN hábito pequeño.'),
              field('Hábito diario', name), field('Disparador', cue, 'Ancla el hábito a algo que ya haces.'), field('Versión mínima (2 minutos)', minimal));
            collect = () => { d.habit = { name: name.value.trim(), cue: cue.value.trim(), minimal: minimal.value.trim() }; return true; };
          }
        }

        const last = step === steps.length - 1;
        body.replaceChildren(
          h('div', { class: 'dots', 'aria-hidden': 'true' }, steps.map((_, i) => h('i', { class: i <= step ? 'on' : '' }))),
          content, err,
          h('div', { class: 'row row--between' },
            step > 0 ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { collect(); step--; draw(); } }, 'Atrás') : h('span'),
            h('button', { class: 'btn btn--primary', type: 'button', onclick: () => {
              if (!collect()) return;
              if (!last) { step++; draw(); return; }
              save(); api.close();
            } }, last ? (editing ? 'Guardar cambios' : 'Crear meta') : 'Siguiente')));
        body.querySelector('input, textarea')?.focus({ preventScroll: true });
      };

      function save() {
        const payload = {
          area: d.area, title: d.title, purpose: d.purpose, finish: d.finish, deadline: d.deadline,
          metric: d.useMetric ? { target: Number(d.mTarget), current: Number(d.mCurrent) || 0, unit: d.mUnit } : null,
          milestones: lines(d.milestones), boundaries: lines(d.boundaries),
        };
        if (editing) { updateGoal(editId, payload); return; }
        const id = createGoal(payload);
        if (d.habit.name) addHabit({ goalId: id, ...d.habit });
      }
      draw();
    },
  });
}

export { activeGoals };
