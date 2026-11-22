'use strict';
/* =========================================================================
 * SOLI — Acciones y Pads
 *  SonoraActions: registro común de acciones (botones) y controles
 *  (faders 0–1). Lo usan los pads, MIDI, el control del celular y OSC.
 *  SonoraPads: 16 pads (2 bancos de 8, como el AKAI MPK mini) con
 *  funciones asignables, muestras one‑shot / loop / mantener.
 * ========================================================================= */
const SonoraActions = (() => {
  const actions = new Map(), controls = new Map();
  const define = (id, a) => { actions.set(id, { id, group: 'General', ...a }); };
  const defineControl = (id, c) => { controls.set(id, { id, group: 'General', ...c }); };
  function run(id, arg, value = 1, isOff = false) {
    const a = actions.get(id); if (!a) return false;
    if (isOff && !a.onRelease) return true;
    try { (isOff ? a.onRelease : a.run)(arg, value); } catch (e) { console.warn('acción', id, e); }
    return true;
  }
  function setControl(id, v) { const c = controls.get(id); if (c) { try { c.set(Math.max(0, Math.min(1, v))); } catch (e) { console.warn('control', id, e); } } }
  function getControl(id) { const c = controls.get(id); try { return c?.get ? Math.max(0, Math.min(1, c.get())) : null; } catch (e) { return null; } }
  return { define, defineControl, run, setControl, getControl, actions, controls, list: () => [...actions.values()], listControls: () => [...controls.values()] };
})();

