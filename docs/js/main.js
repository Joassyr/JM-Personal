import { h } from './lib/dom.js';
import { todayKey } from './lib/date.js';
import { icon } from './lib/icons.js';
import { store } from './store.js';
import { Finance } from './ui/finance.js';
import { Focus } from './ui/focus.js';
import { Dreams } from './ui/goals.js';
import { Log } from './ui/log.js';
import { Rewards } from './ui/rewards.js';
import { maybeOnboard, openSettings } from './ui/settings.js';
import { Today } from './ui/today.js';

const ROUTES = [
  { id: 'hoy', label: 'Hoy', view: Today },
  { id: 'suenos', label: 'Sueños', view: Dreams },
  { id: 'finanzas', label: 'Finanzas', view: Finance },
  { id: 'enfoque', label: 'Enfoque', view: Focus },
  { id: 'bitacora', label: 'Bitácora', view: Log, hidden: true },
  { id: 'premios', label: 'Premios', view: Rewards, hidden: true },
];

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const topEl = document.getElementById('topbar');

// Atajos de iPhone (Salud, pulsera) pueden abrir Rumbo con datos: …/#/dato?tipo=pasos&valor=8000
function receiveMetric() {
  const [path, query = ''] = location.hash.replace(/^#\//, '').split('?');
  if (path !== 'dato') return;
  const q = new URLSearchParams(query);
  const tipo = (q.get('tipo') || '').slice(0, 20), valor = Number(q.get('valor'));
  if (tipo && Number.isFinite(valor)) store.update((s) => { (s.metrics[todayKey()] ||= {})[tipo] = valor; });
  history.replaceState(null, '', '#/hoy');
}

const current = () => ROUTES.find((r) => r.id === location.hash.replace(/^#\//, '').split('?')[0]) || ROUTES[0];

function render() {
  const route = current();
  const y = window.scrollY;
  viewEl.replaceChildren(route.view());
  navEl.replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'brand__mark' }), h('span', { class: 'brand__name' }, 'Rumbo')),
    ...ROUTES.filter((r) => !r.hidden).map((r) => h('a', { href: `#/${r.id}`, class: `nav__item${r.id === route.id ? ' is-on' : ''}`, 'aria-current': r.id === route.id ? 'page' : null },
      icon(r.id, 22), h('span', null, r.label))),
    h('button', { class: 'nav__item nav__item--gear', type: 'button', onclick: openSettings, 'aria-label': 'Ajustes' }, icon('gear', 22), h('span', null, 'Ajustes')));
  topEl.replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'brand__mark' }), h('span', { class: 'brand__name' }, 'Rumbo')),
    h('button', { class: 'icon-btn', type: 'button', onclick: openSettings, 'aria-label': 'Ajustes' }, icon('gear', 22)));
  document.title = `${route.label} · Rumbo`;
  window.scrollTo(0, y);
}

store.subscribe(render);
window.addEventListener('hashchange', () => { receiveMetric(); render(); window.scrollTo(0, 0); viewEl.focus({ preventScroll: true }); });
// Al volver a la app (otro día), refresca "hoy".
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

receiveMetric();
render();
maybeOnboard();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
