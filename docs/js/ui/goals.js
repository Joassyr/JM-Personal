// METAS: crear (asistente guiado), ver, editar, tachar y eliminar.
// Método: Propósito (por qué) → Punto de llegada (medible, con fecha) → Ruta (hitos)
//         → Delimitaciones (lo que NO es visión es distracción) → Sistema (hábito diario).
import { AREAS, AREA_IDS, PROOFS, WEEKDAYS } from '../data/config.js';
import { addEvidence } from '../domain/evidence.js';
import { activeGoals, canAddGoal, completeStage, createGoal, currentStage, levelsOf, maxGoals, parseStages, progress, removeGoal, setMetricCurrent, stagesToText, toggleComplete, undoStage, updateGoal } from '../domain/goals.js';
import { seedDreams } from '../domain/seed.js';
import { openProofSheet } from './proof.js';
import { openStageEditor } from './stages.js';
import { addHabit, canAddHabit, habitCap, removeHabit } from '../domain/habits.js';
import { field, h, lines } from '../lib/dom.js';
import { daysBetween, fmtShort, todayKey } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { confirmSheet, openSheet } from './sheet.js';

let filter = 'todas';

export function Dreams() {
  const s = store.get();
  const list = s.goals.filter((g) => filter === 'todas' || g.area === filter);
  const active = list.filter((g) => g.status === 'active');
  const done = list.filter((g) => g.status === 'done');

  return h('div', { class: 'page' },
    h('div', { class: 'page__head' },
      h('div', null, h('p', { class: 'eyebrow' }, 'Rumbo'), h('h1', { class: 'h1' }, 'Sueños')),
      h('button', { class: 'btn btn--primary btn--fab-desktop', type: 'button', onclick: () => openGoalWizard() }, icon('plus', 18), 'Nuevo sueño o meta')),
    h('div', { class: 'tabs', role: 'tablist' },
      ['todas', ...AREA_IDS].map((id) => h('button', {
        class: `tab${filter === id ? ' is-on' : ''}`, role: 'tab', type: 'button', 'aria-selected': String(filter === id),
        style: id !== 'todas' ? { '--area': AREAS[id].color } : null,
        onclick: () => { filter = id; store.update(() => {}); },
      }, id === 'todas' ? 'Todas' : AREAS[id].label))),
    active.length
      ? h('div', { class: 'stack' }, active.map(GoalCard))
      : h('div', { class: 'empty' },
        h('p', { class: 'empty__title' }, filter === 'todas' ? 'Aún no tienes sueños' : `Sin metas en ${AREAS[filter].label}`),
        h('p', { class: 'muted' }, filter === 'todas' ? 'Cada sueño se vuelve un camino de niveles que desbloqueas paso a paso.' : AREAS[filter].hint),
        h('div', { class: 'row row--wrap' },
          h('button', { class: 'btn btn--primary', type: 'button', onclick: () => openGoalWizard(filter === 'todas' || filter === 'suenos' ? 'suenos' : filter) }, icon('plus', 18), 'Crear desde cero'),
          filter === 'todas' || filter === 'suenos' ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: seedDreams }, icon('suenos', 18), 'Sembrar mis sueños') : null)),
    done.length ? h('section', { class: 'done-block' },
      h('p', { class: 'eyebrow' }, `Logradas · ${done.length}`),
      h('div', { class: 'stack' }, done.map(GoalCard))) : null,
    h('button', { class: 'fab', type: 'button', 'aria-label': 'Nuevo sueño o meta', onclick: () => openGoalWizard() }, icon('plus', 26)));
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
    currentStage(g) && g.status === 'active' ? h('p', { class: 'goal__next' }, icon('flag', 14), ` ${currentStage(g).level}: `, h('b', null, currentStage(g).title)) : null,
    h('div', { class: 'goal__foot' }, Progress(pct), h('span', { class: 'num' }, `${Math.round(pct * 100)}%`)));
}

/* ───────────── Detalle ───────────── */

