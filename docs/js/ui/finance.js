// FINANZAS: patrimonio, entidades (Personal / KINGDOM / emprendimientos), flujo del mes y movimientos.
import { AREAS, CATEGORIES, GIVING_CATEGORY } from '../data/config.js';
import { activeGoals, progress } from '../domain/goals.js';
import { addEntity, availability, balance, incomeBySource, isLocked, money, monthSummary, netWorth, removeEntity, removeHolding, removeTransaction, saveHolding, saveTransaction } from '../domain/finance.js';
import { field, h } from '../lib/dom.js';
import { fmtMonth, fmtShort, todayKey } from '../lib/date.js';
import { icon } from '../lib/icons.js';
import { store } from '../store.js';
import { openGoalDetail, openGoalWizard } from './goals.js';
import { confirmSheet, openSheet } from './sheet.js';

let scope = null; // null = todo, o id de entidad

const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);

export function Finance() {
  const s = store.get();
  const cur = s.settings.currency;
  const f = s.finance;
  const nw = netWorth(s, scope);
  const m = monthSummary(s, scope);
  const tx = f.transactions.filter((t) => !scope || t.entityId === scope).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 25);
  const holdings = f.holdings.filter((x) => !scope || x.entityId === scope);
  const finGoals = activeGoals(s, 'finanzas');
  const av = availability(s, todayKey());
  const sources = incomeBySource(s, scope);
  const entName = (id) => f.entities.find((e) => e.id === id)?.name || '—';

  return h('div', { class: 'page' },
    h('div', { class: 'page__head' },
      h('div', null, h('p', { class: 'eyebrow' }, fmtMonth(todayKey())), h('h1', { class: 'h1' }, 'Finanzas')),
      h('button', { class: 'btn btn--primary btn--fab-desktop', type: 'button', onclick: () => openTxSheet() }, icon('plus', 18), 'Movimiento')),

    h('section', { class: 'networth' },
      h('p', { class: 'eyebrow' }, scope ? `Patrimonio · ${entName(scope)}` : 'Patrimonio total'),
      h('p', { class: `networth__n num${nw.total < 0 ? ' neg' : ''}` }, money(nw.total, cur)),
      h('dl', { class: 'split' },
        h('div', null, h('dt', null, 'Efectivo'), h('dd', { class: 'num' }, money(nw.cash, cur))),
        h('div', null, h('dt', null, 'Activos'), h('dd', { class: 'num' }, money(nw.assets, cur))),
        h('div', null, h('dt', null, 'Pasivos'), h('dd', { class: 'num' }, money(nw.liabilities, cur)))),
      !scope && av.unlocks.length ? h('div', { class: 'locked' },
        h('p', null, icon('lock', 16), ' ', h('b', null, 'Disponible hoy: '), h('span', { class: 'num' }, money(av.free, cur))),
        av.unlocks.map((u) => h('p', { class: 'muted' }, `${u.name}: ${money(u.amount, cur)} ahorrados, se liberan el ${fmtShort(u.date)} ${u.date.slice(0, 4)}.`))) : null),

    h('div', { class: 'scopes', role: 'tablist', 'aria-label': 'Entidad' },
      h('button', { class: `scope${scope === null ? ' is-on' : ''}`, type: 'button', onclick: () => { scope = null; store.update(() => {}); } }, 'Todo'),
      f.entities.map((e) => h('button', { class: `scope${scope === e.id ? ' is-on' : ''}`, type: 'button',
        onclick: () => { scope = e.id; store.update(() => {}); } },
      isLocked(e, todayKey()) ? icon('lock', 12) : null, e.name, h('small', { class: 'num' }, money(balance(s, e.id), cur)))),
      h('button', { class: 'scope scope--add', type: 'button', onclick: () => openEntitySheet() }, icon('plus', 16), 'Entidad')),

    h('section', { class: 'grid2' },
      Stat('Ingresos del mes', money(m.income, cur), 'pos'),
      Stat('Gastos del mes', money(m.expense, cur)),
      Stat('Ahorro', pct(m.savingsRate), m.savingsRate != null && m.savingsRate < 0 ? 'neg' : ''),
      Stat('Generosidad', pct(m.givingRate), 'gold', m.giving ? money(m.giving, cur) : null)),

    sources.length ? h('section', { class: 'block' },
      h('p', { class: 'eyebrow' }, 'Ingreso nuevo del mes · de dónde viene'),
      h('ul', { class: 'sources' }, sources.map(([name, v]) => h('li', null,
        h('span', null, name), h('div', { class: 'bar' }, h('i', { style: { width: `${Math.round((v / m.income) * 100)}%` } })), h('b', { class: 'num' }, money(v, cur)))))) : null,

    finGoals.length ? h('section', { class: 'block' },
      h('p', { class: 'eyebrow' }, 'Metas financieras'),
      h('div', { class: 'stack' }, finGoals.map((g) => h('button', { class: 'card goal goal--slim', type: 'button', style: { '--area': AREAS.finanzas.color }, onclick: () => openGoalDetail(g.id) },
        h('h3', { class: 'goal__title' }, g.title),
        h('div', { class: 'goal__foot' },
          h('div', { class: 'bar' }, h('i', { style: { width: `${Math.round(progress(g) * 100)}%` } })),
          h('span', { class: 'num' }, g.metric ? `${g.metric.current}/${g.metric.target} ${g.metric.unit}` : `${Math.round(progress(g) * 100)}%`)))))) :
      h('section', { class: 'block' }, h('p', { class: 'muted' }, 'Tus metas financieras (ahorro, deudas, inversión) viven en Sueños, con un camino y hábitos que las sostienen.'),
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => openGoalWizard('finanzas') }, icon('plus', 16), 'Meta financiera')),

    h('section', { class: 'block' },
      h('div', { class: 'row row--between' }, h('p', { class: 'eyebrow' }, 'Activos y pasivos'),
        h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => openHoldingSheet() }, icon('plus', 14), 'Agregar')),
      holdings.length ? h('ul', { class: 'ledger' }, holdings.map((x) => h('li', null,
        h('button', { class: 'ledger__row', type: 'button', onclick: () => openHoldingSheet(x) },
          h('span', null, h('b', null, x.name), h('small', null, `${x.kind === 'asset' ? 'Activo' : 'Pasivo'} · ${entName(x.entityId)}`)),
          h('span', { class: `num${x.kind === 'liability' ? ' neg' : ''}` }, `${x.kind === 'liability' ? '−' : ''}${money(x.value, cur)}`)))))
        : h('p', { class: 'muted' }, 'Casa, vehículo, inversiones, préstamos… registra lo que tienes y lo que debes.')),

    h('section', { class: 'block' },
      h('p', { class: 'eyebrow' }, 'Movimientos recientes'),
      tx.length ? h('ul', { class: 'ledger' }, tx.map((t) => h('li', null,
        h('button', { class: 'ledger__row', type: 'button', onclick: () => openTxSheet(t) },
          h('span', null, h('b', null, t.category), h('small', null, `${fmtShort(t.date)} · ${entName(t.entityId)}${t.note ? ` · ${t.note}` : ''}`)),
          h('span', { class: `num ${t.type === 'income' ? 'pos' : ''}` }, `${t.type === 'income' ? '+' : '−'}${money(t.amount, cur)}`)))))
        : h('p', { class: 'muted' }, 'Aún no hay movimientos. Registra el primero: lo que no se mide, se fuga.')),
    h('button', { class: 'fab', type: 'button', 'aria-label': 'Nuevo movimiento', onclick: () => openTxSheet() }, icon('plus', 26)));
}

