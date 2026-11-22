'use strict';
/* =========================================================================
 * SOLI — Kits para los pads (AKAI MPK mini: banco A = notas 36–43, B = 44–51)
 *  - Batería, Percusión orquestal y Efectos de obra, sintetizados aquí mismo:
 *    no hace falta ningún archivo ni internet.
 *  - Se cargan en el banco A, el B o los 16 pads; cada golpe responde a la
 *    fuerza con la que tocas el pad. Opcional: también en las teclas
 *    (Instrumento → «Mis sonidos» en modo kit, C1 = nota 36).
 *  - Cualquier sonido de Diseño se manda a un pad con «→ Pad».
 * ========================================================================= */
const SonoraKits = (() => {
  const SN = window.Sonora;
  const { S, el, toast } = SN;
  const SR = () => Engine.ctx.sampleRate;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------- piezas de síntesis (contexto offline) ---------- */
  function noise(c, dur) { const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; }
  function bq(c, type, f, q = 0.7, g = 0) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; }
  function env(c, dest, t, a, peak, dec, shape = 'exp') { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); if (shape === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); else g.gain.linearRampToValueAtTime(0, t + a + dec); g.connect(dest); return g; }
  const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[0]; };
  function noiseHit(c, dest, t, { type = 'bandpass', f = 3000, q = 1, a = 0.001, v = 0.6, dec = 0.2 }) { const n = noise(c, a + dec + 0.05), fl = bq(c, type, f, q); chain(n, fl, env(c, dest, t, a, v, dec)); n.start(t); }
  function tone(c, dest, t, { f, f1 = f, type = 'sine', a = 0.001, v = 0.8, dec = 0.5, glide = 0.1 }) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + glide); chain(o, env(c, dest, t, a, v, dec)); o.start(t); o.stop(t + a + dec + 0.05); }
  /** Metal inarmónico (platos, gong, cencerro): parciales de cuadrada + filtros. */
  function metal(c, dest, t, { base = 300, ratios = [1, 1.483, 1.932, 2.546, 2.63, 3.897], hp = 6000, v = 0.25, a = 0.001, dec = 1.5, bp = 0 }) {
    const g = env(c, dest, t, a, v, dec), h = bq(c, 'highpass', hp, 0.7); let last = h; h.connect(bp ? last = bq(c, 'bandpass', bp, 1.5) : g); if (bp) last.connect(g);
    ratios.forEach((r) => { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = base * r; o.connect(h); o.start(t); o.stop(t + a + dec + 0.1); });
  }
  function room(c, dest, wet = 0.18, secs = 1.2) {
    const len = Math.ceil(c.sampleRate * secs), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const cv = c.createConvolver(); cv.buffer = ir; const w = c.createGain(); w.gain.value = wet; const dry = c.createGain(); chain(dry, dest); chain(dry, cv, w, dest); return dry;
  }
  /** Afina un parcial de membrana (timbal, tom). */
  function drum(c, dest, t, { f, drop = 0.85, dec = 1, v = 0.9, noiseV = 0.25, partials = [[1, 1], [1.5, 0.35], [1.99, 0.2]] }) {
    partials.forEach(([r, w]) => tone(c, dest, t, { f: f * r * 1.04, f1: f * r * drop + 0.1, v: v * w, dec: dec * (r === 1 ? 1 : 0.6), glide: 0.12 }));
    noiseHit(c, dest, t, { type: 'lowpass', f: 1800, v: noiseV, dec: 0.05 });
  }

  /* ---------- catálogo: [nombre, segundos, (c, out) => {}, color, opciones del pad] ---------- */
  const DRUMS = [
    ['Bombo', 0.7, (c, o) => { tone(c, o, 0, { f: 160, f1: 46, v: 1, dec: 0.55, glide: 0.1 }); noiseHit(c, o, 0, { type: 'highpass', f: 3500, v: 0.25, dec: 0.015 }); }, '#f43f5e'],
    ['Caja', 0.45, (c, o) => { noiseHit(c, o, 0, { type: 'highpass', f: 1200, v: 0.75, dec: 0.22 }); tone(c, o, 0, { f: 210, f1: 165, type: 'triangle', v: 0.6, dec: 0.12 }); noiseHit(c, o, 0.003, { type: 'bandpass', f: 4500, q: 0.8, v: 0.35, dec: 0.16 }); }, '#fb923c'],
    ['Hi-hat cerrado', 0.15, (c, o) => metal(c, o, 0, { base: 340, hp: 7500, v: 0.35, dec: 0.06 }), '#fbbf24'],
    ['Hi-hat abierto', 0.8, (c, o) => metal(c, o, 0, { base: 340, hp: 7000, v: 0.3, dec: 0.55 }), '#fbbf24', { choke: true, layer: 3 }],
    ['Tom agudo', 0.8, (c, o) => drum(c, o, 0, { f: 210, dec: 0.5, v: 0.8 }), '#60a5fa'],
    ['Tom medio', 0.9, (c, o) => drum(c, o, 0, { f: 155, dec: 0.6, v: 0.85 }), '#60a5fa'],
    ['Tom de piso', 1.1, (c, o) => drum(c, o, 0, { f: 98, dec: 0.8, v: 0.9 }), '#60a5fa'],
    ['Crash', 2.6, (c, o) => { metal(c, o, 0, { base: 410, hp: 5000, v: 0.22, dec: 2.3 }); noiseHit(c, o, 0, { type: 'highpass', f: 6000, v: 0.35, dec: 1.6 }); }, '#a3e635'],
    ['Ride', 2.2, (c, o) => { metal(c, o, 0, { base: 520, hp: 6500, v: 0.14, dec: 1.9, bp: 9000 }); tone(c, o, 0, { f: 2400, v: 0.06, dec: 0.6 }); }, '#a3e635'],
    ['Aro (rimshot)', 0.3, (c, o) => { tone(c, o, 0, { f: 1700, v: 0.4, dec: 0.05 }); noiseHit(c, o, 0, { f: 2500, q: 2, v: 0.6, dec: 0.06 }); }, '#fb923c'],
    ['Palmas', 0.45, (c, o) => { [0, 0.011, 0.022].forEach((t) => noiseHit(c, o, t, { f: 1300, q: 1.3, v: 0.7, dec: 0.02 })); noiseHit(c, o, 0.033, { f: 1300, q: 1.3, v: 0.6, dec: 0.25 }); }, '#f472b6'],
    ['Chasquido', 0.25, (c, o) => { noiseHit(c, o, 0, { f: 2800, q: 3, v: 0.8, dec: 0.04 }); tone(c, o, 0, { f: 1400, v: 0.2, dec: 0.03 }); }, '#f472b6'],
    ['Pandereta', 0.6, (c, o) => { metal(c, o, 0, { base: 1900, ratios: [1, 1.42, 1.79, 2.3], hp: 6500, v: 0.18, dec: 0.4 }); noiseHit(c, o, 0, { type: 'highpass', f: 8000, v: 0.3, dec: 0.25 }); }, '#22d3ee'],
    ['Shaker', 0.3, (c, o) => { const n = noise(c, 0.3), f = bq(c, 'bandpass', 7000, 1.2), g = c.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(0.5, 0.06); g.gain.exponentialRampToValueAtTime(0.0001, 0.22); chain(n, f, g, o); n.start(0); }, '#22d3ee'],
    ['Cencerro', 0.6, (c, o) => metal(c, o, 0, { base: 540, ratios: [1, 1.48], hp: 400, bp: 800, v: 0.5, dec: 0.4 }), '#94a3b8'],
    ['Hi-hat pedal', 0.2, (c, o) => metal(c, o, 0, { base: 340, hp: 8000, v: 0.22, dec: 0.09 }), '#fbbf24'],
  ];
  const ORCH = [
    ['Timbal grave (Do)', 3.2, (c, o) => { const r = room(c, o, 0.22, 2); drum(c, r, 0, { f: mtof(36), drop: 0.995, dec: 2.8, v: 0.9, noiseV: 0.15, partials: [[1, 1], [1.505, 0.5], [1.99, 0.3], [2.44, 0.15]] }); }, '#f43f5e'],
    ['Timbal agudo (Sol)', 3, (c, o) => { const r = room(c, o, 0.22, 2); drum(c, r, 0, { f: mtof(43), drop: 0.995, dec: 2.5, v: 0.85, noiseV: 0.15, partials: [[1, 1], [1.505, 0.5], [1.99, 0.3], [2.44, 0.15]] }); }, '#f43f5e'],
    ['Bombo de concierto', 3.5, (c, o) => { const r = room(c, o, 0.3, 2.5); tone(c, r, 0, { f: 70, f1: 52, v: 1, dec: 3, glide: 0.4 }); noiseHit(c, r, 0, { type: 'lowpass', f: 300, v: 0.6, dec: 0.4 }); }, '#f43f5e'],
    ['Redoble de caja', 2.6, (c, o) => { for (let t = 0, k = 0; t < 2.2; t += 0.032, k++) noiseHit(c, o, Math.max(0, t + rnd(-0.003, 0.003)), { type: 'highpass', f: 1500, v: (0.15 + 0.5 * (t / 2.2)) * (k % 2 ? 0.85 : 1), dec: 0.08 }); noiseHit(c, o, 2.2, { type: 'highpass', f: 1200, v: 0.9, dec: 0.3 }); }, '#fb923c'],
    ['Platillos a dos', 4, (c, o) => { const r = room(c, o, 0.25, 2.5); metal(c, r, 0, { base: 380, hp: 4500, v: 0.3, dec: 3.6 }); noiseHit(c, r, 0, { type: 'highpass', f: 5000, v: 0.45, dec: 2.5 }); }, '#a3e635'],
    ['Plato suspendido (crescendo)', 4.5, (c, o) => { const n = noise(c, 4.6), h = bq(c, 'highpass', 4000), g = c.createGain(); g.gain.setValueAtTime(0.001, 0); g.gain.exponentialRampToValueAtTime(0.5, 3.6); g.gain.linearRampToValueAtTime(0, 4.4); chain(n, h, g, o); n.start(0); }, '#a3e635', { mode: 'hold', fade: 0.5 }],
    ['Gong', 7, (c, o) => { const r = room(c, o, 0.3, 3); metal(c, r, 0, { base: 98, ratios: [1, 1.38, 1.72, 2.05, 2.48, 2.93, 3.4], hp: 120, v: 0.22, a: 0.05, dec: 6.5 }); tone(c, r, 0, { f: 65, v: 0.4, dec: 4 }); }, '#94a3b8'],
    ['Triángulo', 3, (c, o) => { [1, 2.76, 5.4, 8.93].forEach((r, i) => tone(c, o, 0, { f: 1250 * r, v: 0.18 / (i + 1), dec: 2.8 - i * 0.4 })); }, '#fbbf24'],
    ['Campana tubular (Do)', 5, (c, o) => { const r = room(c, o, 0.25, 2.5); [[0.5, 0.25], [1, 1], [2, 0.55], [3, 0.3], [4.2, 0.2], [5.4, 0.12]].forEach(([k, w]) => tone(c, r, 0, { f: mtof(72) * k, v: 0.3 * w, dec: 4.5 })); }, '#fbbf24'],
    ['Glockenspiel (Do)', 2.5, (c, o) => { [[1, 1], [2.76, 0.3], [5.4, 0.1]].forEach(([k, w]) => tone(c, o, 0, { f: mtof(84) * k, v: 0.35 * w, dec: 2.2 })); }, '#fbbf24'],
    ['Woodblock', 0.3, (c, o) => { tone(c, o, 0, { f: 900, v: 0.7, dec: 0.08 }); noiseHit(c, o, 0, { f: 1800, q: 4, v: 0.4, dec: 0.04 }); }, '#d6a96b'],
    ['Castañuelas', 0.4, (c, o) => { [0, 0.035, 0.07].forEach((t) => { tone(c, o, t, { f: 2100, v: 0.4, dec: 0.03 }); noiseHit(c, o, t, { f: 3000, q: 3, v: 0.3, dec: 0.03 }); }); }, '#d6a96b'],
    ['Pandereta (sacudida)', 1.2, (c, o) => { for (let t = 0; t < 0.9; t += 0.06) metal(c, o, t, { base: 1900 + rnd(-50, 50), ratios: [1, 1.42, 1.79], hp: 6500, v: 0.08 + 0.05 * Math.sin(t * 9), dec: 0.15 }); }, '#22d3ee', { mode: 'hold', fade: 0.2 }],
    ['Maracas', 0.3, (c, o) => { const n = noise(c, 0.3), f = bq(c, 'highpass', 5000), g = c.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(0.45, 0.025); g.gain.exponentialRampToValueAtTime(0.0001, 0.14); chain(n, f, g, o); n.start(0); }, '#22d3ee'],
    ['Cajón grave', 0.6, (c, o) => { tone(c, o, 0, { f: 120, f1: 80, v: 0.9, dec: 0.35 }); noiseHit(c, o, 0, { type: 'lowpass', f: 900, v: 0.4, dec: 0.08 }); }, '#d6a96b'],
    ['Cajón agudo', 0.4, (c, o) => { tone(c, o, 0, { f: 380, f1: 300, v: 0.4, dec: 0.1 }); noiseHit(c, o, 0, { f: 2600, q: 0.8, v: 0.7, dec: 0.15 }); }, '#d6a96b'],
  ];
  // efectos de obra: reutilizan los generadores de Diseño (con sus valores por defecto) y dos nuevos
  const gen = (id, over = {}) => async () => { const g = SonoraFX.LIST.find((x) => x.id === id); if (!g) return null; return g.render({ ...Object.fromEntries(g.params.map((q) => [q.k, q.def])), ...over }); };
  const SFX = [
    ['Trueno', 6, (c, o) => { const r = room(c, o, 0.35, 3); noiseHit(c, r, 0, { type: 'lowpass', f: 2500, v: 0.9, a: 0.005, dec: 0.4 }); for (let t = 0.15; t < 4.5; t += rnd(0.08, 0.35)) noiseHit(c, r, t, { type: 'lowpass', f: rnd(150, 500), v: 0.9 * Math.exp(-t / 1.8), a: 0.03, dec: rnd(0.3, 0.8) }); tone(c, r, 0, { f: 45, f1: 30, v: 0.6, dec: 3, glide: 2 }); }, '#94a3b8'],
    ['Campanas de iglesia', 8, (c, o) => { const r = room(c, o, 0.4, 3.5); [0, 1.6, 3.2].forEach((t, i) => [[0.5, 0.5], [1, 1], [1.19, 0.4], [1.5, 0.3], [2, 0.35], [2.5, 0.15], [3.01, 0.12]].forEach(([k, w]) => tone(c, r, t, { f: mtof([67, 64, 60][i]) * k, v: 0.18 * w, dec: 4.5 }))); }, '#fbbf24'],
    ['Golpes en la puerta', 0, gen('puerta'), '#d6a96b'],
    ['Pasos', 0, gen('pasos', { steps: 8 }), '#d6a96b', { mode: 'hold', fade: 0.3 }],
    ['Destello', 0, gen('destello'), '#fde68a'],
    ['Aparición celestial', 0, gen('aparicion'), '#fde68a'],
    ['Impacto luminoso', 0, gen('impactoluz'), '#fde68a'],
    ['Latidos', 0, gen('latidos'), '#f43f5e', { mode: 'toggle', fade: 0.8, layer: 2 }],
    ['Rugido', 0, gen('rugido'), '#7f1d1d'],
    ['Espada desenvainada', 0, gen('desenvainar'), '#cbd5e1'],
    ['Choque final', 0, gen('choque'), '#cbd5e1'],
    ['Espadas (batalla)', 0, gen('espadas'), '#cbd5e1', { mode: 'toggle', fade: 1, layer: 2 }],
    ['Risas', 0, gen('risas'), '#f472b6'],
    ['Multitud', 0, gen('multitud', { dur: 12 }), '#f472b6', { mode: 'toggle', fade: 2, layer: 2, role: 'walla' }],
    ['Viento', 0, gen('viento', { dur: 12 }), '#60a5fa', { mode: 'toggle', fade: 2, layer: 4, role: 'amb' }],
    ['Lluvia', 0, gen('lluvia', { dur: 12 }), '#60a5fa', { mode: 'toggle', fade: 2, layer: 4, role: 'amb' }],
  ];
  const KITS = { bateria: { name: 'Batería', list: DRUMS }, orquesta: { name: 'Percusión orquestal', list: ORCH }, obra: { name: 'Efectos de obra', list: SFX } };

  /** Todos los golpes del kit al mismo pico (−1,5 dBFS): la fuerza del pad decide el volumen. */
  function normalize(buf, peak = 0.84) { let m = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; } } if (m < 1e-6) return; const k = peak / m; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; } }
  async function renderOne([name, secs, fn]) {
    if (!secs) return fn(); // generador de Diseño
    const c = new OfflineAudioContext(2, Math.ceil(SR() * secs), SR()), out = c.createGain(); out.gain.value = 0.9; out.connect(c.destination);
    fn(c, out); return c.startRendering();
  }
  /** Genera (o reutiliza) los sonidos del kit y devuelve [{ name, id, color, o }]. */
  async function build(kitId, onProgress) {
    const K = KITS[kitId], res = [];
    for (let i = 0; i < K.list.length; i++) {
      const it = K.list[i], id = `kit-${kitId}-${i}`;
      if (!S.buffers[id]) { const buf = await renderOne(it); if (!buf) continue; normalize(buf); SN.addBuffer(it[0], buf, 'Kit · ' + K.name, false, id); }
      res.push({ name: it[0], id, color: it[3], o: it[4] || {} });
      onProgress?.((i + 1) / K.list.length);
    }
    SN.renderLibrary();
    return res;
  }
  /** Carga un kit en los pads (banco 'A', 'B' o 'AB') y, si se pide, también en las teclas (Mis sonidos, modo kit). */
  async function load(kitId, bank = 'AB', keys = false) {
    const items = await build(kitId);
    const P = SonoraPads.pads(); SN.commit();
    const slots = bank === 'A' ? [0, 8] : bank === 'B' ? [8, 16] : [0, 16];
    for (let i = slots[0], k = 0; i < slots[1] && k < items.length; i++, k++) {
      const it = items[k];
      P.pads[i] = { label: it.name, action: 'sample', arg: it.id, color: it.color, mode: 'oneshot', role: kitId === 'obra' ? 'sfx' : 'score', vol: 0.9, layer: kitId === 'obra' ? 1 : 3, choke: false, fade: 0.08, ...it.o };
    }
    if (keys) {
      S.sampler = { mode: 'kit', zones: items.map((it, k) => ({ bufferId: it.id, root: 36 + k })), attack: 0.002, release: 0.25, gain: 0.9, loop: false };
      window.SonoraInstrument?.usePlugin('sampler');
    }
    SN.renderAll();
    return items;
  }
  /** Pone un sonido de la biblioteca en un pad. */
  function toPad(i, bufferId, label, role = 'sfx') {
    const P = SonoraPads.pads(); SN.commit();
    P.pads[i] = { ...P.pads[i], label: (label || S.buffers[bufferId]?.name || 'Sonido').slice(0, 22), action: 'sample', arg: bufferId, mode: 'oneshot', role, vol: 0.9 };
    SN.renderAll(); toast(`En el pad ${i < 8 ? 'A' : 'B'}${(i % 8) + 1}`);
  }
  /** Fila «Cargar kit» para el panel de pads. */
  function bar(redraw) {
    const kit = el('select', { 'aria-label': 'Kit' }, el('option', { value: '' }, 'Cargar kit…'), Object.entries(KITS).map(([id, k]) => el('option', { value: id }, k.name)));
    const bank = el('select', { 'aria-label': 'Dónde' }, [['AB', 'en los 16 pads'], ['A', 'en el banco A'], ['B', 'en el banco B']].map(([v, n]) => el('option', { value: v }, n)));
    const keys = el('input', { type: 'checkbox' });
    const go = el('button', { class: 'btn small', onclick: async () => {
      if (!kit.value) return toast('Elige un kit');
      if (!confirm(`¿Cargar «${KITS[kit.value].name}» ${bank.options[bank.selectedIndex].text}? Lo que tengan esos pads se reemplaza (se puede deshacer con Ctrl+Z).`)) return;
      const name = KITS[kit.value].name, where = bank.value === 'AB' ? 'los 16 pads' : 'el banco ' + bank.value;
      await window.SoliUI.run(go, () => load(kit.value, bank.value, keys.checked), { busy: 'Cargando…', done: 'Cargado', toast: `Listo: «${name}» en ${where}${keys.checked ? ' y en las teclas' : ''}` });
      redraw?.();
    } }, 'Cargar');
    return el('div', { class: 'kit-bar' }, kit, bank, el('label', { class: 'check', title: 'Además, en Instrumento las teclas tocan el kit (C1 = nota 36 = primer pad)' }, keys, 'y en las teclas'), go);
  }
  return { KITS, build, load, toPad, bar };
})();
window.SonoraKits = SonoraKits;
