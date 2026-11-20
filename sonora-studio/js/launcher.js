'use strict';
/* =========================================================================
 * SONORA STUDIO — Lanzador de la Función (estilo VJ / lanzador en vivo)
 *  Capas = pistas (Score, Soundtrack, Ambientes, Foley, Walla, Voz, SFX),
 *  columnas = momentos de la obra. Cada celda dispara un sonido al instante
 *  (sin tempo), con bucle y fundidos propios. Una columna dispara todas sus
 *  celdas a la vez. Cada capa tiene volumen, silencio y ✕ para pararla.
 *  Los datos son los «slots» de cada pista (la antigua vista Sesión).
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, $$, toast, ctx } = SN;
  const A = window.SonoraActions;
  const LOOP_ROLES = ['amb', 'walla'];
  const F = () => {
    if (!S.funcion) S.funcion = { cols: [], columnStops: false, sel: null };
    const n = Math.max(S.scenes || 8, S.funcion.cols.length, ...S.tracks.map((t) => (t.slots || []).length));
    while (S.funcion.cols.length < n) S.funcion.cols.push('');
    S.scenes = n;
    S.tracks.forEach((t) => { t.slots = t.slots || []; while (t.slots.length < n) t.slots.push(null); });
    return S.funcion;
  };
  const colName = (i) => F().cols[i] || String(i + 1);
  const PLAY = new Map(); // trackId -> { i, src, g, start, dur, loop, stopAt }
  const canEdit = () => SN.Hooks.can?.('show') !== false || SN.Hooks.can?.('production');

  /* ---------------- motor ---------------- */
  function loopOf(t, slot) { return slot.loop ?? LOOP_ROLES.includes(t.role); }
  function trigger(t, i) {
    const slot = t.slots[i]; if (!slot) return stopLayer(t);
    const b = S.buffers[slot.bufferId]; if (!b) { toast(`«${slot.name}» no tiene audio cargado`); return; }
    ctx.resume();
    const prev = PLAY.get(t.id);
    if (prev) release(prev, Math.min(0.6, slot.fadeIn || 0.08));
    const src = ctx.createBufferSource(), g = ctx.createGain(), now = ctx.currentTime + 0.005, lvl = SN.dbToGain(slot.levelDb || 0), loop = loopOf(t, slot);
    src.buffer = b.buffer; src.loop = loop;
    src.connect(g); g.connect(SN.ch(t).input);
    if (slot.fadeIn > 0) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(lvl, now + slot.fadeIn); } else g.gain.setValueAtTime(lvl, now);
    if (!loop && slot.fadeOut > 0 && b.buffer.duration > slot.fadeOut) { g.gain.setValueAtTime(lvl, now + b.buffer.duration - slot.fadeOut); g.gain.linearRampToValueAtTime(0, now + b.buffer.duration); }
    src.start(now);
    const p = { i, src, g, start: now, dur: b.buffer.duration, loop, t };
    src.onended = () => { if (PLAY.get(t.id) === p) PLAY.delete(t.id); paint(); };
    PLAY.set(t.id, p);
    log(`${t.name} · ${slot.name}`);
    paint();
  }
  function release(p, secs) {
    const now = ctx.currentTime; p.g.gain.cancelScheduledValues(now); p.g.gain.setValueAtTime(p.g.gain.value, now); p.g.gain.linearRampToValueAtTime(0, now + secs);
    try { p.src.stop(now + secs + 0.03); } catch (e) { /* */ }
    p.stopAt = now + secs;
  }
  function stopLayer(t, secs) {
    const p = PLAY.get(t.id); if (!p) return;
    release(p, secs ?? Math.max(0.05, t.slots[p.i]?.fadeOut || 0.3));
    PLAY.delete(t.id); paint();
  }
  function triggerColumn(i) {
    F();
    S.tracks.forEach((t) => { if (t.slots[i]) trigger(t, i); else if (S.funcion.columnStops) stopLayer(t); });
    log(`Columna ${colName(i)}`);
  }
  function stopAll(secs = 2) { S.tracks.forEach((t) => stopLayer(t, secs)); }
  function panic() { PLAY.forEach((p) => { try { p.src.stop(); } catch (e) { /* */ } p.g.disconnect(); }); PLAY.clear(); paint(); }
  const logList = [];
  function log(text) { logList.unshift({ at: new Date().toLocaleTimeString(), text }); logList.length = Math.min(logList.length, 30); }

  /* ---------------- llenar desde el plan de producción ---------------- */
  function fillFromPlan() {
    const P = S.production, prod = window.SonoraProduction; if (!P?.cues?.length || !prod?.cueBuffer) return toast('El plan no tiene cues con audio');
    SN.commit();
    const byRole = new Map(S.tracks.map((t) => [t.role, t]));
    const cols = [], seen = new Map();
    let placed = 0;
    P.cues.forEach((c) => {
      const b = prod.cueBuffer(c); if (!b || c.action === 'silence') return;
      const t = byRole.get(prod.cueRole(c)); if (!t) return;
      // varias cues del mismo tipo en una escena → columnas «IV», «IV·2», «IV·3»…
      const k = c.scene + '|' + t.id, n = (seen.get(k) || 0) + 1; seen.set(k, n);
      const name = n > 1 ? `${c.scene}·${n}` : c.scene;
      let ci = cols.indexOf(name); if (ci < 0) { cols.push(name); ci = cols.length - 1; }
      const id = Object.keys(S.buffers).find((x) => S.buffers[x] === b);
      if (!id) return;
      t.slots[ci] = { bufferId: id, name: c.code + ' · ' + (b.name || c.effect), cue: c.code, loop: !!c.loop, fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0, levelDb: c.levelDb || 0 };
      placed++;
    });
    if (!placed) return toast('Ninguna cue del plan tiene audio todavía: genéralo o súbelo en Producción');
    F().cols = cols.slice();
    S.scenes = Math.max(cols.length, 1);
    S.tracks.forEach((t) => { t.slots = t.slots.slice(0, S.scenes); while (t.slots.length < S.scenes) t.slots.push(null); });
    toast(`${placed} sonidos del plan en ${cols.length} columnas`);
    SN.renderAll();
  }
  function addColumn() { SN.commit(); F(); S.funcion.cols.push(''); S.scenes++; S.tracks.forEach((t) => t.slots.push(null)); SN.renderAll(); }

  /* ---------------- interfaz ---------------- */
  function cellNode(t, i) {
    const slot = t.slots[i], p = PLAY.get(t.id), on = p && p.i === i;
    const cell = el('div', { class: 'ln-cell' + (slot ? ' full' : '') + (on ? ' on' : '') + (F().sel === `${t.id}:${i}` ? ' sel' : ''), style: `--c:${t.color}`, 'data-t': t.id, 'data-i': i, draggable: slot ? 'true' : null, title: slot ? `${slot.name}\nClic: disparar · Clic otra vez: parar · Clic derecho: ajustes` : 'Arrastra aquí un sonido de la biblioteca' },
      slot ? [el('span', { class: 'ln-name' }, slot.name), el('span', { class: 'ln-flags' }, loopOf(t, slot) ? '⟲' : '', slot.fadeIn ? '↗' : '', slot.fadeOut ? '↘' : ''), el('i', { class: 'ln-prog' })] : null);
    cell.onclick = () => { if (!slot) return; if (on && !p.stopAt) stopLayer(t); else trigger(t, i); };
    cell.oncontextmenu = (e) => { e.preventDefault(); if (!slot) return; F().sel = `${t.id}:${i}`; render(); };
    cell.ondragstart = (e) => { if (slot) e.dataTransfer.setData('application/x-sonora-buffer', slot.bufferId); };
    cell.ondragover = (e) => { e.preventDefault(); cell.classList.add('dragover'); };
    cell.ondragleave = () => cell.classList.remove('dragover');
    cell.ondrop = async (e) => {
      e.preventDefault(); cell.classList.remove('dragover'); if (!canEdit()) return;
      let id = e.dataTransfer.getData('application/x-sonora-buffer');
      if (!id && e.dataTransfer.files?.length) id = (await SN.importFiles(e.dataTransfer.files))[0];
      if (!id || !S.buffers[id]) return;
      SN.commit(); t.slots[i] = { bufferId: id, name: S.buffers[id].name }; render();
    };
    return cell;
  }
  function layerHead(t) {
    const fader = el('input', { type: 'range', min: -40, max: 6, step: 0.5, value: t.volDb, title: 'Volumen de la capa' });
    fader.oninput = () => { t.volDb = +fader.value; SN.applyTrack(t); val.textContent = (t.volDb > 0 ? '+' : '') + t.volDb.toFixed(1); };
    fader.onchange = () => SN.commit();
    const val = el('span', { class: 'mono' }, (t.volDb > 0 ? '+' : '') + (+t.volDb).toFixed(1));
    return el('div', { class: 'ln-head', style: `--c:${t.color}` },
      el('div', { class: 'ln-hrow' }, el('b', {}, t.name),
        el('button', { class: 'ln-btn' + (t.mute ? ' on' : ''), title: 'Silenciar la capa', onclick: () => { t.mute = !t.mute; SN.applyTrack(t); render(); } }, 'M'),
        el('button', { class: 'ln-btn x', title: 'Parar la capa (con su fundido)', onclick: () => stopLayer(t) }, '✕')),
      el('div', { class: 'ln-hrow' }, fader, val));
  }
  function inspector() {
    const [tid, si] = (F().sel || '').split(':'); const t = SN.getTrack(tid), i = +si, slot = t?.slots[i];
    if (!slot) return null;
    const ed = canEdit();
    const num = (label, k, min, max, step, unit) => { const x = el('input', { type: 'number', min, max, step, value: slot[k] || 0, disabled: !ed }); x.onchange = () => { SN.commit(); slot[k] = +x.value; render(); }; return el('label', { class: 'field' }, el('span', {}, label), el('div', { class: 'with-unit' }, x, el('em', {}, unit))); };
    const loop = el('input', { type: 'checkbox', checked: loopOf(t, slot), disabled: !ed }); loop.onchange = () => { SN.commit(); slot.loop = loop.checked; render(); };
    const name = el('input', { value: slot.name, disabled: !ed }); name.addEventListener('keydown', (e) => e.stopPropagation()); name.onchange = () => { SN.commit(); slot.name = name.value; render(); };
    return el('div', { class: 'ln-insp' },
      el('div', { class: 'ln-insp-head' }, el('b', {}, `${t.name} · columna ${colName(i)}`), el('button', { class: 'icon-btn', onclick: () => { F().sel = null; render(); } }, '✕')),
      el('label', { class: 'field' }, el('span', {}, 'Nombre'), name),
      el('div', { class: 'grid2' }, num('Volumen', 'levelDb', -40, 12, 0.5, 'dB'), num('Fade in', 'fadeIn', 0, 20, 0.1, 's'), num('Fade out', 'fadeOut', 0, 20, 0.1, 's')),
      el('label', { class: 'check' }, loop, 'Repetir en bucle'),
      el('div', { class: 'insp-actions' }, el('button', { class: 'btn small', onclick: () => trigger(t, i) }, '▶ Probar'), ed ? el('button', { class: 'btn small ghost', onclick: () => { SN.commit(); if (PLAY.get(t.id)?.i === i) stopLayer(t, 0.05); t.slots[i] = null; F().sel = null; render(); } }, 'Vaciar celda') : null));
  }
  function panel() {
    const f = F(), n = S.scenes;
    const grid = el('div', { class: 'ln-grid', style: `grid-template-columns: 190px repeat(${n}, 150px)` });
    // fila de columnas: dispara la columna entera
    grid.append(el('div', { class: 'ln-corner' }, el('button', { class: 'btn small danger', title: 'Fundir todas las capas en 2 s', onclick: () => stopAll(2) }, 'Fundir todo')));
    for (let i = 0; i < n; i++) {
      const lbl = el('button', { class: 'ln-col', title: `Disparar la columna ${colName(i)} (todas sus celdas)\nDoble clic: renombrar`, onclick: () => triggerColumn(i) }, el('span', {}, '▶'), colName(i));
      lbl.ondblclick = (e) => { e.preventDefault(); if (!canEdit()) return; const v = prompt('Nombre de la columna (por ejemplo la escena o el momento):', f.cols[i] || ''); if (v === null) return; SN.commit(); f.cols[i] = v.trim(); render(); };
      grid.append(lbl);
    }
    S.tracks.forEach((t) => { grid.append(layerHead(t)); for (let i = 0; i < n; i++) grid.append(cellNode(t, i)); });
    const tools = el('div', { class: 'ln-tools' },
      el('b', {}, 'Lanzador'),
      el('span', { class: 'hint' }, 'Clic: disparar · otra vez: parar · clic derecho: ajustes · arrastra sonidos desde la biblioteca'),
      el('span', { class: 'grow' }),
      el('label', { class: 'check', title: 'Al disparar una columna, las capas sin celda en esa columna se detienen' }, el('input', { type: 'checkbox', checked: !!f.columnStops, onchange: (e) => { f.columnStops = e.target.checked; } }), 'La columna para las capas vacías'),
      canEdit() ? el('select', { class: 'ln-more', onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v === 'fill') fillFromPlan(); if (v === 'col') addColumn(); if (v === 'track') SN.createTrack && (SN.commit(), SN.createTrack('Capa ' + (S.tracks.length + 1), {}), SN.renderAll()); } },
        el('option', { value: '' }, 'Más…'), el('option', { value: 'fill' }, 'Llenar con los sonidos del plan (por escena)'), el('option', { value: 'col' }, '+ Columna'), el('option', { value: 'track' }, '+ Capa (pista)')) : null);
    return el('div', { class: 'launcher' }, tools, el('div', { class: 'ln-scroll' }, grid), inspector());
  }
  // al quitar un campo con foco, el navegador dispara «change» y pediría redibujar a mitad de camino
  let drawing = false;
  function render() {
    const b = $('.launcher'); if (!b?.parentNode || drawing) return;
    drawing = true;
    try { const sc = b.querySelector('.ln-scroll')?.scrollLeft || 0; const nb = panel(); b.replaceWith(nb); nb.querySelector('.ln-scroll').scrollLeft = sc; } catch (e) { /* ya redibujado */ } finally { drawing = false; }
  }
  function paint() {
    $$('.ln-cell.full').forEach((c) => { const p = PLAY.get(c.dataset.t); c.classList.toggle('on', !!(p && p.i === +c.dataset.i)); });
  }
  setInterval(() => {
    if (S.view !== 'show' || !PLAY.size) return;
    const now = ctx.currentTime;
    $$('.ln-cell.on').forEach((c) => { const p = PLAY.get(c.dataset.t); const bar = c.querySelector('.ln-prog'); if (!p || !bar) return; const t = now - p.start; bar.style.width = (p.loop ? ((t % p.dur) / p.dur) : Math.min(1, t / p.dur)) * 100 + '%'; c.classList.toggle('fading', !!p.stopAt); });
  }, 120);

  /* ---------------- MIDI / celular ---------------- */
  if (A) {
    A.define('launch-column', { name: 'Función: disparar columna…', group: 'Función', arg: { type: 'select', label: 'Columna', options: () => Array.from({ length: F() && S.scenes }, (_, i) => [i, 'Columna ' + colName(i)]) }, run: (i) => triggerColumn(+i) });
    A.define('launch-layer-stop', { name: 'Función: parar capa…', group: 'Función', arg: { type: 'select', label: 'Capa', options: () => S.tracks.map((t) => [t.id, t.name]) }, run: (id) => { const t = SN.getTrack(id); if (t) stopLayer(t); } });
    A.define('launch-stop-all', { name: 'Función: fundir todas las capas', group: 'Función', run: () => stopAll(2) });
  }
  window.SonoraLauncher = { panel, render, trigger, triggerColumn, stopLayer, stopAll, panic, fillFromPlan, addColumn, playing: PLAY, log: logList };
})();
