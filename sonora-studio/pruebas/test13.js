// v0.8: Live con pads de tonalidad · Función = lanzador por capas + cues (Sesión integrada)
const { chromium } = require('playwright');
const OUT = process.argv[2];
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' | '))); p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href); await p.waitForTimeout(400);
  await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(500);

  console.log('— Navegación');
  const nav = await p.$$eval('#views button', (bs) => bs.filter((x) => !x.hidden).map((x) => x.textContent.trim()));
  ok('Sesión ya no está; quedan Arreglo…Live numerados 1–8', !nav.some((t) => /Sesión/.test(t)) && nav.includes('7Función') && nav.includes('8Live'), nav);
  await p.keyboard.press('7'); await p.waitForTimeout(300);
  ok('la tecla 7 abre Función', await p.evaluate(() => Sonora.S.view === 'show'));

  console.log('— Función (lanzador + cues)');
  const L0 = await p.evaluate(() => ({ cueRows: document.querySelectorAll('.cx-row:not(.cx-head)').length, go: !!document.querySelector('.go-btn') }));
  await p.click('.cx-tabs .cx-tab >> nth=1'); await p.waitForTimeout(250);
  const L = await p.evaluate(() => ({ heads: document.querySelectorAll('.ln-head').length, cols: document.querySelectorAll('.ln-col').length, tracks: Sonora.S.tracks.length, pads: !!document.querySelector('.show-pads') }));
  Object.assign(L, L0);
  ok('lista de cues con GO, y lanzador con una capa por pista, columnas y pads de efectos', L.heads === L.tracks && L.cols >= 8 && L.cueRows > 40 && L.go && L.pads, L);
  // dar audio a algunas cues del plan y llenar el lanzador por escena
  const fill = await p.evaluate(() => {
    const ids = Object.keys(Sonora.S.buffers).filter((k) => k.startsWith('lib:'));
    const P = Sonora.S.production; const pick = (code, i) => { const c = P.cues.find((x) => x.code === code); c.bufferId = ids[i]; c.asset = null; return c; };
    pick('FX-01', 0); pick('FX-02', 1); pick('FX-03', 2); pick('FX-13', 3);
    SonoraLauncher.fillFromPlan();
    const filled = Sonora.S.tracks.flatMap((t) => t.slots.map((s, i) => (s ? `${t.role}@${Sonora.S.funcion.cols[i]}` : null)).filter(Boolean));
    return { cols: Sonora.S.funcion.cols, filled };
  });
  ok('«Llenar con los sonidos del plan» los pone por escena y capa', fill.filled.length === 4 && fill.cols.includes('I') && fill.cols.includes('IV'), fill);
  await p.waitForTimeout(200);
  await p.click('.ln-cell.full >> nth=0'); await p.waitForTimeout(150);
  ok('clic en una celda la dispara', await p.evaluate(() => SonoraLauncher.playing.size === 1 && !!document.querySelector('.ln-cell.on')));
  await p.click('.ln-col >> nth=0'); await p.waitForTimeout(150);
  const colPlay = await p.evaluate(() => SonoraLauncher.playing.size);
  ok('la columna dispara todas sus celdas', colPlay >= 2, colPlay);
  // la capa suena por su pista: el analizador del máster recibe señal
  const lvl = await p.evaluate(async () => { const an = Sonora.ctx.createAnalyser(); Sonora.master.clip ? Sonora.master.clip.connect(an) : null; await new Promise((r) => setTimeout(r, 300)); const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); });
  ok('se oye por la mezcla (pista → máster)', lvl > 0.0005, lvl);
  await p.click('.ln-corner .btn'); await p.waitForTimeout(2300);
  ok('«Fundir todo» apaga las capas', await p.evaluate(() => SonoraLauncher.playing.size === 0));
  // ajustes de celda (clic derecho) y deshacer
  await p.click('.ln-cell.full >> nth=0', { button: 'right' }); await p.waitForSelector('.ln-insp');
  await p.fill('.ln-insp input[type=number] >> nth=1', '1.5'); await p.dispatchEvent('.ln-insp input[type=number] >> nth=1', 'change');
  ok('clic derecho abre los ajustes de la celda (fade in)', await p.evaluate(() => Sonora.S.tracks.some((t) => t.slots.some((s) => s?.fadeIn === 1.5))));
  // GO de la lista de cues sigue funcionando
  await p.click('.cx-tabs .cx-tab >> nth=0'); await p.waitForTimeout(250); await p.click('.cx-timers');
  const sb0 = await p.evaluate(() => SonoraProduction.show.standby);
  await p.keyboard.press('Space'); await p.waitForTimeout(300);
  ok('GO (espacio) dispara la siguiente cue', await p.evaluate((x) => SonoraProduction.show.standby === x + 1, sb0));
  await p.keyboard.press('Shift+Escape');
  await p.screenshot({ path: OUT + '/funcion.png' });

  console.log('— Live: pads de tonalidad');
  await p.keyboard.press('8'); await p.waitForTimeout(400);
  await p.evaluate(() => { SonoraLive.addSong({ name: 'Himno en D', bpm: 72, key: 'D' }); SonoraLive.addSong({ name: 'Coro en Bbm', bpm: 80, key: 'Bbm' }); Sonora.S.live.current = Sonora.S.live.songs[0].id; SonoraLive.render(); });
  await p.waitForTimeout(300);
  const lv = await p.evaluate(() => ({ keys: document.querySelectorAll('.kp-key').length, songMark: document.querySelector('.kp-key.song b')?.textContent, sfxPads: [...document.querySelectorAll('#view-live .panel-title, #view-live h3, #view-live summary')].map((x) => x.textContent).join('|') }));
  ok('Live tiene 12 pads de tonalidad y marca la de la canción (D)', lv.keys === 12 && lv.songMark === 'D', lv);
  ok('Live ya no muestra los pads de efectos', !/efectos/i.test(lv.sfxPads), lv.sfxPads);
  await p.click('.kp-key >> nth=4');
  await p.waitForFunction(() => SonoraKeyPads.state.voice?.nodes.length > 0 && !SonoraKeyPads.state.preparing, null, { timeout: 30000 }); await p.waitForTimeout(800);
  const e = await p.evaluate(() => { const v = SonoraKeyPads.state.voice, src = v.nodes.find((n) => n.playbackRate); return { key: SonoraKeyPads.state.key, rate: +src.playbackRate.value.toFixed(4), loop: src.loop, dur: +src.buffer.duration.toFixed(1) }; });
  // timbres renderizados (v0.13): E se afina desde la raíz preparada más cercana (Re#/Mib) un semitono arriba
  ok('tocar E: suena en E (bucle de adoración afinado desde Mi♭ +1 semitono)', e.key === 4 && Math.abs(e.rate - Math.pow(2, 1 / 12)) < 1e-3 && e.loop && e.dur === 20, e);
  const rms = await p.evaluate(async () => { const an = Sonora.ctx.createAnalyser(); SonoraLive.buses.seq.connect(an); await new Promise((r) => setTimeout(r, 250)); const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); });
  ok('el pad sale por la salida de la secuencia', rms > 0.005, rms);
  await p.click('.kp-key >> nth=5'); await p.waitForTimeout(200);
  ok('tocar otra tonalidad cruza en fundido', await p.evaluate(() => SonoraKeyPads.state.key === 5 && SonoraKeyPads.state.fading.length === 1));
  await p.evaluate(() => { Sonora.S.live.current = Sonora.S.live.songs[1].id; SonoraLive.render(); });
  await p.waitForTimeout(900);
  ok('al cambiar de canción sigue su tonalidad (Bbm → Bb)', await p.evaluate(() => SonoraKeyPads.state.key === 10));
  // mi sonido: un pad grabado en G, afinado a A (+2 semitonos)
  await p.evaluate(() => { const c = Sonora.ctx, buf = c.createBuffer(2, 44100 * 2, 44100); for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = 0.2 * Math.sin(2 * Math.PI * 196 * i / 44100); } Sonora.addBuffer('Mi pad G', buf, 'Grabaciones'); SonoraKeyPads.render(); });
  const optVal = await p.evaluate(() => [...document.querySelectorAll('.kp-mine option')].find((o) => o.textContent === 'Mi pad G').value);
  await p.selectOption('.kp-mine', optVal); await p.waitForTimeout(200);
  await p.click('.kp-key >> nth=9'); await p.waitForTimeout(200);
  const cu = await p.evaluate(() => ({ c: SonoraKeyPads.cfg().custom, rate: +SonoraKeyPads.state.voice.nodes[0].playbackRate.value.toFixed(4) }));
  ok('«Mi sonido» se afina solo: grabado en G, tocado en A', cu.c.root === 7 && Math.abs(cu.rate - Math.pow(2, 2 / 12)) < 1e-3, cu);
  ok('el pad se puede asignar al MIDI', await p.evaluate(() => ['keypad-key', 'keypad-stop', 'keypad-song', 'launch-column'].every((id) => SonoraActions.actions.has(id))));
  await p.evaluate(() => { SonoraKeyPads.cfg().sound = 'calido'; SonoraKeyPads.play(2, { toggle: false }); SonoraKeyPads.render(); });
  await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + '/live-keypads.png' });
  await p.click('.kp-stop'); await p.waitForTimeout(200);
  ok('■ Apagar detiene el pad', await p.evaluate(() => SonoraKeyPads.state.voice === null));
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