const Stat = (label, value, tone = '', sub = null) =>
  h('div', { class: `stat ${tone ? `stat--${tone}` : ''}` }, h('p', { class: 'stat__l' }, label), h('p', { class: 'stat__v num' }, value), sub ? h('p', { class: 'stat__s num' }, sub) : null);

function entitySelect(s, value) {
  return h('select', { class: 'input' }, s.finance.entities.map((e) => h('option', { value: e.id, selected: e.id === value }, e.name)));
}

function openTxSheet(t) {
  openSheet({
    title: t ? 'Editar movimiento' : 'Nuevo movimiento', kicker: 'Registro',
    render(body, api) {
      const s = store.get();
      let type = t?.type || 'expense';
      const amount = h('input', { class: 'input input--lg num', type: 'number', inputmode: 'decimal', min: 0, step: '0.01', value: t?.amount ?? '', placeholder: '0.00', required: true });
      const ent = entitySelect(s, t?.entityId || scope || s.finance.entities[0].id);
      const cat = h('select', { class: 'input' });
      const fillCats = () => { cat.replaceChildren(...CATEGORIES[type].map((c) => h('option', { value: c, selected: c === t?.category }, c))); };
      const note = h('input', { class: 'input', value: t?.note || '', maxlength: 80, placeholder: 'Opcional' });
      const date = h('input', { class: 'input', type: 'date', value: t?.date || todayKey() });
      const seg = h('div', { class: 'seg' });
      const drawSeg = () => seg.replaceChildren(...[['expense', 'Gasto'], ['income', 'Ingreso']].map(([v, l]) => h('button', {
        type: 'button', class: `seg__b${type === v ? ' is-on' : ''}`, onclick: () => { type = v; drawSeg(); fillCats(); } }, l)));
      drawSeg(); fillCats();
      body.append(h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        if (!(Number(amount.value) > 0)) return;
        saveTransaction({ id: t?.id, type, amount: amount.value, entityId: ent.value, category: cat.value, note: note.value.trim(), date: date.value || todayKey() });
        api.close();
      } },
      seg, field('Monto', amount), field('Entidad', ent), field('Categoría', cat, type === 'expense' ? `“${GIVING_CATEGORY}” alimenta tu indicador de generosidad.` : null),
      field('Fecha', date), field('Nota', note),
      h('div', { class: 'row row--between' },
        t ? h('button', { class: 'btn btn--danger-ghost', type: 'button', onclick: () => { removeTransaction(t.id); api.close(); } }, icon('trash', 16), 'Eliminar') : h('span'),
        h('button', { class: 'btn btn--primary', type: 'submit' }, 'Guardar'))));
      amount.focus();
    },
  });
}

