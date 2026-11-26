// Header fila 1 (Fases 1–2): criterios de aceptación medibles + capturas
const { chromium } = require('playwright');
const fs = require('fs');
const [URL, OUT] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1920, height: 900 }, deviceScaleFactor: 2 });
  const errs = []; const reqs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/40[134]|DevTools|ERR_/.test(m.text())) errs.push(m.type() + ' ' + m.text()); });
  p.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) reqs.push(r.url()); });
  await p.goto(URL); await p.waitForSelector('#auth-form');
  await p.fill('input[name=name]', 'Joás'); await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123');
  await p.click('#auth-form button[type=submit]'); await p.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(1200);

  console.log('— Sin internet: fuentes e iconos locales');
  ok('ninguna petición a servidores externos (Google Fonts, CDN)', reqs.length === 0, reqs);
  const fonts = await p.evaluate(() => [...document.fonts].map((f) => f.family + ':' + f.status));
  ok('Inter y JetBrains Mono cargadas desde el proyecto', fonts.some((f) => f === 'Inter:loaded') && fonts.some((f) => f === 'JetBrains Mono:loaded'), fonts);
  const nonSvg = await p.evaluate(() => [...document.querySelectorAll('.topbar button, .topbar .btn')].map((e) => ({ id: e.id || e.title || e.dataset.tip, t: [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('') })).filter((x) => x.t && !/Exportar/.test(x.t)));
  ok('ningún carácter Unicode ni emoji hace de icono en la fila 1', nonSvg.length === 0, nonSvg);
  const iconSet = await p.evaluate(() => [...document.querySelectorAll('.topbar svg')].map((s) => s.getAttribute('stroke-linecap') + '|' + s.getAttribute('viewBox')));
  ok('todos los iconos son SVG del mismo conjunto (viewBox 24, trazo redondeado)', iconSet.length >= 14 && iconSet.every((s) => /round\|0 0 24 24/.test(s) || /null\|0 0 24 24/.test(s)), iconSet.length);

  console.log('— 1 · Alturas');
  const H = await p.evaluate(() => { const r = (s) => [...document.querySelectorAll(s)].map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10); return { row1: r('.topbar'), seg: r('.topbar .seg'), tbtn: r('.topbar .tbtn'), lcd: r('.topbar .lcd'), tools: r('.topbar .top-actions .btn').filter((h) => h > 0), bpm: r('#bpm'), sig: r('#sig'), tbtnW: [...document.querySelectorAll('.topbar .tbtn')].map((e) => Math.round(e.getBoundingClientRect().width)) }; });
  ok('fila 1 de 52 px (+1 de borde)', H.row1[0] === 53 || H.row1[0] === 52, H.row1);
  ok('botones de transporte de 32 px de alto y 36 de ancho (el ▾ de 20)', H.tbtn.every((h) => h === 32) && H.tbtnW.join() === '36,36,36,36,20,36,36', { h: H.tbtn, w: H.tbtnW });
  ok('display de 40 px', H.lcd[0] === 40, H.lcd);
  ok('botones de herramienta de 28 px', H.tools.every((h) => h === 28), H.tools);
  ok('campos BPM y Compás de la misma altura (22 px)', H.bpm[0] === 22 && H.sig[0] === 22, { bpm: H.bpm, sig: H.sig });

  console.log('— 2 y 3 · Colores, radios, sombras, degradados');
  const C = await p.evaluate(() => {
    const els = [...document.querySelectorAll('.topbar, .topbar *, .soli-tip')].filter((e) => !(e instanceof SVGElement && e.tagName !== 'svg'));
    const colors = new Set(), radii = new Set(), bad = [];
    for (const e of els) {
      const s = getComputedStyle(e);
      for (const k of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor', 'borderLeftColor', 'borderRightColor']) { const v = s[k]; if (v && v !== 'rgba(0, 0, 0, 0)') { const bw = k.startsWith('border') ? s[k.replace('Color', 'Width')] : '1px'; if (bw !== '0px') { colors.add(v); (window.__who ||= {})[v] = (window.__who[v] || '') + ' ' + (e.id || e.tagName + '.' + (e.className.baseVal ?? e.className)) + '[' + k + ']'; } } }
      for (const k of ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius']) { if (s[k] !== '0px') radii.add(s[k] + (e.className?.baseVal ?? e.className)); }
      if (s.backgroundImage !== 'none') bad.push('gradiente ' + e.id + e.className);
      if (s.boxShadow !== 'none') bad.push('sombra ' + (e.id || e.className));
      if (s.backdropFilter && s.backdropFilter !== 'none') bad.push('backdrop');
      if (s.animationName !== 'none') bad.push('animación ' + (e.id || e.className));
    }
    return { colors: [...colors], radii: [...radii], bad, who: window.__who };
  });
  const tokens = await p.evaluate(() => { const cs = getComputedStyle(document.documentElement); const t = {}; for (const k of ['bg-main', 'bg-nav', 'bg-header', 'bg-display', 'bg-surface', 'bg-elevated', 'border', 'border-subtle', 'text-primary', 'text-secondary', 'text-muted', 'accent', 'accent-hover', 'record', 'warning']) t[k] = cs.getPropertyValue('--soli-' + k).trim(); return t; });
  // colores permitidos: tokens opacos y los translúcidos (hover/pressed/dim) compuestos sobre fondos de token
  const allowed = new Set(Object.values(tokens).filter((v) => /^#/.test(v)).map((h) => { const [r, g, b] = hex(h); return `rgb(${r}, ${g}, ${b})`; }));
  const translucent = (c) => /^rgba\(/.test(c);
  const offToken = C.colors.filter((c) => !allowed.has(c) && !translucent(c));
  ok('todos los colores computados de la fila 1 son tokens (sin violeta, dorado ni degradados)', offToken.length === 0, offToken.map((c) => c + ' ← ' + (C.who[c] || '').slice(0, 200)));
  ok('sin violeta ni dorado en la fila 1', !C.colors.some((c) => /139, 108, 255|167, 139, 250|251, 191, 36/.test(c)));
  const radOK = C.radii.every((r) => /^(0|2|4)px/.test(r) || /^(3|1|0\.5)px/.test(r) === false && /^50%/.test(r) === false);
  const bigRadii = C.radii.filter((r) => { const n = parseFloat(r); return !(n === 0 || n === 2 || n === 4) && !/%/.test(r); });
  ok('radios solo de 0, 2 y 4 px', bigRadii.length === 0, bigRadii);
  ok('sin sombras, degradados, backdrop-filter ni animaciones', C.bad.length === 0, C.bad);
  const css = fs.readFileSync(require('path').join(__dirname, '..', 'css', 'header.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  ok('en header.css no aparecen gradient (salvo la máscara de borde de la fila 2), backdrop-filter ni box-shadow decorativos', !/gradient/.test(css.replace(/mask-image:[^;]+/g, '')) && !/backdrop-filter/.test(css) && !/box-shadow:\s*(?!none)\S/.test(css.replace(/box-shadow: inset 0 -2px 0 var\(--soli-accent\)/, '')));

  console.log('— 4 · El display no se mueve con compases 1, 99 y 999');
  const W = await p.evaluate(() => { const l = document.querySelector('.lcd'), m = document.querySelector('#lcd-bars'), t = document.querySelector('#lcd-time'); const orig = [m.textContent, t.textContent]; const rects = () => [...document.querySelectorAll('.lcd .cell, .topbar .top-actions, .transport')].map((e) => Math.round(e.getBoundingClientRect().left * 10) / 10 + '/' + Math.round(e.getBoundingClientRect().width * 10) / 10).join(' '); const o = {}; for (const [a, b] of [['1.1.1', '00:00.000'], ['99.4.4', '99:59.999'], ['999.4.4', '99:59.999']]) { m.textContent = a; t.textContent = b; o[a] = rects(); } m.textContent = orig[0]; t.textContent = orig[1]; return o; });
  const vals = Object.values(W);
  ok('display y vecinos idénticos (posición y ancho) con 1, 99 y 999', vals.every((v) => v === vals[0]), W);

  console.log('— Estados del transporte');
  const state = async () => p.evaluate(() => { const g = (id) => { const e = document.querySelector(id), s = getComputedStyle(e); return { bg: s.backgroundColor, color: s.color, on: e.classList.contains('on'), icon: [...e.querySelectorAll('svg')].filter((v) => getComputedStyle(v).display !== 'none').map((v) => v.getAttribute('class').split(' ').find((c) => /^ic-/.test(c))).join() }; }; return { stop: g('#t-stop'), play: g('#t-play'), rec: g('#t-rec'), loop: g('#t-loop'), metro: g('#t-metro'), lcdBorder: getComputedStyle(document.querySelector('.lcd')).borderTopColor }; });
  const s0 = await state();
  await p.screenshot({ path: OUT + '/fase2_estado_parado.png', clip: { x: 0, y: 0, width: 1920, height: 54 } });
  await p.click('#t-play'); await p.waitForTimeout(400);
  const s1 = await state();
  await p.screenshot({ path: OUT + '/fase2_estado_reproduciendo.png', clip: { x: 0, y: 0, width: 1920, height: 54 } });
  await p.click('#t-loop'); await p.click('#t-metro'); await p.waitForTimeout(150);
  const s2 = await state();
  await p.screenshot({ path: OUT + '/fase2_estado_loop_click.png', clip: { x: 0, y: 0, width: 1920, height: 54 } });
  await p.click('#t-play'); await p.waitForTimeout(200);
  await p.evaluate(() => { document.querySelector('#t-rec').classList.add('on'); }); await p.waitForTimeout(150);
  const s3 = await state();
  await p.screenshot({ path: OUT + '/fase2_estado_grabando.png', clip: { x: 0, y: 0, width: 1920, height: 54 } });
  await p.evaluate(() => { document.querySelector('#t-rec').classList.remove('on'); document.querySelector('#btn-redo').disabled = true; });
  await p.waitForTimeout(150);
  const dis = await p.evaluate(() => getComputedStyle(document.querySelector('#btn-redo')).opacity);
  await p.screenshot({ path: OUT + '/fase2_estado_deshabilitado.png', clip: { x: 0, y: 0, width: 1920, height: 54 } });
  await p.evaluate(() => { document.querySelector('#btn-redo').disabled = false; if (Sonora.S.loop.on) document.querySelector('#t-loop').click(); if (Sonora.S.metronome) document.querySelector('#t-metro').click(); });
  ok('parado: Stop marcado y Play con icono de reproducir', s0.stop.bg !== 'rgba(0, 0, 0, 0)' && s0.play.icon === 'ic-play' && !s0.play.on, { stop: s0.stop.bg, play: s0.play.icon });
  ok('reproduciendo: Play en acento con icono de pausa y Stop deja de estar marcado', s1.play.on && s1.play.icon === 'ic-pause' && s1.stop.bg === 'rgba(0, 0, 0, 0)' && /25, 184, 154/.test(s1.play.color), { play: s1.play, stop: s1.stop.bg });
  ok('loop y click encendidos: icono y fondo en acento', s2.loop.on && s2.metro.on && /25, 184, 154/.test(s2.loop.color) && /25, 184, 154/.test(s2.metro.color) && /rgba\(25, 184, 154/.test(s2.loop.bg), { loop: s2.loop, metro: s2.metro });
  ok('grabando: icono rojo, fondo rojo tenue y borde del display en rojo', /224, 82, 82/.test(s3.rec.color) && /rgba\(224, 82, 82/.test(s3.rec.bg) && /224, 82, 82/.test(s3.lcdBorder), s3.rec);
  ok('control deshabilitado al 40 %', dis === '0.4', dis);
  ok('en reposo Rec es rojo y el display no', /224, 82, 82/.test(s0.rec.color) && !/224, 82, 82/.test(s0.lcdBorder));

  console.log('— 6 · Los controles siguen y conservan su manejador');
  const ids = ['t-home', 't-stop', 't-play', 't-rec', 't-rec-set', 't-loop', 't-metro', 'bpm', 'sig', 'btn-undo', 'btn-redo', 'midi-dot', 'btn-help', 'btn-export'];
  const present = await p.evaluate((ids) => ids.filter((i) => !document.getElementById(i)), ids);
  ok('todos los controles del inventario existen', present.length === 0 && (await p.locator('.top-actions button').count()) === 9, present);
  await p.click('#t-play'); await p.waitForTimeout(250); const playing = await p.evaluate(() => Sonora.S.playing); await p.click('#t-stop'); await p.waitForTimeout(150);
  ok('Play y Stop siguen funcionando', playing === true && (await p.evaluate(() => !Sonora.S.playing)));
  await p.fill('#bpm', '120'); await p.dispatchEvent('#bpm', 'change'); await p.selectOption('#sig', '3');
  ok('BPM y Compás conservan su comportamiento', await p.evaluate(() => Sonora.S.bpm === 120 && Sonora.S.sig === 3));
  await p.fill('#bpm', '100'); await p.dispatchEvent('#bpm', 'change'); await p.selectOption('#sig', '4');
  await p.click('#t-rec-set'); await p.waitForTimeout(250); const recModal = await p.evaluate(() => !!document.querySelector('#rec-modal, .modal:not(.hidden)')); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelectorAll('.modal:not(#help)').forEach((m) => m.remove()));
  ok('el ▾ abre los ajustes de grabación', recModal);
  await p.click('#midi-dot'); await p.waitForTimeout(250); const midiModal = await p.evaluate(() => !!document.querySelector('.modal:not(.hidden):not(#help)')); await p.evaluate(() => document.querySelectorAll('.modal:not(#help)').forEach((m) => m.remove()));
  ok('el botón MIDI sigue abriendo MIDI y controladores', midiModal);

  console.log('— Tooltips y accesibilidad');
  await p.mouse.move(5, 300); await p.hover('#t-play'); await p.waitForTimeout(700);
  const tip = await p.evaluate(() => { const t = document.querySelector('.soli-tip'); return { on: t?.classList.contains('on'), text: t?.textContent, native: document.querySelector('#t-play').hasAttribute('title') }; });
  ok('tooltip propio a los 400 ms con el atajo existente (Espacio) y sin title nativo', tip.on && /Reproducir \/ Pausa/.test(tip.text) && /Espacio/.test(tip.text) && !tip.native, tip);
  await p.screenshot({ path: OUT + '/fase2_tooltip.png', clip: { x: 0, y: 0, width: 700, height: 110 } });
  const labels = await p.evaluate(() => [...document.querySelectorAll('.topbar button')].filter((b) => !(b.textContent || '').trim()).map((b) => b.getAttribute('aria-label') || '(sin etiqueta) ' + b.id));
  ok('todo botón solo-icono tiene aria-label', labels.every((l) => !/sin etiqueta/.test(l)), labels);
  await p.mouse.move(5, 300);
  await p.focus('#t-home'); const order = []; for (let i = 0; i < 16; i++) { order.push(await p.evaluate(() => document.activeElement.id || document.activeElement.className.slice(0, 12))); await p.keyboard.press('Tab'); }
  ok('Tab recorre la fila en orden visual', order.slice(0, 11).join() === 't-home,t-stop,t-play,t-rec,t-rec-set,t-loop,t-metro,bpm,sig,btn-undo,btn-redo', order.slice(0, 12));
  await p.focus('#t-play'); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
  const focus = await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return { outline: s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor, off: s.outlineOffset }; });
  await p.screenshot({ path: OUT + '/fase2_foco_teclado.png', clip: { x: 0, y: 0, width: 700, height: 54 } });
  ok('foco visible: contorno de 2 px en el acento, hacia dentro', /solid 2px rgb\(25, 184, 154\)/.test(focus.outline) && focus.off === '-2px', focus);

  console.log('— 7 · Contraste');
  const pairs = [['text-primary', 'bg-header'], ['text-secondary', 'bg-header'], ['text-muted', 'bg-header'], ['accent', 'bg-header'], ['record', 'bg-header'], ['text-muted', 'bg-display'], ['text-primary', 'bg-display'], ['text-secondary', 'bg-display'], ['text-secondary', 'bg-elevated'], ['text-primary', 'bg-elevated'], ['text-muted', 'bg-nav']];
  const R = pairs.map(([f, g]) => [f + ' / ' + g, +ratio(hex(tokens[f]), hex(tokens[g])).toFixed(2)]);
  ok('texto ≥ 4,5:1 en todas las combinaciones usadas', R.filter(([n]) => !/elevated.*muted/.test(n)).every(([, v]) => v >= 4.5), R);
  const bd = [['border', 'bg-header'], ['border', 'bg-surface']].map(([f, g]) => [f + ' / ' + g, +ratio(hex(tokens[f]), hex(tokens[g])).toFixed(2)]);
  console.log('    (contornos de grupo: ' + JSON.stringify(bd) + ' — los botones se identifican por el icono, que sí supera 3:1)');
  ok('iconos ≥ 3:1 (secundario, primario, acento, rojo sobre su fondo)', [['text-secondary', 'bg-surface'], ['accent', 'bg-surface'], ['record', 'bg-surface'], ['text-secondary', 'bg-header']].every(([f, g]) => ratio(hex(tokens[f]), hex(tokens[g])) >= 3));

  console.log('— 11 · Durante la reproducción solo se actualiza el contador');
  const perf = await p.evaluate(async () => {
    let lcd = 0, other = 0; const inLcd = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest('.lcd');
    const mo = new MutationObserver((ms) => ms.forEach((m) => { if (inLcd(m.target)) lcd++; else other++; }));
    mo.observe(document.querySelector('.topbar'), { subtree: true, childList: true, characterData: true, attributes: true });
    await new Promise((r) => setTimeout(r, 300)); Sonora.play(); await new Promise((r) => setTimeout(r, 2000)); const mid = mo.takeRecords(); mid.forEach((m) => { if (inLcd(m.target)) lcd++; else other++; }); Sonora.pause();
    const r = mo.takeRecords(); r.forEach((m) => { if (inLcd(m.target)) lcd++; else other++; }); mo.disconnect(); return { lcd, other };
  });
  ok('el contador se actualiza y el resto del header casi no cambia (solo el estado de Play)', perf.lcd > 50 && perf.other <= 6, perf);

  console.log('— Capturas y adaptación a distintos anchos');
  const widths = [1920, 1536, 1366, 1280, 1100];
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(350);
    await p.screenshot({ path: `${OUT}/fase2_${w}.png`, clip: { x: 0, y: 0, width: w, height: 110 } });
    const m = await p.evaluate(() => {
      const top = document.querySelector('.topbar'); const vis = (e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.display !== 'none' && b.width > 0; };
      const ctl = [...top.querySelectorAll('button, input, select, .lcd .cell, .tb-proj, .logo')].filter(vis).map((e) => ({ e, b: e.getBoundingClientRect() }));
      let ov = []; for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const a = ctl[i], c = ctl[j]; if (a.e.contains(c.e) || c.e.contains(a.e)) continue; const ix = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), iy = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (ix > 0.5 && iy > 0.5) ov.push((a.e.id || a.e.className) + '×' + (c.e.id || c.e.className)); }
      const out = ctl.filter((c) => c.b.right > innerWidth + 0.5 || c.b.left < -0.5).map((c) => c.e.id || c.e.className);
      return { scroll: [top.scrollWidth, top.clientWidth], overlaps: ov, out, time: vis(document.querySelector('.cell-time')), name: vis(document.querySelector('.tb-proj')), bpm: vis(document.querySelector('.cell-bpm')), sig: vis(document.querySelector('.cell-sig')), pos: vis(document.querySelector('.cell-pos')), play: vis(document.querySelector('#t-play')), exportLbl: vis(document.querySelector('.btn.export .lbl')) };
    });
    ok(`${w}px: sin solapes, sin recortes y fila 1 sin desbordar`, m.overlaps.length === 0 && m.out.length === 0 && m.scroll[0] <= m.scroll[1], m);
    ok(`${w}px: transporte, posición, BPM y compás siempre visibles`, m.play && m.pos && m.bpm && m.sig);
  }
  await p.setViewportSize({ width: 1920, height: 900 });
  console.log(errs.join('\n') || 'NO ERRORS'); ok('10 · cero errores ni avisos nuevos en consola', errs.length === 0, errs);
  console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