export function openGoalDetail(id) {
  openSheet({
    title: store.get().goals.find((g) => g.id === id)?.title || 'Meta',
    kicker: 'Sueño · camino',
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
            PathMap(g, api),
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
                icon('check', 16), g.status === 'done' ? 'Reabrir meta' : 'Tachar: lo logré'))));
      };
      draw();
      const off = store.subscribe(draw);
      const orig = api.close;
      api.close = () => { off(); orig(); };
    },
  });
}


/* ───────────── Mapa del camino (estilo Duolingo) ───────────── */

function PathMap(g, api) {
  const levels = levelsOf(g);
  const cur = currentStage(g);
  let n = 0;
  return h('div', { class: 'block' },
    h('div', { class: 'row row--between' }, h('p', { class: 'eyebrow' }, 'Tu camino · se desbloquea paso a paso'),
      h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => openStageEditor(g.id) }, icon('edit', 14), g.stages.length ? 'Editar camino' : 'Crear camino')),
    h('div', { class: 'path' },
      levels.map((lv, li) => h('section', { class: `lvl${lv.complete ? ' is-done' : ''}${lv.current ? ' is-cur' : ''}` },
        h('header', { class: 'lvl__head' },
          h('span', { class: 'lvl__n' }, lv.complete ? icon('check', 14) : li + 1),
          h('b', null, lv.name),
          h('small', { class: 'muted' }, `${lv.stages.filter((x) => x.done).length}/${lv.stages.length}`)),
        h('ol', { class: 'nodes' }, lv.stages.map((st) => {
          const i = n++;
          const isCur = st.id === cur?.id;
          const state = st.done ? 'done' : isCur ? 'cur' : 'lock';
          return h('li', { class: `node node--${state}`, style: { '--off': `${[0, 38, 62, 38, 0, -38, -62, -38][i % 8]}px` } },
            h('button', { class: 'node__btn', type: 'button', disabled: state === 'lock' && true,
              'aria-label': `${st.title}: ${state === 'done' ? 'lograda' : state === 'cur' ? 'etapa actual' : 'bloqueada'}`,
              onclick: () => openStage(g, st, state, api) }, icon(state === 'done' ? 'check' : state === 'cur' ? 'flag' : 'lock', 22)),
            h('span', { class: 'node__t' }, st.title));
        })))),
      h('div', { class: `summit${g.status === 'done' ? ' is-done' : ''}` }, icon('suenos', 26), h('b', null, g.status === 'done' ? 'Cumbre alcanzada' : 'La cumbre'), h('small', { class: 'muted' }, g.finish))));
}

