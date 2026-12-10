import { h } from './lib/dom.js';
import { icon } from './lib/icons.js';
import { store } from './store.js';
import { Finance } from './ui/finance.js';
import { Focus } from './ui/focus.js';
import { Goals } from './ui/goals.js';
import { maybeOnboard, openSettings } from './ui/settings.js';
import { Today } from './ui/today.js';

const ROUTES = [
  { id: 'hoy', label: 'Hoy', view: Today },
  { id: 'metas', label: 'Metas', view: Goals },
  { id: 'finanzas', label: 'Finanzas', view: Finance },
  { id: 'enfoque', label: 'Enfoque', view: Focus },
];

const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const topEl = document.getElementById('topbar');

const current = () => ROUTES.find((r) => r.id === location.hash.replace(/^#\//, '')) || ROUTES[0];

function render() {
  const route = current();
  const y = window.scrollY;
  viewEl.replaceChildren(route.view());
  navEl.replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'brand__mark' }), h('span', { class: 'brand__name' }, 'Rumbo')),
    ...ROUTES.map((r) => h('a', { href: `#/${r.id}`, class: `nav__item${r.id === route.id ? ' is-on' : ''}`, 'aria-current': r.id === route.id ? 'page' : null },
      icon(r.id === 'hoy' ? 'hoy' : r.id, 22), h('span', null, r.label))),
    h('button', { class: 'nav__item nav__item--gear', type: 'button', onclick: openSettings, 'aria-label': 'Ajustes' }, icon('gear', 22), h('span', null, 'Ajustes')));
  topEl.replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'brand__mark' }), h('span', { class: 'brand__name' }, 'Rumbo')),
    h('button', { class: 'icon-btn', type: 'button', onclick: openSettings, 'aria-label': 'Ajustes' }, icon('gear', 22)));
  document.title = `${route.label} · Rumbo`;
  window.scrollTo(0, y);
}

store.subscribe(render);
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); viewEl.focus({ preventScroll: true }); });
// Al volver a la app (otro día), refresca "hoy".
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

render();
maybeOnboard();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
