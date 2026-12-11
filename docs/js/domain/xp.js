// Experiencia y niveles. Todo se DERIVA del registro: si deshaces algo, el XP baja solo (sin trampas).
import { LEVEL_TITLES, XP } from '../data/config.js';

export function totalXp(s) {
  const missions = Object.values(s.checkins).reduce((a, day) => a + Object.keys(day).length, 0);
  const stages = s.goals.reduce((a, g) => a + g.stages.filter((x) => x.done).length, 0);
  const dreams = s.goals.filter((g) => g.status === 'done' && g.area === 'suenos').length;
  const focus = s.focus.sessions.reduce((a, x) => a + Math.floor(x.minutes / 5), 0);
  return missions * XP.mission + stages * XP.stage + Object.keys(s.perfect).length * XP.perfectDay + dreams * XP.dream + focus * XP.focus5;
}

// Nivel L empieza en 60·(L-1)² XP: sube rápido al inicio y se alarga con el tiempo.
export function levelInfo(xp) {
  const level = Math.floor(Math.sqrt(xp / 60)) + 1;
  const from = 60 * (level - 1) ** 2, to = 60 * level ** 2;
  return { level, title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)], xp, from, to, pct: (xp - from) / (to - from) };
}

/** Racha de días perfectos consecutivos (hoy cuenta si ya está perfecto; si no, no rompe aún). */
export function perfectStreak(s, today, addDays) {
  let n = 0, key = s.perfect[today] ? today : addDays(today, -1);
  while (s.perfect[key]) { n++; key = addDays(key, -1); }
  return n;
}
