const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const DOCX = '/root/.claude/uploads/8eaa4b4d-f3d4-54c4-a3c4-d8b64d34040d/bf4ac879-Guion_tecnico_musical_v3_Se_nos_ha_dado_un_nino.docx';
const DOCX2 = '/root/.claude/uploads/8eaa4b4d-f3d4-54c4-a3c4-d8b64d34040d/2d129336-Se_nos_ha_dado_un_ni_o_-_Obra_navide_a_2026.docx';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href);
  await p.waitForTimeout(400);
  await p.click('#btn-start');
  await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  const log = (...a) => console.log(...a);

  // ---- DSP: tono
  log('pitch', await p.evaluate(async () => {
    const sr = Sonora.ctx.sampleRate, n = sr * 3, buf = Sonora.ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sr); }
    const freq = (bf) => { const d = bf.getChannelData(0); let z = 0; const a = Math.floor(bf.length * 0.3), z1 = Math.floor(bf.length * 0.7); for (let i = a + 1; i < z1; i++) if (d[i - 1] < 0 && d[i] >= 0) z++; return z / ((z1 - a) / bf.sampleRate); };
    const rms = (bf) => { const d = bf.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; return Math.sqrt(s / d.length); };
    const up = await SonoraDSP.pitchTempo(buf, 12, 1), dn = await SonoraDSP.pitchTempo(buf, -5, 1), slow = await SonoraDSP.pitchTempo(buf, 0, 0.5);
    return { in: [buf.duration, Math.round(freq(buf))], up12: [+up.duration.toFixed(3), Math.round(freq(up)), +rms(up).toFixed(3)], down5: [+dn.duration.toFixed(3), Math.round(freq(dn)), 'esperado ' + Math.round(440 * Math.pow(2, -5 / 12))], tempo50: [+slow.duration.toFixed(3), Math.round(freq(slow)), +rms(slow).toFixed(3)] };
  }));

  // ---- DSP: separación con mezcla sintética
  log('separate', await p.evaluate(async () => {
    const sr = Sonora.ctx.sampleRate, n = sr * 8, buf = Sonora.ctx.createBuffer(2, n, sr), L = buf.getChannelData(0), R = buf.getChannelData(1);
    const parts = { voice: [new Float32Array(n), new Float32Array(n)], bass: [new Float32Array(n), new Float32Array(n)], drums: [new Float32Array(n), new Float32Array(n)], pad: [new Float32Array(n), new Float32Array(n)] };
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph += 2 * Math.PI * (520 + 12 * Math.sin(2 * Math.PI * 5 * t)) / sr; const v = 0.3 * (Math.sin(ph) + 0.4 * Math.sin(2 * ph));
      parts.voice[0][i] = v; parts.voice[1][i] = v;                                  // voz al centro
      const bs = 0.4 * Math.sin(2 * Math.PI * 65 * t); parts.bass[0][i] = bs; parts.bass[1][i] = bs;   // bajo
      const bt = (t * 2) % 1, dr = bt < 0.03 ? (Math.random() * 2 - 1) * 0.7 * (1 - bt / 0.03) : 0; parts.drums[0][i] = dr; parts.drums[1][i] = dr; // golpes a 120 bpm
      parts.pad[0][i] = 0.25 * Math.sin(2 * Math.PI * 330 * t); parts.pad[1][i] = 0.25 * Math.sin(2 * Math.PI * 392 * t); // pad abierto (distinto en L y R)
    }
    for (const k in parts) for (let i = 0; i < n; i++) { L[i] += parts[k][0][i]; R[i] += parts[k][1][i]; }
    const t0 = performance.now();
    const r = await SonoraDSP.separate(buf);
    const ms = Math.round(performance.now() - t0);
    const corr = (a, bb) => { let s = 0, ea = 0, eb = 0; for (let i = sr; i < n - sr; i++) { s += a[i] * bb[i]; ea += a[i] * a[i]; eb += bb[i] * bb[i]; } return s / Math.sqrt(ea * eb + 1e-12); };
    const out = { ms, bpm: r.analysis.bpm, key: r.analysis.key.name };
    const map = { vocals: 'voice', bass: 'bass', drums: 'drums', other: 'pad' };
    for (const [stem, src] of Object.entries(map)) { const d = r.stems[stem].getChannelData(0); out[stem] = Object.fromEntries(Object.keys(parts).map((k) => [k, +corr(d, parts[k][0]).toFixed(2)])); void src; }
    // la suma de las pistas debe reconstruir el original
    let err = 0, en = 0; const s4 = ['vocals', 'drums', 'bass', 'other'].map((k) => r.stems[k].getChannelData(0));
    for (let i = sr; i < n - sr; i++) { const sum = s4[0][i] + s4[1][i] + s4[2][i] + s4[3][i]; err += (sum - L[i]) ** 2; en += L[i] ** 2; }
    out.reconstruccionError = +(err / en).toExponential(2);
    return out;
  }));

  // ---- tempo de un loop conocido (100 BPM)
  log('bpm loop', await p.evaluate(async () => {
    const b1 = Sonora.S.buffers['lib:Beat Cinemático@100'].buffer, reps = 8, buf = Sonora.ctx.createBuffer(2, b1.length * reps, b1.sampleRate);
    for (let c = 0; c < 2; c++) for (let r = 0; r < reps; r++) buf.getChannelData(c).set(b1.getChannelData(c), r * b1.length);
    return (await SonoraDSP.analyze(buf)).bpm;
  }));

  // ---- importar guion técnico
  for (const [name, path] of [['tecnico', DOCX], ['teatral', DOCX2]]) {
    const b64 = fs.readFileSync(path).toString('base64');
    log('guion ' + name, await p.evaluate(async ({ b64, name }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const P = await SonoraScriptImport.parseFile(new File([bin], name + '.docx'));
      const cnt = (c) => P.assets.filter((a) => a.cat === c).length;
      return { title: P.title, scenes: P.scenes.length, acts: [...new Set(P.scenes.map((s) => s.act))].join(','), motifs: P.motifs.map((m) => m.code + ':' + m.name).join(' '), amb: cnt('amb'), st: cnt('st'), tr: cnt('tr'), voz: cnt('voz'), score: cnt('score'), banks: P.banks.length, cues: P.cues.length, silence: P.cues.filter((c) => c.action === 'silence').map((c) => c.code), linked: P.cues.filter((c) => c.asset).length, recipes: P.cues.filter((c) => c.recipe).length, keyChain: P.keyChain.join(','), pending: P.pending.length, evo: P.evolution.length, fx02: P.cues.find((c) => c.code === 'FX-02')?.trigger, amb01: P.assets.find((a) => a.code === 'AMB-01')?.name };
    }, { b64, name }));
  }
  // comparar con la plantilla escrita a mano
  const b64 = fs.readFileSync(DOCX).toString('base64');
  log('vs plantilla', await p.evaluate(async (b64) => {
    const P = await SonoraScriptImport.parseFile(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'g.docx')), T = ObraTemplate.create();
    const diff = [];
    T.cues.forEach((c) => { const x = P.cues.find((y) => y.code === c.code); if (!x) diff.push('falta ' + c.code); else for (const k of ['scene', 'trigger', 'effect', 'bank', 'exec', 'loc']) if (x[k] !== c[k]) diff.push(`${c.code}.${k}: «${x[k]}» ≠ «${c[k]}»`); });
    T.assets.filter((a) => a.cat !== 'score').forEach((a) => { const x = P.assets.find((y) => y.code === a.code); if (!x) diff.push('falta ' + a.code); else if (x.name !== a.name) diff.push(`${a.code}.name: «${x.name}» ≠ «${a.name}»`); });
    T.scenes.forEach((s) => { const x = P.scenes.find((y) => y.code === s.code); if (!x) diff.push('falta esc ' + s.code); else for (const k of ['name', 'dur', 'amb', 'st', 'act']) if (x[k] !== s[k]) diff.push(`esc ${s.code}.${k}: «${x[k]}» ≠ «${s[k]}»`); });
    return { diferencias: diff.length, muestra: diff.slice(0, 8) };
  }, b64));

  // ---- Live: canción con secciones y salto en cola
  log('live', await p.evaluate(async () => {
    const S = Sonora.S, id = 'lib:Pad Cm (4 compases)@100';
    const s = SonoraLive.addSong({ name: 'Prueba', bpm: 240, sig: 4, tracks: [{ name: 'Pad', bufferId: id }, { name: 'Click', bufferId: 'lib:Hats 16avos@100', out: 'guide' }], sections: [{ id: 'a', name: 'Intro', bar: 1, color: '#60a5fa' }, { id: 'b', name: 'Verso', bar: 2, color: '#34d399' }, { id: 'c', name: 'Coro', bar: 3, color: '#f472b6' }, { id: 'd', name: 'Final', bar: 5, color: '#f43f5e' }] });
    S.live.settings.countIn = 0;
    Sonora.setView('live');
    SonoraLive.play(0);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const E = SonoraLive.engine, pos = () => +(Sonora.ctx.currentTime - E.segs[E.segs.length - 1].ctx + E.segs[E.segs.length - 1].pos).toFixed(2);
    await wait(300);
    SonoraLive.queueSection(3); // a 240 bpm un compás = 1 s; estando en Intro (0–1 s) debe saltar al terminar: en t=1 s → Final (4 s)
    const queued = E.queued; await wait(500);
    const before = pos(); await wait(600);
    const after = pos();
    return { queued, before, after, saltó: after >= 4 && after < 5, segs: E.segs.length, split: S.live.settings.split };
  }));
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/v3-live.png' });
  await p.evaluate(() => SonoraLive.stop());


  // ---- Pads, instrumento, plugins
  log('pads', await p.evaluate(async () => { SonoraPads.trigger(13, 1); await new Promise((r) => setTimeout(r, 200)); const n = document.querySelectorAll('.pad.playing').length; SonoraPads.trigger(8, 1); return { playing: n, acciones: SonoraActions.list().length, controles: SonoraActions.listControls().length }; }));
  await p.evaluate(() => Sonora.setView('instrument')); await p.waitForTimeout(300);
  log('instrumento', await p.evaluate(async () => { SonoraInstrument.noteOn(60, 0.9); SonoraInstrument.noteOn(64, 0.9); await new Promise((r) => setTimeout(r, 300)); const v = SonoraInstrument.state.voices.size; SonoraInstrument.noteOff(60); SonoraInstrument.noteOff(64); SonoraInstrument.arp.on = true; SonoraInstrument.noteOn(60); SonoraInstrument.noteOn(67); await new Promise((r) => setTimeout(r, 700)); const st = SonoraInstrument.arp.step; SonoraInstrument.allOff(); SonoraInstrument.arp.on = false; return { voces: v, pasosArp: st }; }));
  await p.keyboard.press('a'); await p.waitForTimeout(100); await p.keyboard.up('a');
  await p.screenshot({ path: OUT + '/v3-instrument.png' });
  log('plugins', await p.evaluate(async () => {
    const S = Sonora.S, t = S.tracks[0]; t.clips.push(Sonora.makeClip('lib:Pad Cm (4 compases)@100', 0)); t.plugins = [{ id: 'chorus', on: true, params: { mix: 0.8 } }, { id: 'catedral', on: true, params: {} }]; Sonora.applyTrack(t);
    const wet = await Sonora.renderOffline(null); t.plugins = []; Sonora.applyTrack(t); const dry = await Sonora.renderOffline(null);
    let d = 0; const a = wet.getChannelData(0), bb = dry.getChannelData(0); for (let i = 0; i < a.length; i += 50) d += Math.abs(a[i] - bb[i]);
    return { instalados: SonoraPlugins.list().map((x) => x.id).join(','), difiereConPlugins: d > 1, inserts: Sonora.ch(t).inserts.length };
  }));
  await p.evaluate(() => { Sonora.setView('arrange'); Sonora.selectTrack(Sonora.S.tracks[0].id); Sonora.S.tracks[0].plugins = [{ id: 'chorus', on: true, params: {} }]; Sonora.applyTrack(Sonora.S.tracks[0]); Sonora.renderDevices(); });
  await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/v3-arrange.png' });
  await p.evaluate(() => Sonora.setView('stems')); await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/v3-stems-empty.png' });
  // cargar un "archivo" en Separar: WAV generado desde el arreglo
  log('stems vista', await p.evaluate(async () => {
    const buf = await Sonora.renderOffline(null); const f = new File([Engine.encodeWav(buf)], 'Cancion de prueba.wav', { type: 'audio/wav' });
    await SonoraStems.loadFile(f); await SonoraStems.separate();
    return { stems: Object.keys(SonoraStems.state.stems || {}), bpm: SonoraStems.state.analysis?.bpm, key: SonoraStems.state.analysis?.key?.name };
  }));
  await p.waitForTimeout(400); await p.screenshot({ path: OUT + '/v3-stems.png' });
  // personalización y autoguardado
  await p.evaluate(() => SonoraLayout.openCustomize()); await p.waitForTimeout(200); await p.screenshot({ path: OUT + '/v3-custom.png' });
  await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('.modal')?.remove());
  await p.waitForTimeout(3500);
  log('autoguardado', await p.evaluate(async () => { const r = await SonoraStore.get('project'); return { guardado: !!r, pistas: Object.keys(r?.doc.tracks || {}).length, canciones: r?.doc.live?.songs.length, claves: (await SonoraStore.keys()).length }; }));
  // recargar y continuar
  await p.reload(); await p.waitForSelector('#btn-resume', { timeout: 10000 });
  await p.screenshot({ path: OUT + '/v3-splash-resume.png' });
  await p.click('#btn-resume'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(500);
  log('tras recargar', await p.evaluate(() => ({ pistas: Sonora.S.tracks.length, clips: Sonora.S.tracks[0].clips.length, canciones: Sonora.S.live?.songs.length, cues: Sonora.S.production?.cues.length, plugin: Sonora.S.tracks[0].plugins?.[0]?.id })));
  console.log(errs.join('\n') || 'NO ERRORS');
  await b.close();
})();
