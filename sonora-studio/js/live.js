'use strict';
/* =========================================================================
 * SONORA STUDIO — Live v2 (reproductor de secuencias en vivo)
 *
 *  Motor
 *   · Un solo reloj: el del AudioContext. Un Worker solo «despierta» al
 *     planificador cada 20 ms; nunca marca el tiempo.
 *   · La canción se toca por «pasadas» de sección. El final de la pasada
 *     actual (y lo que sigue: la siguiente del arreglo, un loop o un salto)
 *     se agenda en cuanto empieza la pasada, una sección por adelantado:
 *     si la interfaz se congela o la pestaña se va al fondo, el salto ya está
 *     agendado en el audio.
 *   · Cada cambio entre pasadas cruza en 8 ms (sin clic) y cae en compás.
 *   · Click generado por el motor, guía dinámica (un clip un compás antes de
 *     cada sección), automatizaciones por compás y cues MIDI con marca de
 *     tiempo del reloj de audio.
 *   · Buses (click, guía, pad, música, voces, FX, ambiente, aux) → zonas
 *     (sala / monitor) → salida dividida L/R o estéreo (ruta B1 de la Fase 0).
 *   · Tono y tempo se pre-renderizan al preparar la canción; los originales
 *     no se tocan.
 *
 *  Interfaz: Edición (preparar) y Escenario (operar), Stage Lock, Check Show.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, $$, toast, ctx } = SN;
  const A = SonoraActions;
  const SECTION_NAMES = ['Intro', 'Verso', 'Pre‑coro', 'Coro', 'Puente', 'Instrumental', 'Interludio', 'Solo', 'Final', 'Tag', 'Escena', 'Transición'];
  const SECTION_COLORS = { Intro: '#60a5fa', Verso: '#34d399', 'Pre‑coro': '#a3e635', Coro: '#f472b6', Puente: '#fbbf24', Instrumental: '#22d3ee', Interludio: '#94a3b8', Solo: '#fb923c', Final: '#f43f5e', Tag: '#c084fc', Escena: '#8b6cff', Transición: '#64748b' };
  const colorFor = (name) => SECTION_COLORS[Object.keys(SECTION_COLORS).find((k) => name?.startsWith(k))] || '#8b6cff';
  const BUSES = [['click', 'Click'], ['guia', 'Guía'], ['pad', 'Pad'], ['musica', 'Música'], ['voces', 'Voces'], ['fx', 'FX'], ['ambiente', 'Ambiente'], ['aux', 'Aux']];
  const ZONES = [['sala', 'Sala (público)'], ['monitor', 'Monitor (in‑ear)']];
  const MIDI_BUSES = ['Letras', 'Luces 1', 'Luces 2', 'Patches 1', 'Patches 2', 'Guitarra', 'Aux 1', 'Aux 2'];
  const TRANSITIONS = [['parar', 'Parar al terminar'], ['seleccionar', 'Activar la siguiente (sin iniciar)'], ['mantener', 'Mantenerse en la canción'], ['autolink', 'AutoLink: la siguiente empieza sola'], ['overlap', 'Sobreponer: entra en los últimos segundos'], ['crossfade', 'Transición cruzada (crossfade)']];
  const PAD_MODES = [['manual', 'Manual'], ['con_cancion', 'Con la canción'], ['solo_intro', 'Solo en la intro'], ['solo_outro', 'Solo en el final'], ['mantener', 'Mantener entre canciones']];
  const XF = 0.004; // medio cruce anti‑clic (8 ms en total)

  /* ---------------- datos y migración ---------------- */
  const DEFAULTS = { split: true, swap: false, jump: 'section', confirmJumps: true, numbersMode: 'seleccionar', autoNext: false, seqVol: 1, guideVol: 1,
    click: true, clickSource: 'interno', clickSound: 'madera', clickSub: 1, clickAccent: true, countIn: 1, guideCues: true, lead: 1, fadeSecs: 5,
    stageLock: true, mode: 'edicion', midiMute: false, buses: {}, midiBuses: MIDI_BUSES.map((name) => ({ name, out: '', ch: 1, comp: 0 })) };
  function smartBus(name) {
    const n = (name || '').toLowerCase();
    if (/click|metr[oó]n|clic\b/.test(n)) return 'click';
    if (/gu[ií]a|guide|cue|count/.test(n)) return 'guia';
    if (/\bpad|ambient pad|colch/.test(n)) return 'pad';
    if (/vox|voz|vocal|coro|bgv|choir|lead/.test(n)) return 'voces';
    if (/\bfx|sfx|riser|impact|swell|efect/.test(n)) return 'fx';
    if (/amb|atm[oó]s|drone/.test(n)) return 'ambiente';
    return 'musica';
  }
  const isControl = (t) => t.bus === 'click' || t.bus === 'guia';
  const guessTunable = (t) => !isControl(t) && !/drum|bater|perc|kick|snare|hat|bombo|caja|loop|shaker|tom\b/i.test(t.name || '');
  const L = () => {
    if (!S.live) S.live = { songs: [], current: null, settings: {}, guideVoices: {} };
    const l = S.live;
    l.settings = { ...DEFAULTS, ...(l.settings || {}) };
    if (l.settings.jump === 'now') l.settings.jump = 'beat';
    BUSES.forEach(([id]) => { l.settings.buses[id] = { vol: 0.8, mute: false, solo: false, zone: id === 'click' || id === 'guia' ? 'monitor' : 'sala', ...(l.settings.buses[id] || {}) }; });
    if (!Array.isArray(l.settings.midiBuses) || l.settings.midiBuses.length !== 8) l.settings.midiBuses = DEFAULTS.midiBuses.map((x) => ({ ...x }));
    l.guideVoices = l.guideVoices || {};
    l.songs.forEach(migrate);
    return l;
  };
  function migrate(s) {
    if (s._v === 2) return s;
    s.tracks = (s.tracks || []).map((t) => { const bus = t.bus || (t.out === 'guide' ? (/click|metr/i.test(t.name || '') ? 'click' : 'guia') : smartBus(t.name)); const x = { vol: 1, mute: false, solo: false, pan: 0, ...t, bus }; if (x.afinable === undefined) x.afinable = guessTunable(x); return x; });
    s.sections = (s.sections || []).map((x) => ({ notes: '', infinite: false, ...x }));
    s.arrangement = { name: 'Original', order: null, semis: 0, tempoDelta: 0, ...(s.arrangement || {}) };
    s.arrangements = s.arrangements || [];
    s.transition = { type: 'parar', secs: 5, ...(s.transition || {}) };
    s.pad = { mode: 'manual', ...(s.pad || {}) };
    s.midi = s.midi || []; s.automations = s.automations || []; s.notes = s.notes || ''; s.master = s.master ?? 1; s.renders = s.renders || {};
    s._v = 2; return s;
  }
  const song = () => L().songs.find((s) => s.id === L().current) || L().songs[0] || null;
  const songById = (id) => L().songs.find((s) => s.id === id) || null;
  const effBpm = (s) => Math.max(20, (s.bpm || 120) + (s.arrangement?.tempoDelta || 0));
  const tempoRatio = (s) => effBpm(s) / (s.bpm || 120);
  const spBeat = (s) => 60 / effBpm(s);
  const spBar = (s) => spBeat(s) * (s.sig || 4);
  const needsRender = (s, t) => !!(s.arrangement.semis && t.afinable) || (tempoRatio(s) !== 1 && !isControl(t));
  const renderKey = (s, t) => `${t.bufferId}|${t.afinable ? s.arrangement.semis : 0}|${isControl(t) ? 1 : tempoRatio(s).toFixed(5)}`;
  function trackBuffer(s, t) {
    if (!needsRender(s, t)) return S.buffers[t.bufferId]?.buffer || null;
    const id = s.renders[t.id]; return id && s.renders[t.id + ':k'] === renderKey(s, t) && S.buffers[id] ? S.buffers[id].buffer : null;
  }
  const songReady = (s) => s.tracks.every((t) => !S.buffers[t.bufferId] || !needsRender(s, t) || trackBuffer(s, t));
  // un stem de control (click/guía grabados) no se estira: con tempo cambiado, suena el click del motor
  const trackAudible = (s, t) => !(isControl(t) && tempoRatio(s) !== 1) && !(t.bus === 'click' && L().settings.click && L().settings.clickSource === 'interno');
  const songLen = (s) => Math.max(1, ...s.tracks.map((t) => { if (isControl(t) && tempoRatio(s) !== 1) return 0; const b = trackBuffer(s, t) || (needsRender(s, t) ? null : S.buffers[t.bufferId]?.buffer); if (b) return b.duration; const o = S.buffers[t.bufferId]?.buffer; return o ? o.duration / (isControl(t) ? 1 : tempoRatio(s)) : 0; }));
  const sorted = (s) => s.sections.slice().sort((a, b) => a.bar - b.bar);
  const secStart = (s, sec) => (sec.bar - 1) * spBar(s);
  function secEnd(s, sec) { const list = sorted(s), i = list.indexOf(sec); return i + 1 < list.length ? secStart(s, list[i + 1]) : songLen(s); }
  /** El arreglo: lista de secciones en el orden en que se tocan (con repeticiones). */
  function order(s) {
    const list = sorted(s);
    if (!s.arrangement.order?.length) return list;
    const out = s.arrangement.order.map((id) => list.find((x) => x.id === id)).filter(Boolean);
    return out.length ? out : list;
  }

  /* ---------------- grafo: pistas → buses → zonas → salida ---------------- */
  const seqBus = ctx.createGain(), guideBus = ctx.createGain(), liveOut = ctx.createGain(); // zonas «sala» y «monitor»
  const ZN = { sala: seqBus, monitor: guideBus };
  const salaOut = ctx.createGain(), monOut = ctx.createGain(); seqBus.connect(salaOut); guideBus.connect(monOut);
  const seqMono = ctx.createGain(), guideMono = ctx.createGain(), merger = ctx.createChannelMerger(2);
  [seqMono, guideMono].forEach((g) => { g.channelCount = 1; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers'; });
  liveOut.connect(ctx.destination);
  const BN = {};
  BUSES.forEach(([id]) => { const n = { in: ctx.createGain(), auto: ctx.createGain(), fader: ctx.createGain(), meter: ctx.createAnalyser() }; n.meter.fftSize = 512; n.in.connect(n.auto); n.auto.connect(n.fader); n.fader.connect(n.meter); BN[id] = n; });
  function routeOutputs() {
    const st = L().settings;
    [salaOut, monOut, seqMono, guideMono, merger].forEach((n) => { try { n.disconnect(); } catch (e) { /* */ } });
    BUSES.forEach(([id]) => { try { BN[id].fader.disconnect(); } catch (e) { /* */ } BN[id].fader.connect(BN[id].meter); BN[id].fader.connect(ZN[st.buses[id].zone] || seqBus); });
    seqBus.gain.value = st.seqVol; guideBus.gain.value = st.guideVol;
    if (st.split) {
      salaOut.connect(seqMono); monOut.connect(guideMono);
      const [gi, si] = st.swap ? [1, 0] : [0, 1];
      guideMono.connect(merger, 0, gi); seqMono.connect(merger, 0, si); merger.connect(liveOut);
    } else { salaOut.connect(liveOut); monOut.connect(liveOut); }
    applyBusFaders();
  }
  function applyBusFaders() {
    const b = L().settings.buses, anySolo = BUSES.some(([id]) => b[id].solo && id !== 'click' && id !== 'guia');
    BUSES.forEach(([id]) => { const x = b[id], keep = id === 'click' || id === 'guia'; BN[id].fader.gain.setTargetAtTime(x.mute || (anySolo && !x.solo && !keep) ? 0 : x.vol, ctx.currentTime, 0.015); });
  }

  /* ---------------- motor ---------------- */
  const E = { playing: false, paused: false, songId: null, deck: null, oldDecks: [], segs: [], cur: null, pending: null, queued: null, armed: null, loopOnce: 0, infinite: false, pausedAt: 0, countEnd: 0,
    clicks: [], guides: [], midiSent: new Set(), fade: null, xfade: null, log: [], state: {}, panicArm: 0, unlocked: false };
  const log = (ev, extra) => { E.log.push({ t: new Date().toISOString(), ev, ...(extra || {}) }); if (E.log.length > 3000) E.log.shift(); };
  const position = () => { if (!E.playing) return E.pausedAt || 0; const now = ctx.currentTime; let seg = E.segs[0]; for (const x of E.segs) if (x.ctx <= now + 1e-6) seg = x; return seg ? Math.max(0, now - seg.ctx + seg.pos) : 0; };
  function makeDeck(s) {
    const d = { song: s, srcs: [], gains: {}, master: ctx.createGain() };
    d.master.gain.value = 1;
    BUSES.forEach(([id]) => { const g = ctx.createGain(); g.gain.value = s.master ?? 1; d.master.connect(g); d.gains[id] = g; g.connect(BN[id].in); });
    return d;
  }
  function deckIn(d, bus) { return d.gains[bus] || d.gains.musica; }
  /** Arranca las pistas de una pasada en «when», desde «pos», con entrada de 8 ms. */
  function startSources(d, s, when, pos, fadeIn = true) {
    const list = [];
    const anySolo = s.tracks.some((t) => t.solo);
    for (const t of s.tracks) {
      if (!trackAudible(s, t)) continue;
      const b = trackBuffer(s, t); if (!b || pos >= b.duration) continue;
      const src = ctx.createBufferSource(), gate = ctx.createGain(), g = ctx.createGain(), p = ctx.createStereoPanner();
      src.buffer = b; g.gain.value = t.mute || (anySolo && !t.solo) ? 0 : t.vol ?? 1; p.pan.value = t.pan || 0;
      src.connect(gate); gate.connect(g); g.connect(p); p.connect(deckIn(d, t.bus));
      const lead = fadeIn && pos >= XF ? XF : 0;
      if (fadeIn) { gate.gain.setValueAtTime(0, Math.max(ctx.currentTime, when - lead)); gate.gain.linearRampToValueAtTime(1, when + XF); }
      src.start(Math.max(ctx.currentTime, when - lead), Math.max(0, pos - lead));
      list.push({ src, gate, g, p, t });
    }
    return list;
  }
  /** Corta unas fuentes en «at» con salida de 8 ms (cancelable mientras no llegue). */
  function gateOut(list, at) { list.forEach((x) => { x.gate.gain.setValueAtTime(1, Math.max(ctx.currentTime, at - XF)); x.gate.gain.linearRampToValueAtTime(0, at + XF); }); }
  function ungate(list) { list.forEach((x) => { x.gate.gain.cancelScheduledValues(ctx.currentTime); x.gate.gain.setValueAtTime(1, ctx.currentTime); }); }
  function kill(list, at = 0) { list.forEach((x) => { try { x.src.stop(at); } catch (e) { /* */ } if (!at) { try { x.p.disconnect(); } catch (e) { /* */ } } }); if (at) setTimeout(() => list.forEach((x) => { try { x.p.disconnect(); } catch (e) { /* */ } }), Math.max(0, (at - ctx.currentTime) * 1000 + 200)); }

  /* --- pasadas: la actual y la siguiente agendada --- */
  function passOf(s, oi) { const o = order(s); const sec = o[oi]; if (!sec) return null; return { oi, sec, start: secStart(s, sec), end: secEnd(s, sec) }; }
  /** ¿Qué sigue al terminar la pasada actual? */
  function decideNext(s) {
    const c = E.cur, o = order(s);
    if (E.queued && E.queued.quant === 'section') return { oi: E.queued.oi, why: 'salto' };
    if (E.loopOnce > 0) return { oi: c.oi, why: 'loop' };
    if (E.infinite || (c.sec.infinite && !E.infiniteOff)) return { oi: c.oi, why: 'infinito' };
    if (c.oi + 1 < o.length) return { oi: c.oi + 1, why: 'arreglo' };
    return null; // fin de la canción
  }
  /** Agenda la frontera de la pasada actual (B) y lo que suena después. */
  function plan() {
    const s = E.deck?.song; if (!E.playing || !s || !E.cur || E.pending) return;
    const c = E.cur, now = ctx.currentTime;
    let B = c.ctxStart + (c.end - c.start), next = decideNext(s);
    // salto cuantizado al próximo compás / tiempo (antes del final de la sección)
    if (E.queued && E.queued.quant !== 'section') {
      const unit = E.queued.quant === 'bar' ? spBar(s) : spBeat(s), posNow = c.start + Math.max(0, now - c.ctxStart) + 0.03;
      const q = Math.ceil(posNow / unit - 1e-6) * unit;
      if (q < c.end - 1e-3) B = c.ctxStart + (q - c.start);
      next = { oi: E.queued.oi, why: 'salto' };
    }
    if (B < now + 0.012) B = now + 0.012;
    if (!next) { E.pending = { B, end: true }; scheduleTail(s, B); return; }
    const p = passOf(s, next.oi);
    const contiguous = Math.abs(p.start - (c.start + (B - c.ctxStart))) < 1e-4;
    const pend = { B, next, pass: p, contiguous, srcs: [], guides: [], autos: [] };
    if (!contiguous) { pend.srcs = startSources(E.deck, s, B, p.start); gateOut(E.deck.srcs, B); }
    pend.guides = scheduleGuide(s, p.sec, B, B - now); pend.guideAt = pend.guides.startAt ?? null;
    pend.autos = scheduleAutomations(s, p, B, contiguous);
    E.pending = pend;
  }
  function cancelPending() {
    const p = E.pending; if (!p) return true;
    if (p.B < ctx.currentTime + 0.012) return false; // demasiado cerca: se respeta
    if (!p.end && !p.contiguous) { kill(p.srcs); ungate(E.deck.srcs); }
    p.guides?.forEach((g) => { try { g.stop(); } catch (e) { /* */ } });
    BUSES.forEach(([id]) => { BN[id].auto.gain.cancelScheduledValues(p.B - 0.001); });
    E.clicks = E.clicks.filter((k) => { if (k.t >= p.B - 1e-4) { try { k.o.stop(); } catch (e) { /* */ } return false; } return true; });
    E.pending = null; return true;
  }
  /** Descarta lo agendado aunque esté a milisegundos (pausa, stop, pánico, cambio de canción). */
  function dropPending() {
    const p = E.pending; if (!p) return;
    if (!p.end && !p.contiguous) { kill(p.srcs); if (E.deck) ungate(E.deck.srcs); }
    p.guides?.forEach((g) => { try { g.stop(); } catch (e) { /* */ } });
    E.pending = null;
  }
  function replan() { if (!E.playing || E.paused) return; if (cancelPending()) plan(); }
  function commit() {
    const p = E.pending, s = E.deck.song;
    E.pending = null;
    if (p.end) return songEnded(s, p.B);
    if (!p.contiguous) { const old = E.deck.srcs; E.deck.srcs = p.srcs; kill(old, p.B + 0.05); }
    const was = E.cur;
    if (p.next.why === 'loop') E.loopOnce = Math.max(0, E.loopOnce - 1);
    if (p.next.why === 'salto') { E.queued = null; E.armed = null; log('salto', { a: was.sec.name, b: p.pass.sec.name }); }
    E.cur = { ...p.pass, ctxStart: p.B, repeat: p.next.oi === was.oi };
    E.segs.push({ ctx: p.B, pos: p.pass.start }); if (E.segs.length > 64) E.segs.splice(0, E.segs.length - 64);
    padForSection(s, p.pass.oi);
    render();
  }
  function scheduleTail(s, B) { /* el final: lo maneja songEnded y la transición */ void s; void B; }

  /* --- transporte --- */
  function play(from) {
    const s = song(); if (!s) return toast('Agrega una canción al setlist');
    if (E.playing && !E.paused) return;
    if (!songReady(s)) { toast(`«${s.name}» tiene tono/tempo cambiado: pulsa «Preparar» antes de tocarla`); return; }
    ctx.resume(); routeOutputs();
    const st = L().settings;
    if (E.deck && E.songId !== s.id) hardStopDecks();
    const pos = from ?? (E.songId === s.id ? E.pausedAt : 0) ?? 0;
    const o = order(s);
    // la pasada que contiene «pos»
    let oi = E.songId === s.id && E.cur && E.paused ? E.cur.oi : o.findIndex((x) => pos >= secStart(s, x) - 1e-6 && pos < secEnd(s, x) - 1e-6);
    if (oi < 0) oi = 0;
    const p = passOf(s, oi); if (!p) return;
    const now = ctx.currentTime + 0.08, count = st.click && st.countIn && pos <= 1e-3 ? st.countIn * spBar(s) : 0, when = now + count;
    if (E.deck) { try { E.deck.master.disconnect(); } catch (e) { /* */ } }
    E.deck = makeDeck(s); E.oldDecks = E.oldDecks || [];
    E.deck.srcs = startSources(E.deck, s, when, pos, pos > 0);
    E.playing = true; E.paused = false; E.songId = s.id; E.pending = null;
    E.cur = { ...p, ctxStart: when - (pos - p.start) };
    E.segs = [{ ctx: when, pos }]; E.countStart = now; E.countEnd = when; E.nextClickPos = null; E.midiSent.clear();
    applyAutomationState(s, pos, when);
    if (E.fade?.out) { E.fade = null; } E.deck.master.gain.value = 1;
    E.state[s.id] = 'sonando';
    if (pos <= 1e-3) startPadWithSong(s);
    log('play', { song: s.name, pos: +pos.toFixed(2) });
    plan(); render();
  }
  /** Pausa: conserva la posición y el salto en cola. */
  function pause() {
    if (!E.playing) return;
    E.pausedAt = position(); dropPending();
    kill(E.deck.srcs); E.deck.srcs = []; clearClicks(); E.playing = false; E.paused = true; E.state[E.songId] = 'pausa';
    log('pausa'); render();
  }
  /** Stop: pausa + vuelta al inicio + cancela la cola. */
  function stop() {
    if (E.playing) { dropPending(); kill(E.deck.srcs); E.deck.srcs = []; clearClicks(); }
    E.playing = false; E.paused = false; E.pausedAt = 0; E.queued = null; E.armed = null; E.loopOnce = 0; E.infinite = false; E.fade = null;
    if (E.songId) E.state[E.songId] = 'lista';
    log('stop'); render();
  }
  function toggle() { if (E.playing) pause(); else play(); }
  function hardStopDecks() { dropPending(); [E.deck, ...E.oldDecks].filter(Boolean).forEach((d) => { kill(d.srcs); try { d.master.disconnect(); } catch (e) { /* */ } }); E.oldDecks = []; clearClicks(); }
  function clearClicks() { E.clicks.forEach((k) => { try { k.o.stop(); } catch (e) { /* */ } }); E.clicks = []; E.guides.forEach((g) => { try { g.stop(); } catch (e) { /* */ } }); E.guides = []; }

  /* --- secciones: cola, confirmación, loops --- */
  function arm(oi) {
    const s = song(); if (!s || !order(s)[oi]) return toast('Esa sección no existe');
    if (!E.playing || E.songId !== s.id) { E.pausedAt = secStart(s, order(s)[oi]); if (E.songId === s.id && E.paused) { E.cur = { ...passOf(s, oi), ctxStart: 0 }; } render(); return; }
    if (!L().settings.confirmJumps) return queueSection(oi);
    E.armed = oi; render();
  }
  /** Programa el salto a la pasada «oi» del arreglo (confirmado). */
  function queueSection(oi, quant) {
    const s = song(); if (!s) return;
    if (E.xfade) return toast('Hay un crossfade en curso: el salto se descarta');
    const o = order(s); if (!o[oi]) return toast('Esa sección no existe');
    if (!E.playing || E.songId !== s.id) { E.pausedAt = secStart(s, o[oi]); play(E.pausedAt); return; }
    if (oi === E.cur?.oi && !E.queued) { if (E.loopOnce || E.infinite) return; E.loopOnce = 1; E.armed = null; replan(); render(); return; }
    E.queued = { oi, quant: quant || L().settings.jump };
    E.armed = null;
    if (!cancelPending()) toast('Demasiado cerca del cambio: se aplica en la siguiente sección');
    plan(); log('cola', { oi }); render();
  }
  function confirm() { if (E.armed != null) queueSection(E.armed); }
  function cancelQueue() { E.armed = null; if (E.queued) { E.queued = null; replan(); } render(); }
  function liveLoop() { if (!E.playing) return; E.loopOnce++; replan(); log('loop', { n: E.loopOnce }); render(); }
  function toggleInfinite() {
    if (!E.playing) { E.infinite = !E.infinite; render(); return; }
    if (E.infinite || (E.cur?.sec.infinite && !E.infiniteOff)) { E.infinite = false; E.infiniteOff = true; } else { E.infinite = true; E.infiniteOff = false; }
    replan(); log('infinito', { on: E.infinite }); render();
  }
  function stepSection(dir) {
    const s = song(); if (!s) return; const o = order(s);
    const base = E.armed ?? E.queued?.oi ?? E.cur?.oi ?? 0;
    const n = Math.max(0, Math.min(o.length - 1, base + dir));
    if (L().settings.confirmJumps && E.playing) { E.armed = n; render(); } else queueSection(n);
  }

  /* --- fin de canción y transiciones --- */
  function songEnded(s, B) {
    const tr = s.transition || { type: 'parar' };
    E.state[s.id] = 'completada'; log('fin', { song: s.name });
    padAtEnd(s);
    const next = nextPlayable(s);
    if ((tr.type === 'autolink') && next) return startDeck(next, B, 0, 'autolink');
    kill(E.deck.srcs, B + 0.02); E.deck.srcs = [];
    E.playing = false; E.paused = false; E.pausedAt = 0; E.queued = null; E.armed = null; E.loopOnce = 0; E.infinite = false;
    if (tr.type === 'seleccionar' && next) L().current = next.id;
    if (L().settings.autoNext && next) { L().current = next.id; setTimeout(() => play(0), 30); }
    render();
  }
  function nextPlayable(s) { const xs = L().songs, i = xs.indexOf(s); for (let k = i + 1; k < xs.length; k++) if (!xs[k].disabled) return xs[k]; return null; }
  /** Empieza otra canción en «at»: corte limpio, sobrepuesta o en fundido cruzado. */
  function startDeck(s, at, secs, kind) {
    if (!songReady(s)) { toast(`«${s.name}» no está preparada (tono/tempo): no se puede encadenar`); return false; }
    const old = E.deck;
    if (old && kind === 'crossfade') { const g = old.master.gain; g.setValueAtTime(1, at); for (let i = 1; i <= 16; i++) g.linearRampToValueAtTime(Math.cos((i / 16) * Math.PI / 2), at + (secs * i) / 16); kill(old.srcs, at + secs + 0.05); }
    else if (old && kind === 'live') { const g = old.master.gain; g.setValueAtTime(g.value, at); for (let i = 1; i <= 16; i++) g.linearRampToValueAtTime(Math.cos((i / 16) * Math.PI / 2), at + (secs * i) / 16); kill(old.srcs, at + secs + 0.05); }
    else if (old && kind !== 'overlap') kill(old.srcs, at + 0.02);
    if (old) E.oldDecks.push(old);
    dropPending(); clearClicks();
    const d = makeDeck(s); d.srcs = startSources(d, s, at, 0, false);
    if (kind === 'crossfade' || kind === 'live') { const g = d.master.gain; g.setValueAtTime(0, at); for (let i = 1; i <= 16; i++) g.linearRampToValueAtTime(Math.sin((i / 16) * Math.PI / 2), at + (secs * i) / 16); }
    E.deck = d; E.songId = s.id; L().current = s.id; E.playing = true; E.paused = false; E.queued = null; E.armed = null; E.loopOnce = 0; E.infinite = false; E.infiniteOff = false;
    const p = passOf(s, 0); E.cur = { ...p, ctxStart: at }; E.segs = [{ ctx: at, pos: 0 }]; E.countEnd = at; E.midiSent.clear();
    E.state[s.id] = 'sonando'; applyAutomationState(s, 0, at);
    if (kind === 'crossfade' || kind === 'live') { E.xfade = { until: at + secs }; setTimeout(() => { E.xfade = null; E.oldDecks = E.oldDecks.filter((x) => x !== old); }, (at + secs - ctx.currentTime) * 1000 + 100); }
    startPadWithSong(s);
    log('transicion', { kind, song: s.name }); plan(); render(); return true;
  }
  /** Crossfade en vivo a cualquier canción, con 2 s para cancelar. */
  function liveCrossfade(target) {
    if (!target) return; if (!E.playing) { L().current = target.id; render(); return; }
    clearTimeout(E.xfConfirm?.timer);
    E.xfConfirm = { song: target, at: Date.now() + 2000, timer: setTimeout(() => { const x = E.xfConfirm; E.xfConfirm = null; if (x) startDeck(x.song, ctx.currentTime + 0.05, L().settings.fadeSecs || 5, 'live'); }, 2000) };
    toast(`Crossfade a «${target.name}» en 2 s · Esc cancela`); render();
  }
  function cancelCrossfade() { if (!E.xfConfirm) return false; clearTimeout(E.xfConfirm.timer); E.xfConfirm = null; toast('Crossfade cancelado'); render(); return true; }
  // sobreponer / crossfade programados: arrancan «secs» antes del final
  function checkOverlap(s) {
    const tr = s.transition; if (!E.playing || E.xfade || !(tr?.type === 'overlap' || tr?.type === 'crossfade')) return;
    const o = order(s); if (E.cur.oi !== o.length - 1 || E.queued || E.loopOnce || E.infinite) return;
    const endAt = E.cur.ctxStart + (E.cur.end - E.cur.start), at = endAt - (tr.secs || 5);
    if (ctx.currentTime < at - 0.3 || E.overlapFor === s.id + '@' + Math.round(endAt)) return;
    E.overlapFor = s.id + '@' + Math.round(endAt);
    const next = nextPlayable(s); if (!next) return;
    if (tr.type === 'overlap') { E.deck.endsAt = endAt; startDeck(next, Math.max(ctx.currentTime + 0.02, at), tr.secs || 5, 'overlap'); }
    else startDeck(next, Math.max(ctx.currentTime + 0.02, at), tr.secs || 5, 'crossfade');
  }

  /* --- fade (F) y auto fade: baja la música; click y guía siguen --- */
  function fadeToggle() {
    if (!E.playing) return;
    const secs = L().settings.fadeSecs || 5, now = ctx.currentTime, d = E.deck, out = !E.fade?.out;
    BUSES.forEach(([id]) => { if (id === 'click' || id === 'guia') return; const g = d.gains[id].gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(out ? 0 : d.song.master ?? 1, now + secs); });
    E.fade = { out, until: now + secs }; E.state[d.song.id] = out ? 'fading' : 'sonando'; log(out ? 'fade-out' : 'fade-in'); render();
  }

  /* --- click del motor --- */
  function clickNode(t, accent, sub) {
    const st = L().settings, out = BN.click.in, lvl = sub ? 0.18 : accent && st.clickAccent ? 0.55 : 0.35;
    const g = ctx.createGain(); g.connect(out);
    let o;
    if (st.clickSound === 'digital') { o = ctx.createOscillator(); o.frequency.value = accent ? 1600 : sub ? 900 : 1100; o.connect(g); g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.035); }
    else if (st.clickSound === 'cowbell') { o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = accent ? 800 : 540; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 3; o.connect(bp); bp.connect(g); g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12); }
    else if (st.clickSound === 'rimshot') { o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(accent ? 520 : 420, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.02); o.connect(g); g.gain.setValueAtTime(lvl * 1.2, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05); }
    else { o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(accent ? 2100 : sub ? 1300 : 1700, t); o.frequency.exponentialRampToValueAtTime(accent ? 1400 : 900, t + 0.015); o.connect(g); g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.025); }
    o.start(t); o.stop(t + 0.14); E.clicks.push({ o, t });
  }
  /** Agenda el click hasta «until» sobre las pasadas conocidas (actual y siguiente). */
  function scheduleClicks(s, until) {
    const st = L().settings; if (!st.click) return;
    const now = ctx.currentTime, sub = Math.max(1, st.clickSub | 0), unit = spBeat(s) / sub, beats = s.sig || 4;
    E.clicks = E.clicks.filter((k) => k.t > now - 0.2);
    const last = E.clicks.length ? E.clicks[E.clicks.length - 1].t : now - 1;
    // cuenta previa
    if (E.countEnd > now) { for (let t = E.countStart; t < E.countEnd - 1e-4; t += unit) { if (t <= last + 1e-4 || t > until) continue; const k = Math.round((t - E.countStart) / unit); clickNode(t, k % (beats * sub) === 0, k % sub !== 0); } }
    const spans = [{ ctx0: E.cur.ctxStart, pos0: E.cur.start, to: E.pending ? E.pending.B : Infinity }];
    if (E.pending && !E.pending.end) spans.push({ ctx0: E.pending.B, pos0: E.pending.pass.start, to: Infinity });
    for (const sp of spans) {
      const from = Math.max(now, sp.ctx0, last + 1e-3, E.countEnd - 1e-4), to = Math.min(until, sp.to - 1e-4);
      if (to <= from) continue;
      let k = Math.ceil(((from - sp.ctx0) + sp.pos0) / unit - 1e-6);
      for (let t = sp.ctx0 + (k * unit - sp.pos0); t < to; k++, t = sp.ctx0 + (k * unit - sp.pos0)) { if (t <= last + 1e-4) continue; clickNode(t, k % (beats * sub) === 0, k % sub !== 0); }
    }
  }

  /* --- guía dinámica: un clip por sección, un compás antes --- */
  function guideBufferFor(sec) {
    const id = sec.guide || L().guideVoices?.[sec.name] || L().guideVoices?.[(sec.name || '').split(' ')[0]];
    return id && S.buffers[id] ? S.buffers[id].buffer : null;
  }
  function scheduleGuide(s, sec, B, room) {
    const st = L().settings; if (!st.guideCues) return [];
    const lead = st.lead * spBar(s), at = B - lead, buf = guideBufferFor(sec), now = ctx.currentTime;
    const dur = buf ? buf.duration : 0.3;
    // si el clip no cabe antes del cambio, no suena: la música nunca espera a la guía
    if (at < now + 0.01 || dur > room || dur > lead + 0.05) return [];
    const nodes = [];
    if (buf) { const src = ctx.createBufferSource(); src.buffer = buf; src.connect(BN.guia.in); src.start(at); nodes.push(src); }
    else [0, 0.14].forEach((dt, k) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = k ? 1320 : 880; g.gain.setValueAtTime(0.35, at + dt); g.gain.exponentialRampToValueAtTime(0.001, at + dt + 0.12); o.connect(g); g.connect(BN.guia.in); o.start(at + dt); o.stop(at + dt + 0.14); nodes.push(o); });
    nodes.startAt = at; E.guides.push(...nodes);
    return nodes;
  }

  /* --- automatizaciones: por compás, instantáneas o graduales; estado resultante al saltar --- */
  const autoTargets = () => [['bus:click', 'Click'], ['bus:guia', 'Guía'], ['bus:pad', 'Pad'], ['bus:musica', 'Música'], ['bus:voces', 'Voces'], ['bus:fx', 'FX'], ['bus:ambiente', 'Ambiente'], ['bus:aux', 'Aux']];
  const dbg = (db) => Math.pow(10, db / 20);
  const pts = (s) => s.automations.filter((a) => a.active !== false).slice().sort((a, b) => a.bar - b.bar);
  const targetOf = (x) => (x.mute ? 0 : x.vol == null ? null : dbg(x.vol));
  /** Valor de cada bus en el compás «bar» (fraccionario), con las graduales a medio camino. */
  function stateAt(s, bar) {
    const st = {}; BUSES.forEach(([id]) => { st[id] = 1; });
    pts(s).forEach((a) => { if (a.bar > bar + 1e-9) return; a.actions.forEach((x) => { const id = x.target.replace('bus:', ''), tv = targetOf(x); if (!(id in st) || tv == null) return;
      const len = a.mode === 'gradual' ? Math.max(1, a.bars || 4) : 0;
      st[id] = len && bar < a.bar + len ? st[id] + (tv - st[id]) * ((bar - a.bar) / len) : tv; }); });
    return st;
  }
  function applyAutomationState(s, pos, at) { scheduleAutomations(s, { start: pos, end: E.cur ? E.cur.end : pos }, at, false); }
  /** Agenda las automatizaciones de una pasada que empieza en B. Si no es continua, fija antes el estado resultante. */
  function scheduleAutomations(s, pass, B, contiguous) {
    const out = [], bar0 = pass.start / spBar(s) + 1, bar1 = pass.end / spBar(s) + 1, sb = spBar(s);
    if (!contiguous) { const st = stateAt(s, bar0); BUSES.forEach(([id]) => { const g = BN[id].auto.gain; g.cancelScheduledValues(Math.max(ctx.currentTime, B - 0.001)); g.setValueAtTime(st[id], Math.max(ctx.currentTime, B)); }); }
    pts(s).forEach((a) => {
      const len = a.mode === 'gradual' ? Math.max(1, a.bars || 4) : 0;
      a.actions.forEach((x) => { const n = BN[x.target.replace('bus:', '')], tv = targetOf(x); if (!n || tv == null) return;
        if (len && a.bar < bar0 - 1e-9 && a.bar + len > bar0 + 1e-9) { n.auto.gain.linearRampToValueAtTime(tv, B + (a.bar + len - bar0) * sb); out.push(a.id); return; } // rampa en curso
        if (a.bar < bar0 - 1e-9 || a.bar >= bar1 - 1e-9) return;
        const t = B + (a.bar - bar0) * sb;
        if (len) { n.auto.gain.setValueAtTime(stateAt(s, a.bar - 1e-6)[x.target.replace('bus:', '')], t); n.auto.gain.linearRampToValueAtTime(tv, t + len * sb); } else n.auto.gain.setValueAtTime(tv, t);
        out.push(a.id); });
    });
    return out;
  }

  /* --- cues MIDI de salida --- */
  let midiAccess = null;
  async function midiOuts(interactive) {
    if (midiAccess) return midiAccess;
    if (!navigator.requestMIDIAccess) { if (interactive) toast('Este navegador no tiene MIDI'); return null; }
    try { midiAccess = window.SonoraMIDI?.access?.() || await navigator.requestMIDIAccess({ sysex: false }); } catch (e) { if (interactive) toast('MIDI bloqueado: ' + e.message); }
    return midiAccess;
  }
  function sendMidiAt(cue, t) {
    const st = L().settings; if (st.midiMute) return;
    const bus = st.midiBuses[cue.bus | 0]; if (!bus?.out || !midiAccess) return;
    const out = midiAccess.outputs.get(bus.out); if (!out) { if (!E.midiWarned) { E.midiWarned = true; toast(`MIDI: no está conectado «${bus.name}»`); } return; }
    const ch = ((cue.ch || bus.ch || 1) - 1) & 15, ts = ctx.getOutputTimestamp(), perf = (ts.performanceTime || performance.now()) + (t - ts.contextTime) * 1000 - (bus.comp || 0);
    const v = Math.max(0, Math.min(127, cue.value | 0));
    try {
      if (cue.type === 'cc') out.send([0xb0 | ch, v, Math.max(0, Math.min(127, cue.vel ?? 127))], perf);
      else if (cue.type === 'pc') out.send([0xc0 | ch, v], perf);
      else { out.send([0x90 | ch, v, Math.max(1, Math.min(127, cue.vel ?? 100))], perf); out.send([0x80 | ch, v, 0], perf + 80); }
      log('midi', { bus: bus.name, type: cue.type, v });
    } catch (e) { /* dispositivo desconectado */ }
  }
  function scheduleMidi(s, until) {
    if (!s.midi.length || !midiAccess) return;
    const P = E.pending && !E.pending.end ? E.pending : null;
    const spans = [{ pass: E.cur, ctx0: E.cur.ctxStart, to: E.pending ? E.pending.B : Infinity, repeat: !!E.cur.repeat, leaving: !!E.pending && !(P && P.next.oi === E.cur.oi) }];
    if (P) spans.push({ pass: P.pass, ctx0: P.B, to: Infinity, repeat: P.next.oi === E.cur.oi, leaving: false, ahead: true });
    for (const sp of spans) {
      const bar0 = sp.pass.start / spBar(s) + 1, bar1 = sp.pass.end / spBar(s) + 1;
      s.midi.forEach((c) => {
        const bar = c.bar + ((c.beat || 1) - 1) / (s.sig || 4); if (bar < bar0 - 1e-6 || bar >= bar1 - 1e-6) return;
        const t = sp.ctx0 + (bar - bar0) * spBar(s); if (t < ctx.currentTime - 0.01 || t > until || t >= sp.to) return;
        const key = `${c.id}@${Math.round(sp.ctx0 * 1000)}`; if (E.midiSent.has(key)) return;
        if (c.trigger === 'una_vez' && E.midiSent.has(c.id)) return;
        if (c.trigger === 'al_entrar' && sp.repeat) return;
        if (c.trigger === 'al_salir' && (sp.ahead || !sp.leaving)) return;
        E.midiSent.add(key); E.midiSent.add(c.id); sendMidiAt(c, t);
      });
    }
  }

  /* --- pads por canción --- */
  const KP = () => window.SonoraKeyPads;
  const songKey = (s) => KP()?.keyOf(s.key);
  function startPadWithSong(s) { const m = s.pad?.mode; if (!KP() || !(m === 'con_cancion' || m === 'solo_intro')) return; const k = songKey(s); if (k != null) KP().play(k, { toggle: false }); }
  function padForSection(s, oi) {
    if (!KP()) return; const m = s.pad?.mode, last = order(s).length - 1;
    if (m === 'solo_intro' && oi > 0 && KP().state.voice) KP().stop();
    if (m === 'solo_outro' && oi === last) { const k = songKey(s); if (k != null) KP().play(k, { toggle: false }); }
  }
  function padAtEnd(s) { if (!KP() || !KP().state.voice) return; const m = s.pad?.mode, next = nextPlayable(s); if (m === 'mantener' || next?.pad?.mode === 'mantener') return; if (m === 'con_cancion' || m === 'solo_outro' || m === 'solo_intro') KP().stop(); }
  function padToggle() { if (!KP()) return; if (KP().state.voice) KP().stop(); else { const s = playingSong() || song(); const k = s ? songKey(s) : null; KP().play(k ?? KP().state.lastKey ?? 0, { toggle: false }); } }

  /* --- el planificador: lo despierta un Worker (no lo frenan las pestañas de fondo) --- */
  function tick() {
    if (!E.playing || !E.deck) return;
    const s = E.deck.song, now = ctx.currentTime;
    if (E.pending && now >= E.pending.B - 0.002) commit();
    if (!E.playing) return;
    if (!E.pending) plan();
    checkOverlap(s);
    scheduleClicks(s, now + 3);
    scheduleMidi(s, now + 0.3);
  }
  let ticker = null;
  try { ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),20)'], { type: 'text/javascript' }))); ticker.onmessage = tick; } catch (e) { setInterval(tick, 20); }

  /* --- PANIC (compartido con Función): rampa de 8 ms --- */
  function panicNow() {
    const now = ctx.currentTime;
    [E.deck, ...E.oldDecks].filter(Boolean).forEach((d) => { d.master.gain.cancelScheduledValues(now); d.master.gain.setValueAtTime(d.master.gain.value, now); d.master.gain.linearRampToValueAtTime(0, now + 0.008); kill(d.srcs, now + 0.012); d.srcs = []; });
    dropPending(); clearClicks(); E.oldDecks = [];
    E.playing = false; E.paused = false; E.pausedAt = 0; E.queued = null; E.armed = null; E.loopOnce = 0; E.infinite = false; E.fade = null;
    KP()?.state.voice && KP().stop();
    log('panic'); render();
  }
  function panicButton() {
    const t = Date.now();
    if (t - E.panicArm < 1500) { E.panicArm = 0; if (window.SonoraProduction?.silenceAll) SonoraProduction.silenceAll(); else panicNow(); toast('PÁNICO: todo en silencio'); return; }
    E.panicArm = t; toast('PÁNICO: pulsa otra vez para cortar todo'); render();
  }

  /* ---------------- tono y tempo: pre-render ---------------- */
  let renderInfo = null;
  async function serverRender() {
    if (renderInfo !== null) return renderInfo;
    try { const C = window.SonoraCollab; if (!C?.online?.()) return (renderInfo = false); renderInfo = await C.api('/api/live/render-info'); } catch (e) { renderInfo = false; }
    return renderInfo;
  }
  async function renderTrack(s, t, onP) {
    const src = S.buffers[t.bufferId]?.buffer; if (!src) return;
    const semis = t.afinable ? s.arrangement.semis : 0, ratio = isControl(t) ? 1 : tempoRatio(s), key = renderKey(s, t);
    let out = null;
    const info = await serverRender();
    if (info?.engine) {
      try {
        const r = await fetch(`/api/live/render?semis=${semis}&tempo=${ratio}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', Authorization: 'Bearer ' + window.SonoraCollab.token() }, body: Engine.encodeWav(src, 24) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
        out = await ctx.decodeAudioData(await r.arrayBuffer());
      } catch (e) { toast('Render en el servidor falló, uso el motor del navegador: ' + e.message); }
    }
    if (!out) out = await SonoraDSP.pitchTempo(src, semis, ratio, onP, { formants: t.bus === 'voces' });
    const id = SN.addBuffer(`Live · ${t.name} (${semis > 0 ? '+' : ''}${semis} st, ${Math.round(effBpm(s))} BPM)`, out, 'Live', true);
    s.renders[t.id] = id; s.renders[t.id + ':k'] = key;
  }
  async function prepare(s) {
    const todo = s.tracks.filter((t) => S.buffers[t.bufferId] && needsRender(s, t) && !trackBuffer(s, t));
    if (!todo.length) { toast(`«${s.name}» lista`); return; }
    E.state[s.id] = 'cargando'; E.renderMsg = { song: s.id, i: 0, n: todo.length }; render();
    for (let i = 0; i < todo.length; i++) { E.renderMsg = { song: s.id, i, n: todo.length, name: todo[i].name }; render(); await renderTrack(s, todo[i]); }
    E.renderMsg = null; E.state[s.id] = 'lista'; toast(`«${s.name}» preparada: ${todo.length} pista(s) a ${s.arrangement.semis > 0 ? '+' : ''}${s.arrangement.semis} st y ${Math.round(effBpm(s))} BPM`); render();
  }
  async function prepareAll() { for (const s of L().songs) if (!songReady(s)) await prepare(s); }

  /* ---------------- canciones ---------------- */
  function addSong({ name, bpm = 100, sig = 4, key = '', tracks = [], sections = null }) {
    const s = migrate({ id: SN.nid('song'), name, bpm, sig, key, tracks: tracks.map((t) => ({ id: SN.nid('lt'), vol: 1, mute: false, solo: false, pan: 0, ...t })), sections: sections || [{ id: SN.nid('sec'), name: 'Intro', bar: 1, color: colorFor('Intro') }] });
    SN.commit(); L().songs.push(s); L().current = s.id; render(); toast(`«${name}» agregada al setlist`);
    return s;
  }
  async function addFromFiles(files) {
    const ids = await SN.importFiles(files); if (!ids.length) return;
    const tracks = ids.map((id) => ({ name: S.buffers[id].name, bufferId: id }));
    let bpm = 100;
    try { const a = await SonoraDSP.analyze(S.buffers[ids.find((id) => !/click|gu[ií]a/i.test(S.buffers[id].name)) || ids[0]].buffer); if (a.bpm) bpm = Math.round(a.bpm); } catch (e) { /* */ }
    const s = addSong({ name: S.buffers[ids[0]].name.replace(/[-_ ]*(click|guia|mix|full|seq).*$/i, '') || 'Canción', bpm, tracks });
    const bad = checkStems(s); if (bad.length) toast('Atención: ' + bad[0]);
  }
  async function addFromArrangement() {
    toast('Renderizando el arreglo por categorías…');
    const tracks = [];
    for (const r of SN.ROLES) {
      if (!S.tracks.some((t) => (t.role || 'score') === r.id && t.clips.length)) continue;
      const buf = await SN.renderOffline(null, r.id); if (!buf) continue;
      tracks.push({ name: r.name.split(' · ')[0], bufferId: SN.addBuffer(`Live · ${r.name}`, buf, 'Live', true), bus: r.id === 'voz' ? 'voces' : r.id === 'sfx' || r.id === 'foley' ? 'fx' : r.id === 'amb' || r.id === 'walla' ? 'ambiente' : 'musica' });
    }
    if (!tracks.length) return toast('El arreglo está vacío');
    addSong({ name: S.production?.title || 'Arreglo', bpm: S.bpm, sig: S.sig, tracks });
  }
  /** Stems alineados: misma duración (±20 ms) y que exista el audio. */
  function checkStems(s) {
    const out = [], durs = s.tracks.map((t) => S.buffers[t.bufferId]?.buffer.duration).filter((x) => x != null);
    s.tracks.forEach((t) => { if (!S.buffers[t.bufferId]) out.push(`falta el audio de «${t.name}»`); });
    if (durs.length > 1 && Math.max(...durs) - Math.min(...durs) > 0.02) out.push(`los stems no duran lo mismo (${Math.min(...durs).toFixed(2)}–${Math.max(...durs).toFixed(2)} s): revisa que empiecen y terminen juntos`);
    return out;
  }
  function addSectionHere(name) {
    const s = song(); if (!s || locked()) return;
    const bar = Math.max(1, Math.round(position() / spBar(s)) + 1);
    SN.commit();
    const ex = s.sections.find((x) => x.bar === bar);
    if (ex) { ex.name = name; ex.color = colorFor(name); } else s.sections.push({ id: SN.nid('sec'), name, bar, color: colorFor(name), notes: '', infinite: false });
    s.sections.sort((a, b) => a.bar - b.bar); render();
  }
  function nextSong(dir = 1) {
    const xs = L().songs; if (!xs.length) return;
    const i = xs.findIndex((s) => s.id === L().current);
    L().current = xs[(i + dir + xs.length) % xs.length].id; render(); // seleccionar nunca interrumpe lo que suena
  }
  const playingSong = () => (E.playing || E.paused ? songById(E.songId) : null);
  const locked = () => L().settings.stageLock && E.playing && !E.unlocked;
  function unlock() { if (!locked()) return; if (window.confirm('¿Desbloquear la edición mientras suena la canción?')) { E.unlocked = true; render(); setTimeout(() => { E.unlocked = false; render(); }, 60000); } }

  /* ---------------- voces guía ---------------- */
  async function recordGuide(name, btn) {
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast('No se pudo acceder al micrófono'); }
    const rec = new MediaRecorder(stream), chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); try { const b = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer()); SN.commit(); L().guideVoices[name] = SN.addBuffer(`Guía · ${name}`, Engine.normalize(b, 0.9), 'Guía', true); render(); toast(`Voz guía «${name}» grabada`); } catch (er) { toast('No se pudo guardar la voz'); } };
    rec.start(); btn.textContent = '■ 1.5 s'; btn.classList.add('on'); setTimeout(() => rec.stop(), 1500);
  }
  function playGuideVoice(name) { const sec = { name }; const b = guideBufferFor(sec); ctx.resume(); if (b) { const src = ctx.createBufferSource(); src.buffer = b; src.connect(BN.guia.in); src.start(); } }

  /* ---------------- Check Show ---------------- */
  function memMB(s) { let bytes = 0; s.tracks.forEach((t) => { const b = trackBuffer(s, t) || S.buffers[t.bufferId]?.buffer; if (b) bytes += b.length * b.numberOfChannels * 4; }); return bytes / 1048576; }
  async function checkShow() {
    await midiOuts(false);
    const st = L().settings, rows = [];
    let total = 0;
    L().songs.forEach((s, i) => {
      const issues = checkStems(s), warn = [];
      if (!songReady(s)) issues.push('tono/tempo sin preparar');
      if (!s.key && s.pad.mode !== 'manual') warn.push('pad por canción sin tonalidad');
      const noGuide = sorted(s).filter((x) => !guideBufferFor(x)).map((x) => x.name); if (st.guideCues && noGuide.length) warn.push('guía con tonos (sin voz grabada) en: ' + [...new Set(noGuide)].join(', '));
      if (s.midi.length && !s.midi.every((c) => st.midiBuses[c.bus | 0]?.out)) warn.push('cues MIDI en un bus sin salida asignada');
      const mb = memMB(s); total += mb;
      rows.push({ n: i + 1, name: s.name, estado: issues.length ? 'error' : warn.length ? 'aviso' : 'ok', issues, warn, mb });
    });
    const outs = midiAccess ? [...midiAccess.outputs.values()].map((o) => o.name) : [];
    const midiBusRows = st.midiBuses.filter((b) => b.out).map((b) => ({ name: b.name, ok: !!midiAccess?.outputs.get(b.out) }));
    const ram = navigator.deviceMemory ? navigator.deviceMemory * 1024 : null;
    const body = el('div', { class: 'cs-box' },
      el('p', {}, el('b', {}, rows.every((r) => r.estado === 'ok') ? '✓ Todo listo para la función' : rows.some((r) => r.estado === 'error') ? '✗ Hay problemas que corregir' : '⚠ Listo, con avisos')),
      el('table', { class: 'cs-table' }, el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, 'Canción'), el('th', {}, 'Estado'), el('th', {}, 'Memoria'), el('th', {}, 'Detalle'))),
        el('tbody', {}, rows.map((r) => el('tr', { class: 'cs-' + r.estado }, el('td', {}, r.n), el('td', {}, r.name), el('td', {}, r.estado === 'ok' ? '✓' : r.estado === 'aviso' ? '⚠' : '✗'), el('td', {}, r.mb.toFixed(0) + ' MB'), el('td', {}, [...r.issues, ...r.warn].join(' · ') || '—'))))),
      el('p', {}, `Memoria de audio del setlist: ≈ ${total.toFixed(0)} MB${ram ? ` · el navegador reporta ≈ ${(ram / 1024).toFixed(0)} GB de RAM` : ''}. Cada minuto de stem estéreo ocupa ≈ 23 MB.`),
      el('p', {}, `Salida: ${st.split ? 'dividida (monitor ' + (st.swap ? 'R' : 'L') + ' · sala ' + (st.swap ? 'L' : 'R') + ')' : 'estéreo'} · dispositivo: ${ctx.sinkId ? 'elegido' : 'predeterminado del sistema'}.`),
      el('p', {}, `MIDI: ${midiAccess ? outs.length + ' salida(s): ' + (outs.join(', ') || '—') : 'sin activar'}${midiBusRows.length ? ' · buses: ' + midiBusRows.map((b) => (b.ok ? '✓ ' : '✗ ') + b.name).join(', ') : ''}.`),
      el('p', { class: 'hint' }, 'Antes de empezar: deja esta pestaña visible, sin otras apps pesadas abiertas, y prueba la salida con «🎧 Salida».'));
    modal('Check Show', body, true);
    return rows;
  }
  function modal(title, body, wide) {
    const m = el('div', { class: 'modal' }, el('div', { class: 'modal-card' + (wide ? ' wide' : '') }, el('header', { class: 'modal-head' }, el('h2', {}, title), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), body));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); }); m.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.append(m); return m;
  }

  /* ---------------- interfaz ---------------- */
  const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  const songDur = (s) => { let t = 0; order(s).forEach((x) => { t += secEnd(s, x) - secStart(s, x); }); return t || songLen(s); };
  function songState(s) {
    if (s.disabled) return 'deshabilitada';
    if (checkStems(s).some((x) => /falta/.test(x)) || !s.tracks.length) return s.tracks.length ? 'error' : 'vacia';
    if (E.renderMsg?.song === s.id) return 'cargando';
    if (E.songId === s.id && E.playing) return E.fade?.out ? 'fading' : 'sonando';
    if (E.songId === s.id && E.paused) return 'pausa';
    if (!songReady(s)) return 'sin preparar';
    return E.state[s.id] === 'completada' ? 'completada' : 'lista';
  }
  const STATE_LABEL = { vacia: 'vacía', error: 'error', cargando: 'preparando…', sonando: '▶ sonando', fading: 'fade', pausa: '❚❚ pausa', 'sin preparar': 'sin preparar', completada: '✓ hecha', lista: 'lista', deshabilitada: 'deshabilitada' };
  function panelSetlist() {
    const box = el('div', { class: 'setlist' }), lk = locked();
    let drag = null;
    L().songs.forEach((s, i) => {
      const stt = songState(s);
      const item = el('div', { class: 'song-item' + (song()?.id === s.id ? ' on' : '') + (E.songId === s.id && (E.playing || E.paused) ? ' playing' : '') + ' st-' + stt.replace(' ', '-'), draggable: lk ? null : 'true', onclick: () => { L().current = s.id; render(); } },
        el('span', { class: 'mono' }, String(i + 1).padStart(2, '0')),
        el('div', {}, el('b', {}, s.name), el('small', {}, `${Math.round(effBpm(s))} BPM${s.arrangement.tempoDelta ? '*' : ''}${s.key ? ' · ' + s.key : ''}${s.arrangement.semis ? ` (${s.arrangement.semis > 0 ? '+' : ''}${s.arrangement.semis})` : ''} · ${fmt(songDur(s))}`)),
        el('span', { class: 'song-state' }, STATE_LABEL[stt] || stt),
        lk ? null : el('button', { class: 'icon-btn ghost', title: 'Quitar del setlist', onclick: (e) => { e.stopPropagation(); if (E.songId === s.id && E.playing) return toast('Está sonando'); SN.commit(); L().songs = L().songs.filter((x) => x !== s); render(); } }, '✕'));
      item.ondragstart = () => { drag = i; }; item.ondragover = (e) => { e.preventDefault(); }; item.ondrop = (e) => { e.preventDefault(); if (drag == null || drag === i) return; SN.commit(); const [x] = L().songs.splice(drag, 1); L().songs.splice(i, 0, x); render(); };
      box.append(item);
    });
    if (!L().songs.length) box.append(el('div', { class: 'empty-small' }, 'El setlist está vacío. Agrega canciones con stems, desde Separar o desde el Arreglo.'));
    const total = L().songs.reduce((a, s) => a + songDur(s), 0);
    box.append(el('div', { class: 'setlist-foot' }, el('span', { class: 'dim' }, `${L().songs.length} canciones · ${fmt(total)}`), lk ? null : addSongMenu()));
    return box;
  }
  function addSongMenu() {
    const files = el('input', { type: 'file', accept: 'audio/wav,audio/x-wav,audio/flac,audio/*', multiple: true, hidden: true, onchange: (e) => addFromFiles(e.target.files) });
    const s = el('select', { class: 'add-song' }, el('option', { value: '' }, '+ Agregar canción…'),
      el('option', { value: 'files' }, 'Desde archivos (stems WAV/FLAC, una pista por archivo)'), el('option', { value: 'stems' }, 'Separar una canción…'), el('option', { value: 'arr' }, 'Desde el Arreglo actual'));
    s.onchange = () => { const v = s.value; s.value = ''; if (v === 'files') files.click(); if (v === 'stems') SN.setView('stems'); if (v === 'arr') addFromArrangement(); };
    return el('div', { class: 'add-song-row' }, s, files);
  }
  let outRefresh = null;
  function openOutput() {
    document.querySelector('#live-out-modal')?.remove();
    const body = el('div', { class: 'modal-body' });
    const m = el('div', { class: 'modal', id: 'live-out-modal' }, el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Salida, click y guía'), el('button', { class: 'icon-btn', onclick: () => { outRefresh = null; m.remove(); } }, '✕')), body));
    m.addEventListener('click', (e) => { if (e.target === m) { outRefresh = null; m.remove(); } });
    m.addEventListener('keydown', (e) => e.stopPropagation());
    outRefresh = () => { body.innerHTML = ''; body.append(panelOutput()); };
    outRefresh(); document.body.append(m);
  }
  function outSummary() { const st = L().settings; return [st.split ? 'Dividida L/R' : 'Estéreo', st.click ? 'Click' : null, st.guideCues ? 'Guía' : null].filter(Boolean).join(' · '); }
  function keySelect(s) {
    const ks = KP()?.KEYS || ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const sel = el('select', { class: 'song-key', title: 'Tonalidad original de la canción (los pads la siguen)', disabled: locked() }, el('option', { value: '' }, 'Tonalidad —'),
      ks.map((k) => el('option', { value: k, selected: s.key === k }, k)), ks.map((k) => el('option', { value: k + 'm', selected: s.key === k + 'm' }, k + 'm')));
    if (s.key && ![...sel.options].some((o) => o.value === s.key)) sel.append(el('option', { value: s.key, selected: true }, s.key));
    sel.onchange = () => { SN.commit(); s.key = sel.value; render(); };
    return sel;
  }
  function transportBar(s) {
    const st = L().settings, pl = playingSong(), lk = locked();
    const big = (cls, label, sub, on, fn, title) => el('button', { class: 'tp-btn ' + cls + (on ? ' on' : ''), onclick: fn, title }, el('b', {}, label), sub ? el('span', {}, sub) : null);
    return el('div', { class: 'live-transport' },
      big('play', E.playing ? '❚❚' : '▶', 'Espacio', E.playing, toggle, 'Reproducir / pausar'),
      big('', '■', 'Stop', false, stop, 'Detener y volver al inicio'),
      big('', '⏮', '', false, () => { if (E.playing) { const o = order(pl || s); queueSection(0, 'beat'); void o; } else { E.pausedAt = 0; render(); } }, 'Al inicio'),
      big('', 'FADE', 'F', E.fade?.out, fadeToggle, `Baja la música en ${st.fadeSecs} s; click y guía siguen`),
      big('', E.loopOnce ? `LOOP ×${E.loopOnce}` : 'LOOP', 'L', E.loopOnce > 0, liveLoop, 'Repite la sección actual una vez más'),
      big('', '∞', 'I', E.infinite || (E.cur?.sec?.infinite && !E.infiniteOff), toggleInfinite, 'Repite la sección hasta desactivarlo'),
      big('', 'PAD', 'P', !!KP()?.state.voice, padToggle, 'Pad de tonalidad on/off'),
      E.armed != null ? big('confirm', '✓', 'Return', true, confirm, 'Confirmar el salto') : null,
      (E.armed != null || E.queued) ? big('', '✕', 'Esc', false, cancelQueue, 'Cancelar el salto') : null,
      el('span', { class: 'grow' }),
      el('div', { class: 'tp-info' },
        el('b', {}, pl ? pl.name : s?.name || '—'), el('span', { class: 'mono live-time' }, pl || s ? `${fmt(position())} / ${fmt(songDur(pl || s))}` : ''),
        el('span', { class: 'mono live-barnum' }, pl && E.playing ? `Compás ${Math.floor(position() / spBar(pl)) + 1}` : '')),
      metronome(),
      lk ? el('button', { class: 'btn small lockb', title: 'Stage Lock: la edición está bloqueada mientras suena', onclick: unlock }, '🔒') : null,
      el('button', { class: 'btn small danger panic' + (Date.now() - E.panicArm < 1500 ? ' armed' : ''), title: 'PÁNICO: dos pulsaciones cortan todo (Live, Función y pads)', onclick: panicButton }, 'PÁNICO'));
  }
  function metronome() { const n = playingSong()?.sig || 4; return el('div', { class: 'metro', title: 'Metrónomo visual' }, Array.from({ length: n }, (_, i) => el('i', { 'data-b': i, class: i === 0 ? 'one' : '' }))); }
  function sectionsBar(s, bigMode) {
    const o = order(s), pl = E.songId === s.id && (E.playing || E.paused);
    const grid = el('div', { class: 'sections' + (bigMode ? ' big' : '') });
    o.forEach((x, i) => {
      const cur = pl && E.cur?.oi === i, q = E.queued?.oi === i, a = E.armed === i;
      grid.append(el('button', { class: 'section-btn' + (cur && E.playing ? ' current' : '') + (q ? ' queued' : '') + (a ? ' armed' : '') + (pl && E.cur && i < E.cur.oi ? ' done' : '') + (x.infinite ? ' inf' : ''), style: `--sc:${x.color}`, 'data-oi': i,
        onclick: () => arm(i), ondblclick: () => queueSection(i), title: `Compás ${x.bar}${x.notes ? '\n' + x.notes : ''}\nClic: poner en cola · Doble clic o Return: confirmar` },
      el('span', { class: 'sn' }, i + 1 <= 12 ? String(i + 1) : ''), el('b', {}, x.name), el('small', {}, q ? 'EN COLA' : a ? 'Return para confirmar' : `c. ${x.bar} · ${fmt(secEnd(s, x) - secStart(s, x))}`), el('i', { class: 'sp' })));
    });
    return grid;
  }
  function panelSong() {
    const s = song(); const box = el('div', { class: 'live-song' });
    if (!s) { box.append(el('div', { class: 'empty-small' }, 'Elige o agrega una canción.')); return box; }
    const lk = locked(), st = L().settings;
    const name = el('input', { class: 'song-name', value: s.name, disabled: lk }); name.addEventListener('keydown', (e) => e.stopPropagation()); name.onchange = () => { SN.commit(); s.name = name.value; render(); };
    const bpm = el('input', { type: 'number', min: 20, max: 300, step: 0.01, value: s.bpm, disabled: lk, title: 'BPM original (admite decimales)' }); bpm.onchange = () => { SN.commit(); s.bpm = +bpm.value; render(); };
    const semis = el('select', { disabled: lk, title: 'Transponer (±6 semitonos cubre las 12 tonalidades)' }, Array.from({ length: 13 }, (_, i) => i - 6).map((v) => el('option', { value: v, selected: s.arrangement.semis === v }, (v > 0 ? '+' : '') + v + ' st')));
    semis.onchange = () => { SN.commit(); s.arrangement.semis = +semis.value; render(); };
    const td = el('input', { type: 'number', min: -20, max: 20, step: 0.5, value: s.arrangement.tempoDelta, disabled: lk, title: 'Cambio de tempo (±20 BPM)', style: 'width:64px' }); td.onchange = () => { SN.commit(); s.arrangement.tempoDelta = Math.max(-20, Math.min(20, +td.value)); render(); };
    const ready = songReady(s);
    const tr = el('select', { disabled: lk, title: 'Qué pasa al terminar esta canción' }, TRANSITIONS.map(([v, n]) => el('option', { value: v, selected: s.transition.type === v }, n)));
    tr.onchange = () => { SN.commit(); s.transition.type = tr.value; render(); };
    const trs = el('input', { type: 'number', min: 1, max: 20, step: 0.5, value: s.transition.secs, disabled: lk, style: 'width:56px', title: 'Segundos de la transición' }); trs.onchange = () => { SN.commit(); s.transition.secs = +trs.value; };
    const master = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: s.master, title: 'Master de esta canción' }); master.oninput = () => { s.master = +master.value; if (E.deck?.song === s) BUSES.forEach(([id]) => E.deck.gains[id].gain.setTargetAtTime(s.master, ctx.currentTime, 0.02)); };
    box.append(
      el('div', { class: 'live-meta' }, name,
        el('div', { class: 'live-meta-row' },
          el('label', {}, 'BPM ', bpm), keySelect(s),
          el('label', { title: 'Tono y tempo se pre-renderizan antes de la función' }, 'Tono ', semis), el('label', {}, 'Tempo ', td, ' BPM'),
          (s.arrangement.semis || s.arrangement.tempoDelta) ? (ready ? el('span', { class: 'chip ok' }, `✓ preparada · ${Math.round(effBpm(s) * 100) / 100} BPM`) : el('button', { class: 'btn small primary', disabled: !!E.renderMsg, onclick: () => prepare(s) }, E.renderMsg?.song === s.id ? `Preparando ${E.renderMsg.i + 1}/${E.renderMsg.n}…` : '⚙ Preparar')) : null,
          el('label', { class: 'mstr' }, 'Master ', master)),
        el('div', { class: 'live-meta-row' },
          el('label', {}, 'Al terminar ', tr), ['overlap', 'crossfade'].includes(s.transition.type) ? el('label', {}, trs, ' s') : null,
          el('label', {}, 'Saltos ', (() => { const q = el('select', { title: 'Cuándo ocurre un salto confirmado' }, [['section', 'Al final de la sección'], ['bar', 'Próximo compás'], ['beat', 'Próximo tiempo']].map(([v, n]) => el('option', { value: v, selected: st.jump === v }, n))); q.onchange = () => { st.jump = q.value; }; return q; })()),
          el('label', { class: 'check', title: 'Clic en una sección la pone EN COLA; Return la confirma' }, (() => { const c = el('input', { type: 'checkbox', checked: st.confirmJumps }); c.onchange = () => { st.confirmJumps = c.checked; }; return c; })(), 'Confirmar saltos'))));
    box.append(sectionsBar(s));
    const tl = el('canvas', { class: 'live-timeline' });
    tl.onclick = (e) => { if (E.playing) return; const r = tl.getBoundingClientRect(); E.pausedAt = Math.max(0, ((e.clientX - r.left) / r.width) * songLen(s)); render(); };
    box.append(tl); requestAnimationFrame(() => drawTimeline(tl, s));
    if (!lk) {
      const nameSel = el('select', {}, SECTION_NAMES.map((n) => el('option', {}, n)));
      box.append(el('div', { class: 'gen-actions wrap sec-tools' }, el('span', { class: 'mini' }, 'Mapa'), nameSel, el('button', { class: 'btn small', onclick: () => addSectionHere(nameSel.value) }, '+ Marcar aquí'),
        el('button', { class: 'btn small ghost', onclick: () => editSections(s) }, '✎ Mapa y arreglo'), arrangementMenu(s),
        el('button', { class: 'btn small ghost', onclick: () => editNotes(s) }, s.notes ? '📝 Notas ✓' : '📝 Notas')));
    }
    return box;
  }
  function arrangementMenu(s) {
    const sel = el('select', { title: 'Arreglos guardados con nombre (tono, tempo, orden y mezcla)' }, el('option', { value: '' }, `Arreglo: ${s.arrangement.name || 'Original'}`),
      s.arrangements.map((a, i) => el('option', { value: 'l' + i }, '↺ ' + a.name)), el('option', { value: 'save' }, '💾 Guardar el arreglo actual como…'), el('option', { value: 'orig' }, '↺ Volver al original'));
    sel.onchange = () => {
      const v = sel.value; sel.value = '';
      if (v === 'save') { const n = prompt('Nombre del arreglo:', s.arrangement.name === 'Original' ? 'Versión corta' : s.arrangement.name); if (!n) return; SN.commit(); const snap = { name: n, order: s.arrangement.order ? [...s.arrangement.order] : null, semis: s.arrangement.semis, tempoDelta: s.arrangement.tempoDelta, mix: { master: s.master, tracks: Object.fromEntries(s.tracks.map((t) => [t.id, { vol: t.vol, mute: t.mute, pan: t.pan }])) } }; s.arrangements = s.arrangements.filter((a) => a.name !== n).concat([snap]); s.arrangement.name = n; toast(`Arreglo «${n}» guardado`); render(); }
      if (v === 'orig') { SN.commit(); s.arrangement = { name: 'Original', order: null, semis: 0, tempoDelta: 0 }; render(); }
      if (v.startsWith('l')) { const a = s.arrangements[+v.slice(1)]; SN.commit(); s.arrangement = { name: a.name, order: a.order ? [...a.order] : null, semis: a.semis, tempoDelta: a.tempoDelta }; s.master = a.mix?.master ?? s.master; s.tracks.forEach((t) => Object.assign(t, a.mix?.tracks?.[t.id] || {})); render(); }
    };
    return sel;
  }
  function editNotes(s) {
    const ta = el('textarea', { rows: 5, style: 'width:100%' }); ta.value = s.notes || '';
    const m = modal('Notas del operador · ' + s.name, el('div', {}, el('p', { class: 'hint' }, 'Se ven en el modo Escenario. Cada sección puede tener sus propias notas en «Mapa y arreglo».'), ta, el('div', { class: 'gen-actions' }, el('button', { class: 'btn primary', onclick: () => { SN.commit(); s.notes = ta.value; m.remove(); render(); } }, 'Guardar'))));
  }
  function drawTimeline(cv, s) {
    const d = devicePixelRatio || 1, r = cv.getBoundingClientRect(); cv.width = Math.max(10, r.width * d); cv.height = Math.max(10, r.height * d);
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, len = songLen(s), list = sorted(s);
    g.clearRect(0, 0, w, h);
    // cuadrícula de compases
    const bars = Math.ceil(len / spBar(s)); g.fillStyle = 'rgba(255,255,255,.06)'; for (let b = 0; b < bars; b++) g.fillRect(b * spBar(s) / len * w, 0, 1, h);
    list.forEach((x) => { const a = secStart(s, x) / len * w, b = secEnd(s, x) / len * w; g.fillStyle = x.color + '55'; g.fillRect(a, 0, b - a - 1, h); g.fillStyle = x.color; g.fillRect(a, 0, 2 * d, h); g.font = `${10 * d}px Inter`; g.fillStyle = '#e6e9f2'; g.fillText(x.name, a + 5 * d, 13 * d); });
    const p = (E.songId === s.id ? position() : E.pausedAt || 0) / len * w; g.fillStyle = '#fff'; g.fillRect(p, 0, 2 * d, h);
  }
  function editSections(s) {
    if (locked()) return;
    const body = el('div', { class: 'sec-edit' });
    const draw = () => {
      body.innerHTML = '';
      body.append(el('h4', { class: 'mini' }, 'Mapa de la canción (marcadores por compás)'));
      sorted(s).forEach((x) => {
        const n = el('input', { value: x.name, list: 'sec-names' }), b = el('input', { type: 'number', min: 1, value: x.bar, style: 'width:64px' }), nt = el('input', { value: x.notes || '', placeholder: 'Notas del operador' });
        const inf = el('input', { type: 'checkbox', checked: !!x.infinite, title: 'Esta sección queda en loop infinito hasta salir con Return/flechas' });
        [n, b, nt].forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
        n.onchange = () => { SN.commit(); x.name = n.value; x.color = colorFor(n.value); render(); };
        b.onchange = () => { SN.commit(); x.bar = Math.max(1, +b.value); s.sections.sort((p, q) => p.bar - q.bar); render(); draw(); };
        nt.onchange = () => { SN.commit(); x.notes = nt.value; };
        inf.onchange = () => { SN.commit(); x.infinite = inf.checked; render(); };
        const gsel = el('select', { title: 'Clip de guía de esta sección (si no hay, usa la voz grabada por nombre o dos tonos)' }, el('option', { value: '' }, 'Guía: por nombre'), Object.entries(S.buffers).filter(([, bb]) => bb.cat === 'Guía' || /gu[ií]a|guide/i.test(bb.name)).map(([id, bb]) => el('option', { value: id, selected: x.guide === id }, bb.name)));
        gsel.onchange = () => { SN.commit(); x.guide = gsel.value || null; };
        body.append(el('div', { class: 'sec-row', style: `--sc:${x.color}` }, el('span', { class: 'dot' }), n, el('label', {}, 'c. ', b), nt, gsel, el('label', { class: 'check' }, inf, '∞'),
          el('button', { class: 'icon-btn', title: 'Quitar marcador', onclick: () => { SN.commit(); s.sections = s.sections.filter((y) => y !== x); if (s.arrangement.order) s.arrangement.order = s.arrangement.order.filter((id) => id !== x.id); render(); draw(); } }, '✕')));
      });
      const every = el('input', { type: 'number', min: 1, value: 8, style: 'width:60px' });
      body.append(el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: () => { SN.commit(); const last = Math.max(...s.sections.map((x) => x.bar), 1); s.sections.push({ id: SN.nid('sec'), name: 'Verso', bar: last + 8, color: colorFor('Verso'), notes: '', infinite: false }); render(); draw(); } }, '+ Marcador'),
        el('span', { class: 'hint' }, 'o dividir cada'), every, el('span', { class: 'hint' }, 'compases'), el('button', { class: 'btn small', onclick: () => { SN.commit(); const n = Math.max(1, +every.value), bars = Math.ceil(songLen(s) / spBar(s)); s.sections = []; for (let b = 1, k = 0; b <= bars; b += n, k++) s.sections.push({ id: SN.nid('sec'), name: k ? 'Parte ' + (k + 1) : 'Intro', bar: b, color: colorFor(k ? 'Escena' : 'Intro'), notes: '', infinite: false }); s.arrangement.order = null; render(); draw(); } }, 'Dividir')));
      // arreglo: orden con repeticiones (+/−)
      body.append(el('h4', { class: 'mini' }, 'Arreglo (orden en que se tocan; se pueden repetir o quitar secciones)'));
      const ord = el('div', { class: 'arr-order' });
      const cur = order(s).map((x) => x.id);
      cur.forEach((id, i) => { const x = s.sections.find((y) => y.id === id); ord.append(el('span', { class: 'arr-chip', style: `--sc:${x.color}` }, x.name,
        el('button', { title: 'Antes', onclick: () => { if (!i) return; SN.commit(); const o2 = [...cur]; [o2[i - 1], o2[i]] = [o2[i], o2[i - 1]]; s.arrangement.order = o2; render(); draw(); } }, '‹'),
        el('button', { title: 'Después', onclick: () => { if (i === cur.length - 1) return; SN.commit(); const o2 = [...cur]; [o2[i + 1], o2[i]] = [o2[i], o2[i + 1]]; s.arrangement.order = o2; render(); draw(); } }, '›'),
        el('button', { title: 'Quitar del arreglo', onclick: () => { SN.commit(); const o2 = [...cur]; o2.splice(i, 1); s.arrangement.order = o2.length ? o2 : null; render(); draw(); } }, '−'))); });
      const add = el('select', {}, el('option', { value: '' }, '+ Añadir sección al final…'), sorted(s).map((x) => el('option', { value: x.id }, x.name)));
      add.onchange = () => { if (!add.value) return; SN.commit(); s.arrangement.order = [...cur, add.value]; render(); draw(); };
      body.append(ord, el('div', { class: 'gen-actions' }, add, el('button', { class: 'btn small ghost', onclick: () => { SN.commit(); s.arrangement.order = null; render(); draw(); } }, 'Orden original')));
    };
    modal('Mapa y arreglo · ' + s.name, el('div', {}, el('datalist', { id: 'sec-names' }, SECTION_NAMES.map((n) => el('option', { value: n }))), body), true);
    draw();
  }
  function busStrip() {
    const st = L().settings, box = el('div', { class: 'bus-strip' });
    BUSES.forEach(([id, name]) => {
      const b = st.buses[id];
      const f = el('input', { type: 'range', min: 0, max: 1.25, step: 0.01, value: b.vol, class: 'bus-fader', title: `${name}: ${Math.round(b.vol * 100)} %` });
      f.oninput = () => { b.vol = +f.value; applyBusFaders(); };
      const zone = el('select', { title: 'Zona de salida' }, ZONES.map(([z, n]) => el('option', { value: z, selected: b.zone === z }, z === 'sala' ? 'Sala' : 'Monitor')));
      zone.onchange = () => { b.zone = zone.value; routeOutputs(); };
      const tg = (k, l) => el('button', { class: `mbtn ${k === 'mute' ? 'm' : 's'}${b[k] ? ' on' : ''}`, onclick: () => { b[k] = !b[k]; applyBusFaders(); render(); } }, l);
      box.append(el('div', { class: 'bus-ch' + (id === 'pad' ? ' is-pad' : '') }, el('div', { class: 'bus-meter' }, el('i', { 'data-bus': id })), f, el('b', {}, name), el('div', { class: 'bus-btns' }, tg('mute', 'M'), tg('solo', 'S')), zone));
    });
    return box;
  }
  function panelTracks() {
    const s = song(); const box = el('div', { class: 'live-tracks' });
    box.append(busStrip());
    if (!s) return box;
    const lk = locked();
    s.tracks.forEach((t) => {
      const vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: t.vol ?? 1 }); vol.oninput = () => { t.vol = +vol.value; refreshGains(); }; vol.onchange = () => SN.commit();
      const pan = el('input', { type: 'range', min: -1, max: 1, step: 0.05, value: t.pan || 0, class: 'lt-pan', title: 'Panorama' }); pan.oninput = () => { t.pan = +pan.value; refreshGains(); };
      const bus = el('select', { disabled: lk, title: 'Bus de la pista' }, BUSES.map(([v, n]) => el('option', { value: v, selected: t.bus === v }, n)));
      bus.onchange = () => { SN.commit(); t.bus = bus.value; if (E.playing && E.songId === s.id) { pause(); play(); } else render(); };
      const tun = el('label', { class: 'check', title: 'Afinable: cambia de tono al transponer (batería y percusión, no)' }, (() => { const c = el('input', { type: 'checkbox', checked: !!t.afinable, disabled: lk }); c.onchange = () => { SN.commit(); t.afinable = c.checked; render(); }; return c; })(), '♯');
      const btn = (k, l) => el('button', { class: `mbtn ${k === 'mute' ? 'm' : 's'}${t[k] ? ' on' : ''}`, onclick: () => { t[k] = !t[k]; refreshGains(); render(); } }, l);
      const missing = !S.buffers[t.bufferId];
      box.append(el('div', { class: 'lt-row' + (isControl(t) ? ' guide' : '') + (missing ? ' missing' : '') }, el('b', { title: missing ? 'Falta el audio' : t.name }, (missing ? '⚠ ' : '') + t.name), btn('mute', 'M'), btn('solo', 'S'), bus, tun, vol, pan,
        lk ? null : el('button', { class: 'icon-btn ghost', title: 'Quitar pista', onclick: () => { SN.commit(); s.tracks = s.tracks.filter((x) => x !== t); render(); } }, '✕')));
    });
    if (!lk) {
      const add = el('select', {}, el('option', { value: '' }, '+ Añadir pista de la biblioteca…'), Object.entries(S.buffers).filter(([, b]) => !b.hidden).map(([id, b]) => el('option', { value: id }, b.name)));
      add.onchange = () => { if (!add.value) return; SN.commit(); const n = S.buffers[add.value].name; const t = { id: SN.nid('lt'), name: n, bufferId: add.value, vol: 1, pan: 0, bus: smartBus(n) }; t.afinable = guessTunable(t); s.tracks.push(t); render(); };
      box.append(add);
    }
    return box;
  }
  function refreshGains() { const s = E.deck?.song; if (!s) return; const anySolo = s.tracks.some((t) => t.solo); E.deck.srcs.forEach((x) => { x.g.gain.setTargetAtTime(x.t.mute || (anySolo && !x.t.solo) ? 0 : x.t.vol ?? 1, ctx.currentTime, 0.02); x.p.pan.setTargetAtTime(x.t.pan || 0, ctx.currentTime, 0.02); }); }
  function panelPads() {
    const s = song(), box = el('div', { class: 'live-padwrap' });
    if (s) { const m = el('select', { title: 'Cómo se comporta el pad con esta canción', disabled: locked() }, PAD_MODES.map(([v, n]) => el('option', { value: v, selected: s.pad.mode === v }, n))); m.onchange = () => { SN.commit(); s.pad.mode = m.value; }; box.append(el('label', { class: 'field inline' }, el('span', {}, `Pad en «${s.name}»`), m)); }
    box.append(KP() ? KP().panel() : el('div'));
    return box;
  }
  function panelMidiAuto() {
    const s = song(), box = el('div', { class: 'live-ma' }); if (!s) return box;
    const lk = locked(), st = L().settings;
    // cues MIDI
    box.append(el('h4', { class: 'mini' }, 'Cues MIDI de salida'), el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox', checked: st.midiMute }); c.onchange = () => { st.midiMute = c.checked; }; return c; })(), 'Silenciar MIDI'));
    s.midi.forEach((c) => {
      const num = (k, min, max, w = 52) => { const i = el('input', { type: 'number', min, max, value: c[k] ?? '', style: `width:${w}px`, disabled: lk }); i.addEventListener('keydown', (e) => e.stopPropagation()); i.onchange = () => { SN.commit(); c[k] = +i.value; }; return i; };
      const sel = (k, opts) => { const x = el('select', { disabled: lk }, opts.map(([v, n]) => el('option', { value: v, selected: String(c[k]) === String(v) }, n))); x.onchange = () => { SN.commit(); c[k] = isNaN(+x.value) ? x.value : +x.value; }; return x; };
      box.append(el('div', { class: 'ma-row' }, el('span', {}, 'c.'), num('bar', 1, 999), el('span', {}, 't.'), num('beat', 1, 16, 44), sel('bus', st.midiBuses.map((b, i) => [i, b.name])), sel('type', [['note', 'Nota'], ['cc', 'CC'], ['pc', 'Programa']]),
        el('span', {}, 'can.'), num('ch', 1, 16, 44), el('span', {}, 'valor'), num('value', 0, 127), sel('trigger', [['cada_repeticion', 'Cada repetición'], ['una_vez', 'Una vez por reproducción'], ['al_entrar', 'Al entrar'], ['al_salir', 'Al salir']]),
        lk ? null : el('button', { class: 'icon-btn ghost', onclick: () => { SN.commit(); s.midi = s.midi.filter((x) => x !== c); render(); } }, '✕')));
    });
    if (!lk) box.append(el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: () => { SN.commit(); s.midi.push({ id: SN.nid('mc'), bar: Math.max(1, Math.floor(position() / spBar(s)) + 1), beat: 1, bus: 1, type: 'note', ch: 1, value: 60, vel: 100, trigger: 'cada_repeticion' }); midiOuts(true); render(); } }, '+ Cue MIDI'), el('button', { class: 'btn small ghost', onclick: openMidiBuses }, 'Buses MIDI…')));
    // automatizaciones
    box.append(el('h4', { class: 'mini' }, 'Automatizaciones (por compás)'));
    s.automations.forEach((a) => {
      const act = a.actions[0] || (a.actions[0] = { target: 'bus:musica', vol: -6, mute: false });
      const num = (o, k, min, max, w = 56) => { const i = el('input', { type: 'number', min, max, step: k === 'vol' ? 0.5 : 1, value: o[k] ?? '', style: `width:${w}px`, disabled: lk }); i.addEventListener('keydown', (e) => e.stopPropagation()); i.onchange = () => { SN.commit(); o[k] = i.value === '' ? null : +i.value; replan(); }; return i; };
      const sel = (o, k, opts) => { const x = el('select', { disabled: lk }, opts.map(([v, n]) => el('option', { value: v, selected: String(o[k]) === String(v) }, n))); x.onchange = () => { SN.commit(); o[k] = x.value === 'true' ? true : x.value === 'false' ? false : x.value; replan(); render(); }; return x; };
      box.append(el('div', { class: 'ma-row' + (a.active === false ? ' off' : '') },
        el('label', { class: 'check', title: 'Activar o desactivar sin borrar' }, (() => { const c = el('input', { type: 'checkbox', checked: a.active !== false, disabled: lk }); c.onchange = () => { SN.commit(); a.active = c.checked; replan(); render(); }; return c; })(), ''),
        el('span', {}, 'c.'), num(a, 'bar', 1, 999), sel(a, 'mode', [['instant', 'Instantánea'], ['gradual', 'Gradual']]), a.mode === 'gradual' ? el('span', {}, num(a, 'bars', 1, 64, 44), ' compases') : null,
        sel(act, 'target', autoTargets()), sel(act, 'mute', [['false', 'volumen'], ['true', 'silencio']]), act.mute ? null : el('span', {}, num(act, 'vol', -60, 6), ' dB'),
        lk ? null : el('button', { class: 'icon-btn ghost', onclick: () => { SN.commit(); s.automations = s.automations.filter((x) => x !== a); replan(); render(); } }, '✕')));
    });
    if (!lk) box.append(el('button', { class: 'btn small', onclick: () => { SN.commit(); s.automations.push({ id: SN.nid('au'), bar: Math.max(1, Math.floor(position() / spBar(s)) + 1), mode: 'gradual', bars: 4, active: true, actions: [{ target: 'bus:musica', vol: -6, mute: false }] }); render(); } }, '+ Automatización'));
    box.append(el('p', { class: 'hint' }, 'Al saltar de sección se aplica el estado que dejan las automatizaciones anteriores, para que la mezcla no quede mal.'));
    return box;
  }
  async function openMidiBuses() {
    await midiOuts(true);
    const st = L().settings, outs = midiAccess ? [...midiAccess.outputs.values()] : [];
    const body = el('div', { class: 'midi-buses' }, el('p', { class: 'hint' }, 'Cada bus MIDI va a un puerto y canal. «Compensación» adelanta el envío para equipos lentos (ms).'));
    st.midiBuses.forEach((b) => {
      const n = el('input', { value: b.name }); n.addEventListener('keydown', (e) => e.stopPropagation()); n.onchange = () => { b.name = n.value; };
      const o = el('select', {}, el('option', { value: '' }, '— sin salida —'), outs.map((x) => el('option', { value: x.id, selected: b.out === x.id }, x.name))); o.onchange = () => { b.out = o.value; };
      const ch = el('input', { type: 'number', min: 1, max: 16, value: b.ch, style: 'width:52px' }); ch.onchange = () => { b.ch = +ch.value; };
      const comp = el('input', { type: 'number', min: 0, max: 200, value: b.comp || 0, style: 'width:60px' }); comp.onchange = () => { b.comp = +comp.value; };
      body.append(el('div', { class: 'ma-row' }, n, o, el('span', {}, 'canal'), ch, el('span', {}, 'compensación'), comp, el('span', {}, 'ms')));
    });
    if (!outs.length) body.append(el('p', { class: 'warn' }, 'No hay salidas MIDI. Para luces o letras en esta PC, instala loopMIDI (Windows) y crea un puerto.'));
    modal('Buses MIDI de salida', body, true);
  }
  function panelOutput() {
    const st = L().settings, box = el('div', { class: 'live-out' });
    const tog = (k, label, hint) => el('label', { class: 'check', title: hint }, (() => { const i = el('input', { type: 'checkbox', checked: !!st[k] }); i.onchange = () => { st[k] = i.checked; routeOutputs(); render(); }; return i; })(), label);
    const lvl = (k, label) => { const i = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: st[k] }); i.oninput = () => { st[k] = +i.value; routeOutputs(); }; return el('label', { class: 'slider-row' }, el('span', {}, label), i); };
    const sel = (k, label, opts, numeric) => { const s = el('select', {}, opts.map(([v, n]) => el('option', { value: v, selected: String(st[k]) === String(v) }, n))); s.onchange = () => { st[k] = numeric ? +s.value : s.value; render(); }; return el('label', { class: 'slider-row' }, el('span', {}, label), s); };
    box.append(
      el('div', { class: 'split-diagram' + (st.split ? ' on' : '') }, el('div', { class: 'ch' }, el('b', {}, st.split ? (st.swap ? 'L · Sala' : 'L · Monitor') : 'L+R'), el('small', {}, st.split ? (st.swap ? 'al público (PA)' : 'click y guía al in‑ear') : 'todo mezclado')), el('div', { class: 'ch' }, el('b', {}, st.split ? (st.swap ? 'R · Monitor' : 'R · Sala') : 'L+R'), el('small', {}, st.split ? (st.swap ? 'click y guía al in‑ear' : 'secuencia y pads al público') : ''))),
      tog('split', 'Auto‑Pan: monitor a un lado y sala al otro (un cable en Y)', 'Ruta B1 de la Fase 0. Con una interfaz multicanal (ruta A) se podrán mandar por salidas separadas.'),
      st.split ? tog('swap', 'Invertir lados (L ↔ R)') : null,
      lvl('seqVol', 'Zona sala'), lvl('guideVol', 'Zona monitor'),
      el('h4', { class: 'mini' }, 'Click del motor'),
      tog('click', 'Click encendido'),
      sel('clickSound', 'Sonido', [['madera', 'Madera'], ['digital', 'Digital'], ['cowbell', 'Cencerro'], ['rimshot', 'Aro']]),
      sel('clickSub', 'Subdivisión', [[1, 'Negras'], [2, 'Corcheas'], [3, 'Tresillos'], [4, 'Semicorcheas']], true),
      tog('clickAccent', 'Acento en el 1'),
      sel('countIn', 'Cuenta al iniciar', [[0, 'Sin cuenta'], [1, '1 compás'], [2, '2 compases']], true),
      sel('clickSource', 'Si la canción trae click grabado', [['interno', 'Usar el del motor (el grabado se silencia)'], ['stem', 'Usar el grabado']]),
      el('h4', { class: 'mini' }, 'Guía de voz'),
      tog('guideCues', 'Anunciar cada sección (clip un compás antes; si no cabe, no suena)'),
      sel('lead', 'Anticipación', [[0.5, '½ compás'], [1, '1 compás'], [2, '2 compases']], true),
      sel('fadeSecs', 'Fade (F)', [[3, '3 s'], [5, '5 s'], [8, '8 s'], [10, '10 s']], true),
      sel('numbersMode', 'Teclas 1–9 mientras suena', [['seleccionar', 'Seleccionan la canción (no interrumpe)'], ['crossfade', 'Crossfade a esa canción (con 2 s para cancelar)']]),
      tog('stageLock', 'Stage Lock: bloquear la edición mientras suena'),
      el('button', { class: 'btn small', onclick: testOutputs }, '🔊 Probar salidas (tono en monitor y luego en sala)'));
    const dev = el('select', {}, el('option', { value: '' }, 'Salida predeterminada del sistema'));
    if (ctx.setSinkId && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((ds) => ds.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default').forEach((d, i) => dev.append(el('option', { value: d.deviceId, selected: ctx.sinkId === d.deviceId }, d.label || `Salida ${i + 1}`))));
      dev.onchange = async () => { try { await ctx.setSinkId(dev.value); toast('Salida de audio cambiada'); } catch (e) { toast('No se pudo cambiar la salida: ' + e.message); } };
      box.append(el('label', { class: 'field' }, el('span', {}, 'Interfaz de audio (todo Sonora)'), dev));
    }
    box.append(el('p', { class: 'hint' }, 'Para elegir la ruta de audio (canales discretos, dos interfaces o Auto‑Pan) corre el banco de pruebas: ', el('a', { href: 'lab/live-bench.html', target: '_blank' }, 'lab/live-bench.html'), '.'));
    const gv = el('div', { class: 'guide-voices' }, el('div', { class: 'mini' }, 'Voces guía por nombre de sección (1,5 s con tu voz)'));
    SECTION_NAMES.slice(0, 10).forEach((n) => {
      const has = L().guideVoices[n] && S.buffers[L().guideVoices[n]];
      const rb = el('button', { class: 'btn small', onclick: (e) => recordGuide(n, e.currentTarget) }, has ? '● Regrabar' : '● Grabar');
      gv.append(el('div', { class: 'gv-row' }, el('span', { class: 'dot', style: `--rc:${colorFor(n)}` }), el('b', {}, n), has ? el('button', { class: 'icon-btn', onclick: () => playGuideVoice(n) }, '▶') : el('span', { class: 'dim' }, 'tonos'), rb));
    });
    box.append(gv);
    return box;
  }
  function testOutputs() { ctx.resume(); routeOutputs(); [['monitor', 660, 0], ['sala', 440, 0.8]].forEach(([z, f, dt]) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.05 + dt; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.linearRampToValueAtTime(0, t + 0.6); o.connect(g); g.connect(ZN[z]); o.start(t); o.stop(t + 0.65); }); toast('Primero monitor (agudo), luego sala (grave)'); }
  /* --- modo Escenario: grande, oscuro, legible a distancia --- */
  function stageView() {
    const s = playingSong() || song(), box = el('div', { class: 'stage-mode' });
    if (!s) { box.append(el('div', { class: 'empty-small' }, 'Agrega canciones al setlist en modo Edición.')); return box; }
    const next = nextPlayable(s), sec = E.cur?.sec, elapsed = L().songs.slice(0, L().songs.indexOf(s)).reduce((a, x) => a + songDur(x), 0) + position(), total = L().songs.reduce((a, x) => a + songDur(x), 0);
    box.append(
      el('div', { class: 'stage-top' },
        el('div', {}, el('div', { class: 'eyebrow' }, E.playing ? 'SONANDO' : E.paused ? 'EN PAUSA' : 'SELECCIONADA'), el('h1', {}, s.name), el('div', { class: 'stage-sub' }, `${Math.round(effBpm(s) * 100) / 100} BPM · ${s.key || '—'}${s.arrangement.semis ? ` (${s.arrangement.semis > 0 ? '+' : ''}${s.arrangement.semis})` : ''} · ${s.arrangement.name}`)),
        el('div', { class: 'stage-clock' }, el('b', { class: 'mono live-time' }, fmt(position())), el('span', {}, '/ ' + fmt(songDur(s))), el('small', {}, `Setlist ${fmt(elapsed)} / ${fmt(total)}`)),
        el('div', { class: 'stage-next' }, el('div', { class: 'eyebrow' }, 'Siguiente'), el('b', {}, next ? next.name : '—'), song() && song() !== s ? el('small', {}, `Seleccionada: ${song().name}`) : null)),
      metronome(),
      sectionsBar(s, true),
      el('div', { class: 'stage-notes' }, (s.notes || sec?.notes) ? [s.notes ? el('p', {}, '📝 ', s.notes) : null, sec?.notes ? el('p', {}, '§ ', sec.notes) : null] : el('p', { class: 'dim' }, 'Sin notas para esta canción.')),
      el('div', { class: 'stage-quick' },
        el('button', { class: 'btn' + (L().settings.buses.click.mute ? ' on' : ''), onclick: () => { L().settings.buses.click.mute = !L().settings.buses.click.mute; applyBusFaders(); render(); } }, L().settings.buses.click.mute ? 'Click: silenciado' : 'Silenciar click'),
        el('button', { class: 'btn' + (E.musicDown ? ' on' : ''), onclick: () => { E.musicDown = !E.musicDown; const b = L().settings.buses.musica; b.vol = E.musicDown ? b.vol * 0.5 : Math.min(1.25, b.vol * 2); applyBusFaders(); render(); } }, E.musicDown ? 'Música −6 dB ✓' : 'Bajar música'),
        el('button', { class: 'btn', onclick: fadeToggle }, 'Fade música'),
        el('button', { class: 'btn', onclick: stop }, 'Detener todo'),
        el('button', { class: 'btn', onclick: () => document.documentElement.requestFullscreen?.().catch(() => {}) }, '⛶ Pantalla completa')));
    return box;
  }
  function render() {
    const box = $('#view-live'); if (!box || S.view !== 'live') return;
    const scroll = box.scrollTop, st = L().settings, s = song();
    box.innerHTML = '';
    box.classList.toggle('stage', st.mode === 'escenario');
    box.append(el('div', { class: 'live-bar' },
      el('div', { class: 'seg-btns' }, [['edicion', 'Edición'], ['escenario', 'Escenario']].map(([v, n]) => el('button', { class: st.mode === v ? 'on' : '', onclick: () => { st.mode = v; if (v === 'escenario') wakeLock(); render(); } }, n)),
        el('button', { onclick: () => window.SonoraMIDI?.openSettings() }, 'Mapeo MIDI')),
      el('span', { class: 'grow' }),
      E.renderMsg ? el('span', { class: 'chip' }, `Preparando ${E.renderMsg.name || ''} (${E.renderMsg.i + 1}/${E.renderMsg.n})…`) : null,
      E.xfConfirm ? el('span', { class: 'chip warn' }, `Crossfade a «${E.xfConfirm.song.name}» en 2 s · Esc cancela`) : null,
      el('span', { class: 'dim' }, 'Salida: ', el('b', {}, outSummary())),
      el('button', { class: 'btn small', onclick: openOutput }, '🎧 Salida, click y guía'),
      el('button', { class: 'btn small', onclick: checkShow }, '✓ Check Show'),
      L().songs.some((x) => !songReady(x)) ? el('button', { class: 'btn small primary', disabled: !!E.renderMsg, onclick: prepareAll }, '⚙ Preparar setlist') : null,
      el('button', { class: 'btn small ghost', title: 'Registro de eventos de la función', onclick: () => SN.download(new Blob([JSON.stringify(E.log, null, 1)], { type: 'application/json' }), 'sonora-live-registro.json') }, '⤓ Registro')));
    box.append(transportBar(s));
    if (st.mode === 'escenario') box.append(stageView());
    else {
      const panels = [
        { id: 'setlist', title: 'Setlist', body: panelSetlist, span: 1 },
        { id: 'song', title: 'Canción, mapa y arreglo', body: panelSong, span: 2 },
        { id: 'tracks', title: 'Buses y pistas', body: panelTracks, span: 2 },
        { id: 'keypads', title: 'Pads de tonalidad', body: panelPads, span: 1 },
        { id: 'midiauto', title: 'MIDI y automatizaciones', body: panelMidiAuto, span: 2, collapsed: true },
      ];
      box.append(window.SonoraLayout ? SonoraLayout.panelGrid('live2', panels) : el('div', {}, panels.map((p) => p.body())));
    }
    outRefresh?.();
    box.scrollTop = scroll;
  }
  let wl = null; async function wakeLock() { try { wl = await navigator.wakeLock?.request('screen'); } catch (e) { /* */ } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && L().settings.mode === 'escenario' && !wl) wakeLock(); });
  // refresco visual (solo pantalla; el tiempo lo lleva el audio)
  setInterval(() => {
    if (S.view !== 'live') return;
    const s = E.deck?.song;
    if (s && E.playing) {
      const pos = position(), list = order(s);
      $$('#view-live .section-btn').forEach((b) => { const i = +b.dataset.oi; b.classList.toggle('current', i === E.cur?.oi); b.classList.toggle('done', i < (E.cur?.oi ?? -1)); const sp = b.querySelector('.sp'); if (sp && list[i]) sp.style.width = i === E.cur?.oi ? Math.min(100, Math.max(0, (pos - E.cur.start) / Math.max(0.01, E.cur.end - E.cur.start)) * 100) + '%' : '0'; });
      const t = $('#view-live .live-time'); if (t) t.textContent = `${fmt(pos)}${L().settings.mode === 'escenario' ? '' : ' / ' + fmt(songDur(s))}`;
      const bn = $('#view-live .live-barnum'); if (bn) bn.textContent = `Compás ${Math.floor(pos / spBar(s)) + 1}`;
      const beat = Math.floor(pos / spBeat(s) + 1e-6) % (s.sig || 4); $$('#view-live .metro i').forEach((x) => x.classList.toggle('on', +x.dataset.b === beat && ctx.currentTime >= E.countEnd));
      const tl = $('#view-live .live-timeline'); if (tl && song() === s) drawTimeline(tl, s);
    }
    $$('#view-live [data-bus]').forEach((m) => { const an = BN[m.dataset.bus]?.meter; if (!an) return; const d = an._d || (an._d = new Float32Array(an.fftSize)); an.getFloatTimeDomainData(d); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); m.style.height = Math.min(100, Math.max(0, (20 * Math.log10(pk + 1e-6) + 60) / 66 * 100)) + '%'; m.classList.toggle('hot', pk > 0.97); });
  }, 90);

  /* ---------------- acciones (MIDI, teclado, celular, cues de Función) ---------------- */
  A.define('live-toggle', { name: 'Live: play / pausa', group: 'Live', run: toggle });
  A.define('live-stop', { name: 'Live: stop (al inicio)', group: 'Live', run: stop });
  A.define('live-fade', { name: 'Live: fade in/out', group: 'Live', run: fadeToggle });
  A.define('live-loop', { name: 'Live: loop (una vez más)', group: 'Live', run: liveLoop });
  A.define('live-repeat', { name: 'Live: loop infinito', group: 'Live', run: toggleInfinite });
  A.define('live-confirm', { name: 'Live: confirmar salto', group: 'Live', run: confirm });
  A.define('live-cancel', { name: 'Live: cancelar salto', group: 'Live', run: cancelQueue });
  A.define('live-pad', { name: 'Live: pad on/off', group: 'Live', run: padToggle });
  A.define('live-panic', { name: 'Live: PÁNICO (todo)', group: 'Live', run: () => (window.SonoraProduction?.silenceAll ? SonoraProduction.silenceAll() : panicNow()) });
  A.define('live-section', { name: 'Live: ir a sección…', group: 'Live', arg: { type: 'select', label: 'Sección', options: () => Array.from({ length: 12 }, (_, i) => [i, 'Sección ' + (i + 1)]) }, run: (i) => queueSection(+i) });
  A.define('live-next-section', { name: 'Live: siguiente sección', group: 'Live', run: () => stepSection(1) });
  A.define('live-prev-section', { name: 'Live: sección anterior', group: 'Live', run: () => stepSection(-1) });
  A.define('live-next-song', { name: 'Live: siguiente canción', group: 'Live', run: () => nextSong(1) });
  A.define('live-prev-song', { name: 'Live: canción anterior', group: 'Live', run: () => nextSong(-1) });
  A.define('live-play-song', { name: 'Live: tocar canción…', group: 'Live', arg: { type: 'select', label: 'Canción', options: () => L().songs.map((s) => [s.id, s.name]) }, run: (id) => { const s = songById(id); if (!s) return; if (E.playing) { if (E.songId === s.id) return; startDeck(s, ctx.currentTime + 0.05, L().settings.fadeSecs || 5, 'live'); } else { L().current = s.id; play(0); } } });
  A.defineControl('live-seq', { name: 'Live · zona sala', group: 'Live', set: (v) => { L().settings.seqVol = v * 1.5; routeOutputs(); } });
  A.defineControl('live-guide', { name: 'Live · zona monitor', group: 'Live', set: (v) => { L().settings.guideVol = v * 1.5; routeOutputs(); } });
  BUSES.forEach(([id, n]) => A.defineControl(`live-bus:${id}`, { name: `Live · bus ${n}`, group: 'Live', set: (v) => { L().settings.buses[id].vol = v * 1.25; applyBusFaders(); } }));
  A.defineControl('live-master', { name: 'Live · master de la canción', group: 'Live', set: (v) => { const s = E.deck?.song || song(); if (!s) return; s.master = v * 1.5; if (E.deck?.song === s) BUSES.forEach(([id]) => E.deck.gains[id].gain.setTargetAtTime(s.master, ctx.currentTime, 0.02)); } });
  SN.Views.live = {
    render,
    onKey(e) {
      const k = e.key, st = L().settings;
      if (k === ' ') { e.preventDefault(); toggle(); return true; }
      if (k === 'Enter') { e.preventDefault(); confirm(); return true; }
      if (k === 'Escape') { if (!cancelCrossfade()) cancelQueue(); return true; }
      if (e.shiftKey && (k === 'ArrowRight' || k === 'ArrowLeft')) { nextSong(k === 'ArrowRight' ? 1 : -1); return true; }
      if (k === 'ArrowRight') { stepSection(1); return true; }
      if (k === 'ArrowLeft') { stepSection(-1); return true; }
      const lk = k.toLowerCase();
      if (lk === 'p') { padToggle(); render(); return true; }
      if (lk === 'f') { fadeToggle(); return true; }
      if (lk === 'l') { liveLoop(); return true; }
      if (lk === 'i' || lk === 'r') { toggleInfinite(); return true; }
      const dig = e.code?.startsWith('Digit') ? +e.code.slice(5) : /^[1-9]$/.test(k) ? +k : null;
      if (dig) { const target = L().songs[dig - 1]; if (!target) return true; if (e.shiftKey || (st.numbersMode === 'crossfade' && E.playing)) liveCrossfade(target); else { L().current = target.id; render(); } return true; }
      return false;
    },
  };
  function remoteState() {
    const s = song(); if (!s) return { song: null, songs: L().songs.map((x) => x.name) };
    const pl = E.songId === s.id;
    return { song: s.name, songs: L().songs.map((x) => x.name), sections: order(s).map((x) => ({ name: x.name, color: x.color })), current: pl && E.playing ? E.cur?.oi ?? -1 : -1, queued: E.queued?.oi ?? null, playing: E.playing, repeat: E.infinite };
  }
  // enrutar desde el principio (los pads pueden sonar antes de tocar una canción) y al abrir otro proyecto
  routeOutputs();
  SN.Hooks.restored = ((prev) => () => { prev(); try { routeOutputs(); } catch (e) { /* */ } })(SN.Hooks.restored);
  window.SonoraLive = { song, playingSong, buses: { seq: seqBus, guide: guideBus, pad: BN.pad.in, nodes: BN }, addSong, play, pause, stop, toggle, queueSection, arm, confirm, cancelQueue, liveLoop, toggleInfinite, fadeToggle, nextSong, startDeck, liveCrossfade, prepare, prepareAll, checkShow, panicNow, remoteState, engine: E, routeOutputs, render, openOutput, order, songReady, stateAt, effBpm };
})();
