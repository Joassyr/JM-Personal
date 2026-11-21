'use strict';
/* =========================================================================
 * SONORA STUDIO — Pads de tonalidad (Live)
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
  // cada timbre: osciladores [forma, intervalo en semitonos, desafinación en cents, nivel], filtro, reverb, LFO
  const SOUNDS = {
    calido: { name: 'Cálido', osc: [['sawtooth', 0, -7, 0.32], ['sawtooth', 0, 7, 0.32], ['sawtooth', 7, 3, 0.22], ['triangle', 12, 0, 0.18], ['sine', -12, 0, 0.3]], cut: 900, q: 0.6, verb: 0.35, lfo: 0.07, lfoDepth: 250 },
    brillante: { name: 'Brillante', osc: [['sawtooth', 0, -9, 0.28], ['sawtooth', 0, 9, 0.28], ['sawtooth', 7, -4, 0.2], ['sawtooth', 12, 5, 0.18], ['sine', 24, 0, 0.08]], cut: 2600, q: 0.8, verb: 0.4, lfo: 0.11, lfoDepth: 700 },
    aire: { name: 'Aire (coro)', osc: [['triangle', 0, -5, 0.35], ['triangle', 0, 5, 0.35], ['triangle', 7, 0, 0.25], ['sine', 12, 0, 0.2], ['sine', 19, 0, 0.06]], cut: 1700, q: 1.2, verb: 0.55, lfo: 0.09, lfoDepth: 500, noise: 0.025 },
    shimmer: { name: 'Shimmer', osc: [['sine', 0, 0, 0.3], ['sine', 7, 0, 0.22], ['sine', 12, 2, 0.22], ['sine', 19, -2, 0.12], ['sine', 24, 3, 0.1], ['triangle', 31, 0, 0.04]], cut: 6000, q: 0.5, verb: 0.7, lfo: 0.15, lfoDepth: 1500 },
    cuerdas: { name: 'Cuerdas', osc: [['sawtooth', 0, -12, 0.25], ['sawtooth', 0, 0, 0.2], ['sawtooth', 0, 12, 0.25], ['sawtooth', 7, -6, 0.18], ['sawtooth', 12, 6, 0.15]], cut: 1800, q: 0.5, verb: 0.45, lfo: 0.2, lfoDepth: 300 },
    organo: { name: 'Órgano suave', osc: [['sine', 0, 0, 0.35], ['sine', 12, 0, 0.25], ['sine', 19, 0, 0.15], ['sine', 24, 0, 0.12], ['sine', 7, 0, 0.18]], cut: 3000, q: 0.3, verb: 0.3, lfo: 0, lfoDepth: 0 },
    oscuro: { name: 'Oscuro', osc: [['sawtooth', -12, -5, 0.3], ['sawtooth', -12, 5, 0.3], ['triangle', 0, 0, 0.3], ['triangle', 7, 0, 0.18]], cut: 420, q: 1.4, verb: 0.5, lfo: 0.05, lfoDepth: 120 },
  };
  const cfg = () => {
    const L = S.live || (S.live = { songs: [], current: null, settings: {}, guideVoices: {} });
    if (!L.keypad) L.keypad = { sound: 'calido', vol: 0.7, fade: 3, tone: 0.5, octave: 0, follow: true, custom: null };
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
    const P = SOUNDS[c.sound] || SOUNDS.calido;
    const root = 48 + key + 12 * c.octave, hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = P.cut * toneMul(); f.Q.value = P.q; f.connect(amp);
    const mix = ctx.createGain(); mix.gain.value = 0.32; mix.connect(f);
    P.osc.forEach(([type, semi, cents, lvl]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = hz(root + semi); o.detune.value = cents + (Math.random() - 0.5) * 3;
      g.gain.value = lvl; o.connect(g); g.connect(mix); o.start(now); nodes.push(o);
    });
    if (P.noise) {
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = noise(); n.loop = true; bp.type = 'bandpass'; bp.frequency.value = hz(root + 36); bp.Q.value = 2; g.gain.value = P.noise;
      n.connect(bp); bp.connect(g); g.connect(f); n.start(now); nodes.push(n);
    }
    if (P.lfo) {
      const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = P.lfo; lg.gain.value = P.lfoDepth * toneMul();
      l.connect(lg); lg.connect(f.frequency); l.start(now); nodes.push(l);
    }
    return { amp, nodes, filter: f, base: P.cut, verbMix: P.verb };
  }
  function applyLevels(v = K.voice) {
    const c = cfg(); out.gain.setTargetAtTime(c.vol, ctx.currentTime, 0.05);
    if (!v) return;
    v.filter.frequency.setTargetAtTime(v.base * toneMul(), ctx.currentTime, 0.1);
    wet.gain.setTargetAtTime(v.verbMix, ctx.currentTime, 0.2); dry.gain.setTargetAtTime(1 - v.verbMix * 0.5, ctx.currentTime, 0.2);
  }
  function release(v, secs) {
    if (!v) return;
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
    const now = ctx.currentTime; v.amp.gain.setValueAtTime(0, now); v.amp.gain.linearRampToValueAtTime(1, now + fade);
    render();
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
      el('optgroup', { label: 'Timbres' }, Object.entries(SOUNDS).map(([id, p]) => el('option', { value: id, selected: c.sound === id }, p.name))),
      el('optgroup', { label: 'Mi sonido (se afina a cada tonalidad)' },
        el('option', { value: 'custom', selected: c.sound === 'custom', disabled: !c.custom }, c.custom ? '★ ' + (S.buffers[c.custom.bufferId]?.name || 'Mi pad') : '★ (elige abajo un audio tuyo)')));
    snd.onchange = () => { c.sound = snd.value; refreshVoice(); render(); };
    const range = (label, key, min, max, step, fmt, onset) => {
      const r = el('input', { type: 'range', min, max, step, value: c[key] });
      const v = el('span', { class: 'mono' }, fmt(c[key]));
      r.oninput = () => { c[key] = +r.value; v.textContent = fmt(c[key]); onset?.(); };
      return el('label', { class: 'kp-ctl' }, el('span', {}, label), r, v);
    };
    const oct = el('select', { title: 'Octava' }, [[-1, '−1'], [0, '0'], [1, '+1']].map(([v, n]) => el('option', { value: v, selected: c.octave === v }, 'Octava ' + n)));
    oct.onchange = () => { c.octave = +oct.value; refreshVoice(); };
    const mine = el('select', { class: 'kp-mine', title: 'Usa un pad grabado por ti: Sonora lo afina a las 12 tonalidades' },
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
      el('p', { class: 'hint kp-status' }, K.voice ? `Sonando: ${KEYS[K.key]} · ${c.sound === 'custom' ? 'Mi sonido' : SOUNDS[c.sound]?.name}` : 'Toca una tonalidad. Al tocar otra, cruza en fundido; al tocar la misma, se apaga.'));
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
  window.SonoraKeyPads = { panel, play, stop, keyOf, KEYS, SOUNDS, state: K, cfg, render };
})();
