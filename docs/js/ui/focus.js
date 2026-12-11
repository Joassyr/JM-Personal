// ENFOQUE: sesiones de trabajo profundo con "compuerta" (primero lo primero) + guía honesta para bloquear redes.
//
// IMPORTANTE (límite técnico real): una app web/PWA NO puede bloquear otras apps del teléfono.
// Aquí hacemos lo que sí es posible: compuerta de hábitos, temporizador que sobrevive a segundo plano,
// y una guía para activar el bloqueo nativo (Tiempo en pantalla / Bienestar digital).
// El bloqueo automático real requiere la versión nativa (Capacitor) — ver README, Fase 3.
import { FOCUS_MINUTES } from '../data/config.js';
import { dueHabits, isDone } from '../domain/habits.js';
import { h } from '../lib/dom.js';
import { addDays, todayKey, uid } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { confirmSheet, openSheet } from './sheet.js';

let minutes = 25;
let intention = '';
let active = null; // {endAt, minutes, intention, timer}

const mmss = (ms) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

function minutesOn(s, keys) {
  return s.focus.sessions.filter((x) => keys.includes(x.date)).reduce((a, x) => a + x.minutes, 0);
}

export function Focus() {
  const s = store.get();
  const key = todayKey();
  const due = dueHabits(s, key);
  const pending = due.filter((hb) => !isDone(s, hb.id, key));
  const gated = s.settings.gate && pending.length > 0;
  const week = Array.from({ length: 7 }, (_, i) => addDays(key, -i));
  const input = h('input', { class: 'input input--lg', placeholder: '¿En qué vas a enfocarte?', maxlength: 90, value: intention,
    oninput: (e) => { intention = e.target.value; } });

  return h('div', { class: 'page' },
    h('div', { class: 'page__head' }, h('div', null, h('p', { class: 'eyebrow' }, 'Atención'), h('h1', { class: 'h1' }, 'Enfoque'))),

    h('section', { class: 'focus-card' },
      gated
        ? h('div', { class: 'challenge' },
          icon('lock', 22),
          h('div', null, h('p', { class: 'challenge__t' }, 'Primero lo primero'),
            h('p', { class: 'muted' }, `Completa ${pending.length === 1 ? 'tu hábito pendiente' : `tus ${pending.length} hábitos pendientes`} para desbloquear la sesión:`),
            h('ul', { class: 'challenge__l' }, pending.map((hb) => h('li', null, hb.name)))),
          h('a', { class: 'btn btn--ghost', href: '#/hoy' }, 'Ir a Hoy'))
        : null,
      field(input),
      h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Duración' },
        FOCUS_MINUTES.map((m) => h('button', { class: `chip-btn${minutes === m ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(minutes === m),
          onclick: () => { minutes = m; store.update(() => {}); } }, `${m} min`))),
      h('button', { class: 'btn btn--primary btn--xl', type: 'button', disabled: gated, onclick: () => start() }, icon('enfoque', 20), 'Comenzar sesión'),
      s.settings.shortcut
        ? h('a', { class: 'btn btn--ghost', href: `shortcuts://run-shortcut?name=${encodeURIComponent(s.settings.shortcut)}` }, icon('bolt', 16), 'Activar Concentración de iPhone')
        : h('p', { class: 'muted' }, 'Tip: crea un Atajo que active tu Concentración y escribe su nombre en Ajustes para lanzarlo desde aquí.')),

    h('section', { class: 'grid2' },
      h('div', { class: 'stat' }, h('p', { class: 'stat__l' }, 'Hoy'), h('p', { class: 'stat__v num' }, `${minutesOn(s, [key])} min`)),
      h('div', { class: 'stat' }, h('p', { class: 'stat__l' }, 'Últimos 7 días'), h('p', { class: 'stat__v num' }, `${minutesOn(s, week)} min`))),

    h('section', { class: 'block' },
      h('p', { class: 'eyebrow' }, 'Mi lista de distracciones'),
      h('p', { class: 'muted' }, 'Lo que te roba el día. Mantenerlo visible ayuda a decidir antes de abrirlo.'),
      h('div', { class: 'tags' }, s.focus.avoid.map((a) => h('span', { class: 'tag' }, a,
        h('button', { type: 'button', 'aria-label': `Quitar ${a}`, onclick: () => store.update((st) => { st.focus.avoid = st.focus.avoid.filter((x) => x !== a); }) }, icon('x', 12))))),
      h('form', { class: 'row', onsubmit: (e) => {
        e.preventDefault();
        const v = e.target.elements.app.value.trim();
        if (v) store.update((st) => { if (!st.focus.avoid.includes(v)) st.focus.avoid.push(v); });
      } }, h('input', { class: 'input', name: 'app', placeholder: 'Agregar app o sitio', maxlength: 30 }), h('button', { class: 'btn btn--ghost', type: 'submit' }, 'Agregar'))),

    h('details', { class: 'block how' },
      h('summary', null, 'Cómo bloquear redes de verdad en tu teléfono'),
      h('div', { class: 'how__body' },
        h('p', null, h('b', null, 'iPhone: '), 'Ajustes → Concentración → crea un modo “Enfoque” → Apps → silencia/limita las redes. Con Tiempo en pantalla → Límites de apps, pon un límite y una clave que no sepas (pídele a alguien de confianza que la ponga).'),
        h('p', null, h('b', null, 'Android: '), 'Ajustes → Bienestar digital → Modo concentración → elige las apps a pausar. También puedes poner temporizadores por app.'),
        h('p', { class: 'muted' }, 'Una app web no puede encender tu Concentración por sí sola: por eso usamos un Atajo que tú creas. Tampoco puede bloquear otras apps; el sistema operativo sí. En una fase futura, empaquetaremos Rumbo como app nativa para que el bloqueo se active solo mientras tengas hábitos pendientes.'))));
}

function openBreak(done) {
  const rest = done >= 45 ? 10 : 5;
  openSheet({ title: `Descansa ${rest} minutos`, kicker: 'Sesión terminada',
    render(body, api) {
      body.append(
        h('p', { class: 'lead' }, 'Tu mente rinde más cuando descansa. Aléjate de la pantalla.'),
        h('ul', { class: 'principles' }, h('li', null, 'Levántate y estira el cuello y la espalda.'), h('li', null, 'Toma agua.'), h('li', null, 'Mira lejos por 20 segundos (regla 20-20-20).'), h('li', null, 'Una oración corta de gratitud.')),
        h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: api.close }, 'Listo')));
    } });
}

