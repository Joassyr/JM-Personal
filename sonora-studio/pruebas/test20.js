// Header Fases 3–4: fila 2, responsive, accesibilidad y QA (criterios §8) + capturas
const { chromium } = require('playwright');
const fs = require('fs');
const [URL, OUT] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const login = async (p, user, pass, name) => {
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (name && await p.$('input[name=name]')) await p.fill('input[name=name]', name);
  await p.fill('input[name=username]', user); await p.fill('input[name=password]', pass);
  await p.click('#auth-form button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 }); await p.waitForTimeout(400);
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); } await p.waitForTimeout(1000);
};
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 900 }, deviceScaleFactor: 2 });
  const errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/40[134]|DevTools|ERR_/.test(m.text())) errs.push(m.type() + ' ' + m.text()); });
  p.on('request', (r) => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) reqs.push(r.url()); });
  await login(p, 'admin', 'secreto123', 'Joás');
  // segunda persona conectada (para ver la lista de conectados sin uno mismo)
  await p.evaluate(() => SonoraCollab.api('/api/users', { method: 'POST', body: JSON.stringify({ name: 'Ana Ruiz', username: 'ana', password: 'violin123', role: 'musico' }) }));
  const q = await b.newPage({ viewport: { width: 1280, height: 800 } }); await login(q, 'ana', 'violin123');
  await p.waitForTimeout(800);

  console.log('— Fase 3 · Fila 2');
  const R2 = await p.evaluate(() => {
    const r = (s) => [...document.querySelectorAll(s)].filter((e) => getComputedStyle(e).display !== 'none').map((e) => Math.round(e.getBoundingClientRect().height));
    const first = document.querySelector('#views .vgroup em').getBoundingClientRect().left, mark = document.querySelector('.topbar .logo .soli-mark').getBoundingClientRect().left;
    const em = getComputedStyle(document.querySelector('#views .vgroup em'));
    return { row: r('.viewbar'), nav: r('#views button:not([hidden])'), ghost: r('.viewbar .ai-btn, .viewbar .people .btn'), av: r('.viewbar .avatars i, .viewbar .btn.me i'), first, mark, em: [em.fontSize, em.fontWeight, em.textTransform, em.letterSpacing, em.color], navFont: [getComputedStyle(document.querySelector('#views button')).fontSize, getComputedStyle(document.querySelector('#views button')).fontWeight] };
  });
  ok('fila 2 de 36 px (+1 de borde)', R2.row[0] === 37 || R2.row[0] === 36, R2.row);
  ok('elementos de navegación de 36 px, 13 px / 500', R2.nav.every((h) => h === 36) && R2.navFont.join() === '13px,500', { h: R2.nav, f: R2.navFont });
  ok('racimo derecho: botones fantasma de 28 px', R2.ghost.every((h) => h === 28), R2.ghost);
  ok('avatares de 24 px', R2.av.length >= 2 && R2.av.every((h) => h === 24), R2.av);
  ok('la navegación arranca alineada con la marca de la fila 1 (16 px)', Math.abs(R2.first - 16) <= 0.5 && Math.abs(R2.mark - 16) <= 1.5, R2);
  ok('etiquetas de grupo 10 px / 600, mayúsculas, tracking 0,10 em, color apagado', R2.em[0] === '10px' && R2.em[1] === '600' && R2.em[2] === 'uppercase' && R2.em[3] === '1px' && R2.em[4] === 'rgb(124, 135, 152)', R2.em);
  const groups = await p.evaluate(() => [...document.querySelectorAll('#views .vgroup')].map((g) => g.querySelector('em').textContent + ':' + [...g.querySelectorAll('button')].map((x) => x.dataset.view).join('/')));
  ok('grupos y módulos tal como existen en el código (sin renombrar ni mover)', groups.join(' ') === 'Estudio:arrange/mixer/editor/master/score/instrument/stems Obra:production/design/show Escenario:live', groups);
  const seps = await p.evaluate(() => [...document.querySelectorAll('#views .vgroup + .vgroup')].map((g) => { const s = getComputedStyle(g, '::before'); return s.width + 'x' + s.height + ' ' + s.backgroundColor + ' m' + s.marginLeft; }));
  ok('separador de 1 × 18 px con 4 px de margen entre grupos', seps.length === 2 && seps.every((s) => s.startsWith('1px x18px'.replace(' ', '')) && / m4px$/.test(s)), seps);

  const people = await p.evaluate(() => ({ list: [...document.querySelectorAll('.viewbar .avatars i')].map((i) => i.textContent), me: document.querySelector('.viewbar .btn.me')?.textContent, meLabel: document.querySelector('.viewbar .btn.me')?.getAttribute('aria-label'), dot: getComputedStyle(document.querySelector('.viewbar .avatars i'), '::after').backgroundColor }));
  ok('la lista de conectados muestra solo a los demás (Ana) y tu cuenta va aparte', people.list.join() === 'AR' && /J/.test(people.me) && /Tu cuenta/.test(people.meLabel), people);
  ok('punto de estado del avatar en el acento', people.dot === 'rgb(25, 184, 154)', people.dot);
  const cluster = await p.evaluate(() => [...document.querySelectorAll('.viewbar > .ai-btn, .viewbar .people > *')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.id || e.className.replace('btn ', '').split(' ')[0] + (e.dataset.tip ? ':' + e.dataset.tip.split(/[:(]/)[0].trim() : '')));
  ok('orden del racimo: ✦ | Nuevo Abrir ··· | estado, escucha, chat, equipo | conectados, tú', /^btn-assistant,txt:Crear.*,txt:Abrir.*,more-w.*,tb-sep,sync-dot,.*Escucha conjunta,.*Chat del equipo,.*Usuarios y permisos,tb-sep,avatars,me/.test(cluster.join()), cluster);
  const glyphs = await p.evaluate(() => [...document.querySelectorAll('.viewbar .ai-btn, .viewbar .people .btn')].map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('')).filter(Boolean));
  ok('ningún carácter Unicode ni emoji hace de icono en la fila 2 (✦ ⇄ 💬 👥 ＋ ⤒ ⋯ → SVG)', glyphs.length === 0, glyphs);

  console.log('— Fase 3 · Módulo activo, uno por uno (una sola marca, idéntica)');
  const views = await p.evaluate(() => [...document.querySelectorAll('#views button:not([hidden])')].map((x) => x.dataset.view));
  const marks = {};
  for (const v of views) {
    await p.click(`#views button[data-view=${v}]`); await p.waitForTimeout(350);
    marks[v] = await p.evaluate((v) => { const a = document.querySelector(`#views button[data-view=${v}]`), s = getComputedStyle(a); const others = [...document.querySelectorAll('#views button.active')].length; return [s.color, s.backgroundColor, s.boxShadow, s.outlineStyle, s.borderTopWidth, a.getAttribute('aria-current'), others].join(' | '); }, v);
    await p.screenshot({ path: `${OUT}/fase3_activo_${v}.png`, clip: { x: 0, y: 52, width: 1920, height: 38 } });
  }
  const mv = Object.values(marks);
  ok('la marca activa es idéntica en los 11 módulos', mv.length === 11 && mv.every((m) => m === mv[0]), mv[0]);
  ok('activo = texto primario, fondo del header y línea inferior de 2 px en el acento; sin caja ni contorno', /^rgb\(225, 229, 235\) \| rgb\(23, 26, 32\) \| rgb\(25, 184, 154\) 0px -2px 0px 0px inset \| none \| 0px \| page \| 1$/.test(mv[0]), mv[0]);
  await p.click('#views button[data-view=arrange]'); await p.waitForTimeout(300);
  await p.hover('#views button[data-view=mixer]'); await p.waitForTimeout(600);
  const navTip = await p.evaluate(() => document.querySelector('.soli-tip')?.textContent);
  ok('el número de cada vista (su atajo) está en el tooltip', /Mezcla/.test(navTip) && /2$/.test(navTip), navTip);
  await p.mouse.move(5, 400);

  console.log('— 2 y 3 · Colores y radios de las dos filas');
  const C = await p.evaluate(() => {
    const els = [...document.querySelectorAll('.topbar, .topbar *, .viewbar, .viewbar *')].filter((e) => !(e instanceof SVGElement && e.tagName !== 'svg'));
    const colors = new Map(), radii = new Set(), bad = [];
    for (const e of els) {
      const s = getComputedStyle(e);
      if (s.display === 'none') continue;
      for (const k of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor']) { const v = s[k]; const bw = k.startsWith('border') ? s[k.replace('Color', 'Width')] : '1px'; if (v && v !== 'rgba(0, 0, 0, 0)' && bw !== '0px') colors.set(v, (colors.get(v) || '') + ' ' + (e.id || e.tagName + '.' + (e.className.baseVal ?? e.className)).slice(0, 40)); }
      for (const k of ['borderTopLeftRadius', 'borderBottomRightRadius']) { const n = parseFloat(s[k]); if (n && !(n === 2 || n === 4) && !/%/.test(s[k]) && !(n >= 12 && e.matches('.btn.me, .avatars i, .badge, .sync-dot'))) radii.add(s[k] + ' ' + (e.id || e.className)); }
      if (s.backgroundImage !== 'none') bad.push('gradiente ' + (e.id || e.className));
      if (s.boxShadow !== 'none' && !(e.matches('#views button.active'))) bad.push('sombra ' + (e.id || e.className));
      if (s.animationName !== 'none') bad.push('animación ' + (e.id || e.className));
      if (s.backdropFilter && s.backdropFilter !== 'none') bad.push('backdrop ' + e.className);
    }
    for (const sel of ['.viewbar .avatars i']) { const s = getComputedStyle(document.querySelector(sel), '::after'); colors.set(s.backgroundColor, (colors.get(s.backgroundColor) || '') + ' avatar::after'); }
    return { colors: [...colors.entries()], radii: [...radii], bad };
  });
  const tokens = await p.evaluate(() => { const cs = getComputedStyle(document.documentElement); const t = {}; for (const k of ['bg-main', 'bg-nav', 'bg-header', 'bg-display', 'bg-surface', 'bg-elevated', 'border', 'border-subtle', 'text-primary', 'text-secondary', 'text-muted', 'accent', 'accent-hover', 'record', 'warning']) t[k] = cs.getPropertyValue('--soli-' + k).trim(); return t; });
  const allowed = new Set(Object.values(tokens).filter((v) => /^#/.test(v)).map((h) => { const [r, g, bb] = hex(h); return `rgb(${r}, ${g}, ${bb})`; }));
  const off = C.colors.filter(([c]) => !allowed.has(c) && !/^rgba\(/.test(c));
  ok('todos los colores computados de las dos filas son tokens', off.length === 0, off);
  ok('sin violeta ni dorado en todo el header', !C.colors.some(([c]) => /139, 108, 255|167, 139, 250|251, 191, 36|221, 214, 254/.test(c)));
  ok('radios solo de 0, 2 y 4 px (los avatares y el punto son círculos)', C.radii.length === 0, C.radii);
  ok('sin sombras decorativas, degradados, backdrop-filter ni animaciones (la única sombra es la línea del activo)', C.bad.length === 0, C.bad);
  const css = fs.readFileSync(require('path').join(__dirname, '..', 'css', 'header.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const grads = (css.match(/[^;{]*gradient[^;]*/g) || []).map((x) => x.trim());
  ok('en header.css solo hay degradado en la máscara de borde de la navegación (§5.6), sin backdrop-filter ni sombras', grads.every((g) => /^mask-image/.test(g)) && !/backdrop-filter/.test(css) && (css.match(/box-shadow:[^;]+/g) || []).filter((x) => !/:\s*none/.test(x)).every((x) => /inset 0 -2px 0 var\(--soli-accent\)/.test(x)), grads);

  console.log('— Fase 4 · Responsive (anchos de prueba)');
  const widths = [1920, 1600, 1536, 1366, 1280, 1100];
  const meta = {};
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/fase4_${w}.png`, clip: { x: 0, y: 0, width: w, height: 90 } });
    const m = await p.evaluate(() => {
      const vis = (e) => { if (!e) return false; const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0; };
      const res = {};
      for (const [row, sel] of [['top', '.topbar'], ['nav', '.viewbar']]) {
        const box = document.querySelector(sel), nav = document.querySelector('#views'), nb = nav.getBoundingClientRect();
        const ctl = [...box.querySelectorAll('button, input, select, .lcd .cell, .tb-proj, .logo, .avatars, .sync-dot, .more-w, label.btn')].filter(vis).map((e) => ({ e, b: e.getBoundingClientRect() }))
          // los módulos que quedan fuera del área desplazable de la navegación no cuentan como solapes
          .filter((c) => !(c.e.closest('#views') && (c.b.right <= nb.left + 0.5 || c.b.left >= nb.right - 0.5)))
          .map((c) => (c.e.closest('#views') ? { e: c.e, b: { left: Math.max(c.b.left, nb.left), right: Math.min(c.b.right, nb.right), top: c.b.top, bottom: c.b.bottom } } : c)); // lo recortado por el desplazamiento no se ve
        const ov = []; for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const a = ctl[i], c = ctl[j]; if (a.e.contains(c.e) || c.e.contains(a.e)) continue; if (a.e.closest('#views') && c.e.closest('#views')) continue; const ix = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), iy = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (ix > 0.5 && iy > 0.5) ov.push((a.e.id || a.e.className) + '×' + (c.e.id || c.e.className)); }
        const cut = ctl.filter((c) => !c.e.closest('#views') && (c.b.right > innerWidth + 0.5 || c.b.left < -0.5)).map((c) => c.e.id || c.e.className);
        res[row] = { scroll: [box.scrollWidth, box.clientWidth], ov, cut };
      }
      const nav = document.querySelector('#views');
      res.navScrolls = nav.scrollWidth > nav.clientWidth; res.navMask = getComputedStyle(nav).maskImage !== 'none';
      res.labels = vis(document.querySelector('#views .vgroup em')); res.name = vis(document.querySelector('.tb-proj'));
      res.ovf = vis(document.querySelector('#midi-dot')); res.more = vis(document.querySelector('#tb-more'));
      res.exportLbl = vis(document.querySelector('.btn.export .lbl')); res.time = vis(document.querySelector('.cell-time'));
      res.nuevoLbl = vis(document.querySelector('.viewbar .btn.txt .lbl'));
      res.keep = ['#t-home', '#t-stop', '#t-play', '#t-rec', '#t-loop', '#t-metro', '.cell-pos', '.cell-bpm', '.cell-sig', '#btn-export'].every((s) => vis(document.querySelector(s)));
      const tr = document.querySelector('.transport').getBoundingClientRect(); res.transportOneLine = tr.height <= 34;
      res.counterFull = (() => { const c = document.querySelector('#lcd-bars'); return c.scrollWidth <= c.clientWidth + 0.5; })();
      return res;
    });
    meta[w] = m;
    ok(`${w}px: sin solapes ni recortes en las dos filas; la fila 1 no desborda`, !m.top.ov.length && !m.top.cut.length && !m.nav.ov.length && !m.nav.cut.length && m.top.scroll[0] <= m.top.scroll[1], { top: m.top, nav: m.nav });
    ok(`${w}px: transporte (en una línea), posición, BPM, compás y exportar siempre visibles; contador sin recorte`, m.keep && m.transportOneLine && m.counterFull);
    ok(`${w}px: si la navegación no cabe, se desplaza con borde desvanecido`, !m.navScrolls || m.navMask, { scrolls: m.navScrolls, mask: m.navMask });
  }
  const order = widths.map((w) => `${w}: etiquetas ${+meta[w].labels} nombre ${+meta[w].name} herramientas ${+meta[w].ovf}/··· ${+meta[w].more} exportar-texto ${+meta[w].exportLbl} tiempo ${+meta[w].time} nuevo-texto ${+meta[w].nuevoLbl}`);
  console.log('    ' + order.join('\n    '));
  ok('1 · etiquetas de grupo: visibles en anchos grandes y se ocultan antes de que la navegación tenga que desplazarse', meta[1920].labels && meta[1600].labels && !meta[1100].labels && widths.every((w) => !meta[w].labels || !meta[w].navScrolls), widths.map((w) => w + ':' + +meta[w].labels + '/' + +meta[w].navScrolls));
  ok('orden de colapso respetado: nombre → menú ··· → exportar solo icono → tiempo', (() => { const at = (k, v) => widths.filter((w) => meta[w][k] === v); const first = (k) => Math.max(...at(k, false).concat([0])); return first('name') >= first('ovf') && first('ovf') >= first('exportLbl') && first('exportLbl') >= first('time') && meta[1100].more && !meta[1100].ovf; })());

  // vista activa fuera del área visible → se desplaza sola
  await p.setViewportSize({ width: 1100, height: 900 }); await p.waitForTimeout(300);
  await p.keyboard.press('8'); await p.waitForTimeout(500);
  const liveVis = await p.evaluate(() => { const n = document.querySelector('#views').getBoundingClientRect(), a = document.querySelector('#views button.active').getBoundingClientRect(); return { view: Sonora.S.view, inside: a.left >= n.left - 0.5 && a.right <= n.right + 0.5 }; });
  ok('a 1100 px el módulo activo (Live, tecla 8) se desplaza a la vista', liveVis.view === 'live' && liveVis.inside, liveVis);
  await p.screenshot({ path: `${OUT}/fase4_1100_live.png`, clip: { x: 0, y: 0, width: 1100, height: 90 } });
  await p.keyboard.press('1'); await p.waitForTimeout(400);

  console.log('— Fase 4 · Menú de desbordamiento [···]');
  await p.click('#tb-more'); await p.waitForTimeout(200);
  const menu = await p.evaluate(() => ({ items: [...document.querySelectorAll('#tb-menu [role=menuitem]')].map((b) => b.textContent.trim()), svg: document.querySelectorAll('#tb-menu svg').length, focus: document.activeElement.closest('#tb-menu') ? document.activeElement.textContent.trim() : null, exp: document.querySelector('#tb-more').getAttribute('aria-expanded') }));
  await p.screenshot({ path: `${OUT}/fase4_menu.png`, clip: { x: 700, y: 0, width: 400, height: 200 } });
  ok('el menú lista MIDI, plugins, remoto y ayuda en el mismo orden, con iconos y el atajo de ayuda', menu.items.join('|') === 'MIDI y controladores|Plugins|Control remoto: celular y OSC|Atajos?' && menu.svg === 4 && menu.exp === 'true', menu);
  ok('el foco entra en la primera opción', menu.focus === 'MIDI y controladores', menu.focus);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown');
  const f4 = await p.evaluate(() => document.activeElement.textContent.trim());
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const help = await p.evaluate(() => !document.querySelector('#help').classList.contains('hidden'));
  ok('flechas recorren el menú y Enter abre la opción (Atajos)', f4 === 'Atajos?' && help, { f4, help });
  await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('#help').classList.add('hidden'));
  await p.click('#tb-more'); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  const esc = await p.evaluate(() => ({ open: !!document.querySelector('#tb-menu'), focus: document.activeElement.id }));
  ok('Escape cierra el menú y devuelve el foco al botón ···', !esc.open && esc.focus === 'tb-more', esc);
  await p.click('#tb-more'); await p.click('#tb-menu [role=menuitem]'); await p.waitForTimeout(300);
  const midiM = await p.evaluate(() => !!document.querySelector('.modal:not(.hidden):not(#help)'));
  await p.evaluate(() => document.querySelectorAll('.modal:not(#help)').forEach((m) => m.remove()));
  ok('cada opción usa el mismo manejador que el botón original (MIDI abre MIDI)', midiM);

  console.log('— 8 · Teclado: Tab recorre todo en orden visual; Enter / Espacio activan');
  await p.setViewportSize({ width: 1920, height: 900 }); await p.waitForTimeout(400); await p.mouse.move(5, 500);
  await p.focus('.topbar .logo'); const seq = [];
  for (let i = 0; i < 40; i++) { seq.push(await p.evaluate(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); return { id: a.id || a.dataset.view || (a.dataset.tip || a.getAttribute('aria-label') || a.className || a.tagName).slice(0, 18), x: Math.round(r.left), y: Math.round(r.top), row: a.closest('.topbar') ? 1 : a.closest('.viewbar') ? 2 : 0, ring: getComputedStyle(a).outlineStyle !== 'none' || !!a.closest('.cell, .more-w') }; })); await p.keyboard.press('Tab'); }
  const inHeader = seq.filter((s) => s.row);
  const visual = inHeader.every((s, i) => i === 0 || s.row > inHeader[i - 1].row || (s.row === inHeader[i - 1].row && s.x >= inHeader[i - 1].x - 1));
  ok('Tab recorre la fila 1 y luego la fila 2 de izquierda a derecha', visual && inHeader.length >= 34, inHeader.map((s) => s.row + ':' + s.id).join(' '));
  ok('foco visible en cada parada', inHeader.every((s) => s.ring), inHeader.filter((s) => !s.ring).map((s) => s.id));
  await p.click('#views button[data-view=show]'); await p.waitForTimeout(300); // Función: Enter es «GO seleccionado»; con foco en el header debe activar el control
  await p.focus('#views button[data-view=mixer]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const v1 = await p.evaluate(() => Sonora.S.view);
  await p.focus('#views button[data-view=arrange]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const v2 = await p.evaluate(() => Sonora.S.view);
  await p.focus('#views button[data-view=mixer]'); await p.keyboard.press(' '); await p.waitForTimeout(300);
  const sp = await p.evaluate(() => ({ view: Sonora.S.view, playing: Sonora.S.playing })); await p.evaluate(() => Sonora.S.playing && Sonora.pause());
  await p.focus('#btn-assistant'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  const ai = await p.evaluate(() => document.querySelector('#btn-assistant').classList.contains('on'));
  await p.focus('#btn-assistant'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok('Enter activa módulos y botones aunque la vista use Enter (Función → Mezcla, Arreglo, ✦ activo en acento)', v1 === 'mixer' && v2 === 'arrange' && ai, { v1, v2, ai });
  ok('Espacio sigue siendo Play / GO aunque el foco esté en el header (atajo existente, no se cambia)', sp.view === 'arrange' && sp.playing, sp);
  const labels = await p.evaluate(() => [...document.querySelectorAll('.topbar button, .viewbar button, .viewbar label.btn, .viewbar select')].filter((b) => !(b.textContent || '').trim() || b.tagName === 'SELECT').map((b) => b.getAttribute('aria-label') || '(sin etiqueta) ' + (b.id || b.className)));
  ok('todo botón solo-icono de las dos filas tiene aria-label', labels.every((l) => !/sin etiqueta/.test(l)), labels.filter((l) => /sin/.test(l)));

  console.log('— 7 · Contraste (fila 2)');
  const pr = [['text-secondary', 'bg-nav'], ['text-primary', 'bg-nav'], ['text-muted', 'bg-nav'], ['text-primary', 'bg-header'], ['accent', 'bg-nav']].map(([f, g]) => [f + ' / ' + g, +ratio(hex(tokens[f]), hex(tokens[g])).toFixed(2)]);
  ok('texto de la fila 2 ≥ 4,5:1 y acento ≥ 3:1', pr.slice(0, 4).every(([, v]) => v >= 4.5) && pr[4][1] >= 3, pr);

  console.log('— 11 · Rendimiento: la fila 2 no cambia durante la reproducción');
  const perf = await p.evaluate(async () => {
    let n = 0; const mo = new MutationObserver((ms) => { n += ms.length; });
    mo.observe(document.querySelector('.viewbar'), { subtree: true, childList: true, characterData: true, attributes: true });
    Sonora.play(); await new Promise((r) => setTimeout(r, 2000)); Sonora.pause(); n += mo.takeRecords().length; mo.disconnect(); return n;
  });
  ok('0 cambios en la fila 2 en 2 s de reproducción', perf === 0, perf);

  console.log('— 12 · Sin dependencias nuevas');
  ok('ninguna petición externa (todo local)', reqs.length === 0, reqs);
  const pkg = fs.existsSync(require('path').join(__dirname, '..', 'package.json'));
  ok('sin package.json ni librerías añadidas (iconos Lucide copiados como trazos, aprobado)', !pkg);

  await q.close();
  console.log(errs.join('\n') || 'NO ERRORS'); ok('10 · cero errores ni avisos nuevos en consola', errs.length === 0, errs);
  console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
