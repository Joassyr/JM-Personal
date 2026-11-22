'use strict';
/* =========================================================================
 * SOLI — Pads de tonalidad (Live)
 *  Colchón armónico continuo en las 12 tonalidades, como los pads de
 *  ambiente de una app de secuencias: al tocar otra tonalidad, cruza en
 *  fundido. Raíz + quinta + octava (sin tercera), así sirve en mayor y menor.
 *  Timbres sintetizados en tiempo real o tu propio pad grabado, afinado a
 *  cada tonalidad. Suena por la salida de la secuencia de Live.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const A = window.SonoraActions;
  const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const ALIAS = { DB: 1, 'C#': 1, 'D#': 3, EB: 3, GB: 6, 'F#': 6, 'G#': 8, AB: 8, 'A#': 10, BB: 10, DO: 0, RE: 2, MI: 4, FA: 5, SOL: 7, LA: 9, SI: 11 };
  /** Tonalidad (0–11) a partir de un texto como «D», «Bbm», «F# menor», «Sol». */
  function keyOf(txt) {
    const m = String(txt || '').trim().toUpperCase().match(/^(DO|RE|MI|FA|SOL|LA|SI|[A-G])\s*([#B♯♭]?)/);
    if (!m) return null;
    const acc = m[2].replace('♯', '#').replace('♭', 'B');
    if (m[1].length > 1) return (ALIAS[m[1]] + (acc === '#' ? 1 : acc === 'B' ? -1 : 0) + 12) % 12;
    const k = m[1] + acc; if (ALIAS[k] !== undefined) return ALIAS[k];
    return { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  }
  /* ---------------- timbres de adoración (worship) ----------------
   * Cada timbre se RENDERIZA una vez (no osciladores en vivo): varias capas
   * desafinadas que respiran despacio, coro, «shimmer» de octavas que entra y
   * sale, y una reverb larga de catedral. El resultado es un bucle de 20 s sin
   * costura, como los pads de ambiente que se usan en la adoración. Se
   * preparan 4 raíces y cada tonalidad se afina desde la más cercana
   * (±1,5 semitonos como máximo: no se nota).
   *   layers: [intervalo, forma, nivel, desafinaciones en cents, cuándo entra (0–1)]
   */
  const SOUNDS = {
    adoracion: { name: 'Adoración (cálido)', layers: [[0, 'sawtooth', 0.30, [-11, -4, 4, 11]], [7, 'sawtooth', 0.16, [-7, 7]], [12, 'sawtooth', 0.14, [-9, 9]], [-12, 'sine', 0.22, [0]], [19, 'triangle', 0.05, [-5, 5], 0.4]], cut: 1250, sweep: 0.35, air: 0.012, shimmer: 0.10, rt: 7, wet: 0.55 },
    shimmer: { name: 'Shimmer (celestial)', layers: [[0, 'sawtooth', 0.22, [-9, 9]], [12, 'triangle', 0.20, [-6, 6]], [19, 'sine', 0.10, [-4, 4], 0.25], [24, 'sine', 0.10, [-5, 5], 0.45], [31, 'sine', 0.04, [0], 0.6], [-12, 'sine', 0.18, [0]]], cut: 2600, sweep: 0.5, air: 0.02, shimmer: 0.32, rt: 10, wet: 0.72 },
    aire: { name: 'Aire (etéreo)', layers: [[0, 'triangle', 0.32, [-7, 7]], [7, 'triangle', 0.20, [-5, 5]], [12, 'sine', 0.20, [-3, 3]], [14, 'sine', 0.06, [0], 0.5], [-12, 'sine', 0.16, [0]]], cut: 1900, sweep: 0.4, air: 0.05, shimmer: 0.16, rt: 9, wet: 0.66 },
    cuerdas: { name: 'Cuerdas suaves', layers: [[0, 'sawtooth', 0.26, [-14, -6, 6, 14]], [7, 'sawtooth', 0.15, [-8, 8]], [12, 'sawtooth', 0.15, [-10, 10]], [-12, 'sawtooth', 0.10, [-5, 5]]], cut: 1700, sweep: 0.3, air: 0.006, shimmer: 0.05, rt: 5.5, wet: 0.42, vib: 4.8 },
    profundo: { name: 'Profundo (oscuro)', layers: [[-12, 'sawtooth', 0.24, [-8, 8]], [0, 'sawtooth', 0.22, [-10, 10]], [7, 'triangle', 0.14, [-4, 4]], [-24, 'sine', 0.20, [0]]], cut: 620, sweep: 0.3, air: 0.004, shimmer: 0.04, rt: 8, wet: 0.55 },
    organo: { name: 'Órgano suave', layers: [[0, 'sine', 0.30, [0, 1.5]], [12, 'sine', 0.22, [0]], [19, 'sine', 0.12, [0]], [24, 'sine', 0.10, [0]], [-12, 'sine', 0.20, [0]]], cut: 3200, sweep: 0.1, air: 0.004, shimmer: 0.02, rt: 4, wet: 0.35, vib: 5.5, breathe: 0.05 },
    teclas: { name: 'Teclas ambiente', keys: true, layers: [[0, 'sawtooth', 0.14, [-8, 8]], [12, 'triangle', 0.10, [-4, 4]], [-12, 'sine', 0.14, [0]]], cut: 1100, sweep: 0.25, air: 0.008, shimmer: 0.22, rt: 9, wet: 0.7 },
  };
  const ALIAS_SOUND = { calido: 'adoracion', brillante: 'shimmer', oscuro: 'profundo' };
  const SR = () => ctx.sampleRate, LOOP = 20, PRE = 6, XF = 5;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  /** Reverb de sala grande: ruido estéreo decorrelado que decae y se oscurece. */
  function hallIR(c, rt) {
    const len = Math.floor(c.sampleRate * rt), b = c.createBuffer(2, len, c.sampleRate), pre = Math.floor(0.03 * c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = pre; i < len; i++) { const t = (i - pre) / c.sampleRate, k = 0.55 - 0.5 * Math.min(1, t / rt); lp += k * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.exp(-6.9 * t / rt); }
    }
    return b;
  }
  /** Renderiza un bucle sin costura del timbre P con raíz MIDI root. */
  async function renderPad(P, root) {
    const D = PRE + LOOP + XF, c = new OfflineAudioContext(2, Math.ceil(SR() * D), SR());
    const bus = c.createGain(), lp = c.createBiquadFilter(), sw = c.createGain(), dry = c.createGain(), verb = c.createConvolver(), wet = c.createGain(), shim = c.createGain();
    lp.type = 'lowpass'; lp.Q.value = 0.35; lp.frequency.value = P.cut;
    // el filtro respira: barrido lento y aleatorio (no un LFO perfecto, que suena a sintetizador)
    for (let t = 0, k = 0; t < D; t += 3.5 + Math.random() * 3, k++) lp.frequency.linearRampToValueAtTime(P.cut * (1 + P.sweep * (Math.random() * 2 - 1)), t);
    // volumen que respira entre 85 % y 100 %
    const br = P.breathe ?? 0.15; for (let t = 0; t < D; t += 4 + Math.random() * 4) sw.gain.linearRampToValueAtTime(1 - br + Math.random() * br, t);
    verb.buffer = hallIR(c, P.rt); dry.gain.value = 1 - P.wet * 0.6; wet.gain.value = P.wet * 1.4; shim.gain.value = P.shimmer;
    bus.connect(lp); lp.connect(sw); sw.connect(dry); sw.connect(verb); shim.connect(verb); verb.connect(wet); dry.connect(c.destination); wet.connect(c.destination);
    // coro estéreo: dos líneas de retardo moduladas
    const chorus = (src) => { [[-0.7, 0.011, 0.31], [0.7, 0.017, 0.23]].forEach(([pan, dt, rate]) => { const dl = c.createDelay(0.05), lf = c.createOscillator(), lg = c.createGain(), pn = c.createStereoPanner(), g = c.createGain(); dl.delayTime.value = dt; lf.frequency.value = rate; lg.gain.value = 0.0035; lf.connect(lg); lg.connect(dl.delayTime); lf.start(0); pn.pan.value = pan; g.gain.value = 0.5; src.connect(dl); dl.connect(g); g.connect(pn); pn.connect(bus); }); src.connect(bus); };
    const pre = c.createGain(); chorus(pre);
    P.layers.forEach(([semi, type, lvl, dets, enter = 0]) => {
      dets.forEach((cents, i) => {
        const o = c.createOscillator(), g = c.createGain(), pn = c.createStereoPanner();
        o.type = type; o.frequency.value = hz(root + semi); o.detune.value = cents + (Math.random() - 0.5) * 2;
        if (P.vib) { const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = P.vib * (0.9 + Math.random() * 0.2); vg.gain.value = 2.5; v.connect(vg); vg.connect(o.detune); v.start(0); }
        // cada capa entra y sale suavemente a su ritmo: el pad «se mueve»
        const base = lvl / Math.sqrt(dets.length);
        g.gain.setValueAtTime(enter ? base * 0.2 : base, 0);
        for (let t = 2 + Math.random() * 3; t < D; t += 5 + Math.random() * 5) g.gain.linearRampToValueAtTime(base * (enter ? 0.25 + 0.75 * Math.random() : 1 - (P.breathe ?? 0.15) * 1.6 * Math.random()), t);
        pn.pan.value = dets.length > 1 ? (i / (dets.length - 1) - 0.5) * 1.2 : 0;
        o.connect(g); g.connect(pn); pn.connect(pre); o.start(0);
      });
    });
    // shimmer: armónicos de octava que solo van a la reverb y aparecen y desaparecen
    [12, 24, 19].forEach((semi, k) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = hz(root + semi); g.gain.setValueAtTime(0, 0); for (let t = 3 + k * 2.3; t < D; t += 6 + Math.random() * 4) g.gain.linearRampToValueAtTime(Math.random() * 0.5, t); o.connect(g); g.connect(shim); o.start(0); });
    // aire: soplo filtrado muy suave arriba
    if (P.air) { const n = c.createBufferSource(), nb = c.createBuffer(1, SR() * 2, SR()), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; n.buffer = nb; n.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(9000, hz(root + 48)); bp.Q.value = 0.7; const g = c.createGain(); g.gain.value = P.air; n.connect(bp); bp.connect(g); g.connect(pre); n.start(0); }
    // teclas ambiente: notas de piano eléctrico suaves (raíz, quinta, octava, novena) sobre el colchón
    if (P.keys) { const notes = [0, 7, 12, 14, 19, 24]; for (let t = 0.5; t < D; t += 1.6 + Math.random() * 2.2) { const m = root + 12 + notes[Math.floor(Math.random() * notes.length)], f = hz(m), car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain(); car.frequency.value = f; mod.frequency.value = f * 2; mg.gain.setValueAtTime(f * 1.5, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 1.2); mod.connect(mg); mg.connect(car.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 + Math.random() * 0.04, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 3); car.connect(g); g.connect(bus); car.start(t); mod.start(t); car.stop(t + 3.1); mod.stop(t + 3.1); } }
    const full = await c.startRendering();
    // se descarta el arranque (la reverb ya está llena) y se cierra el bucle con un fundido cruzado
    const skip = Math.floor(PRE * SR()), cut = ctx.createBuffer(2, full.length - skip, SR());
    for (let ch = 0; ch < 2; ch++) cut.getChannelData(ch).set(full.getChannelData(ch).subarray(skip));
    const loop = SonoraFX.makeSeamless(cut, XF);
    // nivel parejo entre timbres (RMS ≈ −18 dBFS, picos por debajo de −3 dBFS)
    let sum = 0, pk = 0; for (let ch = 0; ch < 2; ch++) { const d = loop.getChannelData(ch); for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); } }
    const rms = Math.sqrt(sum / (loop.length * 2)) || 1, k = Math.min(0.126 / rms, 0.7 / (pk || 1));
    for (let ch = 0; ch < 2; ch++) { const d = loop.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= k; }
    return loop;
  }
  const ANCHORS = [0, 3, 6, 9];
  const rendered = new Map(), pending = new Map();
  const soundId = (id) => (SOUNDS[id] ? id : ALIAS_SOUND[id] || 'adoracion');
  function padBuffer(sound, anchor, octave) {
    const k = `${sound}:${anchor}:${octave}`;
    if (rendered.has(k)) return Promise.resolve(rendered.get(k));
    if (!pending.has(k)) pending.set(k, renderPad(SOUNDS[sound], 48 + anchor + 12 * octave).then((b) => { rendered.set(k, b); pending.delete(k); return b; }));
    return pending.get(k);
  }
  /** Prepara en segundo plano las 4 raíces del timbre elegido (la de la canción primero). */
  async function prepare(first) {
    const c = cfg(), snd = soundId(c.sound); if (c.sound === 'custom') return;
    const order = first == null ? ANCHORS : [nearest(first).anchor, ...ANCHORS.filter((a) => a !== nearest(first).anchor)];
    for (const a of order) { await padBuffer(snd, a, c.octave); await new Promise((r) => setTimeout(r, 30)); }
  }
  function nearest(key) { let best = { anchor: 0, semi: 99 }; for (const a of ANCHORS) { let d = key - a; d = ((d % 12) + 18) % 12 - 6; if (Math.abs(d) < Math.abs(best.semi)) best = { anchor: a, semi: d }; } return best; }
  const cfg = () => {
    const L = S.live || (S.live = { songs: [], current: null, settings: {}, guideVoices: {} });
    if (!L.keypad) L.keypad = { sound: 'adoracion', vol: 0.7, fade: 3, tone: 0.5, octave: 0, follow: true, custom: null };
    if (L.keypad.sound !== 'custom' && !SOUNDS[L.keypad.sound]) L.keypad.sound = soundId(L.keypad.sound);
    return L.keypad;
  };

  /* ---------------- motor ---------------- */
  const out = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain(), verb = ctx.createConvolver();
  verb.buffer = Engine.makeImpulse(ctx, 5, 2.4);
  out.connect(dry); out.connect(verb); verb.connect(wet);
  const sum = ctx.createGain(); dry.connect(sum); wet.connect(sum);
  let routed = false;
  function route() { if (routed) return; routed = true; sum.connect(window.SonoraLive?.buses?.pad || window.SonoraLive?.buses?.seq || ctx.destination); }
  const K = { key: null, voice: null, fading: [] };
  let noiseBuf = null;
  const noise = () => { if (noiseBuf) return noiseBuf; noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return noiseBuf; };
  const toneMul = () => Math.pow(2, (cfg().tone - 0.5) * 3); // ±1,5 octavas de brillo
  const toneHz = () => 1400 * Math.pow(14, cfg().tone); // 1,4 kHz (oscuro) … 5,2 kHz (neutro) … 19,6 kHz (abierto)

  function buildVoice(key) {
    const c = cfg(), now = ctx.currentTime;
    const amp = ctx.createGain(); amp.gain.value = 0; amp.connect(out);
    const nodes = [];
    if (c.sound === 'custom' && c.custom && S.buffers[c.custom.bufferId]) {
      let st = key - c.custom.root; st = ((st % 12) + 12) % 12; if (st > 6) st -= 12; // el intervalo más corto: suena natural
      const src = ctx.createBufferSource(); src.buffer = S.buffers[c.custom.bufferId].buffer; src.loop = true;
      src.playbackRate.value = Math.pow(2, (st + c.octave * 12) / 12);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000 * toneMul(); f.Q.value = 0.3;
      src.connect(f); f.connect(amp); src.start(now, Math.random() * Math.max(0, src.buffer.duration - 0.5));
      nodes.push(src);
      return { amp, nodes, filter: f, base: 9000, verbMix: 0.3 };
    }
    // timbre de adoración renderizado: se afina desde la raíz preparada más cercana
    const n = nearest(key), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.3; f.frequency.value = toneHz(); f.connect(amp);
    const v = { amp, nodes, filter: f, base: 0, verbMix: 0, rendered: true, ready: null };
    v.ready = padBuffer(soundId(c.sound), n.anchor, c.octave).then((buf) => {
      if (v.dead) return;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = Math.pow(2, n.semi / 12);
      src.connect(f); src.start(ctx.currentTime, Math.random() * (buf.duration - 1)); nodes.push(src);
    });
    return v;
  }
  function applyLevels(v = K.voice) {
    const c = cfg(); out.gain.setTargetAtTime(c.vol, ctx.currentTime, 0.05);
    if (!v) return;
    v.filter.frequency.setTargetAtTime(v.rendered ? toneHz() : v.base * toneMul(), ctx.currentTime, 0.1);
    wet.gain.setTargetAtTime(v.verbMix, ctx.currentTime, 0.2); dry.gain.setTargetAtTime(1 - v.verbMix * 0.5, ctx.currentTime, 0.2);
  }
  function release(v, secs) {
    if (!v) return;
    v.dead = true;
    const now = ctx.currentTime; v.amp.gain.cancelScheduledValues(now); v.amp.gain.setValueAtTime(v.amp.gain.value, now);
    v.amp.gain.linearRampToValueAtTime(0, now + secs);
    K.fading.push(v);
    setTimeout(() => { v.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* */ } }); try { v.amp.disconnect(); } catch (e) { /* */ } K.fading = K.fading.filter((x) => x !== v); render(); }, secs * 1000 + 150);
  }
  /** Toca una tonalidad (0–11). Si ya suena, la apaga con fundido. */
  function play(key, { toggle = true } = {}) {
    route(); ctx.resume();
    if (toggle && K.key === key && K.voice) return stop();
    const c = cfg(), fade = Math.max(0.05, c.fade);
    release(K.voice, fade);
    const v = buildVoice(key); K.voice = v; K.key = key; K.lastKey = key;
    applyLevels(v);
    const start = () => { if (v.dead) return; const now = ctx.currentTime; v.amp.gain.cancelScheduledValues(now); v.amp.gain.setValueAtTime(0, now); v.amp.gain.linearRampToValueAtTime(1, now + fade); K.preparing = false; render(); };
    v.amp.gain.setValueAtTime(0, ctx.currentTime);
    if (v.ready) { K.preparing = !rendered.has(`${soundId(c.sound)}:${nearest(key).anchor}:${c.octave}`); v.ready.then(start); } else start();
    render();
    if (v.ready) v.ready.then(() => prepare(key));
  }
  function stop() { release(K.voice, Math.max(0.05, cfg().fade)); K.voice = null; K.key = null; render(); }
  /** Cambia el timbre sin cortar: vuelve a tocar la tonalidad actual con fundido. */
  function refreshVoice() { if (K.voice) play(K.key, { toggle: false }); }

  // seguir la tonalidad de la canción elegida en Live
  let lastSong = null;
  setInterval(() => {
    const s = window.SonoraLive?.playingSong?.() || window.SonoraLive?.song?.(); const id = s?.id || null;
    if (id === lastSong) return; lastSong = id;
    if (!cfg().follow || !K.voice || !s) return;
    const k = keyOf(s.key); if (k !== null && k !== K.key) { play(k, { toggle: false }); toast(`Pad: ${KEYS[k]} (tonalidad de «${s.name}»)`); }
  }, 400);

  /* ---------------- interfaz ---------------- */
  function panel() {
    const c = cfg(), box = el('div', { class: 'keypads' });
    const songKey = keyOf(window.SonoraLive?.song?.()?.key);
    const grid = el('div', { class: 'kp-grid' });
    KEYS.forEach((name, i) => grid.append(el('button', {
      class: 'kp-key' + (K.key === i ? ' on' : '') + (songKey === i ? ' song' : '') + (name.length > 1 ? ' alt' : ''),
      title: `Tocar el pad en ${name}${songKey === i ? ' (tonalidad de la canción)' : ''}`, onclick: () => play(i),
    }, el('b', {}, name), songKey === i ? el('small', {}, 'canción') : null)));
    box.append(grid);
    const snd = el('select', { class: 'kp-sound', title: 'Timbre del pad' },
      el('optgroup', { label: 'Timbres de adoración' }, Object.entries(SOUNDS).map(([id, p]) => el('option', { value: id, selected: c.sound === id }, p.name))),
      el('optgroup', { label: 'Mi sonido (se afina a cada tonalidad)' },
        el('option', { value: 'custom', selected: c.sound === 'custom', disabled: !c.custom }, c.custom ? '★ ' + (S.buffers[c.custom.bufferId]?.name || 'Mi pad') : '★ (elige abajo un audio tuyo)')));
    snd.onchange = () => { c.sound = snd.value; refreshVoice(); render(); prepare(K.key ?? songKey); };
    if (!panel.warm) { panel.warm = true; setTimeout(() => prepare(songKey), 600); } // prepara el timbre en segundo plano
    const range = (label, key, min, max, step, fmt, onset) => {
      const r = el('input', { type: 'range', min, max, step, value: c[key] });
      const v = el('span', { class: 'mono' }, fmt(c[key]));
      r.oninput = () => { c[key] = +r.value; v.textContent = fmt(c[key]); onset?.(); };
      return el('label', { class: 'kp-ctl' }, el('span', {}, label), r, v);
    };
    const oct = el('select', { title: 'Octava' }, [[-1, '−1'], [0, '0'], [1, '+1']].map(([v, n]) => el('option', { value: v, selected: c.octave === v }, 'Octava ' + n)));
    oct.onchange = () => { c.octave = +oct.value; refreshVoice(); };
    const mine = el('select', { class: 'kp-mine', title: 'Usa un pad grabado por ti: Soli lo afina a las 12 tonalidades' },
      el('option', { value: '' }, 'Mi sonido: elegir audio…'),
      Object.entries(S.buffers).filter(([, b]) => !b.hidden).map(([id, b]) => el('option', { value: id, selected: c.custom?.bufferId === id }, b.name)));
    const root = el('select', { title: '¿En qué tonalidad está grabado tu pad?' }, KEYS.map((k, i) => el('option', { value: i, selected: (c.custom?.root ?? 0) === i }, 'grabado en ' + k)));
    const setMine = () => { if (!mine.value) return; c.custom = { bufferId: mine.value, root: +root.value }; c.sound = 'custom'; refreshVoice(); render(); };
    mine.onchange = () => { const guess = keyOf((S.buffers[mine.value]?.name || '').replace(/^.*?\b([A-G][#b]?m?)\b.*$/, '$1')); if (guess !== null && guess !== undefined) root.value = guess; setMine(); };
    root.onchange = setMine;
    const follow = el('label', { class: 'ai-check', title: 'Al cambiar de canción, el pad pasa a su tonalidad (si está sonando)' }, el('input', { type: 'checkbox', checked: c.follow, onchange: (e) => { c.follow = e.target.checked; } }), 'Seguir la tonalidad de la canción');
    box.append(
      el('div', { class: 'kp-row' }, snd, oct, el('button', { class: 'btn kp-stop' + (K.voice ? ' on' : ''), title: 'Apaga el pad con fundido', onclick: stop }, '■ Apagar')),
      range('Volumen', 'vol', 0, 1, 0.01, (x) => Math.round(x * 100) + '%', () => applyLevels()),
      range('Fundido', 'fade', 0.2, 10, 0.1, (x) => x.toFixed(1) + ' s'),
      range('Tono', 'tone', 0, 1, 0.01, (x) => (x < 0.4 ? 'oscuro' : x > 0.6 ? 'brillante' : 'neutro'), () => applyLevels()),
      el('div', { class: 'kp-row' }, follow),
      el('div', { class: 'kp-row' }, mine, root),
      el('p', { class: 'hint kp-status' }, K.voice ? (K.preparing ? `Preparando ${KEYS[K.key]} · ${SOUNDS[soundId(c.sound)].name}… (solo la primera vez)` : `Sonando: ${KEYS[K.key]} · ${c.sound === 'custom' ? 'Mi sonido' : SOUNDS[soundId(c.sound)]?.name}`) : 'Toca una tonalidad. Al tocar otra, cruza en fundido; al tocar la misma, se apaga.'));
    return box;
  }
  let drawing = false;
  function render() { const b = $('.keypads'); if (!b?.parentNode || drawing) return; drawing = true; try { b.replaceWith(panel()); } catch (e) { /* ya redibujado */ } finally { drawing = false; } }

  /* ---------------- MIDI, celular y atajos ---------------- */
  if (A) {
    A.define('keypad-key', { name: 'Pad de tonalidad: tocar…', group: 'Pads de tonalidad', arg: { type: 'select', label: 'Tonalidad', options: () => KEYS.map((k, i) => [i, k]) }, run: (i) => play(+i) });
    A.define('keypad-song', { name: 'Pad de tonalidad: la de la canción', group: 'Pads de tonalidad', run: () => { const k = keyOf(window.SonoraLive?.song?.()?.key); if (k === null || k === undefined) return toast('La canción no tiene tonalidad'); play(k, { toggle: false }); } });
    A.define('keypad-stop', { name: 'Pad de tonalidad: apagar', group: 'Pads de tonalidad', run: stop });
    A.define('keypad-sound', { name: 'Pad de tonalidad: siguiente timbre', group: 'Pads de tonalidad', run: () => { const ids = Object.keys(SOUNDS); const c = cfg(); c.sound = ids[(ids.indexOf(c.sound) + 1) % ids.length]; refreshVoice(); render(); toast('Pad: ' + SOUNDS[c.sound].name); } });
    A.defineControl?.('keypad-vol', { name: 'Pad de tonalidad · volumen', group: 'Pads de tonalidad', set: (v) => { cfg().vol = v; applyLevels(); } });
  }
  window.SonoraKeyPads = { panel, play, stop, keyOf, KEYS, SOUNDS, state: K, cfg, render, renderPad, prepare, rendered };
})();
