// PREMIOS: racha de días perfectos y sus recompensas. Edita cualquiera: son tuyas.
import { AREAS } from '../data/config.js';
import { addStreakReward, bestStreak, claimGoal, claimReward, claimStage, editReward, isReady, removeReward, streakRewards } from '../domain/rewards.js';
import { perfectStreak } from '../domain/xp.js';
import { h } from '../lib/dom.js';
import { addDays, fmtShort, todayKey } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { openSheet } from './sheet.js';

function Row(s, r) {
  const ready = isReady(s, r), claimed = !!r.claimedAt, best = bestStreak(s);
  return h('li', { class: `reward${ready ? ' is-ready' : ''}${claimed ? ' is-claimed' : ''}` },
    icon(claimed ? 'check' : ready ? 'unlock' : 'lock', 22),
    h('div', { class: 'reward__main' }, h('span', { class: 'reward__at' }, `${r.at} días perfectos seguidos`), h('b', null, r.title),
      !ready && !claimed ? h('small', { class: 'muted' }, `Te faltan ${r.at - best} días`) : null,
      claimed ? h('small', { class: 'muted' }, `Reclamada el ${fmtShort(new Date(r.claimedAt).toISOString().slice(0, 10))}`) : null),
    ready ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => claimReward(r.id) }, 'Reclamar') : null);
}

export function Rewards() {
  const s = store.get();
  const now = perfectStreak(s, todayKey(), addDays), best = bestStreak(s);
  const list = streakRewards(s);
  const stageRewards = s.goals.flatMap((g) => g.stages.filter((x) => x.reward).map((x) => ({ g, x })));
  const goalRewards = s.goals.filter((g) => g.reward);
  return h('div', { class: 'page' },
    h('div', { class: 'page__head' }, h('div', null, h('p', { class: 'eyebrow' }, 'Botín'), h('h1', { class: 'h1' }, 'Premios')),
      h('button', { class: 'btn btn--ghost', type: 'button', onclick: openEdit }, icon('edit', 16), 'Editar')),
    h('section', { class: 'grid2' },
      h('div', { class: 'stat' }, h('p', { class: 'stat__l' }, 'Racha actual'), h('p', { class: 'stat__v num' }, `${now} d`)),
      h('div', { class: 'stat' }, h('p', { class: 'stat__l' }, 'Mejor racha'), h('p', { class: 'stat__v num' }, `${best} d`))),
    h('section', { class: 'block' }, h('p', { class: 'eyebrow' }, 'Por racha'), h('ul', { class: 'stack', style: { listStyle: 'none', padding: 0, margin: 0 } }, list.map((r) => Row(s, r)))),
    goalRewards.length || stageRewards.length ? h('section', { class: 'block' }, h('p', { class: 'eyebrow' }, 'Por desafíos y sueños'),
      h('ul', { class: 'stack', style: { listStyle: 'none', padding: 0, margin: 0 } },
        stageRewards.map(({ g, x }) => h('li', { class: `reward${x.done && !x.claimed ? ' is-ready' : ''}${x.claimed ? ' is-claimed' : ''}`, style: { '--area': AREAS[g.area].color } },
          icon(x.claimed ? 'check' : x.done ? 'unlock' : 'lock', 22),
          h('div', { class: 'reward__main' }, h('span', { class: 'reward__at' }, `Etapa: ${x.title}`), h('b', null, x.reward), h('small', { class: 'muted' }, g.title)),
          x.done && !x.claimed ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => claimStage(g.id, x.id) }, 'Reclamar') : null)),
        goalRewards.map((g) => h('li', { class: `reward${g.status === 'done' && !g.claimed ? ' is-ready' : ''}${g.claimed ? ' is-claimed' : ''}` },
          icon(g.claimed ? 'check' : g.status === 'done' ? 'unlock' : 'lock', 22),
          h('div', { class: 'reward__main' }, h('span', { class: 'reward__at' }, `Sueño: ${g.title}`), h('b', null, g.reward)),
          g.status === 'done' && !g.claimed ? h('button', { class: 'btn btn--primary', type: 'button', onclick: () => claimGoal(g.id) }, 'Reclamar') : null)))) : null,
    h('p', { class: 'muted' }, 'Una recompensa ganada es tuya aunque después falles un día. Las de etapa y sueño las pones al editar el camino.'));
}

function openEdit() {
  openSheet({ title: 'Editar premios', kicker: 'Por racha', wide: true,
    render(body, api) {
      const draw = () => {
        const s = store.get();
        const at = h('input', { class: 'input num', type: 'number', min: 1, placeholder: 'Días' });
        const title = h('input', { class: 'input', placeholder: 'Nueva recompensa', maxlength: 100 });
        body.replaceChildren(
          h('ul', { class: 'stack rewards-edit', style: { listStyle: 'none', padding: 0, margin: 0 } }, streakRewards(s).map((r) => h('li', { class: 'stg' },
            h('span', { class: 'reward__at' }, `${r.at} días`),
            h('div', { class: 'stg__row' }, h('input', { class: 'input', value: r.title, maxlength: 100, onchange: (e) => editReward(r.id, e.target.value) }),
              h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitar', onclick: () => { removeReward(r.id); draw(); } }, icon('trash', 16)))))),
          h('form', { class: 'stg', onsubmit: (e) => { e.preventDefault(); if (title.value.trim() && Number(at.value) > 0) { addStreakReward(at.value, title.value); draw(); } } },
            h('div', { class: 'stg__row' }, at, title), h('button', { class: 'btn btn--ghost', type: 'submit' }, icon('plus', 16), 'Agregar recompensa')),
          h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: api.close }, 'Listo')));
      };
      draw();
    } });
}