const field = (control) => h('div', { class: 'field' }, control);

/* ───────────── Sesión a pantalla completa ───────────── */

function start() {
  if (active) return;
  const s = store.get();
  const key = todayKey();
  const pending = dueHabits(s, key).filter((hb) => !isDone(s, hb.id, key));
  if (s.settings.gate && pending.length) return;

  const endAt = Date.now() + minutes * 60000;
  const label = h('p', { class: 'session__time num' });
  const arc = h('circle', { cx: 100, cy: 100, r: 90, class: 'session__arc' });
  const C = 2 * Math.PI * 90;
  arc.style.strokeDasharray = C;
  const ov = h('div', { class: 'session', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sesión de enfoque' },
    h('p', { class: 'eyebrow' }, 'En enfoque'),
    h('p', { class: 'session__intent' }, intention.trim() || 'Una sola cosa, bien hecha.'),
    h('div', { class: 'session__ring' },
      h('svg', { viewBox: '0 0 200 200' }, h('circle', { cx: 100, cy: 100, r: 90, class: 'session__track' }), arc),
      h('div', { class: 'session__center' }, label)),
    h('p', { class: 'muted' }, 'Tu teléfono en modo concentración. Respira.'),
    h('button', { class: 'btn btn--ghost', type: 'button', onclick: async () => {
      if (await confirmSheet({ title: '¿Abandonar la sesión?', message: 'Si sales ahora no se registra. Lo que empiezas, termínalo.', confirmLabel: 'Abandonar', danger: true })) finish(false);
    } }, 'Abandonar'));
  document.body.append(ov);
  document.body.classList.add('is-focusing');

  const tick = () => {
    const left = endAt - Date.now();
    label.textContent = mmss(left);
    arc.style.strokeDashoffset = C * (1 - Math.max(0, left) / (minutes * 60000));
    if (left <= 0) finish(true);
  };
  const timer = setInterval(tick, 500);
  document.addEventListener('visibilitychange', tick);
  active = { timer, tick };
  tick();

  function finish(completed) {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
    active = null;
    ov.remove();
    document.body.classList.remove('is-focusing');
    if (completed) {
      navigator.vibrate?.([120, 80, 120]);
      setTimeout(() => openBreak(minutes), 300);
      store.update((st) => { st.focus.sessions.push({ id: uid(), date: todayKey(), minutes, intention: intention.trim() }); });
      intention = '';
    }
  }
}
