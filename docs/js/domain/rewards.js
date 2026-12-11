// Recompensas: por racha (días perfectos seguidos), por etapa y por sueño cumplido.
import { STREAK_REWARDS } from '../data/rewards.js';
import { addDays, uid } from '../lib/date.js';
import { store } from '../store.js';

/** Mejor racha histórica: una vez ganada una recompensa no se pierde si fallas después. */
export function bestStreak(s) {
  const keys = Object.keys(s.perfect).sort();
  let best = 0, run = 0, prev = null;
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run); prev = k;
  }
  return best;
}

export function ensureRewards(s) {
  if (!s.rewards.length) s.rewards = STREAK_REWARDS.map((r) => ({ id: uid(), kind: 'racha', at: r.at, title: r.title, claimedAt: null }));
}

export const streakRewards = (s) => s.rewards.filter((r) => r.kind === 'racha').sort((a, b) => a.at - b.at);
export const isReady = (s, r) => !r.claimedAt && bestStreak(s) >= r.at;

export function claimReward(id) {
  store.update((s) => { const r = s.rewards.find((x) => x.id === id); if (r && !r.claimedAt) r.claimedAt = Date.now(); });
}
export function editReward(id, title) {
  store.update((s) => { const r = s.rewards.find((x) => x.id === id); if (r) r.title = title.trim() || r.title; });
}
export function addStreakReward(at, title) {
  store.update((s) => { s.rewards.push({ id: uid(), kind: 'racha', at: Number(at), title: title.trim(), claimedAt: null }); });
}
export function removeReward(id) { store.update((s) => { s.rewards = s.rewards.filter((r) => r.id !== id); }); }

/** Reclamo de recompensa de etapa o de sueño (el texto vive en la etapa/sueño). */
export function claimStage(goalId, stageId) {
  store.update((s) => { const st = s.goals.find((g) => g.id === goalId)?.stages.find((x) => x.id === stageId); if (st?.done) st.claimed = true; });
}
export function claimGoal(goalId) {
  store.update((s) => { const g = s.goals.find((x) => x.id === goalId); if (g?.status === 'done') g.claimed = true; });
}

/** Recompensas listas para reclamar en total (para el aviso en Hoy). */
export function readyCount(s) {
  return s.rewards.filter((r) => isReady(s, r)).length
    + s.goals.reduce((a, g) => a + (g.status === 'done' && g.reward && !g.claimed ? 1 : 0) + g.stages.filter((x) => x.done && x.reward && !x.claimed).length, 0);
}
