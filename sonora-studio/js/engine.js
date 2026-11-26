'use strict';
/* =========================================================================
 * SOLI — Motor de audio (Web Audio API)
 * Canales con inserts (EQ, filtro, saturación, compresor, delay, reverb),
 * bus máster de masterización y generador de la biblioteca de sonidos.
 * ========================================================================= */
const Engine = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC({ latencyHint: 'interactive' });

  const isOffline = (c) => typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext;
  const dbToGain = (db) => (db <= -60 ? 0 : Math.pow(10, db / 20));

  function setP(c, param, v) {
    if (isOffline(c)) param.value = v;
    else param.setTargetAtTime(v, c.currentTime, 0.015);
  }

  /* ---------- utilidades ---------- */
  function noiseBuffer(c, seconds) {
    const len = Math.floor(c.sampleRate * seconds);
    const b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function noiseSrc(c) {
    const s = c.createBufferSource();
    s.buffer = c._noise || (c._noise = noiseBuffer(c, 3));
    s.loop = true;
    return s;
  }
  function makeImpulse(c, seconds = 3, decay = 2.6) {
    const len = Math.floor(c.sampleRate * seconds);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  const curveCache = new Map();
  function driveCurve(amount) {
    const key = Math.round(amount * 100);
    if (curveCache.has(key)) return curveCache.get(key);
    const n = 2048, curve = new Float32Array(n), k = key / 100 * 40;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = k === 0 ? x : ((1 + k) * x) / (1 + k * Math.abs(x));
    }
    curveCache.set(key, curve);
    return curve;
  }
  function normalize(buf, target = 0.89) {
    let peak = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    }
    if (peak > 0) {
      const g = target / peak;
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < d.length; i++) d[i] *= g;
      }
    }
    return buf;
  }

  /* ---------- canal de pista ---------- */
  function buildChannel(c, dest, impulse) {
    const n = {};
    n.input = c.createGain();
    n.low = c.createBiquadFilter(); n.low.type = 'lowshelf'; n.low.frequency.value = 180;
    n.mid = c.createBiquadFilter(); n.mid.type = 'peaking'; n.mid.frequency.value = 1200; n.mid.Q.value = 0.9;
    n.high = c.createBiquadFilter(); n.high.type = 'highshelf'; n.high.frequency.value = 6000;
    n.filter = c.createBiquadFilter(); n.filter.type = 'allpass';
    n.drive = c.createWaveShaper(); n.drive.oversample = '2x';
    n.comp = c.createDynamicsCompressor();
    n.makeup = c.createGain();
    n.delaySend = c.createGain(); n.delay = c.createDelay(4); n.fb = c.createGain();
    n.delayTone = c.createBiquadFilter(); n.delayTone.type = 'lowpass'; n.delayTone.frequency.value = 4500;
    n.verbSend = c.createGain(); n.verb = c.createConvolver(); n.verb.buffer = impulse;
    n.fader = c.createGain(); n.pan = c.createStereoPanner();
    n.analyser = c.createAnalyser(); n.analyser.fftSize = 2048;

    n.input.connect(n.low); n.low.connect(n.mid); n.mid.connect(n.high); n.high.connect(n.filter);
    n.filter.connect(n.drive); n.drive.connect(n.comp); n.comp.connect(n.makeup);
    // ranura de inserts (plugins) entre la dinámica y el fader/envíos
    n.insIn = c.createGain(); n.insOut = c.createGain(); n.inserts = [];
    n.makeup.connect(n.insIn); n.insIn.connect(n.insOut);
    n.insOut.connect(n.fader);
    n.insOut.connect(n.delaySend); n.delaySend.connect(n.delay); n.delay.connect(n.delayTone);
    n.delayTone.connect(n.fb); n.fb.connect(n.delay); n.delayTone.connect(n.fader);
    n.insOut.connect(n.verbSend); n.verbSend.connect(n.verb); n.verb.connect(n.fader);
    n.fader.connect(n.pan); n.pan.connect(dest); n.pan.connect(n.analyser);

    n.apply = (fx, gain, pan, bpm) => {
      setP(c, n.low.gain, fx.eqLow); setP(c, n.mid.gain, fx.eqMid); setP(c, n.high.gain, fx.eqHigh);
      if (fx.filterType === 'off') n.filter.type = 'allpass';
      else n.filter.type = fx.filterType;
      setP(c, n.filter.frequency, Math.min(fx.filterFreq, c.sampleRate / 2 - 100));
      setP(c, n.filter.Q, fx.filterQ);
      n.drive.curve = fx.drive > 0.005 ? driveCurve(fx.drive) : null;
      setP(c, n.comp.threshold, fx.compThresh); setP(c, n.comp.ratio, fx.compRatio);
      n.comp.attack.value = 0.01; n.comp.release.value = 0.2; n.comp.knee.value = 6;
      setP(c, n.makeup.gain, dbToGain(-fx.compThresh * (1 - 1 / fx.compRatio) * 0.4));
      setP(c, n.delay.delayTime, Math.min(3.9, fx.delayBeats * 60 / bpm));
      setP(c, n.fb.gain, fx.delayFb); setP(c, n.delaySend.gain, fx.delayMix);
      setP(c, n.verbSend.gain, fx.reverbMix * 1.2);
      setP(c, n.fader.gain, gain); setP(c, n.pan.pan, pan);
    };
    /** Reemplaza la cadena de plugins: nodes = [{input, output, dispose?}] */
    n.setInserts = (nodes) => {
      try { n.insIn.disconnect(); } catch (e) { /* */ }
      n.inserts.forEach((x) => { try { x.output.disconnect(); x.dispose?.(); } catch (e) { /* */ } });
      n.inserts = nodes;
      let prev = n.insIn;
      for (const x of nodes) { prev.connect(x.input); prev = x.output; }
      prev.connect(n.insOut);
    };
    n.disconnect = () => { try { n.pan.disconnect(); n.input.disconnect(); } catch (e) { /* ya desconectado */ } };
    return n;
  }

  /* ---------- bus máster ---------- */
  /** Curva de techo: lineal hasta el 90 % del techo y luego se curva suave hasta el techo exacto. */
  function ceilingCurve(ceil, n = 8192) {
    const k = ceil * 0.9, room = ceil - k, cv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a <= k ? a : k + room * Math.tanh((a - k) / room)); }
    return cv;
  }
  function buildMaster(c, dest) {
    const m = {};
    m.input = c.createGain();
    m.low = c.createBiquadFilter(); m.low.type = 'lowshelf'; m.low.frequency.value = 120;
    m.mid = c.createBiquadFilter(); m.mid.type = 'peaking'; m.mid.frequency.value = 1500; m.mid.Q.value = 0.7;
    m.high = c.createBiquadFilter(); m.high.type = 'highshelf'; m.high.frequency.value = 9000;
    m.sat = c.createWaveShaper(); m.sat.oversample = '4x';
    m.comp = c.createDynamicsCompressor();
    // imagen estéreo (M/S)
    m.split = c.createChannelSplitter(2); m.merge = c.createChannelMerger(2);
    m.ll = c.createGain(); m.lr = c.createGain(); m.rl = c.createGain(); m.rr = c.createGain();
    m.limiter = c.createDynamicsCompressor();
    m.out = c.createGain();
    // seguro final: recorte suave al techo, con sobremuestreo (el compresor solo no frena todos los picos)
    m.clip = c.createWaveShaper(); m.clip.oversample = 'none'; // sin sobremuestreo: el filtro de bajada rebasaría el techo
    m.analyser = c.createAnalyser(); m.analyser.fftSize = 4096; m.analyser.smoothingTimeConstant = 0.82;
    m.aSplit = c.createChannelSplitter(2);
    m.anL = c.createAnalyser(); m.anL.fftSize = 2048;
    m.anR = c.createAnalyser(); m.anR.fftSize = 2048;

    m.input.connect(m.low); m.low.connect(m.mid); m.mid.connect(m.high); m.high.connect(m.sat);
    m.sat.connect(m.comp); m.comp.connect(m.split);
    m.split.connect(m.ll, 0); m.split.connect(m.rl, 0); m.split.connect(m.lr, 1); m.split.connect(m.rr, 1);
    m.ll.connect(m.merge, 0, 0); m.lr.connect(m.merge, 0, 0);
    m.rl.connect(m.merge, 0, 1); m.rr.connect(m.merge, 0, 1);
    // orden de masterización: ganancia → limitador → techo (nada sube después del limitador)
    m.merge.connect(m.out); m.out.connect(m.limiter); m.limiter.connect(m.clip); m.clip.connect(dest);
    m.clip.connect(m.analyser); m.clip.connect(m.aSplit); m.aSplit.connect(m.anL, 0); m.aSplit.connect(m.anR, 1);

    m.apply = (p) => {
      setP(c, m.low.gain, p.eqLow); setP(c, m.mid.gain, p.eqMid); setP(c, m.high.gain, p.eqHigh);
      m.sat.curve = p.sat > 0.005 ? driveCurve(p.sat * 0.5) : null;
      setP(c, m.comp.threshold, p.compThresh); setP(c, m.comp.ratio, p.compRatio);
      setP(c, m.comp.attack, p.compAttack); setP(c, m.comp.release, p.compRelease); m.comp.knee.value = 8;
      const w = p.width, a = (1 + w) / 2, b = (1 - w) / 2;
      setP(c, m.ll.gain, a); setP(c, m.rr.gain, a); setP(c, m.lr.gain, b); setP(c, m.rl.gain, b);
      setP(c, m.limiter.threshold, p.ceiling - 1); m.limiter.ratio.value = 20; m.limiter.knee.value = 1;
      m.limiter.attack.value = 0.001; m.limiter.release.value = 0.08;
      if (m.clipCeil !== p.ceiling) { m.clipCeil = p.ceiling; m.clip.curve = ceilingCurve(dbToGain(p.ceiling - 0.05)); }
      setP(c, m.out.gain, dbToGain(p.outDb) * (p.compRatio > 1 ? dbToGain(-p.compThresh * (1 - 1 / p.compRatio) * 0.35) : 1));
    };
    return m;
  }

  /* ---------- generador de sonidos (síntesis offline) ---------- */
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const Gen = {
    kick(c, out, t, v = 1) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.55);
      const n = noiseSrc(c), hp = c.createBiquadFilter(), ng = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 3000;
      ng.gain.setValueAtTime(v * 0.3, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
      n.connect(hp); hp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.03);
    },
    snare(c, out, t, v = 0.9) {
      const n = noiseSrc(c), hp = c.createBiquadFilter(), g = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 1100;
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      n.connect(hp); hp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.25);
      const o = c.createOscillator(), og = c.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
      og.gain.setValueAtTime(v * 0.6, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.15);
    },
    hat(c, out, t, v = 0.35, len = 0.045) {
      const n = noiseSrc(c), hp = c.createBiquadFilter(), g = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 7500;
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      n.connect(hp); hp.connect(g); g.connect(out); n.start(t); n.stop(t + len + 0.02);
    },
    clap(c, out, t, v = 0.8) {
      const n = noiseSrc(c), bp = c.createBiquadFilter(), g = c.createGain();
      bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t);
      for (let k = 0; k < 3; k++) {
        const tt = t + k * 0.011;
        g.gain.setValueAtTime(v, tt); g.gain.exponentialRampToValueAtTime(0.05, tt + 0.01);
      }
      g.gain.setValueAtTime(v * 0.8, t + 0.035); g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + 0.3);
    },
    tom(c, out, t, f0 = 110, f1 = 55, v = 1, dec = 0.9) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dec * 0.5);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dec);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dec + 0.05);
      const n = noiseSrc(c), lp = c.createBiquadFilter(), ng = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 900;
      ng.gain.setValueAtTime(v * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      n.connect(lp); lp.connect(ng); ng.connect(out); n.start(t); n.stop(t + 0.15);
    },
    note(c, out, t, midi, dur, o = {}) {
      const type = o.type || 'sawtooth', v = o.v ?? 0.3, a = o.a ?? 0.005, r = o.r ?? 0.12;
      const lp = c.createBiquadFilter(), g = c.createGain();
      lp.type = 'lowpass'; lp.Q.value = o.q ?? 1;
      const cut = o.cutoff ?? 2000;
      lp.frequency.setValueAtTime(cut * (o.fenv ?? 1), t);
      lp.frequency.exponentialRampToValueAtTime(cut, t + (o.fdec ?? 0.2));
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
      g.gain.setValueAtTime(v, t + Math.max(a, dur)); g.gain.linearRampToValueAtTime(0, t + Math.max(a, dur) + r);
      lp.connect(g); g.connect(out);
      const det = o.detune ?? 7;
      [-det, det].forEach((d) => {
        const osc = c.createOscillator(); osc.type = type; osc.frequency.value = mtof(midi); osc.detune.value = d;
        osc.connect(lp); osc.start(t); osc.stop(t + Math.max(a, dur) + r + 0.05);
      });
      return lp;
    },
  };

  async function render(seconds, fn, sr) {
    const rate = sr || ctx.sampleRate;
    const c = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    const out = c.createGain(); out.connect(c.destination);
    fn(c, out);
    return c.startRendering();
  }

  async function generateLibrary(bpm, onProgress) {
    const sp = 60 / bpm, bar = 4 * sp;
    const L = [];
    const defs = [];
    const add = (name, cat, secs, fn, loop = false) => defs.push({ name, cat, secs, fn, loop });

    // Percusión
    add('Kick', 'Percusión', 0.6, (c, o) => Gen.kick(c, o, 0));
    add('Snare', 'Percusión', 0.4, (c, o) => Gen.snare(c, o, 0));
    add('Hi-Hat', 'Percusión', 0.15, (c, o) => Gen.hat(c, o, 0, 0.5, 0.07));
    add('Clap', 'Percusión', 0.4, (c, o) => Gen.clap(c, o, 0));
    add('Taiko', 'Percusión', 1.4, (c, o) => { Gen.tom(c, o, 0, 95, 48, 1, 1.3); });
    add('Tom Épico', 'Percusión', 1.2, (c, o) => Gen.tom(c, o, 0, 150, 70, 1, 1.0));

    // FX cinemáticos
    add('Impacto Cinemático', 'FX Cinemáticos', 5, (c, o) => {
      const rv = c.createConvolver(); rv.buffer = makeImpulse(c, 3.5, 2.2);
      const wet = c.createGain(); wet.gain.value = 0.4; rv.connect(wet); wet.connect(o);
      const bus = c.createGain(); bus.connect(o); bus.connect(rv);
      Gen.kick(c, bus, 0, 1); Gen.tom(c, bus, 0, 90, 38, 0.9, 1.8);
      const s = c.createOscillator(), sg = c.createGain();
      s.frequency.setValueAtTime(65, 0); s.frequency.exponentialRampToValueAtTime(27, 2.2);
      sg.gain.setValueAtTime(0.9, 0); sg.gain.exponentialRampToValueAtTime(0.001, 3.2);
      s.connect(sg); sg.connect(bus); s.start(0); s.stop(3.3);
      const n = noiseSrc(c), lp = c.createBiquadFilter(), ng = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 600;
      ng.gain.setValueAtTime(0.8, 0); ng.gain.exponentialRampToValueAtTime(0.001, 1.4);
      n.connect(lp); lp.connect(ng); ng.connect(bus); n.start(0); n.stop(1.5);
    });
    add('Riser 4s', 'FX Cinemáticos', 4, (c, o) => {
      const n = noiseSrc(c), bp = c.createBiquadFilter(), g = c.createGain();
      bp.type = 'bandpass'; bp.Q.value = 3;
      bp.frequency.setValueAtTime(300, 0); bp.frequency.exponentialRampToValueAtTime(9000, 3.9);
      g.gain.setValueAtTime(0.02, 0); g.gain.exponentialRampToValueAtTime(0.9, 3.85); g.gain.linearRampToValueAtTime(0, 4);
      n.connect(bp); bp.connect(g); g.connect(o); n.start(0);
      const s = c.createOscillator(), sg = c.createGain(), lp = c.createBiquadFilter();
      s.type = 'sawtooth'; s.frequency.setValueAtTime(70, 0); s.frequency.exponentialRampToValueAtTime(880, 3.9);
      lp.frequency.value = 2500;
      sg.gain.setValueAtTime(0.001, 0); sg.gain.exponentialRampToValueAtTime(0.25, 3.85); sg.gain.linearRampToValueAtTime(0, 4);
      s.connect(lp); lp.connect(sg); sg.connect(o); s.start(0);
    });
    add('Downlifter', 'FX Cinemáticos', 3, (c, o) => {
      const n = noiseSrc(c), bp = c.createBiquadFilter(), g = c.createGain();
      bp.type = 'bandpass'; bp.Q.value = 2;
      bp.frequency.setValueAtTime(8000, 0); bp.frequency.exponentialRampToValueAtTime(150, 2.9);
      g.gain.setValueAtTime(0.8, 0); g.gain.exponentialRampToValueAtTime(0.001, 2.95);
      n.connect(bp); bp.connect(g); g.connect(o); n.start(0);
    });
    add('Whoosh', 'FX Cinemáticos', 1.6, (c, o) => {
      const n = noiseSrc(c), bp = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
      bp.type = 'bandpass'; bp.Q.value = 1.5;
      bp.frequency.setValueAtTime(400, 0); bp.frequency.exponentialRampToValueAtTime(4000, 0.7); bp.frequency.exponentialRampToValueAtTime(350, 1.5);
      g.gain.setValueAtTime(0.001, 0); g.gain.exponentialRampToValueAtTime(0.9, 0.7); g.gain.exponentialRampToValueAtTime(0.001, 1.55);
      p.pan.setValueAtTime(-0.9, 0); p.pan.linearRampToValueAtTime(0.9, 1.5);
      n.connect(bp); bp.connect(g); g.connect(p); p.connect(o); n.start(0);
    });
    add('Braaam', 'FX Cinemáticos', 4, (c, o) => {
      const lp = c.createBiquadFilter(), sh = c.createWaveShaper(), g = c.createGain();
      lp.type = 'lowpass'; lp.Q.value = 4;
      lp.frequency.setValueAtTime(180, 0); lp.frequency.exponentialRampToValueAtTime(2600, 0.45); lp.frequency.exponentialRampToValueAtTime(500, 3.5);
      sh.curve = driveCurve(0.4);
      g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.5, 0.06); g.gain.setValueAtTime(0.5, 2.2); g.gain.linearRampToValueAtTime(0, 3.9);
      lp.connect(sh); sh.connect(g); g.connect(o);
      [36, 43, 48, 24].forEach((m) => [-14, 0, 14].forEach((d) => {
        const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = mtof(m); osc.detune.value = d;
        osc.connect(lp); osc.start(0); osc.stop(4);
      }));
    });
    add('Sub Drop', 'FX Cinemáticos', 2.5, (c, o) => {
      const s = c.createOscillator(), g = c.createGain();
      s.frequency.setValueAtTime(90, 0); s.frequency.exponentialRampToValueAtTime(24, 1.8);
      g.gain.setValueAtTime(1, 0); g.gain.exponentialRampToValueAtTime(0.001, 2.4);
      s.connect(g); g.connect(o); s.start(0); s.stop(2.5);
    });

    // Texturas
    add('Pad Cm (4 compases)', 'Texturas', 4 * bar, (c, o) => {
      [48, 51, 55, 58, 60].forEach((m) => Gen.note(c, o, 0, m, 4 * bar - 1.6, { cutoff: 900, a: 1.2, r: 1.4, v: 0.12, detune: 12 }));
    }, true);
    add('Drone Oscuro', 'Texturas', 9, (c, o) => {
      const lp = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 3;
      lfo.frequency.value = 0.13; lg.gain.value = 260; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(0);
      g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.35, 2); g.gain.setValueAtTime(0.35, 7); g.gain.linearRampToValueAtTime(0, 9);
      lp.connect(g); g.connect(o);
      [33, 40, 45].forEach((m) => [-9, 9].forEach((d) => {
        const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = mtof(m); osc.detune.value = d;
        osc.connect(lp); osc.start(0);
      }));
    });
    add('Campanas', 'Texturas', 4.5, (c, o) => {
      [[72, 0], [75, 0.5], [79, 1], [84, 1.6]].forEach(([m, t]) => {
        [[1, 0.5], [2.76, 0.2], [5.4, 0.08]].forEach(([ratio, v]) => {
          const osc = c.createOscillator(), g = c.createGain();
          osc.frequency.value = mtof(m) * ratio;
          g.gain.setValueAtTime(v * 0.6, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.8 / ratio + 0.4);
          osc.connect(g); g.connect(o); osc.start(t); osc.stop(t + 3.5);
        });
      });
    });

    // Loops (sincronizados al tempo)
    add('Beat Cinemático', 'Loops', bar, (c, o) => {
      for (let i = 0; i < 8; i++) Gen.hat(c, o, i * sp / 2, i % 2 ? 0.16 : 0.28);
      [0, 2.5].forEach((b) => Gen.kick(c, o, b * sp));
      [1, 3].forEach((b) => Gen.snare(c, o, b * sp, 0.75));
    }, true);
    add('Taikos Épicos', 'Loops', bar, (c, o) => {
      [[0, 1], [0.75, 0.6], [1.5, 0.8], [2, 1], [3, 0.9], [3.25, 0.55], [3.5, 0.7]].forEach(([b, v]) => Gen.tom(c, o, b * sp, 95, 48, v, 0.9));
      [1, 3].forEach((b) => Gen.clap(c, o, b * sp, 0.4));
    }, true);
    add('Hats 16avos', 'Loops', bar, (c, o) => {
      for (let i = 0; i < 16; i++) Gen.hat(c, o, i * sp / 4, [0.35, 0.12, 0.22, 0.12][i % 4], 0.04);
    }, true);
    add('Bajo Pulsante', 'Loops', bar, (c, o) => {
      [36, 36, 36, 39, 36, 36, 43, 41].forEach((m, i) => Gen.note(c, o, i * sp / 2, m, sp / 2 * 0.85, { cutoff: 420, fenv: 5, fdec: 0.16, v: 0.45, q: 4, r: 0.04 }));
    }, true);
    add('Arpegio Cm', 'Loops', bar, (c, o) => {
      [60, 63, 67, 70, 72, 70, 67, 63, 60, 63, 67, 70, 72, 75, 72, 67].forEach((m, i) => Gen.note(c, o, i * sp / 4, m, sp / 4 * 0.6, { type: 'triangle', cutoff: 3200, v: 0.22, r: 0.08, detune: 4 }));
    }, true);
    add('Ostinato Cuerdas', 'Loops', bar, (c, o) => {
      [48, 48, 55, 48, 51, 48, 55, 48, 46, 46, 53, 46, 51, 46, 53, 46].forEach((m, i) => Gen.note(c, o, i * sp / 4, m, sp / 4 * 0.55, { cutoff: 2200, fenv: 1.6, v: 0.16, detune: 11, r: 0.06 }));
    }, true);

    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      const b = await render(d.secs, d.fn);
      normalize(b, 0.89);
      L.push({ name: d.name, cat: d.cat, buffer: b, loop: d.loop });
      if (onProgress) onProgress((i + 1) / defs.length, d.name);
    }
    return L;
  }

  /* ---------- exportación WAV ---------- */
  /** WAV PCM de 16 bits (con dither) o 24 bits (grabaciones y exportación final). */
  /** WAV PCM 16 bits (con dither TPDF), 24 bits, o 32 bits flotante (IEEE, formato 3). */
  function encodeWav(buf, bits = 16) {
    const nch = buf.numberOfChannels, sr = buf.sampleRate, len = buf.length, B = bits === 32 ? 4 : bits === 24 ? 3 : 2;
    const bytes = len * nch * B;
    const ab = new ArrayBuffer(44 + bytes), dv = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + bytes, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, B === 4 ? 3 : 1, true); dv.setUint16(22, nch, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * nch * B, true); dv.setUint16(32, nch * B, true);
    dv.setUint16(34, B * 8, true); ws(36, 'data'); dv.setUint32(40, bytes, true);
    const chs = []; for (let c = 0; c < nch; c++) chs.push(buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i++) {
      for (let c = 0; c < nch; c++) {
        if (B === 4) { dv.setFloat32(o, chs[c][i], true); o += 4; } else if (B === 3) {
          const v = Math.max(-1, Math.min(1, chs[c][i])), x = Math.round(v < 0 ? v * 0x800000 : v * 0x7fffff);
          dv.setUint8(o, x & 0xff); dv.setUint8(o + 1, (x >> 8) & 0xff); dv.setUint8(o + 2, (x >> 16) & 0xff); o += 3;
        } else {
          // dither TPDF
          let v = chs[c][i] + (Math.random() - Math.random()) / 32768;
          v = Math.max(-1, Math.min(1, v));
          dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
        }
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  return { ctx, buildChannel, buildMaster, makeImpulse, generateLibrary, encodeWav, normalize, driveCurve, dbToGain, isOffline };
})();

window.Engine = Engine;