(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx, ROLES } = SN;
  const A = SonoraActions;
  const lib = () => Object.values(S.buffers).filter((b) => !b.hidden).map((b) => [b.id, b.name]);

  /* ---------- acciones del estudio y de la función ---------- */
  A.define('none', { name: '— Sin asignar —' });
  A.define('sample', { name: 'Reproducir sonido', group: 'Sonido', arg: { type: 'select', label: 'Sonido', options: lib }, run: (id, v = 1) => {
    const b = S.buffers[id] || S.buffers[String(id).replace(/@\d+$/, '@' + S.bpm)]; if (!b) return toast('Sonido no encontrado');
    ctx.resume(); const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b.buffer; g.gain.value = 0.3 + 0.7 * (v || 1); s.connect(g); g.connect(SN.buses.sfx.input); s.start();
  } });
  A.define('cue-go', { name: 'GO (siguiente cue)', group: 'Función', run: () => SonoraProduction.go() });
  A.define('cue-fade', { name: 'Fundir todo (3 s)', group: 'Función', run: () => SonoraProduction.show.active.forEach((a) => { a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.8); try { a.src.stop(ctx.currentTime + 3); } catch (e) { /* */ } }) });
  A.define('cue-panic', { name: 'Pánico (cortar todo)', group: 'Función', run: () => { SonoraProduction.silenceAll(); window.SonoraLive?.stop(); stopAllPads(0.03); } });
  A.define('cue-fire', { name: 'Disparar cue…', group: 'Función', arg: { type: 'select', label: 'Cue', options: () => (S.production?.cues || []).map((c) => [c.code, `${c.code} · ${c.effect}`]) }, run: (code) => { const c = S.production?.cues.find((x) => x.code === code); if (c) SonoraProduction.fire(c); } });
  A.define('transport', { name: 'Play / pausa del arreglo', group: 'Estudio', run: () => (S.playing ? SN.pause() : SN.play()) });
  A.define('scene', { name: 'Lanzar escena de Sesión', group: 'Estudio', arg: { type: 'select', label: 'Escena', options: () => Array.from({ length: S.scenes }, (_, i) => [i, 'Escena ' + (i + 1)]) }, run: (i) => SN.launchScene(+i) });
  A.define('bus-mute', { name: 'Silenciar categoría', group: 'Mezcla', arg: { type: 'select', label: 'Bus', options: () => ROLES.map((r) => [r.id, r.name]) }, run: (r) => { S.buses[r].mute = !S.buses[r].mute; SN.applyBus(r); SN.renderAll(); } });
  let taps = [];
  A.define('tap', { name: 'Tap tempo', group: 'Estudio', run: () => {
    const now = performance.now(); taps = taps.filter((t) => now - t < 2500); taps.push(now);
    if (taps.length >= 3) { const d = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); const bpm = Math.round(60000 / d); if (bpm >= 40 && bpm <= 240) { $('#bpm').value = bpm; $('#bpm').dispatchEvent(new Event('change')); } }
  } });
  /* transporte */
  const tUI = () => SN.updateTransportUI();
  A.define('play', { name: 'Reproducir', group: 'Transporte', run: () => SN.play() });
  A.define('stop', { name: 'Detener (2.ª vez: al inicio)', group: 'Transporte', run: () => SN.stop() });
  A.define('record', { name: 'Grabar on/off', group: 'Transporte', run: () => SN.toggleRecord() });
  A.define('loop', { name: 'Bucle on/off', group: 'Transporte', run: () => { S.loop.on = !S.loop.on; tUI(); } });
  A.define('metronome', { name: 'Metrónomo on/off', group: 'Transporte', run: () => { S.metronome = !S.metronome; S.nextClick = Math.ceil(SN.curBeat() - 1e-6); tUI(); } });
  A.define('bar-back', { name: 'Un compás atrás', group: 'Transporte', run: () => SN.seek(Math.max(0, (Math.ceil(SN.curBeat() / S.sig - 0.05) - 1) * S.sig)) });
  A.define('bar-fwd', { name: 'Un compás adelante', group: 'Transporte', run: () => SN.seek((Math.floor(SN.curBeat() / S.sig + 0.05) + 1) * S.sig) });
  A.define('home', { name: 'Ir al inicio', group: 'Transporte', run: () => SN.seek(S.loop.on ? S.loop.start : 0) });
  A.define('undo', { name: 'Deshacer', group: 'Transporte', run: () => SN.undo() });
  A.define('redo', { name: 'Rehacer', group: 'Transporte', run: () => SN.redo() });
  /* pistas (la seleccionada) */
  const selT = () => SN.getTrack(S.selTrack) || S.tracks[0];
  const stepTrack = (d) => { if (!S.tracks.length) return; const i = S.tracks.indexOf(selT()); SN.selectTrack(S.tracks[(i + d + S.tracks.length) % S.tracks.length].id); toast('Pista: ' + selT().name); };
  const flip = (k) => { const t = selT(); if (!t || !SN.Hooks.canEdit(t)) return; t[k] = !t[k]; if (k !== 'arm') SN.applyAll(); SN.renderAll(); };
  A.define('track-next', { name: 'Pista siguiente', group: 'Pistas', run: () => stepTrack(1) });
  A.define('track-prev', { name: 'Pista anterior', group: 'Pistas', run: () => stepTrack(-1) });
  A.define('track-mute', { name: 'Mute de la pista', group: 'Pistas', run: () => flip('mute') });
  A.define('track-solo', { name: 'Solo de la pista', group: 'Pistas', run: () => flip('solo') });
  A.define('track-arm', { name: 'Armar la pista para grabar', group: 'Pistas', run: () => flip('arm') });
  const volOf = (v) => (v <= 0.01 ? -60 : -40 + v * 46), volBack = (db) => (db <= -60 ? 0 : (db + 40) / 46);
  let mixRedraw = 0;
  const redrawMix = () => { clearTimeout(mixRedraw); mixRedraw = setTimeout(() => { if (S.view === 'mixer' || S.view === 'arrange') SN.renderAll(); }, 120); };
  const setTrackVol = (t, v) => { if (!t || !SN.Hooks.canEdit(t)) return; t.volDb = volOf(v); SN.applyTrack(t); redrawMix(); };
  A.defineControl('track-vol', { name: 'Pista seleccionada · volumen', group: 'Pistas', set: (v) => setTrackVol(selT(), v), get: () => volBack(selT()?.volDb ?? -60) });
  A.defineControl('track-pan', { name: 'Pista seleccionada · paneo', group: 'Pistas', set: (v) => { const t = selT(); if (!t || !SN.Hooks.canEdit(t)) return; t.pan = Math.round((v * 2 - 1) * 100) / 100; SN.applyTrack(t); redrawMix(); }, get: () => ((selT()?.pan ?? 0) + 1) / 2 });
  for (let n = 1; n <= 8; n++) A.defineControl(`track${n}-vol`, { name: `Pista ${n} · volumen`, group: 'Pistas', set: (v) => setTrackVol(S.tracks[n - 1], v), get: () => volBack(S.tracks[n - 1]?.volDb ?? -60) });
  /* instrumento */
  const I = () => window.SonoraInstrument;
  A.define('inst-next', { name: 'Sonido siguiente', group: 'Instrumento', run: () => I()?.stepPreset(1) });
  A.define('inst-prev', { name: 'Sonido anterior', group: 'Instrumento', run: () => I()?.stepPreset(-1) });
  A.define('inst-preset', { name: 'Elegir sonido…', group: 'Instrumento', arg: { type: 'select', label: 'Sonido', options: () => Object.entries(I()?.PRESETS || {}).map(([id, p]) => [id, p.name]) }, run: (id) => I()?.setPreset(id) });
  A.define('arp-toggle', { name: 'Arpegiador on/off', group: 'Instrumento', run: () => I()?.toggleArp() });
  A.define('oct-up', { name: 'Octava +', group: 'Instrumento', run: () => I()?.shiftOctave(1) });
  A.define('oct-down', { name: 'Octava −', group: 'Instrumento', run: () => I()?.shiftOctave(-1) });
  A.define('inst-sustain', { name: 'Sustain (mientras se mantiene)', group: 'Instrumento', run: () => I()?.setSustain(true), onRelease: () => I()?.setSustain(false) });
  A.define('inst-rec', { name: 'Grabar el instrumento on/off', group: 'Instrumento', run: () => I()?.toggleRec() });
  /* vistas */
  const VIEWS = [['arrange', 'Arreglo'], ['mixer', 'Mezcla'], ['editor', 'Editor'], ['master', 'Máster'], ['instrument', 'Instrumento'], ['stems', 'Separar'], ['production', 'Producción'], ['design', 'Diseño'], ['show', 'Función'], ['live', 'Live']];
  A.define('view', { name: 'Ir a la vista…', group: 'Vistas', arg: { type: 'select', label: 'Vista', options: () => VIEWS }, run: (v) => SN.setView(v) });

  A.defineControl('master', { name: 'Volumen máster', group: 'Mezcla', set: (v) => { S.master.outDb = -24 + v * 36; SN.master.apply(S.master); }, get: () => (S.master.outDb + 24) / 36 });
  ROLES.forEach((r) => A.defineControl('bus:' + r.id, { name: 'Bus ' + r.name, group: 'Mezcla', set: (v) => { S.buses[r.id].volDb = volOf(v); SN.applyBus(r.id); redrawMix(); }, get: () => volBack(S.buses[r.id].volDb) }));
  A.defineControl('instrument-cutoff', { name: 'Instrumento · filtro', group: 'Instrumento', set: (v) => { if (I()) I().state.over.cutoff = 200 * Math.pow(80, v); }, get: () => Math.log((I()?.state.over.cutoff || 3000) / 200) / Math.log(80) });
  A.defineControl('instrument-volume', { name: 'Instrumento · volumen', group: 'Instrumento', set: (v) => { if (I()) I().state.over.gain = 0.02 + v * 0.58; }, get: () => (((I()?.state.over.gain ?? 0.3) - 0.02) / 0.58) });

  /* ---------- pads ---------- */
  const COLORS = ['#8b6cff', '#34d399', '#f472b6', '#fbbf24', '#60a5fa', '#fb923c', '#f43f5e', '#22d3ee'];
  const LAYERS = 4;
  function defaults() {
    const P = (label, action, arg, color, o = {}) => ({ label, action, arg: arg ?? null, color, mode: 'oneshot', role: 'sfx', vol: 0.9, layer: 1, choke: false, fade: 0.08, ...o });
    const lib = (n) => `lib:${n}@100`;
    return {
      pads: [
        // Banco A: efectos de sonido (cada uno en su capa; pueden sonar a la vez)
        P('Impacto', 'sample', lib('Impacto Cinemático'), '#f43f5e'), P('Whoosh', 'sample', lib('Whoosh'), '#22d3ee'), P('Riser', 'sample', lib('Riser 4s'), '#f472b6'), P('Downlifter', 'sample', lib('Downlifter'), '#60a5fa'),
        P('Braaam', 'sample', lib('Braaam'), '#fb923c'), P('Sub Drop', 'sample', lib('Sub Drop'), '#8b6cff'), P('Drone', 'sample', lib('Drone Oscuro'), '#475569', { mode: 'toggle', layer: 2, role: 'amb', fade: 2 }), P('Campanas', 'sample', lib('Campanas'), '#fbbf24', { layer: 2, role: 'amb' }),
        // Banco B: control
        P('GO', 'cue-go', null, '#10b981'), P('Fundir', 'cue-fade', null, '#60a5fa'), P('Pánico', 'cue-panic', null, '#f43f5e'), P('▶ / ❚❚', 'transport', null, '#94a3b8'),
        P('Live ▶/■', 'live-toggle', null, '#34d399'), P('Sig. sección', 'live-next-section', null, '#fbbf24'), P('Repetir', 'live-repeat', null, '#fb923c'), P('Parar pads', 'pads-stop', null, '#475569'),
      ],
      layers: Array.from({ length: LAYERS }, () => ({ vol: 1 })),
      // AKAI MPK mini: banco A = notas 36–43, banco B = 44–51 (canal 10). Perillas K1–K8 = CC 70–77.
      notes: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [36 + i, i])),
      map: [['master'], ['track-vol'], ['bus:sfx'], ['bus:amb'], ['pad-layer:1'], ['pad-layer:2'], ['live-seq'], ['live-guide']].map(([target], i) => ({ kind: 'cc', ch: 0, num: 70 + i, target, mode: 'abs' })),
      padChannel: 10,
    };
  }
  function pads() {
    if (!(S.pads && S.pads.pads?.length === 16)) S.pads = defaults();
    const P = S.pads;
    // proyectos anteriores: «ccs» → mapa MIDI general; campos nuevos de los pads
    if (!P.map) { P.map = Object.entries(P.ccs || {}).map(([num, target]) => (target.startsWith('action:') ? { kind: 'cc', ch: 0, num: +num, target: target.split(':')[1], arg: target.split(':')[2] ?? null, mode: 'button' } : { kind: 'cc', ch: 0, num: +num, target, mode: 'abs' })); delete P.ccs; }
    if (!P.layers) P.layers = Array.from({ length: LAYERS }, () => ({ vol: 1 }));
    P.pads.forEach((p) => { if (p.vol == null) Object.assign(p, { vol: 0.9, layer: 1, choke: false, fade: 0.08 }); });
    return P;
  }
  const playingPads = new Map();
  const layerVol = (L) => pads().layers[(L || 1) - 1]?.vol ?? 1;
  function playSample(i, vel) {
    const P = pads(), p = P.pads[i], b = S.buffers[p.arg] || S.buffers[String(p.arg).replace(/@\d+$/, '@' + S.bpm)];
    if (!b) return toast(`Pad ${i + 1}: sonido no encontrado`);
    const cur = playingPads.get(i);
    if (p.mode === 'toggle' && cur) { stopPad(i); return; }
    if (cur && p.mode !== 'oneshot') stopPad(i);
    if (p.choke) for (const [j] of playingPads) if (j !== i && P.pads[j].layer === p.layer) stopPad(j);
    ctx.resume();
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b.buffer; s.loop = p.mode === 'toggle';
    const base = (0.3 + 0.7 * vel) * (p.vol ?? 0.9);
    g.gain.value = base * layerVol(p.layer); s.connect(g); g.connect((SN.buses[p.role] || SN.buses.sfx).input); s.start();
    const entry = { s, g, base, layer: p.layer || 1 }; playingPads.set(i, entry);
    s.onended = () => { if (playingPads.get(i) === entry) { playingPads.delete(i); light(i, false); } };
    light(i, true);
  }
  function stopPad(i, fade) {
    const e = playingPads.get(i); if (!e) return;
    const f = fade ?? pads().pads[i]?.fade ?? 0.08;
    e.g.gain.cancelScheduledValues(ctx.currentTime); e.g.gain.setValueAtTime(e.g.gain.value, ctx.currentTime); e.g.gain.linearRampToValueAtTime(0, ctx.currentTime + f);
    try { e.s.stop(ctx.currentTime + f + 0.05); } catch (err) { /* */ }
    playingPads.delete(i); light(i, false);
  }
  function stopAllPads(fade) { [...playingPads.keys()].forEach((i) => stopPad(i, fade)); }
  function stopLayer(L) { for (const [i, e] of [...playingPads]) if (e.layer === +L) stopPad(i); }
  function setLayerVol(L, v) {
    const P = pads(); P.layers[L - 1].vol = v;
    for (const e of playingPads.values()) if (e.layer === L) e.g.gain.setTargetAtTime(e.base * v, ctx.currentTime, 0.02);
    document.querySelectorAll(`.layer-fader[data-l="${L}"] input`).forEach((n) => { if (document.activeElement !== n) n.value = v; });
  }
  A.define('pads-stop', { name: 'Parar todos los pads', group: 'Pads', run: () => stopAllPads(0.4) });
  A.define('pad-layer-stop', { name: 'Parar una capa de pads', group: 'Pads', arg: { type: 'select', label: 'Capa', options: () => Array.from({ length: LAYERS }, (_, i) => [i + 1, 'Capa ' + (i + 1)]) }, run: (L) => stopLayer(+L) });
  A.define('pad-trigger', { name: 'Tocar un pad', group: 'Pads', arg: { type: 'select', label: 'Pad', options: () => pads().pads.map((p, i) => [i, `${i < 8 ? 'A' : 'B'}${(i % 8) + 1} · ${p.label}`]) }, run: (i, v) => trigger(+i, v || 1), onRelease: (i) => trigger(+i, 0, true) });
  for (let L = 1; L <= LAYERS; L++) A.defineControl('pad-layer:' + L, { name: `Pads · capa ${L}`, group: 'Pads', set: (v) => setLayerVol(L, v), get: () => layerVol(L) });
  function trigger(i, vel = 1, isOff = false) {
    const p = pads().pads[i]; if (!p) return;
    if (!isOff) flash(i);
    if (p.action === 'sample') { if (isOff) { if (p.mode === 'hold') stopPad(i, Math.max(0.2, p.fade || 0)); } else playSample(i, vel); return; }
    A.run(p.action, p.arg, vel, isOff);
  }
  function flash(i) { document.querySelectorAll(`.pad[data-i="${i}"]`).forEach((n) => { n.classList.add('hit'); setTimeout(() => n.classList.remove('hit'), 140); }); }
  function light(i, on) { document.querySelectorAll(`.pad[data-i="${i}"]`).forEach((n) => n.classList.toggle('playing', on)); }

  /* ---------- panel ---------- */
  let editing = false, editIdx = null;
  function panel() {
    const box = el('div', { class: 'pads-panel' });
    const draw = () => {
      box.innerHTML = '';
      const P = pads();
      box.append(el('div', { class: 'pads-head' }, el('span', { class: 'hint' }, editing ? 'Toca un pad para configurarlo' : 'Toca, usa el AKAI MPK mini o el celular'),
        el('span', { class: 'grow' }),
        el('button', { class: 'btn small' + (editing ? ' on' : ''), onclick: () => { editing = !editing; editIdx = null; draw(); } }, editing ? 'Listo' : '✎ Asignar'),
        el('button', { class: 'btn small ghost', onclick: () => window.SonoraMIDI?.openSettings() }, '🎹 MIDI')));
      if (window.SonoraKits) box.append(SonoraKits.bar(draw));
      const banks = el('div', { class: 'pad-banks' });
      [0, 1].forEach((bank) => {
        const g = el('div', { class: 'pad-bank' }, el('div', { class: 'mini' }, bank ? 'Banco B' : 'Banco A'));
        const grid = el('div', { class: 'pad-grid' });
        // el MPK mini numera los pads de abajo hacia arriba: 5‑8 arriba, 1‑4 abajo
        [4, 5, 6, 7, 0, 1, 2, 3].forEach((k) => {
          const i = bank * 8 + k, p = P.pads[i], noteNum = Object.entries(P.notes).find(([, v]) => v === i)?.[0];
          const n = el('button', { class: 'pad' + (playingPads.has(i) ? ' playing' : '') + (editIdx === i ? ' sel' : ''), 'data-i': i, style: `--pc:${p.color}` },
            el('b', {}, p.label || '—'), el('small', {}, `${bank ? 'B' : 'A'}${k + 1}${noteNum ? ' · ' + noteNum : ''}`));
          n.addEventListener('pointerdown', (e) => { e.preventDefault(); if (editing) { editIdx = i; draw(); return; } trigger(i, 1); });
          n.addEventListener('pointerup', () => { if (!editing) trigger(i, 0, true); });
          grid.append(n);
        });
        g.append(grid); banks.append(g);
      });
      box.append(banks);
      // capas: cada capa suena encima de las otras, con su propio volumen (perillas K5/K6 por defecto)
      box.append(el('div', { class: 'pad-layers' }, P.layers.map((ly, li) => {
        const L = li + 1, r = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: ly.vol });
        r.oninput = () => setLayerVol(L, +r.value); r.onchange = () => SN.commit();
        return el('div', { class: 'layer-fader', 'data-l': L }, el('span', { class: 'mini' }, 'Capa ' + L), r, el('button', { class: 'icon-btn ghost', title: 'Parar los pads de esta capa', onclick: () => stopLayer(L) }, '■'));
      })));
      if (editing && editIdx != null) box.append(editor(editIdx, draw));
    };
    draw();
    return box;
  }
  function editor(i, redraw) {
    const p = pads().pads[i];
    const save = () => { SN.commit(); redraw(); };
    const label = el('input', { value: p.label || '', placeholder: 'Nombre' }); label.addEventListener('keydown', (e) => e.stopPropagation()); label.onchange = () => { p.label = label.value; save(); };
    const groups = {}; A.list().forEach((a) => (groups[a.group] = groups[a.group] || []).push(a));
    const act = el('select', {}, Object.entries(groups).map(([g, xs]) => el('optgroup', { label: g }, xs.map((a) => el('option', { value: a.id, selected: p.action === a.id }, a.name)))));
    act.onchange = () => { p.action = act.value; p.arg = null; const a = A.actions.get(p.action); if (!p.label || p.label === '—') p.label = a?.name.split(' (')[0]; save(); };
    const a = A.actions.get(p.action);
    let argEl = null;
    if (a?.arg) { const s = el('select', {}, el('option', { value: '' }, '— elegir —'), a.arg.options().map(([v, n]) => el('option', { value: v, selected: String(p.arg) === String(v) }, n))); s.onchange = () => { p.arg = s.value; if (p.action === 'sample') p.label = S.buffers[s.value]?.name?.slice(0, 14) || p.label; save(); }; argEl = el('label', { class: 'field' }, el('span', {}, a.arg.label), s); }
    const mode = p.action === 'sample' ? el('label', { class: 'field' }, el('span', {}, 'Modo'), (() => { const s = el('select', {}, [['oneshot', 'Una vez'], ['toggle', 'Loop (on/off)'], ['hold', 'Mientras se mantiene']].map(([v, n]) => el('option', { value: v, selected: p.mode === v }, n))); s.onchange = () => { p.mode = s.value; save(); }; return s; })()) : null;
    let sound = null;
    if (p.action === 'sample') {
      const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: p.vol ?? 0.9 }); vol.onchange = () => { SN.commit(); p.vol = +vol.value; };
      const sel = (val, opts, f) => { const x = el('select', {}, opts.map(([v, n]) => el('option', { value: v, selected: String(val) === String(v) }, n))); x.onchange = () => { SN.commit(); f(x.value); redraw(); }; return x; };
      sound = el('div', { class: 'pad-sound' },
        el('label', { class: 'field' }, el('span', {}, 'Volumen'), vol),
        el('label', { class: 'field' }, el('span', {}, 'Capa'), sel(p.layer || 1, Array.from({ length: LAYERS }, (_, k) => [k + 1, 'Capa ' + (k + 1)]), (v) => { p.layer = +v; })),
        el('label', { class: 'field' }, el('span', {}, 'Al parar'), sel(p.fade ?? 0.08, [[0.03, 'Corte seco'], [0.08, 'Rápido'], [0.5, 'Fundido 0,5 s'], [2, 'Fundido 2 s'], [5, 'Fundido 5 s']], (v) => { p.fade = +v; })),
        el('label', { class: 'field' }, el('span', {}, 'Categoría'), sel(p.role || 'sfx', ROLES.map((r) => [r.id, r.name]), (v) => { p.role = v; })),
        el('label', { class: 'check', title: 'Al tocar este pad se cortan los demás de la misma capa' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = !!p.choke; c.onchange = () => { SN.commit(); p.choke = c.checked; }; return c; })(), el('span', {}, 'Exclusivo en su capa')));
    }
    const colors = el('div', { class: 'swatches' }, COLORS.concat(['#10b981', '#475569']).map((c) => el('button', { class: 'sw' + (p.color === c ? ' on' : ''), style: `--pc:${c}`, onclick: () => { p.color = c; save(); } })));
    return el('div', { class: 'pad-editor' }, el('div', { class: 'mini' }, `Pad ${i < 8 ? 'A' : 'B'}${(i % 8) + 1}`), el('label', { class: 'field' }, el('span', {}, 'Nombre'), label), el('label', { class: 'field' }, el('span', {}, 'Función'), act), argEl, mode, sound, colors,
      el('button', { class: 'btn small ghost', onclick: () => window.SonoraMIDI?.learnPad(i, redraw) }, '🎹 Aprender nota MIDI'));
  }
  SN.Hooks.restored = ((prev) => () => { prev(); })(SN.Hooks.restored);
  window.SonoraPads = { panel, trigger, pads, stopAllPads, stopLayer, setLayerVol, defaults, LAYERS };
})();

window.SonoraActions = SonoraActions;