function openHoldingSheet(x) {
  openSheet({
    title: x ? 'Editar' : 'Activo o pasivo', kicker: 'Patrimonio',
    render(body, api) {
      const s = store.get();
      let kind = x?.kind || 'asset';
      const name = h('input', { class: 'input', value: x?.name || '', placeholder: 'Ej.: Casa, Auto, Préstamo bancario', maxlength: 60, required: true });
      const value = h('input', { class: 'input input--lg num', type: 'number', inputmode: 'decimal', min: 0, step: '0.01', value: x?.value ?? '', placeholder: 'Valor actual', required: true });
      const ent = entitySelect(s, x?.entityId || scope || s.finance.entities[0].id);
      const seg = h('div', { class: 'seg' });
      const drawSeg = () => seg.replaceChildren(...[['asset', 'Activo (tengo)'], ['liability', 'Pasivo (debo)']].map(([v, l]) => h('button', {
        type: 'button', class: `seg__b${kind === v ? ' is-on' : ''}`, onclick: () => { kind = v; drawSeg(); } }, l)));
      drawSeg();
      body.append(h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        if (!name.value.trim() || !(Number(value.value) >= 0)) return;
        saveHolding({ id: x?.id, kind, name: name.value.trim(), value: value.value, entityId: ent.value });
        api.close();
      } }, seg, field('Nombre', name), field('Valor', value), field('Entidad', ent),
      h('div', { class: 'row row--between' },
        x ? h('button', { class: 'btn btn--danger-ghost', type: 'button', onclick: () => { removeHolding(x.id); api.close(); } }, icon('trash', 16), 'Eliminar') : h('span'),
        h('button', { class: 'btn btn--primary', type: 'submit' }, 'Guardar'))));
      name.focus();
    },
  });
}

function openEntitySheet() {
  openSheet({
    title: 'Entidades', kicker: 'Libros separados',
    render(body, api) {
      const draw = () => {
        const s = store.get();
        const name = h('input', { class: 'input', placeholder: 'Ej.: KINGDOM, Mi emprendimiento', maxlength: 40 });
        const lock = h('input', { class: 'input', type: 'date', 'aria-label': 'Bloqueado hasta' });
        body.replaceChildren(
          h('p', { class: 'muted' }, 'Cada entidad lleva su propia contabilidad. “Todo” suma el conjunto.'),
          h('ul', { class: 'mini' }, s.finance.entities.map((e) => h('li', null, h('div', null, h('b', null, e.name), e.lockedUntil ? h('small', { class: 'muted' }, ` · bloqueado hasta ${e.lockedUntil}`) : null),
            s.finance.entities.length > 1 ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Eliminar ${e.name}`, onclick: async () => {
              if (await confirmSheet({ title: 'Eliminar entidad', message: `Se borrarán también sus movimientos y activos/pasivos.`, confirmLabel: 'Eliminar', danger: true })) { if (scope === e.id) scope = null; removeEntity(e.id); draw(); }
            } }, icon('trash', 18)) : null))),
          h('form', { class: 'row', onsubmit: (ev) => { ev.preventDefault(); if (name.value.trim()) { addEntity(name.value, lock.value); draw(); } } },
            name, h('button', { class: 'btn btn--primary', type: 'submit' }, 'Agregar')),
          field('Bloqueada hasta (opcional)', lock, 'Para ahorros que no tocarás hasta cierta fecha: no cuentan como “disponible hoy”.'));
      };
      draw();
    },
  });
}