function openStage(g, st, state) {
  openSheet({
    title: st.title, kicker: `${st.level} · ${g.title}`,
    render(body, api) {
      const ev = store.get().evidence.find((e) => e.id === st.evidenceId);
      body.append(
        st.challenge ? h('p', { class: 'lead' }, st.challenge) : null,
        st.reward ? h('p', { class: 'chip chip--ok' }, `Recompensa: ${st.reward}${state === 'done' && !st.claimed ? ' (reclámala en Premios)' : ''}`) : null,
        state === 'done' ? h('p', { class: 'chip chip--ok' }, `Lograda${ev?.text ? ` · “${ev.text}”` : ''}`) : null,
        h('div', { class: 'row row--between' },
          state === 'done' ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { undoStage(g.id); api.close(); } }, 'Deshacer última etapa') : h('span'),
          state === 'cur' ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => {
            api.close();
            openProofSheet({ title: st.title, kind: 'nota', onDone: (proof) => {
              const evId = proof ? addEvidence({ ...proof, date: todayKey(), goalId: g.id, stageId: st.id, title: st.title }) : null;
              completeStage(g.id, st.id, evId);
            } });
          } }, icon('check', 16), 'Completar etapa') : null));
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
      const proof = h('select', { class: 'input' }, Object.entries(PROOFS).map(([k, v]) => h('option', { value: k, selected: k === 'nota' }, v.label)));
      const dayBtns = WEEKDAYS.map((d) => h('button', { type: 'button', class: 'day is-on', 'aria-pressed': 'true', 'aria-label': d.long,
        onclick: (e) => { days.has(d.n) ? days.delete(d.n) : days.add(d.n); const on = days.has(d.n); e.currentTarget.classList.toggle('is-on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, d.short));
      body.append(h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        if (!name.value.trim() || !days.size) return;
        addHabit({ goalId, name: name.value, cue: cue.value, minimal: minimal.value, proof: proof.value, days: [...days] });
        api.close();
      } },
        field('¿Qué vas a hacer?', name),
        field('Disparador (intención de implementación)', cue, '“Después de ___, haré ___” es el mejor predictor de que ocurra.'),
        field('Versión mínima (2 minutos)', minimal, 'Lo que haces incluso en tu peor día. Así no se rompe la cadena.'),
        field('Prueba al completar', proof, 'Nota, foto/captura o un dato: tu bitácora de evidencias.'),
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
    stages: stagesToText(editing.stages), reward: editing.reward || '', boundaries: editing.boundaries.join('\n'), habit: { name: '', cue: '', minimal: '' },
  } : {
    area: presetArea || AREA_IDS.find((a) => canAddGoal(s0, a)) || 'espiritual', title: '', purpose: '', finish: '', deadline: '',
    useMetric: false, mTarget: '', mCurrent: 0, mUnit: '', stages: '', reward: '', boundaries: '', habit: { name: '', cue: '', minimal: '' },
  };
  const steps = ['Sueño', 'Propósito', 'Camino', 'Límites', ...(editing ? [] : ['Sistema'])];
  let step = 0;

  openSheet({
    title: editing ? 'Editar' : 'Nuevo sueño o meta', kicker: `Paso ${1} de ${steps.length}`, wide: true,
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
              }, h('b', null, AREAS[a].label), h('small', null, full(a) ? `Lleno (${maxGoals(a)}/${maxGoals(a)})` : AREAS[a].hint))))),
            field('¿Qué quieres lograr?', title, `Ideas: ${AREAS[d.area].ejemplos.join(' · ')}`));
          collect = () => {
            d.title = title.value.trim();
            if (!d.title) return fail('Ponle nombre a tu meta.'), false;
            if (full(d.area)) return fail(`Ya tienes ${maxGoals(d.area)} activas en ${AREAS[d.area].label}. Termina o tacha una primero: enfoque es decir no.`), false;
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
          const rw = h('input', { class: 'input', value: d.reward, maxlength: 100, placeholder: 'Ej.: Un viaje' });
          const ms = h('textarea', { class: 'input', rows: 8, placeholder: '# Nivel 1: Fundamento\nEtapa | desafío para lograrla\nOtra etapa | otro desafío\n# Nivel 2: ...', maxlength: 2500 }, d.stages);
          content = h('div', { class: 'form' },
            field('Punto de llegada', finish, 'Concreto y verificable. Sin “mejorar”, con “lograr”.'),
            field('¿Para cuándo?', deadline),
            toggle, metricBox,
            field('Recompensa al llegar a la cumbre', rw, 'Algo que te motive: una cena, un viaje, un regalo…'),
            field('Camino: niveles y etapas', ms, 'Opcional: también puedes crearlo después con el editor. Una línea con # abre un nivel; cada etapa: «Título | desafío | recompensa». Se desbloquean en orden, como un juego.'));
          collect = () => {
            d.finish = finish.value.trim(); d.deadline = deadline.value;
            d.mTarget = mt.value; d.mCurrent = mc.value; d.mUnit = mu.value.trim(); d.stages = ms.value; d.reward = rw.value.trim();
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
              h('p', { class: 'lead' }, 'Tu meta se cumple con lo que haces cada día. Elige UN hábito pequeño; cada día pedirá una prueba.'),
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
            } }, last ? (editing ? 'Guardar cambios' : 'Crear') : 'Siguiente')));
        body.querySelector('input, textarea')?.focus({ preventScroll: true });
      };

      function save() {
        const payload = {
          area: d.area, title: d.title, purpose: d.purpose, finish: d.finish, deadline: d.deadline,
          metric: d.useMetric ? { target: Number(d.mTarget), current: Number(d.mCurrent) || 0, unit: d.mUnit } : null,
          reward: d.reward, stages: parseStages(d.stages), boundaries: lines(d.boundaries),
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
