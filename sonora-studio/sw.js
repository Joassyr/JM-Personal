/* Soli — service worker: permite instalar la app y abrirla sin conexión
 * (solo la interfaz; el proyecto del equipo necesita el servidor). */
const CACHE = 'soli-v18';
const SHELL = ['./', 'index.html', 'js/errlog.js', 'js/store.js', 'js/icons.js', 'js/tooltip.js', 'js/ui.js', 'css/tokens.css', 'css/header.css', 'fonts/inter-latin-wght-normal.woff2', 'fonts/jetbrains-mono-latin-wght-normal.woff2', 'remote.html', 'config.js', 'css/style.css', 'css/polish.css', 'icon.svg', 'manifest.webmanifest',
  'js/engine.js', 'js/sfxgen.js', 'js/dsp.js', 'js/obra-template.js', 'js/app.js', 'js/recorder.js', 'js/loudness.js', 'js/plugins.js', 'js/clipfx.js', 'js/arrexport.js', 'js/production.js', 'js/script-import.js',
  'js/stems.js', 'js/instrument.js', 'js/sampler.js', 'js/extplug.js', 'js/pads.js', 'js/kits.js', 'js/convert.js', 'js/launcher.js', 'js/live.js', 'js/keypads.js', 'js/cueengine.js', 'js/score-core.js', 'js/score-synth.js', 'js/partitura.js', 'js/pianoroll.js', 'js/scoreview.js', 'js/score-worker.js', 'vendor/verovio/verovio-toolkit-wasm.js', 'js/midi.js', 'js/remote.js', 'js/assistant.js', 'js/soundai.js', 'js/realsound.js', 'js/layout.js', 'js/collab.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/ws') return;
  // red primero (para recibir actualizaciones), caché como respaldo sin conexión
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
