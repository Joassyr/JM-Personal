// Siembra la plantilla de sueños (data/seed.js). Es opt-in y todo queda editable.
import { SEED } from '../data/seed.js';
import { uid } from '../lib/date.js';
import { store } from '../store.js';
import { addHabit } from './habits.js';
import { createGoal, parseStages } from './goals.js';

export function seedDreams() {
  const ids = {};
  store.update((s) => {
    for (const e of SEED.entities) {
      if (!s.finance.entities.some((x) => x.name === e.name)) s.finance.entities.push({ id: uid(), name: e.name, lockedUntil: e.lockedUntil || null });
    }
  });
  for (const g of SEED.goals) {
    if (store.get().goals.some((x) => x.title === g.title)) continue;
    ids[g.key] = createGoal({ ...g, stages: parseStages(g.stages) });
  }
  for (const hb of SEED.habits) if (ids[hb.goal]) addHabit({ ...hb, goalId: ids[hb.goal] });
  return Object.keys(ids).length;
}
