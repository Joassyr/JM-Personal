// v0.5: sin Visual, pantalla limpia, Live estilo Playback, LUFS, sampler «Mis sonidos»
const { chromium } = require('playwright');
const OUT = process.argv[2];
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href); await p.waitForTimeout(500);
  await p.click('#btn-demo'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(600);

  const base = await p.evaluate(() => ({
    visualBtn: !!document.querySelector('[data-view=visual]'), visualJs: typeof window.SonoraVisual, store: typeof window.SonoraStore?.get,
    sessionHidden: !document.querySelector('#views [data-view=session]'), // v0.8: Sesión se integró en Función
    visualActions: SonoraActions.list().filter((a) => a.id.startsWith('visual')).length,
    deleteX: document.querySelectorAll('.th .mbtn.x').length, menus: document.querySelectorAll('.th .tmenu').length,
  }));
  ok('Visual quitado (vista, módulo y acciones)', !base.visualBtn && base.visualJs === 'undefined' && base.visualActions === 0, base);
  ok('autoguardado sigue disponible (SonoraStore)', base.store === 'function');
  ok('Sesión oculta por defecto', base.sessionHidden);
  ok('pistas: menú ⋯ en lugar de ✕ de un clic', base.deleteX === 0 && base.menus > 0, base);

  const shown = {};
  for (const v of ['arrange', 'mixer', 'master', 'editor', 'production']) {
    await p.evaluate((v) => Sonora.setView(v), v); await p.waitForTimeout(150);
    shown[v] = await p.evaluate(() => ({ lib: getComputedStyle(document.querySelector('.browser')).display !== 'none', dev: getComputedStyle(document.querySelector('#devices')).display !== 'none' }));
  }
  ok('biblioteca y panel de pista solo donde se usan', shown.arrange.lib && shown.arrange.dev && !shown.mixer.lib && shown.mixer.dev && !shown.master.lib && !shown.master.dev && !shown.editor.lib && !shown.editor.dev, shown);

  // duplicar pista desde el menú
  const dup = await p.evaluate(async () => { Sonora.setView('arrange'); const n = Sonora.S.tracks.length; const s = document.querySelector('.th .tmenu'); s.value = 'dup'; s.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 100)); return { before: n, after: Sonora.S.tracks.length, name: Sonora.S.tracks[1].name, clips: Sonora.S.tracks[1].clips.length === Sonora.S.tracks[0].clips.length }; });
  ok('menú ⋯ → duplicar pista', dup.after === dup.before + 1 && dup.clips, dup);

  // editor con menús
  const ed = await p.evaluate(async () => {
    const c = Sonora.S.tracks[0].clips[0]; Sonora.openEditor(c.id); await new Promise((r) => setTimeout(r, 200));
    const menus = document.querySelectorAll('#ed-tools details.ed-menu').length, quick = document.querySelectorAll('#ed-tools .ed-quick button').length;
    const d = document.querySelectorAll('#ed-tools details.ed-menu')[1]; d.open = true;
    const btn = d.querySelector('[data-op="pt:1"]'); btn.click(); await new Promise((r) => setTimeout(r, 1500));
    return { menus, quick, closed: !d.open, versions: c.versions?.map((v) => v.label) };
  });
  ok('editor: 6 acciones a la vista + 4 menús', ed.menus === 4 && ed.quick === 6, ed);
  ok('una operación desde el menú crea versión y cierra el menú', ed.closed && ed.versions?.length === 2, ed);
  await p.evaluate(() => { document.querySelectorAll('#ed-tools details.ed-menu')[1].open = true; }); await p.waitForTimeout(150);
  await p.screenshot({ path: OUT + '/editor-menu.png' });
  await p.evaluate(() => { document.querySelectorAll('#ed-tools details.ed-menu')[1].open = false; });

  // máster: preset en lista + LUFS
  const ms = await p.evaluate(async () => {
    Sonora.setView('master'); const s = document.querySelector('#master-preset'); s.value = 'stream'; s.dispatchEvent(new Event('change'));
    const ctx = Sonora.ctx, sr = 48000, buf = ctx.createBuffer(2, sr * 10, sr);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = 0.1 * Math.sin(2 * Math.PI * 1000 * i / sr); }
    const m = await SonoraLoudness.measure(buf);
    const one = ctx.createBuffer(2, sr * 10, sr); { const d = one.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 1000 * i / sr); }
    const m1 = await SonoraLoudness.measure(one);
    await SonoraLoudness.run();
    return { preset: Sonora.S.master.outDb, lufs: +m.lufs.toFixed(2), peak: +m.peak.toFixed(2), ref: +m1.lufs.toFixed(2), mix: SonoraLoudness.state.last && +SonoraLoudness.state.last.lufs.toFixed(1), shown: !!document.querySelector('.lufs-read') };
  });
  ok('preset de máster desde la lista', ms.preset === 2.5, ms.preset);
  ok('LUFS: seno 1 kHz −20 dBFS estéreo ≈ −20 LUFS', Math.abs(ms.lufs + 20) < 0.3, ms.lufs);
  ok('LUFS de referencia EBU: seno 0 dBFS en un canal ≈ −3,01 LUFS', Math.abs(ms.ref + 3.01) < 0.3, ms.ref);
  ok('pico real −20 dBFS', Math.abs(ms.peak + 20) < 0.1, ms.peak);
  ok('medición de la mezcla en pantalla', ms.shown && isFinite(ms.mix), ms.mix);
  await p.screenshot({ path: OUT + '/master.png' });

  // Live estilo Playback
  const lv = await p.evaluate(async () => {
    Sonora.setView('live'); await new Promise((r) => setTimeout(r, 200));
    const order = [...document.querySelectorAll('#view-live .panel')].map((n) => n.dataset.panel);
    const padsCollapsed = !document.querySelector('#view-live .panel[data-panel=pads]') && !!document.querySelector('#view-live .panel[data-panel=keypads] .kp-key'); // v0.8: pads de tonalidad
    SonoraLive.openOutput(); await new Promise((r) => setTimeout(r, 100));
    const modal = !!document.querySelector('#live-out-modal .live-out');
    const chk = document.querySelector('#live-out-modal input[type=checkbox]'); chk.click(); await new Promise((r) => setTimeout(r, 100));
    const stillThere = !!document.querySelector('#live-out-modal .live-out'), split = Sonora.S.live.settings.split;
    chk.click(); document.querySelector('#live-out-modal').remove();
    return { order, padsCollapsed, modal, stillThere, split, addMenu: !!document.querySelector('#view-live select.add-song') };
  });
  ok('Live: setlist → canción → pistas → pads de tonalidad', lv.order.join() === 'setlist,song,tracks,keypads,midiauto' && lv.padsCollapsed, lv.order);
  ok('salida, click y guía en ventana aparte (y se actualiza)', lv.modal && lv.stillThere, lv);
  ok('agregar canción en un desplegable', lv.addMenu);
  await p.evaluate(() => SonoraLive.addSong({ name: 'Noche de paz', bpm: 72, key: 'Sib mayor', tracks: [{ name: 'Pad', bufferId: 'lib:Pad Cm (4 compases)@100' }], sections: [{ id: 'a', name: 'Intro', bar: 1, color: '#60a5fa' }, { id: 'b', name: 'Verso', bar: 3, color: '#34d399' }, { id: 'c', name: 'Coro', bar: 7, color: '#f472b6' }] }));
  await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/live.png' });

  // sampler «Mis sonidos»
  const sm = await p.evaluate(async () => {
    Sonora.setView('instrument'); await new Promise((r) => setTimeout(r, 150));
    const sel = document.querySelector('.preset-select'); sel.value = 'i:sampler'; sel.dispatchEvent(new Event('change')); await new Promise((r) => setTimeout(r, 100));
    const ui = !!document.querySelector('.sampler');
    const ctx = Sonora.ctx, sr = 44100, mk = (hz) => { const b = ctx.createBuffer(1, sr, sr); const d = b.getChannelData(0); for (let i = 0; i < sr; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * hz * i / sr); return b; };
    const wav = (b, name) => new File([Engine.encodeWav(b)], name, { type: 'audio/wav' });
    const ids = await Sonora.importFiles([wav(mk(440), 'Violin A4.wav'), wav(mk(261.6), 'Flauta Do4.wav')], 'Mis sonidos');
    ids.forEach(SonoraSampler.addZone);
    const roots = Sonora.S.sampler.zones.map((z) => z.root);
    const inst = SonoraInstrument.state.pluginInst;
    inst.noteOn(69, 1); inst.noteOn(62, 1);
    const kitBefore = Sonora.S.sampler.mode; Sonora.S.sampler.mode = 'kit'; Sonora.S.sampler.zones.forEach((z, k) => { z.root = 36 + k; });
    inst.noteOn(36, 1); inst.noteOn(50, 1);
    SonoraInstrument.render(); await new Promise((r) => setTimeout(r, 100));
    return { ui, roots, kitBefore, rows: document.querySelectorAll('.zone-row').length, cat: Sonora.S.buffers[ids[0]].cat, parse: [SonoraSampler.noteFromName('Piano C#3'), SonoraSampler.noteFromName('voz_sol2'), SonoraSampler.noteFromName('bombo 36')] };
  });
  ok('«Mis sonidos» aparece en el desplegable del Instrumento', sm.ui);
  ok('lee la nota del nombre del archivo (A4 = 69, Do4 = 60)', sm.roots.join() === '60,69', sm.roots);
  ok('detecta notas en inglés, español y número', sm.parse.join() === '49,43,36', sm.parse);
  ok('modo kit: un sonido por tecla', sm.rows === 2 && sm.cat === 'Mis sonidos', sm);
  await p.screenshot({ path: OUT + '/instrument.png' });
  for (const v of ['arrange', 'mixer']) { await p.evaluate((v) => Sonora.setView(v), v); await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/${v}.png` }); }

  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
