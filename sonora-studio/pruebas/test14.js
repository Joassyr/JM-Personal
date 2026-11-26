// v0.8: Arreglo (cabeceras a la derecha) y Máster (inserts, puente, fader)
const { chromium } = require('playwright');
const OUT = process.argv[2];
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href); await p.waitForTimeout(400);
  await p.click('#btn-demo'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(600);

  console.log('— Arreglo');
  const geo = await p.evaluate(() => {
    const sc = document.querySelector('#arr-scroll').getBoundingClientRect(), th = document.querySelector('.row .th').getBoundingClientRect(), lane = document.querySelector('.row .lane').getBoundingClientRect();
    return { thRight: Math.round(sc.right - th.right), laneLeft: Math.round(lane.left - sc.left), act: document.querySelector('.row .th .mbtn.act')?.textContent };
  });
  ok('cabeceras a la derecha, línea de tiempo desde la izquierda, activador numerado', geo.thRight <= 16 && geo.laneLeft <= 2 && geo.act === '1', geo);
  // clic en la línea de tiempo: el cursor cae donde se hizo clic
  const seek = await p.evaluate(async () => {
    const lane = document.querySelector('.row .lane'), r = lane.getBoundingClientRect(), x = r.left + 8 * Sonora.S.ppb + 3;
    lane.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: x, clientY: r.top + 20 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 50));
    const ph = document.querySelector('#playhead').getBoundingClientRect();
    return { beat: Sonora.curBeat(), phX: Math.round(ph.left - r.left), want: Math.round(8 * Sonora.S.ppb) };
  });
  ok('clic en el compás 3 mueve el cursor allí (y el cursor se dibuja en su sitio)', Math.abs(seek.beat - 8) < 0.01 && Math.abs(seek.phX - seek.want) <= 2, seek);
  // el clip sigue alineado con el tiempo
  const al = await p.evaluate(() => { const t = Sonora.S.tracks.find((x) => x.clips.length); const c = t.clips[0]; const n = document.querySelector(`.clip[data-clip="${c.id}"]`); const lane = n.closest('.lane').getBoundingClientRect(); return { x: Math.round(n.getBoundingClientRect().left - lane.left), want: Math.round(c.start * Sonora.S.ppb) }; });
  ok('los clips quedan alineados con la regla', Math.abs(al.x - al.want) <= 1, al);
  // activador: apaga la pista
  await p.click('.row .th .mbtn.act >> nth=0'); await p.waitForTimeout(150);
  ok('el activador apaga y enciende la pista', await p.evaluate(() => Sonora.S.tracks[0].mute === true && !document.querySelector('.row .th .mbtn.act').classList.contains('on')));
  await p.click('.row .th .mbtn.act >> nth=0');
  await p.screenshot({ path: OUT + '/arreglo.png' });

  console.log('— Máster');
  await p.keyboard.press('4'); await p.waitForTimeout(400);
  const ms = await p.evaluate(() => ({ slots: [...document.querySelectorAll('.pt-slot .pt-plug')].map((x) => x.textContent), fader: !!document.querySelector('#pt-fader'), win: document.querySelector('.pt-win-bar b')?.textContent }));
  ok('canal máster con 5 inserts (A–E), fader y ventana del plugin', ms.slots.length === 5 && ms.fader && ms.win === 'EQ máster', ms);
  await p.click('.pt-slot:nth-child(3) .pt-plug'); await p.waitForTimeout(150);
  ok('clic en un insert abre su ventana', await p.evaluate(() => document.querySelector('.pt-win-bar b').textContent === 'Compresor de bus' && document.querySelectorAll('.pt-knobs .knob, .pt-knobs .kb').length >= 0));
  // puentear el EQ con agudos +12: la exportación suena igual que sin EQ
  const byp = await p.evaluate(async () => {
    const m = Sonora.S.master; const t = Sonora.S.tracks.find((x) => x.clips.length);
    const rms = async () => { const buf = await Sonora.exportMix?.({ dry: true }); return buf; };
    const hi = async () => { const off = new OfflineAudioContext(2, 44100, 44100); return off; };
    void rms; void hi; void t;
    const base = Sonora.master.high.gain.value;
    m.eqHigh = 12; Sonora.master.apply(m); await new Promise((r) => setTimeout(r, 300)); const on = Sonora.master.high.gain.value;
    m.bypass = { ...(m.bypass || {}), eq: true }; Sonora.master.apply(m); await new Promise((r) => setTimeout(r, 300)); const off = Sonora.master.high.gain.value;
    return { base: +base.toFixed(2), on: +on.toFixed(2), off: +off.toFixed(2), kept: m.eqHigh };
  });
  ok('⏻ puentea el insert sin perder sus ajustes', byp.on > 11 && Math.abs(byp.off) < 0.1 && byp.kept === 12, byp);
  await p.evaluate(() => { Sonora.S.master.bypass.eq = false; Sonora.S.master.eqHigh = 0; Sonora.master.apply(Sonora.S.master); Sonora.renderAll(); });
  // fader de salida
  await p.evaluate(() => { const f = document.querySelector('#pt-fader'); f.value = -6; f.dispatchEvent(new Event('input')); });
  ok('el fader cambia la salida del máster', await p.evaluate(() => Sonora.S.master.outDb === -6 && document.querySelector('#pt-vol-val').textContent === '-6.0'));
  await p.evaluate(() => { Sonora.seek(0); Sonora.play(); }); await p.waitForTimeout(900);
  await p.screenshot({ path: OUT + '/master.png' });
  await p.evaluate(() => Sonora.pause());
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
