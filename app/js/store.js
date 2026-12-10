// Estado único de la app + persistencia + suscripciones. Todo lo demás son funciones puras sobre `state`.
import { adapter } from './sync/index.js';

export const emptyState = () => ({
  version: 1,
  settings: { name: '', currency: 'USD', gate: true, onboarded: false },
  goals: [],          // {id, area, title, purpose, finish, deadline, metric?, milestones[], boundaries[], status, createdAt, doneAt}
  habits: [],         // {id, goalId, name, cue, minimal, days[0-6], active, createdAt}
  checkins: {},       // { 'YYYY-MM-DD': { [habitId]: true } }
  perfect: {},        // { 'YYYY-MM-DD': true }  días en que se cumplió TODO lo programado
  finance: {
    entities: [{ id: 'personal', name: 'Personal' }],
    transactions: [], // {id, entityId, type:'income'|'expense', amount, category, note, date}
    holdings: [],     // {id, entityId, name, kind:'asset'|'liability', value}
  },
  focus: { sessions: [], avoid: ['Instagram', 'TikTok', 'X', 'YouTube'] },
});

function hydrate(saved) {
  const base = emptyState();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base, ...saved,
    settings: { ...base.settings, ...saved.settings },
    finance: { ...base.finance, ...saved.finance },
    focus: { ...base.focus, ...saved.focus },
  };
}

let state = hydrate(adapter.load());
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
    adapter.save(state);
    listeners.forEach((l) => l(state));
  },
};
