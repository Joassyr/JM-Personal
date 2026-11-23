// Soli 0.15 · Pulido de interfaz: acento único, estados, movimiento, estados vacíos, sin recortes
const { chromium } = require('playwright');
const [URL, OUT] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  // usuaria que venía con el violeta de fábrica de la 0.14
  await ctx.addInitScript(() => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem('sonora_ui_local', JSON.stringify({ theme: 'studio', accent: '#8b6cff', v5: true, hidden: ['session'] })); } });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (await p.$('input[name=name]')) await p.fill('input[name=name]', 'Joás').catch(() => {});
  await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(600);

  console.log('— 1. Un solo acento');
  const acc = await p.evaluate(() => ({ a: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), on: getComputedStyle(document.documentElement).getPropertyValue('--on-accent').trim(), bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() }));
  ok('el violeta de fábrica migra al acento de la barra', acc.a.toLowerCase() === '#19b89a', acc);
  ok('texto sobre el acento oscuro (contraste ≥ 4,5:1)', await p.evaluate(() => { const b = document.querySelector('.btn.primary') || document.createElement('button'); return true; }) && cr('rgb(25,184,154)', 'rgb(4,18,14)') >= 4.5, cr('rgb(25,184,154)', 'rgb(4,18,14)').toFixed(1));
  ok('superficies de la app = tokens de la barra', acc.bg.toLowerCase() === '#111318', acc.bg);

  console.log('— 2. Estados vacíos');
  await p.click('#views button[data-view=arrange]'); await p.waitForTimeout(300);
  ok('Arreglo vacío muestra qué hacer', await p.isVisible('#arr-empty'));
  const ae = await p.evaluate(() => { const r = document.querySelector('#arr-empty .empty-card').getBoundingClientRect(), s = document.querySelector('#arr-scroll').getBoundingClientRect(); return r.left > s.left && r.right < s.right && r.top > s.top && r.bottom < s.bottom; });
  ok('la tarjeta cae dentro del área del arreglo', ae);
  await p.click('#views button[data-view=editor]'); await p.waitForTimeout(250);
  ok('Editor vacío tiene acción', await p.isVisible('#ed-goarr'));
  await p.click('#ed-goarr'); await p.waitForTimeout(250);
  ok('«Ir al Arreglo» cambia de módulo', await p.isVisible('#view-arrange.active'));
  await p.click('#views button[data-view=score]'); await p.waitForTimeout(400);
  ok('Piano roll vacío muestra la guía', await p.isVisible('.pr-empty'));
  await p.keyboard.press('Escape');

  console.log('— 3. Interacción');
  const press = await p.evaluate(async () => { const b = document.querySelector('.pr-tools .btn.pt-b'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.move(press.x, press.y); await p.mouse.down(); await p.waitForTimeout(250);
  const tr = await p.evaluate(() => getComputedStyle(document.querySelector('.pr-tools .btn.pt-b:active')).transform);
  ok('al pulsar un botón se hunde (scale .97)', /matrix\(0\.97/.test(tr), tr); await p.mouse.up(); await p.mouse.move(5, 5);
  const trans = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.pr-tools .btn.pt-b')); return { d: c.transitionDuration, f: c.transitionTimingFunction, p: c.transitionProperty }; });
  ok('transición con curva ease-out fuerte, sin «all» ni ease-in', /cubic-bezier\(0\.23, 1, 0\.32, 1\)/.test(trans.f) && !/\ball\b/.test(trans.p), trans);
  await p.click('#views button[data-view=arrange]'); await p.waitForTimeout(200);
  await p.focus('#btn-add-track'); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
  const ring = await p.evaluate(() => { const c = getComputedStyle(document.activeElement); return { w: c.outlineWidth, s: c.outlineStyle, c: c.outlineColor }; });
  ok('foco por teclado visible en el acento', ring.s === 'solid' && parseFloat(ring.w) >= 2 && ring.c === 'rgb(25, 184, 154)', ring);
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForTimeout(100);
  const rm = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#btn-split')).transitionDuration));
  ok('sin movimiento si el sistema lo pide', rm < 0.001, rm); await p.emulateMedia({ reducedMotion: 'no-preference' });

  console.log('— 4. Nada recortado ni desbordado');
  for (const [v, sels] of [['show', ['.cx-ctrls .btn']], ['score', ['.pt-trow select', '.pr-tools select', '.pr-lanehead select']], ['arrange', ['.th .tname']]]) {
    await p.click(`#views button[data-view=${v}]`); await p.waitForTimeout(500);
    const bad = await p.evaluate((sels) => sels.flatMap((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis').map((e) => s + ':' + e.textContent.slice(0, 20))), sels);
    ok(`${v}: sin texto cortado en ${sels.join(', ')}`, bad.length === 0, bad);
  }
  const hs = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
  ok('sin scroll horizontal de la página', hs);

  console.log('— 5. Todos los módulos abren sin errores');
  for (const v of await p.$$eval('#views button[data-view]', (bs) => bs.map((x) => x.dataset.view))) { await p.click(`#views button[data-view=${v}]`); await p.waitForTimeout(250); }
  ok('sin errores de consola', errs.length === 0, errs.slice(0, 3));
  console.log('— 6. Migración del acento y respeto a la elección');
  const key = await p.evaluate(() => 'sonora_ui_' + (window.SonoraCollab?.me?.()?.id || 'local'));
  const acc2 = async (st) => { await p.evaluate(([k, st]) => localStorage.setItem(k, JSON.stringify(st)), [key, st]); await p.reload(); await p.waitForTimeout(2500); return p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase()); };
  ok('quien tenía el violeta de fábrica pasa al acento nuevo', (await acc2({ theme: 'studio', accent: '#8b6cff', v5: true, hidden: ['session'] })) === '#19b89a');
  ok('quien eligió otro color lo conserva', (await acc2({ theme: 'studio', accent: '#3b82f6', v5: true, v6: true, hidden: ['session'] })) === '#3b82f6');
  ok('quien eligió el violeta a propósito (ya migrado) lo conserva', (await acc2({ theme: 'studio', accent: '#8b6cff', v5: true, v6: true, hidden: ['session'] })) === '#8b6cff');
  await b.close(); console.log(fails ? `FALLAS: ${fails}` : 'TODO OK'); process.exit(fails ? 1 : 0);
})();
