// v0.6: capas de efectos por clip (no destructivas), volumen de clip, bucle
const { chromium } = require('playwright');
const OUT = process.argv[2];
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href); await p.waitForTimeout(500);
  await p.click('#btn-demo'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(600);

  const r = await p.evaluate(async () => {
    const S = Sonora.S, out = {};
    // pista de prueba: un golpe corto al inicio, para medir la cola del eco
    const ctx = Sonora.ctx, sr = 44100, hit = ctx.createBuffer(2, sr, sr);
    for (let c = 0; c < 2; c++) { const d = hit.getChannelData(c); for (let i = 0; i < 4410; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sr) * (1 - i / 4410); }
    const id = Sonora.addBuffer('Golpe', hit, 'Pruebas');
    Sonora.commit(); const t = Sonora.createTrack('Prueba capas', { role: 'sfx', volDb: 0 });
    t.fx.reverbMix = 0; t.fx.delayMix = 0; Sonora.applyTrack(t);
    const clip = Sonora.makeClip(id, 0); t.clips.push(clip); Sonora.renderAll();
    const orig = hit.getChannelData(0).slice(0, 4410);
    const energy = (buf, a, z) => { const d = buf.getChannelData(0), sr = buf.sampleRate; let e = 0; for (let i = Math.floor(a * sr); i < Math.min(d.length, Math.floor(z * sr)); i++) e += d[i] * d[i]; return e; };
    const rms = (buf, a, z) => { const n = Math.floor((z - a) * buf.sampleRate); return Math.sqrt(energy(buf, a, z) / n); };
    // 1) seleccionar el clip: el panel muestra la pestaña Clip
    const node = document.querySelector(`.clip[data-clip="${clip.id}"]`);
    node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: node.getBoundingClientRect().left + 20, clientY: node.getBoundingClientRect().top + 30 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    out.clipTab = document.querySelector('.dev-tabs button.on')?.textContent;
    const base = await Sonora.renderOffline(t);
    out.tailNoFx = +energy(base, 0.4, 1.5).toFixed(6);
    // 2) agregar la capa Eco desde la lista
    const sel = document.querySelector('#devices select.add-fx'); sel.value = 'eco'; sel.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 100));
    out.layers = clip.efx.map((x) => x.id); out.layerCards = document.querySelectorAll('#devices .fx-layer').length;
    const withEco = await Sonora.renderOffline(t);
    out.tailEco = +energy(withEco, 0.4, 1.5).toFixed(6);
    // 3) agregar catedral encima y apagar el eco con el ojo
    sel.value = 'catedral'; document.querySelector('#devices select.add-fx').value = 'catedral'; document.querySelector('#devices select.add-fx').dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 100));
    out.layers2 = clip.efx.map((x) => x.id);
    document.querySelectorAll('#devices .fx-layer .layer-eye').forEach((e) => e.click()); // apaga las dos (re-render tras cada clic)
    await new Promise((r) => setTimeout(r, 100));
    if (clip.efx.some((x) => x.on !== false)) document.querySelectorAll('#devices .fx-layer .layer-eye.on').forEach((e) => e.click());
    out.allOff = clip.efx.every((x) => x.on === false);
    const off = await Sonora.renderOffline(t);
    out.offEqualsBase = Math.abs(energy(off, 0, 1.5) - energy(base, 0, 1.5)) < 1e-6;
    out.audioUntouched = clip.bufferId === id && hit.getChannelData(0).slice(0, 4410).every((v, i) => v === orig[i]);
    // 4) quitar capas
    clip.efx = [{ id: 'eco', on: true, params: { mix: 0.5 } }];
    // 5) volumen del clip −12 dB
    const r0 = rms(await Sonora.renderOffline(t), 0, 0.1); clip.efx = []; const r0b = rms(await Sonora.renderOffline(t), 0, 0.1);
    clip.gainDb = -12; const r1 = rms(await Sonora.renderOffline(t), 0, 0.1); clip.gainDb = 0;
    out.gainDiff = +(20 * Math.log10(r1 / r0b)).toFixed(2); void r0;
    // 6) bucle: alargar el clip a 3 vueltas
    clip.loop = true; clip.duration = 3 * hit.duration; Sonora.renderAll();
    const lp = await Sonora.renderOffline(t);
    out.loopSecondHit = +energy(lp, 2.0, 2.1).toFixed(4); out.loopBadge = !!document.querySelector(`.clip[data-clip="${clip.id}"] .cbadge`);
    // 7) en vivo: tocar con capas y mover una perilla
    clip.efx = [{ id: 'eco', on: true, params: {} }, { id: 'filtro', on: true, params: { freq: 800 } }];
    Sonora.seek(0); Sonora.play(); await new Promise((r) => setTimeout(r, 400));
    out.liveChains = S.srcs.filter((s) => s.chain).length;
    Sonora.selectClip(clip.id); await new Promise((r) => setTimeout(r, 50));
    Sonora.pause();
    // 8) deshacer recupera el estado anterior de las capas
    Sonora.commit(); clip.efx.push({ id: 'sala', on: true, params: {} }); Sonora.undo();
    out.undoLayers = Sonora.S.tracks.find((x) => x.id === t.id).clips[0].efx.length;
    Sonora.selectClip(Sonora.S.tracks.find((x) => x.id === t.id).clips[0].id);
    return out;
  });
  ok('al seleccionar un clip, el panel abre la pestaña «Clip»', r.clipTab === 'Clip', r.clipTab);
  ok('agregar capa desde la lista', r.layers.join() === 'eco' && r.layerCards === 1, r.layers);
  ok('el eco suena (cola después del golpe)', r.tailEco > r.tailNoFx * 20 + 1e-4, [r.tailNoFx, r.tailEco]);
  ok('capas apiladas en orden', r.layers2.join() === 'eco,catedral', r.layers2);
  ok('apagar las capas devuelve exactamente el sonido original', r.allOff && r.offEqualsBase, r);
  ok('el audio del clip nunca se modifica', r.audioUntouched);
  ok('volumen del clip −12 dB', Math.abs(r.gainDiff + 12) < 0.2, r.gainDiff);
  ok('bucle: el clip se alarga y repite', r.loopSecondHit > 0.1 && r.loopBadge, [r.loopSecondHit, r.loopBadge]);
  ok('reproducción en vivo con capas', r.liveChains >= 1, r.liveChains);
  ok('Ctrl+Z también funciona con las capas', r.undoLayers === 2, r.undoLayers);
  await p.evaluate(() => { const t = Sonora.S.tracks.find((x) => x.name === 'Prueba capas'); const c = t.clips[0]; c.efx = [{ id: 'eco', on: true, params: {} }, { id: 'catedral', on: false, params: {} }, { id: 'filtro', on: true, params: {} }]; c.gainDb = -3; Sonora.S.devTab = 'clip'; Sonora.selectClip(c.id); Sonora.renderAll(); });
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/clip-layers.png' });
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
