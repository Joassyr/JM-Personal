// Estado único de la app + persistencia + suscripciones. Todo lo demás son funciones puras sobre `state`.
import { ensureRewards } from './domain/rewards.js';
import { adapter } from './sync/index.js';

export const emptyState = () => ({
  version: 1,
  settings: { name: '', currency: 'USD', gate: true, onboarded: false },
  goals: [],          // {id, area, title, purpose, finish, deadline, metric?, stages[{id,title,challenge,level,done,doneAt,evidenceId}], boundaries[], status, createdAt, doneAt}
  habits: [],         // {id, goalId, name, cue, minimal, proof, days[0-6], active, createdAt}
  evidence: [],       // {id, date, kind:'nota'|'foto'|'dato', habitId?, goalId?, stageId?, title, text?, value?, unit?, imageKey?, createdAt}
  closed: {},         // { 'YYYY-MM-DD': true } días que cerraste a mano (frase de cierre)
  rewards: [],        // {id, kind:'racha', at(días), title, claimedAt}. Las de etapa/sueño viven en stage.reward / goal.reward
  metrics: {},        // { 'YYYY-MM-DD': { pasos: 8000, sueno: 7.5 } } datos recibidos de Atajos / pulsera
  checkins: {},       // { 'YYYY-MM-DD': { [habitId]: true } }
  perfect: {},        // { 'YYYY-MM-DD': true }  días en que se cumplió TODO lo programado
  finance: {
    entities: [{ id: 'personal', name: 'Personal' }],
    transactions: [], // {id, entityId, type:'income'|'expense', amount, category, note, date}
    holdings: [],     // {id, entityId, name, kind:'asset'|'liability', value}
  },
  focus: { sessions: [], avoid: ['Instagram', 'TikTok', 'X', 'YouTube'] },
});

// Versión anterior: "milestones" (casillas) → ahora "stages" (etapas de un camino).
function migrateGoal(g) {
  if (g.stages) return g;
  const { milestones = [], ...rest } = g;
  return { ...rest, stages: milestones.map((m) => ({ id: m.id, title: m.text, challenge: '', level: 'Ruta', done: !!m.done, doneAt: null, evidenceId: null })) };
}

function hydrate(saved) {
  const base = emptyState();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base, ...saved,
    settings: { ...base.settings, ...saved.settings },
    finance: { ...base.finance, ...saved.finance },
    focus: { ...base.focus, ...saved.focus },
    goals: (saved.goals || []).map(migrateGoal),
    habits: (saved.habits || []).map((hb) => ({ proof: 'nota', ...hb })),
  };
}

let state = hydrate(adapter.load());
ensureRewards(state);
const listeners = new Set();

export const store = {
  get: () => state,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  /** Muta el estado dentro de fn(state) y persiste + notifica. */
  update(fn) {
    fn(state);
    try { adapter.save(state); } catch (e) { console.error('No se pudo guardar', e); }
    listeners.forEach((l) => l(state));
  },
  replace(next) {
    state = hydrate(next);
    ensureRewards(state);
    adapter.save(state);
    listeners.forEach((l) => l(state));
  },
};
