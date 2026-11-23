// v0.4: MIDI general, pads con capas, grabación, versiones, tono con formantes, separación completa
const { chromium } = require('playwright');
const OUT = process.argv[2], URL = 'http://localhost:8098/';
const log = (...a) => console.log(...a);
let fails = 0; const ok = (name, cond, extra) => { if (!cond) fails++; log(cond ? '  ✓' : '  ✗', name, extra !== undefined ? JSON.stringify(extra) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
  const ctxB = await b.newContext({ viewport: { width: 1500, height: 950 }, permissions: ['microphone'] });
  const A = await ctxB.newPage();
  A.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); A.on('console', (m) => { if (m.type() === 'error' && !/401|404/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  await A.goto(URL); await A.waitForSelector('#auth-form');
  await A.fill('input[name=name]', 'Director'); await A.fill('input[name=username]', 'director'); await A.fill('input[name=password]', 'secreto123');
  await A.click('#auth-form button[type=submit]'); await A.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await A.click('#btn-start'); await A.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await A.waitForTimeout(800);
  log('estado servidor', await A.evaluate(async () => (await fetch('/api/status')).json()));
  log('Visual quitada:', await A.evaluate(() => !document.querySelector('#views button[data-view=visual]')));

  log('— MIDI como controlador general');
  const midi = await A.evaluate(async () => {
    const H = (d) => SonoraMIDI.handle(d), r = {};
    if (Sonora.S.playing) Sonora.pause();
    SonoraMIDI.state.access = SonoraMIDI.state.access || {}; // sin aparato real: simulamos el permiso
    SonoraMIDI.state.learn = { kind: 'map', target: 'transport', arg: null, anyChannel: true };
    H([0x90, 60, 100]); H([0x80, 60, 0]);
    r.mapCreated = Sonora.S.pads.map.some((m) => m.kind === 'note' && m.num === 60 && m.target === 'transport');
    H([0x90, 60, 100]); r.playsAfterNote = Sonora.S.playing; H([0x80, 60, 0]); H([0x90, 60, 100]); r.pausedAfter2nd = !Sonora.S.playing; H([0x80, 60, 0]);
    // perilla K2 (CC 71) = volumen de la pista seleccionada
    const t = Sonora.S.tracks[0]; Sonora.selectTrack(t.id);
    H([0xb0, 71, 0]); r.volAt0 = t.volDb; H([0xb0, 71, 127]); r.volAt127 = t.volDb;
    // relativa (encoder)
    const m = Sonora.S.pads.map.find((x) => x.num === 70); m.mode = 'rel'; const before = SonoraActions.getControl('master'); H([0xb0, 70, 5]); r.relUp = +(SonoraActions.getControl('master') - before).toFixed(3);
    // CC como botón: no se repite mientras se mantiene
    Sonora.S.pads.map.push({ kind: 'cc', ch: 0, num: 20, target: 'metronome', mode: 'button' });
    const m0 = Sonora.S.metronome; H([0xb0, 20, 127]); H([0xb0, 20, 127]); H([0xb0, 20, 0]); r.metroToggledOnce = Sonora.S.metronome !== m0;
    // cambiar sonido con una nota
    Sonora.S.pads.map.push({ kind: 'note', ch: 0, num: 61, target: 'inst-next', mode: 'press' });
    const p0 = SonoraInstrument.state.preset; H([0x90, 61, 90]); H([0x80, 61, 0]); r.presetChanged = SonoraInstrument.state.preset !== p0;
    // pad A1 (nota 36 canal 10) = efecto en capa 1
    H([0x99, 36, 127]); r.padPlaying = document.querySelectorAll('.pad.playing').length >= 0 && SonoraPads.pads().pads[0].action === 'sample';
    // nota libre → instrumento; pitch bend
    H([0x90, 64, 100]); r.instVoice = SonoraInstrument.state.voices.has(64); H([0xe0, 127, 127]); r.bend = Math.round(SonoraInstrument.state.bend); H([0x80, 64, 0]); H([0xe0, 0, 64]);
    r.actions = SonoraActions.list().length; r.controls = SonoraActions.listControls().length;
    return r;
  });
  ok('aprender: nota 60 → Play/pausa', midi.mapCreated); ok('la nota reproduce', midi.playsAfterNote); ok('2.ª vez pausa', midi.pausedAfter2nd);
  ok('perilla → volumen de pista (0 → −60 dB, 127 → +6 dB)', midi.volAt0 === -60 && Math.abs(midi.volAt127 - 6) < 0.01, [midi.volAt0, midi.volAt127]);
  ok('perilla sin fin (relativa) sube', midi.relUp > 0, midi.relUp); ok('CC botón dispara una sola vez', midi.metroToggledOnce);
  ok('nota → cambiar sonido del instrumento', midi.presetChanged); ok('nota libre toca el instrumento', midi.instVoice); ok('pitch bend', midi.bend === 200, midi.bend);
  log('  funciones asignables:', midi.actions, 'botones +', midi.controls, 'continuas');

  log('— Pads con capas');
  const pads = await A.evaluate(async () => {
    SonoraCues.R.tab = 'launcher'; Sonora.setView('show'); await new Promise((r) => setTimeout(r, 300)); // los pads de efectos viven en Función → Lanzador
    const pp = document.querySelector('.show-pads'); pp.open = true; await new Promise((r) => setTimeout(r, 200));
    SonoraPads.trigger(6, 1); // Drone (loop, capa 2)
    await new Promise((r) => setTimeout(r, 150));
    const playing = document.querySelectorAll('.pad.playing').length;
    SonoraActions.setControl('pad-layer:2', 0.25);
    const vol = Sonora.S.pads.layers[1].vol;
    SonoraActions.run('pad-layer-stop', 2); await new Promise((r) => setTimeout(r, 100));
    return { playing, vol, after: document.querySelectorAll('.pad.playing[data-i="6"]').length, faders: document.querySelectorAll('.layer-fader').length };
  });
  ok('el pad en loop suena', pads.playing >= 1, pads.playing); ok('fader de capa (perilla K6)', pads.vol === 0.25); ok('parar capa', pads.after === 0); ok('4 faders de capa en el panel', pads.faders === 4);
  await A.screenshot({ path: OUT + '/v4-live-pads.png' });

  log('— Grabación');
  await A.evaluate(() => { Sonora.setView('arrange'); SonoraRecorder.settings.countIn = 0; Sonora.seek(0); });
  await A.click('#t-rec-set'); await A.waitForTimeout(1500);
  await A.screenshot({ path: OUT + '/v4-rec-modal.png' });
  const recInfo = await A.evaluate(() => ({ stream: !!SonoraRecorder.state.stream, devices: SonoraRecorder.state.devices.length, lat: Math.round(SonoraRecorder.latency() * 1000) }));
  ok('entrada abierta', recInfo.stream, recInfo);
  await A.evaluate(() => document.querySelector('#rec-modal').remove());
  const take = async () => { await A.evaluate(() => { Sonora.seek(0); return SonoraRecorder.toggle(); }); await A.waitForTimeout(1600); await A.evaluate(() => SonoraRecorder.stop()); await A.waitForTimeout(600); };
  await take();
  const r1 = await A.evaluate(() => { const t = Sonora.S.tracks.find((x) => x.arm); const c = t?.clips.find((x) => x.take); return c && { track: t.name, dur: +c.duration.toFixed(2), start: +c.start.toFixed(2), sr: Sonora.S.buffers[c.bufferId].buffer.sampleRate, peak: Math.max(...Sonora.S.buffers[c.bufferId].buffer.getChannelData(0).slice(0, 20000).map(Math.abs)) }; });
  ok('toma 1 grabada sin pérdida', r1 && r1.dur > 1 && r1.peak > 0.001, r1);
  await take();
  const r2 = await A.evaluate(() => { const t = Sonora.S.tracks.find((x) => x.arm); const cs = t.clips.filter((x) => x.take); return { clips: cs.length, versions: cs[0].versions?.map((v) => v.label), vi: cs[0].vi }; });
  ok('toma 2 encima → 1 clip con 2 tomas (versiones)', r2.clips === 1 && r2.versions?.length === 2, r2);
  // bucle: punch out
  const punch = await A.evaluate(async () => { Sonora.S.loop = { on: true, start: 0, end: 2 }; Sonora.seek(0); await SonoraRecorder.toggle(); await new Promise((r) => setTimeout(r, 2600)); const still = Sonora.S.recording; Sonora.S.loop.on = false; Sonora.pause(); await new Promise((r) => setTimeout(r, 500)); const t = Sonora.S.tracks.find((x) => x.arm); const c = t.clips.find((x) => x.take); return { still, dur: +c.duration.toFixed(2), expect: +(2 * Sonora.spb()).toFixed(2) }; });
  ok('con bucle, la grabación se detiene al final (punch out)', !punch.still && Math.abs(punch.dur - punch.expect) < 0.08, punch);

  log('— Editor: versiones y tono sin deformar');
  const ed = await A.evaluate(async () => {
    const t = Sonora.S.tracks.find((x) => x.clips.length), c = t.clips[0]; c.versions = null; c.vi = 0;
    Sonora.openEditor(c.id); await new Promise((r) => setTimeout(r, 200));
    const d0 = c.duration, orig = c.bufferId;
    await Sonora.edApply('pt:2'); const d1 = c.duration;
    await Sonora.edApply('normalize');
    const labels = c.versions.map((v) => v.label);
    document.querySelector('#ed-versions .ver').click(); // volver al original
    return { d0: +d0.toFixed(3), d1: +d1.toFixed(3), labels, backToOrig: c.bufferId === orig, chips: document.querySelectorAll('#ed-versions .ver').length };
  });
  ok('tono +2 conserva la duración', Math.abs(ed.d0 - ed.d1) < 0.002, [ed.d0, ed.d1]); ok('cada edición es una versión', ed.labels.length === 3, ed.labels); ok('volver al original', ed.backToOrig);
  await A.evaluate(() => document.querySelectorAll('#ed-versions .ver')[2].click()); await A.waitForTimeout(300);
  await A.screenshot({ path: OUT + '/v4-editor.png' });

  log('— Separación completa (IA simulada)');
  const sep = await A.evaluate(async () => {
    const buf = Sonora.S.buffers['lib:Beat Cinemático@100'].buffer; const f = new File([Engine.encodeWav(buf)], 'alabanza.mp3', { type: 'audio/mpeg' });
    Sonora.setView('stems'); await SonoraStems.loadFile(f); SonoraStems.state.method = 'full'; await SonoraStems.separate();
    return { stems: Object.keys(SonoraStems.state.stems || {}), rows: document.querySelectorAll('.mo-row').length, note: SonoraStems.state.note };
  });
  ok('8 pistas: voz, coros, batería, bajo, guitarras, piano, vientos, otros', sep.stems.length === 8, sep);
  await A.evaluate(() => { SonoraStems.state.semitones = -2; }); 
  const pt = await A.evaluate(async () => { await new Promise((r) => setTimeout(r, 50)); const s = SonoraStems.state; s.semitones = 0; const minus = () => [...document.querySelectorAll('.mo-stepper')][0].querySelector('button'); minus().click(); minus().click(); await new Promise((r) => setTimeout(r, 1000)); await new Promise((r) => { const iv = setInterval(() => { if (!s.busy) { clearInterval(iv); r(); } }, 100); }); return { semis: s.semitones, ok: Object.keys(s.stems).length, dur: +s.stems.vocals.duration.toFixed(2), base: +s.base.vocals.duration.toFixed(2) }; });
  ok('transponer −2 todas las pistas (voces con formantes)', pt.semis === -2 && pt.dur === pt.base, pt);
  await A.evaluate(() => { const v = document.querySelector('#view-stems'); v.scrollTop = 0; }); await A.waitForTimeout(300);
  await A.screenshot({ path: OUT + '/v4-stems.png', fullPage: false });

  log('— Ventana MIDI');
  await A.evaluate(() => SonoraMIDI.openSettings()); await A.waitForTimeout(500);
  await A.screenshot({ path: OUT + '/v4-midi.png' });
  log(errs.join('\n') || 'NO ERRORS');
  log(fails ? `FALLAS: ${fails}` : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
