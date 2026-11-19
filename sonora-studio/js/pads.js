'use strict';
/* =========================================================================
 * SONORA STUDIO — Acciones y Pads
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
  return { define, defineControl, run, setControl, actions, controls, list: () => [...actions.values()], listControls: () => [...controls.values()] };
})();

(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx, ROLES } = SN;
  const A = SonoraActions;
  const lib = () => Object.values(S.buffers).filter((b) => !b.hidden).map((b) => [b.id, b.name]);

  /* ---------- acciones del estudio y de la función ---------- */
  A.define('none', { name: '— Sin asignar —' });
  A.define('sample', { name: 'Reproducir sonido', group: 'Sonido', arg: { type: 'select', label: 'Sonido', options: lib } });
  A.define('cue-go', { name: 'GO (siguiente cue)', group: 'Función', run: () => SonoraProduction.go() });
  A.define('cue-fade', { name: 'Fundir todo (3 s)', group: 'Función', run: () => SonoraProduction.show.active.forEach((a) => { a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.8); try { a.src.stop(ctx.currentTime + 3); } catch (e) { /* */ } }) });
  A.define('cue-panic', { name: 'Pánico (cortar todo)', group: 'Función', run: () => { SonoraProduction.silenceAll(); window.SonoraLive?.stop(); stopAllPads(); } });
  A.define('cue-fire', { name: 'Disparar cue…', group: 'Función', arg: { type: 'select', label: 'Cue', options: () => (S.production?.cues || []).map((c) => [c.code, `${c.code} · ${c.effect}`]) }, run: (code) => { const c = S.production?.cues.find((x) => x.code === code); if (c) SonoraProduction.fire(c); } });
  A.define('transport', { name: 'Play / pausa del arreglo', group: 'Estudio', run: () => (S.playing ? SN.pause() : SN.play()) });
  A.define('scene', { name: 'Lanzar escena de Sesión', group: 'Estudio', arg: { type: 'select', label: 'Escena', options: () => Array.from({ length: S.scenes }, (_, i) => [i, 'Escena ' + (i + 1)]) }, run: (i) => SN.launchScene(+i) });
  A.define('bus-mute', { name: 'Silenciar categoría', group: 'Mezcla', arg: { type: 'select', label: 'Bus', options: () => ROLES.map((r) => [r.id, r.name]) }, run: (r) => { S.buses[r].mute = !S.buses[r].mute; SN.applyBus(r); SN.renderAll(); } });
  let taps = [];
  A.define('tap', { name: 'Tap tempo', group: 'Estudio', run: () => {
    const now = performance.now(); taps = taps.filter((t) => now - t < 2500); taps.push(now);
    if (taps.length >= 3) { const d = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); const bpm = Math.round(60000 / d); if (bpm >= 40 && bpm <= 240) { $('#bpm').value = bpm; $('#bpm').dispatchEvent(new Event('change')); } }
  } });
  A.defineControl('master', { name: 'Volumen máster', group: 'Mezcla', set: (v) => { S.master.outDb = -24 + v * 36; SN.master.apply(S.master); } });
  ROLES.forEach((r) => A.defineControl('bus:' + r.id, { name: 'Bus ' + r.name, group: 'Mezcla', set: (v) => { S.buses[r.id].volDb = v <= 0.01 ? -60 : -40 + v * 46; SN.applyBus(r.id); } }));
  A.defineControl('instrument-cutoff', { name: 'Instrumento · filtro', group: 'Instrumento', set: (v) => { if (window.SonoraInstrument) SonoraInstrument.state.over.cutoff = 200 * Math.pow(80, v); } });

  /* ---------- pads ---------- */
  const COLORS = ['#8b6cff', '#34d399', '#f472b6', '#fbbf24', '#60a5fa', '#fb923c', '#f43f5e', '#22d3ee'];
  function defaults() {
    const P = (label, action, arg, color, mode) => ({ label, action, arg: arg ?? null, color, mode: mode || 'oneshot', role: 'sfx' });
    return {
      pads: [
        P('GO', 'cue-go', null, '#10b981'), P('Fundir', 'cue-fade', null, '#60a5fa'), P('Pánico', 'cue-panic', null, '#f43f5e'), P('Tap', 'tap', null, '#94a3b8'),
        P('Live ▶/■', 'live-toggle', null, '#34d399'), P('Sig. sección', 'live-next-section', null, '#fbbf24'), P('Repetir', 'live-repeat', null, '#fb923c'), P('Sig. canción', 'live-next-song', null, '#8b6cff'),
        P('Visual 1', 'visual-column', 0, '#a78bfa'), P('Visual 2', 'visual-column', 1, '#a78bfa'), P('Visual 3', 'visual-column', 2, '#a78bfa'), P('Visual 4', 'visual-column', 3, '#a78bfa'),
        P('Negro', 'visual-blackout', null, '#475569'), P('Impacto', 'sample', 'lib:Impacto Cinemático@100', '#f43f5e'), P('Riser', 'sample', 'lib:Riser 4s@100', '#f472b6'), P('Whoosh', 'sample', 'lib:Whoosh@100', '#22d3ee'),
      ],
      // AKAI MPK mini: banco A = notas 36–43, banco B = 44–51 (canal 10). Perillas K1–K8 = CC 70–77.
      notes: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [36 + i, i])),
      ccs: { 70: 'master', 71: 'visual-master', 72: 'bus:amb', 73: 'bus:soundtrack', 74: 'bus:sfx', 75: 'bus:voz', 76: 'live-seq', 77: 'live-guide' },
      padChannel: 10,
    };
  }
  const pads = () => (S.pads && S.pads.pads?.length === 16 ? S.pads : (S.pads = defaults()));
  const playingPads = new Map();
  function playSample(i, vel) {
    const p = pads().pads[i], b = S.buffers[p.arg] || S.buffers[String(p.arg).replace(/@\d+$/, '@' + S.bpm)];
    if (!b) return toast(`Pad ${i + 1}: sonido no encontrado`);
    const cur = playingPads.get(i);
    if (p.mode === 'toggle' && cur) { stopPad(i); return; }
    if (cur && p.mode !== 'oneshot') stopPad(i);
    ctx.resume();
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b.buffer; s.loop = p.mode === 'toggle';
    g.gain.value = 0.3 + 0.7 * vel; s.connect(g); g.connect(SN.buses[p.role || 'sfx'].input); s.start();
    const entry = { s, g }; playingPads.set(i, entry);
    s.onended = () => { if (playingPads.get(i) === entry) { playingPads.delete(i); light(i, false); } };
    light(i, true);
  }
  function stopPad(i, fade = 0.08) { const e = playingPads.get(i); if (!e) return; e.g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); try { e.s.stop(ctx.currentTime + fade + 0.05); } catch (err) { /* */ } playingPads.delete(i); light(i, false); }
  function stopAllPads() { [...playingPads.keys()].forEach((i) => stopPad(i)); }
  function trigger(i, vel = 1, isOff = false) {
    const p = pads().pads[i]; if (!p) return;
    if (!isOff) flash(i);
    if (p.action === 'sample') { if (isOff) { if (p.mode === 'hold') stopPad(i, 0.2); } else playSample(i, vel); return; }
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
    const colors = el('div', { class: 'swatches' }, COLORS.concat(['#10b981', '#475569']).map((c) => el('button', { class: 'sw' + (p.color === c ? ' on' : ''), style: `--pc:${c}`, onclick: () => { p.color = c; save(); } })));
    return el('div', { class: 'pad-editor' }, el('div', { class: 'mini' }, `Pad ${i < 8 ? 'A' : 'B'}${(i % 8) + 1}`), el('label', { class: 'field' }, el('span', {}, 'Nombre'), label), el('label', { class: 'field' }, el('span', {}, 'Función'), act), argEl, mode, colors,
      el('button', { class: 'btn small ghost', onclick: () => window.SonoraMIDI?.learnPad(i, redraw) }, '🎹 Aprender nota MIDI'));
  }
  SN.Hooks.restored = ((prev) => () => { prev(); })(SN.Hooks.restored);
  window.SonoraPads = { panel, trigger, pads, stopAllPads, defaults };
})();

window.SonoraActions = SonoraActions;
