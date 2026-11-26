'use strict';
/* =========================================================================
 * SOLI — Aplicación
 * ========================================================================= */
(() => {
  const ctx = Engine.ctx;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dbToGain = Engine.dbToGain;
  const gainToDb = (g) => 20 * Math.log10(Math.max(g, 1e-7));
  const DPR = () => window.devicePixelRatio || 1;
  function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null) e.append(kid.nodeType ? kid : document.createTextNode(kid));
    return e;
  }
  const fmtDb = (v) => (v <= -60 ? '-∞' : (v > 0 ? '+' : '') + v.toFixed(1));
  const fmtHz = (v) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : Math.round(v) + '');
  const fmtPct = (v) => Math.round(v * 100) + '%';
  const fmtSec = (s) => s.toFixed(s < 10 ? 2 : 1) + 's';

  // color de acento de la interfaz para los dibujos en canvas (k aclara, a = opacidad)
  const accentRgba = (a = 1, k = 1) => { const h = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#19b89a').trim().replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16) || 0x19b89a; const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
  const COLORS = ['#8b6cff', '#00d9b0', '#ff4d7d', '#ffb020', '#3aa0ff', '#9fe05a', '#ff7a45', '#d05cff', '#4de0ff'];
  const HEADER_W = 220;
  let uid = 1;
  const nid = (p) => p + Date.now().toString(36).slice(-5) + (uid++).toString(36) + Math.random().toString(36).slice(2, 6);

  /* =================== ESTADO =================== */
  const S = {
    bpm: 100, sig: 4, ppb: 36, snap: 1, quant: 1, view: 'arrange', scenes: 8,
    tracks: [], buffers: {},
    selTrack: null, selClip: null,
    playing: false, startCtx: 0, startBeat: 0, posBeat: 0, srcs: [],
    loop: { on: false, start: 0, end: 16 }, metronome: false, nextClick: 0,
    recording: false, recorder: null, recStart: 0, recTrack: null,
    ed: { s0: 0, s1: 0, preview: null },
    master: null,
  };
  /* Puntos de extensión para módulos (producción, colaboración). */
  const Hooks = { bufferAdded() {}, canEdit() { return true; }, canCreate() { return true; }, transport() {}, changed() {}, presenceFor: null, trackApplied() {}, offlineChannel() {}, restored() {} };
  const Views = {};
  S.production = null;
  S.libBpms = new Set();
  const MASTER_DEFAULT = { eqLow: 0, eqMid: 0, eqHigh: 0, sat: 0, compThresh: -12, compRatio: 1.5, compAttack: 0.02, compRelease: 0.25, width: 1, ceiling: -1, outDb: 0 };
  const PRESETS = {
    flat: { ...MASTER_DEFAULT, compRatio: 1, ceiling: -0.3 },
    cinema: { eqLow: 2, eqMid: -1, eqHigh: 2, sat: 0.15, compThresh: -18, compRatio: 2.5, compAttack: 0.03, compRelease: 0.3, width: 1.3, ceiling: -1, outDb: 1.5 },
    trailer: { eqLow: 3, eqMid: 0, eqHigh: 3, sat: 0.35, compThresh: -24, compRatio: 4, compAttack: 0.01, compRelease: 0.15, width: 1.2, ceiling: -0.5, outDb: 4 },
    stream: { eqLow: 1, eqMid: 0, eqHigh: 1, sat: 0.1, compThresh: -14, compRatio: 3, compAttack: 0.02, compRelease: 0.2, width: 1.1, ceiling: -1, outDb: 2.5 },
    warm: { eqLow: 3, eqMid: 1, eqHigh: -2.5, sat: 0.4, compThresh: -20, compRatio: 3, compAttack: 0.04, compRelease: 0.35, width: 0.9, ceiling: -1, outDb: 1 },
    ambient: { eqLow: 0, eqMid: -2, eqHigh: 2.5, sat: 0.05, compThresh: -16, compRatio: 2, compAttack: 0.05, compRelease: 0.5, width: 1.6, ceiling: -1, outDb: 1 },
  };
  S.master = { ...MASTER_DEFAULT };

  const impulse = Engine.makeImpulse(ctx, 3.2, 2.6);
  const master = Engine.buildMaster(ctx, ctx.destination);
  master.apply(S.master);
  const channels = new Map();
  /* Categorías de sonido (roles de pista). Cada una tiene su bus → máster. */
  const ROLES = [
    { id: 'score', name: 'Score · Leitmotiv', code: 'SC', color: '#8b6cff' },
    { id: 'soundtrack', name: 'Soundtrack · Cortinilla', code: 'ST', color: '#6c8cff' },
    { id: 'amb', name: 'Ambiente · Fondo', code: 'AMB', color: '#34d399' },
    { id: 'foley', name: 'Foley', code: 'FOL', color: '#f59e0b' },
    { id: 'walla', name: 'Walla · Multitud', code: 'WAL', color: '#fb923c' },
    { id: 'voz', name: 'Voz · Narración', code: 'VOZ', color: '#f472b6' },
    { id: 'sfx', name: 'SFX · Diseño sonoro', code: 'SFX', color: '#f43f5e' },
  ];
  const roleOf = (id) => ROLES.find((r) => r.id === id) || ROLES[0];
  S.buses = Object.fromEntries(ROLES.map((r) => [r.id, { volDb: 0, mute: false }]));
  const buses = {};
  function buildBus(c, dest) {
    const b = { input: c.createGain(), analyser: c.createAnalyser() };
    b.analyser.fftSize = 2048; b.input.connect(dest); b.input.connect(b.analyser);
    return b;
  }
  ROLES.forEach((r) => { buses[r.id] = buildBus(ctx, master.input); });
  const applyBus = (id) => { const p = S.buses[id]; buses[id].input.gain.setTargetAtTime(p.mute ? 0 : dbToGain(p.volDb), ctx.currentTime, 0.02); };
  const applyBuses = () => ROLES.forEach((r) => applyBus(r.id));

  const spb = () => 60 / S.bpm;
  const snapBeat = (b) => {
    const q = S.snap === 'bar' ? S.sig : S.snap;
    return q ? Math.round(b / q) * q : b;
  };

  /* =================== BUFFERS / ONDAS =================== */
  function computePeaks(buf) {
    const rate = 300, n = Math.max(1, Math.ceil(buf.duration * rate));
    const mins = new Float32Array(n), maxs = new Float32Array(n);
    const chs = []; for (let i = 0; i < buf.numberOfChannels; i++) chs.push(buf.getChannelData(i));
    const spp = buf.sampleRate / rate;
    for (let i = 0; i < n; i++) {
      let mn = 0, mx = 0;
      const s0 = Math.floor(i * spp), s1 = Math.min(buf.length, Math.floor((i + 1) * spp));
      for (const d of chs) for (let s = s0; s < s1; s++) { const v = d[s]; if (v < mn) mn = v; if (v > mx) mx = v; }
      mins[i] = mn; maxs[i] = mx;
    }
    return { rate, mins, maxs };
  }
  function addBuffer(name, buffer, cat = 'Importados', hidden = false, forcedId = null) {
    const id = forcedId || nid('u-');
    S.buffers[id] = { id, name, buffer, cat, hidden, peaks: computePeaks(buffer) };
    if (!forcedId || !id.startsWith('lib:')) Hooks.bufferAdded(id);
    return id;
  }
  function drawWave(cv, b, offset, dur, color, h0 = 0, h1 = cv.height) {
    const g = cv.getContext('2d');
    const w = cv.width, h = h1 - h0, mid = h0 + h / 2, p = b.peaks;
    g.fillStyle = color;
    for (let x = 0; x < w; x++) {
      const t0 = offset + (x / w) * dur, t1 = offset + ((x + 1) / w) * dur;
      const i0 = Math.floor(t0 * p.rate), i1 = Math.max(i0 + 1, Math.ceil(t1 * p.rate));
      let mn = 0, mx = 0;
      for (let i = Math.max(0, i0); i < i1 && i < p.mins.length; i++) { if (p.mins[i] < mn) mn = p.mins[i]; if (p.maxs[i] > mx) mx = p.maxs[i]; }
      const y = mid - mx * (h / 2) * 0.95;
      g.fillRect(x, y, 1, Math.max(1, (mx - mn) * (h / 2) * 0.95));
    }
  }

  /* =================== PISTAS =================== */
  const defaultFx = () => ({ eqLow: 0, eqMid: 0, eqHigh: 0, filterType: 'off', filterFreq: 8000, filterQ: 1, drive: 0, compThresh: 0, compRatio: 1, delayBeats: 0.75, delayFb: 0.35, delayMix: 0, reverbMix: 0 });
  function createTrack(name, opts = {}) {
    const t = {
      id: nid('t'), name, color: opts.color || COLORS[S.tracks.length % COLORS.length],
      volDb: opts.volDb ?? -3, pan: opts.pan ?? 0, mute: false, solo: false, arm: false, role: opts.role || 'score',
      fx: Object.assign(defaultFx(), opts.fx || {}), clips: [], slots: Array(S.scenes).fill(null), session: null,
    };
    S.tracks.push(t); attachChannel(t); applyTrack(t);
    return t;
  }
  function attachChannel(t) {
    if (!channels.has(t.id)) { const c = Engine.buildChannel(ctx, buses[t.role || 'score'].input, impulse); c.role = t.role || 'score'; channels.set(t.id, c); }
    const c = channels.get(t.id);
    if (c.role !== (t.role || 'score')) { c.pan.disconnect(); c.pan.connect(buses[t.role].input); c.pan.connect(c.analyser); c.role = t.role; }
  }
  const canEdit = (t) => Hooks.canEdit(t);
  const ch = (t) => channels.get(t.id);
  const getTrack = (id) => S.tracks.find((t) => t.id === id);
  const selTrack = () => getTrack(S.selTrack);
  function findClip(id) {
    for (const t of S.tracks) { const c = t.clips.find((x) => x.id === id); if (c) return { t, c }; }
    return null;
  }
  const selClip = () => (S.selClip ? findClip(S.selClip) : null);
  function effGain(t) {
    const anySolo = S.tracks.some((x) => x.solo);
    return t.mute || (anySolo && !t.solo) ? 0 : dbToGain(t.volDb);
  }
  const applyTrack = (t) => { ch(t).apply(t.fx, effGain(t), t.pan, S.bpm); Hooks.trackApplied(t, ch(t)); };
  const applyAll = () => S.tracks.forEach(applyTrack);
  function makeClip(bufferId, start, extra = {}) {
    const b = S.buffers[bufferId];
    return { id: nid('c'), bufferId, name: b.name, start, offset: 0, duration: b.buffer.duration, gainDb: 0, fadeIn: 0, fadeOut: 0, ...extra };
  }

  /* =================== HISTORIAL =================== */
  const hist = { undo: [], redo: [] };
  function snapshot() {
    return JSON.stringify({
      tracks: S.tracks.map(serializeTrack),
      master: S.master, buses: S.buses, production: S.production, live: S.live, pads: S.pads, sampler: S.sampler, funcion: S.funcion,
    });
  }
  function serializeTrack(t) {
    return { id: t.id, createdBy: t.createdBy, name: t.name, color: t.color, role: t.role, volDb: t.volDb, pan: t.pan, mute: t.mute, solo: t.solo, fx: t.fx, plugins: t.plugins || [], clips: t.clips, slots: t.slots };
  }
  function commit() { hist.undo.push(snapshot()); if (hist.undo.length > 150) hist.undo.shift(); hist.redo = []; }
  function restore(snap) {
    const data = JSON.parse(snap);
    stopAllSession(0);
    const ids = new Set(data.tracks.map((d) => d.id));
    for (const t of S.tracks) if (!ids.has(t.id)) { ch(t).disconnect(); channels.delete(t.id); }
    S.tracks = data.tracks.map((d) => ({ ...d, arm: false, session: null }));
    S.tracks.forEach((t) => { attachChannel(t); applyTrack(t); });
    S.master = data.master; master.apply(S.master);
    if (data.buses) { S.buses = data.buses; applyBuses(); }
    if (data.production) S.production = data.production;
    ['live', 'pads', 'sampler', 'funcion'].forEach((k) => { if (data[k]) S[k] = data[k]; });
    Hooks.restored();
    if (S.selTrack && !getTrack(S.selTrack)) S.selTrack = S.tracks[0]?.id || null;
    if (S.selClip && !findClip(S.selClip)) S.selClip = null;
    if (S.playing) restartPlayback();
    renderAll();
  }
  function undo() { if (!hist.undo.length) return toast('Nada que deshacer'); hist.redo.push(snapshot()); restore(hist.undo.pop()); toast('Deshecho'); }
  function redo() { if (!hist.redo.length) return toast('Nada que rehacer'); hist.undo.push(snapshot()); restore(hist.redo.pop()); toast('Rehecho'); }

  /* =================== TRANSPORTE =================== */
  function curBeat() {
    if (!S.playing) return S.posBeat;
    return Math.max(S.startBeat, S.startBeat + (ctx.currentTime - S.startCtx) / spb());
  }
  function scheduleClip(c, dest, clip, buffer, ctxStart, fromSec, spbv) {
    const cs = clip.start * spbv, ce = cs + clip.duration;
    if (ce <= fromSec + 0.001) return null;
    const src = c.createBufferSource(); src.buffer = buffer;
    const g = c.createGain(); src.connect(g);
    // capas de efectos del clip (no destructivas): clip → capas → pista
    const chain = Hooks.clipChain ? Hooks.clipChain(c, clip) : null;
    if (chain) { g.connect(chain.input); chain.output.connect(dest); } else g.connect(dest);
    let when, l0;
    if (cs >= fromSec) { when = ctxStart + (cs - fromSec); l0 = 0; } else { when = ctxStart; l0 = fromSec - cs; }
    const dur = clip.duration - l0, gain = dbToGain(clip.gainDb || 0);
    const fi = clip.fadeIn || 0, fo = clip.fadeOut || 0, P = g.gain;
    if (fi > 0 && l0 < fi) { P.setValueAtTime(gain * (l0 / fi), when); P.linearRampToValueAtTime(gain, when + (fi - l0)); }
    else P.setValueAtTime(gain, when);
    if (fo > 0) {
      const fos = clip.duration - fo;
      if (l0 < fos) P.setValueAtTime(gain, when + (fos - l0));
      P.linearRampToValueAtTime(0, when + dur);
    }
    if (clip.loop) {
      // bucle: repite desde el punto de inicio del clip hasta el final del audio
      const ll = Math.max(0.01, buffer.duration - clip.offset);
      src.loop = true; src.loopStart = clip.offset; src.loopEnd = buffer.duration;
      src.start(when, clip.offset + (l0 % ll), dur);
    } else src.start(when, clip.offset + l0, dur);
    return { src, g, chain };
  }
  function startClips() {
    const from = S.startBeat * spb();
    for (const t of S.tracks) for (const clip of t.clips) {
      const b = S.buffers[clip.bufferId]; if (!b) continue;
      const s = scheduleClip(ctx, ch(t).input, clip, b.buffer, S.startCtx, from, spb());
      if (s) S.srcs.push(s);
    }
  }
  function stopClips() {
    for (const s of S.srcs) { try { s.src.stop(); } catch (e) { /* */ } s.g.disconnect(); try { s.chain?.output.disconnect(); } catch (e) { /* */ } }
    S.srcs = [];
  }
  function play() {
    if (S.playing) return;
    ctx.resume();
    S.playing = true; S.startCtx = ctx.currentTime + 0.06; S.startBeat = S.posBeat;
    S.nextClick = Math.ceil(S.startBeat - 1e-6);
    startClips(); updateTransportUI(); Hooks.transport('play', S.startBeat);
  }
  function pause() {
    if (!S.playing) return;
    Hooks.transport('pause', curBeat());
    if (S.recording) stopRecording();
    S.posBeat = curBeat(); S.playing = false; stopClips(); stopAllSession(0); updateTransportUI();
  }
  function stop() {
    if (!S.playing) { S.posBeat = S.loop.on ? S.loop.start : 0; updateTransportUI(); return; }
    pause();
  }
  function restartPlayback() {
    const b = curBeat(); stopClips();
    S.startCtx = ctx.currentTime + 0.03; S.startBeat = b; S.nextClick = Math.ceil(b - 1e-6);
    startClips();
  }
  function seek(beat) {
    S.posBeat = Math.max(0, beat);
    if (S.playing) {
      stopClips(); S.startCtx = ctx.currentTime + 0.03; S.startBeat = S.posBeat;
      S.nextClick = Math.ceil(S.startBeat - 1e-6); startClips();
    }
    updatePlayhead();
  }
  function click(t, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 1760 : 1100;
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.06);
  }
  setInterval(() => {
    if (!S.playing || !S.metronome) return;
    const ahead = ctx.currentTime + 0.12;
    for (let guard = 0; guard < 32; guard++) {
      const t = S.startCtx + (S.nextClick - S.startBeat) * spb();
      if (t > ahead) break;
      if (t >= ctx.currentTime - 0.01) click(t, S.nextClick % S.sig === 0);
      S.nextClick++;
    }
  }, 25);

  /* =================== SESIÓN (clips en vivo) =================== */
  function nextQuantTime() {
    const now = ctx.currentTime;
    if (!S.quant) return now + 0.02;
    const q = S.quant * S.sig, b = curBeat();
    const nb = Math.ceil(b / q - 1e-6) * q;
    let t = S.startCtx + (nb - S.startBeat) * spb();
    if (t < now + 0.01) t += q * spb();
    return t;
  }
  function launchSlot(t, i) {
    const slot = t.slots[i]; if (!slot) return;
    const b = S.buffers[slot.bufferId]; if (!b) return;
    ctx.resume();
    if (!S.playing) play();
    const when = nextQuantTime();
    stopSessionTrack(t, when);
    const src = ctx.createBufferSource(); src.buffer = b.buffer; src.loop = true;
    const g = ctx.createGain(); src.connect(g); g.connect(ch(t).input);
    src.start(when);
    t.session = { idx: i, src, g, when, stopAt: 0, len: b.buffer.duration };
  }
  function stopSessionTrack(t, when) {
    const s = t.session; if (!s) return;
    const at = Math.max(when, ctx.currentTime);
    try { s.src.stop(at); } catch (e) { /* */ }
    if (at <= ctx.currentTime + 0.005) t.session = null; else s.stopAt = at;
  }
  function stopAllSession(when) { S.tracks.forEach((t) => stopSessionTrack(t, when)); }
  function launchScene(i) {
    if (!S.playing) play();
    const when = nextQuantTime();
    S.tracks.forEach((t) => (t.slots[i] ? launchSlot(t, i) : stopSessionTrack(t, when)));
  }
  function captureScene() {
    const playing = S.tracks.filter((t) => t.session && !t.session.stopAt);
    if (!playing.length) return toast('No hay clips sonando en la sesión');
    commit();
    const start = Math.floor(curBeat() / S.sig) * S.sig, bars = 4;
    for (const t of playing) {
      const slot = t.slots[t.session.idx]; const b = S.buffers[slot.bufferId];
      const lenBeats = b.buffer.duration / spb();
      for (let x = start; x < start + bars * S.sig - 0.01; x += lenBeats) t.clips.push(makeClip(slot.bufferId, x));
    }
    renderAll(); toast(`Escena capturada en el compás ${start / S.sig + 1}`);
  }

  /* =================== GRABACIÓN =================== */
  async function toggleRecord() {
    if (window.SonoraRecorder) return SonoraRecorder.toggle();
    if (S.recording) { stopRecording(); return; }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { toast('No se pudo acceder al micrófono'); return; }
    let t = S.tracks.find((x) => x.arm);
    if (!t) { commit(); t = createTrack('Grabación ' + (S.tracks.length + 1), { color: '#ff4d7d' }); t.arm = true; renderAll(); }
    const rec = new MediaRecorder(stream), chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((x) => x.stop());
      try {
        const buf = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
        const id = addBuffer('Toma ' + new Date().toLocaleTimeString(), buf, 'Grabaciones');
        commit();
        t.clips.push(makeClip(id, S.recStart, { fadeIn: 0.005, fadeOut: 0.01 }));
        renderAll(); toast('✓ Toma grabada en ' + t.name);
      } catch (e) { toast('No se pudo procesar la grabación'); }
    };
    S.recTrack = t.id; S.recorder = rec; S.recording = true;
    if (!S.playing) play();
    S.recStart = curBeat();
    rec.start(); updateTransportUI(); toast('Grabando en ' + t.name);
  }
  function stopRecording(at) {
    if (window.SonoraRecorder) return SonoraRecorder.stop(at);
    if (!S.recording) return;
    S.recording = false; try { S.recorder.stop(); } catch (e) { /* */ }
    updateTransportUI();
  }

  /* =================== IMPORTAR =================== */
  async function importFiles(files, cat = null) {
    const ids = [];
    for (const f of files) {
      // en una carpeta importada, la subcarpeta del archivo es su categoría («Pack/Golpes/kick.wav» → Golpes)
      const parts = (f.webkitRelativePath || '').split('/'), fcat = cat || (parts.length > 1 ? parts[parts.length - 2] : 'Importados');
      if (!/^audio\//.test(f.type) && !/\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff?|webm|opus)$/i.test(f.name)) continue;
      try {
        const buf = await ctx.decodeAudioData(await f.arrayBuffer());
        ids.push(addBuffer(f.name.replace(/\.[^.]+$/, ''), buf, fcat));
      } catch (e) { toast('No se pudo leer ' + f.name); }
    }
    if (ids.length) { renderLibrary(); toast(`✓ ${ids.length} archivo(s) importado(s)`); }
    return ids;
  }

  /* =================== EXPORTAR =================== */
  function arrangementEndSec() {
    let end = 0;
    for (const t of S.tracks) for (const c of t.clips) end = Math.max(end, c.start * spb() + c.duration);
    return end;
  }
  async function renderOffline(onlyTrack, onlyRole, opts = {}) {
    const end = arrangementEndSec();
    if (end <= 0) { toast('El arreglo está vacío'); return null; }
    const sr = opts.sr || 44100, len = end + 3;
    const off = new OfflineAudioContext(2, Math.ceil(len * sr), sr);
    const imp = Engine.makeImpulse(off, 3.2, 2.6);
    let dest = off.destination;
    const stem = onlyTrack || onlyRole;
    if (!stem) { const m = Engine.buildMaster(off, off.destination); m.apply(effectiveMaster(S.master)); dest = m.input; }
    const obuses = {};
    ROLES.forEach((r) => { const g = off.createGain(); const p = S.buses[r.id]; g.gain.value = p.mute && !onlyRole ? 0 : dbToGain(p.volDb); g.connect(dest); obuses[r.id] = g; });
    for (const t of S.tracks) {
      if (onlyTrack && t !== onlyTrack) continue;
      if (onlyRole && (t.role || 'score') !== onlyRole) continue;
      const c = Engine.buildChannel(off, obuses[t.role || 'score'], imp);
      Hooks.offlineChannel(off, c, t);
      c.apply(t.fx, onlyTrack ? dbToGain(t.volDb) : effGain(t), t.pan, S.bpm);
      for (const clip of t.clips) { const b = S.buffers[clip.bufferId]; if (b) scheduleClip(off, c.input, clip, b.buffer, 0, 0, spb()); }
    }
    return off.startRendering();
  }
  function download(blob, name) {
    const a = el('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function exportMix() {
    const buf = await renderOffline(null); if (!buf) throw new Error('no hay nada que exportar');
    download(Engine.encodeWav(buf, 24), `soli-mezcla-${S.bpm}bpm.wav`);
    return `WAV ${Math.round(buf.sampleRate / 100) / 10} kHz · 24 bits · ${Math.floor(buf.duration / 60)}:${String(Math.round(buf.duration % 60)).padStart(2, '0')}`;
  }
  async function exportStems() {
    const ts = S.tracks.filter((t) => t.clips.length);
    if (!ts.length) throw new Error('no hay pistas con clips');
    for (const t of ts) {
      const buf = await renderOffline(t);
      if (buf) download(Engine.encodeWav(buf, 24), `stem-${t.name.replace(/[^\w-]+/g, '_')}.wav`);
    }
    return `${ts.length} stems exportados`;
  }
  async function exportRoleStems() {
    const roles = ROLES.filter((r) => S.tracks.some((t) => (t.role || 'score') === r.id && t.clips.length));
    if (!roles.length) throw new Error('no hay pistas con clips');
    for (const r of roles) {
      const buf = await renderOffline(null, r.id);
      if (buf) download(Engine.encodeWav(buf, 24), `stem-${r.code}.wav`);
    }
    return `${roles.length} stems por categoría exportados`;
  }

  /* =================== PREVIEW DE BIBLIOTECA =================== */
  let previewSrc = null;
  function preview(bufferId) {
    ctx.resume();
    if (previewSrc) { try { previewSrc.stop(); } catch (e) { /* */ } previewSrc = null; }
    const s = ctx.createBufferSource(); s.buffer = S.buffers[bufferId].buffer;
    s.connect(master.input); s.start(); previewSrc = s;
  }

  /* =================== UI GENERAL =================== */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'), ok = /^✓/.test(msg); t.textContent = msg; t.classList.toggle('ok', ok); t.classList.add('show'); t.setAttribute('role', 'status');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ok ? 2800 : 1800);
  }
  function setView(v) {
    S.view = v; document.body.dataset.view = v;
    $$('#views button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    $$('.view').forEach((x) => x.classList.toggle('active', x.id === 'view-' + v));
    if (v === 'session') renderSession();
    if (v === 'mixer') renderMixer();
    if (v === 'editor') renderEditor();
    if (v === 'master') renderMaster();
    if (v === 'arrange') renderArrange();
    if (Views[v]) Views[v].render();
  }
  function renderAll() {
    renderArrange();
    if (S.view === 'session') renderSession();
    if (S.view === 'mixer') renderMixer();
    if (S.view === 'editor') renderEditor();
    if (S.view === 'master') renderMaster();
    if (Views[S.view]) Views[S.view].render();
    renderDevices();
    Hooks.changed();
  }
  function updateTransportUI() {
    $('#t-play').classList.toggle('on', S.playing);
    // el icono de Play/Pausa lo alterna el CSS con la clase .on
    $('#t-rec').classList.toggle('on', S.recording);
    $('#t-loop').classList.toggle('on', S.loop.on);
    $('#t-metro').classList.toggle('on', S.metronome);
    $('#loop-region').classList.toggle('on', S.loop.on);
    updatePlayhead(); drawRuler();
  }
  function selectTrack(id, fromClip = false) {
    if (!fromClip) S.devTab = 'track';
    if (S.selTrack === id) { renderDevices(); return; }
    S.selTrack = id;
    $$('.row[data-track]').forEach((r) => r.classList.toggle('sel', r.dataset.track === id));
    $$('.strip[data-track]').forEach((r) => r.classList.toggle('sel', r.dataset.track === id));
    $$('.sg-head[data-track]').forEach((r) => r.classList.toggle('sel', r.dataset.track === id));
    renderDevices();
  }
  function selectClip(id) {
    S.selClip = id;
    $$('.clip').forEach((c) => c.classList.toggle('sel', c.dataset.clip === id));
    const f = id && findClip(id);
    S.devTab = f ? 'clip' : 'track';
    if (f) selectTrack(f.t.id, true); else renderDevices();
  }

  /* ---------- perilla ---------- */
  function knob({ label, min, max, value, def = value, log = false, fmt = (v) => v.toFixed(1), onInput, onStart, color }) {
    const wrap = el('div', { class: 'knob' });
    const dial = el('div', { class: 'dial', title: 'Arrastra · Doble clic: por defecto · Shift: fino' }, el('div', { class: 'ind' }));
    if (color) dial.style.setProperty('--kc', color);
    const val = el('div', { class: 'kval' });
    wrap.append(dial, val, el('div', { class: 'klabel' }, label));
    const toN = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
    const fromN = (n) => (log ? min * Math.pow(max / min, n) : min + n * (max - min));
    let cur = value;
    const draw = () => { const n = clamp(toN(cur), 0, 1); dial.style.setProperty('--p', n); dial.style.setProperty('--a', (-135 + n * 270) + 'deg'); val.textContent = fmt(cur); };
    draw();
    dial.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); dial.setPointerCapture(e.pointerId); onStart && onStart();
      let y0 = e.clientY, n0 = toN(cur);
      const mv = (ev) => {
        const sens = ev.shiftKey ? 700 : 180;
        const n = clamp(n0 + (y0 - ev.clientY) / sens, 0, 1);
        cur = fromN(n); draw(); onInput(cur);
      };
      const up = () => { dial.removeEventListener('pointermove', mv); dial.removeEventListener('pointerup', up); };
      dial.addEventListener('pointermove', mv); dial.addEventListener('pointerup', up);
    });
    dial.addEventListener('dblclick', () => { onStart && onStart(); cur = def; draw(); onInput(cur); });
    dial.addEventListener('wheel', (e) => {
      e.preventDefault();
      const n = clamp(toN(cur) - Math.sign(e.deltaY) * 0.02, 0, 1); cur = fromN(n); draw(); onInput(cur);
    }, { passive: false });
    return wrap;
  }

  /* =================== BIBLIOTECA =================== */
  function renderLibrary() {
    const list = $('#lib-list'); list.innerHTML = '';
    const q = $('#lib-search').value.trim().toLowerCase();
    const cats = {};
    Object.values(S.buffers).forEach((b) => {
      if (b.hidden) return;
      if (q && !b.name.toLowerCase().includes(q)) return;
      (cats[b.cat] = cats[b.cat] || []).push(b);
    });
    const order = ['Importados', 'Grabaciones', 'Loops', 'FX Cinemáticos', 'Texturas', 'Percusión'];
    const catColor = { Loops: '#00d9b0', 'FX Cinemáticos': '#ff4d7d', Texturas: '#8b6cff', Percusión: '#ffb020', Importados: '#3aa0ff', Grabaciones: '#ff7a45' };
    Object.keys(cats).sort((a, b) => order.indexOf(a) - order.indexOf(b)).forEach((cat) => {
      list.append(el('div', { class: 'lib-cat' }, el('span', {}, cat), el('span', {}, cats[cat].length)));
      cats[cat].forEach((b) => {
        const item = el('div', { class: 'lib-item', draggable: 'true', title: 'Arrastra a una pista o slot' },
          el('span', { class: 'ico', style: `background:${catColor[cat] || '#888'}` }),
          el('button', { class: 'prev', title: 'Escuchar', onclick: (e) => { e.stopPropagation(); preview(b.id); } }, '▶'),
          el('span', { class: 'nm' }, b.name),
          el('span', { class: 'du' }, fmtSec(b.buffer.duration)));
        item.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-sonora-buffer', b.id); e.dataTransfer.effectAllowed = 'copy'; });
        item.addEventListener('dblclick', () => {
          const t = selTrack() || S.tracks[0]; if (!t) return;
          placeClip(t, b.id, snapBeat(S.posBeat));
        });
        list.append(item);
      });
    });
  }

  /* =================== ARREGLO =================== */
  function arrBeats() {
    let end = 0;
    for (const t of S.tracks) for (const c of t.clips) end = Math.max(end, c.start + c.duration / spb());
    return Math.max(64 * S.sig, Math.ceil(end / S.sig + 16) * S.sig, Math.ceil((S.loop.end + 8) / S.sig) * S.sig);
  }
  function placeClip(t, bufferId, beat) {
    commit();
    const c = makeClip(bufferId, Math.max(0, beat));
    t.clips.push(c);
    S.selClip = c.id; S.selTrack = t.id;
    renderAll();
    if (S.playing) restartPlayback();
  }
  async function handleDrop(e, t, laneEl) {
    e.preventDefault(); laneEl.classList.remove('dragover');
    if (t && !canEdit(t)) return toast('No tienes permiso para editar esta pista');
    if (!t && !Hooks.canCreate()) return toast('No tienes permiso para crear pistas');
    const rect = laneEl.getBoundingClientRect();
    const beat = snapBeat((e.clientX - rect.left) / S.ppb);
    const bid = e.dataTransfer.getData('application/x-sonora-buffer');
    let ids = [];
    if (bid) ids = [bid];
    else if (e.dataTransfer.files?.length) ids = await importFiles(e.dataTransfer.files);
    if (!ids.length) return;
    commit();
    if (!t) t = createTrack(S.buffers[ids[0]].name);
    let b = beat;
    for (const id of ids) { const c = makeClip(id, b); t.clips.push(c); b += c.duration / spb(); S.selClip = c.id; }
    S.selTrack = t.id;
    renderAll();
    if (S.playing) restartPlayback();
  }
  function trackHeader(t) {
    const nameEl = el('div', { class: 'tname', contenteditable: 'true', spellcheck: 'false' }, t.name);
    nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameEl.blur(); } e.stopPropagation(); });
    nameEl.addEventListener('blur', () => { const v = nameEl.textContent.trim() || t.name; if (v !== t.name) { commit(); t.name = v; renderAll(); } });
    const btn = (cls, label, key, title) => el('button', {
      class: `mbtn ${cls}${t[key] ? ' on' : ''}`, title,
      onclick: (e) => { e.stopPropagation(); t[key] = !t[key]; applyAll(); renderAll(); },
    }, label);
    const vol = el('input', { type: 'range', class: 'minivol', min: -60, max: 6, step: 0.1, value: t.volDb, title: 'Volumen' });
    vol.addEventListener('pointerdown', (e) => { e.stopPropagation(); commit(); });
    vol.addEventListener('input', () => { t.volDb = +vol.value; applyTrack(t); });
    const meter = el('div', { class: 'meter' }, el('i', { 'data-meter': t.id }));
    const r = roleOf(t.role);
    const roleSel = el('select', { class: 'rolesel', title: 'Categoría de sonido: ' + r.name, style: `--rc:${r.color}` },
      ROLES.map((x) => el('option', { value: x.id, selected: x.id === r.id }, x.code + ' — ' + x.name)));
    roleSel.addEventListener('pointerdown', (e) => e.stopPropagation());
    roleSel.addEventListener('change', () => { commit(); t.role = roleSel.value; attachChannel(t); renderAll(); });
    const locked = !canEdit(t);
    const roleBadge = el('span', { class: 'rolebadge', style: `--rc:${r.color}`, title: 'Categoría: ' + r.name + ' (clic para cambiar)' }, r.code, roleSel);
    const num = S.tracks.indexOf(t) + 1;
    const activator = el('button', { class: 'mbtn act' + (t.mute ? '' : ' on'), title: t.mute ? 'Pista apagada: clic para activarla' : 'Pista activa: clic para silenciarla', onclick: (e) => { e.stopPropagation(); t.mute = !t.mute; applyAll(); renderAll(); } }, String(num));
    const dbv = el('span', { class: 'tdb mono', title: 'Volumen' }, (t.volDb > 0 ? '+' : '') + (+t.volDb).toFixed(1));
    vol.addEventListener('input', () => { dbv.textContent = (t.volDb > 0 ? '+' : '') + t.volDb.toFixed(1); });
    const grip = el('span', { class: 'tgrip', title: 'Arrastra para mover la pista (Alt+↑/↓)', 'aria-label': 'Mover pista ' + t.name });
    const head = el('div', { class: 'th' + (locked ? ' locked' : '') + (t.mute ? ' off' : ''), style: `--c:${t.color}`, onpointerdown: (e) => { selectTrack(t.id); beginTrackDrag(e, t, head); } },
      grip, meter,
      el('div', { class: 'thc' },
        el('div', { class: 'tnrow' }, nameEl, locked ? el('span', { class: 'lock', title: 'Sin permiso de edición en esta pista' }, '🔒') : null, Hooks.presenceFor ? Hooks.presenceFor(t.id) : null,
          el('button', { class: 'tdl', title: `Exportar solo «${t.name}» (WAV)`, 'aria-label': `Exportar la pista ${t.name}`, onpointerdown: (e) => e.stopPropagation(), onclick: () => window.SonoraArrExport?.quick(t) }, '⤓'), trackMenu(t)),
        el('div', { class: 'tbtns' },
          activator, btn('s', 'S', 'solo', 'Solo'), btn('r', '●', 'arm', 'Armar para grabar'), roleBadge, vol, dbv)),
      el('div', { class: 'tstrip' }));
    return head;
  }
  /** Mover pistas: arrastrando la cabecera (o su asa ⋮⋮) se reordenan; una línea marca dónde caerá. */
  function moveTrack(t, to) {
    const from = S.tracks.indexOf(t); to = clamp(to, 0, S.tracks.length - 1);
    if (from < 0 || from === to) return false;
    commit(); S.tracks.splice(from, 1); S.tracks.splice(to, 0, t);
    renderAll(); return true;
  }
  function beginTrackDrag(ev, t, head) {
    if (ev.button !== 0 || ev.target.closest('input, select, button, .minivol')) return;
    if (ev.target.closest('.tname') && document.activeElement === ev.target.closest('.tname')) return;
    const x0 = ev.clientX, y0 = ev.clientY, rows = $('#arr-rows');
    let moving = false, mark = null, target = -1;
    const mv = (e) => {
      if (!moving) {
        if (Math.abs(e.clientY - y0) < 6 || Math.abs(e.clientY - y0) < Math.abs(e.clientX - x0)) return;
        moving = true; e.preventDefault(); if (document.activeElement?.isContentEditable) document.activeElement.blur();
        head.closest('.row').classList.add('dragging'); document.body.classList.add('track-dragging');
        mark = el('div', { class: 'track-drop-mark' }); rows.append(mark);
      }
      const rs = $$('.row[data-track]', rows);
      let i = rs.length;
      for (let k = 0; k < rs.length; k++) { const r = rs[k].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { i = k; break; } }
      target = i;
      const ref = rs[i] || rs[rs.length - 1], rr = ref.getBoundingClientRect(), base = rows.getBoundingClientRect();
      mark.style.top = (rs[i] ? rr.top : rr.bottom) - base.top - 1 + 'px';
      const sc = $('#arr-scroll'), sr = sc.getBoundingClientRect();
      if (e.clientY > sr.bottom - 30) sc.scrollTop += 12; else if (e.clientY < sr.top + 40) sc.scrollTop -= 12;
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      document.body.classList.remove('track-dragging');
      if (!moving) return;
      if (mark) mark.parentNode.removeChild(mark);
      head.closest('.row')?.classList.remove('dragging');
      const from = S.tracks.indexOf(t);
      const to = target > from ? target - 1 : target;
      if (moveTrack(t, to)) toast(`✓ «${t.name}» movida a la posición ${S.tracks.indexOf(t) + 1}`);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  /** Menú ⋯ de la pista: las acciones poco frecuentes van aquí, no a la vista. */
  function trackMenu(t) {
    const s = el('select', { class: 'tmenu', title: 'Más opciones de la pista' },
      el('option', { value: '' }, '⋯'),
      el('option', { value: 'rename' }, 'Renombrar'), el('option', { value: 'dup' }, 'Duplicar pista'),
      el('option', { value: 'up' }, 'Subir pista (Alt+↑)'), el('option', { value: 'down' }, 'Bajar pista (Alt+↓)'),
      el('option', { value: 'top' }, 'Mover al inicio'), el('option', { value: 'bottom' }, 'Mover al final'),
      el('option', { value: 'edit' }, 'Abrir en el editor'), el('option', { value: 'export' }, 'Exportar esta pista (WAV)'),
      el('option', { value: 'remove' }, 'Eliminar pista…'));
    s.addEventListener('pointerdown', (e) => e.stopPropagation());
    s.addEventListener('change', async () => {
      const v = s.value; s.value = '';
      if (v === 'rename') { const n = prompt('Nombre de la pista', t.name); if (n && n.trim()) { commit(); t.name = n.trim(); renderAll(); } }
      if (v === 'dup') duplicateTrack(t);
      const i = S.tracks.indexOf(t);
      if (v === 'up') moveTrack(t, i - 1); if (v === 'down') moveTrack(t, i + 1);
      if (v === 'top') moveTrack(t, 0); if (v === 'bottom') moveTrack(t, S.tracks.length - 1);
      if (v === 'edit') { if (t.clips[0]) openEditor(t.clips[0].id); else toast('La pista no tiene clips'); }
      if (v === 'export') window.SonoraArrExport?.quick(t);
      if (v === 'remove' && confirm(`¿Eliminar la pista «${t.name}»? (Ctrl+Z la recupera)`)) deleteTrack(t);
    });
    return s;
  }
  function duplicateTrack(t) {
    if (!Hooks.canCreate()) return toast('No tienes permiso para crear pistas');
    commit();
    const n = createTrack(t.name + ' (copia)', { color: t.color, role: t.role, volDb: t.volDb, pan: t.pan, fx: JSON.parse(JSON.stringify(t.fx)) });
    n.plugins = JSON.parse(JSON.stringify(t.plugins || []));
    n.clips = t.clips.map((c) => ({ ...JSON.parse(JSON.stringify(c)), id: nid('c') }));
    S.tracks.splice(S.tracks.indexOf(t) + 1, 0, S.tracks.splice(S.tracks.indexOf(n), 1)[0]);
    applyTrack(n); renderAll(); toast('Pista duplicada');
  }
  function deleteTrack(t) {
    if (!canEdit(t) || !Hooks.canCreate()) return toast('No tienes permiso para eliminar pistas');
    commit();
    stopSessionTrack(t, 0);
    ch(t).disconnect(); channels.delete(t.id);
    S.tracks = S.tracks.filter((x) => x !== t);
    if (S.selTrack === t.id) S.selTrack = S.tracks[0]?.id || null;
    if (S.playing) restartPlayback();
    renderAll(); toast('Pista eliminada (Ctrl+Z para deshacer)');
  }
  function drawClipCanvas(cv, c, color) {
    const b = S.buffers[c.bufferId]; if (!b) return;
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    const w = cv.width, h = cv.height, pxs = w / c.duration;
    const ll = b.buffer.duration - c.offset;
    if (c.loop && c.duration > ll + 0.001) {
      // cada vuelta del bucle se dibuja con una marca al inicio
      for (let t0 = 0, k = 0; t0 < c.duration; t0 += ll, k++) {
        const x0 = Math.round(t0 * pxs), x1 = Math.round(Math.min(c.duration, t0 + ll) * pxs);
        const tmp = document.createElement('canvas'); tmp.width = Math.max(1, x1 - x0); tmp.height = h;
        drawWave(tmp, b, c.offset, Math.min(ll, c.duration - t0), 'rgba(12,12,14,.8)');
        g.drawImage(tmp, x0, 0);
        if (k) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x0, 0, 1, h); }
      }
    } else drawWave(cv, b, c.offset, c.duration, 'rgba(12,12,14,.8)');
    g.fillStyle = 'rgba(0,0,0,.42)'; g.strokeStyle = color || '#fff'; g.lineWidth = 1.5;
    if (c.fadeIn > 0) {
      const fx = c.fadeIn * pxs;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(fx, 0); g.lineTo(0, h); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(0, h); g.lineTo(fx, 0); g.stroke();
    }
    if (c.fadeOut > 0) {
      const fx = w - c.fadeOut * pxs;
      g.beginPath(); g.moveTo(w, 0); g.lineTo(fx, 0); g.lineTo(w, h); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(fx, 0); g.lineTo(w, h); g.stroke();
    }
  }
  function refreshClipNode(node, c) {
    const w = Math.max(6, (c.duration / spb()) * S.ppb);
    node.style.left = c.start * S.ppb + 'px'; node.style.width = w + 'px';
    const cv = node.querySelector('canvas');
    cv.width = Math.min(Math.ceil(w), 6000); cv.height = 54;
    drawClipCanvas(cv, c);
    const pxs = w / c.duration;
    node.querySelector('.h-fi').style.left = clamp(c.fadeIn * pxs - 5, 2, w - 14) + 'px';
    node.querySelector('.h-fo').style.left = clamp(w - c.fadeOut * pxs - 6, 2, w - 14) + 'px';
  }
  function clipNode(t, c) {
    const node = el('div', { class: 'clip' + (S.selClip === c.id ? ' sel' : ''), 'data-clip': c.id, style: `--c:${t.color}` },
      el('div', { class: 'cname' }, c.name,
        c.loop ? el('span', { class: 'cbadge', title: 'Se repite en bucle' }, '⟳') : null,
        (c.efx || []).length ? el('span', { class: 'cbadge fx', title: (c.efx || []).map((x) => (x.on === false ? '○ ' : '◉ ') + (SonoraPlugins.get(x.id)?.name || x.id)).join('\n') }, 'fx ' + (c.efx || []).filter((x) => x.on !== false).length + '/' + c.efx.length) : null,
        c.gainDb ? el('span', { class: 'cbadge', title: 'Volumen del clip' }, (c.gainDb > 0 ? '+' : '') + c.gainDb.toFixed(1) + ' dB') : null),
      el('canvas'),
      el('div', { class: 'h-l', 'data-h': 'l', title: 'Recortar inicio' }),
      el('div', { class: 'h-r', 'data-h': 'r', title: 'Recortar final' }),
      el('div', { class: 'h-fi', 'data-h': 'fi', title: 'Fade in' }),
      el('div', { class: 'h-fo', 'data-h': 'fo', title: 'Fade out' }));
    refreshClipNode(node, c);
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const f = findClip(c.id); if (!f) return;
      selectClip(c.id);
      if (!canEdit(f.t)) return toast('No tienes permiso para editar esta pista');
      beginClipDrag(e, f.t, f.c, e.target.dataset.h || 'move', node);
    });
    node.addEventListener('dblclick', (e) => { e.stopPropagation(); openEditor(c.id); });
    return node;
  }
  function beginClipDrag(ev, t, c, mode, node) {
    const x0 = ev.clientX, y0 = ev.clientY, orig = { ...c }, snap = snapshot(), spbv = spb();
    const b = S.buffers[c.bufferId];
    const rect0 = node.getBoundingClientRect();
    let moved = false, curT = t;
    const onMove = (e) => {
      if (!moved) {
        if (Math.abs(e.clientX - x0) < 3 && Math.abs(e.clientY - y0) < 3) return;
        moved = true; hist.undo.push(snap); hist.redo = [];
        if (mode === 'move' && ev.altKey) { curT.clips.push({ ...orig, id: nid('c') }); const ghost = clipNode(curT, { ...orig }); node.parentElement.append(ghost); }
      }
      const dx = (e.clientX - x0) / S.ppb;
      if (mode === 'move') {
        c.start = Math.max(0, snapBeat(orig.start + dx));
        const lane = document.elementFromPoint(e.clientX, e.clientY)?.closest('.lane[data-track]');
        if (lane && lane.dataset.track !== curT.id) {
          const nt = getTrack(lane.dataset.track);
          curT.clips = curT.clips.filter((x) => x !== c); nt.clips.push(c); curT = nt;
          lane.append(node); node.style.setProperty('--c', nt.color);
        }
      } else if (mode === 'r') {
        const endBeat = snapBeat(orig.start + orig.duration / spbv + dx);
        c.duration = clamp((endBeat - orig.start) * spbv, 0.02, c.loop ? 3600 : b.buffer.duration - orig.offset);
      } else if (mode === 'l') {
        let d = (snapBeat(orig.start + dx) - orig.start) * spbv;
        d = clamp(d, Math.max(-orig.offset, -orig.start * spbv), orig.duration - 0.02);
        c.start = orig.start + d / spbv; c.offset = orig.offset + d; c.duration = orig.duration - d;
      } else if (mode === 'fi') {
        c.fadeIn = clamp(((e.clientX - rect0.left) / S.ppb) * spbv, 0, c.duration - (c.fadeOut || 0));
      } else if (mode === 'fo') {
        c.fadeOut = clamp(((rect0.right - e.clientX) / S.ppb) * spbv, 0, c.duration - (c.fadeIn || 0));
      }
      if (c.fadeIn + c.fadeOut > c.duration) { c.fadeIn = Math.min(c.fadeIn, c.duration / 2); c.fadeOut = Math.min(c.fadeOut, c.duration / 2); }
      refreshClipNode(node, c);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      if (moved) { renderArrange(); renderDevices(); if (S.view === 'editor') renderEditor(); if (S.playing) restartPlayback(); }
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
  }
  function renderArrange() {
    const rows = $('#arr-rows'); rows.innerHTML = '';
    const beats = arrBeats(), laneW = beats * S.ppb;
    const inner = $('#arr-inner');
    inner.style.width = HEADER_W + laneW + 'px';
    inner.style.setProperty('--beat', S.ppb + 'px'); inner.style.setProperty('--bar', S.ppb * S.sig + 'px');
    for (const t of S.tracks) {
      const lane = el('div', { class: 'lane', 'data-track': t.id, style: `width:${laneW}px` });
      lane.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        selectTrack(t.id); selectClip(null);
        const r = lane.getBoundingClientRect(); seek(snapBeat((e.clientX - r.left) / S.ppb)); updateTime();
      });
      lane.addEventListener('dragover', (e) => { e.preventDefault(); lane.classList.add('dragover'); });
      lane.addEventListener('dragleave', () => lane.classList.remove('dragover'));
      lane.addEventListener('drop', (e) => handleDrop(e, getTrack(t.id), lane));
      for (const c of t.clips) lane.append(clipNode(t, c));
      rows.append(el('div', { class: 'row' + (S.selTrack === t.id ? ' sel' : ''), 'data-track': t.id }, trackHeader(t), lane));
    }
    const dlane = el('div', { class: 'lane', style: `width:${laneW}px` });
    dlane.addEventListener('dragover', (e) => { e.preventDefault(); dlane.classList.add('dragover'); });
    dlane.addEventListener('dragleave', () => dlane.classList.remove('dragover'));
    dlane.addEventListener('drop', (e) => handleDrop(e, null, dlane));
    rows.append(el('div', { class: 'row droprow' }, el('div', { class: 'th' }, 'Suelta aquí → pista nueva'), dlane));
    const lr = $('#loop-region');
    lr.style.left = S.loop.start * S.ppb + 'px'; lr.style.width = (S.loop.end - S.loop.start) * S.ppb + 'px';
    const ae = $('#arr-empty'); if (ae) ae.hidden = S.tracks.some((t) => t.clips.length);
    resizeRuler(); updatePlayhead();
  }
  function resizeRuler() {
    const sc = $('#arr-scroll'), cv = $('#ruler');
    const w = Math.max(100, sc.clientWidth - HEADER_W);
    cv.style.width = w + 'px'; cv.width = w * DPR(); cv.height = 28 * DPR();
    drawRuler();
  }
  function drawRuler() {
    const cv = $('#ruler'); if (!cv.width) return;
    const g = cv.getContext('2d'), d = DPR(), w = cv.width / d, off = $('#arr-scroll').scrollLeft;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, 28);
    if (S.loop.on) {
      g.fillStyle = accentRgba(.35);
      g.fillRect(S.loop.start * S.ppb - off, 0, (S.loop.end - S.loop.start) * S.ppb, 28);
    }
    const b0 = Math.floor(off / S.ppb), b1 = Math.ceil((off + w) / S.ppb);
    const barPx = S.ppb * S.sig, every = barPx < 28 ? 4 : barPx < 60 ? 2 : 1;
    g.font = '10px JetBrains Mono, monospace'; g.textBaseline = 'top';
    for (let b = b0; b <= b1; b++) {
      const x = Math.round(b * S.ppb - off) + 0.5;
      if (b % S.sig === 0) {
        const bar = b / S.sig;
        g.fillStyle = '#4a5368'; g.fillRect(x, 12, 1, 16);
        if (bar % every === 0) { g.fillStyle = '#9aa3b8'; g.fillText(String(bar + 1), x + 4, 4); }
      } else if (S.ppb > 14) { g.fillStyle = '#2e3547'; g.fillRect(x, 21, 1, 7); }
    }
    const px = curBeat() * S.ppb - off;
    g.fillStyle = '#00d9b0'; g.beginPath(); g.moveTo(px - 5, 18); g.lineTo(px + 5, 18); g.lineTo(px, 28); g.fill();
  }
  function rulerPointer(e) {
    const cv = $('#ruler'), off = $('#arr-scroll').scrollLeft;
    const r = cv.getBoundingClientRect();
    const beatAt = (cx) => Math.max(0, (cx - r.left + off) / S.ppb);
    const b0 = beatAt(e.clientX);
    let dragging = false;
    const mv = (ev) => {
      if (!dragging && Math.abs(ev.clientX - e.clientX) > 5) dragging = true;
      if (dragging) {
        const b1 = beatAt(ev.clientX);
        const q = S.snap === 'bar' ? S.sig : S.snap || 1;
        const a = Math.round(Math.min(b0, b1) / q) * q, z = Math.round(Math.max(b0, b1) / q) * q;
        if (z > a) { S.loop.start = a; S.loop.end = z; S.loop.on = true; updateTransportUI(); renderLoopRegion(); }
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (!dragging) { seek(snapBeat(b0)); updateTime(); drawRuler(); }
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  function renderLoopRegion() {
    const lr = $('#loop-region');
    lr.style.left = S.loop.start * S.ppb + 'px'; lr.style.width = (S.loop.end - S.loop.start) * S.ppb + 'px';
    lr.classList.toggle('on', S.loop.on);
  }
  function updatePlayhead() {
    const b = curBeat();
    $('#playhead').style.left = b * S.ppb + 'px';
    if (S.playing && S.view === 'arrange') {
      const sc = $('#arr-scroll'), x = b * S.ppb;
      const visL = sc.scrollLeft, visR = sc.scrollLeft + sc.clientWidth - HEADER_W;
      if (x > visR - 40 || x < visL) sc.scrollLeft = Math.max(0, x - 80);
    }
  }
  function updateTime() {
    const b = curBeat();
    const bar = Math.floor(b / S.sig) + 1, beat = Math.floor(b % S.sig) + 1, six = Math.floor((b % 1) * 4) + 1;
    $('#lcd-bars').textContent = `${bar}.${beat}.${six}`;
    const s = b * spb(), m = Math.floor(s / 60);
    $('#lcd-time').textContent = `${String(m).padStart(2, '0')}:${(s % 60).toFixed(3).padStart(6, '0')}`;
  }

  /* Acciones de clip */
  function splitAtCursor() {
    const beat = curBeat();
    let targets = [];
    const sc = selClip();
    const inside = (c) => beat > c.start + 0.001 && beat < c.start + c.duration / spb() - 0.001;
    if (sc && inside(sc.c)) targets = [sc];
    else { const t = selTrack(); if (t) targets = t.clips.filter(inside).map((c) => ({ t, c })); }
    if (!targets.length) return toast('Coloca el cursor sobre un clip para dividirlo');
    commit();
    for (const { t, c } of targets) {
      const left = (beat - c.start) * spb();
      const right = { ...c, id: nid('c'), start: beat, offset: c.offset + left, duration: c.duration - left, fadeIn: 0.004 };
      c.duration = left; c.fadeOut = 0.004; c.fadeIn = Math.min(c.fadeIn, left);
      right.fadeOut = Math.min(right.fadeOut, right.duration);
      t.clips.push(right);
    }
    renderAll(); if (S.playing) restartPlayback(); toast('Clip dividido');
  }
  function duplicateClip() {
    const f = selClip(); if (!f) return toast('Selecciona un clip');
    commit();
    const c = { ...f.c, id: nid('c'), start: f.c.start + f.c.duration / spb() };
    f.t.clips.push(c); S.selClip = c.id;
    renderAll(); if (S.playing) restartPlayback();
  }
  function deleteClip() {
    const f = selClip(); if (!f) return;
    commit();
    f.t.clips = f.t.clips.filter((x) => x !== f.c); S.selClip = null;
    renderAll(); if (S.playing) restartPlayback();
  }

  /* =================== SESIÓN UI =================== */
  function renderSession() {
    const grid = $('#session-grid'); grid.innerHTML = '';
    const n = S.tracks.length;
    grid.style.gridTemplateColumns = `repeat(${n}, 150px) 120px`;
    S.tracks.forEach((t) => grid.append(el('div', { class: 'sg-head' + (S.selTrack === t.id ? ' sel' : ''), 'data-track': t.id, style: `--c:${t.color}`, onclick: () => selectTrack(t.id) }, t.name)));
    grid.append(el('div', { class: 'sg-label' }, 'Escenas'));
    for (let i = 0; i < S.scenes; i++) {
      S.tracks.forEach((t) => {
        const slot = t.slots[i];
        const cell = el('div', { class: 'slot ' + (slot ? 'full' : 'empty'), 'data-t': t.id, 'data-i': i, style: `--c:${t.color}`, draggable: slot ? 'true' : null, title: slot ? slot.name : 'Arrastra un loop aquí' },
          slot ? [el('span', { class: 'tri' }), el('span', { class: 'snm' }, slot.name), el('i', { class: 'prog' })] : null);
        cell.addEventListener('click', () => { selectTrack(t.id); if (t.slots[i]) launchSlot(t, i); else stopSessionTrack(t, nextQuantTime()); });
        cell.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!t.slots[i]) return; commit(); if (t.session?.idx === i) stopSessionTrack(t, 0); t.slots[i] = null; renderSession(); });
        cell.addEventListener('dragstart', (e) => { if (slot) e.dataTransfer.setData('application/x-sonora-buffer', slot.bufferId); });
        cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('dragover'); });
        cell.addEventListener('dragleave', () => cell.classList.remove('dragover'));
        cell.addEventListener('drop', async (e) => {
          e.preventDefault(); cell.classList.remove('dragover');
          let id = e.dataTransfer.getData('application/x-sonora-buffer');
          if (!id && e.dataTransfer.files?.length) id = (await importFiles(e.dataTransfer.files))[0];
          if (!id) return;
          commit(); t.slots[i] = { bufferId: id, name: S.buffers[id].name }; renderSession();
        });
        grid.append(cell);
      });
      grid.append(el('button', { class: 'scene-btn', onclick: () => launchScene(i) }, '▶', `Escena ${i + 1}`));
    }
    S.tracks.forEach((t) => grid.append(el('button', { class: 'stop-btn', title: 'Detener clip de la pista', onclick: () => stopSessionTrack(t, nextQuantTime()) }, '■')));
    grid.append(el('button', { class: 'stop-btn', onclick: () => stopAllSession(nextQuantTime()) }, '■ Todo'));
  }
  function updateSessionStates() {
    const now = ctx.currentTime;
    S.tracks.forEach((t) => {
      if (t.session?.stopAt && now >= t.session.stopAt) t.session = null;
    });
    if (S.view !== 'session') return;
    $$('#session-grid .slot.full').forEach((cell) => {
      const t = getTrack(cell.dataset.t); const i = +cell.dataset.i;
      const s = t?.session;
      const active = s && s.idx === i;
      const queued = active && now < s.when;
      const playing = active && !queued && !s.stopAt;
      cell.classList.toggle('queued', !!queued || !!(active && s.stopAt));
      cell.classList.toggle('playing', !!playing);
      const prog = cell.querySelector('.prog');
      if (prog) prog.style.width = playing ? (((now - s.when) % s.len) / s.len) * 100 + '%' : '0';
    });
  }

  /* =================== MEZCLADOR UI =================== */
  function insertsSummary(fx) {
    return [
      ['EQ', fx.eqLow || fx.eqMid || fx.eqHigh], ['Filtro', fx.filterType !== 'off'], ['Saturación', fx.drive > 0.005],
      ['Compresor', fx.compRatio > 1.01], ['Delay', fx.delayMix > 0.005], ['Reverb', fx.reverbMix > 0.005],
    ];
  }
  function renderMixer() {
    const mx = $('#mixer'); mx.innerHTML = '';
    S.tracks.forEach((t) => {
      const fader = el('input', { type: 'range', class: 'vfader', min: -60, max: 6, step: 0.1, value: t.volDb });
      const db = el('div', { class: 'db' }, fmtDb(t.volDb) + ' dB');
      fader.addEventListener('pointerdown', () => commit());
      fader.addEventListener('input', () => { t.volDb = +fader.value; applyTrack(t); db.textContent = fmtDb(t.volDb) + ' dB'; });
      fader.addEventListener('dblclick', () => { commit(); t.volDb = 0; fader.value = 0; applyTrack(t); db.textContent = '0.0 dB'; });
      const btn = (cls, label, key) => el('button', { class: `mbtn ${cls}${t[key] ? ' on' : ''}`, onclick: (e) => { e.stopPropagation(); t[key] = !t[key]; applyAll(); renderAll(); } }, label);
      mx.append(el('div', { class: 'strip' + (S.selTrack === t.id ? ' sel' : ''), 'data-track': t.id, style: `--c:${t.color}`, onclick: () => selectTrack(t.id) },
        el('div', { class: 'sname' }, t.name),
        el('div', { class: 'inserts' }, insertsSummary(t.fx).map(([n, on]) => el('div', { class: 'ins' + (on ? ' on' : '') }, n))),
        knob({ label: 'Pan', min: -1, max: 1, value: t.pan, def: 0, fmt: (v) => (Math.abs(v) < 0.02 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100)), onStart: commit, onInput: (v) => { t.pan = v; applyTrack(t); } }),
        el('div', { class: 'fadarea' }, el('canvas', { class: 'smeter', 'data-smeter': t.id, width: 14, height: 200 }), fader),
        db,
        el('div', { class: 'sbtns' }, btn('m', 'M', 'mute'), btn('s', 'S', 'solo'), btn('r', '●', 'arm'))));
    });
    mx.append(el('div', { class: 'mix-sep' }, el('span', {}, 'Buses')));
    ROLES.forEach((r) => {
      const p = S.buses[r.id], n = S.tracks.filter((t) => (t.role || 'score') === r.id).length;
      const f = el('input', { type: 'range', class: 'vfader', min: -60, max: 6, step: 0.1, value: p.volDb });
      const d = el('div', { class: 'db' }, fmtDb(p.volDb) + ' dB');
      f.addEventListener('pointerdown', () => commit());
      f.addEventListener('input', () => { p.volDb = +f.value; applyBus(r.id); d.textContent = fmtDb(p.volDb) + ' dB'; });
      mx.append(el('div', { class: 'strip bus' + (n ? '' : ' empty'), style: `--c:${r.color}` },
        el('div', { class: 'sname' }, r.code),
        el('div', { class: 'bus-name' }, r.name.split(' · ')[0]),
        el('div', { class: 'bus-n' }, n + (n === 1 ? ' pista' : ' pistas')),
        el('div', { class: 'fadarea' }, el('canvas', { class: 'smeter', 'data-smeter': 'bus:' + r.id, width: 14, height: 200 }), f),
        d,
        el('div', { class: 'sbtns' }, el('button', { class: 'mbtn m' + (p.mute ? ' on' : ''), title: 'Silenciar categoría', onclick: (e) => { e.stopPropagation(); commit(); p.mute = !p.mute; applyBus(r.id); renderMixer(); } }, 'M'))));
    });
    mx.append(el('div', { class: 'mix-sep' }));
    const mf = el('input', { type: 'range', class: 'vfader', min: -24, max: 12, step: 0.1, value: S.master.outDb });
    const mdb = el('div', { class: 'db' }, fmtDb(S.master.outDb) + ' dB');
    mf.addEventListener('pointerdown', () => commit());
    mf.addEventListener('input', () => { S.master.outDb = +mf.value; master.apply(S.master); mdb.textContent = fmtDb(S.master.outDb) + ' dB'; });
    mx.append(el('div', { class: 'strip master', style: '--c:var(--accent)', onclick: () => setView('master') },
      el('div', { class: 'sname' }, 'MÁSTER'),
      el('div', { class: 'inserts' }, ['EQ', 'Saturación', 'Compresor', 'Imagen', 'Limitador'].map((n) => el('div', { class: 'ins on' }, n))),
      el('div', { class: 'fadarea' }, el('canvas', { class: 'smeter', 'data-smeter': 'masterL', width: 14, height: 200 }), el('canvas', { class: 'smeter', 'data-smeter': 'masterR', width: 14, height: 200 }), mf),
      mdb));
  }

  /* =================== PANEL DE DISPOSITIVOS =================== */
  function drawEqCurve(cv, fx) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height; g.clearRect(0, 0, w, h);
    const c = ch(selTrack()); if (!c) return;
    const N = 120, freqs = new Float32Array(N), mag = new Float32Array(N), ph = new Float32Array(N), total = new Float32Array(N).fill(1);
    for (let i = 0; i < N; i++) freqs[i] = 20 * Math.pow(1000, i / (N - 1));
    // calcular con los valores objetivo (no los suavizados)
    const tmp = new OfflineAudioContext(1, 1, ctx.sampleRate);
    const mk = (type, f, gain, q) => { const b = tmp.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = gain; if (q) b.Q.value = q; return b; };
    const fl = [mk('lowshelf', 180, fx.eqLow), mk('peaking', 1200, fx.eqMid, 0.9), mk('highshelf', 6000, fx.eqHigh)];
    if (fx.filterType !== 'off') fl.push(mk(fx.filterType, Math.min(fx.filterFreq, ctx.sampleRate / 2 - 100), 0, fx.filterQ));
    for (const f of fl) { f.getFrequencyResponse(freqs, mag, ph); for (let i = 0; i < N; i++) total[i] *= mag[i]; }
    g.strokeStyle = '#262c3c'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    g.strokeStyle = '#00d9b0'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * w, y = h / 2 - clamp(gainToDb(total[i]), -24, 24) / 24 * (h / 2 - 3);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
  function renderDevices() {
    const box = $('#devices'); box.innerHTML = '';
    const t = selTrack();
    if (!t) { box.append(el('div', { class: 'dev-title' }, el('b', {}, 'Sin pista'), el('span', {}, 'Selecciona una pista'))); return; }
    // pestañas: el clip seleccionado (volumen, fundidos, bucle y capas de efectos) o la pista entera
    const fc = selClip(), clipHere = fc && fc.t === t;
    const tab = clipHere && S.devTab !== 'track' ? 'clip' : 'track';
    box.append(el('div', { class: 'dev-tabs' },
      el('button', { class: tab === 'clip' ? 'on' : '', disabled: !clipHere, title: clipHere ? 'Efectos y ajustes de este clip' : 'Selecciona un clip en el arreglo', onclick: () => { S.devTab = 'clip'; renderDevices(); } }, 'Clip'),
      el('button', { class: tab === 'track' ? 'on' : '', title: 'Efectos de toda la pista', onclick: () => { S.devTab = 'track'; renderDevices(); } }, 'Pista')));
    if (tab === 'clip' && window.SonoraClipFX) { SonoraClipFX.panel(box, t, fc.c); return; }
    const fx = t.fx;
    let eqcv;
    const set = (k) => (v) => { fx[k] = v; applyTrack(t); if (eqcv && /^(eq|filter)/.test(k)) drawEqCurve(eqcv, fx); };
    const K = (label, k, min, max, o = {}) => knob({ label, min, max, value: fx[k], def: defaultFx()[k], onStart: commit, onInput: set(k), ...o });
    const card = (title, on, ...kids) => el('div', { class: 'card' + (on ? ' on' : '') }, el('h4', {}, title), el('div', { class: 'kn' }, ...kids));
    box.append(el('div', { class: 'dev-title', style: `--c:${t.color}` }, el('b', {}, t.name), el('span', {}, `${t.clips.length} clips · cadena de inserts`), el('span', {}, 'Doble clic en perilla = reset')));
    eqcv = el('canvas', { class: 'eqcurve', width: 150, height: 50 });
    box.append(card('EQ 3 bandas', true,
      K('Graves', 'eqLow', -18, 18, { fmt: fmtDb, color: '#ffb020' }),
      K('Medios', 'eqMid', -18, 18, { fmt: fmtDb, color: '#ffb020' }),
      K('Agudos', 'eqHigh', -18, 18, { fmt: fmtDb, color: '#ffb020' }),
      el('div', { class: 'col' }, eqcv)));
    const ftype = el('select', {}, [['off', 'Apagado'], ['lowpass', 'Paso bajo'], ['highpass', 'Paso alto'], ['bandpass', 'Paso banda'], ['notch', 'Notch']].map(([v, n]) => el('option', { value: v, selected: fx.filterType === v }, n)));
    ftype.addEventListener('change', () => { commit(); fx.filterType = ftype.value; applyTrack(t); drawEqCurve(eqcv, fx); });
    box.append(card('Filtro', fx.filterType !== 'off',
      el('div', { class: 'col' }, ftype),
      K('Frecuencia', 'filterFreq', 30, 18000, { log: true, fmt: fmtHz, color: '#3aa0ff' }),
      K('Resonancia', 'filterQ', 0.1, 18, { log: true, color: '#3aa0ff' })));
    box.append(card('Saturación', fx.drive > 0, K('Drive', 'drive', 0, 1, { fmt: fmtPct, color: '#ff7a45' })));
    box.append(card('Compresor', fx.compRatio > 1.01,
      K('Umbral', 'compThresh', -60, 0, { fmt: (v) => v.toFixed(0) + 'dB', color: '#ff4d7d' }),
      K('Ratio', 'compRatio', 1, 20, { log: true, fmt: (v) => v.toFixed(1) + ':1', color: '#ff4d7d' })));
    const dsync = el('select', {}, [[0.25, '1/16'], [0.5, '1/8'], [0.75, '1/8 pt.'], [1, '1/4'], [1.5, '1/4 pt.'], [2, '1/2']].map(([v, n]) => el('option', { value: v, selected: fx.delayBeats === v }, n)));
    dsync.addEventListener('change', () => { commit(); fx.delayBeats = +dsync.value; applyTrack(t); });
    box.append(card('Delay sincronizado', fx.delayMix > 0,
      el('div', { class: 'col' }, dsync),
      K('Feedback', 'delayFb', 0, 0.9, { fmt: fmtPct, color: '#00d9b0' }),
      K('Mezcla', 'delayMix', 0, 1, { fmt: fmtPct, color: '#00d9b0' })));
    box.append(card('Reverb', fx.reverbMix > 0, K('Mezcla', 'reverbMix', 0, 1, { fmt: fmtPct, color: '#d05cff' })));
    box.append(card('Canal', true,
      knob({ label: 'Volumen', min: -60, max: 6, value: t.volDb, def: 0, fmt: fmtDb, onStart: commit, onInput: (v) => { t.volDb = v; applyTrack(t); } }),
      knob({ label: 'Pan', min: -1, max: 1, value: t.pan, def: 0, fmt: (v) => (Math.abs(v) < 0.02 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100)), onStart: commit, onInput: (v) => { t.pan = v; applyTrack(t); } })));
    if (Hooks.devicesExtra) Hooks.devicesExtra(box, t);
    requestAnimationFrame(() => drawEqCurve(eqcv, fx));
  }

  /* =================== EDITOR (diseño sonoro) =================== */
  function openEditor(clipId) {
    S.selClip = clipId; const f = findClip(clipId); if (f) S.selTrack = f.t.id;
    S.ed.s0 = 0; S.ed.s1 = 0;
    setView('editor'); renderDevices();
  }
  function edSizeCanvas(cv) {
    const r = cv.getBoundingClientRect();
    cv.width = Math.max(10, r.width * DPR()); cv.height = Math.max(10, r.height * DPR());
  }
  function renderEditor() {
    const f = selClip();
    $('#ed-empty').style.display = f ? 'none' : 'grid';
    if (!f) { renderVersions(); $('#ed-title').textContent = 'Editor de diseño sonoro'; $('#ed-info').textContent = 'Haz doble clic en un clip del arreglo para editarlo aquí.'; const cv = $('#ed-canvas'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); return; }
    const { t, c } = f, b = S.buffers[c.bufferId];
    $('#ed-title').textContent = c.name;
    renderVersions();
    const sel = Math.abs(S.ed.s1 - S.ed.s0) > 0.001;
    $('#ed-info').textContent = `Pista: ${t.name} · ${b.buffer.numberOfChannels === 2 ? 'Estéreo' : 'Mono'} · ${b.buffer.sampleRate} Hz · Duración ${c.duration.toFixed(3)}s` +
      (sel ? ` · Selección ${Math.min(S.ed.s0, S.ed.s1).toFixed(3)}–${Math.max(S.ed.s0, S.ed.s1).toFixed(3)}s (${Math.abs(S.ed.s1 - S.ed.s0).toFixed(3)}s)` : ' · Sin selección: las operaciones afectan a todo el clip');
    drawEditor();
  }
  function drawEditor(cursor) {
    const f = selClip(); if (!f) return;
    const cv = $('#ed-canvas'); edSizeCanvas(cv);
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, d = DPR();
    const { c } = f, b = S.buffers[c.bufferId];
    g.fillStyle = '#090b10'; g.fillRect(0, 0, w, h);
    // rejilla de tiempo
    const step = c.duration > 20 ? 5 : c.duration > 8 ? 1 : c.duration > 2 ? 0.5 : 0.1;
    g.font = `${10 * d}px JetBrains Mono, monospace`; g.fillStyle = '#4a5368';
    for (let s = 0; s <= c.duration; s += step) {
      const x = (s / c.duration) * w; g.fillStyle = '#1b2030'; g.fillRect(x, 0, 1, h);
      g.fillStyle = '#5b6377'; g.fillText(s.toFixed(step < 1 ? 1 : 0) + 's', x + 4 * d, 14 * d);
    }
    const nch = b.buffer.numberOfChannels, top = 22 * d;
    const lh = (h - top) / Math.max(1, nch);
    g.fillStyle = '#1f2433'; g.fillRect(0, top + lh * 0.5, w, 1);
    if (nch === 2) g.fillRect(0, top + lh * 1.5, w, 1);
    // ondas por canal
    for (let chn = 0; chn < nch; chn++) {
      const data = b.buffer.getChannelData(chn), sr = b.buffer.sampleRate;
      const y0 = top + chn * lh, mid = y0 + lh / 2;
      const grad = g.createLinearGradient(0, y0, 0, y0 + lh);
      grad.addColorStop(0, accentRgba(1, 1.35)); grad.addColorStop(0.5, accentRgba(1)); grad.addColorStop(1, '#00d9b0');
      g.fillStyle = grad;
      const spp = (c.duration * sr) / w;
      for (let x = 0; x < w; x++) {
        const s0 = Math.floor(c.offset * sr + x * spp), s1 = Math.max(s0 + 1, Math.floor(c.offset * sr + (x + 1) * spp));
        let mn = 0, mx = 0;
        const stepS = Math.max(1, Math.floor((s1 - s0) / 64));
        for (let s = s0; s < s1 && s < data.length; s += stepS) { const v = data[s]; if (v < mn) mn = v; if (v > mx) mx = v; }
        g.fillRect(x, mid - mx * lh * 0.46, 1, Math.max(1, (mx - mn) * lh * 0.46));
      }
      g.fillStyle = '#5b6377'; g.fillText(nch === 2 ? (chn ? 'R' : 'L') : 'M', 6 * d, y0 + 16 * d);
    }
    // fundidos de clip
    if (c.fadeIn > 0 || c.fadeOut > 0) {
      g.strokeStyle = 'rgba(255,176,32,.8)'; g.lineWidth = 1.5 * d; g.beginPath();
      g.moveTo(0, h); g.lineTo((c.fadeIn / c.duration) * w, top); g.lineTo(w - (c.fadeOut / c.duration) * w, top); g.lineTo(w, h); g.stroke();
    }
    // selección
    const a = Math.min(S.ed.s0, S.ed.s1), z = Math.max(S.ed.s0, S.ed.s1);
    if (z - a > 0.001) {
      g.fillStyle = 'rgba(0,217,176,.16)'; g.fillRect((a / c.duration) * w, 0, ((z - a) / c.duration) * w, h);
      g.fillStyle = '#00d9b0'; g.fillRect((a / c.duration) * w, 0, d, h); g.fillRect((z / c.duration) * w, 0, d, h);
    } else {
      g.fillStyle = 'rgba(0,217,176,.8)'; g.fillRect((a / c.duration) * w, 0, d, h);
    }
    if (cursor != null) { g.fillStyle = '#fff'; g.fillRect((cursor / c.duration) * w, 0, 2 * d, h); }
  }
  function edPointer(e) {
    const f = selClip(); if (!f) return;
    const cv = $('#ed-canvas'), r = cv.getBoundingClientRect();
    const tAt = (cx) => clamp(((cx - r.left) / r.width) * f.c.duration, 0, f.c.duration);
    S.ed.s0 = S.ed.s1 = tAt(e.clientX);
    if (e.shiftKey) { /* extender */ }
    const mv = (ev) => { S.ed.s1 = tAt(ev.clientX); renderEditor(); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); renderEditor(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    renderEditor();
  }
  function edPreview() {
    const f = selClip(); if (!f) return;
    edStop(); ctx.resume();
    const { t, c } = f, b = S.buffers[c.bufferId];
    let a = Math.min(S.ed.s0, S.ed.s1), z = Math.max(S.ed.s0, S.ed.s1);
    if (z - a < 0.01) { a = 0; z = c.duration; }
    const src = ctx.createBufferSource(); src.buffer = b.buffer;
    const chain = Hooks.clipChain ? Hooks.clipChain(ctx, c) : null;
    if (chain) { src.connect(chain.input); chain.output.connect(ch(t).input); } else src.connect(ch(t).input);
    const when = ctx.currentTime + 0.02;
    src.start(when, c.offset + a, z - a);
    S.ed.preview = { src, when, a, z, chain };
    src.onended = () => { if (S.ed.preview?.src === src) { S.ed.preview = null; drawEditor(); } };
  }
  function edStop() { if (S.ed.preview) { try { S.ed.preview.src.stop(); } catch (e) { /* */ } S.ed.preview = null; } }
  function newBuf(nch, len, sr) { return ctx.createBuffer(nch, Math.max(1, len), sr); }
  function sliceBuf(buf, s0, s1) {
    const out = newBuf(buf.numberOfChannels, s1 - s0, buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(s0, s1));
    return out;
  }
  function concatBufs(list, nch, sr) {
    const len = list.reduce((a, b) => a + b.length, 0);
    const out = newBuf(nch, len, sr); let o = 0;
    for (const b of list) { for (let c = 0; c < nch; c++) out.getChannelData(c).set(b.getChannelData(Math.min(c, b.numberOfChannels - 1)), o); o += b.length; }
    return out;
  }
  function forRange(buf, a, z, fn) { for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = a; i < z; i++) d[i] = fn(d[i], i, c, d); } }
  async function renderThrough(buf, build, extra = 0, rate = 1) {
    const sr = buf.sampleRate;
    const off = new OfflineAudioContext(Math.max(2, buf.numberOfChannels), Math.ceil((buf.length / rate) + extra * sr), sr);
    const src = off.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    build(off, src, off.destination); src.start(0);
    return off.startRendering();
  }
  const OPS = {
    crop: (b, a, z) => sliceBuf(b, a, z),
    cut: (b, a, z, all) => (all ? null : concatBufs([sliceBuf(b, 0, a), sliceBuf(b, z, b.length)], b.numberOfChannels, b.sampleRate)),
    silence: (b, a, z) => { forRange(b, a, z, () => 0); return b; },
    stutter: (b, a, z, all) => {
      if (all) return null;
      const seg = sliceBuf(b, a, z);
      return concatBufs([sliceBuf(b, 0, a), seg, seg, seg, seg, sliceBuf(b, z, b.length)], b.numberOfChannels, b.sampleRate);
    },
    normalize: (b, a, z) => {
      let p = 0; forRange(b, a, z, (v) => { if (Math.abs(v) > p) p = Math.abs(v); return v; });
      if (p > 0) { const g = 0.977 / p; forRange(b, a, z, (v) => v * g); }
      return b;
    },
    gainUp: (b, a, z) => { const g = dbToGain(3); forRange(b, a, z, (v) => v * g); return b; },
    gainDown: (b, a, z) => { const g = dbToGain(-3); forRange(b, a, z, (v) => v * g); return b; },
    fadeIn: (b, a, z, all) => {
      if (all) { a = 0; z = Math.min(b.length, Math.floor(b.sampleRate * 0.5)); }
      const n = z - a; forRange(b, a, z, (v, i) => v * Math.sin(((i - a) / n) * Math.PI / 2)); return b;
    },
    fadeOut: (b, a, z, all) => {
      if (all) { z = b.length; a = Math.max(0, z - Math.floor(b.sampleRate * 0.5)); }
      const n = z - a; forRange(b, a, z, (v, i) => v * Math.cos(((i - a) / n) * Math.PI / 2)); return b;
    },
    reverse: (b, a, z) => { for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c).subarray(a, z).reverse(); return b; },
    lofi: (b, a, z) => {
      const levels = 32, hold = 4;
      for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); let last = 0; for (let i = a; i < z; i++) { if ((i - a) % hold === 0) last = Math.round(d[i] * levels) / levels; d[i] = last; } }
      return b;
    },
    dc: (b, a, z) => {
      for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); let m = 0; for (let i = a; i < z; i++) m += d[i]; m /= Math.max(1, z - a); for (let i = a; i < z; i++) d[i] -= m; }
      return b;
    },
    denoise: (b, a, z) => {
      // puerta de ruido: umbral a partir del 10% más silencioso
      const win = 512, env = [];
      for (let i = a; i < z; i += win) { let s = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let k = i; k < Math.min(z, i + win); k++) s += d[k] * d[k]; } env.push(Math.sqrt(s / (win * b.numberOfChannels))); }
      const sorted = [...env].sort((x, y) => x - y), floor = sorted[Math.floor(sorted.length * 0.1)] || 0, th = floor * 2.5 + 1e-4;
      let g = 1;
      for (let w = 0; w < env.length; w++) {
        const target = env[w] > th ? 1 : 0.03;
        for (let k = 0; k < win; k++) {
          const i = a + w * win + k; if (i >= z) break;
          g += (target - g) * (target > g ? 0.02 : 0.002);
          for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c)[i] *= g;
        }
      }
      return b;
    },
    mono: (b, a, z) => {
      if (b.numberOfChannels < 2) return b;
      const L = b.getChannelData(0), R = b.getChannelData(1);
      for (let i = a; i < z; i++) { const m = (L[i] + R[i]) / 2; L[i] = m; R[i] = m; }
      return b;
    },
    phase: (b, a, z) => { forRange(b, a, z, (v) => -v); return b; },
    pitchUp1: (b) => renderThrough(b, (c, s, d) => s.connect(d), 0, Math.pow(2, 1 / 12)),
    pitchDown1: (b) => renderThrough(b, (c, s, d) => s.connect(d), 0, Math.pow(2, -1 / 12)),
    /* tono sin deformar: phase vocoder (misma duración), opcionalmente conservando formantes */
    pitchKeep: async (b, a, z, all, st) => {
      const formants = !!$('#ed-formants')?.checked;
      toast(`Cambiando el tono ${st > 0 ? '+' : ''}${st}…`);
      if (all) return SonoraDSP.pitchTempo(b, st, 1, null, { formants });
      const seg = await SonoraDSP.pitchTempo(sliceBuf(b, a, z), st, 1, null, { formants });
      const fadeN = Math.min(256, Math.floor((z - a) / 4));
      for (let c = 0; c < b.numberOfChannels; c++) {
        const d = b.getChannelData(c), sd = seg.getChannelData(Math.min(c, seg.numberOfChannels - 1));
        for (let i = 0; i < z - a; i++) { const w = i < fadeN ? i / fadeN : i > z - a - fadeN ? (z - a - i) / fadeN : 1; d[a + i] = d[a + i] * (1 - w) + (sd[i] || 0) * w; }
      }
      return b;
    },
    pitchUp12: (b) => renderThrough(b, (c, s, d) => s.connect(d), 0, 2),
    pitchDown12: (b) => renderThrough(b, (c, s, d) => s.connect(d), 0, 0.5),
    reverb: (b) => renderThrough(b, (c, s, d) => {
      const cv = c.createConvolver(); cv.buffer = Engine.makeImpulse(c, 3, 2.4);
      const wet = c.createGain(); wet.gain.value = 0.45; s.connect(d); s.connect(cv); cv.connect(wet); wet.connect(d);
    }, 3),
    reverseReverb: async (b) => {
      const r = OPS.reverse(b, 0, b.length);
      const wet = await renderThrough(r, (c, s, d) => {
        const cv = c.createConvolver(); cv.buffer = Engine.makeImpulse(c, 3, 2.4);
        const g = c.createGain(); g.gain.value = 0.7; const dry = c.createGain(); dry.gain.value = 0.9;
        s.connect(dry); dry.connect(d); s.connect(cv); cv.connect(g); g.connect(d);
      }, 3);
      return OPS.reverse(wet, 0, wet.length);
    },
  };
  const OP_NAMES = { crop: 'Recortado', cut: 'Selección eliminada', silence: 'Silenciado', stutter: 'Stutter', normalize: 'Normalizado', gainUp: '+3 dB', gainDown: '−3 dB', fadeIn: 'Fade in', fadeOut: 'Fade out', reverse: 'Invertido', lofi: 'Lo‑Fi', dc: 'DC eliminado', denoise: 'Puerta de ruido aplicada', mono: 'Convertido a mono', phase: 'Fase invertida', pitchUp1: '+1 semitono', pitchDown1: '−1 semitono', pitchUp12: 'Cinta rápida', pitchDown12: 'Cinta lenta', reverb: 'Reverb impresa', reverseReverb: 'Reverb invertida' };
  /* =================== VERSIONES (edición no destructiva) ===================
   * Cada operación crea una versión nueva del audio; las anteriores, incluida la
   * original, se conservan en el clip y se puede volver a cualquiera. */
  function ensureVersions(c) {
    if (!c.versions) { c.versions = [{ bufferId: c.bufferId, offset: c.offset, duration: c.duration, label: 'Original' }]; c.vi = 0; }
    return c.versions;
  }
  function useVersion(c, i) {
    const v = ensureVersions(c)[i]; if (!v || !S.buffers[v.bufferId]) return toast('Esa versión no está disponible');
    commit();
    Object.assign(c, { bufferId: v.bufferId, offset: v.offset, duration: v.duration, vi: i });
    if (v.start != null) c.start = v.start; // tomas grabadas: cada una conserva su posición
    c.fadeIn = Math.min(c.fadeIn, c.duration / 2); c.fadeOut = Math.min(c.fadeOut, c.duration / 2);
    S.ed.s0 = S.ed.s1 = 0;
    renderAll(); if (S.playing) restartPlayback();
    toast(i === 0 ? 'Volviste al audio original' : 'Versión: ' + v.label);
  }
  function renderVersions() {
    const box = $('#ed-versions'); if (!box) return;
    box.innerHTML = '';
    const f = selClip(); if (!f) return;
    const c = f.c, vs = c.versions || [{ label: 'Original' }], cur = c.vi ?? 0;
    box.append(...[el('span', { class: 'mini', title: 'Las ediciones nunca borran el audio: cada una crea una versión nueva' }, 'Versiones'),
      ...vs.map((v, i) => el('button', { class: 'ver' + (i === cur ? ' on' : ''), title: i === cur ? 'Versión actual' : 'Volver a esta versión', onclick: () => i !== cur && useVersion(c, i) }, `${i}. ${v.label}`)),
      cur !== 0 ? el('button', { class: 'btn small ghost', onclick: () => useVersion(c, 0) }, '↺ Volver al original') : null,
      el('span', { class: 'dim ver-note' }, vs.length > 1 ? 'Nada se borra: puedes volver a cualquier versión.' : 'Edición no destructiva: el audio original siempre se conserva.')].filter(Boolean));
  }
  async function edApply(op) {
    const f = selClip(); if (!f) return toast('Abre un clip en el editor primero');
    edStop();
    let stArg = 0;
    if (op.startsWith('pt:')) { stArg = +op.slice(3); op = 'pitchKeep'; }
    const { c } = f, b = S.buffers[c.bufferId], sr = b.buffer.sampleRate;
    const base = sliceBuf(b.buffer, Math.floor(c.offset * sr), Math.floor((c.offset + c.duration) * sr));
    let a = Math.floor(Math.min(S.ed.s0, S.ed.s1) * sr), z = Math.floor(Math.max(S.ed.s0, S.ed.s1) * sr);
    const all = z - a < sr * 0.002;
    if (all) { a = 0; z = base.length; }
    a = clamp(a, 0, base.length); z = clamp(z, a, base.length);
    let res;
    try { res = await (OPS[op] || SonoraFX.OPS[op])(base, a, z, all, stArg); } catch (e) { return toast('No se pudo aplicar: ' + e.message); }
    if (!res) return toast('Esta operación necesita una selección');
    commit();
    const prevStartSec = c.start * spb();
    const label = op === 'pitchKeep' ? `Tono ${stArg > 0 ? '+' : ''}${stArg}${$('#ed-formants')?.checked ? ' (formantes)' : ''}` : (OP_NAMES[op] || SFX_NAMES[op] || op) + (all ? '' : ' (selección)');
    const id = addBuffer(c.name, res, 'Ediciones', true);
    const vs = ensureVersions(c);
    vs.push({ bufferId: id, offset: 0, duration: res.duration, label });
    c.vi = vs.length - 1;
    c.bufferId = id; c.offset = 0; c.duration = res.duration;
    c.fadeIn = Math.min(c.fadeIn, c.duration / 2); c.fadeOut = Math.min(c.fadeOut, c.duration / 2);
    c.start = prevStartSec / spb();
    if (op === 'crop') { S.ed.s0 = S.ed.s1 = 0; }
    if (op === 'cut' || op === 'stutter') { S.ed.s1 = S.ed.s0 = Math.min(S.ed.s0, S.ed.s1); }
    if (/^pitch(Up|Down)|reverb|reverseReverb/.test(op)) { S.ed.s0 = S.ed.s1 = 0; }
    renderAll(); if (S.playing) restartPlayback();
    toast(label + ' · versión ' + c.vi + ' (el original se conserva)');
  }
  const SFX_NAMES = { loopify: 'Loop sin costura', pitchKeepDown: 'Tono −3', pitchKeepUp: 'Tono +3', vozTinieblas: 'Voz de tinieblas', vozCelestial: 'Voz celestial', vozNarrador: 'Voz de narrador', vozFuera: 'Voz fuera de escena', vozEco: 'Eco' };

  /* =================== MÁSTER UI =================== */
  /* Inserts del máster (orden fijo de procesamiento). Cada uno se puede puentear sin perder sus ajustes. */
  const INSERTS = [
    { id: 'eq', name: 'EQ máster', type: 'EQ 3 bandas', neutral: { eqLow: 0, eqMid: 0, eqHigh: 0 } },
    { id: 'sat', name: 'Saturación', type: 'Saturador de cinta', neutral: { sat: 0 } },
    { id: 'comp', name: 'Compresor de bus', type: 'Dinámica', neutral: { compRatio: 1 } },
    { id: 'width', name: 'Imagen estéreo', type: 'M/S', neutral: { width: 1 } },
    { id: 'limit', name: 'Limitador', type: 'Maximizador', neutral: { ceiling: 0 } },
  ];
  // el motor siempre recibe los parámetros efectivos (los puenteados, en neutro)
  const rawApply = master.apply;
  function effectiveMaster(p) { const by = p.bypass || {}; const eff = { ...p }; INSERTS.forEach((x) => { if (by[x.id]) Object.assign(eff, x.neutral); }); return eff; }
  master.apply = (p) => rawApply(effectiveMaster(p));
  let ptSel = 'eq';
  function renderMaster() {
    const m = S.master; m.bypass = m.bypass || {};
    const set = (k) => (v) => { m[k] = v; master.apply(m); const ps = $('#master-preset'); if (ps) ps.value = ''; };
    const K = (label, k, min, max, o = {}) => knob({ label, min, max, value: m[k], def: MASTER_DEFAULT[k], onStart: commit, onInput: set(k), ...o });
    // tira: inserts A–E
    const ins = $('#pt-inserts'); ins.innerHTML = '';
    INSERTS.forEach((x, i) => {
      const by = !!m.bypass[x.id];
      ins.append(el('div', { class: 'pt-slot' + (ptSel === x.id ? ' sel' : '') + (by ? ' byp' : '') },
        el('span', { class: 'pt-letter' }, 'ABCDE'[i]),
        el('button', { class: 'pt-plug', title: `Abrir ${x.name}`, onclick: () => { ptSel = x.id; renderMaster(); } }, x.name),
        el('button', { class: 'pt-pow' + (by ? '' : ' on'), title: by ? 'Puenteado: clic para activarlo' : 'Activo: clic para puentearlo (bypass)', onclick: () => { commit(); m.bypass[x.id] = !by; master.apply(m); renderMaster(); } }, '⏻')));
    });
    // fader de salida
    const fd = $('#pt-fader'), fv = $('#pt-vol-val');
    fd.value = m.outDb; fv.textContent = (m.outDb > 0 ? '+' : '') + (+m.outDb).toFixed(1);
    fd.onpointerdown = () => commit();
    fd.oninput = () => { m.outDb = +fd.value; master.apply(m); fv.textContent = (m.outDb > 0 ? '+' : '') + m.outDb.toFixed(1); const ps = $('#master-preset'); if (ps) ps.value = ''; };
    fd.ondblclick = () => { commit(); m.outDb = 0; master.apply(m); renderMaster(); };
    // ventana del plugin seleccionado
    const x = INSERTS.find((i) => i.id === ptSel), idx = INSERTS.indexOf(x), by = !!m.bypass[x.id];
    const knobs = {
      eq: () => [K('Graves', 'eqLow', -12, 12, { fmt: fmtDb, color: '#ffb020' }), K('Medios', 'eqMid', -12, 12, { fmt: fmtDb, color: '#ffb020' }), K('Agudos', 'eqHigh', -12, 12, { fmt: fmtDb, color: '#ffb020' })],
      sat: () => [K('Calidez', 'sat', 0, 1, { fmt: fmtPct, color: '#ff7a45' })],
      comp: () => [K('Umbral', 'compThresh', -40, 0, { fmt: (v) => v.toFixed(0) + 'dB', color: '#ff4d7d' }), K('Ratio', 'compRatio', 1, 10, { log: true, fmt: (v) => v.toFixed(1) + ':1', color: '#ff4d7d' }),
        K('Ataque', 'compAttack', 0.001, 0.2, { log: true, fmt: (v) => Math.round(v * 1000) + 'ms', color: '#ff4d7d' }), K('Release', 'compRelease', 0.03, 1, { log: true, fmt: (v) => Math.round(v * 1000) + 'ms', color: '#ff4d7d' })],
      width: () => [K('Ancho', 'width', 0, 2, { fmt: fmtPct, color: '#3aa0ff' })],
      limit: () => [K('Techo', 'ceiling', -12, 0, { fmt: (v) => v.toFixed(1) + 'dB', color: '#00d9b0' })],
    };
    const win = $('#master-chain'); win.innerHTML = '';
    win.append(el('div', { class: 'pt-win' + (by ? ' byp' : '') },
      el('div', { class: 'pt-win-bar' },
        el('span', { class: 'pt-letter' }, 'ABCDE'[idx]), el('b', {}, x.name), el('span', { class: 'dim' }, x.type),
        el('span', { class: 'grow' }),
        el('button', { class: 'btn small' + (by ? '' : ' on'), onclick: () => { commit(); m.bypass[x.id] = !by; master.apply(m); renderMaster(); } }, by ? 'Puenteado' : 'Activo'),
        el('button', { class: 'icon-btn', title: 'Insert anterior', onclick: () => { ptSel = INSERTS[(idx + 4) % 5].id; renderMaster(); } }, '◀'),
        el('button', { class: 'icon-btn', title: 'Insert siguiente', onclick: () => { ptSel = INSERTS[(idx + 1) % 5].id; renderMaster(); } }, '▶')),
      el('div', { class: 'kn pt-knobs' }, ...knobs[x.id]())));
  }

  /* =================== MEDIDORES / ESPECTRO =================== */
  const tdBuf = new Float32Array(2048);
  function levels(an) {
    an.getFloatTimeDomainData(tdBuf);
    let pk = 0, sum = 0;
    for (let i = 0; i < tdBuf.length; i++) { const v = tdBuf[i]; const a = Math.abs(v); if (a > pk) pk = a; sum += v * v; }
    return { peak: pk, rms: Math.sqrt(sum / tdBuf.length) };
  }
  const meterNorm = (db) => clamp((db + 60) / 66, 0, 1);
  const lvl = {};
  function drawMeter(cv, v) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.fillStyle = '#07090d'; g.fillRect(0, 0, w, h);
    const y = h - v * h;
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#00d9b0'); grad.addColorStop(0.75, '#b8f060'); grad.addColorStop(0.9, '#ffb020'); grad.addColorStop(1, '#ff4d7d');
    g.fillStyle = grad; g.fillRect(0, y, w, h - y);
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let yy = 0; yy < h; yy += 4) g.fillRect(0, yy, w, 1);
    g.fillStyle = '#ff4d7d'; g.fillRect(0, h - meterNorm(0) * h, w, 1);
  }
  function drawSpectrum(cv, an, fill) {
    const d = DPR(), r = cv.getBoundingClientRect();
    if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    const n = an.frequencyBinCount, data = an._f || (an._f = new Float32Array(n));
    an.getFloatFrequencyData(data);
    g.clearRect(0, 0, w, h);
    g.font = `${10 * d}px JetBrains Mono, monospace`;
    [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => {
      const x = (Math.log(f / 20) / Math.log(1000)) * w;
      g.fillStyle = '#161b27'; g.fillRect(x, 0, 1, h);
      g.fillStyle = '#3c4458'; g.fillText(fmtHz(f), x + 3 * d, h - 5 * d);
    });
    for (let db = -90; db <= 0; db += 15) { const y = h - ((db + 100) / 100) * h; g.fillStyle = '#131824'; g.fillRect(0, y, w, 1); }
    const sr = ctx.sampleRate;
    g.beginPath();
    for (let x = 0; x <= w; x += d) {
      const f0 = 20 * Math.pow(1000, x / w), f1 = 20 * Math.pow(1000, (x + d) / w);
      const fi = (f0 / (sr / 2)) * n, i0 = Math.floor(fi), i1 = Math.floor((f1 / (sr / 2)) * n);
      let m = -200;
      if (i1 <= i0 + 1) { const fr = fi - i0; m = data[Math.min(n - 1, i0)] * (1 - fr) + data[Math.min(n - 1, i0 + 1)] * fr; }
      else for (let i = i0; i < i1 && i < n; i++) if (data[i] > m) m = data[i];
      const y = h - clamp((m + 100) / 100, 0, 1) * h;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.lineTo(w, h); g.lineTo(0, h); g.closePath();
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, fill[0]); grad.addColorStop(1, fill[1]);
    g.fillStyle = grad; g.fill();
    g.strokeStyle = fill[2]; g.lineWidth = 1.5 * d; g.stroke();
  }
  let peakHold = -Infinity, holdTime = 0;
  function updateMeters() {
    for (const t of S.tracks) {
      const l = levels(ch(t).analyser);
      const v = meterNorm(gainToDb(l.peak));
      lvl[t.id] = Math.max(v, (lvl[t.id] || 0) * 0.9);
    }
    ROLES.forEach((r) => { const l = levels(buses[r.id].analyser); lvl['bus:' + r.id] = Math.max(meterNorm(gainToDb(l.peak)), (lvl['bus:' + r.id] || 0) * 0.9); });
    $$('[data-meter]').forEach((i) => { i.style.height = (lvl[i.dataset.meter] || 0) * 100 + '%'; });
    const L = levels(master.anL), R = levels(master.anR);
    lvl.mL = Math.max(meterNorm(gainToDb(L.peak)), (lvl.mL || 0) * 0.9);
    lvl.mR = Math.max(meterNorm(gainToDb(R.peak)), (lvl.mR || 0) * 0.9);
    if (S.view === 'mixer') {
      $$('canvas[data-smeter]').forEach((cv) => {
        const k = cv.dataset.smeter;
        const r = cv.getBoundingClientRect(); if (cv.height !== Math.round(r.height)) cv.height = Math.max(10, Math.round(r.height));
        drawMeter(cv, k === 'masterL' ? lvl.mL : k === 'masterR' ? lvl.mR : lvl[k] || 0);
      });
    }
    if (S.view === 'master') {
      drawSpectrum($('#master-spectrum'), master.analyser, [accentRgba(.55), 'rgba(0,217,176,.05)', accentRgba(1, 1.35)]);
      const cv = $('#master-meter'), r = cv.getBoundingClientRect();
      if (cv.height !== Math.round(r.height)) cv.height = Math.max(10, Math.round(r.height));
      const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
      const half = document.createElement('canvas'); half.width = 30; half.height = cv.height;
      drawMeter(half, lvl.mL); g.drawImage(half, 4, 0);
      drawMeter(half, lvl.mR); g.drawImage(half, 40, 0);
      g.fillStyle = '#5b6377'; g.font = '10px JetBrains Mono'; g.fillText('L', 15, cv.height - 4); g.fillText('R', 51, cv.height - 4);
      const pk = gainToDb(Math.max(L.peak, R.peak)), rms = gainToDb((L.rms + R.rms) / 2);
      const now = performance.now();
      if (pk > peakHold || now - holdTime > 3000) { peakHold = pk; holdTime = now; }
      $('#ro-peak').textContent = pk < -90 ? '-∞' : pk.toFixed(1) + ' dB';
      $('#ro-rms').textContent = rms < -90 ? '-∞' : rms.toFixed(1) + ' dB';
      $('#ro-hold').textContent = peakHold < -90 ? '-∞' : peakHold.toFixed(1) + ' dB';
      $('#ro-hold').style.color = peakHold > -0.1 ? '#ff4d7d' : '';
    }
    if (S.view === 'editor') {
      const f = selClip();
      if (f) drawSpectrum($('#ed-spectrum'), ch(f.t).analyser, ['rgba(0,217,176,.5)', 'rgba(0,217,176,.03)', '#00d9b0']);
    }
  }

  /* =================== BUCLE PRINCIPAL =================== */
  function tick() {
    if (S.playing) {
      let b = curBeat();
      if (S.loop.on && S.loop.end > S.loop.start && b >= S.loop.end) {
        if (S.recording) stopRecording(S.startCtx + (S.loop.end - S.startBeat) * spb()); // punch out
        seek(S.loop.start); b = S.loop.start;
      }
      S.posBeat = b;
      updatePlayhead(); drawRuler();
    }
    updateTime(); updateMeters(); updateSessionStates();
    if (S.view === 'editor' && S.ed.preview) {
      const p = S.ed.preview, t = ctx.currentTime - p.when;
      if (t >= 0) drawEditor(p.a + Math.min(t, p.z - p.a));
    }
    requestAnimationFrame(tick);
  }

  /* =================== EVENTOS =================== */
  function bind() {
    $('#t-play').onclick = () => (S.playing ? pause() : play());
    $('#t-stop').onclick = stop;
    $('#t-home').onclick = () => { seek(0); updateTime(); $('#arr-scroll').scrollLeft = 0; drawRuler(); };
    $('#t-rec').onclick = toggleRecord;
    $('#t-loop').onclick = () => { S.loop.on = !S.loop.on; updateTransportUI(); renderLoopRegion(); };
    $('#t-metro').onclick = () => { S.metronome = !S.metronome; S.nextClick = Math.ceil(curBeat() - 1e-6); updateTransportUI(); };
    $('#bpm').onchange = (e) => {
      const v = clamp(+e.target.value || 100, 40, 240); e.target.value = v;
      const b = curBeat(); S.bpm = v; applyAll();
      if (S.playing) { stopClips(); S.startCtx = ctx.currentTime + 0.03; S.startBeat = b; startClips(); }
      renderAll(); toast(`Tempo: ${v} BPM`);
    };
    $('#sig').onchange = (e) => { S.sig = +e.target.value; renderAll(); };
    $('#quant').onchange = (e) => { S.quant = +e.target.value; };
    $('#snap').onchange = (e) => { S.snap = e.target.value === 'bar' ? 'bar' : +e.target.value; };
    $('#zoom').oninput = (e) => setZoom(+e.target.value);
    $$('#views button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
    $('#btn-undo').onclick = undo; $('#btn-redo').onclick = redo;
    const UI = window.SoliUI, mixDone = (d) => 'Mezcla exportada · ' + d;
    UI.bind($('#btn-export'), exportMix, { busy: 'Exportando…', done: 'Exportada', toast: false, after: (d) => d && toast('✓ ' + mixDone(d)) });
    UI.bind($('#btn-export2'), exportMix, { busy: 'Exportando la mezcla…', done: mixDone });
    UI.bind($('#btn-stems'), exportStems, { busy: 'Exportando stems…', done: (r) => r });
    UI.bind($('#btn-stems-role'), exportRoleStems, { busy: 'Exportando…', done: (r) => r });
    $('#btn-help').onclick = () => $('#help').classList.remove('hidden');
    $('#help-close').onclick = () => $('#help').classList.add('hidden');
    $('#help').onclick = (e) => { if (e.target.id === 'help') $('#help').classList.add('hidden'); };
    const addT = () => { if (!Hooks.canCreate()) return toast('No tienes permiso para crear pistas'); commit(); const t = createTrack('Pista ' + (S.tracks.length + 1), { role: roleOf(S.tracks.find((x) => x.id === S.selTrack)?.role).id }); S.selTrack = t.id; renderAll(); };
    $('#btn-add-track').onclick = addT; $('#btn-add-track2').onclick = addT;
    $('#btn-stop-all').onclick = () => stopAllSession(nextQuantTime());
    $('#btn-capture').onclick = captureScene;
    $('#btn-split').onclick = splitAtCursor; $('#btn-dup').onclick = duplicateClip; $('#btn-del').onclick = deleteClip;
    $('#btn-edit').onclick = () => (S.selClip ? openEditor(S.selClip) : toast('Selecciona un clip'));
    $('#ed-goarr').onclick = () => setView('arrange'); $('#arr-import').onclick = () => $('#file-input').click();
    $('#file-input').onchange = async (e) => { await importFiles(e.target.files); e.target.value = ''; };
    $('#folder-input').onchange = async (e) => { const n = e.target.files.length; if (n > 300 && !confirm(`La carpeta tiene ${n} archivos. ¿Importarlos todos?`)) return; await importFiles(e.target.files); e.target.value = ''; };
    $('#lib-search').oninput = renderLibrary;
    window.SoliUI.bind($('#btn-regen'), regenLibrary, { busy: 'Ajustando…', done: (r) => r });
    const lib = $('#lib-list');
    lib.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); lib.classList.add('dragover'); } });
    lib.addEventListener('dragleave', () => lib.classList.remove('dragover'));
    lib.addEventListener('drop', (e) => { e.preventDefault(); lib.classList.remove('dragover'); if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files); });
    $('#ruler').addEventListener('pointerdown', rulerPointer);
    $('#arr-scroll').addEventListener('scroll', drawRuler);
    $('#arr-scroll').addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(S.ppb * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX); }
    }, { passive: false });
    $('#ed-canvas').addEventListener('pointerdown', edPointer);
    $('#ed-play').onclick = edPreview; $('#ed-stop').onclick = () => { edStop(); drawEditor(); };
    $('#ed-selall').onclick = () => { const f = selClip(); if (f) { S.ed.s0 = 0; S.ed.s1 = f.c.duration; renderEditor(); } };
    $$('#ed-tools button[data-op]').forEach((b) => (b.onclick = () => { b.closest('details')?.removeAttribute('open'); edApply(b.dataset.op); }));
    // menús desplegables: uno abierto a la vez; se cierran al hacer clic fuera
    $$('details.ed-menu').forEach((d) => d.addEventListener('toggle', () => { if (d.open) $$('details.ed-menu').forEach((o) => o !== d && o.removeAttribute('open')); }));
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('details.ed-menu')) $$('details.ed-menu[open]').forEach((d) => d.removeAttribute('open')); });
    $('#master-preset').onchange = (e) => { const sel = e.target; if (!sel.value) return; {
      commit(); S.master = { ...PRESETS[sel.value] }; master.apply(S.master); renderMaster();
      toast('Preset: ' + sel.selectedOptions[0].textContent);
    } };
    window.addEventListener('resize', () => { resizeRuler(); if (S.view === 'editor') drawEditor(); });
    document.addEventListener('keydown', onKey);
  }
  function setZoom(v, anchorX) {
    const sc = $('#arr-scroll');
    const ax = anchorX != null ? anchorX - sc.getBoundingClientRect().left : (sc.clientWidth - HEADER_W) / 2;
    const beatAtAnchor = (sc.scrollLeft + ax) / S.ppb;
    S.ppb = clamp(v, 8, 200); $('#zoom').value = S.ppb;
    renderArrange();
    sc.scrollLeft = Math.max(0, beatAtAnchor * S.ppb - ax);
    drawRuler();
  }
  function onKey(e) {
    const tag = e.target.tagName;
    if (tag === 'INPUT' && e.target.type !== 'range' || tag === 'SELECT' || e.target.isContentEditable) return;
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    // Enter sobre un control del header con foco de teclado: lo activa (no dispara el atajo de la vista). Espacio sigue siendo transporte / GO.
    if (k === 'Enter' && !mod && e.target.closest?.('.topbar, .viewbar') && e.target.matches('button, [role=button], [role=menuitem]')) return;
    if (!$('#help').classList.contains('hidden') && k !== 'Escape' && k !== '?') return;
    if (Views[S.view]?.onKey && (!mod || Views[S.view].modKeys) && Views[S.view].onKey(e)) return;
    if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown') && ['arrange', 'mixer'].includes(S.view) && selTrack()) { e.preventDefault(); const t = selTrack(); moveTrack(t, S.tracks.indexOf(t) + (k === 'ArrowUp' ? -1 : 1)); return; }
    if (k === ' ') { e.preventDefault(); S.playing ? pause() : play(); }
    else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (mod && k.toLowerCase() === 'd') { e.preventDefault(); duplicateClip(); }
    else if (mod) return;
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); deleteClip(); }
    else if (k === 'Home') { seek(0); }
    else if (k === 'r' || k === 'R') toggleRecord();
    else if (k === 'l' || k === 'L') $('#t-loop').click();
    else if (k === 'm' || k === 'M') $('#t-metro').click();
    else if (k === 's' || k === 'S') splitAtCursor();
    else if (k === 'e' || k === 'E') $('#btn-edit').click();
    else if (k === '+' || k === '=') setZoom(S.ppb * 1.25);
    else if (k === '-') setZoom(S.ppb / 1.25);
    else if (k === '?') $('#help').classList.toggle('hidden');
    else if (k === 'Escape') { $('#help').classList.add('hidden'); selectClip(null); }
    else if (/^[0-9]$/.test(k) && !e.altKey) { const v = [null, 'arrange', 'mixer', 'editor', 'master', 'production', 'design', 'show', 'live', 'score'][+k]; if (v && (Views[v] || ['arrange', 'mixer', 'editor', 'master'].includes(v))) setView(v); }
  }

  /* =================== BIBLIOTECA / DEMO =================== */
  async function loadLibrary(onProgress) {
    const lib = await Engine.generateLibrary(S.bpm, onProgress);
    const ids = {};
    lib.forEach((x) => { ids[x.name] = addBuffer(x.name, x.buffer, x.cat, false, `lib:${x.name}@${S.bpm}`); });
    S.libBpms.add(S.bpm);
    renderLibrary();
    return ids;
  }
  async function regenLibrary() {
    Object.values(S.buffers).forEach((b) => { if (['Loops', 'Texturas', 'Percusión', 'FX Cinemáticos'].includes(b.cat)) b.hidden = true; });
    const ids = await loadLibrary();
    // actualiza slots de sesión que apunten a loops con el mismo nombre
    S.tracks.forEach((t) => t.slots.forEach((s, i) => { if (s && ids[s.name]) t.slots[i] = { ...s, bufferId: ids[s.name] }; }));
    renderAll(); return `Biblioteca a ${S.bpm} BPM`;
  }
  function buildDemo(ids) {
    const bar = S.sig;
    const drums = createTrack('Percusión', { color: '#ffb020', volDb: -4, fx: { compThresh: -18, compRatio: 3, reverbMix: 0.12 } });
    const taiko = createTrack('Taikos', { color: '#ff7a45', volDb: -5, fx: { reverbMix: 0.25, eqLow: 3 } });
    const bass = createTrack('Bajo', { color: '#00d9b0', volDb: -6, fx: { drive: 0.25, filterType: 'lowpass', filterFreq: 1800 } });
    const strings = createTrack('Cuerdas', { color: '#3aa0ff', volDb: -9, pan: -0.15, fx: { reverbMix: 0.3, delayMix: 0.15 } });
    const pad = createTrack('Pad', { color: '#8b6cff', volDb: -8, pan: 0.1, fx: { reverbMix: 0.45, eqHigh: -3 } });
    const fx = createTrack('FX Cinemáticos', { role: 'sfx', color: '#ff4d7d', volDb: -5, fx: { reverbMix: 0.2 } });
    pad.clips.push(makeClip(ids['Pad Cm (4 compases)'], 0, { fadeIn: 1.5 }), makeClip(ids['Pad Cm (4 compases)'], 4 * bar), makeClip(ids['Pad Cm (4 compases)'], 8 * bar, { fadeOut: 2 }));
    const drone = createTrack('Atmósfera', { role: 'amb', color: '#d05cff', volDb: -12, fx: { reverbMix: 0.35 } });
    drone.clips.push(makeClip(ids['Drone Oscuro'], 0, { fadeIn: 2, fadeOut: 2 }));
    for (let b = 4; b < 12; b++) strings.clips.push(makeClip(ids['Ostinato Cuerdas'], b * bar));
    for (let b = 6; b < 12; b++) bass.clips.push(makeClip(ids['Bajo Pulsante'], b * bar));
    for (let b = 8; b < 12; b++) drums.clips.push(makeClip(ids['Beat Cinemático'], b * bar));
    for (let b = 6; b < 12; b++) taiko.clips.push(makeClip(ids['Taikos Épicos'], b * bar));
    const riserBeats = 4 / spb();
    fx.clips.push(makeClip(ids['Riser 4s'], 8 * bar - riserBeats), makeClip(ids['Impacto Cinemático'], 8 * bar), makeClip(ids['Whoosh'], 4 * bar - 0.5 / spb()), makeClip(ids['Braaam'], 12 * bar));
    // escenas de sesión
    const sl = (t, i, name) => { t.slots[i] = { bufferId: ids[name], name }; };
    sl(drums, 1, 'Hats 16avos'); sl(drums, 2, 'Beat Cinemático'); sl(drums, 3, 'Beat Cinemático');
    sl(taiko, 2, 'Taikos Épicos'); sl(taiko, 3, 'Taikos Épicos');
    sl(bass, 1, 'Bajo Pulsante'); sl(bass, 2, 'Bajo Pulsante'); sl(bass, 3, 'Bajo Pulsante');
    sl(strings, 0, 'Arpegio Cm'); sl(strings, 1, 'Ostinato Cuerdas'); sl(strings, 2, 'Ostinato Cuerdas'); sl(strings, 3, 'Arpegio Cm');
    sl(pad, 0, 'Pad Cm (4 compases)'); sl(pad, 1, 'Pad Cm (4 compases)'); sl(pad, 3, 'Pad Cm (4 compases)');
    S.loop = { on: false, start: 4 * bar, end: 12 * bar };
    S.selTrack = drums.id;
    applyAll();
  }

  function resumeAudio() {
    if (ctx.state === 'running') return;
    try { ctx.resume().catch(() => {}); } catch (e) { /* */ }
    if (resumeAudio.armed) return;
    resumeAudio.armed = true;
    const on = () => { ctx.resume().catch(() => {}); if (ctx.state === 'running') ['pointerdown', 'keydown'].forEach((ev) => window.removeEventListener(ev, on, true)); };
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, on, true));
  }
  async function start() {
    $('#btn-start').disabled = true; $('#splash-progress').style.display = 'block';
    // Chrome no deja encender el audio hasta el primer clic: si la sesión entró sola
    // (sesión recordada), no se espera aquí; se enciende con el primer clic o tecla.
    resumeAudio();
    const ids = await loadLibrary((p, name) => {
      $('#splash-progress i').style.width = p * 100 + '%';
      $('#splash-progress span').textContent = 'Generando: ' + name;
    });
    if (Hooks.beforeStart) await Hooks.beforeStart(ids, buildDemo); else buildDemo(ids);
    bind(); renderAll(); updateTransportUI();
    $('#splash').classList.add('hidden');
    setTimeout(() => $('#splash').remove(), 600);
    requestAnimationFrame(tick);
    toast('Proyecto listo · Espacio reproduce · ? muestra los atajos');
  }
  const startApp = start;
  $('#btn-start').addEventListener('click', () => (Hooks.onStartClick ? Hooks.onStartClick() : start()));

  // API de depuración
  window.Sonora = {
    S, Hooks, Views, ROLES, roleOf, ctx, master, buses, channels, ch,
    el, $, $$, knob, toast, clamp, fmtDb, fmtSec, dbToGain, nid,
    ROLES, arrangementEndSec, play, pause, stop, seek, curBeat, spb, restartPlayback, launchScene, exportMix, exportRoleStems, renderOffline, edApply, openEditor, setView,
    commit, snapshot, serializeTrack, attachChannel, applyTrack, applyAll, applyBus, applyBuses, createTrack, makeClip, addBuffer, getTrack, findClip, selClip,
    renderAll, renderArrange, renderLibrary, renderDevices, selectTrack, preview, importFiles, download, loadLibraryAt, startApp,
    toggleRecord, stopRecording, undo, redo, updateTransportUI, selectClip, moveTrack,
  };
  async function loadLibraryAt(bpm) {
    if (S.libBpms.has(bpm)) return;
    S.libBpms.add(bpm);
    const lib = await Engine.generateLibrary(bpm);
    lib.forEach((x) => addBuffer(x.name, x.buffer, x.cat, bpm !== S.bpm, `lib:${x.name}@${bpm}`));
  }
})();
