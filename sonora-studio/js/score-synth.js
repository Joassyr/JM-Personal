'use strict';
/* =========================================================================
 * SOLI — Partitura · sonido
 * Instrumentos General MIDI sintetizados (sin descargas) o un SoundFont
 * (.sf2) propio, y el planificador que programa las notas con adelanto
 * sobre el reloj de audio. Funciona con el AudioContext de Soli y con un
 * OfflineAudioContext (congelar a WAV).
 * ========================================================================= */
(function () {
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const noiseCache = new WeakMap();
  function noise(c) {
    let b = noiseCache.get(c);
    if (!b) { b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); let s = 12345; for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff) - 1; } noiseCache.set(c, b); }
    return b;
  }
  /** Familia de sonido para un programa General MIDI. */
  function patchOf(prog) {
    if (prog <= 3) return 'piano'; if (prog <= 5) return 'epiano'; if (prog <= 7) return 'pluck';
    if (prog <= 15) return 'mallet'; if (prog <= 23) return 'organ'; if (prog <= 31) return 'pluck'; if (prog <= 39) return 'bass';
    if (prog === 45 || prog === 46) return 'pluck'; if (prog === 47) return 'timpani';
    if (prog <= 51) return 'strings'; if (prog <= 54) return 'choir'; if (prog === 55) return 'brass';
    if (prog <= 63) return 'brass'; if (prog <= 71) return 'reed'; if (prog <= 79) return 'flute';
    if (prog <= 87) return 'lead'; if (prog <= 103) return 'pad'; if (prog <= 111) return 'pluck'; if (prog <= 119) return 'mallet'; return 'fx';
  }
  function env(g, t, peak, a, d, s, end, r) {
    const P = g.gain; P.setValueAtTime(0, t); P.linearRampToValueAtTime(peak, t + a);
    if (s < 0.999 && d > 0) P.setTargetAtTime(peak * s, t + a, d / 3);
    const relAt = Math.max(t + a, end); P.setTargetAtTime(0, relAt, r / 4);
    return relAt + r * 1.6;
  }
  function osc(c, type, f, t, stopAt, dest, detune = 0) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; o.connect(dest); o.start(t); o.stop(stopAt); return o; }
  /** Toca una nota con fin conocido. Devuelve {stop(at)} y la hora en que deja de sonar. */
  function note(c, dest, patch, m, vel, t, dur) {
    const f = mtof(m), v = clamp(vel / 127, 0.05, 1), end = t + Math.max(0.02, dur);
    const g = c.createGain(); g.connect(dest);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.connect(g);
    let stopAt, oscs = [];
    const keyDecay = Math.pow(2, -(m - 60) / 24);
    switch (patch) {
      case 'piano': {
        lp.frequency.setValueAtTime(1200 + v * 7000, t); lp.frequency.setTargetAtTime(900 + v * 1500, t + 0.01, 0.4 * keyDecay); lp.Q.value = 0.3;
        const d = 2.8 * keyDecay; stopAt = env(g, t, 0.3 * v, 0.002, d, 0.0, end, 0.3);
        const g2 = c.createGain(); g2.gain.value = 0.35; g2.connect(lp);
        oscs = [osc(c, 'triangle', f, t, stopAt, lp), osc(c, 'sine', f * 2.001, t, stopAt, g2), osc(c, 'sine', f, t, stopAt, lp, 4)];
        break;
      }
      case 'epiano': {
        lp.frequency.value = 5000; stopAt = env(g, t, 0.32 * v, 0.003, 2.2 * keyDecay, 0.15, end, 0.35);
        const mod = c.createOscillator(), mg = c.createGain(); mod.frequency.value = f; mg.gain.setValueAtTime(f * 2.5 * v, t); mg.gain.setTargetAtTime(f * 0.3, t, 0.25);
        const car = c.createOscillator(); car.frequency.value = f; mod.connect(mg); mg.connect(car.frequency); car.connect(lp); mod.start(t); car.start(t); mod.stop(stopAt); car.stop(stopAt); oscs = [mod, car];
        break;
      }
      case 'mallet': case 'timpani': {
        lp.frequency.value = patch === 'timpani' ? 1500 : 9000; stopAt = env(g, t, 0.35 * v, 0.001, (patch === 'timpani' ? 2.5 : 1.4) * keyDecay, 0, end, 0.5);
        const g2 = c.createGain(); g2.gain.setValueAtTime(0.4, t); g2.gain.setTargetAtTime(0, t, 0.05); g2.connect(lp);
        oscs = [osc(c, 'sine', f, t, stopAt, lp), osc(c, 'sine', f * (patch === 'timpani' ? 1.5 : 3.98), t, stopAt, g2)];
        break;
      }
      case 'organ': {
        lp.frequency.value = 6000; stopAt = env(g, t, 0.12 * (0.6 + 0.4 * v), 0.008, 0, 1, end, 0.06);
        oscs = [1, 2, 3, 4, 6].map((h, i) => { const gg = c.createGain(); gg.gain.value = [1, 0.6, 0.35, 0.25, 0.12][i]; gg.connect(lp); return osc(c, 'sine', f * h, t, stopAt, gg); });
        break;
      }
      case 'pluck': {
        lp.frequency.setValueAtTime(800 + v * 5000, t); lp.frequency.setTargetAtTime(400, t, 0.25 * keyDecay); stopAt = env(g, t, 0.3 * v, 0.002, 1.6 * keyDecay, 0, end, 0.15);
        oscs = [osc(c, 'sawtooth', f, t, stopAt, lp), osc(c, 'triangle', f * 2, t, stopAt, lp)];
        break;
      }
      case 'bass': {
        lp.frequency.setValueAtTime(300 + v * 1500, t); lp.frequency.setTargetAtTime(350, t, 0.15); lp.Q.value = 2; stopAt = env(g, t, 0.35 * v, 0.004, 0.6, 0.6, end, 0.08);
        oscs = [osc(c, 'sawtooth', f, t, stopAt, lp), osc(c, 'sine', f / 2, t, stopAt, g)];
        break;
      }
      case 'strings': case 'pad': case 'choir': {
        const pad = patch === 'pad';
        lp.frequency.value = pad ? 1400 : patch === 'choir' ? 3000 : 2600 + v * 1500; lp.Q.value = 0.5;
        stopAt = env(g, t, (pad ? 0.09 : 0.11) * (0.5 + 0.5 * v), pad ? 0.6 : 0.09 + (1 - v) * 0.12, 0.3, 0.9, end, pad ? 1.2 : 0.35);
        const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5.2; lg.gain.value = 6; lfo.connect(lg); lfo.start(t); lfo.stop(stopAt);
        const dest2 = patch === 'choir' ? (() => { const b1 = c.createBiquadFilter(); b1.type = 'bandpass'; b1.frequency.value = 800; b1.Q.value = 3; const b2 = c.createBiquadFilter(); b2.type = 'bandpass'; b2.frequency.value = 1150; b2.Q.value = 4; const s = c.createGain(); s.gain.value = 3; b1.connect(s); b2.connect(s); s.connect(lp); const sp = c.createGain(); sp.connect(b1); sp.connect(b2); return sp; })() : lp;
        oscs = [-8, 0, 7].map((dt) => { const o = osc(c, 'sawtooth', f, t, stopAt, dest2, dt); lg.connect(o.detune); return o; }); oscs.push(lfo);
        break;
      }
      case 'brass': {
        lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(700 + v * 4200 * Math.pow(f / 440, 0.3), t + 0.06); lp.frequency.setTargetAtTime(600 + v * 2600, t + 0.1, 0.3); lp.Q.value = 1;
        stopAt = env(g, t, 0.16 * (0.4 + 0.6 * v), 0.035, 0.3, 0.85, end, 0.1);
        oscs = [osc(c, 'sawtooth', f, t, stopAt, lp), osc(c, 'sawtooth', f, t, stopAt, lp, 5)];
        oscs[0].frequency.setValueAtTime(f * 0.985, t); oscs[0].frequency.linearRampToValueAtTime(f, t + 0.05);
        break;
      }
      case 'reed': case 'flute': {
        const fl = patch === 'flute';
        lp.frequency.value = fl ? 3500 : 1800 + v * 1500; stopAt = env(g, t, (fl ? 0.22 : 0.13) * (0.5 + 0.5 * v), fl ? 0.05 : 0.03, 0.2, 0.9, end, 0.08);
        const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(fl ? 8 : 5, t + 0.4); lfo.connect(lg); lfo.start(t); lfo.stop(stopAt);
        const o = osc(c, fl ? 'sine' : 'square', f, t, stopAt, lp); lg.connect(o.detune); oscs = [o, lfo];
        if (fl) { const n = c.createBufferSource(); n.buffer = noise(c); n.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2; const ng = c.createGain(); ng.gain.value = 0.08; n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t); n.stop(stopAt); oscs.push(n); }
        break;
      }
      case 'lead': {
        lp.frequency.value = 2200 + v * 2000; lp.Q.value = 2; stopAt = env(g, t, 0.1 * (0.5 + 0.5 * v), 0.01, 0.2, 0.8, end, 0.12);
        oscs = [osc(c, 'square', f, t, stopAt, lp), osc(c, 'sawtooth', f, t, stopAt, lp, 7)];
        break;
      }
      default: { // efectos
        lp.frequency.value = f * 4; stopAt = env(g, t, 0.15 * v, 0.05, 0.5, 0.5, end, 0.4);
        const n = c.createBufferSource(); n.buffer = noise(c); n.loop = true; n.connect(lp); n.start(t); n.stop(stopAt); oscs = [n];
      }
    }
    return { end: stopAt, stop(at) { const a = Math.max(at, t); try { g.gain.cancelScheduledValues(a); g.gain.setValueAtTime(g.gain.value, a); g.gain.setTargetAtTime(0, a, 0.015); } catch (e) { /* */ } oscs.forEach((o) => { try { o.stop(a + 0.1); } catch (e) { /* */ } }); } };
  }
  /** Percusión General MIDI (canal 10). */
  function drum(c, dest, m, vel, t) {
    const v = clamp(vel / 127, 0.05, 1), g = c.createGain(); g.connect(dest); const nodes = [];
    const nz = (type, freq, q, a, decay, amp) => { const s = c.createBufferSource(); s.buffer = noise(c); const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const gg = c.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(amp * v, t + a); gg.gain.setTargetAtTime(0, t + a, decay / 4); s.connect(f); f.connect(gg); gg.connect(g); s.start(t, Math.random() * 1.5); s.stop(t + decay * 1.5 + 0.05); nodes.push(s); };
    const tone = (f0, f1, decay, amp, type = 'sine') => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.5); const gg = c.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(amp * v, t + 0.002); gg.gain.setTargetAtTime(0, t + 0.002, decay / 4); o.connect(gg); gg.connect(g); o.start(t); o.stop(t + decay * 1.5 + 0.05); nodes.push(o); };
    if (m === 35 || m === 36) { tone(150, 45, 0.35, 0.9); nz('lowpass', 2000, 0.5, 0.001, 0.02, 0.2); }
    else if (m === 38 || m === 40) { tone(220, 160, 0.12, 0.35, 'triangle'); nz('bandpass', 2500, 0.8, 0.001, 0.2, 0.5); }
    else if (m === 37) nz('bandpass', 1800, 3, 0.001, 0.05, 0.6);
    else if (m === 39) { [0, 0.012, 0.024].forEach((d) => { const tt = t + d; const s = c.createBufferSource(); s.buffer = noise(c); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.5; const gg = c.createGain(); gg.gain.setValueAtTime(0.5 * v, tt); gg.gain.setTargetAtTime(0, tt, d === 0.024 ? 0.04 : 0.006); s.connect(f); f.connect(gg); gg.connect(g); s.start(tt); s.stop(tt + 0.3); nodes.push(s); }); }
    else if (m === 42 || m === 44) nz('highpass', 8000, 0.5, 0.001, 0.05, 0.35);
    else if (m === 46) nz('highpass', 7500, 0.5, 0.001, 0.35, 0.35);
    else if (m === 49 || m === 57 || m === 52 || m === 55) nz('highpass', 5000, 0.4, 0.002, 1.6, 0.4);
    else if (m === 51 || m === 59 || m === 53) { nz('highpass', 6500, 0.6, 0.001, 0.9, 0.22); tone(3200, 3100, 0.6, 0.05); }
    else if (m >= 41 && m <= 50) { const f0 = 80 + (m - 41) * 22; tone(f0 * 1.6, f0, 0.45, 0.6); }
    else if (m === 54 || m === 70 || m === 69) nz('highpass', 6000, 1, 0.001, 0.12, 0.3);
    else if (m === 56) tone(800, 790, 0.3, 0.3, 'square');
    else if (m >= 60 && m <= 68) { tone(300 + (m - 60) * 60, 200 + (m - 60) * 50, 0.2, 0.5); }
    else nz('bandpass', 1000 + (m % 12) * 300, 2, 0.001, 0.08, 0.4);
    return { end: t + 2, stop(at) { nodes.forEach((n) => { try { n.stop(Math.max(at, t) + 0.05); } catch (e) { /* */ } }); } };
  }
  /* ---------- SoundFont propio ---------- */
  const SF = new Map(); // libId → {sf2, cache: Map(presetIndex → zones)}
  async function loadSoundFont(libId) {
    if (SF.has(libId)) return SF.get(libId);
    const rec = await window.SonoraStore.get('extlib:' + libId);
    if (!rec || rec.kind !== 'sf2') throw new Error('Ese SoundFont ya no está guardado en este navegador');
    const sf2 = window.SonoraExt.parseSf2(await rec.files[rec.main].arrayBuffer());
    const o = { id: libId, name: rec.name, sf2, cache: new Map(), buffers: new Map() };
    SF.set(libId, o); return o;
  }
  function sfZones(o, bank, prog) {
    const key = bank + ':' + prog;
    if (o.cache.has(key)) return o.cache.get(key);
    const ps = o.sf2.presets; const pr = ps.find((p) => p.bank === bank && p.preset === prog) || ps.find((p) => p.preset === prog && p.bank !== 128) || (bank === 128 ? ps.find((p) => p.bank === 128) : null) || ps[0];
    const zones = o.sf2.build(pr.i);
    zones.forEach((z) => { if (!o.buffers.has(z.sample)) o.buffers.set(z.sample, o.sf2.sampleBuffer(z)); z.buf = o.buffers.get(z.sample); z.loopStart = z.ls - z.start; z.loopEnd = z.le - z.start; });
    zones.presetName = pr.name; o.cache.set(key, zones); return zones;
  }
  function sfNote(c, dest, zones, m, vel, t, dur, oneShot) {
    const v127 = clamp(Math.round(vel), 1, 127), v = vel / 127;
    const zs = zones.filter((z) => m >= z.lo && m <= z.hi && v127 >= z.lovel && v127 <= z.hivel);
    if (!zs.length) return null;
    let endAll = t; const list = zs.map((z) => {
      const src = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); src.buffer = z.buf;
      src.playbackRate.value = Math.pow(2, ((m - z.root) * 100 * z.keytrack + z.tune) / 1200);
      const sr = z.buf.sampleRate; if (z.loopMode && z.loopEnd > z.loopStart) { src.loop = true; src.loopStart = z.loopStart / sr; src.loopEnd = z.loopEnd / sr; }
      const amp = z.gain * (0.12 + 0.88 * v * v), rel = Math.max(0.02, z.release), end = oneShot ? t + z.buf.duration / src.playbackRate.value : t + dur;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + Math.max(0.002, z.attack));
      if (!oneShot) { g.gain.setValueAtTime(amp, Math.max(t + z.attack, end)); g.gain.setTargetAtTime(0, Math.max(t + z.attack, end), rel / 4); }
      p.pan.value = z.pan; src.connect(g); g.connect(p); p.connect(dest); const stopAt = end + rel * 1.5 + 0.05; src.start(t); src.stop(stopAt); endAll = Math.max(endAll, stopAt);
      return { src, g };
    });
    return { end: endAll, stop(at) { list.forEach((x) => { try { x.g.gain.cancelScheduledValues(at); x.g.gain.setTargetAtTime(0, at, 0.02); x.src.stop(at + 0.15); } catch (e) { /* */ } }); } };
  }

  /* ---------- canal por pista ---------- */
  function trackChain(c, dest, t) {
    const g = c.createGain(), p = c.createStereoPanner();
    const v = clamp((t.volumen ?? 100) / 127, 0, 1); g.gain.value = v * v * 1.6; p.pan.value = clamp(t.pan || 0, -1, 1);
    g.connect(p); p.connect(dest); return { input: g, gain: g, pan: p };
  }
  /** Prepara los instrumentos de las pistas (carga los SoundFonts que usen). */
  async function prepare(piece) {
    const sfs = new Map();
    for (const t of piece.pistas) {
      const id = t.instrumento?.sf || piece.soundfont;
      if (id && !sfs.has(id)) { try { sfs.set(id, await loadSoundFont(id)); } catch (e) { sfs.set(id, null); } }
    }
    return sfs;
  }
  function voiceFor(piece, t, sfs) {
    const perc = t.instrumento?.tipo === 'percusion';
    const sfId = t.instrumento?.sf || piece.soundfont, sf = sfId ? sfs?.get(sfId) : null;
    if (sf) { const zones = sfZones(sf, perc ? 128 : (t.instrumento?.banco || 0), perc ? 0 : (t.instrumento?.programa || 0)); return (c, dest, m, vel, when, dur) => sfNote(c, dest, zones, m, vel, when, dur, perc); }
    if (perc) return (c, dest, m, vel, when) => drum(c, dest, m, vel, when);
    const patch = patchOf(t.instrumento?.programa || 0);
    return (c, dest, m, vel, when, dur) => note(c, dest, patch, m, vel, when, dur);
  }
  const playDur = (n, d) => (n.art?.includes('staccatissimo') ? d * 0.3 : n.art?.includes('staccato') ? d * 0.5 : d);
  const velOf = (n) => clamp(n.vel + (n.art?.includes('accent') ? 15 : n.art?.includes('strong-accent') ? 25 : 0), 1, 127);

  /** Congela la pieza (o unas pistas) a audio. */
  async function render(piece, { sampleRate = 48000, tracks = null, tail = 2.5 } = {}) {
    const C = window.SoliScore, segs = C.tempoSegs(piece);
    const anySolo = piece.pistas.some((t) => t.solo);
    const use = piece.pistas.filter((t) => (tracks ? tracks.includes(t.id) : !t.mute && (!anySolo || t.solo)));
    const end = C.tickToSec(segs, Math.max(1, C.endTick(piece)));
    const len = Math.ceil((end + tail) * sampleRate);
    const off = new OfflineAudioContext(2, len, sampleRate);
    const sfs = await prepare(piece);
    for (const t of use) {
      const ch = trackChain(off, off.destination, t), play = voiceFor(piece, t, sfs);
      for (const n of t.notas) { const s = C.tickToSec(segs, n.tick), e = C.tickToSec(segs, n.tick + n.dur); play(off, ch.input, n.tono, velOf(n), s, playDur(n, e - s)); }
    }
    return off.startRendering();
  }

  /* ---------- reproducción en vivo con adelanto ---------- */
  function Player(ctx, getDest) {
    const P = { playing: false, base: 0, schedSec: 0, LA: 2.5, voices: [], loop: null, metro: false, onEnd: null, piece: null, segs: null, sfs: null, chains: new Map(), timer: null, endSec: 0, clickDest: null };
    const C = () => window.SoliScore;
    function chainFor(t) { let c = P.chains.get(t.id); if (!c) { c = trackChain(ctx, getDest(), t); P.chains.set(t.id, c); } const v = clamp((t.volumen ?? 100) / 127, 0, 1); c.gain.gain.setTargetAtTime(v * v * 1.6, ctx.currentTime, 0.02); c.pan.pan.setTargetAtTime(clamp(t.pan || 0, -1, 1), ctx.currentTime, 0.02); return c; }
    function click(at, accent) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = accent ? 1760 : 1100; g.gain.setValueAtTime(0.22, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.05); o.connect(g); g.connect(P.clickDest || ctx.destination); o.start(at); o.stop(at + 0.06); }
    function scheduleRange(s0, s1) {
      const c = C(), p = P.piece, segs = P.segs, t0 = c.secToTick(segs, s0), t1 = c.secToTick(segs, s1);
      const anySolo = p.pistas.some((t) => t.solo);
      for (const t of p.pistas) {
        if (t.mute || (anySolo && !t.solo)) continue;
        const ch = chainFor(t), play = voiceFor(p, t, P.sfs);
        const ns = t.notas; let lo = 0, hi = ns.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (ns[mid].tick < t0 - 1e-6) lo = mid + 1; else hi = mid; }
        for (let i = lo; i < ns.length && ns[i].tick < t1 - 1e-6; i++) {
          const n = ns[i]; let s = c.tickToSec(segs, n.tick), e = c.tickToSec(segs, n.tick + n.dur);
          if (P.loop && e > P.loop.e) e = P.loop.e;
          const when = P.base + s; if (when < ctx.currentTime - 0.02) continue;
          const v = play(ctx, ch.input, n.tono, velOf(n), Math.max(ctx.currentTime, when), playDur(n, e - s));
          if (v) P.voices.push({ v, id: n.id, track: t.id, start: when, end: v.end });
        }
      }
      if (P.metro) {
        const bs = c.bars(p, t1 + 1);
        for (const b of bs) { const beat = c.PPQ * 4 / b.den; for (let k = 0; k < b.num; k++) { const tk = b.start + k * beat; if (tk >= t0 - 1e-6 && tk < t1 - 1e-6 && tk < b.start + b.len) click(P.base + c.tickToSec(segs, tk), k === 0); } }
      }
    }
    function pump() {
      if (!P.playing) return;
      const now = ctx.currentTime;
      P.voices = P.voices.filter((x) => x.end > now);
      let guard = 0;
      while (P.schedSec < now + P.LA - P.base && guard++ < 64) {
        let until = now + P.LA - P.base;
        if (P.loop && until >= P.loop.e) until = P.loop.e;
        if (!P.loop && until > P.endSec + 0.5) until = P.endSec + 0.5;
        if (until > P.schedSec) scheduleRange(P.schedSec, until);
        P.schedSec = until;
        if (P.loop && P.schedSec >= P.loop.e - 1e-9) { P.base += P.loop.e - P.loop.s; P.schedSec = P.loop.s; }
        else if (!P.loop && P.schedSec >= P.endSec + 0.5) break;
      }
      if (!P.loop && P.pos() > P.endSec + 0.3) { P.stop(); P.onEnd && P.onEnd(); }
    }
    P.pos = () => { if (!P.playing) return P.at || 0; let s = ctx.currentTime - P.base; if (P.loop && s < P.loop.s - 0.001) s += P.loop.e - P.loop.s; return Math.max(0, s); };
    P.start = async (piece, fromSec, { loop = null, metro = false, countIn = 0 } = {}) => {
      P.stop(); P.piece = piece; P.segs = C().tempoSegs(piece); P.sfs = await prepare(piece);
      P.endSec = C().tickToSec(P.segs, C().endTick(piece)); P.loop = loop && loop.e > loop.s ? loop : null; P.metro = metro;
      if (P.loop && (fromSec < P.loop.s || fromSec >= P.loop.e)) fromSec = P.loop.s;
      await ctx.resume?.();
      let lead = 0.08;
      if (countIn) { // cuenta atrás: un compás de clic antes de empezar
        const c = C(), sig = c.sigAt(piece, c.secToTick(P.segs, fromSec)), beatSec = 60 / c.bpmAt(piece, c.secToTick(P.segs, fromSec)) * 4 / sig.den;
        for (let k = 0; k < sig.num; k++) click(ctx.currentTime + 0.08 + k * beatSec, k === 0);
        lead = 0.08 + sig.num * beatSec;
      }
      P.base = ctx.currentTime + lead - fromSec; P.schedSec = fromSec; P.playing = true; P.at = fromSec; P.startedAt = P.base + fromSec;
      pump(); P.timer = setInterval(pump, 40);
    };
    P.stop = () => {
      if (P.timer) clearInterval(P.timer); P.timer = null;
      if (P.playing) P.at = P.pos();
      P.playing = false; const now = ctx.currentTime;
      P.voices.forEach((x) => x.v.stop(now)); P.voices = [];
    };
    /** El modelo cambió durante la reproducción: lo que aún no sonó se vuelve a programar; lo borrado se calla. */
    P.changed = (piece) => {
      if (!P.playing) return;
      const now = ctx.currentTime, alive = new Set(piece.pistas.flatMap((t) => (t.mute ? [] : t.notas.map((n) => n.id))));
      P.voices = P.voices.filter((x) => { if (x.start > now + 0.03 || !alive.has(x.id)) { x.v.stop(Math.max(now, Math.min(x.start, now))); return false; } return true; });
      P.piece = piece; P.segs = C().tempoSegs(piece); P.endSec = C().tickToSec(P.segs, C().endTick(piece));
      const cur = now + 0.03 - P.base; P.schedSec = P.loop && cur >= P.loop.e ? P.loop.s : cur;
      // notas que ya deberían estar sonando y no se programaron (añadidas bajo el cabezal) no se fuerzan: entran en la siguiente pasada
      pump();
    };
    P.setMetro = (on) => { P.metro = on; };
    P.activeIds = () => { const now = ctx.currentTime; return new Set(P.voices.filter((x) => x.start <= now && x.end - 0.3 > now).map((x) => x.id)); };
    return P;
  }
  /** Toca una nota suelta (al hacer clic en el piano o al dibujar). */
  function preview(ctx, dest, piece, t, m, vel = 100, dur = 0.35) { const play = voiceFor(piece, t, null); return play(ctx, dest, m, vel, ctx.currentTime + 0.005, dur); }

  window.SoliSynth = { patchOf, note, drum, render, Player, preview, loadSoundFont, sfZones, prepare, voiceFor };
})();
