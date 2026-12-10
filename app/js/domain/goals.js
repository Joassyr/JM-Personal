// Metas: propósito → punto de llegada → ruta (hitos) → delimitaciones → sistema (hábitos).
import { LIMITS } from '../data/config.js';
import { uid } from '../lib/date.js';
import { store } from '../store.js';

export const activeGoals = (s, area) =>
  s.goals.filter((g) => g.status === 'active' && (!area || g.area === area));

export function canAddGoal(s, area) {
  return activeGoals(s, area).length < LIMITS.goalsPerArea;
}

export function createGoal(d) {
  const id = uid();
  store.update((s) => {
    s.goals.push({
      id, area: d.area, title: d.title.trim(), purpose: d.purpose.trim(), finish: d.finish.trim(),
      deadline: d.deadline || '', metric: d.metric || null,
      milestones: (d.milestones || []).map((t) => ({ id: uid(), text: t, done: false })),
      boundaries: d.boundaries || [], status: 'active', createdAt: Date.now(), doneAt: null,
    });
  });
  return id;
}

export function updateGoal(id, d) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === id);
    if (!g) return;
    Object.assign(g, {
      title: d.title.trim(), purpose: d.purpose.trim(), finish: d.finish.trim(),
      deadline: d.deadline || '', metric: d.metric || null, boundaries: d.boundaries || [],
    });
    // Conserva el estado de hitos existentes por texto; añade los nuevos.
    const old = new Map(g.milestones.map((m) => [m.text, m]));
    g.milestones = (d.milestones || []).map((t) => old.get(t) || { id: uid(), text: t, done: false });
  });
}

export function toggleComplete(id) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === id);
    if (!g) return;
    if (g.status === 'active') { g.status = 'done'; g.doneAt = Date.now(); }
    else { g.status = 'active'; g.doneAt = null; }
  });
}

export function removeGoal(id) {
  store.update((s) => {
    const hids = s.habits.filter((hb) => hb.goalId === id).map((hb) => hb.id);
    s.goals = s.goals.filter((g) => g.id !== id);
    s.habits = s.habits.filter((hb) => hb.goalId !== id);
    for (const k of Object.keys(s.checkins)) hids.forEach((h) => delete s.checkins[k][h]);
  });
}

export function toggleMilestone(goalId, msId) {
  store.update((s) => {
    const m = s.goals.find((g) => g.id === goalId)?.milestones.find((x) => x.id === msId);
    if (m) m.done = !m.done;
  });
}

export function setMetricCurrent(goalId, value) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    if (g?.metric) g.metric.current = Number(value) || 0;
  });
}

/** 0..1. Si hay métrica numérica manda la métrica; si no, los hitos. */
export function progress(g) {
  if (g.status === 'done') return 1;
  if (g.metric && g.metric.target > 0) return Math.min(1, g.metric.current / g.metric.target);
  if (g.milestones.length) return g.milestones.filter((m) => m.done).length / g.milestones.length;
  return 0;
}
