'use strict';
/* =========================================================================
 * SOLI — Instrumento: sintetizador polifónico + arpegiador
 * Se toca con el teclado en pantalla, el teclado del computador o MIDI
 * (AKAI MPK mini, etc.). Suena por la pista destino (su cadena y su bus) y
 * graba lo que tocas como clip de audio.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const NOTE = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
  const noteName = (m) => NOTE[m % 12] + (Math.floor(m / 12) - 1);

  /* ---------------- presets ---------------- */
  const PRESETS = {
    piano: { name: 'Piano eléctrico', kind: 'fm', ratio: 1, index: 3, idxDecay: 1.2, a: 0.004, d: 1.6, s: 0.25, r: 0.5, cutoff: 6000, res: 0.5, gain: 0.35 },
    pad: { name: 'Pad cálido', kind: 'sub', waves: ['sawtooth', 'sawtooth'], detune: 12, a: 0.9, d: 0.5, s: 0.85, r: 1.6, cutoff: 1300, res: 1, fenv: 0.6, gain: 0.18 },
    cuerdas: { name: 'Cuerdas', kind: 'sub', waves: ['sawtooth', 'sawtooth', 'sawtooth'], detune: 14, a: 0.25, d: 0.4, s: 0.9, r: 0.7, cutoff: 3200, res: 0.7, vib: 5.5, gain: 0.14 },
    coro: { name: 'Coro «Aah»', kind: 'formant', a: 0.35, d: 0.3, s: 0.9, r: 0.9, cutoff: 5000, res: 0.5, vib: 5, gain: 0.3 },
    campanas: { name: 'Campanas', kind: 'fm', ratio: 3.5, index: 5, idxDecay: 2.5, a: 0.002, d: 3.5, s: 0, r: 2.5, cutoff: 9000, res: 0.3, gain: 0.25 },
    arpa: { name: 'Arpa', kind: 'pluck', a: 0.002, d: 2.2, s: 0, r: 1.2, cutoff: 4000, res: 0.5, gain: 0.45 },
    bajo: { name: 'Bajo sintético', kind: 'sub', waves: ['sawtooth', 'square'], detune: 4, sub: true, a: 0.005, d: 0.35, s: 0.5, r: 0.12, cutoff: 700, res: 3, fenv: 2.5, gain: 0.3 },
    organo: { name: 'Órgano', kind: 'additive', partials: [1, 2, 3, 4, 8], weights: [1, 0.7, 0.4, 0.3, 0.15], a: 0.01, d: 0.1, s: 1, r: 0.08, cutoff: 7000, res: 0.3, gain: 0.12 },
    lead: { name: 'Lead', kind: 'sub', waves: ['square', 'sawtooth'], detune: 6, a: 0.01, d: 0.3, s: 0.7, r: 0.25, cutoff: 2600, res: 4, fenv: 1.2, vib: 5.5, gain: 0.16 },
    // metales: el brillo sube con la fuerza (velocidad) y con la nota, ataque con «labio» (subida de afinación y soplo),
    // vibrato que entra tarde (más con la rueda de modulación). range = registro real; written = semitonos que se escribe por encima.
    trompeta: { name: 'Trompeta', group: 'Metales', kind: 'brass', a: 0.03, d: 0.35, s: 0.86, r: 0.09, cutoff: 6000, res: 0.8, harm0: 2.4, harmV: 9, blat: 0.4, scoop: 35, breath: 0.1, formant: [1250, 5, 1.4], vib: 5.4, vibDelay: 0.45, gain: 0.2, range: [54, 82], comfy: [58, 77], written: 2, inst: 'trompeta en Si♭', gm: 56 },
    sordina: { name: 'Trompeta con sordina', group: 'Metales', kind: 'brass', a: 0.025, d: 0.3, s: 0.8, r: 0.08, cutoff: 6000, res: 0.8, harm0: 3, harmV: 8, blat: 0.25, scoop: 25, breath: 0.06, mute: [1700, 13, 4, 650], vib: 5.6, vibDelay: 0.4, gain: 0.24, range: [54, 82], comfy: [58, 77], written: 2, inst: 'trompeta en Si♭', gm: 59 },
    fliscorno: { name: 'Fliscorno', group: 'Metales', kind: 'brass', a: 0.045, d: 0.4, s: 0.85, r: 0.12, cutoff: 6000, res: 0.6, harm0: 1.7, harmV: 4.5, blat: 0.12, scoop: 20, breath: 0.12, formant: [900, 3, 1.1], vib: 5.2, vibDelay: 0.5, gain: 0.24, range: [52, 79], comfy: [55, 74], written: 2, inst: 'fliscorno en Si♭', gm: 56 },
    trombon: { name: 'Trombón', group: 'Metales', kind: 'brass', a: 0.045, d: 0.4, s: 0.86, r: 0.12, cutoff: 6000, res: 0.8, harm0: 2, harmV: 7, blat: 0.3, scoop: 28, breath: 0.08, formant: [560, 4, 1.2], vib: 5, vibDelay: 0.55, gain: 0.22, range: [40, 72], comfy: [43, 67], written: 0, inst: 'trombón (en Do, clave de fa)', gm: 57 },
    corno: { name: 'Corno francés', group: 'Metales', kind: 'brass', a: 0.06, d: 0.45, s: 0.88, r: 0.16, cutoff: 6000, res: 0.6, harm0: 1.5, harmV: 4, blat: 0.12, scoop: 15, breath: 0.05, formant: [420, 3, 1], vib: 4.8, vibDelay: 0.6, vibDepth: 0.6, gain: 0.26, range: [35, 77], comfy: [41, 72], written: 7, inst: 'corno en Fa', gm: 60 },
    tuba: { name: 'Tuba', group: 'Metales', kind: 'brass', a: 0.07, d: 0.4, s: 0.88, r: 0.14, cutoff: 6000, res: 0.6, harm0: 1.4, harmV: 4, blat: 0.15, scoop: 15, breath: 0.05, formant: [300, 3, 1], vib: 4.5, vibDelay: 0.7, vibDepth: 0.5, gain: 0.3, range: [28, 58], comfy: [33, 53], written: 0, inst: 'tuba (en Do, clave de fa)', gm: 58 },
    metales: { name: 'Sección de metales', group: 'Metales', kind: 'brass', section: 3, a: 0.035, d: 0.35, s: 0.86, r: 0.12, cutoff: 6000, res: 0.8, harm0: 2.2, harmV: 8, blat: 0.35, scoop: 30, breath: 0.08, formant: [1000, 4, 1.2], vib: 5.3, vibDelay: 0.5, vibDepth: 0.7, gain: 0.15, gm: 61 },
  };
  const noteES = (m) => ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'][((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  let noiseBuf = null;
  const breathNoise = () => { if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return noiseBuf; };
  const liveVibs = new Set();
  const ins = { mod: 0, takes: [], preset: 'pad', over: {}, octave: 0, dest: null, vel: 0.8, sustain: false, voices: new Map(), sustained: new Set(), plugin: null, pluginInst: null, rec: null };
  const out = ctx.createGain(); out.gain.value = 1;
  ins.bend = 0; ins.bendRange = 2;
  const liveOscs = new Set();
  /** Pitch bend del controlador: v en −1…1 (rango ±2 semitonos). */
  /** Rueda de modulación (CC1): más vibrato en las notas que suenan y en las siguientes. */
  function setMod(v) { ins.mod = Math.max(0, Math.min(1, v)); ins.pluginInst?.cc?.(1, ins.mod * 127); liveVibs.forEach((x) => x.g.gain.setTargetAtTime(x.base * (1 + ins.mod * 3), ctx.currentTime, 0.05)); }
  function setBend(v) { ins.pluginInst?.bend?.(v); ins.bend = v * ins.bendRange * 100; liveOscs.forEach((o) => o.detune.setTargetAtTime((o.baseDetune || 0) + ins.bend, ctx.currentTime, 0.01)); }
  function route() {
    try { out.disconnect(); } catch (e) { /* */ }
    const t = SN.getTrack(ins.dest) || S.tracks.find((x) => x.id === S.selTrack) || S.tracks[0];
    out.connect(t ? SN.ch(t).input : SN.master.input);
    if (ins.recTap) out.connect(ins.recTap);
  }
  const P = () => ({ ...PRESETS[ins.preset], ...ins.over });

  function voice(m, vel, t) {
    const p = P(), f = mtof(m), g = ctx.createGain(), flt = ctx.createBiquadFilter();
    flt.type = 'lowpass'; flt.Q.value = p.res; flt.connect(g); g.connect(out);
    const amp = p.gain * (0.35 + 0.65 * vel);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + p.a); g.gain.setTargetAtTime(amp * p.s, t + p.a, Math.max(0.01, p.d / 3));
    const cut = Math.min(18000, p.cutoff * (0.6 + 0.6 * vel));
    if (p.fenv) { flt.frequency.setValueAtTime(cut * (1 + p.fenv), t); flt.frequency.setTargetAtTime(cut, t + 0.01, 0.12); } else flt.frequency.setValueAtTime(cut, t);
    const nodes = [];
    const osc = (type, freq, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = det + ins.bend; o.baseDetune = det; o.start(t); nodes.push(o); liveOscs.add(o); o.onended = () => liveOscs.delete(o); return o; };
    if (p.kind === 'sub') {
      const n = p.waves.length;
      p.waves.forEach((w, i) => { const o = osc(w, f, n > 1 ? (i / (n - 1) - 0.5) * 2 * p.detune : 0), og = ctx.createGain(); og.gain.value = 1 / n; o.connect(og); og.connect(flt); });
      if (p.sub) { const o = osc('sine', f / 2), og = ctx.createGain(); og.gain.value = 0.6; o.connect(og); og.connect(flt); }
    } else if (p.kind === 'fm') {
      const car = osc('sine', f), mod = osc('sine', f * p.ratio), mg = ctx.createGain();
      mg.gain.setValueAtTime(f * p.index * vel, t); mg.gain.setTargetAtTime(f * p.index * 0.15, t, p.idxDecay / 4);
      mod.connect(mg); mg.connect(car.frequency); car.connect(flt);
    } else if (p.kind === 'formant') {
      const o = osc('sawtooth', f), o2 = osc('sawtooth', f, 9), mix = ctx.createGain(); mix.gain.value = 0.5; o.connect(mix); o2.connect(mix);
      [[800, 1], [1150, 0.6], [2900, 0.25]].forEach(([fr, w]) => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = fr; b.Q.value = 8; const bg = ctx.createGain(); bg.gain.value = w * 3; mix.connect(b); b.connect(bg); bg.connect(flt); });
    } else if (p.kind === 'additive') {
      p.partials.forEach((r, i) => { const o = osc('sine', f * r), og = ctx.createGain(); og.gain.value = p.weights[i] / 2; o.connect(og); og.connect(flt); });
    } else if (p.kind === 'brass') {
      // brillo: armónicos que dejan pasar el filtro según la nota y la fuerza (pp ≈ 2–3, ff ≈ 10 armónicos)
      const top = Math.min(16000, f * (p.harm0 + p.harmV * Math.pow(vel, 1.4)) * (p.cutoff / 6000));
      flt.frequency.cancelScheduledValues(t); flt.frequency.setValueAtTime(Math.max(120, f * 1.1), t);
      flt.frequency.linearRampToValueAtTime(top * (1 + p.blat * vel), t + p.a); flt.frequency.setTargetAtTime(top, t + p.a, 0.09);
      const n = p.section || 1, mix = ctx.createGain(); mix.gain.value = 1 / Math.sqrt(n); mix.connect(flt);
      for (let i = 0; i < n; i++) {
        const det = n > 1 ? (i - (n - 1) / 2) * 9 : 0, t0 = t + (n > 1 ? i * 0.011 : 0);
        const o = osc('sawtooth', f, det), og = ctx.createGain();
        o.detune.cancelScheduledValues(t); o.detune.setValueAtTime(det + ins.bend - p.scoop * (0.6 + 0.4 * vel), t); o.detune.linearRampToValueAtTime(det + ins.bend, t0 + 0.06);
        og.gain.setValueAtTime(0, t); og.gain.setValueAtTime(0, t0); og.gain.linearRampToValueAtTime(1, t0 + 0.004); o.connect(og); og.connect(mix);
      }
      // soplo en el ataque
      const nz = ctx.createBufferSource(), nb = ctx.createBiquadFilter(), ng = ctx.createGain();
      nz.buffer = breathNoise(); nb.type = 'bandpass'; nb.frequency.value = Math.min(9000, f * 4); nb.Q.value = 1.2;
      ng.gain.setValueAtTime(p.breath * (0.4 + vel), t); ng.gain.exponentialRampToValueAtTime(0.0005, t + 0.09);
      nz.connect(nb); nb.connect(ng); ng.connect(g); nz.start(t); nz.stop(t + 0.12);
      // cuerpo del instrumento (formante) o sordina
      if (p.formant || p.mute) {
        flt.disconnect(); let last = flt;
        if (p.mute) { const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = p.mute[3]; last.connect(hp); last = hp; }
        const [fr, db, q] = p.mute || p.formant, pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = fr; pk.gain.value = db; pk.Q.value = q;
        last.connect(pk); pk.connect(g);
      }
    } else if (p.kind === 'pluck') {
      const o = osc('triangle', f), o2 = osc('sine', f * 2), og = ctx.createGain(); og.gain.value = 0.3; o.connect(flt); o2.connect(og); og.connect(flt);
      flt.frequency.setValueAtTime(cut * 2, t); flt.frequency.exponentialRampToValueAtTime(Math.max(200, cut / 3), t + p.d);
    }
    let vibRef = null;
    if (p.vib) { const l = osc('sine', p.vib), lg = ctx.createGain(), base = f * 0.006 * (p.vibDepth ?? 1); lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + (p.vibDelay || 0)); lg.gain.linearRampToValueAtTime(base * (1 + ins.mod * 3), t + (p.vibDelay || 0) + 0.6); l.connect(lg); nodes.filter((x) => x !== l).forEach((x) => lg.connect(x.frequency)); vibRef = { g: lg, base }; liveVibs.add(vibRef); }
    return {
      release(at) {
        const rt = Math.max(at, ctx.currentTime);
        g.gain.cancelScheduledValues(rt); g.gain.setValueAtTime(g.gain.value, rt); g.gain.setTargetAtTime(0, rt, Math.max(0.01, p.r / 4));
        nodes.forEach((o) => { try { o.stop(rt + p.r * 2 + 0.1); } catch (e) { /* */ } });
        if (vibRef) liveVibs.delete(vibRef);
        setTimeout(() => { try { g.disconnect(); } catch (e) { /* */ } }, (rt - ctx.currentTime + p.r * 2 + 0.3) * 1000);
      },
    };
  }
  function playNote(m, vel, t = ctx.currentTime) {
    let v;
    if (ins.plugin) { ins.pluginInst?.noteOn?.(m, vel, t); v = { release: (at) => ins.pluginInst?.noteOff?.(m, at) }; } else v = voice(m, vel, t);
    checkRange(m);
    if (ins.rec) { // mientras grabas, también se guardan las notas (para exportar MIDI / partitura)
      const ev = { n: m, v: vel, t0: t, t1: null }; ins.rec.notes.push(ev);
      const rel = v.release; v.release = (at) => { if (ev.t1 == null) ev.t1 = Math.max(at, ctx.currentTime); rel(at); };
    }
    return v;
  }
  /* ---------------- registro real y nota escrita (arreglos para metales) ---------------- */
  let rangeWarn = 0;
  function checkRange(m) {
    const p = ins.plugin ? null : PRESETS[ins.preset]; if (!p?.range) return;
    const nn = document.querySelector('#brass-note');
    const out = m < p.range[0] || m > p.range[1], hard = !out && (m < p.comfy[0] || m > p.comfy[1]);
    if (nn) { nn.textContent = `Suena ${noteES(m)}` + (p.written ? ` · se escribe ${noteES(m + p.written)} (${p.inst})` : ` · ${p.inst}`); nn.dataset.s = out ? 'out' : hard ? 'hard' : 'ok'; }
    if (out && performance.now() - rangeWarn > 2500) { rangeWarn = performance.now(); toast(`${noteES(m)} está fuera del registro real de ${p.name.toLowerCase()} (${noteES(p.range[0])} – ${noteES(p.range[1])})`); }
  }

  /* ---------------- arpegiador ---------------- */
  const arp = { on: false, mode: 'up', rate: 0.5, octaves: 1, gate: 0.6, swing: 0, latch: false, held: [], step: 0, next: 0, dir: 1 };
  function arpSequence() {
    const base = arp.held.map((h) => h.n);
    if (!base.length) return [];
    let seq = arp.mode === 'played' ? base.slice() : [...new Set(base)].sort((a, b) => a - b);
    const full = []; for (let o = 0; o < arp.octaves; o++) seq.forEach((n) => full.push(n + 12 * o));
    seq = full;
    if (arp.mode === 'down') seq.reverse();
    if (arp.mode === 'updown' && seq.length > 2) seq = seq.concat(seq.slice(1, -1).reverse());
    return seq;
  }
  function stepDur() { return arp.rate * 60 / S.bpm; }
  setInterval(() => {
    if (!arp.on || !arp.held.length) return;
    const ahead = ctx.currentTime + 0.1;
    if (arp.next < ctx.currentTime - 0.05) {
      // alinear a la rejilla del transporte si está sonando
      if (S.playing) { const b = SN.curBeat(); const nb = Math.ceil(b / arp.rate) * arp.rate; arp.next = S.startCtx + (nb - S.startBeat) * (60 / S.bpm); }
      else arp.next = ctx.currentTime + 0.01;
    }
    let guard = 0;
    while (arp.next < ahead && guard++ < 16) {
      const seq = arpSequence(); if (!seq.length) break;
      const sd = stepDur(), swing = arp.step % 2 === 1 ? arp.swing * sd : 0, t = arp.next + swing;
      const notes = arp.mode === 'chord' ? [...new Set(arp.held.map((h) => h.n))] : [arp.mode === 'random' ? seq[Math.floor(Math.random() * seq.length)] : seq[arp.step % seq.length]];
      const vel = arp.held[arp.held.length - 1]?.v ?? ins.vel;
      notes.forEach((n) => { const v = playNote(n, vel, t); v.release(t + sd * arp.gate); flashKey(n, t, sd * arp.gate); });
      arp.step++; arp.next += sd;
    }
  }, 25);

  /* ---------------- entrada de notas ---------------- */
  function noteOn(n, vel = ins.vel) {
    ctx.resume();
    if (!ins.routed) { route(); ins.routed = true; }
    if (arp.on) {
      if (arp.latch && !arp.held.some((h) => h.down)) arp.held = [];
      if (!arp.held.some((h) => h.n === n)) arp.held.push({ n, v: vel, down: true }); else arp.held.find((h) => h.n === n).down = true;
      if (arp.held.length === 1) { arp.step = 0; arp.next = 0; }
      keyState(n, true); return;
    }
    if (ins.voices.has(n)) ins.voices.get(n).release(ctx.currentTime);
    ins.voices.set(n, playNote(n, vel)); ins.sustained.delete(n);
    keyState(n, true);
  }
  function noteOff(n) {
    if (arp.on) {
      const h = arp.held.find((x) => x.n === n); if (h) h.down = false;
      if (!arp.latch) arp.held = arp.held.filter((x) => x.n !== n);
      keyState(n, false); return;
    }
    if (ins.sustain) { ins.sustained.add(n); keyState(n, false); return; }
    ins.voices.get(n)?.release(ctx.currentTime); ins.voices.delete(n); keyState(n, false);
  }
  function setSustain(on) {
    ins.sustain = on;
    if (ins.pluginInst?.cc) { ins.pluginInst.cc(64, on ? 127 : 0); if (ins.plugin === 'external') { ins.sustain = false; return; } } // el plugin externo maneja su propio sustain
    if (!on) { ins.sustained.forEach((n) => { ins.voices.get(n)?.release(ctx.currentTime); ins.voices.delete(n); }); ins.sustained.clear(); }
  }
  function allOff() { ins.voices.forEach((v) => v.release(ctx.currentTime)); ins.voices.clear(); arp.held = []; $$k().forEach((k) => k.classList.remove('down')); }

  /* ---------------- grabación (AudioWorklet) ---------------- */
  let workletReady = null;
  function ensureWorklet() {
    if (workletReady) return workletReady;
    if (!ctx.audioWorklet) return Promise.reject(new Error('inseguro'));
    const code = `class Rec extends AudioWorkletProcessor{process(i){const c=i[0];if(c&&c.length){this.port.postMessage(c.map(x=>x.slice()));}return true}}registerProcessor('sonora-rec',Rec);`;
    workletReady = ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    return workletReady;
  }
  async function toggleRec() {
    if (ins.rec) return stopRec();
    const t = SN.getTrack(ins.dest) || SN.getTrack(S.selTrack);
    if (!t) return toast('Elige una pista destino');
    if (!SN.Hooks.canEdit(t)) return toast('No tienes permiso para editar esa pista');
    try { await ensureWorklet(); } catch (e) { return toast(!window.isSecureContext ? 'Grabar necesita abrir Soli en esta PC (http://localhost) o por HTTPS: el navegador lo bloquea al entrar por la IP de la red' : 'Este navegador no permite grabar el instrumento'); }
    const node = new AudioWorkletNode(ctx, 'sonora-rec', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
    const chunks = [[], []];
    node.port.onmessage = (e) => { const c = e.data; chunks[0].push(c[0]); chunks[1].push(c[1] || c[0]); };
    ins.recTap = node; out.connect(node);
    if (!S.playing) SN.play();
    ins.rec = { node, chunks, track: t, start: SN.curBeat(), t0: ctx.currentTime, notes: [], bpm: S.bpm, preset: ins.plugin ? null : ins.preset };
    render(); toast('Grabando el instrumento en ' + t.name);
  }
  function stopRec() {
    const r = ins.rec; if (!r) return;
    try { out.disconnect(r.node); } catch (e) { /* */ }
    r.node.port.onmessage = null; ins.recTap = null; ins.rec = null;
    if (r.notes.length) { const end = ctx.currentTime; r.notes.forEach((x) => { if (x.t1 == null) x.t1 = end; }); ins.takes.unshift({ at: new Date(), bpm: r.bpm, start: r.start, t0: r.t0, preset: r.preset, notes: r.notes, name: (r.preset ? PRESETS[r.preset].name : 'Instrumento') + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }); ins.takes.length = Math.min(ins.takes.length, 8); }
    const len = r.chunks[0].reduce((a, b) => a + b.length, 0);
    if (len < 128) { render(); return; }
    // plugin externo: descuenta la latencia medida de ida y vuelta para que la toma quede en su lugar
    const skip = Math.min(len - 128, Math.round((ins.pluginInst?.latency || 0) * ctx.sampleRate));
    const buf = ctx.createBuffer(2, len - skip, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let o = -skip; for (const x of r.chunks[c]) { if (o >= 0) d.set(x, o); else if (o + x.length > 0) d.set(x.subarray(-o), 0); o += x.length; } }
    // recorta el silencio final
    const srcName = ins.plugin === 'library' ? (window.SonoraExt?.lib.cur?.name || 'Librería') : ins.plugin === 'external' ? 'Plugin externo' : ins.plugin ? (SonoraPlugins.get(ins.plugin)?.name || 'Instrumento') : (PRESETS[ins.preset]?.name || 'Instrumento');
    const id = SN.addBuffer(`${srcName} ${new Date().toLocaleTimeString()}`, buf, 'Grabaciones');
    SN.commit(); r.track.clips.push(SN.makeClip(id, r.start)); SN.renderAll(); SN.renderLibrary(); render();
    toast('✓ Toma del instrumento añadida a ' + r.track.name);
  }

  /* ---------------- exportar las notas de una toma a MIDI (.mid) ---------------- */
  /** Archivo MIDI estándar (formato 0, 480 ticks por negra) con tempo, compás, programa GM y las notas; transpose en semitonos. */
  function takeToMidi(tk, transpose = 0) {
    const PPQ = 480, b = [], vlq = (n) => { const o = [n & 0x7f]; while ((n >>= 7)) o.unshift((n & 0x7f) | 0x80); return o; };
    const str = (x) => [...new TextEncoder().encode(x)];
    const evs = [];
    const beatOf = (t) => tk.start + (t - tk.t0) * tk.bpm / 60;
    tk.notes.forEach((x) => { const n = Math.max(0, Math.min(127, x.n + transpose)), on = Math.max(0, Math.round(beatOf(x.t0) * PPQ)), off = Math.max(on + 1, Math.round(beatOf(x.t1) * PPQ)); evs.push([on, 1, [0x90, n, Math.max(1, Math.round(x.v * 127))]], [off, 0, [0x80, n, 0]]); });
    evs.sort((a, z) => a[0] - z[0] || a[1] - z[1]);
    const p = tk.preset ? PRESETS[tk.preset] : null, us = Math.round(60e6 / tk.bpm);
    const name = str(tk.name);
    b.push(0, 0xff, 0x03, ...vlq(name.length), ...name);
    b.push(0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255);
    b.push(0, 0xff, 0x58, 4, S.sig || 4, 2, 24, 8);
    b.push(0, 0xc0, p?.gm ?? 0);
    let last = 0; evs.forEach(([t, , e]) => { b.push(...vlq(t - last), ...e); last = t; });
    b.push(0, 0xff, 0x2f, 0);
    const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, PPQ >> 8, PPQ & 255], len = b.length;
    return new Blob([new Uint8Array([...head, 0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...b])], { type: 'audio/midi' });
  }
  function downloadTake(tk, transpose) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(takeToMidi(tk, transpose));
    a.download = tk.name.replace(/[^\wáéíóúñ\- ]+/gi, '').trim().replace(/\s+/g, '_') + (transpose ? '_escrito' : '') + '.mid';
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  /** Tarjeta de arreglo: registro del instrumento, nota escrita y tomas grabadas para exportar. */
  function brassCard() {
    const p = ins.plugin ? null : PRESETS[ins.preset];
    const takes = ins.takes.map((tk) => { const tp = tk.preset ? PRESETS[tk.preset] : null; return el('div', { class: 'take-row' }, el('span', {}, `${tk.name} · ${tk.notes.length} notas`), el('span', { class: 'grow' }),
      el('button', { class: 'btn small', title: 'Notas tal como suenan (para MuseScore, Sibelius o cualquier DAW)', onclick: (e) => window.SoliUI.run(e.currentTarget, async () => downloadTake(tk, 0), { done: 'Descargado', toast: 'Listo: MIDI en Descargas' }) }, '⤓ MIDI'),
      tp?.written ? el('button', { class: 'btn small', title: `Notas transportadas para leer directamente (${tp.inst})`, onclick: (e) => window.SoliUI.run(e.currentTarget, async () => downloadTake(tk, tp.written), { done: 'Descargado', toast: 'Listo: MIDI escrito en Descargas' }) }, `⤓ MIDI escrito (${tp.inst.split(' ').pop()})`) : null); });
    if (!p?.range && !takes.length) return null;
    return el('section', { class: 'stems-card brass-card' }, el('h3', {}, p?.range ? 'Arreglo para ' + p.name.toLowerCase() : 'Notas grabadas'),
      p?.range ? [el('p', { class: 'hint' }, `Registro real: ${noteES(p.range[0])} – ${noteES(p.range[1])} · cómodo: ${noteES(p.comfy[0])} – ${noteES(p.comfy[1])}. En el teclado, las teclas fuera del registro se ven apagadas.` + (p.written ? ` Se escribe ${p.written === 2 ? 'un tono' : p.written === 7 ? 'una quinta' : p.written + ' semitonos'} por encima de lo que suena (${p.inst}).` : '')),
        el('div', { class: 'brass-note', id: 'brass-note', 'data-s': 'ok' }, 'Toca una nota…')] : null,
      el('p', { class: 'hint' }, 'Fuerza = brillo (toca suave o fuerte). Rueda de modulación del MPK = más vibrato. Con «● Grabar en la pista» también se guardan las notas: expórtalas a MIDI para hacer la partitura.'),
      takes.length ? el('div', { class: 'take-list' }, takes) : null);
  }

  /* ---------------- interfaz ---------------- */
  const KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, 'ñ': 16 };
  const $$k = () => [...document.querySelectorAll('.pkey')];
  const base = () => 48 + ins.octave * 12;
  function keyState(n, down) { const k = document.querySelector(`.pkey[data-n="${n}"]`); if (k) k.classList.toggle('down', down); }
  function flashKey(n, t, d) { setTimeout(() => keyState(n, true), Math.max(0, (t - ctx.currentTime) * 1000)); setTimeout(() => keyState(n, false), Math.max(0, (t + d - ctx.currentTime) * 1000)); }
  function keyboard() {
    const kb = el('div', { class: 'piano' }), lo = base(), hi = lo + 36;
    let wi = 0;
    for (let n = lo; n < hi; n++) {
      const black = [1, 3, 6, 8, 10].includes(n % 12);
      const rg = !ins.plugin && PRESETS[ins.preset]?.range, outR = rg && (n < rg[0] || n > rg[1]);
      const k = el('div', { class: 'pkey ' + (black ? 'black' : 'white') + (outR ? ' out' : ''), 'data-n': n, style: black ? `left:calc(${wi} * var(--kw) - var(--kw) * .3)` : '' }, !black && n % 12 === 0 ? el('span', {}, noteName(n)) : null);
      if (!black) wi++;
      k.addEventListener('pointerdown', (e) => { e.preventDefault(); k.setPointerCapture(e.pointerId); const r = k.getBoundingClientRect(); noteOn(n, Math.min(1, 0.4 + (e.clientY - r.top) / r.height * 0.6)); });
      k.addEventListener('pointerup', () => noteOff(n)); k.addEventListener('pointercancel', () => noteOff(n));
      kb.append(k);
    }
    kb.style.setProperty('--white', wi);
    return kb;
  }
  function render() {
    const box = $('#view-instrument'); if (!box || S.view !== 'instrument') return;
    box.innerHTML = '';
    const p = P();
    // un solo desplegable: sonidos de Soli + instrumentos de plugins (incluido «Mis sonidos»)
    const presetSel = el('select', { class: 'preset-select' },
      el('optgroup', { label: 'Sonidos de Soli' }, Object.entries(PRESETS).filter(([, x]) => !x.group).map(([id, x]) => el('option', { value: 'p:' + id, selected: !ins.plugin && ins.preset === id }, x.name))),
      el('optgroup', { label: 'Metales (tócalos desde el piano)' }, Object.entries(PRESETS).filter(([, x]) => x.group === 'Metales').map(([id, x]) => el('option', { value: 'p:' + id, selected: !ins.plugin && ins.preset === id }, x.name))),
      el('optgroup', { label: 'Plugins de instrumento' }, SonoraPlugins.list('instrument').map((pl) => el('option', { value: 'i:' + pl.id, selected: ins.plugin === pl.id }, '🔌 ' + pl.name))));
    presetSel.onchange = () => {
      allOff(); const [k, id] = [presetSel.value.slice(0, 1), presetSel.value.slice(2)];
      if (k === 'p') { ins.preset = id; ins.over = {}; ins.plugin = null; ins.pluginInst?.dispose?.(); ins.pluginInst = null; }
      else { ins.pluginInst?.dispose?.(); ins.plugin = id; ins.pluginInst = SonoraPlugins.get(id).create(ctx, out); }
      render();
    };
    const pluginUI = ins.plugin && ins.pluginInst?.ui ? ins.pluginInst.ui() : null;
    const presetBtns = el('div', { class: 'preset-row' }, presetSel,
      el('button', { class: 'btn small ghost', title: 'Sonido anterior', onclick: () => stepPreset(-1) }, '‹'), el('button', { class: 'btn small ghost', title: 'Sonido siguiente', onclick: () => stepPreset(1) }, '›'));
    const K = (label, k, min, max, o = {}) => SN.knob({ label, min, max, value: p[k], def: PRESETS[ins.preset][k], onInput: (v) => { ins.over[k] = v; }, ...o });
    const dest = el('select', {}, S.tracks.map((t) => el('option', { value: t.id, selected: (ins.dest || S.selTrack) === t.id }, t.name)));
    dest.onchange = () => { ins.dest = dest.value; route(); };
    const sel = (label, val, opts, onch) => { const s = el('select', {}, opts.map(([v, n]) => el('option', { value: v, selected: String(val) === String(v) }, n))); s.onchange = () => onch(s.value); return el('label', { class: 'field' }, el('span', {}, label), s); };
    const arpCard = el('section', { class: 'stems-card arp' + (arp.on ? ' on' : '') },
      el('header', { class: 'arp-head' }, el('h3', {}, 'Arpegiador'), el('button', { class: 'btn' + (arp.on ? ' on' : ''), onclick: () => { arp.on = !arp.on; arp.held = []; allOff(); render(); } }, arp.on ? 'Encendido' : 'Apagado'),
        el('button', { class: 'btn' + (arp.latch ? ' on' : ''), title: 'Mantiene el arpegio al soltar las teclas', onclick: () => { arp.latch = !arp.latch; if (!arp.latch) arp.held = arp.held.filter((h) => h.down); render(); } }, 'Latch')),
      el('div', { class: 'grid4' },
        sel('Modo', arp.mode, [['up', 'Ascendente'], ['down', 'Descendente'], ['updown', 'Sube y baja'], ['random', 'Aleatorio'], ['played', 'Orden tocado'], ['chord', 'Acorde']], (v) => { arp.mode = v; }),
        sel('Velocidad', arp.rate, [[1, '1/4'], [0.5, '1/8'], [1 / 3, '1/8 tresillo'], [0.25, '1/16'], [1 / 6, '1/16 tresillo'], [0.125, '1/32']], (v) => { arp.rate = +v; }),
        sel('Octavas', arp.octaves, [[1, '1'], [2, '2'], [3, '3'], [4, '4']], (v) => { arp.octaves = +v; })),
      el('div', { class: 'kn' }, SN.knob({ label: 'Duración', min: 0.05, max: 1, value: arp.gate, def: 0.6, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => { arp.gate = v; } }), SN.knob({ label: 'Swing', min: 0, max: 0.5, value: arp.swing, def: 0, fmt: (v) => Math.round(v * 200) + '%', onInput: (v) => { arp.swing = v; } })),
      el('p', { class: 'hint' }, `Sincronizado a ${S.bpm} BPM. Con el transporte en marcha se alinea al compás.`));
    box.append(
      el('header', { class: 'stems-head' }, el('div', {}, el('div', { class: 'eyebrow' }, 'Instrumento'), el('h1', {}, ins.plugin ? SonoraPlugins.get(ins.plugin)?.name : PRESETS[ins.preset].name),
        el('p', { class: 'concept' }, 'Toca con el teclado en pantalla, con las teclas A W S E D F T G Y H U J K del computador (Z / X cambian de octava) o con tu controlador MIDI. Lo que tocas pasa por la pista destino: su cadena de efectos y su bus.')),
        el('div', { class: 'ins-dest' }, el('label', { class: 'field' }, el('span', {}, 'Pista destino'), dest),
          el('button', { class: 'btn rec-btn' + (ins.rec ? ' on' : ''), onclick: toggleRec }, ins.rec ? '■ Detener grabación' : '● Grabar en la pista'),
          el('button', { class: 'btn', onclick: () => window.SonoraMIDI?.openSettings() }, '🎹 MIDI'))),
      el('div', { class: 'ins-grid' },
        el('section', { class: 'stems-card' }, el('h3', {}, 'Sonido'), presetBtns, pluginUI,
          ins.plugin ? null : el('div', { class: 'kn' }, K('Filtro', 'cutoff', 200, 16000, { log: true, fmt: (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) }), K('Resonancia', 'res', 0.1, 12, { log: true }), K('Ataque', 'a', 0.001, 3, { log: true, fmt: (v) => (v < 1 ? Math.round(v * 1000) + 'ms' : v.toFixed(1) + 's') }), K('Caída', 'd', 0.05, 5, { log: true, fmt: (v) => v.toFixed(2) + 's' }), K('Sostén', 's', 0, 1, { fmt: (v) => Math.round(v * 100) + '%' }), K('Relajación', 'r', 0.02, 5, { log: true, fmt: (v) => v.toFixed(2) + 's' }), K('Volumen', 'gain', 0.02, 0.6, { fmt: (v) => Math.round(v * 100) }))),
        arpCard, brassCard()),
      window.SonoraPads ? el('section', { class: 'stems-card ins-pads' }, el('h3', {}, 'Pads · percusión y efectos (AKAI MPK mini)'), SonoraPads.panel()) : null,
      el('div', { class: 'piano-wrap' }, el('div', { class: 'oct' }, el('button', { class: 'btn small', onclick: () => { ins.octave = Math.max(-3, ins.octave - 1); render(); } }, '− Octava'), el('b', { class: 'mono' }, noteName(base()) + ' – ' + noteName(base() + 35)), el('button', { class: 'btn small', onclick: () => { ins.octave = Math.min(3, ins.octave + 1); render(); } }, '+ Octava'),
        el('button', { class: 'btn small ghost', onclick: allOff }, 'Silenciar notas')), keyboard()));
  }
  const downKeys = new Set();
  SN.Views.instrument = {
    render: () => { route(); render(); },
    onKey(e) {
      const k = e.key.toLowerCase();
      if (k in KEYMAP) { e.preventDefault(); if (!downKeys.has(k)) { downKeys.add(k); noteOn(base() + KEYMAP[k]); } return true; }
      if (k === 'z') { ins.octave = Math.max(-3, ins.octave - 1); render(); return true; }
      if (k === 'x') { ins.octave = Math.min(3, ins.octave + 1); render(); return true; }
      return false;
    },
  };
  document.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (downKeys.has(k)) { downKeys.delete(k); noteOff(base() + KEYMAP[k]); } });
  /* ---------------- control desde MIDI / pads / celular ---------------- */
  const presetIds = () => Object.keys(PRESETS);
  function setPreset(id) { if (!PRESETS[id]) return; allOff(); ins.preset = id; ins.over = {}; ins.plugin = null; ins.pluginInst = null; render(); toast('Sonido: ' + PRESETS[id].name); }
  function stepPreset(d) { const ids = presetIds(), i = ids.indexOf(ins.preset); setPreset(ids[(i + d + ids.length) % ids.length]); }
  function usePlugin(id) { const pl = SonoraPlugins.get(id); if (!pl) return; allOff(); ins.pluginInst?.dispose?.(); ins.plugin = id; ins.pluginInst = pl.create(ctx, out); render(); }
  function shiftOctave(d) { ins.octave = Math.max(-3, Math.min(3, ins.octave + d)); render(); toast('Octava ' + (ins.octave > 0 ? '+' : '') + ins.octave); }
  function toggleArp() { arp.on = !arp.on; arp.held = []; allOff(); render(); toast('Arpegiador ' + (arp.on ? 'encendido' : 'apagado')); }
  window.SonoraInstrument = { noteOn, noteOff, setSustain, allOff, PRESETS, state: ins, arp, route, setBend, setMod, takeToMidi, usePlugin, setPreset, stepPreset, shiftOctave, toggleArp, toggleRec, ensureWorklet, render };
})();
