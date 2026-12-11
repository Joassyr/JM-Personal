// Sueños y metas: propósito → punto de llegada → CAMINO (niveles y etapas) → delimitaciones → sistema (hábitos).
import { AREAS } from '../data/config.js';
import { uid } from '../lib/date.js';
import { store } from '../store.js';

export const activeGoals = (s, area) =>
  s.goals.filter((g) => g.status === 'active' && (!area || g.area === area));

export const maxGoals = (area) => AREAS[area].maxGoals;
export const canAddGoal = (s, area) => activeGoals(s, area).length < maxGoals(area);

/** Texto → etapas. "# Nivel" abre un nivel; "Etapa | desafío" es una etapa. */
export function parseStages(text) {
  const out = [];
  let level = 'Camino';
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) { level = line.replace(/^#+\s*/, '') || level; continue; }
    const [title, challenge = '', reward = ''] = line.split('|');
    if (title.trim()) out.push({ title: title.trim(), challenge: challenge.trim(), reward: reward.trim(), level });
  }
  return out;
}

export function stagesToText(stages) {
  let level = null;
  return stages.map((st) => {
    const head = st.level !== level ? `# ${(level = st.level)}\n` : '';
    return `${head}${st.title}${st.challenge || st.reward ? ` | ${st.challenge || ''}` : ''}${st.reward ? ` | ${st.reward}` : ''}`;
  }).join('\n');
}

const mkStages = (list, old = []) => {
  const byTitle = new Map(old.map((x) => [x.title, x]));
  return list.map((x) => {
    const prev = byTitle.get(x.title);
    return prev ? { ...prev, challenge: x.challenge, reward: x.reward || '', level: x.level }
      : { id: uid(), title: x.title, challenge: x.challenge || '', reward: x.reward || '', claimed: false, level: x.level || 'Camino', done: false, doneAt: null, evidenceId: null };
  });
};

export function createGoal(d) {
  const id = uid();
  store.update((s) => {
    s.goals.push({
      id, area: d.area, title: d.title.trim(), purpose: d.purpose.trim(), finish: d.finish.trim(),
      deadline: d.deadline || '', metric: d.metric || null, reward: d.reward || '', claimed: false, stages: mkStages(d.stages || []),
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
      deadline: d.deadline || '', metric: d.metric || null, boundaries: d.boundaries || [], reward: d.reward ?? g.reward ?? '',
    });
    g.stages = mkStages(d.stages || [], g.stages);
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

/** La etapa en curso: la primera sin completar. Las siguientes están bloqueadas. */
export const currentStage = (g) => g.stages.find((x) => !x.done) || null;

export function completeStage(goalId, stageId, evidenceId = null) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    const st = g?.stages.find((x) => x.id === stageId);
    if (!st || st.done || currentStage(g)?.id !== stageId) return;
    st.done = true; st.doneAt = Date.now(); st.evidenceId = evidenceId;
  });
}

/** Solo se puede deshacer la última etapa lograda (el camino es secuencial). */
export function undoStage(goalId) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    const last = [...(g?.stages || [])].reverse().find((x) => x.done);
    if (last) { last.done = false; last.doneAt = null; last.evidenceId = null; }
  });
}

/** Agrupa etapas por nivel conservando el orden; un nivel está completo si todas sus etapas lo están. */
export function levelsOf(g) {
  const out = [];
  for (const st of g.stages) {
    let lv = out[out.length - 1];
    if (!lv || lv.name !== st.level) { lv = { name: st.level, stages: [] }; out.push(lv); }
    lv.stages.push(st);
  }
  const cur = currentStage(g);
  return out.map((lv) => ({ ...lv, complete: lv.stages.every((x) => x.done), current: lv.stages.some((x) => x.id === cur?.id) }));
}

export function setMetricCurrent(goalId, value) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    if (g?.metric) g.metric.current = Number(value) || 0;
  });
}

/** 0..1. Si hay métrica numérica manda la métrica; si no, las etapas. */
export function progress(g) {
  if (g.status === 'done') return 1;
  if (g.metric && g.metric.target > 0) return Math.min(1, g.metric.current / g.metric.target);
  if (g.stages.length) return g.stages.filter((m) => m.done).length / g.stages.length;
  return 0;
}

/** Editor del camino: guarda la lista completa de etapas (conserva lo ya logrado por id). */
export function saveStages(goalId, list) {
  store.update((s) => {
    const g = s.goals.find((x) => x.id === goalId);
    if (!g) return;
    const byId = new Map(g.stages.map((x) => [x.id, x]));
    g.stages = list.filter((x) => x.title.trim()).map((x) => {
      const prev = byId.get(x.id);
      return { ...(prev || { id: uid(), done: false, doneAt: null, evidenceId: null, claimed: false }), title: x.title.trim(), challenge: (x.challenge || '').trim(), reward: (x.reward || '').trim(), level: (x.level || 'Camino').trim() };
    });
  });
}
