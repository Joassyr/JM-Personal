'use strict';
/* =========================================================================
 * SONORA STUDIO — Generadores de diseño sonoro
 * Síntesis procedural de ambientes, walla (multitudes), foley, efectos
 * celestiales / de tinieblas / batalla, y procesos de voz.
 * Todo se renderiza offline a AudioBuffer: no requiere archivos externos.
 * ========================================================================= */
const SonoraFX = (() => {
  const ctx = Engine.ctx;
  const SR = () => ctx.sampleRate;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const VOWELS = { a: [800, 1200], e: [500, 1900], i: [320, 2300], o: [500, 900], u: [330, 800] };

  /* ---------- utilidades ---------- */
  function off(dur, ch = 2) { return new OfflineAudioContext(ch, Math.max(1, Math.ceil(SR() * dur)), SR()); }
  function noise(c, dur) {
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * Math.min(dur, 4)), c.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; return s;
  }
  function bq(c, type, f, q = 1, gain = 0) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; }
  function gain(c, v = 1) { const g = c.createGain(); g.gain.value = v; return g; }
  function pan(c, v) { const p = c.createStereoPanner(); p.pan.value = v; return p; }
  /** Conecta node→dest y devuelve node (para pasarlo como destino intermedio). */
  function via(node, dest) { node.connect(dest); return node; }
  function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
  /** Escribe muestras directamente (más rápido que nodos para granos/crepitar). */
  function direct(dur, fn) {
    const b = ctx.createBuffer(2, Math.max(1, Math.ceil(SR() * dur)), SR());
    fn(b.getChannelData(0), b.getChannelData(1), SR());
    return b;
  }
  function addReverb(c, input, dest, mix, secs = 3, decay = 2.6) {
    const cv = c.createConvolver(); cv.buffer = Engine.makeImpulse(c, secs, decay);
    const w = gain(c, mix); input.connect(dest); input.connect(cv); cv.connect(w); w.connect(dest);
  }
  async function reverbBuf(buf, mix, secs = 3, decay = 2.6, tail = true) {
    const c = new OfflineAudioContext(2, buf.length + (tail ? Math.ceil(secs * buf.sampleRate) : 0), buf.sampleRate);
    const s = c.createBufferSource(); s.buffer = buf; const g = gain(c, 1); s.connect(g);
    addReverb(c, g, c.destination, mix, secs, decay); s.start(0);
    return c.startRendering();
  }
  function reverse(buf) { for (let ch = 0; ch < buf.numberOfChannels; ch++) buf.getChannelData(ch).reverse(); return buf; }
  /** Convierte un buffer en loop sin costura: funde el final sobre el principio. */
  function makeSeamless(buf, xf = 1.5) {
    const sr = buf.sampleRate, n = Math.min(Math.floor(xf * sr), Math.floor(buf.length / 3));
    const out = ctx.createBuffer(buf.numberOfChannels, buf.length - n, sr);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch), o = out.getChannelData(ch);
      o.set(d.subarray(0, buf.length - n));
      for (let i = 0; i < n; i++) {
        const t = i / n, a = Math.cos(t * Math.PI / 2), b = Math.sin(t * Math.PI / 2);
        o[i] = d[i] * b + d[buf.length - n + i] * a;
      }
    }
    return out;
  }
  /** Cambio de tono granular que conserva la duración (ventanas Hann al 75%). */
  function pitchShift(buf, ratio, grainMs = 60) {
    const sr = buf.sampleRate, L = Math.floor(grainMs / 1000 * sr), H = Math.floor(L / 4);
    const out = ctx.createBuffer(buf.numberOfChannels, buf.length, sr);
    const win = new Float32Array(L); for (let i = 0; i < L; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / L);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch), o = out.getChannelData(ch);
      for (let start = 0; start < buf.length; start += H) {
        // lee desde un punto centrado para que el grano no "camine" fuera de su sitio
        const src0 = start + (L / 2) * (1 - ratio);
        for (let i = 0; i < L && start + i < buf.length; i++) {
          const pos = src0 + i * ratio, k = Math.floor(pos), fr = pos - k;
          if (k < 0 || k + 1 >= d.length) continue;
          o[start + i] += (d[k] * (1 - fr) + d[k + 1] * fr) * win[i];
        }
      }
      for (let i = 0; i < o.length; i++) o[i] *= 0.5; // suma de Hann al 75% ≈ 2
    }
    return out;
  }
  function mixInto(dst, src, at = 0, g = 1) {
    const o = Math.floor(at * dst.sampleRate);
    for (let ch = 0; ch < dst.numberOfChannels; ch++) {
      const d = dst.getChannelData(ch), s = src.getChannelData(Math.min(ch, src.numberOfChannels - 1));
      for (let i = 0; i < s.length && o + i < d.length; i++) d[o + i] += s[i] * g;
    }
    return dst;
  }
  const fin = (b, peak = 0.89) => Engine.normalize(b, peak);

  /* ---------- voces sintéticas (walla, susurros, risas) ---------- */
  function voice(c, dest, t0, dur, o) {
    const src = o.whisper ? noise(c, dur) : c.createOscillator();
    if (!o.whisper) { src.type = 'sawtooth'; src.frequency.value = o.f0; }
    const f1 = bq(c, 'bandpass', 700, 7), f2 = bq(c, 'bandpass', 1300, 9), env = gain(c, 0), sum = gain(c, 1);
    src.connect(f1); src.connect(f2); f1.connect(sum); f2.connect(sum); sum.connect(env); env.connect(dest);
    let t = t0 + rnd(0, 0.6); const end = t0 + dur;
    while (t < end) {
      const len = rnd(0.08, 0.22) / o.agit, v = pick(Object.values(VOWELS)), amp = rnd(0.3, 1) * o.level;
      f1.frequency.setValueAtTime(v[0] * o.formant, t); f2.frequency.setValueAtTime(v[1] * o.formant, t);
      if (!o.whisper) src.frequency.setTargetAtTime(o.f0 * rnd(0.85, 1.18) * (o.laugh ? 1.3 : 1), t, 0.04);
      env.gain.setTargetAtTime(amp, t, 0.015); env.gain.setTargetAtTime(0, t + len * 0.7, 0.03);
      t += len;
      if (Math.random() < 0.12 * (o.pauses ?? 1)) t += rnd(0.2, 0.9);
    }
    src.start(t0); src.stop(end + 0.3);
  }

  /* ---------- foley: pasos ---------- */
  const SURF = {
    piedra: { f: 2200, q: 1.2, dec: 0.05, body: 140, grit: 0.15 },
    tierra: { f: 1400, q: 0.6, dec: 0.09, body: 90, grit: 0.7 },
    madera: { f: 900, q: 2.5, dec: 0.07, body: 220, grit: 0.1 },
    arena: { f: 3000, q: 0.5, dec: 0.14, body: 60, grit: 1 },
  };
  function step(c, dest, t, s, v, p) {
    [0, 0.045].forEach((dt, k) => {
      const n = noise(c, 0.3), f = bq(c, 'bandpass', s.f * rnd(0.85, 1.15), s.q), g = gain(c, 0), pp = pan(c, p);
      chain(n, f, g, pp, dest);
      const a = v * (k ? 0.6 : 1);
      g.gain.setValueAtTime(a, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + s.dec * (1 + s.grit));
      n.start(t + dt); n.stop(t + dt + 0.3);
      const o = c.createOscillator(), og = gain(c, 0); o.frequency.value = s.body; chain(o, og, pp);
      og.gain.setValueAtTime(a * 0.5, t + dt); og.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.06);
      o.start(t + dt); o.stop(t + dt + 0.1);
    });
  }

  /* ---------- golpe metálico (espadas) ---------- */
  function metalHit(c, dest, t, v = 1, base = 1200, p = 0) {
    const pp = pan(c, p); pp.connect(dest);
    [1, 2.76, 5.4, 8.93, 13.3].forEach((r, i) => {
      const o = c.createOscillator(), g = gain(c, 0); o.frequency.value = base * r * rnd(0.98, 1.02);
      chain(o, g, pp); g.gain.setValueAtTime(v * 0.35 / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.4 / (1 + i * 0.4));
      o.start(t); o.stop(t + 1.6);
    });
    const n = noise(c, 0.2), h = bq(c, 'highpass', 2500), g = gain(c, 0); chain(n, h, g, pp);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08); n.start(t); n.stop(t + 0.1);
  }
  function knock(c, dest, t, v, f = 170) {
    const n = noise(c, 0.2), b = bq(c, 'bandpass', f, 9), g = gain(c, 0); chain(n, b, g, dest);
    g.gain.setValueAtTime(v * 4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); n.start(t); n.stop(t + 0.2);
    const n2 = noise(c, 0.1), h = bq(c, 'bandpass', 2200, 1.5), g2 = gain(c, 0); chain(n2, h, g2, dest);
    g2.gain.setValueAtTime(v * 0.5, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.02); n2.start(t); n2.stop(t + 0.03);
  }
  function shimmer(c, dest, t0, dur, bright, rise = true) {
    const root = 72 + Math.round(bright * 5), notes = [0, 4, 7, 11, 12, 16, 19, 24];
    notes.forEach((n) => {
      for (let k = 0; k < 3; k++) {
        const o = c.createOscillator(), g = gain(c, 0), pp = pan(c, rnd(-0.8, 0.8));
        const t = t0 + rnd(0, dur * 0.5), f = 440 * Math.pow(2, (root + n - 69) / 12);
        o.frequency.setValueAtTime(f, t); if (rise) o.frequency.linearRampToValueAtTime(f * 1.01, t + dur * 0.6);
        o.detune.value = rnd(-8, 8); chain(o, g, pp, dest);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + rnd(0.05, 0.4)); g.gain.exponentialRampToValueAtTime(0.0005, t + rnd(1, dur));
        o.start(t); o.stop(t0 + dur + 0.2);
      }
    });
  }

  /* =================== CATÁLOGO DE GENERADORES =================== */
  const P = (k, label, min, max, def, extra = {}) => ({ k, label, min, max, def, ...extra });
  const DUR = (def = 20, max = 60) => P('dur', 'Duración', 2, max, def, { fmt: (v) => v.toFixed(0) + ' s' });
  const PCT = (v) => Math.round(v * 100) + '%';

  const LIST = [
    /* ----- AMBIENTES ----- */
    {
      id: 'viento', name: 'Viento', cat: 'Ambiente', role: 'amb',
      desc: 'Aire en movimiento. Bajo = brisa nocturna; alto = desierto o tormenta. Base para AMB-06, AMB-08 y AMB-11.',
      params: [DUR(24), P('int', 'Intensidad', 0, 1, 0.4, { fmt: PCT }), P('gust', 'Ráfagas', 0, 1, 0.5, { fmt: PCT }), P('tone', 'Tono', 0, 1, 0.4, { fmt: PCT })],
      async render(p) {
        const c = off(p.dur + 1.5);
        [-0.6, 0.6].forEach((pn) => {
          const n = noise(c, 4), b = bq(c, 'bandpass', 300 + p.tone * 900, 0.8 + p.gust * 2), l = bq(c, 'lowpass', 1500 + p.int * 4000), g = gain(c, 0.25 + p.int * 0.6);
          chain(n, b, l, g, pan(c, pn), c.destination);
          for (let t = 0; t < p.dur + 1.5; t += rnd(0.8, 2.5)) {
            b.frequency.linearRampToValueAtTime((250 + p.tone * 900) * rnd(0.6, 1 + p.gust * 1.8), t);
            g.gain.linearRampToValueAtTime((0.15 + p.int * 0.6) * rnd(1 - p.gust * 0.8, 1 + p.gust * 0.5), t);
          }
          n.start(0);
        });
        return makeSeamless(fin(await c.startRendering(), 0.7), 1.5);
      },
    },
    {
      id: 'noche', name: 'Noche (grillos)', cat: 'Ambiente', role: 'amb',
      desc: 'Noche abierta con grillos y aire suave. Útil para AMB-06 Observatorio y AMB-09 Belén de noche.',
      params: [DUR(24), P('n', 'Grillos', 1, 10, 4, { step: 1, fmt: (v) => Math.round(v) }), P('air', 'Aire', 0, 1, 0.3, { fmt: PCT })],
      async render(p) {
        const c = off(p.dur + 1.5), D = p.dur + 1.5;
        const n = noise(c, 4), l = bq(c, 'lowpass', 700), g = gain(c, 0.08 + p.air * 0.3); chain(n, l, g, c.destination); n.start(0);
        for (let k = 0; k < Math.round(p.n); k++) {
          const o = c.createOscillator(), e = gain(c, 0), pp = pan(c, rnd(-0.9, 0.9)), far = rnd(0.2, 1);
          o.frequency.value = rnd(4200, 5400); chain(o, e, pp, c.destination);
          const per = rnd(0.45, 1.1), pulses = Math.floor(rnd(2, 5));
          for (let t = rnd(0, 1); t < D; t += per * rnd(0.9, 1.1)) {
            for (let q = 0; q < pulses; q++) { const tt = t + q * 0.035; e.gain.setValueAtTime(0.05 * far, tt); e.gain.setValueAtTime(0, tt + 0.02); }
          }
          o.start(0);
        }
        return makeSeamless(fin(await c.startRendering(), 0.6), 1.5);
      },
    },
    {
      id: 'fogata', name: 'Fogata / fuego', cat: 'Ambiente', role: 'amb',
      desc: 'Crepitar de leña y rumor del fuego. AMB-11 Colina de los pastores, o fuego lejano en la corte (AMB-01).',
      params: [DUR(20), P('crack', 'Crepitar', 0, 1, 0.5, { fmt: PCT }), P('roar', 'Llama', 0, 1, 0.4, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 1.5;
        const b = direct(D, (L, R, sr) => {
          let lp = 0;
          for (let i = 0; i < L.length; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.02; const v = lp * (0.3 + p.roar * 1.2); L[i] = v; R[i] = v * 0.9; }
          const rate = 6 + p.crack * 40;
          for (let t = 0; t < D; t += -Math.log(Math.random()) / rate) {
            const s0 = Math.floor(t * sr), len = Math.floor(rnd(0.0008, 0.006) * sr), a = rnd(0.1, 1) * (0.3 + p.crack * 0.7), pn = Math.random();
            for (let k = 0; k < len && s0 + k < L.length; k++) { const v = (Math.random() * 2 - 1) * a * Math.exp(-k / (len * 0.3)); L[s0 + k] += v * (1 - pn); R[s0 + k] += v * pn; }
          }
        });
        return makeSeamless(fin(b, 0.75), 1.2);
      },
    },
    {
      id: 'lluvia', name: 'Lluvia', cat: 'Ambiente', role: 'amb',
      desc: 'Lluvia suave a fuerte, con gotas individuales.',
      params: [DUR(20), P('int', 'Intensidad', 0, 1, 0.5, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 1.5;
        const b = direct(D, (L, R, sr) => {
          let a = 0, z = 0;
          for (let i = 0; i < L.length; i++) { const w = Math.random() * 2 - 1; a = 0.6 * a + 0.4 * w; z = w - a; L[i] = z * 0.25 * (0.3 + p.int); R[i] = (Math.random() * 2 - 1) * 0.08 * (0.3 + p.int); }
          const rate = 30 + p.int * 300;
          for (let t = 0; t < D; t += -Math.log(Math.random()) / rate) {
            const s0 = Math.floor(t * sr), f = rnd(1500, 5000), len = Math.floor(0.012 * sr), amp = rnd(0.05, 0.3), pn = Math.random();
            for (let k = 0; k < len && s0 + k < L.length; k++) { const v = Math.sin(2 * Math.PI * f * (1 + k / len) * k / sr) * amp * Math.exp(-k / (len * 0.25)); L[s0 + k] += v * (1 - pn); R[s0 + k] += v * pn; }
          }
        });
        return makeSeamless(fin(b, 0.7), 1.2);
      },
    },
    {
      id: 'sala', name: 'Sala de piedra (corte)', cat: 'Ambiente', role: 'amb',
      desc: 'Salón grande con drone grave y aire de piedra. Los tres estados del guion: A confiada, B inquieta (susurros, pulso), C asediada (latidos, distorsión). AMB-01.',
      params: [DUR(30), P('state', 'Estado', 0, 2, 0, { step: 1, opts: ['A · confiada', 'B · inquieta', 'C · asediada'] }), P('fire', 'Fuego lejano', 0, 1, 0.3, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2, st = Math.round(p.state), c = off(D);
        const bus = gain(c, 1); const room = gain(c, 1); addReverb(c, room, bus, 0.6, 4, 2.2); bus.connect(c.destination);
        const lp = bq(c, 'lowpass', st === 2 ? 520 : 320, 2), dg = gain(c, 0); chain(lp, dg, room);
        dg.gain.setValueAtTime(0, 0); dg.gain.linearRampToValueAtTime(0.25, 2);
        [33, 40, 45].forEach((m, i) => [-7, 7].forEach((d) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 440 * Math.pow(2, (m - 69 + (st === 2 && i === 2 ? 1 : 0)) / 12); o.detune.value = d; o.connect(lp); o.start(0); }));
        const air = noise(c, 4), al = bq(c, 'lowpass', 900), ag = gain(c, 0.06); chain(air, al, ag, room); air.start(0);
        if (p.fire > 0.01) { const fb = await LIST.find((x) => x.id === 'fogata').render({ dur: D, crack: 0.3, roar: 0.5 }); const s = c.createBufferSource(); s.buffer = fb; const g = gain(c, p.fire * 0.25); chain(s, bq(c, 'lowpass', 1200), g, room); s.start(0); }
        if (st >= 1) { const wg = gain(c, st === 1 ? 0.25 : 0.18); wg.connect(room); for (let v = 0; v < 5; v++) voice(c, via(pan(c, rnd(-1, 1)), wg), 0, D, { whisper: true, f0: 0, agit: 0.8, formant: 1, level: 0.4, pauses: 3 }); }
        if (st >= 1) { // pulso
          const per = st === 2 ? 0.75 : 1.4;
          for (let t = 1; t < D - 0.5; t += per) { [0, 0.22].forEach((dt, k) => { if (st === 1 && k) return; const o = c.createOscillator(), g = gain(c, 0); o.frequency.value = 52; chain(o, g, bus); g.gain.setValueAtTime(st === 2 ? 0.7 : 0.35, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.25); o.start(t + dt); o.stop(t + dt + 0.3); }); }
        }
        if (st === 2) { const sh = c.createWaveShaper(); sh.curve = Engine.driveCurve(0.25); lp.disconnect(); chain(lp, sh, dg); }
        return makeSeamless(fin(await c.startRendering(), 0.75), 2);
      },
    },
    {
      id: 'templo', name: 'Templo (silencio sagrado)', cat: 'Ambiente', role: 'amb',
      desc: 'Recinto con eco, aire quieto e incienso crepitando. AMB-02.',
      params: [DUR(24), P('eco', 'Eco', 0, 1, 0.7, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2, c = off(D), room = gain(c, 1); addReverb(c, room, c.destination, 0.4 + p.eco * 0.6, 5, 2);
        const n = noise(c, 4), l = bq(c, 'bandpass', 400, 0.6), g = gain(c, 0.05); chain(n, l, g, room); n.start(0);
        for (let t = rnd(0, 2); t < D; t += rnd(0.3, 2.2)) { const s = noise(c, 0.1), h = bq(c, 'highpass', 3000), e = gain(c, 0); chain(s, h, e, pan(c, rnd(-0.3, 0.3)), room); e.gain.setValueAtTime(rnd(0.02, 0.08), t); e.gain.exponentialRampToValueAtTime(0.0005, t + 0.01); s.start(t); s.stop(t + 0.02); }
        return makeSeamless(fin(await c.startRendering(), 0.5), 2);
      },
    },
    {
      id: 'interior', name: 'Interior cálido / casa', cat: 'Ambiente', role: 'amb',
      desc: 'Habitación pequeña, aire tranquilo y vida doméstica lejana. AMB-03 Nazaret, AMB-04 Taller (baja "Vida" para la noche).',
      params: [DUR(24), P('life', 'Vida lejana', 0, 1, 0.4, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2, c = off(D);
        const n = noise(c, 4), l = bq(c, 'lowpass', 500), g = gain(c, 0.07); chain(n, l, g, c.destination); n.start(0);
        if (p.life > 0.02) { const far = gain(c, p.life * 0.12), lp = bq(c, 'lowpass', 900); chain(far, lp, c.destination); for (let v = 0; v < 3; v++) voice(c, far, rnd(0, 3), D, { f0: rnd(120, 230), agit: 0.8, formant: 1, level: 0.5, pauses: 4 }); }
        for (let t = rnd(1, 4); t < D; t += rnd(3, 8) / (0.3 + p.life)) knock(c, via(gain(c, 0.35), c.destination), t, 0.2 * p.life, rnd(300, 900));
        return makeSeamless(fin(await c.startRendering(), 0.5), 2);
      },
    },
    {
      id: 'establo', name: 'Animales de establo', cat: 'Ambiente', role: 'amb',
      desc: 'Ovejas y vacas lejanas, paja. Muy suave: FX-35 y AMB-09. Para la función conviene reemplazar por grabaciones reales con licencia.',
      params: [DUR(20), P('n', 'Llamados', 1, 12, 4, { step: 1, fmt: (v) => Math.round(v) })],
      async render(p) {
        const D = p.dur + 2, c = off(D), room = gain(c, 0.8); addReverb(c, room, c.destination, 0.35, 2.5, 2.5);
        const hay = noise(c, 4), hl = bq(c, 'bandpass', 2500, 0.5), hg = gain(c, 0.02); chain(hay, hl, hg, c.destination); hay.start(0);
        for (let k = 0; k < Math.round(p.n); k++) {
          const t = rnd(0.5, D - 2.5), sheep = Math.random() < 0.6, o = c.createOscillator(), vib = c.createOscillator(), vg = gain(c, sheep ? 18 : 4);
          o.type = 'sawtooth'; const f0 = sheep ? rnd(280, 360) : rnd(95, 130); o.frequency.value = f0;
          vib.frequency.value = sheep ? 7 : 3; chain(vib, vg); vg.connect(o.frequency);
          const v = sheep ? VOWELS.e : VOWELS.u, f1 = bq(c, 'bandpass', v[0], 6), f2 = bq(c, 'bandpass', v[1], 8), e = gain(c, 0), pp = pan(c, rnd(-0.8, 0.8));
          o.connect(f1); o.connect(f2); f1.connect(e); f2.connect(e); chain(e, pp, room);
          const len = sheep ? rnd(0.6, 1) : rnd(1.2, 1.8);
          e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5, t + 0.08); e.gain.setValueAtTime(0.5, t + len * 0.7); e.gain.linearRampToValueAtTime(0, t + len);
          o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (sheep ? 0.9 : 0.8), t + len);
          o.start(t); vib.start(t); o.stop(t + len + 0.1); vib.stop(t + len + 0.1);
        }
        return makeSeamless(fin(await c.startRendering(), 0.6), 2);
      },
    },
    /* ----- WALLA ----- */
    {
      id: 'multitud', name: 'Multitud (walla)', cat: 'Walla', role: 'walla',
      desc: 'Murmullo de gente sin palabras entendibles: así no compite con los diálogos. Plaza de Roma (AMB-05), pueblo lleno de Belén.',
      params: [DUR(20), P('n', 'Personas', 3, 40, 14, { step: 1, fmt: (v) => Math.round(v) }), P('agit', 'Agitación', 0.6, 2, 1, { fmt: (v) => v.toFixed(1) + '×' }), P('dist', 'Distancia', 0, 1, 0.4, { fmt: PCT }), P('space', 'Eco del lugar', 0, 1, 0.4, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2, c = off(D), bus = gain(c, 1), lp = bq(c, 'lowpass', 6000 - p.dist * 5000);
        chain(bus, lp); addReverb(c, lp, c.destination, p.space * 0.8, 3, 2.4);
        for (let v = 0; v < Math.round(p.n); v++) { const pp = pan(c, rnd(-0.9, 0.9)); pp.connect(bus); voice(c, pp, 0, D, { f0: Math.random() < 0.5 ? rnd(95, 140) : rnd(170, 250), agit: p.agit, formant: rnd(0.9, 1.15), level: rnd(0.3, 0.8) }); }
        return makeSeamless(fin(await c.startRendering(), 0.75), 2);
      },
    },
    {
      id: 'susurros', name: 'Susurros ininteligibles', cat: 'Walla', role: 'walla',
      desc: 'Voces susurradas que no se entienden. Capa inquietante para las tinieblas (AMB-01 estado B, FX-49).',
      params: [DUR(16), P('n', 'Voces', 2, 12, 5, { step: 1, fmt: (v) => Math.round(v) }), P('space', 'Espacio', 0, 1, 0.6, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, p.space, 3.5, 2);
        for (let v = 0; v < Math.round(p.n); v++) { const pp = pan(c, rnd(-1, 1)); pp.connect(bus); voice(c, pp, 0, D, { whisper: true, agit: 0.9, formant: rnd(0.9, 1.2), level: 0.6, pauses: 2 }); }
        return makeSeamless(fin(await c.startRendering(), 0.7), 1.5);
      },
    },
    {
      id: 'risas', name: 'Risas procesadas', cat: 'Walla', role: 'walla',
      desc: 'Capa de risas graves y oscuras para la corte (FX-03). Úsala muy baja, debajo del actor.',
      params: [P('dur', 'Duración', 2, 12, 5, { fmt: (v) => v.toFixed(0) + ' s' }), P('n', 'Voces', 2, 10, 5, { step: 1, fmt: (v) => Math.round(v) }), P('dark', 'Oscuridad', 0, 1, 0.6, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2.5, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.5, 3, 2.2);
        for (let v = 0; v < Math.round(p.n); v++) {
          const o = c.createOscillator(); o.type = 'sawtooth'; const f0 = rnd(110, 200) * (1 - p.dark * 0.45); o.frequency.value = f0;
          const f1 = bq(c, 'bandpass', 750, 6), f2 = bq(c, 'bandpass', 1150, 8), e = gain(c, 0), pp = pan(c, rnd(-0.8, 0.8));
          o.connect(f1); o.connect(f2); f1.connect(e); f2.connect(e); chain(e, pp, bus);
          let t = rnd(0, 0.8);
          while (t < p.dur) { const n = Math.floor(rnd(4, 9)); for (let k = 0; k < n; k++) { const tt = t + k * rnd(0.16, 0.21); e.gain.setTargetAtTime(0.5, tt, 0.01); e.gain.setTargetAtTime(0, tt + 0.08, 0.02); o.frequency.setTargetAtTime(f0 * (1.2 - k / n * 0.4), tt, 0.02); } t += n * 0.2 + rnd(0.4, 1.5); }
          o.start(0); o.stop(D);
        }
        return fin(await c.startRendering());
      },
    },
    /* ----- FOLEY ----- */
    {
      id: 'pasos', name: 'Pasos', cat: 'Foley', role: 'foley',
      desc: 'Pasos sobre piedra, tierra, madera o arena. "Prisa" sube el ritmo (Vigía corriendo, FX-04/06). "Alejarse" hace que se pierdan a lo lejos.',
      params: [P('steps', 'Pasos', 2, 30, 10, { step: 1, fmt: (v) => Math.round(v) }), P('rate', 'Prisa', 1, 5, 2, { fmt: (v) => v.toFixed(1) + '/s' }), P('surf', 'Superficie', 0, 3, 0, { step: 1, opts: ['Piedra', 'Tierra', 'Madera', 'Arena'] }), P('away', 'Alejarse', -1, 1, 0, { opts: null, fmt: (v) => (v < -0.1 ? 'Acercarse' : v > 0.1 ? 'Alejarse' : 'Fijo') })],
      async render(p) {
        const n = Math.round(p.steps), D = n / p.rate + 1, c = off(D), s = SURF[['piedra', 'tierra', 'madera', 'arena'][Math.round(p.surf)]];
        const room = gain(c, 1); addReverb(c, room, c.destination, 0.15, 1.5, 3);
        for (let i = 0; i < n; i++) {
          const k = i / Math.max(1, n - 1), dist = p.away > 0 ? k * p.away : p.away < 0 ? (1 - k) * -p.away : 0;
          step(c, room, 0.03 + i / p.rate + rnd(-0.02, 0.02), s, rnd(0.6, 1) * (1 - dist * 0.85), i % 2 ? 0.15 : -0.15);
        }
        return fin(await c.startRendering());
      },
    },
    {
      id: 'puerta', name: 'Golpes en la puerta', cat: 'Foley', role: 'foley',
      desc: 'Nudillos sobre puerta de madera (FX-34). Elige cuántos golpes y si son tímidos o urgentes.',
      params: [P('n', 'Golpes', 1, 8, 3, { step: 1, fmt: (v) => Math.round(v) }), P('force', 'Fuerza', 0.2, 1, 0.6, { fmt: PCT }), P('urg', 'Urgencia', 0, 1, 0.3, { fmt: PCT })],
      async render(p) {
        const c = off(2.5 + p.n * 0.3), room = gain(c, 1); addReverb(c, room, c.destination, 0.2, 1.2, 3);
        for (let i = 0; i < Math.round(p.n); i++) knock(c, room, 0.1 + i * (0.32 - p.urg * 0.18) + rnd(-0.015, 0.015), p.force * rnd(0.85, 1), rnd(150, 190));
        return fin(await c.startRendering());
      },
    },
    {
      id: 'taller', name: 'Herramientas y madera', cat: 'Foley', role: 'foley',
      desc: 'Martillo, serrucho o golpe sobre madera para el taller de José (FX-19/20/23). Ideal como respaldo si el foley en vivo no se escucha.',
      params: [P('tool', 'Herramienta', 0, 2, 0, { step: 1, opts: ['Martillo', 'Serrucho', 'Golpe en mesa'] }), P('n', 'Repeticiones', 1, 16, 6, { step: 1, fmt: (v) => Math.round(v) }), P('rate', 'Ritmo', 0.5, 4, 1.6, { fmt: (v) => v.toFixed(1) + '/s' })],
      async render(p) {
        const tool = Math.round(p.tool), n = Math.round(p.n), D = n / p.rate + 1.5, c = off(D), room = gain(c, 1); addReverb(c, room, c.destination, 0.18, 1.5, 3);
        for (let i = 0; i < n; i++) {
          const t = 0.05 + i / p.rate;
          if (tool === 0) { knock(c, room, t, rnd(0.8, 1), rnd(600, 800)); metalHit(c, via(gain(c, 0.3), room), t, 0.15, 2400); }
          else if (tool === 1) { const nn = noise(c, 1), b = bq(c, 'bandpass', 3000, 1.5), e = gain(c, 0); chain(nn, b, e, room); const len = 0.9 / p.rate; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5, t + len * 0.4); e.gain.linearRampToValueAtTime(0, t + len); b.frequency.setValueAtTime(2500, t); b.frequency.linearRampToValueAtTime(4000, t + len); nn.start(t); nn.stop(t + len + 0.05); }
          else { knock(c, room, t, 1.2, 110); const o = c.createOscillator(), g = gain(c, 0); o.frequency.value = 70; chain(o, g, room); g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.start(t); o.stop(t + 0.3); }
        }
        return fin(await c.startRendering());
      },
    },
    {
      id: 'pergamino', name: 'Pergaminos y libros', cat: 'Foley', role: 'foley',
      desc: 'Papel y pergamino que se despliega, hojas que pasan (FX-08 manuscritos).',
      params: [P('dur', 'Duración', 1, 8, 3, { fmt: (v) => v.toFixed(0) + ' s' }), P('act', 'Actividad', 0, 1, 0.5, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 0.5;
        const b = direct(D, (L, R, sr) => {
          let env = 0, target = 0;
          for (let i = 0; i < L.length; i++) {
            if (i % 512 === 0) target = Math.random() < 0.25 + p.act * 0.5 ? rnd(0.2, 1) : 0;
            env += (target - env) * 0.004;
            const crk = Math.random() < 0.002 * (1 + p.act * 4) ? rnd(0.5, 1) : 0;
            const v = ((Math.random() * 2 - 1) * env + (Math.random() * 2 - 1) * crk) * 0.5;
            L[i] = v; R[i] = v * 0.85;
          }
          let a = 0; for (let i = 0; i < L.length; i++) { a = 0.7 * a + 0.3 * L[i]; L[i] -= a; R[i] -= a * 0.9; } // brillo (paso alto)
        });
        return fin(b, 0.8);
      },
    },
    {
      id: 'agua', name: 'Agua y tela (doméstico)', cat: 'Foley', role: 'foley',
      desc: 'Agua vertiéndose en una vasija y roce de tela: tarea cotidiana de María (FX-13).',
      params: [P('dur', 'Duración', 2, 10, 4, { fmt: (v) => v.toFixed(0) + ' s' }), P('water', 'Agua', 0, 1, 0.7, { fmt: PCT }), P('cloth', 'Tela', 0, 1, 0.4, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 0.5;
        const b = direct(D, (L, R, sr) => {
          const rate = 20 + p.water * 120;
          for (let t = 0.2; t < D - 0.3; t += -Math.log(Math.random()) / rate) {
            const s0 = Math.floor(t * sr), f = rnd(400, 1600), len = Math.floor(rnd(0.01, 0.03) * sr), a = rnd(0.05, 0.25) * p.water;
            for (let k = 0; k < len && s0 + k < L.length; k++) { const v = Math.sin(2 * Math.PI * f * (1 + k / len * 0.8) * k / sr) * a * Math.sin(Math.PI * k / len); L[s0 + k] += v; R[s0 + k] += v * 0.8; }
          }
          let env = 0, tgt = 0, lp = 0;
          for (let i = 0; i < L.length; i++) { if (i % 4096 === 0) tgt = Math.random() < 0.5 ? rnd(0, 1) * p.cloth : 0; env += (tgt - env) * 0.0008; lp += (Math.random() * 2 - 1 - lp) * 0.15; L[i] += lp * env * 0.4; R[i] += lp * env * 0.35; }
        });
        return fin(b, 0.7);
      },
    },
    /* ----- CELESTIAL ----- */
    {
      id: 'aparicion', name: 'Aparición celestial', cat: 'Celestial', role: 'sfx',
      desc: 'Brillo que crece y se abre: Gabriel o el mensajero aparecen (FX-10, 14, 21, 39). Mantén "Brillo" bajo para que sea sutil.',
      params: [P('dur', 'Duración', 1.5, 10, 4, { fmt: (v) => v.toFixed(1) + ' s' }), P('bright', 'Brillo', 0, 1, 0.5, { fmt: PCT }), P('air', 'Aire', 0, 1, 0.5, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 3, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.7, 4, 2);
        shimmer(c, bus, 0, p.dur, p.bright);
        const n = noise(c, 4), b = bq(c, 'bandpass', 2000, 2), g = gain(c, 0); chain(n, b, g, bus);
        b.frequency.setValueAtTime(800, 0); b.frequency.exponentialRampToValueAtTime(9000, p.dur);
        g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.15 * p.air, p.dur * 0.8); g.gain.linearRampToValueAtTime(0, p.dur + 0.5); n.start(0);
        return fin(await c.startRendering());
      },
    },
    {
      id: 'desaparicion', name: 'Desaparición celestial', cat: 'Celestial', role: 'sfx',
      desc: 'La aparición invertida: el brillo se recoge y se apaga (FX-11, 15, 22).',
      params: [P('dur', 'Duración', 1.5, 8, 3, { fmt: (v) => v.toFixed(1) + ' s' }), P('bright', 'Brillo', 0, 1, 0.5, { fmt: PCT })],
      async render(p) { const b = await LIST.find((x) => x.id === 'aparicion').render({ dur: p.dur, bright: p.bright, air: 0.4 }); return fin(reverse(b)); },
    },
    {
      id: 'destello', name: 'Destello / brillo breve', cat: 'Celestial', role: 'sfx',
      desc: 'Campanitas breves y brillantes. Destello distante (FX-05), señal de la estrella (FX-28), Miguel se ilumina (FX-16).',
      params: [P('bright', 'Brillo', 0, 1, 0.6, { fmt: PCT }), P('far', 'Distancia', 0, 1, 0.3, { fmt: PCT })],
      async render(p) {
        const c = off(4.5), bus = gain(c, 1 - p.far * 0.6), lp = bq(c, 'lowpass', 12000 - p.far * 8000); chain(bus, lp); addReverb(c, lp, c.destination, 0.5 + p.far * 0.4, 3.5, 2);
        [0, 4, 7, 12, 16].forEach((n, i) => { const t = i * 0.07, f = 440 * Math.pow(2, (84 + Math.round(p.bright * 4) + n - 69) / 12); [[1, 0.3], [2.76, 0.1]].forEach(([r, v]) => { const o = c.createOscillator(), g = gain(c, 0); o.frequency.value = f * r; chain(o, g, pan(c, rnd(-0.5, 0.5)), bus); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.8); o.start(t); o.stop(t + 2); }); });
        return fin(await c.startRendering());
      },
    },
    {
      id: 'impactoluz', name: 'Impacto luminoso', cat: 'Celestial', role: 'sfx',
      desc: 'Golpe brillante y abierto: aparece el ángel y el ensamble celestial (FX-52). Es el opuesto del BOOM de las tinieblas.',
      params: [P('size', 'Tamaño', 0, 1, 0.7, { fmt: PCT })],
      async render(p) {
        const c = off(6), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.6, 4.5, 2);
        const o = c.createOscillator(), g = gain(c, 0); o.frequency.setValueAtTime(120, 0); o.frequency.exponentialRampToValueAtTime(55, 0.3); chain(o, g, bus); g.gain.setValueAtTime(0.9 * p.size, 0); g.gain.exponentialRampToValueAtTime(0.001, 1.2); o.start(0); o.stop(1.3);
        [48, 55, 60, 64, 67, 72, 76].forEach((m) => [-6, 6].forEach((d) => { const s = c.createOscillator(), sg = gain(c, 0); s.type = 'sawtooth'; s.frequency.value = 440 * Math.pow(2, (m - 69) / 12); s.detune.value = d; const lp = bq(c, 'lowpass', 1200); lp.frequency.setValueAtTime(5000, 0); lp.frequency.exponentialRampToValueAtTime(900, 3); chain(s, lp, sg, bus); sg.gain.setValueAtTime(0.06, 0); sg.gain.exponentialRampToValueAtTime(0.0005, 4.5); s.start(0); s.stop(5); }));
        shimmer(c, bus, 0, 3, 0.8, false);
        return fin(await c.startRendering());
      },
    },
    {
      id: 'barrido', name: 'Barrido de luz y sombra', cat: 'Celestial', role: 'sfx',
      desc: 'Transición que cruza el espacio: de la corte a un lugar humano o al revés (FX-12, 17, 30, 36). "Hacia la sombra" baja y oscurece.',
      params: [P('dur', 'Duración', 1, 6, 2.5, { fmt: (v) => v.toFixed(1) + ' s' }), P('dir', 'Dirección', 0, 1, 0, { step: 1, opts: ['Hacia la luz', 'Hacia la sombra'] })],
      async render(p) {
        const toDark = Math.round(p.dir) === 1, D = p.dur + 2, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.45, 3, 2.2);
        const n = noise(c, 4), b = bq(c, 'bandpass', 1000, 1.8), g = gain(c, 0), pp = pan(c, -1); chain(n, b, g, pp, bus);
        b.frequency.setValueAtTime(toDark ? 7000 : 300, 0); b.frequency.exponentialRampToValueAtTime(toDark ? 200 : 7000, p.dur);
        g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.6, p.dur * 0.6); g.gain.linearRampToValueAtTime(0, p.dur);
        pp.pan.setValueAtTime(-1, 0); pp.pan.linearRampToValueAtTime(1, p.dur); n.start(0);
        const o = c.createOscillator(), og = gain(c, 0); o.frequency.setValueAtTime(toDark ? 90 : 45, 0); o.frequency.exponentialRampToValueAtTime(toDark ? 35 : 110, p.dur); chain(o, og, bus);
        og.gain.setValueAtTime(0, 0); og.gain.linearRampToValueAtTime(0.4, p.dur * 0.7); og.gain.linearRampToValueAtTime(0, p.dur); o.start(0); o.stop(p.dur + 0.1);
        return fin(await c.startRendering());
      },
    },
    /* ----- TINIEBLAS / BATALLA ----- */
    {
      id: 'latidos', name: 'Latidos', cat: 'Tinieblas', role: 'sfx',
      desc: 'Corazón grave en loop. Tensión del estado C (asediada) y del cerco (ST-13).',
      params: [P('bpm', 'Pulsaciones', 40, 160, 70, { step: 1, fmt: (v) => Math.round(v) + ' bpm' }), P('beats', 'Latidos', 4, 32, 8, { step: 1, fmt: (v) => Math.round(v) })],
      async render(p) {
        const per = 60 / p.bpm, n = Math.round(p.beats), c = off(n * per);
        for (let i = 0; i < n; i++) [0, 0.24 * per].forEach((dt, k) => { const t = i * per + dt, o = c.createOscillator(), g = gain(c, 0); o.frequency.setValueAtTime(k ? 58 : 62, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.12); chain(o, bq(c, 'lowpass', 180), g, c.destination); g.gain.setValueAtTime(k ? 0.6 : 1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.start(t); o.stop(t + 0.25); });
        return fin(await c.startRendering());
      },
    },
    {
      id: 'rugido', name: 'Rugido demoníaco', cat: 'Tinieblas', role: 'sfx',
      desc: 'Rugido grave y distorsionado (FX-43 "¡Maten al niño!"). Combínalo con voces reales procesadas para más realismo.',
      params: [P('dur', 'Duración', 1, 5, 2.2, { fmt: (v) => v.toFixed(1) + ' s' }), P('size', 'Tamaño', 0, 1, 0.7, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2.5, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.4, 3, 2.2);
        const sh = c.createWaveShaper(); sh.curve = Engine.driveCurve(0.7); const e = gain(c, 0); chain(sh, bq(c, 'lowpass', 2500), e, bus);
        const o = c.createOscillator(), fm = c.createOscillator(), fg = gain(c, 60); o.type = 'sawtooth'; const f0 = 70 - p.size * 30; o.frequency.value = f0; fm.frequency.value = 23; chain(fm, fg); fg.connect(o.frequency);
        const f1 = bq(c, 'bandpass', 500, 4), f2 = bq(c, 'bandpass', 900, 5); o.connect(f1); o.connect(f2); f1.connect(sh); f2.connect(sh);
        const n = noise(c, 4), nb = bq(c, 'bandpass', 700, 1.5), ng = gain(c, 0.6); chain(n, nb, ng, sh);
        e.gain.setValueAtTime(0, 0); e.gain.linearRampToValueAtTime(0.9, 0.15); e.gain.setValueAtTime(0.9, p.dur * 0.6); e.gain.linearRampToValueAtTime(0, p.dur);
        o.frequency.setValueAtTime(f0 * 1.3, 0); o.frequency.linearRampToValueAtTime(f0 * 0.8, p.dur);
        [o, fm, n].forEach((x) => { x.start(0); x.stop(p.dur + 0.1); });
        return fin(await c.startRendering());
      },
    },
    {
      id: 'retirada', name: 'Retirada de las tinieblas', cat: 'Tinieblas', role: 'sfx',
      desc: 'Remolino de susurros que se aleja y un grave que se hunde (FX-49). Debe ser muy bajo: nunca tapa el llanto.',
      params: [P('dur', 'Duración', 2, 10, 5, { fmt: (v) => v.toFixed(0) + ' s' })],
      async render(p) {
        const D = p.dur + 2, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.6, 3.5, 2);
        const lp = bq(c, 'lowpass', 4000); lp.frequency.setValueAtTime(4000, 0); lp.frequency.exponentialRampToValueAtTime(300, p.dur); const mg = gain(c, 1); mg.gain.setValueAtTime(1, 0); mg.gain.linearRampToValueAtTime(0, p.dur); chain(lp, mg, bus);
        for (let v = 0; v < 5; v++) { const pp = pan(c, 0); pp.pan.setValueAtTime(rnd(-1, 1), 0); pp.pan.linearRampToValueAtTime(rnd(-1, 1) > 0 ? 1 : -1, p.dur); pp.connect(lp); voice(c, pp, 0, p.dur, { whisper: true, agit: 1.3, formant: 1, level: 0.5, pauses: 0.5 }); }
        const o = c.createOscillator(), g = gain(c, 0.4); o.frequency.setValueAtTime(60, 0); o.frequency.exponentialRampToValueAtTime(25, p.dur); chain(o, g, mg); g.gain.linearRampToValueAtTime(0, p.dur); o.start(0); o.stop(p.dur);
        return fin(await c.startRendering(), 0.6);
      },
    },
    {
      id: 'desenvainar', name: 'Espada desenvainada', cat: 'Batalla', role: 'sfx',
      desc: 'Metal que roza y queda vibrando (FX-41). Para dos espadas, genera dos veces con pequeñas diferencias.',
      params: [P('len', 'Largo', 0.3, 1.5, 0.7, { fmt: (v) => v.toFixed(1) + ' s' })],
      async render(p) {
        const c = off(p.len + 2.5), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.3, 2, 2.5);
        const n = noise(c, 4), b = bq(c, 'bandpass', 3000, 8), g = gain(c, 0); chain(n, b, g, bus);
        b.frequency.setValueAtTime(2500, 0); b.frequency.exponentialRampToValueAtTime(7000, p.len);
        g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.5, 0.05); g.gain.setValueAtTime(0.5, p.len * 0.8); g.gain.linearRampToValueAtTime(0, p.len); n.start(0);
        metalHit(c, bus, p.len, 0.35, 1800);
        return fin(await c.startRendering());
      },
    },
    {
      id: 'espadas', name: 'Choques de espadas (batalla)', cat: 'Batalla', role: 'sfx',
      desc: 'Capa de choques de espadas y escudos a lo largo del tiempo (FX-44). Sube "Densidad" para el clímax.',
      params: [DUR(12, 40), P('dens', 'Densidad', 0.5, 6, 2, { fmt: (v) => v.toFixed(1) + '/s' }), P('shield', 'Escudos', 0, 1, 0.4, { fmt: PCT })],
      async render(p) {
        const D = p.dur + 2, c = off(D), bus = gain(c, 1); addReverb(c, bus, c.destination, 0.35, 2.5, 2.4);
        for (let t = 0.1; t < p.dur; t += -Math.log(Math.random()) / p.dens) {
          if (Math.random() < p.shield) knock(c, via(pan(c, rnd(-0.9, 0.9)), bus), t, rnd(0.6, 1.1), rnd(90, 140));
          else metalHit(c, bus, t, rnd(0.4, 1), rnd(900, 1900), rnd(-0.9, 0.9));
        }
        return fin(await c.startRendering());
      },
    },
    {
      id: 'choque', name: 'Choque final (golpe con corte seco)', cat: 'Batalla', role: 'sfx',
      desc: 'Impacto enorme de metal + sub que termina en SECO, sin cola de reverb (FX-45 Miguel–Lucifer). El silencio que sigue es parte del efecto.',
      params: [P('size', 'Tamaño', 0, 1, 0.9, { fmt: PCT })],
      async render(p) {
        const c = off(1.2);
        metalHit(c, c.destination, 0, 1, 700); metalHit(c, c.destination, 0.004, 0.8, 1300);
        const o = c.createOscillator(), g = gain(c, 0); o.frequency.setValueAtTime(110, 0); o.frequency.exponentialRampToValueAtTime(30, 0.6); chain(o, g, c.destination); g.gain.setValueAtTime(p.size, 0); g.gain.setValueAtTime(p.size * 0.5, 0.8); g.gain.linearRampToValueAtTime(0, 1.0); o.start(0); o.stop(1.1);
        const b = await c.startRendering();
        const d0 = b.getChannelData(0), d1 = b.getChannelData(1), cut = Math.floor(0.95 * b.sampleRate), fade = Math.floor(0.01 * b.sampleRate);
        for (let i = cut; i < b.length; i++) { const k = Math.max(0, 1 - (i - cut) / fade); d0[i] *= k; d1[i] *= k; }
        return fin(b, 0.95);
      },
    },
    /* ----- VOZ (marcador de ensayo) ----- */
    {
      id: 'bebe', name: 'Llanto de bebé (marcador de ensayo)', cat: 'Voz', role: 'voz',
      desc: 'Marcador sintético SOLO para ensayar tiempos del FX-47. El guion lo define como el sonido más importante: para la función usa una grabación real con licencia.',
      params: [P('dur', 'Duración', 2, 12, 5, { fmt: (v) => v.toFixed(0) + ' s' })],
      async render(p) {
        const c = off(p.dur + 1), room = gain(c, 1); addReverb(c, room, c.destination, 0.12, 1.5, 3);
        const o = c.createOscillator(), vib = c.createOscillator(), vg = gain(c, 12); o.type = 'sawtooth'; vib.frequency.value = 6; chain(vib, vg); vg.connect(o.frequency);
        const f1 = bq(c, 'bandpass', 1000, 5), f2 = bq(c, 'bandpass', 2600, 6), e = gain(c, 0); o.connect(f1); o.connect(f2); f1.connect(e); f2.connect(e); e.connect(room);
        let t = 0.1;
        while (t < p.dur - 0.5) { const len = rnd(0.7, 1.3), f0 = rnd(420, 520); o.frequency.setValueAtTime(f0 * 0.9, t); o.frequency.linearRampToValueAtTime(f0 * 1.1, t + len * 0.3); o.frequency.linearRampToValueAtTime(f0 * 0.8, t + len); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.6, t + 0.06); e.gain.setValueAtTime(0.6, t + len * 0.8); e.gain.linearRampToValueAtTime(0, t + len); t += len + rnd(0.25, 0.6); }
        o.start(0); vib.start(0); o.stop(p.dur); vib.stop(p.dur);
        return fin(await c.startRendering(), 0.8);
      },
    },
  ];

  /* =================== PROCESOS DE VOZ / EDICIÓN =================== */
  async function chainFx(buf, build, tail = 0) {
    const c = new OfflineAudioContext(2, buf.length + Math.ceil(tail * buf.sampleRate), buf.sampleRate);
    const s = c.createBufferSource(); s.buffer = buf; build(c, s, c.destination); s.start(0);
    return c.startRendering();
  }
  const OPS = {
    loopify: (b) => makeSeamless(b, Math.min(2, b.duration / 4)),
    pitchKeepDown: (b) => pitchShift(b, Math.pow(2, -3 / 12)),
    pitchKeepUp: (b) => pitchShift(b, Math.pow(2, 3 / 12)),
    vozTinieblas: async (b) => {
      const low = pitchShift(b, Math.pow(2, -5 / 12)), oct = pitchShift(b, 0.5);
      mixInto(low, oct, 0, 0.55);
      return fin(await chainFx(low, (c, s, d) => {
        const sh = c.createWaveShaper(); sh.curve = Engine.driveCurve(0.3); const ls = bq(c, 'lowshelf', 200, 1, 5), hs = bq(c, 'highshelf', 5000, 1, -6);
        chain(s, sh, ls, hs); addReverb(c, hs, d, 0.45, 3.5, 2.2);
      }, 3));
    },
    vozCelestial: async (b) => {
      const up = pitchShift(b, 2); const base = chainFx(b, (c, s, d) => s.connect(d));
      const out = await base; mixInto(out, up, 0, 0.18);
      return fin(await chainFx(out, (c, s, d) => { const hs = bq(c, 'highshelf', 6000, 1, 4), hp = bq(c, 'highpass', 120); chain(s, hp, hs); addReverb(c, hs, d, 0.7, 5, 1.8); }, 4.5));
    },
    vozNarrador: async (b) => fin(await chainFx(b, (c, s, d) => {
      const hp = bq(c, 'highpass', 80), pres = bq(c, 'peaking', 3200, 0.8, 3), cmp = c.createDynamicsCompressor(); cmp.threshold.value = -22; cmp.ratio.value = 3.5; cmp.attack.value = 0.005; cmp.release.value = 0.15;
      chain(s, hp, pres, cmp); addReverb(c, cmp, d, 0.1, 1.2, 3);
    }, 1.2), 0.9),
    vozFuera: async (b) => fin(await chainFx(b, (c, s, d) => { const bp1 = bq(c, 'highpass', 350), bp2 = bq(c, 'lowpass', 2800); chain(s, bp1, bp2); addReverb(c, bp2, d, 0.55, 2.5, 2.4); }, 2.5)),
    vozEco: async (b) => fin(await chainFx(b, (c, s, d) => { const dl = c.createDelay(2), fb = gain(c, 0.45); dl.delayTime.value = 0.38; s.connect(d); s.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(d); addReverb(c, dl, d, 0.3); }, 3)),
  };

  return { LIST, OPS, makeSeamless, pitchShift, reverbBuf };
})();

window.SonoraFX = SonoraFX;
