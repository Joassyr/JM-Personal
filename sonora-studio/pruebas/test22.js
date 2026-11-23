// Soli 0.13: plugins de otras marcas (puente MIDI + audio, SFZ/SF2/Decent Sampler), «Listo» al terminar,
// pads de adoración y Diseño con sonidos reales (Freesound simulado) e IA (ElevenLabs simulado)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [URL, OUT, FSLOG, ELLOG] = process.argv.slice(2);
const LIBS = path.join(__dirname, 'libs'), IN = path.join(__dirname, 'mp3in');
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const FAKE_HOST = () => {
  // Kontakt simulado: recibe MIDI por un puerto «loopMIDI» y devuelve su audio por un «cable virtual» con 80 ms de latencia
  const H = (window.__fakeHost = { sent: [], delay: 0.08, voices: {} });
  const ensure = () => { if (!H.ac) { H.ac = new AudioContext(); H.dest = H.ac.createMediaStreamDestination(); } };
  const out = { id: 'loopmidi-soli', name: 'Soli (loopMIDI)', manufacturer: 'Tobias Erichsen', type: 'output', state: 'connected', connection: 'open',
    send(bytes, ts) {
      H.sent.push([...bytes]); ensure();
      const [st, n, v] = bytes, wait = Math.max(0, ((ts ?? performance.now()) - performance.now()) / 1000) + H.delay, t = H.ac.currentTime + wait;
      if ((st & 0xf0) === 0x90 && v > 0) { const o = H.ac.createOscillator(), g = H.ac.createGain(); o.type = 'triangle'; o.frequency.value = 440 * Math.pow(2, (n - 69) / 12); g.gain.value = 0; g.gain.setValueAtTime(0.5, t); o.connect(g); g.connect(H.dest); o.start(t); H.voices[n] = { o, g }; }
      else if ((st & 0xf0) === 0x80 || ((st & 0xf0) === 0x90 && v === 0)) { const x = H.voices[n]; if (x) { x.g.gain.setValueAtTime(0, t + 0.02); x.o.stop(t + 0.05); delete H.voices[n]; } }
    } };
  navigator.requestMIDIAccess = async () => ({ inputs: new Map(), outputs: new Map([[out.id, out]]), onstatechange: null, sysexEnabled: false });
  navigator.mediaDevices.getUserMedia = async (c) => { ensure(); H.constraints = c; return H.dest.stream; };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'cable-out', label: 'CABLE Output (VB-Audio Virtual Cable)', groupId: 'x' }, { kind: 'audioinput', deviceId: 'default', label: 'Micrófono', groupId: 'y' }];
};
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(FAKE_HOST);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (await p.$('input[name=name]')) await p.fill('input[name=name]', 'Joás').catch(() => {});
  await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(800);
  // utilidades en la página: grabar el instrumento y medir frecuencia / inicio
  await p.evaluate(() => {
    window.__rec = async (fn, tail = 400) => {
      const I = SonoraInstrument, S = Sonora.S, t = S.tracks[0]; I.state.dest = t.id; I.route();
      const before = new Set(Object.keys(S.buffers)); await I.toggleRec(); const t0 = Sonora.ctx.currentTime;
      const info = await fn(t0); await new Promise((r) => setTimeout(r, tail)); I.toggleRec(); Sonora.pause();
      const id = Object.keys(S.buffers).find((k) => !before.has(k) && S.buffers[k].cat === 'Grabaciones'); return { buf: S.buffers[id]?.buffer, info, t0, recT0: null };
    };
    // frecuencia por autocorrelación (robusta frente a ruido y colas de otras notas)
    window.__freq = (buf, from, secs = 0.3) => { const d = buf.getChannelData(0), sr = buf.sampleRate, a = Math.floor(from * sr), n = Math.min(Math.floor(secs * sr), d.length - a - Math.ceil(sr / 40)); const ac = (lag) => { let s = 0; for (let i = 0; i < n; i++) s += d[a + i] * d[a + i + lag]; return s; }; const lo = Math.floor(sr / 1500), hi = Math.ceil(sr / 45); let best = lo, bv = -Infinity; const vals = []; for (let L = lo; L <= hi; L++) { const v = ac(L); vals[L] = v; } let st = lo; while (st < hi && vals[st] > 0) st++; const max = Math.max(...vals.slice(st)); for (let L = st; L <= hi; L++) if (vals[L] > 0.9 * max && vals[L] >= (vals[L - 1] ?? -Infinity) && vals[L] >= (vals[L + 1] ?? -Infinity)) { best = L; break; } const y0 = vals[best - 1], y1 = vals[best], y2 = vals[best + 1], dl = (y0 - y2) / (2 * (y0 - 2 * y1 + y2)) || 0; void bv; return sr / (best + dl); };
    window.__onset = (buf, thr = 0.02) => { const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > thr) return i / buf.sampleRate; return -1; };
    window.__rms = (buf, from, secs) => { const d = buf.getChannelData(0), sr = buf.sampleRate, a = Math.floor(from * sr), n = Math.floor(secs * sr); let s = 0; for (let i = a; i < Math.min(d.length, a + n); i++) s += d[i] * d[i]; return Math.sqrt(s / n); };
  });
  const tone = (m) => 440 * Math.pow(2, (m - 69) / 12);

  console.log('— Plugin externo (Kontakt / Komplete / Spitfire) por MIDI + cable de audio');
  await p.click('#views button[data-view=instrument]'); await p.waitForTimeout(400);
  const opts = await p.evaluate(() => [...document.querySelectorAll('.preset-select option')].map((o) => o.textContent));
  ok('Instrumento ofrece «Plugin externo: Kontakt, Komplete, Spitfire» y «Librería SFZ · SF2 · Decent Sampler»', opts.some((o) => /Plugin externo: Kontakt, Komplete, Spitfire/.test(o)) && opts.some((o) => /Librería SFZ · SF2 · Decent Sampler/.test(o)), opts.filter((o) => /🔌/.test(o)));
  await p.selectOption('.preset-select', 'i:external'); await p.waitForTimeout(800);
  await p.selectOption('.ext-panel select[aria-label="Entrada de audio"]', 'cable-out'); await p.waitForTimeout(800);
  const st1 = await p.evaluate(() => ({ midi: document.querySelector('.ext-panel select[aria-label="Salida MIDI"]').selectedOptions[0]?.textContent, state: document.querySelector('.ext-state')?.textContent, c: window.__fakeHost.constraints?.audio }));
  ok('elige sola la única salida MIDI («Soli (loopMIDI)») y abre el cable sin cancelación de eco ni control de ganancia', st1.midi === 'Soli (loopMIDI)' && /Conectado · Soli \(loopMIDI\) → canal 1/.test(st1.state) && st1.c.echoCancellation === false && st1.c.autoGainControl === false, st1);
  await p.screenshot({ path: path.join(OUT, 'v013_plugin_externo.png') });
  await p.click('.ext-panel button:has-text("Medir latencia")');
  await p.waitForFunction(() => /latencia \d+ ms/.test(document.querySelector('.ext-state')?.textContent || ''), null, { timeout: 15000 });
  const lat = await p.evaluate(() => SonoraExt.ext.latency);
  ok('mide la latencia de ida y vuelta (80 ms simulados + el camino de audio)', lat >= 70 && lat <= 250, lat + ' ms');
  const ext = await p.evaluate(async () => {
    window.__fakeHost.sent.length = 0;
    const r = await window.__rec(async (t0) => { await new Promise((x) => setTimeout(x, 300)); const at = Sonora.ctx.currentTime; SonoraInstrument.noteOn(69, 0.8); await new Promise((x) => setTimeout(x, 600)); SonoraInstrument.noteOff(69); SonoraInstrument.setSustain(true); SonoraInstrument.setSustain(false); SonoraInstrument.setBend(0.5); SonoraInstrument.setBend(0); return at - t0; }, 500);
    return { expect: r.info, onset: window.__onset(r.buf, 0.05), freq: window.__freq(r.buf, window.__onset(r.buf, 0.05) + 0.1, 0.3), sent: window.__fakeHost.sent.map((x) => x.join(',')) };
  });
  ok('las notas del teclado llegan al plugin por MIDI (nota, sustain CC64, pitch bend)', ext.sent.includes('144,69,102') && ext.sent.includes('128,69,0') && ext.sent.includes('176,64,127') && ext.sent.includes('176,64,0') && ext.sent.some((s) => /^224,/.test(s)), ext.sent);
  ok('su sonido vuelve a la pista de Soli y se graba (La4 = 440 Hz)', Math.abs(ext.freq - 440) < 6, Math.round(ext.freq) + ' Hz');
  ok('la toma queda en su lugar: se descontó la latencia (error < 25 ms)', ext.onset > 0 && Math.abs(ext.onset - ext.expect) < 0.025, { esperado: +ext.expect.toFixed(3), obtenido: +ext.onset.toFixed(3) });
  await p.click('.ext-panel button:has-text("Cómo conectarlo")'); await p.waitForSelector('.guide');
  const guide = await p.evaluate(() => ({ steps: [...document.querySelectorAll('.guide-steps > li > b')].map((x) => x.textContent), txt: document.querySelector('.guide').textContent, btn: [...document.querySelectorAll('.guide .modal-actions button')].map((x) => x.textContent) }));
  ok('guía paso a paso (cable MIDI, cable de audio, Kontakt / Komplete Kontrol / Spitfire, conexión, Soli, listo)', guide.steps.length === 6 && /Kontakt/.test(guide.txt) && /Komplete Kontrol/.test(guide.txt) && /Spitfire/.test(guide.txt) && guide.btn.join() === 'Entendido', guide.steps);
  await p.screenshot({ path: path.join(OUT, 'v013_guia_plugins.png') });
  await p.click('.guide .modal-actions button');

  console.log('— Librerías SFZ, Decent Sampler y SF2');
  await p.selectOption('.preset-select', 'i:library'); await p.waitForTimeout(500);
  const libTest = async (input, files, notes) => {
    const name = path.basename(files).replace(/\.\w+$/, '').replace(' DS', '');
    await p.setInputFiles(`.ext-panel input${input}`, files);
    await p.waitForFunction((n) => { const t = document.querySelector('.ext-state')?.textContent || ''; return t.includes('muestras ·') && (t.startsWith(n) || t.startsWith('Cuerdas')); }, name, { timeout: 20000 });
    await p.waitForTimeout(200);
    const state = await p.evaluate(() => document.querySelector('.ext-state').textContent);
    const r = await p.evaluate(async (notes) => {
      const out = [];
      for (const [n, hold] of notes) { const r = await window.__rec(async () => { await new Promise((x) => setTimeout(x, 150)); SonoraInstrument.noteOn(n, 0.9); await new Promise((x) => setTimeout(x, hold)); SonoraInstrument.noteOff(n); }, 200); const on = window.__onset(r.buf, 0.01); out.push({ n, f: window.__freq(r.buf, on + 0.15, 0.3), late: hold > 1800 ? window.__rms(r.buf, on + hold / 1000 - 0.4, 0.2) : null }); }
      return out;
    }, notes);
    return { state, r };
  };
  const sfz = await libTest('[webkitdirectory]', path.join(LIBS, 'Mi piano'), [[48, 500], [60, 500], [72, 2600]]);
  ok('SFZ: abre la carpeta, lee <control> default_path, grupos y regiones', /Mi piano · 2 muestras · Do0 – Sol9/.test(sfz.state), sfz.state);
  ok('SFZ: cada tecla suena afinada (Do3 130,8 · Do4 261,6 · Do5 523,3 Hz)', Math.abs(sfz.r[0].f - tone(48)) < 3 && Math.abs(sfz.r[1].f - tone(60)) < 4 && Math.abs(sfz.r[2].f - tone(72)) < 6, sfz.r.map((x) => Math.round(x.f)));
  ok('SFZ: el lazo del WAV mantiene la nota más allá de la muestra (1,5 s) mientras se sostiene', sfz.r[2].late > 0.02, sfz.r[2].late);
  const ds = await libTest('[webkitdirectory]', path.join(LIBS, 'Cuerdas DS'), [[69, 500], [57, 500]]);
  ok('Decent Sampler: lee el .dspreset (título, grupos, volumen en dB)', /Cuerdas · 1 muestras/.test(ds.state), ds.state);
  ok('Decent Sampler: afinado (La4 440 · La3 220 Hz)', Math.abs(ds.r[0].f - 440) < 6 && Math.abs(ds.r[1].f - 220) < 4, ds.r.map((x) => Math.round(x.f)));
  const sf2 = await libTest(':not([webkitdirectory])', path.join(LIBS, 'Prueba.sf2'), [[72, 500], [40, 500], [60, 2200]]);
  ok('SF2: lee presets, instrumentos y zonas (rango de teclas, raíz, atenuación, lazo)', /^Prueba · Piano GM · 2 muestras · Do-1 – Sol9$/.test(sf2.state) && !!(await p.waitForSelector('.ext-panel select[aria-label="Preset"]', { timeout: 4000 }).catch(() => null)), sf2.state);
  ok('SF2: afinado por zona (Do5 523 Hz desde la muestra aguda · Mi2 82 Hz desde la grave)', Math.abs(sf2.r[0].f - tone(72)) < 6 && Math.abs(sf2.r[1].f - tone(40)) < 3, sf2.r.map((x) => Math.round(x.f)));
  ok('SF2: el lazo de la muestra sostiene la nota (más de 1 s)', sf2.r[2].late > 0.02, sf2.r[2].late);
  await p.waitForTimeout(400);
  const saved = await p.evaluate(async () => (await SonoraExt.libsIndex()).map((x) => x.name + ':' + x.kind));
  ok('las tres librerías quedan guardadas en el navegador', saved.length === 3 && saved.includes('Mi piano:sfz') && saved.includes('Cuerdas:ds') && saved.includes('Prueba:sf2'), saved);
  await p.evaluate(() => SonoraInstrument.render()); await p.waitForTimeout(300);
  await p.click('.ext-lib:has-text("Mi piano") button:has-text("Usar")');
  await p.waitForFunction(() => /^Mi piano ·/.test(document.querySelector('.ext-state')?.textContent || ''), null, { timeout: 15000 });
  ok('«Usar» vuelve a cargar una librería guardada sin elegir archivos', true);
  await p.screenshot({ path: path.join(OUT, 'v013_librerias.png') });
  await p.click('#views button[data-view=arrange]'); await p.waitForTimeout(200);
  await p.click('#tb-more').catch(() => {}); await p.evaluate(() => document.querySelector('#tb-menu')?.remove());
  await p.evaluate(() => SonoraPluginUI.openManager()); await p.waitForTimeout(200);
  ok('Plugins explica las dos vías y abre la guía de Kontakt, Komplete y Spitfire', await p.evaluate(() => /Native Instruments, Spitfire Audio/.test(document.querySelector('.modal:not(.hidden)').textContent) && [...document.querySelectorAll('.modal button')].some((x) => /Cómo usar Kontakt, Komplete y Spitfire/.test(x.textContent))));
  await p.evaluate(() => document.querySelectorAll('.modal:not(#help)').forEach((m) => m.remove()));

  console.log('— Al terminar: «Listo»');
  await p.click('#views button[data-view=stems]'); await p.waitForTimeout(300);
  await p.click('#view-stems button:has-text("Convertir MP3 a WAV")'); await p.waitForSelector('#convert-modal');
  await p.setInputFiles('#convert-modal input[webkitdirectory]', IN);
  const [zd] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#convert-modal .btn.primary')]); await zd.path();
  await p.waitForSelector('#convert-modal .done-banner');
  const fin = await p.evaluate(() => ({ title: document.querySelector('#convert-modal .done-banner b').textContent, detail: document.querySelector('#convert-modal .done-banner p').textContent, btns: [...document.querySelectorAll('#convert-modal .modal-actions button')].map((x) => x.textContent), focus: document.activeElement.textContent }));
  await p.screenshot({ path: path.join(OUT, 'v013_convertir_listo.png') });
  ok('el conversor termina en «✓ Listo: 3 archivos convertidos a WAV» con «Listo» (y «Convertir otros» aparte, no como principal)', /✓ Listo: 3 archivos convertidos a WAV/.test(fin.title) && fin.btns.join('|') === 'Convertir otros|Listo' && fin.focus === 'Listo' && /ZIP/.test(fin.detail) && /no se pudo leer/.test(fin.detail), fin);
  await p.click('#convert-modal .modal-actions button:has-text("Listo")');
  ok('«Listo» cierra la ventana', !(await p.$('#convert-modal')));
  await p.click('#views button[data-view=master]'); await p.waitForTimeout(300);
  const [md] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#btn-export2')]); await md.path();
  await p.waitForFunction(() => document.querySelector('#btn-export2').classList.contains('is-done'), null, { timeout: 10000 });
  const exp = await p.evaluate(() => ({ btn: document.querySelector('#btn-export2').textContent, toast: document.querySelector('#toast').textContent, ok: document.querySelector('#toast').classList.contains('ok') }));
  ok('Exportar la mezcla: «Exportando la mezcla…» → «✓ Mezcla exportada · WAV … · 24 bits» y aviso verde', /^✓ Mezcla exportada · WAV .* 24 bits/.test(exp.btn) && exp.ok && /^✓/.test(exp.toast), exp);
  await p.waitForTimeout(2500);
  ok('y el botón vuelve a su texto', await p.evaluate(() => /Exportar mezcla máster/.test(document.querySelector('#btn-export2').textContent)));

  console.log('— Pads de Live: adoración');
  const pads = await p.evaluate(async () => {
    const K = SonoraKeyPads, out = {};
    for (const id of Object.keys(K.SOUNDS)) {
      const t = performance.now(), buf = await K.renderPad(K.SOUNDS[id], 50), ms = performance.now() - t;
      const L = buf.getChannelData(0), R = buf.getChannelData(1), sr = buf.sampleRate;
      let s = 0, pk = 0, lr = 0, l2 = 0, r2 = 0; for (let i = 0; i < L.length; i++) { s += L[i] * L[i] + R[i] * R[i]; pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); lr += L[i] * R[i]; l2 += L[i] * L[i]; r2 += R[i] * R[i]; }
      const rms = Math.sqrt(s / (2 * L.length));
      // energía por encima de 5 kHz (diferencia de primer orden como filtro paso-alto aproximado)
      const win = []; for (let w = 0; w + sr < L.length; w += sr) { let e = 0; for (let i = w; i < w + sr; i++) e += L[i] * L[i]; win.push(Math.sqrt(e / sr)); }
      const mean = win.reduce((a, b) => a + b, 0) / win.length, sd = Math.sqrt(win.reduce((a, b) => a + (b - mean) ** 2, 0) / win.length);
      const seam = Math.max(Math.abs(L[L.length - 1] - L[0]), Math.abs(R[R.length - 1] - R[0]));
      let hf = 0, tot = 0; for (let i = 1; i < L.length; i += 3) { const d = L[i] - L[i - 1]; hf += d * d; tot += L[i] * L[i]; }
      out[id] = { name: K.SOUNDS[id].name, dur: +buf.duration.toFixed(1), rmsDb: +(20 * Math.log10(rms)).toFixed(1), peakDb: +(20 * Math.log10(pk)).toFixed(1), corr: +(lr / Math.sqrt(l2 * r2)).toFixed(2), move: +(sd / mean * 100).toFixed(1), seam: +seam.toFixed(4), bright: +(hf / tot).toFixed(4), ms: Math.round(ms) };
    }
    return out;
  });
  console.log('    ' + Object.values(pads).map((x) => `${x.name}: ${x.dur} s · ${x.rmsDb} dB RMS · pico ${x.peakDb} · estéreo ${x.corr} · se mueve ${x.move} % · brillo ${x.bright} · ${x.ms} ms`).join('\n    '));
  const P = Object.values(pads);
  ok('7 timbres de adoración renderizados como bucles de 20 s', P.length === 7 && P.every((x) => x.dur === 20), P.map((x) => x.name));
  ok('nivel parejo (−18 dB RMS ±1,5) y sin saturar (picos ≤ −3 dBFS)', P.every((x) => Math.abs(x.rmsDb + 18) <= 1.5 && x.peakDb <= -2.9));
  ok('anchos y envolventes: correlación L/R < 0,9 (no mono como un sintetizador)', P.every((x) => x.corr < 0.9), P.map((x) => x.corr));
  ok('vivos: el volumen respira (variación entre 2 % y 30 % por segundo, sin trémolo)', P.every((x) => x.move >= 2 && x.move <= 30), P.map((x) => x.move));
  ok('bucle sin clic en la unión', P.every((x) => x.seam < 0.02), P.map((x) => x.seam));
  ok('cálidos, no chillones: poca energía aguda (filtrados, sin «zumbido» de sierra)', P.every((x) => x.bright < 0.02), P.map((x) => x.bright));
  await p.click('#views button[data-view=live]'); await p.waitForTimeout(800);
  const live = await p.evaluate(async () => {
    const K = SonoraKeyPads; K.cfg().sound = 'adoracion'; K.play(7, { toggle: false });
    const prep = K.state.preparing; await new Promise((r) => setTimeout(r, 6000));
    return { prep, playing: K.state.voice?.nodes.length > 0, key: K.state.key, opts: [...document.querySelectorAll('.kp-sound optgroup')].map((g) => g.label + ': ' + [...g.querySelectorAll('option')].map((o) => o.textContent).join(', ')) };
  });
  ok('Live: los timbres son de adoración (Adoración, Shimmer, Aire, Cuerdas suaves, Profundo, Órgano, Teclas ambiente)', live.opts.some((o) => /^Timbres de adoración: Adoración \(cálido\), Shimmer \(celestial\), Aire \(etéreo\), Cuerdas suaves, Profundo \(oscuro\), Órgano suave, Teclas ambiente/.test(o)), live.opts);
  ok('Live: el pad en Sol suena (afinado desde la raíz preparada más cercana)', live.playing && live.key === 7, live);
  await p.evaluate(() => document.querySelector('.keypads')?.scrollIntoView()); await p.screenshot({ path: path.join(OUT, 'v013_live_pads.png') });
  await p.evaluate(() => SonoraKeyPads.stop());
  const old = await p.evaluate(() => { const c = SonoraKeyPads.cfg(); c.sound = 'calido'; return SonoraKeyPads.cfg().sound; });
  ok('proyectos anteriores: el timbre «Cálido» pasa a «Adoración»', old === 'adoracion', old);

  console.log('— Diseño: sonido real (Freesound) y con IA');
  await p.evaluate(() => SonoraCollab.api('/api/freesound/key', { method: 'POST', body: JSON.stringify({ key: 'fs-test-key-1234567890abcdef' }) }));
  await p.evaluate(() => SonoraCollab.api('/api/soundai/key', { method: 'POST', body: JSON.stringify({ key: 'sk_test_eleven_1234567890abcdef' }) }));
  await p.evaluate(() => { SonoraReal.state.status = null; window.SonoraSoundAI.state.status = null; });
  await p.click('#views button[data-view=design]'); await p.waitForTimeout(400);
  await p.click('.gen-item:has-text("Pasos")'); await p.waitForTimeout(1500);
  const q = await p.evaluate(() => ({ q: document.querySelector('.real-col input[aria-label="Buscar en Freesound"]')?.value, prompt: document.querySelector('.real-col textarea')?.value, order: [...document.querySelector('.gen-main').children].map((x) => x.className.split(' ')[0] || x.tagName) }));
  ok('cada generador arma su búsqueda real y su descripción para la IA desde las perillas', q.q === 'footsteps stone walking' && /Walking footsteps on stone/.test(q.prompt), q);
  ok('lo real va primero; lo sintético queda como opción plegada', q.order.indexOf('real-box') < q.order.indexOf('synth-box'), q.order);
  await p.click('.real-col button:has-text("Buscar")');
  await p.waitForSelector('.real-row');
  const res = await p.evaluate(() => [...document.querySelectorAll('.real-row')].map((r) => r.querySelector('.real-meta').textContent));
  const fslog = fs.readFileSync(FSLOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  ok('busca en Freesound por el servidor (la clave no llega al navegador) y solo licencias libres', res.length === 2 && /CC0/.test(res[0]) && /CC BY/.test(res[1]) && fslog.some((x) => x.q === 'footsteps stone walking' && /Creative Commons 0/.test(x.filter) && x.token === 'fs-test-key-1234567890abcdef') && !(await p.evaluate(() => document.documentElement.outerHTML.includes('fs-test-key'))), res);
  await p.click('.real-row >> nth=0 >> button:has-text("Usar")');
  await p.waitForFunction(() => /Grabación real/.test(document.querySelector('.gen-status')?.textContent || ''), null, { timeout: 15000 });
  const used = await p.evaluate(() => ({ status: document.querySelector('.gen-status').textContent, assign: !document.querySelector('.gen-actions .btn.primary')?.disabled }));
  ok('«Usar» trae la grabación real a Diseño con su crédito (nombre, autor, licencia)', /Grabación real: «Footsteps on stone floor\.wav» por foley_ana \(freesound\.org\/s\/101\) · CC0/.test(used.status) && used.assign, used);
  await p.click('.gen-actions button:has-text("Guardar en biblioteca")');
  await p.waitForFunction(() => [...document.querySelectorAll('.gen-actions button')].some((x) => /✓ Guardado/.test(x.textContent)));
  const cred = await p.evaluate(() => ({ credits: SonoraReal.credits(), plan: Sonora.S.production?.credits }));
  ok('«Guardar» muestra «✓ Guardado» y el crédito queda en el plan de la obra', cred.credits.length === 1 && /foley_ana/.test(cred.plan?.[0] || ''), cred);
  await p.screenshot({ path: path.join(OUT, 'v013_diseno_real.png') });
  await p.click('.real-col button:has-text("Crear con IA")');
  await p.waitForFunction(() => /Creado con IA/.test(document.querySelector('.gen-status')?.textContent || ''), null, { timeout: 20000 });
  const ellog = fs.readFileSync(ELLOG, 'utf8');
  ok('«Crear con IA» genera una versión realista con la descripción armada desde las perillas', /Walking footsteps on stone/.test(ellog), ellog.slice(-200));

  console.log(errs.join('\n') || 'NO ERRORS'); ok('cero errores en consola', errs.length === 0, errs);
  console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
