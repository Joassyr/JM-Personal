// Hábitos: el "sistema" que sostiene cada meta. Límite de carga diaria incluido.
import { LIMITS } from '../data/config.js';
import { addDays, uid, weekdayOf } from '../lib/date.js';
import { store } from '../store.js';
import { removeEvidenceFor } from './evidence.js';

export const activeHabits = (s) =>
  s.habits.filter((hb) => hb.active && s.goals.some((g) => g.id === hb.goalId && g.status === 'active'));

/** Cuántos hábitos puedes tener activos hoy: crece con constancia real, no con ganas. */
export function habitCap(s) {
  const perfect = Object.keys(s.perfect).length;
  const cap = Math.min(LIMITS.habitsMax, LIMITS.habitsStart + Math.floor(perfect / LIMITS.perfectDaysPerStep));
  const toNext = LIMITS.perfectDaysPerStep - (perfect % LIMITS.perfectDaysPerStep);
  return { cap, perfect, toNext: cap >= LIMITS.habitsMax ? 0 : toNext };
}

export function canAddHabit(s) {
  const { cap } = habitCap(s);
  return activeHabits(s).length < cap;
}

export function dueHabits(s, key) {
  const wd = weekdayOf(key);
  return activeHabits(s).filter((hb) => hb.days.includes(wd));
}

export const isDone = (s, habitId, key) => !!s.checkins[key]?.[habitId];

export function addHabit(data) {
  let id = null;
  store.update((s) => {
    if (!canAddHabit(s)) return;
    id = uid();
    s.habits.push({
      id, goalId: data.goalId, name: data.name.trim(), cue: (data.cue || '').trim(),
      minimal: (data.minimal || '').trim(), proof: data.proof || 'nota', days: data.days?.length ? data.days : [0, 1, 2, 3, 4, 5, 6],
      active: true, createdAt: Date.now(),
    });
  });
  return id;
}

export function removeHabit(id) {
  store.update((s) => {
    s.habits = s.habits.filter((hb) => hb.id !== id);
    for (const k of Object.keys(s.checkins)) delete s.checkins[k][id];
  });
}

export function toggleHabit(id, key) {
  if (store.get().checkins[key]?.[id]) removeEvidenceFor({ habitId: id, date: key });
  store.update((s) => {
    s.checkins[key] ||= {};
    if (s.checkins[key][id]) delete s.checkins[key][id];
    else s.checkins[key][id] = true;
    const due = dueHabits(s, key);
    const all = due.length > 0 && due.every((hb) => s.checkins[key][hb.id]);
    if (all) s.perfect[key] = true; else delete s.perfect[key];
  });
}

/** Racha: días consecutivos (contando solo los días en que tocaba) con el hábito cumplido. */
export function streak(s, hb, today) {
  let n = 0;
  let key = today;
  if (!isDone(s, hb.id, key)) key = addDays(key, -1); // hoy aún puede completarse
  for (let i = 0; i < 400; i++, key = addDays(key, -1)) {
    if (!hb.days.includes(weekdayOf(key))) continue;
    if (new Date(hb.createdAt) > new Date(`${key}T23:59:59`)) break;
    if (isDone(s, hb.id, key)) n++; else break;
  }
  return n;
}
