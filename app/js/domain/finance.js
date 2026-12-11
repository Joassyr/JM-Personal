// Contabilidad personal: entidades (Personal, KINGDOM, emprendimientos…), movimientos y patrimonio.
// Todo se DERIVA del registro → los balances siempre están al día (tiempo real).
import { GIVING_CATEGORY } from '../data/config.js';
import { monthKey, uid } from '../lib/date.js';
import { store } from '../store.js';

export const money = (n, currency) =>
  new Intl.NumberFormat('es', { style: 'currency', currency, maximumFractionDigits: 2 }).format(n || 0);

const inScope = (entityId) => (x) => !entityId || x.entityId === entityId;
const sum = (arr) => arr.reduce((a, x) => a + x.amount, 0);

/** Balance acumulado (ingresos − gastos) de una entidad, o de todas si entityId es null. */
export function balance(s, entityId = null) {
  const tx = s.finance.transactions.filter(inScope(entityId));
  return sum(tx.filter((t) => t.type === 'income')) - sum(tx.filter((t) => t.type === 'expense'));
}

export function monthSummary(s, entityId = null, month = monthKey()) {
  const tx = s.finance.transactions.filter(inScope(entityId)).filter((t) => t.date.startsWith(month));
  const income = sum(tx.filter((t) => t.type === 'income'));
  const expense = sum(tx.filter((t) => t.type === 'expense'));
  const giving = sum(tx.filter((t) => t.type === 'expense' && t.category === GIVING_CATEGORY));
  return {
    income, expense, flow: income - expense, giving,
    savingsRate: income > 0 ? (income - expense) / income : null,
    givingRate: income > 0 ? giving / income : null,
  };
}

/** Patrimonio = efectivo acumulado + activos − pasivos. */
export function netWorth(s, entityId = null) {
  const h = s.finance.holdings.filter(inScope(entityId));
  const assets = sum(h.filter((x) => x.kind === 'asset'));
  const liabilities = sum(h.filter((x) => x.kind === 'liability'));
  const cash = balance(s, entityId);
  return { cash, assets, liabilities, total: cash + assets - liabilities };
}

export const isLocked = (e, today) => !!e.lockedUntil && e.lockedUntil > today;

/** Lo que puedes usar HOY: efectivo de entidades sin bloqueo. Lo bloqueado (p. ej. KINGDOM) se cuenta aparte. */
export function availability(s, today) {
  let free = 0, locked = 0;
  for (const e of s.finance.entities) {
    const b = balance(s, e.id);
    if (isLocked(e, today)) locked += b; else free += b;
  }
  return { free, locked, unlocks: s.finance.entities.filter((e) => isLocked(e, today)).map((e) => ({ name: e.name, date: e.lockedUntil, amount: balance(s, e.id) })) };
}

/** Ingresos del mes por categoría: ¿de dónde viene el dinero nuevo? */
export function incomeBySource(s, entityId = null, month = monthKey()) {
  const by = {};
  for (const t of s.finance.transactions.filter(inScope(entityId)).filter((x) => x.type === 'income' && x.date.startsWith(month))) by[t.category] = (by[t.category] || 0) + t.amount;
  return Object.entries(by).sort((a, b) => b[1] - a[1]);
}

export function addEntity(name, lockedUntil = null) {
  store.update((s) => { s.finance.entities.push({ id: uid(), name: name.trim(), lockedUntil: lockedUntil || null }); });
}

export function removeEntity(id) {
  store.update((s) => {
    if (s.finance.entities.length <= 1) return;
    s.finance.entities = s.finance.entities.filter((e) => e.id !== id);
    s.finance.transactions = s.finance.transactions.filter((t) => t.entityId !== id);
    s.finance.holdings = s.finance.holdings.filter((x) => x.entityId !== id);
  });
}

export function saveTransaction(t) {
  store.update((s) => {
    const clean = { ...t, amount: Math.abs(Number(t.amount) || 0) };
    if (!clean.amount) return;
    const i = s.finance.transactions.findIndex((x) => x.id === t.id);
    if (i >= 0) s.finance.transactions[i] = clean;
    else s.finance.transactions.push({ ...clean, id: uid() });
  });
}

export function removeTransaction(id) {
  store.update((s) => { s.finance.transactions = s.finance.transactions.filter((t) => t.id !== id); });
}

export function saveHolding(x) {
  store.update((s) => {
    const clean = { ...x, value: Math.abs(Number(x.value) || 0) };
    const i = s.finance.holdings.findIndex((y) => y.id === x.id);
    if (i >= 0) s.finance.holdings[i] = clean;
    else s.finance.holdings.push({ ...clean, id: uid() });
  });
}

export function removeHolding(id) {
  store.update((s) => { s.finance.holdings = s.finance.holdings.filter((x) => x.id !== id); });
}
