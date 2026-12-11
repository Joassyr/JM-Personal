// Fechas en hora LOCAL, como "YYYY-MM-DD". Nunca usamos toISOString() para el día (cambia por zona horaria).
const pad = (n) => String(n).padStart(2, '0');

export const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = () => keyOf(new Date());
export const monthKey = (key = todayKey()) => key.slice(0, 7);

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return keyOf(d);
}

export const weekdayOf = (key) => parseKey(key).getDay(); // 0 = domingo

export function dayOfYear(d = new Date()) {
  return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
}

export function daysBetween(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

export const fmtLong = (d = new Date()) =>
  new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);

export const fmtShort = (key) =>
  new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(parseKey(key));

export const fmtMonth = (key) =>
  new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' }).format(parseKey(`${monthKey(key)}-01`));

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).slice(0, 12);
