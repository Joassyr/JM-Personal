'use strict';
/* =========================================================================
 * SOLI — Partitura (grupo Estudio)
 * Crear y editar música al detalle: piano roll al estilo FL Studio y
 * partitura al estilo MuseScore/Sibelius, sobre un mismo modelo
 * (score-core). Importa MIDI y MusicXML/MXL con informe, reproduce con el
 * mismo motor de Soli, exporta MIDI, MusicXML, .soli-pieza y WAV.
 * Este archivo: estado, pistas, transporte, importar/exportar, inspector.
 * El lienzo está en pianoroll.js y la partitura en scoreview.js.
 * ========================================================================= */
(() => {
  const SN = window.Sonora; if (!SN) return;
  const { S, el, $, $$, toast, ctx } = SN;
  const C = window.SoliScore, Q = C.PPQ;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const GRID_BASE = { '1 compás': 'bar', '1/1': 4 * Q, '1/2': 2 * Q, '1/4': Q, '1/8': Q / 2, '1/16': Q / 4, '1/32': Q / 8, '1/64': Q / 16 };
  const GRID_MOD = { normal: 1, puntillo: 1.5, tresillo: 2 / 3, quintillo: 4 / 5, septillo: 4 / 7 };

  /* =================== estado =================== */
  const PT = {
    pieces: [], cur: 0, hist: new Map(), sel: new Set(), trackId: null, tool: 'pencil', grid: '1/16', gridMod: 'normal', lastLen: Q / 4,
    view: 'roll', pos: 0, loop: { on: false, s: 0, e: 4 * 4 * Q }, metro: false, countIn: true, ghosts: true, colorBy: 'track',
    scale: { on: false, lock: false }, lane: 'vel', zx: 90 / Q, rowH: 13, sx: 0, sy: null, step: false, entry: false,
    cursor: 0, entryDur: Q, entryDot: false, recording: null, clipboard: null, saved: '', out: 'bus:score', ver: 0,
  };
  window.SoliPT = PT;
  const piece = () => PT.pieces[PT.cur];
  const H = () => { const p = piece(); if (!p) return null; let h = PT.hist.get(p); if (!h) { h = new C.History(p); h.onChange = (why) => changed(why); PT.hist.set(p, h); } return h; };
  const track = () => (piece() ? C.trackById(piece(), PT.trackId) || piece().pistas[0] || null : null);
  PT.piece = piece; PT.track = track; PT.H = H;
  PT.exec = (cmd) => H()?.run(cmd);
  PT.gridTicks = (at = 0) => {
    const b = GRID_BASE[PT.grid];
    if (b === 'bar') { const s = C.sigAt(piece(), at); return C.barLen(s); }
    return Math.max(1, Math.round(b * GRID_MOD[PT.gridMod]));
  };
  /** Ajusta a la cuadrícula, contando desde el inicio del compás (respeta los cambios de compás). */
  PT.snap = (t, free = false) => {
    if (free || PT.grid === 'libre') return Math.max(0, Math.round(t));
    const p = piece(), bs = barsCache(), g = PT.gridTicks(t);
    let b = bs[0]; for (const x of bs) { if (x.start <= t) b = x; else break; }
    return Math.max(0, b.start + Math.round((t - b.start) / g) * g);
  };
  PT.snapFloor = (t) => { if (PT.grid === 'libre') return Math.max(0, Math.round(t)); const bs = barsCache(), g = PT.gridTicks(t); let b = bs[0]; for (const x of bs) { if (x.start <= t) b = x; else break; } return Math.max(0, b.start + Math.floor((t - b.start) / g) * g); };
  let bc = { v: -1, end: 0, bars: [] };
  function barsCache() {
    const p = piece(), need = Math.max(C.endTick(p) + 64 * Q, (PT.sx + 4000 / PT.zx) | 0, PT.loop.e + 8 * Q);
    if (bc.v !== PT.ver || bc.p !== p || bc.end < need) bc = { v: PT.ver, p, end: need, bars: C.bars(p, need) };
    return bc.bars;
  }
  PT.bars = barsCache;
  PT.fmtPos = (t) => { const b = C.barAt(piece(), Math.max(0, Math.round(t))); return `${b.bar}.${b.beat}.${String(Math.round(b.tick * 960 / Q)).padStart(3, '0')}`; };
  PT.fmtTime = (t) => { const s = C.tickToSec(C.tempoSegs(piece()), t); const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}`; };
  PT.selected = () => { const t = track(); return t ? t.notas.filter((n) => PT.sel.has(n.id)) : []; };
  PT.findNote = (id) => { for (const t of piece()?.pistas || []) { const n = t.notas.find((x) => x.id === id); if (n) return { t, n }; } return null; };

  /* =================== cambios, guardado =================== */
  let persistT = null, scoreT = null;
  function changed(why) {
    PT.ver++;
    const p = piece();
    if (p) for (const id of [...PT.sel]) if (!track()?.notas.some((n) => n.id === id)) PT.sel.delete(id);
    if (player.playing && p) player.changed(p);
    PT.redraw?.(); renderInspector(); renderTrackList(); renderTop();
    clearTimeout(scoreT); scoreT = setTimeout(() => PT.renderScore?.(), 260);
    clearTimeout(persistT); persistT = setTimeout(persist, 700);
    setSave('…');
    if (why && typeof why === 'string' && /^(Deshacer|Rehacer)/.test(why)) toast(why);
  }
  PT.changed = changed;
  function persist() {
    const data = { cur: PT.cur, piezas: PT.pieces.map(C.canonical) };
    const j = JSON.stringify(data);
    if (j !== PT.saved) { S.partitura = data; PT.saved = j; SN.Hooks.changed?.(); }
    setSave('Guardado ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  }
  PT.persist = persist;
  function setSave(t) { const n = $('#pt-save'); if (n) n.textContent = t; }
  function loadFromState() {
    const d = S.partitura;
    if (!d || !Array.isArray(d.piezas) || !d.piezas.length) { if (!PT.pieces.length) { PT.pieces = [starterPiece()]; PT.cur = 0; } return; }
    const j = JSON.stringify(d); if (j === PT.saved) return;
    PT.saved = j;
    try { PT.pieces = d.piezas.map((x) => C.loadSoliPieza(x)); } catch (e) { console.warn('partitura', e); PT.pieces = [starterPiece()]; }
    PT.cur = clamp(d.cur | 0, 0, PT.pieces.length - 1); PT.hist = new Map(); PT.sel.clear(); PT.trackId = piece().pistas[0]?.id || null; PT.ver++;
  }
  function starterPiece() {
    const p = C.newPiece('Pieza nueva'); p.mapaTempo = [{ tick: 0, bpm: S.bpm || 120 }]; p.mapaCompas = [{ tick: 0, num: S.sig || 4, den: 4 }];
    p.pistas.push(C.newTrack(p, 'Melodía', { instrumento: { tipo: 'gm', programa: 0, banco: 0 } }));
    return p;
  }
  const prevRestored = SN.Hooks.restored;
  SN.Hooks.restored = function () { prevRestored.apply(this, arguments); const before = PT.saved; loadFromState(); if (PT.saved !== before && S.view === 'score') render(); };

  /* =================== audio =================== */
  function outNode() {
    if (PT.out.startsWith('track:')) { const t = SN.getTrack(PT.out.slice(6)); if (t) return SN.ch(t).input; }
    return (SN.buses.score || Object.values(SN.buses)[0]).input;
  }
  const player = window.SoliSynth.Player(ctx, outNode);
  PT.player = player;
  player.onEnd = () => { renderTop(); };
  const segs = () => C.tempoSegs(piece());
  PT.posTick = () => (player.playing ? C.secToTick(segs(), player.pos()) : PT.pos);
  async function play(from = PT.pos) {
    if (S.playing) SN.pause();
    const sg = segs();
    const loop = PT.loop.on ? { s: C.tickToSec(sg, PT.loop.s), e: C.tickToSec(sg, PT.loop.e) } : null;
    await player.start(piece(), C.tickToSec(sg, from), { loop, metro: PT.metro || !!PT.recording, countIn: PT.recording && PT.countIn ? 1 : 0 });
    renderTop(); tick();
  }
  function stop(toStart = false) {
    if (PT.recording) finishRecording();
    if (player.playing) { PT.pos = PT.posTick(); player.stop(); } else if (toStart) PT.pos = PT.loop.on ? PT.loop.s : 0;
    renderTop(); PT.redraw?.();
  }
  PT.play = play; PT.stop = stop;
  PT.togglePlay = () => (player.playing ? stop() : play());
  PT.seek = (t) => { PT.pos = Math.max(0, Math.round(t)); if (player.playing) play(PT.pos); else { PT.redraw?.(); renderTop(); PT.scoreFollow?.(); } };
  let raf = 0;
  function tick() {
    cancelAnimationFrame(raf);
    if (!player.playing || S.view !== 'score') { PT.redraw?.(); return; }
    const t = PT.posTick();
    const lcd = $('#pt-lcd'); if (lcd) { lcd.firstChild.textContent = PT.fmtPos(t); lcd.lastChild.textContent = PT.fmtTime(t); }
    PT.follow?.(t); PT.redraw?.(true); PT.scoreFollow?.(t);
    raf = requestAnimationFrame(tick);
  }
  PT.preview = (m, vel = 100) => { const t = track(); if (!t) return; ctx.resume(); window.SoliSynth.preview(ctx, outNode(), piece(), t, m, vel); };

  /* =================== MIDI: grabar y paso a paso =================== */
  PT.midiNote = (on, d1, d2) => {
    if (S.view !== 'score') return false;
    const t = track(); if (!t) return true;
    const m = clamp(d1 + (window.SonoraInstrument?.state.octave || 0) * 12, 0, 127);
    if (on) liveOn(m, d2); else liveOff(m);
    if (on && PT.recording) PT.recording.open.set(m, { tick: PT.posTick(), vel: d2 });
    if (!on && PT.recording) { const o = PT.recording.open.get(m); if (o) { PT.recording.open.delete(m); PT.recording.notes.push({ tick: o.tick, dur: Math.max(Q / 64, PT.posTick() - o.tick), tono: m, vel: o.vel }); } }
    if (on && !PT.recording && (PT.step || PT.entry)) stepInsert(m, d2);
    return true;
  };
  PT.midiCC = (cc, v) => { if (S.view !== 'score' || !PT.recording) return false; PT.recording.cc.push({ tick: Math.round(PT.posTick()), cc, valor: v }); return false; };
  const live = new Map();
  function liveOn(m, vel) { const t = track(); if (!t) return; ctx.resume(); live.get(m)?.stop(ctx.currentTime); const v = window.SoliSynth.voiceFor(piece(), t, null)(ctx, outNode(), m, vel, ctx.currentTime + 0.003, 30); live.set(m, v); PT.keysDown = new Set(live.keys()); PT.redraw?.(); }
  function liveOff(m) { live.get(m)?.stop(ctx.currentTime); live.delete(m); PT.keysDown = new Set(live.keys()); PT.redraw?.(); }
  PT.liveOn = liveOn; PT.liveOff = liveOff;
  let stepChord = { at: 0, tick: -1 };
  /** Paso a paso: inserta en el cursor con la duración de la cuadrícula (o la elegida en la entrada de notas) y avanza. */
  function stepInsert(m, vel = 96) {
    const t = track(); if (!t || t.bloqueada) return;
    const now = performance.now(), dur = PT.entry ? PT.entryLen() : PT.gridTicks(PT.cursor);
    const chord = now - stepChord.at < 70 && stepChord.tick >= 0;
    const at = chord ? stepChord.tick : PT.cursor;
    const n = { id: C.newId(piece()), tick: at, dur, tono: m, vel: vel || 96, voz: 1, pentagrama: 1 };
    PT.exec(C.cmdNotes(t.id, { add: [n] }, 'Paso a paso'));
    PT.sel = new Set([n.id]); stepChord = { at: now, tick: at };
    if (!chord) PT.cursor = at + dur;
    PT.redraw?.(); PT.scrollToTick?.(PT.cursor);
  }
  PT.stepInsert = stepInsert;
  async function startRecording() {
    const t = track(); if (!t) return toast('Crea una pista primero');
    if (t.bloqueada) return toast('La pista está bloqueada');
    PT.recording = { track: t.id, open: new Map(), notes: [], cc: [] };
    await play(PT.pos); renderTop();
    toast(PT.countIn ? 'Cuenta atrás… y graba (toca el teclado MIDI)' : 'Grabando: toca el teclado MIDI');
  }
  function finishRecording() {
    const R = PT.recording; if (!R) return; PT.recording = null;
    const end = PT.posTick();
    for (const [m, o] of R.open) R.notes.push({ tick: o.tick, dur: Math.max(Q / 64, end - o.tick), tono: m, vel: o.vel });
    const p = piece(), t = C.trackById(p, R.track); if (!t) return;
    let notes = R.notes.filter((n) => n.tick >= 0).map((n) => ({ id: C.newId(p), tick: Math.round(n.tick), dur: Math.round(n.dur), tono: n.tono, vel: n.vel, voz: 1, pentagrama: 1 }));
    if (PT.recQuant && notes.length) notes = C.quantize(notes, PT.gridTicks(), { fuerza: 1, modo: 'inicio' });
    if (!notes.length && !R.cc.length) { toast('No se grabó ninguna nota'); renderTop(); return; }
    H().begin('Grabar');
    PT.exec(C.cmdNotes(t.id, { add: notes }, 'Grabar'));
    if (R.cc.length) PT.exec(C.cmdSet((pp) => C.trackById(pp, t.id), 'eventosCC', t.eventosCC, [...t.eventosCC, ...R.cc].sort((a, b) => a.tick - b.tick)));
    H().end();
    PT.sel = new Set(notes.map((n) => n.id));
    toast(`✓ Grabadas ${notes.length} notas en «${t.nombre}»`); renderTop();
  }
  PT.toggleRecord = () => (PT.recording ? stop() : startRecording());

  /* =================== edición común =================== */
  PT.editNotes = (label, fn, notes = PT.selected()) => {
    const t = track(); if (!t || !notes.length) return false;
    if (t.bloqueada) { toast('La pista está bloqueada'); return false; }
    const after = fn(notes.map((n) => ({ ...n })));
    PT.exec(C.cmdNotes(t.id, { mod: after.map((a, i) => ({ before: notes[i], after: a })) }, label));
    return true;
  };
  PT.deleteSel = () => { const t = track(), ns = PT.selected(); if (!t || !ns.length || t.bloqueada) return; PT.exec(C.cmdNotes(t.id, { del: ns }, 'Borrar notas')); PT.sel.clear(); };
  PT.copy = (cut = false) => { const ns = PT.selected(); if (!ns.length) return; const s0 = Math.min(...ns.map((n) => n.tick)); PT.clipboard = { notes: ns.map((n) => ({ ...n, tick: n.tick - s0 })), len: Math.max(...ns.map((n) => n.tick + n.dur)) - s0 }; if (cut) PT.deleteSel(); toast(`${cut ? 'Cortadas' : 'Copiadas'} ${ns.length} notas`); };
  PT.paste = (at = PT.snap(PT.posTick()), free = false) => {
    const cb = PT.clipboard, t = track(); if (!cb || !t || t.bloqueada) return;
    const base = free ? at : PT.snap(at);
    const add = cb.notes.map((n) => ({ ...n, id: C.newId(piece()), tick: base + n.tick }));
    PT.exec(C.cmdNotes(t.id, { add }, 'Pegar')); PT.sel = new Set(add.map((n) => n.id));
  };
  PT.duplicate = () => {
    const ns = PT.selected(), t = track(); if (!ns.length || !t || t.bloqueada) return;
    const s0 = Math.min(...ns.map((n) => n.tick)), e0 = Math.max(...ns.map((n) => n.tick + n.dur)), g = PT.gridTicks(e0);
    const len = PT.grid === 'libre' ? e0 - s0 : Math.ceil((e0 - s0) / g) * g;
    const add = ns.map((n) => ({ ...n, id: C.newId(piece()), tick: n.tick + len }));
    PT.exec(C.cmdNotes(t.id, { add }, 'Duplicar')); PT.sel = new Set(add.map((n) => n.id));
  };
  PT.selectAll = () => { PT.sel = new Set((track()?.notas || []).map((n) => n.id)); PT.redraw?.(); renderInspector(); PT.markScoreSel?.(); };
  PT.select = (ids, add = false) => { if (!add) PT.sel.clear(); ids.forEach((i) => PT.sel.add(i)); PT.redraw?.(); renderInspector(); PT.markScoreSel?.(); };
  /** Clic en una nota de la partitura (o de otra pista): la pista pasa a ser la activa. */
  PT.selectNoteId = (id, add = false) => { const f = PT.findNote(id); if (!f) return; if (f.t.id !== PT.trackId) { PT.trackId = f.t.id; PT.sel.clear(); renderTrackList(); } PT.select([id], add); PT.scrollToNote?.(f.n); };
  PT.setTrack = (id) => { if (PT.trackId === id) return; PT.trackId = id; PT.sel.clear(); renderTrackList(); renderInspector(); PT.redraw?.(); };

  /* =================== diálogos =================== */
  function modal(title, body, actions) {
    const m = el('div', { class: 'modal pt-modal' });
    const close = () => m.remove();
    const card = el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, title), el('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: close }, '✕')), body, el('div', { class: 'modal-actions' }, actions(close)));
    m.append(card); m.addEventListener('pointerdown', (e) => { if (e.target === m) close(); });
    m.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
    document.body.append(m); (card.querySelector('input, select, button.primary') || card).focus?.();
    return { m, close };
  }
  PT.modal = modal;
  const field = (label, input, hint) => el('label', { class: 'pt-field' }, el('span', {}, label), input, hint ? el('small', {}, hint) : null);
  PT.quantizeDialog = () => {
    const ns = PT.selected().length ? PT.selected() : track()?.notas || [];
    if (!ns.length) return toast('No hay notas que cuantizar');
    const f = el('input', { type: 'range', min: 0, max: 100, value: 100 }), w = el('input', { type: 'range', min: 5, max: 100, value: 100 }), sw = el('input', { type: 'range', min: 0, max: 75, value: 0 });
    const modo = el('select', {}, el('option', { value: 'inicio' }, 'Solo el inicio'), el('option', { value: 'ambos' }, 'Inicio y duración'));
    const lab = el('p', { class: 'pt-hint' });
    const vals = () => ({ fuerza: f.value / 100, ventana: w.value / 100, swing: sw.value / 100, modo: modo.value });
    const orig = ns.map((n) => ({ ...n })); let previewing = false;
    const apply = () => { const v = vals(); lab.textContent = `Cuadrícula ${PT.grid}${PT.gridMod !== 'normal' ? ' ' + PT.gridMod : ''} · fuerza ${f.value}% · ventana ${w.value}% · swing ${sw.value}% · ${ns.length} notas`; return C.quantize(orig, PT.gridTicks(), v); };
    const pv = () => { const after = apply(); const t = track(); const m = new Map(after.map((a) => [a.id, a])); t.notas = t.notas.map((n) => (m.has(n.id) ? { ...m.get(n.id) } : n)); C.sortNotes(t); previewing = true; PT.ver++; PT.redraw?.(); };
    const undoPv = () => { if (!previewing) return; const t = track(); const m = new Map(orig.map((a) => [a.id, a])); t.notas = t.notas.map((n) => (m.has(n.id) ? { ...m.get(n.id) } : n)); C.sortNotes(t); previewing = false; PT.ver++; PT.redraw?.(); };
    [f, w, sw, modo].forEach((x) => x.addEventListener('input', pv));
    apply(); pv();
    const d = modal('Cuantizar', el('div', { class: 'pt-form' }, field('Fuerza', f, '100 % = exacto a la cuadrícula'), field('Ventana', w, 'Solo mueve notas a esta distancia de la línea'), field('Swing', sw), field('Qué se ajusta', modo), lab, el('p', { class: 'pt-hint' }, 'Vista previa en vivo en el piano roll. La cuadrícula es la elegida arriba.')),
      (close) => [el('button', { class: 'btn', onclick: () => { undoPv(); close(); } }, 'Cancelar'), el('button', { class: 'btn primary', onclick: () => { undoPv(); PT.editNotes('Cuantizar', () => apply(), ns); close(); toast('✓ Cuantizado'); } }, 'Cuantizar')]);
    d.m.addEventListener('remove', undoPv);
  };
  PT.humanizeDialog = () => {
    const ns = PT.selected().length ? PT.selected() : track()?.notas || [];
    if (!ns.length) return toast('No hay notas');
    const tk = el('input', { type: 'number', min: 0, max: 2000, value: 20 }), vv = el('input', { type: 'number', min: 0, max: 60, value: 10 });
    modal('Humanizar', el('div', { class: 'pt-form' }, field('Tiempo ± (en milésimas de negra)', tk), field('Velocity ±', vv), el('p', { class: 'pt-hint' }, `${ns.length} notas. Se puede deshacer (Ctrl+Z).`)),
      (close) => [el('button', { class: 'btn', onclick: close }, 'Cancelar'), el('button', { class: 'btn primary', onclick: () => { PT.editNotes('Humanizar', (x) => C.humanize(x, { ticks: Math.round(+tk.value * Q / 1000), vel: +vv.value, seed: Date.now() & 0xffff }), ns); close(); toast('✓ Humanizado'); } }, 'Humanizar')]);
  };

  /* =================== importar =================== */
  let worker = null, wid = 0; const pending = new Map();
  PT.worker = () => {
    if (!worker) { worker = new Worker('js/score-worker.js'); worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data); } }; worker.onerror = (e) => { console.warn('worker', e.message); }; }
    return worker;
  };
  PT.call = (msg, transfer) => new Promise((res) => { const id = ++wid; pending.set(id, res); PT.worker().postMessage({ ...msg, id }, transfer || []); });
  async function importFiles(files) {
    const list = [...files].filter((f) => /\.(mid|midi|kar|musicxml|xml|mxl|soli-pieza|json)$/i.test(f.name));
    if (!list.length) return toast('Usa archivos .mid, .midi, .musicxml, .xml, .mxl o .soli-pieza');
    for (const f of list) {
      if (f.size > 20 * 1024 * 1024) { reportModal({ archivo: f.name, error: `Pesa ${(f.size / 1048576).toFixed(1)} MB: el máximo es 20 MB.` }); continue; }
      setSave('Importando ' + f.name + '…');
      const buf = await f.arrayBuffer();
      const r = await PT.call({ type: 'import', name: f.name, buf }, [buf]);
      if (!r.ok) { reportModal({ archivo: f.name, error: r.error }); setSave(''); continue; }
      const p = C.loadSoliPieza(C.canonical(r.piece));
      const cur = piece(), blank = cur && cur.meta.titulo === 'Pieza nueva' && !cur.pistas.some((t) => t.notas.length) && !(PT.hist.get(cur)?.u.length);
      if (blank) PT.pieces[PT.cur] = p; else { PT.pieces.push(p); PT.cur = PT.pieces.length - 1; } PT.trackId = p.pistas.find((t) => t.notas.length)?.id || p.pistas[0]?.id; PT.sel.clear();
      PT.sx = 0; PT.sy = null; PT.pos = 0; PT.ver++;
      fitLoop(); render(); requestAnimationFrame(() => PT.fitView?.()); clearTimeout(persistT); persistT = setTimeout(persist, 900);
      reportModal(r.report);
    }
  }
  PT.importFiles = importFiles;
  function fitLoop() { const e = C.endTick(piece()); const bs = barsCache(); const last = bs.find((b) => b.start + b.len >= e) || bs[bs.length - 1]; PT.loop = { on: false, s: 0, e: Math.max(last.start + last.len, 4 * Q) }; }
  function reportModal(rep) {
    const list = (t, xs, cls) => (xs?.length ? el('section', { class: 'pt-rep ' + cls }, el('h3', {}, t), el('ul', {}, xs.map((x) => el('li', {}, x)))) : null);
    const body = rep.error ? el('div', { class: 'pt-rep err' }, el('p', {}, rep.error), el('p', { class: 'pt-hint' }, 'No se creó ninguna pieza. La aplicación sigue funcionando.'))
      : el('div', { class: 'pt-reps' }, list('Lo que se importó', rep.importado, 'ok'), list('Lo que se aproximó', rep.aproximado, 'aprox'), list('Lo que se ignoró', rep.ignorado, 'ign'), list('Avisos', rep.avisos, 'warn'));
    const d = modal((rep.error ? 'No se pudo importar ' : 'Informe de importación · ') + rep.archivo, body, (close) => [
      rep.error ? null : el('button', { class: 'btn', onclick: () => SN.download(new Blob([C.reportText(rep)], { type: 'text/plain' }), 'informe-' + rep.archivo.replace(/\.[^.]+$/, '') + '.txt') }, 'Guardar informe'),
      el('button', { class: 'btn primary', onclick: close }, rep.error ? 'Entendido' : 'Listo')]);
    if (!rep.error) d.m.querySelector('.modal-card').classList.add('wide');
  }
  PT.reportModal = reportModal;

  /* =================== exportar y congelar =================== */
  const safeName = (s) => (s || 'pieza').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'pieza';
  async function exportAs(fmt) {
    const p = piece(), nm = safeName(p.meta.titulo);
    if (fmt === 'soli') { SN.download(new Blob([C.saveSoliPieza(p)], { type: 'application/json' }), nm + '.soli-pieza'); return `${nm}.soli-pieza (sin pérdidas)`; }
    const ppq = +($('#pt-ppq')?.value || 960);
    const r = await PT.call({ type: 'export', fmt, piece: C.canonical(p), ppq });
    if (!r.ok) throw new Error(r.error);
    SN.download(new Blob([r.data], { type: r.mime }), nm + (fmt === 'mid' ? '.mid' : fmt === 'mxl' ? '.mxl' : '.musicxml'));
    return fmt === 'mid' ? `MIDI formato 1 · ${ppq} PPQ` : fmt === 'mxl' ? 'MusicXML comprimido (.mxl)' : 'MusicXML 4.0';
  }
  PT.exportAs = exportAs;
  function exportDialog() {
    const ppq = el('select', { id: 'pt-ppq' }, [96, 192, 240, 384, 480, 960, 1920].map((v) => el('option', { value: v, selected: v === 960 }, v + ' PPQ' + (v === 960 ? ' (como tu biblioteca de leitmotivs)' : ''))));
    const b = (fmt, t, d2) => { const x = el('button', { class: 'btn pt-exp' }, el('span', { class: 'lbl' }, el('b', {}, t), el('small', {}, d2))); SoliUI.bind(x, () => exportAs(fmt), { busy: 'Exportando…', done: (r) => r }); return x; };
    modal('Exportar «' + piece().meta.titulo + '»', el('div', { class: 'pt-form' },
      b('mid', 'MIDI (.mid)', 'Para tu DAW de escritorio (BBC Discover, LABS, Kontakt…)'), field('Resolución del MIDI', ppq),
      b('musicxml', 'MusicXML (.musicxml)', 'Para MuseScore, Sibelius, Finale, Dorico'), b('mxl', 'MusicXML comprimido (.mxl)', 'Igual, en un archivo más pequeño'),
      b('soli', 'Soli (.soli-pieza)', 'Todo, sin pérdidas'),
      el('p', { class: 'pt-hint' }, 'Audio (WAV): usa «Congelar a audio».')), (close) => [el('button', { class: 'btn primary', onclick: close }, 'Listo')]);
  }
  async function freeze(opts) {
    const p = piece(), nm = p.meta.titulo || 'Pieza';
    const results = [];
    const go = async (tracks, label) => {
      const buf = await window.SoliSynth.render(p, { tracks, sampleRate: 48000 });
      const id = SN.addBuffer(label, buf, 'Partitura');
      if (opts.download) SN.download(Engine.encodeWav(buf, 24), safeName(label) + '.wav');
      results.push({ id, buf, label });
    };
    if (opts.stems) for (const t of p.pistas.filter((x) => x.notas.length && !x.mute)) await go([t.id], `${nm} · ${t.nombre}`);
    else await go(null, nm);
    SN.renderLibrary();
    if (opts.arrange) {
      SN.commit();
      for (const r of results) { const t = SN.createTrack(r.label, { role: 'score' }); t.clips.push(SN.makeClip(r.id, 0)); }
      SN.renderAll();
    }
    return results;
  }
  PT.freeze = freeze;
  function freezeDialog() {
    const dl = el('input', { type: 'checkbox', checked: true }), ar = el('input', { type: 'checkbox' }), st = el('input', { type: 'checkbox' });
    const go = el('button', { class: 'btn primary' }, el('span', { class: 'lbl' }, 'Congelar'));
    const d = modal('Congelar a audio', el('div', { class: 'pt-form' },
      el('p', {}, 'Renderiza la pieza a WAV 48 kHz / 24 bits con sus instrumentos. Queda en la biblioteca (categoría «Partitura») lista para un cue de Función, una canción de Live o el Arreglo.'),
      el('label', { class: 'check' }, dl, 'Descargar el WAV'), el('label', { class: 'check' }, st, 'Un archivo por pista (stems)'), el('label', { class: 'check' }, ar, 'Ponerlo también en el Arreglo (pista nueva)'),
      el('p', { class: 'pt-hint' }, 'Para el espectáculo usa el audio congelado: es lo más fiable.')), (close) => [el('button', { class: 'btn', onclick: close }, 'Cancelar'), go]);
    go.onclick = () => SoliUI.run(go, async () => { const r = await freeze({ download: dl.checked, arrange: ar.checked, stems: st.checked }); SoliUI.finish(d.m, { title: `Listo: ${r.length} audio${r.length > 1 ? 's' : ''} congelado${r.length > 1 ? 's' : ''}`, detail: r.map((x) => `${x.label} · ${x.buf.duration.toFixed(2).replace('.', ',')} s`).join(' · ') + ' — en Biblioteca → Partitura' + (ar.checked ? ' y en el Arreglo' : '') }); return 'Congelado'; }, { busy: 'Renderizando…', toast: false });
  }

  /* =================== interfaz =================== */
  const root = $('#view-score');
  function ib(label, title, onclick, cls = '') { return el('button', { class: 'btn pt-b ' + cls, title, 'aria-label': title, onclick }, label); }
  function renderTop() {
    const bar = $('#pt-top'); if (!bar) return;
    const p = piece(); if (!p) return;
    const pieceSel = el('select', { class: 'pt-piece', 'aria-label': 'Pieza', title: 'Pieza abierta' }, PT.pieces.map((x, i) => el('option', { value: i, selected: i === PT.cur }, x.meta.titulo || 'Pieza ' + (i + 1))), el('option', { value: 'new' }, '+ Pieza nueva'), PT.pieces.length > 1 ? el('option', { value: 'del' }, 'Eliminar esta pieza…') : null);
    pieceSel.onchange = () => {
      const v = pieceSel.value; stop();
      if (v === 'new') { PT.pieces.push(starterPiece()); PT.cur = PT.pieces.length - 1; }
      else if (v === 'del') { if (confirm(`¿Eliminar la pieza «${p.meta.titulo}»? (no se puede deshacer)`)) { PT.pieces.splice(PT.cur, 1); PT.cur = Math.max(0, PT.cur - 1); } }
      else PT.cur = +v;
      PT.trackId = piece().pistas[0]?.id; PT.sel.clear(); PT.pos = 0; PT.sx = 0; PT.sy = null; PT.ver++; fitLoop(); persist(); render();
    };
    const fileIn = el('input', { type: 'file', multiple: true, accept: '.mid,.midi,.kar,.musicxml,.xml,.mxl,.soli-pieza', hidden: true, onchange: () => { importFiles(fileIn.files); fileIn.value = ''; } });
    const t = PT.posTick();
    const views = el('div', { class: 'pt-seg', role: 'tablist', 'aria-label': 'Vista' }, [['roll', 'Piano roll'], ['score', 'Partitura'], ['split', 'Dividida']].map(([v, l]) => el('button', { role: 'tab', 'aria-selected': PT.view === v ? 'true' : 'false', class: PT.view === v ? 'on' : '', onclick: () => { PT.view = v; layoutMain(); renderTop(); } }, l)));
    bar.replaceChildren(
      el('div', { class: 'pt-grp' }, pieceSel, ib('Importar…', 'Importar MIDI, MusicXML o MXL (o arrastra el archivo aquí)', () => fileIn.click()), fileIn,
        ib('Exportar…', 'Exportar MIDI, MusicXML o .soli-pieza', exportDialog), ib('Congelar a audio', 'Renderizar a WAV para Live, Función o el Arreglo', freezeDialog)),
      views,
      el('div', { class: 'pt-grp pt-trans' },
        ib('⏮', 'Ir al inicio (Inicio)', () => { PT.seek(PT.loop.on ? PT.loop.s : 0); PT.cursor = PT.pos; }),
        ib(player.playing ? '⏸' : '▶', player.playing ? 'Pausa (Espacio)' : 'Reproducir (Espacio)', () => PT.togglePlay(), player.playing ? 'on' : ''),
        ib('⏹', 'Parar', () => stop(true)),
        ib('●', PT.recording ? 'Parar grabación' : 'Grabar desde el teclado MIDI (R)', () => PT.toggleRecord(), 'rec' + (PT.recording ? ' on' : '')),
        ib('⟳', 'Bucle (L): arrastra en la regla para marcarlo', () => { PT.loop.on = !PT.loop.on; if (player.playing) play(PT.posTick()); renderTop(); PT.redraw?.(); }, PT.loop.on ? 'on' : ''),
        ib('𝅘𝅥', 'Metrónomo', () => { PT.metro = !PT.metro; player.setMetro(PT.metro); renderTop(); }, PT.metro ? 'on' : ''),
        ib('1·2', 'Cuenta atrás de un compás al grabar', () => { PT.countIn = !PT.countIn; renderTop(); }, PT.countIn ? 'on' : ''),
        el('div', { id: 'pt-lcd', class: 'pt-lcd mono', title: 'Compás.tiempo.tick · minutos:segundos' }, el('b', {}, PT.fmtPos(t)), el('span', {}, PT.fmtTime(t)))),
      el('div', { class: 'pt-grp' },
        ib('Paso a paso', 'Paso a paso: cada nota del teclado MIDI (o de las teclas A W S E D F T G Y H U J K) se escribe en el cursor y avanza', () => { PT.step = !PT.step; if (PT.step) { PT.entry = false; PT.cursor = PT.snap(PT.pos); } renderTop(); PT.redraw?.(); }, PT.step ? 'on' : ''),
        ib('Entrada de notas (N)', 'Escribir notas como en MuseScore: letras A–G, duración con 1–7, punto, 0 silencio', () => PT.toggleEntry(), PT.entry ? 'on' : ''),
        el('span', { id: 'pt-save', class: 'pt-save', 'aria-live': 'polite' }, PT.savedLabel || '')));
  }
  PT.renderTop = renderTop;
  PT.entryLen = () => Math.round(PT.entryDur * (PT.entryDot ? 1.5 : 1));
  PT.toggleEntry = () => { PT.entry = !PT.entry; if (PT.entry) { PT.step = false; PT.cursor = PT.snap(PT.pos); if (PT.view === 'roll') PT.view = 'split'; layoutMain(); toast('Entrada de notas: letras A–G · 1–7 duración · . puntillo · 0 silencio · ↑↓ semitono · Ctrl+↑↓ octava · N para salir'); } renderTop(); PT.redraw?.(); PT.renderScore?.(); };

  /* ---------- lista de pistas y propiedades de la pieza ---------- */
  function instSelect(t) {
    const s = el('select', { class: 'pt-inst', 'aria-label': 'Instrumento de ' + t.nombre, title: 'Instrumento (General MIDI)' });
    s.append(el('option', { value: 'perc', selected: t.instrumento?.tipo === 'percusion' }, 'Percusión (canal 10)'));
    C.GM_FAMILIAS.forEach((fam, fi) => s.append(el('optgroup', { label: fam }, C.GM.slice(fi * 8, fi * 8 + 8).map((nm, k) => el('option', { value: fi * 8 + k, selected: t.instrumento?.tipo !== 'percusion' && (t.instrumento?.programa || 0) === fi * 8 + k }, `${fi * 8 + k + 1}. ${nm}`)))));
    s.onchange = () => { const v = s.value; PT.exec(C.cmdSet((pp) => C.trackById(pp, t.id), 'instrumento', t.instrumento, v === 'perc' ? { tipo: 'percusion', programa: 0, banco: 128 } : { tipo: 'gm', programa: +v, banco: 0 }, 'Instrumento')); };
    return s;
  }
  function renderTrackList() {
    const box = $('#pt-tracks'); if (!box) return;
    const p = piece(); if (!p) return;
    const set = (t, k, v, label) => PT.exec(C.cmdSet((pp) => C.trackById(pp, t.id), k, t[k], v, label));
    const rows = p.pistas.map((t, i) => {
      const name = el('input', { class: 'pt-tname', value: t.nombre, 'aria-label': 'Nombre de la pista', onchange: () => set(t, 'nombre', name.value.trim() || t.nombre, 'Renombrar pista') });
      const tg = (k, l, title) => el('button', { class: 'pt-tg' + (t[k] ? ' on' : ''), title, 'aria-pressed': t[k] ? 'true' : 'false', onclick: (e) => { e.stopPropagation(); set(t, k, !t[k], title); } }, l);
      const vol = el('input', { type: 'range', min: 0, max: 127, value: t.volumen ?? 100, title: 'Volumen', 'aria-label': 'Volumen', onchange: () => set(t, 'volumen', +vol.value, 'Volumen') });
      const pan = el('input', { type: 'range', min: -100, max: 100, value: Math.round((t.pan || 0) * 100), title: 'Panorama', 'aria-label': 'Panorama', onchange: () => set(t, 'pan', +pan.value / 100, 'Panorama') });
      const ch = el('select', { title: 'Canal MIDI', 'aria-label': 'Canal MIDI', onchange: () => set(t, 'canal', +ch.value, 'Canal') }, Array.from({ length: 16 }, (_, k) => el('option', { value: k, selected: (t.canal | 0) === k }, 'Canal ' + (k + 1))));
      const tr = el('select', { title: 'Transposición (instrumentos transpositores): cambia cómo se escribe, no cómo suena', 'aria-label': 'Transposición', onchange: () => { const [s2, o] = tr.value.split(',').map(Number); set(t, 'transposicion', { semitonos: s2, octava: o }, 'Transposición'); } },
        [['0,0', 'En Do (sin transposición)'], ['-2,0', 'En Si♭ (trompeta, clarinete, saxo soprano)'], ['-7,0', 'En Fa (corno, corno inglés)'], ['-9,0', 'En Mi♭ (saxo alto)'], ['-2,-1', 'En Si♭ octava baja (saxo tenor)'], ['-9,-1', 'En Mi♭ octava baja (saxo barítono)'], ['-3,0', 'En La (clarinete en La)'], ['0,-1', 'Octava baja (guitarra, contrabajo)'], ['0,1', 'Octava alta (flautín, glockenspiel)']]
          .map(([v, l]) => el('option', { value: v, selected: `${t.transposicion?.semitonos || 0},${t.transposicion?.octava || 0}` === v }, l)));
      const staves = el('select', { title: 'Pentagramas en la partitura', 'aria-label': 'Pentagramas', onchange: () => set(t, 'pentagramas', +staves.value, 'Pentagramas') }, [1, 2].map((k) => el('option', { value: k, selected: (t.pentagramas || 1) === k }, k === 1 ? '1 pentagrama' : '2 pentagramas (piano)')));
      const del = el('button', { class: 'pt-tg', title: 'Eliminar pista', onclick: (e) => { e.stopPropagation(); if (p.pistas.length < 2) return toast('La pieza necesita al menos una pista'); if (t.notas.length && !confirm(`¿Eliminar «${t.nombre}» y sus ${t.notas.length} notas? (Ctrl+Z la recupera)`)) return; PT.exec(C.cmdRemoveTrack(p, t.id)); if (PT.trackId === t.id) PT.trackId = p.pistas[0]?.id; } }, '✕');
      const up = el('button', { class: 'pt-tg', title: 'Subir pista', disabled: i === 0, onclick: (e) => { e.stopPropagation(); PT.exec(C.cmdMoveTrack(i, i - 1)); } }, '↑');
      const row = el('div', { class: 'pt-trk' + (t.id === track()?.id ? ' sel' : ''), style: `--c:${t.color}`, onpointerdown: (e) => { if (!e.target.closest('input,select,button')) PT.setTrack(t.id); } },
        el('div', { class: 'pt-trow' }, el('i', { class: 'pt-sw' }), name, tg('mute', 'M', 'Silenciar'), tg('solo', 'S', 'Solo'), tg('bloqueada', '🔒', 'Bloquear (no se puede editar)')),
        el('div', { class: 'pt-trow' }, instSelect(t)),
        t.id === track()?.id ? el('div', { class: 'pt-tmore' }, el('div', { class: 'pt-trow' }, el('small', {}, 'Vol'), vol, el('small', {}, 'Pan'), pan), el('div', { class: 'pt-trow' }, ch, staves), el('div', { class: 'pt-trow' }, tr), el('div', { class: 'pt-trow' }, up, del, el('small', { class: 'pt-count' }, `${t.notas.length} notas`))) : el('small', { class: 'pt-count' }, `${t.notas.length} notas`));
      return row;
    });
    const add = el('button', { class: 'btn pt-add', onclick: () => { const t = C.newTrack(p, 'Pista ' + (p.pistas.length + 1)); PT.exec(C.cmdAddTrack(t)); PT.setTrack(t.id); } }, '+ Pista');
    box.replaceChildren(el('div', { class: 'pt-tlist', role: 'list' }, rows), add, pieceProps());
  }
  PT.renderTrackList = renderTrackList;
  function pieceProps() {
    const p = piece();
    const setP = (key, v, label) => PT.exec(C.cmdSet((pp) => pp, key, p[key], v, label));
    const setM = (k, v) => PT.exec(C.cmdSet((pp) => pp.meta, k, p.meta[k], v, 'Datos de la pieza'));
    const title = el('input', { value: p.meta.titulo, 'aria-label': 'Título', onchange: () => { setM('titulo', title.value.trim() || 'Sin título'); renderTop(); } });
    const bpm = el('input', { type: 'number', min: 10, max: 400, step: 0.01, value: C.bpmAt(p, 0), 'aria-label': 'Tempo inicial', onchange: () => { const m = p.mapaTempo.filter((x) => x.tick > 0); setP('mapaTempo', [{ tick: 0, bpm: clamp(+bpm.value || 120, 10, 400) }, ...m], 'Tempo'); } });
    const s0 = C.sigAt(p, 0);
    const sig = el('select', { 'aria-label': 'Compás inicial', onchange: () => { const [n, d] = sig.value.split('/').map(Number); setP('mapaCompas', [{ tick: 0, num: n, den: d }, ...p.mapaCompas.filter((x) => x.tick > 0)], 'Compás'); } },
      ['2/4', '3/4', '4/4', '5/4', '6/4', '3/8', '6/8', '7/8', '9/8', '12/8', '2/2', '3/2'].map((v) => el('option', { value: v, selected: v === `${s0.num}/${s0.den}` }, v)));
    const k0 = C.keyAt(p, 0);
    const key = el('select', { 'aria-label': 'Tonalidad', title: 'Tonalidad: decide cómo se escriben las notas negras (♯ o ♭)', onchange: () => { const v = key.value; const rest = p.mapaTonalidad.filter((x) => x.tick > 0); if (v === '') setP('mapaTonalidad', rest, 'Tonalidad'); else { const [f, mo] = v.split(':'); setP('mapaTonalidad', [{ tick: 0, fifths: +f, modo: mo }, ...rest], 'Tonalidad'); } } },
      el('option', { value: '', selected: !k0 }, 'Sin tonalidad (♯)'), ...['mayor', 'menor'].flatMap((mo) => Array.from({ length: 15 }, (_, i) => i - 7).map((f) => el('option', { value: `${f}:${mo}`, selected: k0 && k0.fifths === f && k0.modo === mo }, C.keyName(f, mo)))));
    const motif = el('input', { value: p.meta.motivo || '', placeholder: 'C', 'aria-label': 'Motivo', onchange: () => setM('motivo', motif.value) });
    const variant = el('input', { value: p.meta.variante || '', placeholder: 'C1', 'aria-label': 'Variante', onchange: () => setM('variante', variant.value) });
    const used = el('input', { value: p.meta.usadoEn || '', placeholder: 'SFX-02-01', 'aria-label': 'Usado en', onchange: () => setM('usadoEn', used.value) });
    const sf = el('select', { 'aria-label': 'Sonido de los instrumentos', title: 'Instrumentos sintetizados de Soli o un SoundFont (.sf2) tuyo' }, el('option', { value: '' }, 'Sintetizados de Soli (sin descargas)'));
    window.SonoraExt?.libsIndex().then((libs) => { libs.filter((l) => l.kind === 'sf2').forEach((l) => sf.append(el('option', { value: l.id, selected: p.soundfont === l.id }, 'SoundFont: ' + l.name))); sf.append(el('option', { value: 'open' }, 'Abrir un .sf2…')); }).catch(() => {});
    const sfIn = el('input', { type: 'file', accept: '.sf2', hidden: true, onchange: async () => { const f = sfIn.files[0]; if (!f) return; try { const r = await window.SonoraExt.storeLib(f.name.replace(/\.sf2$/i, ''), 'sf2', f.name, { [f.name]: f }); setP('soundfont', r.id, 'SoundFont'); toast('✓ SoundFont «' + r.name + '» listo'); } catch (e) { toast('No se pudo abrir: ' + e.message); } } });
    sf.onchange = () => { if (sf.value === 'open') { sfIn.click(); sf.value = p.soundfont || ''; return; } setP('soundfont', sf.value || undefined, 'SoundFont'); };
    const out = el('select', { 'aria-label': 'Salida', title: 'Por dónde suena: un bus del mezclador o una pista (con sus efectos)', onchange: () => { PT.out = out.value; player.chains.clear(); if (player.playing) play(PT.posTick()); } },
      el('option', { value: 'bus:score', selected: PT.out === 'bus:score' }, 'Bus Score · música'), ...S.tracks.map((t) => el('option', { value: 'track:' + t.id, selected: PT.out === 'track:' + t.id }, 'Pista: ' + t.name)));
    const recQ = el('input', { type: 'checkbox', checked: !!PT.recQuant, onchange: () => { PT.recQuant = recQ.checked; } });
    return el('details', { class: 'pt-props', open: true }, el('summary', {}, 'Pieza'),
      field('Título', title), el('div', { class: 'pt-2' }, field('Tempo', bpm), field('Compás', sig)), field('Tonalidad', key),
      el('div', { class: 'pt-3' }, field('Motivo', motif), field('Variante', variant), field('Usado en', used)),
      field('Sonido', sf), sfIn, field('Salida', out), el('label', { class: 'check' }, recQ, 'Cuantizar al grabar'),
      el('p', { class: 'pt-hint' }, 'Cambios de tempo y de compás a mitad de pieza: carril «Tempo» del piano roll y botón derecho en la regla.'));
  }

  /* ---------- inspector ---------- */
  function renderInspector() {
    const box = $('#pt-insp'); if (!box) return;
    const p = piece(), t = track(); if (!p || !t) { box.replaceChildren(); return; }
    const ns = PT.selected();
    if (!ns.length) {
      box.replaceChildren(el('h3', {}, 'Inspector'), el('p', { class: 'pt-hint' }, 'Selecciona una nota para editar su inicio, duración, tono y velocity con números.'),
        el('p', { class: 'pt-hint' }, PT.entry ? `Entrada de notas · cursor en ${PT.fmtPos(PT.cursor)} · duración ${durName(PT.entryLen())}` : PT.step ? `Paso a paso · cursor en ${PT.fmtPos(PT.cursor)}` : ''));
      return;
    }
    const n = ns[0], multi = ns.length > 1;
    const sp = C.noteSpelling(p, t, n);
    const num = (label, val, fn, attrs = {}) => { const i = el('input', { type: 'number', value: val, ...attrs }); i.onchange = () => fn(+i.value); return field(label, i); };
    const mod = (label, f) => PT.editNotes(label, (xs) => xs.map(f), ns);
    const posIn = el('input', { value: PT.fmtPos(n.tick), 'aria-label': 'Inicio (compás.tiempo.tick)', title: 'compás.tiempo.tick (960 por tiempo)' });
    posIn.onchange = () => { const m = posIn.value.match(/^(\d+)(?:[.,:](\d+))?(?:[.,:](\d+))?$/); if (!m) return renderInspector(); const bs = C.bars(p, (+m[1] + 1) * 8 * Q); const b = bs[+m[1] - 1]; if (!b) return; const tk = b.start + ((+m[2] || 1) - 1) * Q * 4 / b.den + Math.round((+m[3] || 0) * Q / 960); const d = tk - n.tick; mod('Mover', (x) => ({ ...x, tick: Math.max(0, x.tick + d) })); };
    const trSel = el('select', { 'aria-label': 'Mover a la pista' }, p.pistas.map((x) => el('option', { value: x.id, selected: x.id === t.id }, x.nombre)));
    trSel.onchange = () => { const to = trSel.value; if (to === t.id) return; H().begin('Cambiar de pista'); PT.exec(C.cmdNotes(t.id, { del: ns })); PT.exec(C.cmdNotes(to, { add: ns })); H().end(); PT.trackId = to; renderTrackList(); };
    box.replaceChildren(el('h3', {}, multi ? `${ns.length} notas` : 'Nota ' + C.nameES(sp)),
      field('Inicio', posIn, multi ? 'Mueve todas' : 'tick ' + n.tick),
      num('Duración (ticks, negra = 20160)', n.dur, (v) => mod('Duración', (x) => ({ ...x, dur: Math.max(1, Math.round(v)) })), { min: 1 }),
      el('div', { class: 'pt-2' }, num('Tono (MIDI)', n.tono, (v) => { const d = Math.round(v) - n.tono; mod('Tono', (x) => { const y = { ...x, tono: clamp(x.tono + d, 0, 127) }; if (!y.deletreoManual) delete y.deletreo; return y; }); }, { min: 0, max: 127 }),
        num('Velocity', n.vel, (v) => mod('Velocity', (x) => ({ ...x, vel: clamp(Math.round(v), 1, 127) })), { min: 1, max: 127 })),
      el('div', { class: 'pt-2' }, num('Voz', n.voz || 1, (v) => mod('Voz', (x) => ({ ...x, voz: clamp(Math.round(v), 1, 4) })), { min: 1, max: 4 }),
        num('Pentagrama', n.pentagrama || 1, (v) => mod('Pentagrama', (x) => ({ ...x, pentagrama: clamp(Math.round(v), 1, 2), pentagramaFijo: true })), { min: 1, max: 2 })),
      field('Deletreo', el('div', { class: 'pt-seg' },
        el('button', { title: 'Escribir con sostenido', onclick: () => PT.respell('sharp') }, '♯'), el('button', { title: 'Escribir con bemol', onclick: () => PT.respell('flat') }, '♭'),
        el('button', { title: 'Enarmonía (la otra forma)', onclick: () => PT.respell(null) }, '⇄'), el('button', { title: 'Automático (según la tonalidad)', onclick: () => PT.respell('auto') }, 'Auto')), (n.deletreoManual ? 'Fijado a mano' : 'Automático')),
      field('Pista', trSel));
  }
  PT.renderInspector = renderInspector;
  PT.respell = (mode) => {
    const p = piece(), t = track();
    PT.editNotes('Deletreo', (xs) => xs.map((x) => {
      if (mode === 'auto') { const y = { ...x }; delete y.deletreo; delete y.deletreoManual; return y; }
      const cur = C.noteSpelling(p, t, x); const d = mode ? C.enharmonic(cur, mode) : C.enharmonic(cur);
      return { ...x, deletreo: d, deletreoManual: true };
    }));
  };
  const DN = [[4 * Q * 1.5, 'redonda con puntillo'], [4 * Q, 'redonda'], [3 * Q, 'blanca con puntillo'], [2 * Q, 'blanca'], [1.5 * Q, 'negra con puntillo'], [Q, 'negra'], [0.75 * Q, 'corchea con puntillo'], [Q / 2, 'corchea'], [Q / 4, 'semicorchea'], [Q / 8, 'fusa'], [Q / 16, 'semifusa']];
  const durName = (t) => (DN.find(([v]) => v === t) || [0, t + ' ticks'])[1];
  PT.durName = durName;

  /* ---------- estructura de la vista ---------- */
  function layoutMain() {
    root.dataset.view = PT.view;
    PT.layoutRoll?.(); PT.renderScore?.();
  }
  PT.layoutMain = layoutMain;
  function render() {
    loadFromState();
    if (!root.firstChild) {
      root.append(
        el('div', { id: 'pt-top', class: 'pt-top', role: 'toolbar', 'aria-label': 'Partitura' }),
        el('div', { class: 'pt-body' },
          el('aside', { id: 'pt-tracks', class: 'pt-side', 'aria-label': 'Pistas' }),
          el('div', { class: 'pt-main' }, el('div', { id: 'pt-roll', class: 'pt-roll' }), el('div', { id: 'pt-score', class: 'pt-score' })),
          el('aside', { id: 'pt-insp', class: 'pt-insp', 'aria-label': 'Inspector' })),
        el('div', { class: 'pt-drop', 'aria-hidden': 'true' }, 'Suelta aquí MIDI, MusicXML o MXL'));
      root.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); root.classList.add('dragover'); } });
      root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('dragover'); });
      root.addEventListener('drop', (e) => { root.classList.remove('dragover'); if (e.dataTransfer.files?.length) { e.preventDefault(); importFiles(e.dataTransfer.files); } });
      PT.buildRoll?.($('#pt-roll')); PT.buildScore?.($('#pt-score'));
    }
    if (!PT.trackId || !track()) PT.trackId = piece()?.pistas[0]?.id || null;
    renderTop(); renderTrackList(); renderInspector(); layoutMain();
  }
  PT.render = render;

  /* ---------- teclado ---------- */
  const TYPING = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14 };
  function onKey(e) {
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    if (e.target.closest?.('.pt-modal')) return true;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? H()?.redo() : H()?.undo(); return true; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); H()?.redo(); return true; }
    if (mod && k.toLowerCase() === 'a') { e.preventDefault(); PT.selectAll(); return true; }
    if (mod && k.toLowerCase() === 'c') { e.preventDefault(); PT.copy(); return true; }
    if (mod && k.toLowerCase() === 'x') { e.preventDefault(); PT.copy(true); return true; }
    if (mod && k.toLowerCase() === 'v') { e.preventDefault(); PT.paste(PT.mouseTick != null && PT.mouseIn ? PT.mouseTick : PT.posTick(), e.altKey); return true; }
    if (mod && k.toLowerCase() === 'd') { e.preventDefault(); PT.duplicate(); return true; }
    if (mod && k.toLowerCase() === 'q') { e.preventDefault(); if (PT.selected().length) PT.editNotes('Cuantizar', (x) => C.quantize(x, PT.gridTicks())); return true; }
    if (mod && k.toLowerCase() === 's') { e.preventDefault(); persist(); toast('✓ Guardado'); return true; }
    if (mod && (k === 'ArrowUp' || k === 'ArrowDown') && PT.entry) { e.preventDefault(); return PT.entryKey(e); }
    if (mod) return false;
    if (k === ' ') { e.preventDefault(); PT.togglePlay(); return true; }
    if (k === 'Home') { PT.seek(PT.loop.on ? PT.loop.s : 0); PT.cursor = PT.pos; return true; }
    if (k === 'n' || k === 'N') { PT.toggleEntry(); return true; }
    if (PT.entry && PT.entryKey(e)) return true;
    if (PT.step && !e.repeat && TYPING[k.toLowerCase()] != null) { const base = 60 + (PT.stepOct || 0) * 12; stepInsert(base + TYPING[k.toLowerCase()], 96); PT.preview(base + TYPING[k.toLowerCase()]); return true; }
    if (PT.step && (k === 'z' || k === 'x')) { PT.stepOct = clamp((PT.stepOct || 0) + (k === 'x' ? 1 : -1), -4, 4); toast('Octava ' + (4 + PT.stepOct)); return true; }
    if (PT.step && k === 'Backspace') { const t = track(), last = t?.notas.filter((n) => n.tick + n.dur === PT.cursor); if (last?.length) { PT.exec(C.cmdNotes(t.id, { del: last }, 'Borrar paso')); PT.cursor = Math.min(...last.map((n) => n.tick)); } e.preventDefault(); return true; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); PT.deleteSel(); return true; }
    if (k === 'Escape') { PT.sel.clear(); PT.redraw?.(); renderInspector(); PT.markScoreSel?.(); return true; }
    if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); const d = (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1); PT.editNotes('Transponer', (xs) => C.transpose(xs, d)); return true; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); const sgn = k === 'ArrowRight' ? 1 : -1; const d = e.shiftKey ? sgn : sgn * PT.gridTicks(); PT.editNotes('Mover', (xs) => { const m0 = Math.min(...xs.map((x) => x.tick)); const dd = Math.max(-m0, d); return xs.map((x) => ({ ...x, tick: x.tick + dd })); }); return true; }
    if (k === 'r' || k === 'R') { PT.toggleRecord(); return true; }
    if (k === 'l' || k === 'L') { PT.loop.on = !PT.loop.on; if (player.playing) play(PT.posTick()); renderTop(); PT.redraw?.(); return true; }
    if (k === 'q' || k === 'Q') { PT.quantizeDialog(); return true; }
    if (PT.toolKey?.(k)) return true;
    if (k === '+' || k === '=') { PT.zoom?.(1.25); return true; }
    if (k === '-') { PT.zoom?.(1 / 1.25); return true; }
    if (/^[0-9]$/.test(k)) return false; // cambiar de vista con los números
    return true; // el resto de atajos globales no aplica aquí
  }

  SN.Views.score = { render() { render(); }, onKey, modKeys: true };
  // al salir de la vista, la Partitura deja de sonar
  document.addEventListener('click', (e) => { const b = e.target.closest?.('#views [data-view]'); if (b && b.dataset.view !== 'score' && player.playing) stop(); }, true);
})();
