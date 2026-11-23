'use strict';
/* =========================================================================
 * SOLI — Partitura · piano roll (al estilo FL Studio)
 * Herramientas: lápiz (P), pincel (B), seleccionar (E), borrar (D),
 * cortar (C), unir (J). Botón derecho borra. Alt: sin cuadrícula.
 * Mayús+arrastrar copia. Carriles: velocity, CC, pitch bend y tempo.
 * Todo pasa por comandos con deshacer; un arrastre = una transacción.
 * ========================================================================= */
(() => {
  const SN = window.Sonora, PT = window.SoliPT; if (!SN || !PT) return;
  const { el, $, toast } = SN;
  const C = window.SoliScore, Q = C.PPQ;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const KW = 76, RH = 26, LANE_H = 112;
  const DPR = () => window.devicePixelRatio || 1;
  const BLACK = [1, 3, 6, 8, 10];
  const isBlack = (m) => BLACK.includes(((m % 12) + 12) % 12);
  const TOOLS = [['pencil', 'Lápiz', 'P', 'Dibuja notas (clic) y fija su duración arrastrando. Botón derecho borra'], ['brush', 'Pincel', 'B', 'Pinta notas seguidas arrastrando'], ['select', 'Seleccionar', 'E', 'Selecciona con un rectángulo (también Ctrl+arrastrar)'], ['erase', 'Borrar', 'D', 'Borra las notas que tocas'], ['cut', 'Cortar', 'C', 'Divide una nota en el punto donde haces clic'], ['join', 'Unir', 'J', 'Une la nota con la siguiente del mismo tono']];
  const LANES = [['vel', 'Velocity'], ['cc1', 'CC1 · Modulación'], ['cc7', 'CC7 · Volumen'], ['cc10', 'CC10 · Panorama'], ['cc11', 'CC11 · Expresión'], ['cc64', 'CC64 · Sustain'], ['bend', 'Pitch bend'], ['pres', 'Presión'], ['tempo', 'Tempo']];
  let R = null; // elementos

  /* ---------- coordenadas ---------- */
  const tx = (t) => (t - PT.sx) * PT.zx + 0.5;
  const xt = (x) => x / PT.zx + PT.sx;
  const ty = (m) => (127 - m) * PT.rowH - PT.sy;
  const yt = (y) => 127 - Math.floor((y + PT.sy) / PT.rowH);
  const scalePcs = () => { const k = C.keyAt(PT.piece(), 0); const root = PT.scale.root ?? (k ? ((k.fifths * 7) % 12 + 12 + (k.modo === 'menor' ? 9 : 0)) % 12 : 0); const mode = PT.scale.mode || (k?.modo === 'menor' ? 'menor' : 'mayor'); const iv = mode === 'menor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]; return new Set(iv.map((i) => (root + i) % 12)); };
  const toScale = (m) => { if (!PT.scale.lock) return m; const s = scalePcs(); for (let d = 0; d < 7; d++) { if (s.has(((m - d) % 12 + 12) % 12)) return m - d; if (s.has(((m + d) % 12 + 12) % 12)) return m + d; } return m; };

  /* ---------- construcción ---------- */
  PT.buildRoll = (host) => {
    const cv = () => el('canvas');
    R = { host, tools: el('div', { class: 'pr-tools', role: 'toolbar', 'aria-label': 'Herramientas del piano roll' }), ruler: cv(), keys: cv(), grid: cv(), lane: cv(), corner: el('div', { class: 'pr-corner' }), laneHead: el('div', { class: 'pr-lanehead' }) };
    R.empty = el('div', { class: 'pr-empty', hidden: true }, el('div', { class: 'empty-card' }, el('b', {}, 'Esta pieza no tiene notas'), el('p', {}, 'Con el lápiz, haz clic en la rejilla para escribir una nota. También puedes tocar un teclado MIDI o importar un archivo.'),
      el('div', { class: 'empty-act' }, el('button', { class: 'btn primary', onclick: () => document.querySelector('.pt-top input[type=file]')?.click() }, 'Importar archivo'), el('button', { class: 'btn', onclick: () => PT.toggleEntry() }, 'Entrada de notas (N)'))));
    R.hs = el('div', { class: 'pr-hs' }, el('div')); R.vs = el('div', { class: 'pr-vs' }, el('div'));
    R.wrap = el('div', { class: 'pr-wrap' }, R.corner, R.ruler, R.keys, el('div', { class: 'pr-gridbox' }, R.grid, R.vs, R.empty), R.laneHead, el('div', { class: 'pr-lanebox' }, R.lane, R.hs));
    R.grid.tabIndex = 0; R.grid.setAttribute('aria-label', 'Piano roll: notas de la pista activa');
    host.append(R.tools, R.wrap);
    buildTools();
    new ResizeObserver(() => { size(); draw(); }).observe(R.wrap);
    bindGrid(); bindRuler(); bindKeys(); bindLane();
    R.hs.addEventListener('scroll', () => { if (R.lockScroll) return; PT.sx = R.hs.scrollLeft / PT.zx; draw(); });
    R.vs.addEventListener('scroll', () => { if (R.lockScroll) return; PT.sy = R.vs.scrollTop; draw(); });
  };
  function sel(opts, val, on, attrs = {}) { const s = el('select', attrs, opts.map(([v, l]) => el('option', { value: v, selected: String(v) === String(val) }, l))); s.onchange = () => on(s.value); return s; }
  const grp = (...c) => el('div', { class: 'pr-grp', role: 'group' }, ...c);
  function buildTools() {
    const t = R.tools; t.replaceChildren();
    t.append(el('div', { class: 'pt-seg pr-toolseg', role: 'radiogroup', 'aria-label': 'Herramienta' }, TOOLS.map(([id, nm, key, tip]) => el('button', { role: 'radio', 'aria-checked': PT.tool === id ? 'true' : 'false', class: PT.tool === id ? 'on' : '', title: `${nm} (${key}): ${tip}`, onclick: () => setTool(id) }, nm))));
    t.append(el('label', { class: 'pr-l' }, 'Cuadrícula', sel([['libre', 'Libre'], ...['1 compás', '1/1', '1/2', '1/4', '1/8', '1/16', '1/32', '1/64'].map((x) => [x, x])], PT.grid, (v) => { PT.grid = v; draw(); }, { 'aria-label': 'Cuadrícula' }),
      sel([['normal', 'normal'], ['puntillo', 'con puntillo'], ['tresillo', 'tresillo'], ['quintillo', 'quintillo'], ['septillo', 'septillo']], PT.gridMod, (v) => { PT.gridMod = v; draw(); }, { 'aria-label': 'Tipo de cuadrícula' })));
    const b = (l, tip, fn) => el('button', { class: 'btn pt-b', title: tip, onclick: fn }, l);
    const variations = sel([['', 'Variaciones…'], ['t+1', 'Transponer +1'], ['t-1', 'Transponer −1'], ['t+12', 'Octava arriba'], ['t-12', 'Octava abajo'], ['x2', 'Aumentar ×2 (ritmo más lento)'], ['x05', 'Disminuir ×½ (más rápido)'], ['inv', 'Inversión'], ['ret', 'Retrógrado'], ['may', 'Pasar a mayor'], ['men', 'Pasar a menor']], '', (v) => { variations.value = ''; variation(v); }, { 'aria-label': 'Variaciones de motivo', title: 'Transformaciones sobre la selección (para derivar variantes, p. ej. T1 → T2)' });
    const viewGrp = grp(
      sel([['track', 'Color: pista'], ['vel', 'Color: velocity'], ['voice', 'Color: voz']], PT.colorBy, (v) => { PT.colorBy = v; draw(); }, { 'aria-label': 'Color de las notas' }),
      el('button', { class: 'btn pt-b' + (PT.ghosts ? ' on' : ''), title: 'Ver en gris las notas de las otras pistas (doble clic en una para ir a su pista)', 'aria-pressed': PT.ghosts ? 'true' : 'false', onclick: () => { PT.ghosts = !PT.ghosts; buildTools(); draw(); } }, 'Fantasmas'),
      b('⤢', 'Ajustar la vista a la selección (o a toda la pieza)', () => PT.fitView(true)));
    const editGrp = grp(
      b('Cuantizar…', 'Cuantizar (Q) con fuerza, ventana y swing · Ctrl+Q rápido', () => PT.quantizeDialog()), b('Humanizar…', 'Variar un poco tiempo y velocity', () => PT.humanizeDialog()),
      b('Legato', 'Cada nota dura hasta la siguiente', () => PT.editNotes('Legato', (x) => C.legato(x), sOrAll())), b('Staccato', 'Acorta las notas a la mitad', () => PT.editNotes('Staccato', (x) => C.staccato(x, 0.5), sOrAll())),
      b('Superposiciones', 'Resuelve notas del mismo tono que se pisan', () => PT.editNotes('Resolver superposiciones', (x) => { const r = C.resolveOverlaps(x); const m = new Map(r.map((y) => [y.id, y])); return x.map((y) => m.get(y.id)); }, sOrAll())),
      variations,
      sel([['', 'Escala…'], ['on', (PT.scale.on ? '✓ ' : '') + 'Resaltar la escala'], ['lock', (PT.scale.lock ? '✓ ' : '') + 'Bloquear a la escala'], ...['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'].flatMap((n, i) => [['r' + i + 'M', n + ' mayor'], ['r' + i + 'm', n + ' menor']])], '', (v) => { if (v === 'on') PT.scale.on = !PT.scale.on; else if (v === 'lock') { PT.scale.lock = !PT.scale.lock; if (PT.scale.lock) PT.scale.on = true; } else if (v[0] === 'r') { PT.scale.root = parseInt(v.slice(1), 10); PT.scale.mode = v.endsWith('m') ? 'menor' : 'mayor'; PT.scale.on = true; } buildTools(); draw(); }, { 'aria-label': 'Escala' }),
    );
    t.append(viewGrp, el('span', { class: 'pr-break' }), editGrp);
  }
  const sOrAll = () => (PT.selected().length ? PT.selected() : PT.track()?.notas || []);
  function setTool(id) { PT.tool = id; buildTools(); R.grid.dataset.tool = id; }
  PT.toolKey = (k) => { const m = { p: 'pencil', b: 'brush', e: 'select', d: 'erase', c: 'cut', j: 'join' }[k.toLowerCase()]; if (!m) return false; setTool(m); return true; };
  function variation(v) {
    const ns = PT.selected(); if (!ns.length) return toast('Selecciona las notas del motivo');
    const k = C.keyAt(PT.piece(), 0), tonic = PT.scale.root ?? (k ? ((k.fifths * 7) % 12 + 12 + (k.modo === 'menor' ? 9 : 0)) % 12 : 0);
    const f = { 't+1': (x) => C.transpose(x, 1), 't-1': (x) => C.transpose(x, -1), 't+12': (x) => C.transpose(x, 12), 't-12': (x) => C.transpose(x, -12), x2: (x) => C.scaleTime(x, 2), x05: (x) => C.scaleTime(x, 0.5), inv: C.invert, ret: C.retrograde, may: (x) => C.changeMode(x, tonic, 'mayor'), men: (x) => C.changeMode(x, tonic, 'menor') }[v];
    if (f) { PT.editNotes('Variación', f, ns); toast('✓ Variación aplicada (Ctrl+Z para deshacer)'); }
  }

  /* ---------- tamaño y diseño ---------- */
  PT.layoutRoll = () => {
    if (!R) return; size();
    if (PT.sy == null) centerOn();
    // si las notas de la pista quedaron fuera de la vista (cambio de pieza o de tamaño), se vuelven a encuadrar
    const ns = PT.track()?.notas || [];
    if (ns.length && R.H && !ns.some((n) => { const y = ty(n.tono); return y >= 0 && y <= R.H - PT.rowH; })) centerOn();
    size(); draw();
  };
  function fit(cv, w, h) { const d = DPR(); cv.style.width = w + 'px'; cv.style.height = h + 'px'; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } }
  function size() {
    const r = R.wrap.getBoundingClientRect(); if (!r.width) return;
    R.W = Math.max(50, r.width - KW); R.H = Math.max(60, r.height - RH - LANE_H);
    fit(R.ruler, R.W, RH); fit(R.keys, KW, R.H); fit(R.grid, R.W, R.H); fit(R.lane, R.W, LANE_H);
    const total = Math.max(C.endTick(PT.piece()) + 32 * Q, PT.sx + R.W / PT.zx + 8 * Q);
    R.lockScroll = true;
    R.hs.firstChild.style.width = total * PT.zx + 'px'; R.vs.firstChild.style.height = 128 * PT.rowH + 'px';
    R.hs.scrollLeft = PT.sx * PT.zx; R.vs.scrollTop = PT.sy ?? 0;
    R.lockScroll = false;
  }
  function centerOn() {
    const ns = PT.track()?.notas || [];
    const mid = ns.length ? ns.reduce((a, n) => a + n.tono, 0) / ns.length : 66;
    PT.sy = clamp((127 - mid) * PT.rowH - (R.H || 400) / 2, 0, 128 * PT.rowH - (R.H || 400));
  }
  PT.fitView = (toSel) => {
    if (!R) return;
    const all = PT.piece().pistas.flatMap((t) => t.notas), ns = toSel && PT.selected().length ? PT.selected() : (PT.track()?.notas.length ? PT.track().notas : all);
    if (!ns.length) { PT.sx = 0; centerOn(); size(); draw(); return; }
    const s = Math.min(...ns.map((n) => n.tick)), e = Math.max(...ns.map((n) => n.tick + n.dur));
    const lo = Math.min(...ns.map((n) => n.tono)), hi = Math.max(...ns.map((n) => n.tono));
    const span = Math.max(e - s, C.barLen(C.sigAt(PT.piece(), s)) * 2);
    PT.zx = clamp((R.W - 40) / span, 4 / Q, 160 / Q); PT.sx = Math.max(0, s - 20 / PT.zx);
    PT.rowH = clamp(Math.floor((R.H - 20) / Math.max(12, hi - lo + 6)), 7, 26);
    PT.sy = clamp((127 - (lo + hi) / 2) * PT.rowH - R.H / 2, 0, Math.max(0, 128 * PT.rowH - R.H));
    size(); draw();
  };
  PT.zoom = (f, atX = R ? R.W / 2 : 0) => { if (!R) return; const t0 = xt(atX); PT.zx = clamp(PT.zx * f, 4 / Q, 2000 / Q); PT.sx = Math.max(0, t0 - atX / PT.zx); size(); draw(); };
  PT.scrollToTick = (t) => { if (!R) return; const x = tx(t); if (x < 0 || x > R.W - 30) { PT.sx = Math.max(0, t - R.W * 0.25 / PT.zx); size(); draw(); } };
  PT.scrollToNote = (n) => { if (!R) return; PT.scrollToTick(n.tick); const y = ty(n.tono); if (y < 0 || y > R.H - PT.rowH) { PT.sy = clamp((127 - n.tono) * PT.rowH - R.H / 2, 0, 128 * PT.rowH - R.H); size(); } draw(); };
  PT.follow = (t) => { if (!R || !R.W || R.dragging) return; const x = tx(t); if (x > R.W - 24 || x < 0) { PT.sx = Math.max(0, t - 16 / PT.zx); R.lockScroll = true; R.hs.scrollLeft = PT.sx * PT.zx; R.lockScroll = false; } };

  /* ---------- dibujo ---------- */
  const maxDur = new WeakMap();
  /** Recorre solo las notas visibles (las notas están ordenadas por inicio). */
  function visible(t, t0, t1, fn) {
    const ns = t.notas; let md = maxDur.get(ns);
    if (md == null || md.n !== ns.length || md.v !== PT.ver) { let m = 0; for (const n of ns) if (n.dur > m) m = n.dur; md = { n: ns.length, v: PT.ver, m }; maxDur.set(ns, md); }
    const from = t0 - md.m; let lo = 0, hi = ns.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (ns[mid].tick < from) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < ns.length; i++) { const n = ns[i]; if (n.tick > t1) break; if (n.tick + n.dur < t0) continue; fn(n); }
  }
  let rafD = 0;
  PT.redraw = (now) => { if (!R) return; if (now) { draw(); return; } cancelAnimationFrame(rafD); rafD = requestAnimationFrame(draw); };
  function noteColor(t, n, selected) {
    let c = t.color || '#8b6cff';
    if (PT.colorBy === 'vel') { const v = n.vel / 127; c = `hsl(${Math.round(200 - v * 200)} 75% ${Math.round(40 + v * 18)}%)`; }
    else if (PT.colorBy === 'voice') c = ['#3aa0ff', '#ff7a45', '#9fe05a', '#d05cff'][(n.voz || 1) - 1] || c;
    return selected ? '#ffffff' : c;
  }
  function draw() {
    if (R && R.empty && PT.piece()) R.empty.hidden = PT.piece().pistas.some((t) => t.notas.length);
    if (!R || !R.W || !PT.piece()) return;
    if (PT.view === 'score') return;
    const p = PT.piece(), t = PT.track(), d = DPR(), W = R.W, Hh = R.H, rh = PT.rowH;
    // ---------- rejilla ----------
    const g = R.grid.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = '#121419'; g.fillRect(0, 0, W, Hh);
    const scale = PT.scale.on ? scalePcs() : null;
    const m0 = clamp(yt(Hh), 0, 127), m1 = clamp(yt(0), 0, 127);
    for (let m = m0; m <= m1; m++) {
      const y = ty(m);
      g.fillStyle = isBlack(m) ? '#0e1014' : '#15181e'; g.fillRect(0, y, W, rh);
      if (scale && scale.has(m % 12)) { g.fillStyle = 'rgba(25,184,154,.07)'; g.fillRect(0, y, W, rh); }
      g.fillStyle = m % 12 === 0 ? '#2a303b' : '#1a1e25'; g.fillRect(0, y + rh - 1, W, 1);
    }
    const bs = PT.bars(), t0 = xt(0), t1 = xt(W);
    if (PT.loop.on) { g.fillStyle = 'rgba(25,184,154,.06)'; g.fillRect(tx(PT.loop.s), 0, (PT.loop.e - PT.loop.s) * PT.zx, Hh); }
    for (const b of bs) {
      if (b.start > t1) break; if (b.start + b.len < t0) continue;
      const beat = Q * 4 / b.den, gq = PT.grid === 'libre' ? beat / 4 : PT.gridTicks(b.start);
      if (gq * PT.zx >= 5) for (let k = gq; k < b.len - 1; k += gq) { const x = Math.round(tx(b.start + k)); if (x >= 0 && x <= W) { g.fillStyle = (k % beat === 0) ? '#262b35' : '#1b1f27'; g.fillRect(x, 0, 1, Hh); } }
      for (let k = beat; k < b.len - 1; k += beat) { const x = Math.round(tx(b.start + k)); if (x >= 0 && x <= W) { g.fillStyle = '#2a303b'; g.fillRect(x, 0, 1, Hh); } }
      const x = Math.round(tx(b.start)); if (x >= 0 && x <= W) { g.fillStyle = '#3a4250'; g.fillRect(x, 0, 1, Hh); }
    }
    // fantasmas
    if (PT.ghosts) for (const o of p.pistas) {
      if (o === t) continue;
      g.fillStyle = 'rgba(146,155,168,.20)';
      visible(o, t0, t1, (n) => { if (n.tono < m0 || n.tono > m1) return; g.fillRect(tx(n.tick), ty(n.tono) + 1, Math.max(1, n.dur * PT.zx - 1), rh - 2); });
    }
    // notas de la pista activa
    const playing = PT.player.playing ? PT.player.activeIds() : null;
    if (t) {
      g.font = `${Math.min(11, rh - 3)}px Inter, system-ui, sans-serif`; g.textBaseline = 'middle';
      g.globalAlpha = t.mute ? 0.45 : 1;
      const dense = [];
      // notas más finas que 3 px: se marcan en un mapa de píxeles por fila y se pintan por tramos (rápido con decenas de miles)
      const rows = m1 - m0 + 1, Wc = Math.ceil(W) + 2, bm = PT.colorBy === 'track' ? new Uint8Array(rows * Wc) : null;
      if (!bm) g.fillStyle = t.color || '#8b6cff';
      visible(t, t0, t1, (n) => {
        if (n.tono < m0 || n.tono > m1) return;
        const x = tx(n.tick), w = n.dur * PT.zx - 1;
        if (w < 3 && !(PT.sel.size && PT.sel.has(n.id))) {
          if (bm) { const r0 = (n.tono - m0) * Wc; const a = Math.max(0, Math.floor(x)), b = Math.min(Wc - 1, Math.ceil(x + Math.max(1, w))); for (let k = a; k < b; k++) bm[r0 + k] = 1; return; }
          g.fillStyle = noteColor(t, n, false); g.fillRect(x, (127 - n.tono) * rh - PT.sy + 1, w < 1 ? 1 : w, rh - 2); return;
        }
        dense.push(n);
      });
      if (bm) {
        g.fillStyle = t.color || '#8b6cff';
        for (let r = 0; r < rows; r++) { const o = r * Wc, y = ty(m0 + r) + 1; let k = 0; while (k < Wc) { if (!bm[o + k]) { k++; continue; } const a = k; while (k < Wc && bm[o + k]) k++; g.fillRect(a, y, k - a, rh - 2); } }
      }
      for (const n of dense) {
        const x = tx(n.tick), y = ty(n.tono) + 1, w = Math.max(3, n.dur * PT.zx - 1), h = rh - 2, sel = PT.sel.has(n.id);
        g.fillStyle = noteColor(t, n, false); g.fillRect(x, y, w, h);
        const vh = Math.max(2, Math.round(h * (1 - n.vel / 127)));
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, y + h - vh, Math.min(w, 3), vh); // marca de velocity
        if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); }
        if (playing?.has(n.id)) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, y, w, h); }
        if (w > 30 && rh >= 11 && dense.length < 4000) { g.fillStyle = 'rgba(10,12,16,.85)'; g.fillText(C.nameES(C.noteSpelling(p, t, n)), x + 4, y + h / 2 + 0.5, w - 6); }
        if (w > 8) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + w - 3, y, 3, h); }
      }
      g.globalAlpha = 1;
    }
    // cursor de entrada / paso a paso
    if (PT.step || PT.entry) { const x = tx(PT.cursor); g.fillStyle = '#d8a64d'; g.fillRect(x - 1, 0, 2, Hh); g.fillStyle = 'rgba(216,166,77,.12)'; g.fillRect(x, 0, (PT.entry ? PT.entryLen() : PT.gridTicks(PT.cursor)) * PT.zx, Hh); }
    // rectángulo de selección
    if (R.rect) { g.fillStyle = 'rgba(25,184,154,.12)'; g.strokeStyle = '#19b89a'; g.lineWidth = 1; const r = R.rect; g.fillRect(r.x, r.y, r.w, r.h); g.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h); }
    // cabezal
    const ph = tx(PT.posTick()); if (ph >= 0 && ph <= W) { g.fillStyle = '#19b89a'; g.fillRect(ph - 0.5, 0, 1.5, Hh); }
    drawKeys(m0, m1); drawRuler(bs, t0, t1); drawLane(bs, t0, t1);
  }
  function drawKeys(m0, m1) {
    const k = R.keys.getContext('2d'), d = DPR(), rh = PT.rowH; k.setTransform(d, 0, 0, d, 0, 0);
    k.fillStyle = '#0c0e12'; k.fillRect(0, 0, KW, R.H);
    const down = PT.keysDown || new Set(), act = PT.player.playing ? new Set(PT.track()?.notas.filter((n) => PT.player.activeIds().has(n.id)).map((n) => n.tono)) : new Set();
    k.font = '9px Inter, system-ui, sans-serif'; k.textBaseline = 'middle';
    for (let m = m0; m <= m1; m++) {
      const y = ty(m), b = isBlack(m), hot = down.has(m) || act.has(m);
      k.fillStyle = hot ? '#19b89a' : b ? '#1a1d23' : '#d9dde3'; k.fillRect(0, y, b ? KW * 0.62 : KW, rh - (b ? 0 : 1));
      if (b && !hot) { k.fillStyle = '#d9dde3'; k.fillRect(KW * 0.62, y, KW * 0.38, rh - 1); }
      if (m % 12 === 0 && rh >= 8) { k.fillStyle = '#323844'; k.fillText('Do' + (m / 12 - 1), KW - 30, y + rh / 2); }
    }
  }
  function drawRuler(bs, t0, t1) {
    const r = R.ruler.getContext('2d'), d = DPR(), p = PT.piece(); r.setTransform(d, 0, 0, d, 0, 0);
    r.fillStyle = '#14171c'; r.fillRect(0, 0, R.W, RH);
    if (PT.loop.e > PT.loop.s) { r.fillStyle = PT.loop.on ? 'rgba(25,184,154,.35)' : 'rgba(146,155,168,.12)'; r.fillRect(tx(PT.loop.s), 0, (PT.loop.e - PT.loop.s) * PT.zx, 8); }
    r.font = '10px "JetBrains Mono", monospace'; r.textBaseline = 'top';
    const every = Math.max(1, Math.ceil(36 / Math.max(1, bs[0].len * PT.zx)));
    for (const b of bs) {
      if (b.start > t1) break; if (b.start + b.len < t0) continue;
      const x = Math.round(tx(b.start)) + 0.5;
      r.fillStyle = '#3a4250'; r.fillRect(x, 10, 1, RH - 10);
      if (b.i % every === 0) { r.fillStyle = '#929ba8'; r.fillText(String(b.i + 1), x + 3, 11); }
    }
    r.fillStyle = '#d8a64d';
    for (const m of p.marcadores) { const x = tx(m.tick); if (x >= 0 && x <= R.W) { r.fillRect(x, 0, 2, RH); r.fillText(m.texto, x + 4, 1); } }
    for (const x0 of p.mapaTempo.filter((x) => x.tick > 0)) { const x = tx(x0.tick); if (x >= 0 && x <= R.W) { r.fillStyle = '#7c8798'; r.fillText('♩=' + Math.round(x0.bpm), x + 2, 1); } }
    for (const x0 of p.mapaCompas.filter((x) => x.tick > 0)) { const x = tx(x0.tick); if (x >= 0 && x <= R.W) { r.fillStyle = '#7c8798'; r.fillText(x0.num + '/' + x0.den, x + 2, 1); } }
    const ph = tx(PT.posTick()); r.fillStyle = '#19b89a'; r.beginPath(); r.moveTo(ph - 5, RH - 9); r.lineTo(ph + 5, RH - 9); r.lineTo(ph, RH); r.fill();
  }
  /* ---------- carriles ---------- */
  const laneRange = () => (PT.lane === 'bend' ? [-8192, 8191] : PT.lane === 'tempo' ? [30, 240] : PT.lane === 'vel' ? [1, 127] : [0, 127]);
  const laneVal = (y) => { const [a, b] = laneRange(); return Math.round(clamp(a + (1 - (y - 6) / (LANE_H - 12)) * (b - a), a, b)); };
  const laneY = (v) => { const [a, b] = laneRange(); return 6 + (1 - (v - a) / (b - a)) * (LANE_H - 12); };
  function lanePoints() {
    const t = PT.track(), p = PT.piece();
    if (PT.lane === 'tempo') return p.mapaTempo;
    if (PT.lane === 'bend') return t?.pitchBend || [];
    if (PT.lane === 'pres') return t?.presion || [];
    const cc = +PT.lane.slice(2); return (t?.eventosCC || []).filter((e) => e.cc === cc);
  }
  function drawLane() {
    const l = R.lane.getContext('2d'), d = DPR(), W = R.W, t = PT.track(); l.setTransform(d, 0, 0, d, 0, 0);
    l.fillStyle = '#101216'; l.fillRect(0, 0, W, LANE_H); l.fillStyle = '#252b34'; l.fillRect(0, 0, W, 1);
    if (PT.lane === 'bend') { l.fillStyle = '#2a303b'; l.fillRect(0, laneY(0), W, 1); }
    if (!t) return;
    if (PT.lane === 'vel') {
      const only = PT.sel.size ? PT.sel : null; let k = 0; const ta = xt(-4), tb = xt(W + 4);
      const all = []; visible(t, ta, tb, (n) => { if (n.tick >= ta) all.push(n); });
      const dots = all.length < 3000;
      if (all.length > W && !only) { // más notas que píxeles: la velocity más alta de cada columna
        const col = new Uint8Array(Math.ceil(W) + 1); for (const n of all) { const x = Math.round(tx(n.tick)); if (x >= 0 && x <= W && n.vel > col[x]) col[x] = n.vel; }
        l.fillStyle = t.color; for (let x = 0; x < col.length; x++) if (col[x]) { const y = laneY(col[x]); l.fillRect(x, y, 1, LANE_H - 6 - y); }
        all.length = 0;
      }
      if (!only) l.fillStyle = t.color;
      for (const n of all) {
        const x = tx(n.tick), y = laneY(n.vel);
        if (only) l.fillStyle = only.has(n.id) ? '#ffffff' : 'rgba(146,155,168,.45)';
        l.fillRect(dots ? Math.round(x) : x, y, dots ? 2 : 1, LANE_H - 6 - y);
        if (dots) { l.beginPath(); l.arc(x + 1, y, 3, 0, 7); l.fill(); }
        k++;
      }
    } else {
      const pts = lanePoints().slice().sort((a, b) => a.tick - b.tick), key = PT.lane === 'tempo' ? 'bpm' : 'valor';
      l.strokeStyle = PT.lane === 'tempo' ? '#d8a64d' : t.color; l.lineWidth = 1.5; l.beginPath();
      let prevY = null;
      for (const e of pts) { const x = tx(e.tick), y = laneY(e[key]); if (prevY == null) l.moveTo(Math.min(x, 0), y); else l.lineTo(x, prevY); l.lineTo(x, y); prevY = y; }
      if (prevY != null) l.lineTo(W, prevY); l.stroke();
      l.fillStyle = l.strokeStyle; for (const e of pts) { const x = tx(e.tick); if (x >= -3 && x <= W + 3) l.fillRect(x - 2, laneY(e[key]) - 2, 4, 4); }
      if (PT.lane === 'tempo') { l.font = '10px "JetBrains Mono", monospace'; l.fillStyle = '#7c8798'; l.fillText('240', 4, 12); l.fillText('30 BPM', 4, LANE_H - 6); }
    }
    if (R.laneLine) { l.strokeStyle = '#fff'; l.setLineDash([4, 3]); l.beginPath(); l.moveTo(R.laneLine.x0, R.laneLine.y0); l.lineTo(R.laneLine.x1, R.laneLine.y1); l.stroke(); l.setLineDash([]); }
    const ph = tx(PT.posTick()); l.fillStyle = '#19b89a'; l.fillRect(ph, 0, 1, LANE_H);
  }

  /* ---------- interacción en la rejilla ---------- */
  function hit(x, y) {
    const t = PT.track(); if (!t) return null;
    const tk = xt(x), m = yt(y);
    for (let i = t.notas.length - 1; i >= 0; i--) {
      const n = t.notas[i]; if (n.tono !== m) continue;
      const x0 = tx(n.tick), x1 = x0 + Math.max(3, n.dur * PT.zx);
      if (x >= x0 - 1 && x <= x1 + 1) { const w = x1 - x0; const edge = w > 14 && x > x1 - 6 ? 'r' : w > 18 && x < x0 + 4 ? 'l' : 'move'; return { n, edge, tk }; }
    }
    return null;
  }
  function ghostHit(x, y) { const tk = xt(x), m = yt(y); for (const o of PT.piece().pistas) { if (o === PT.track()) continue; const n = o.notas.find((z) => z.tono === m && z.tick <= tk && z.tick + z.dur >= tk); if (n) return { t: o, n }; } return null; }
  const pos = (e, cv) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function guardLocked() { const t = PT.track(); if (!t) { toast('Crea una pista'); return true; } if (t.bloqueada) { toast('La pista está bloqueada (🔒)'); return true; } return false; }
  function bindGrid() {
    const cv = R.grid;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointermove', (e) => {
      const { x, y } = pos(e, cv); PT.mouseTick = xt(x); PT.mouseIn = true;
      if (R.dragging) return;
      const h = hit(x, y); cv.style.cursor = h ? (h.edge === 'move' ? (PT.tool === 'erase' ? 'not-allowed' : PT.tool === 'cut' ? 'col-resize' : 'grab') : 'ew-resize') : (PT.tool === 'select' ? 'crosshair' : PT.tool === 'erase' ? 'not-allowed' : 'cell');
    });
    cv.addEventListener('pointerleave', () => { PT.mouseIn = false; });
    cv.addEventListener('dblclick', (e) => { const { x, y } = pos(e, cv); if (hit(x, y)) return; const gh = ghostHit(x, y); if (gh) { PT.selectNoteId(gh.n.id); toast('Pista activa: ' + gh.t.nombre); } });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault(); const { x } = pos(e, cv);
      if (e.ctrlKey || e.metaKey) PT.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, x);
      else if (e.altKey) { const my = yt(pos(e, cv).y); PT.rowH = clamp(PT.rowH + (e.deltaY < 0 ? 1 : -1), 6, 30); PT.sy = clamp((127 - my) * PT.rowH - pos(e, cv).y, 0, 128 * PT.rowH - R.H); size(); draw(); }
      else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { PT.sx = Math.max(0, PT.sx + (e.deltaX || e.deltaY) / PT.zx); size(); draw(); }
      else { PT.sy = clamp(PT.sy + e.deltaY, 0, Math.max(0, 128 * PT.rowH - R.H)); size(); draw(); }
    }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      cv.focus({ preventScroll: true }); const { x, y } = pos(e, cv); const free = e.altKey;
      if (e.button === 1) { pan(e); return; }
      if (e.button === 2) { if (!guardLocked()) eraseDrag(e); return; }
      if (e.button !== 0) return;
      const h = hit(x, y), tool = PT.tool;
      if ((e.ctrlKey || e.metaKey) && !h) return rectSelect(e, true);
      if (PT.entry || PT.step) { PT.cursor = PT.snap(xt(x), free); if (!h) { draw(); PT.renderInspector(); PT.markScoreSel?.(); return; } }
      if (tool === 'erase') { if (!guardLocked()) eraseDrag(e); return; }
      if (tool === 'cut') { if (h && !guardLocked()) cutAt(h.n, PT.snap(h.tk, free)); return; }
      if (tool === 'join') { if (h && !guardLocked()) joinFrom(h.n); return; }
      if (h) {
        if (!PT.sel.has(h.n.id)) { if (!e.shiftKey || tool !== 'select') PT.sel.clear(); PT.sel.add(h.n.id); } else if (e.shiftKey && tool === 'select') { PT.sel.delete(h.n.id); draw(); PT.renderInspector(); return; }
        PT.renderInspector(); PT.markScoreSel?.();
        if (guardLocked()) { draw(); return; }
        PT.preview(h.n.tono, h.n.vel);
        return dragNotes(e, h, e.shiftKey && tool !== 'select', free);
      }
      if (tool === 'select') return rectSelect(e, e.shiftKey);
      if (guardLocked()) return;
      if (tool === 'pencil') return drawNote(e, free);
      if (tool === 'brush') return brush(e, free);
    });
  }
  function track(e, onMove, onUp, cv = R.grid) {
    R.dragging = true;
    const mv = (ev) => onMove(ev, pos(ev, cv));
    const up = (ev) => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); R.dragging = false; R.auto && clearInterval(R.auto); R.auto = null; onUp && onUp(ev, pos(ev, cv)); draw(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  function pan(e) { const x0 = e.clientX, y0 = e.clientY, sx = PT.sx, sy = PT.sy; track(e, (ev) => { PT.sx = Math.max(0, sx - (ev.clientX - x0) / PT.zx); PT.sy = clamp(sy - (ev.clientY - y0), 0, 128 * PT.rowH - R.H); size(); draw(); }); }
  function autoScroll(p) { if (p.x > R.W - 20) PT.sx += 30 / PT.zx; else if (p.x < 10 && PT.sx > 0) PT.sx = Math.max(0, PT.sx - 30 / PT.zx); if (p.y > R.H - 10) PT.sy = Math.min(128 * PT.rowH - R.H, PT.sy + 10); else if (p.y < 10) PT.sy = Math.max(0, PT.sy - 10); }
  function rectSelect(e, add) {
    const { x: x0, y: y0 } = pos(e, R.grid), keep = add ? new Set(PT.sel) : new Set(); const sy0 = PT.sy, sx0 = PT.sx;
    track(e, (ev, p) => {
      autoScroll(p); size();
      const ax = x0 + (sx0 - PT.sx) * PT.zx, ay = y0 + (sy0 - PT.sy);
      R.rect = { x: Math.min(ax, p.x), y: Math.min(ay, p.y), w: Math.abs(p.x - ax), h: Math.abs(p.y - ay) };
      const ta = xt(R.rect.x), tb = xt(R.rect.x + R.rect.w), ma = yt(R.rect.y + R.rect.h), mb = yt(R.rect.y);
      PT.sel = new Set(keep); for (const n of PT.track()?.notas || []) if (n.tick < tb && n.tick + n.dur > ta && n.tono >= ma && n.tono <= mb) PT.sel.add(n.id);
      draw();
    }, () => { R.rect = null; PT.renderInspector(); PT.markScoreSel?.(); });
  }
  /** Mover / redimensionar / copiar una o varias notas (una transacción). */
  function dragNotes(e, h, copy, free0) {
    const t = PT.track(), p0 = pos(e, R.grid), ids = [...PT.sel];
    const orig = t.notas.filter((n) => PT.sel.has(n.id)).map((n) => ({ ...n }));
    const anchor = orig.find((n) => n.id === h.n.id);
    let temps = null, changedAny = false, lastPitch = anchor.tono;
    if (copy) { temps = orig.map((n) => ({ ...n, id: C.newId(PT.piece()) })); t.notas.push(...temps.map((n) => ({ ...n }))); }
    const live = () => (copy ? t.notas.filter((n) => temps.some((x) => x.id === n.id)) : t.notas.filter((n) => ids.includes(n.id)));
    const sx0 = PT.sx, sy0 = PT.sy;
    track(e, (ev, p) => {
      autoScroll(p); size();
      const free = ev.altKey || free0;
      const dxT = (p.x - p0.x) / PT.zx + (PT.sx - sx0), dyP = (p.y - p0.y) + (PT.sy - sy0);
      if (Math.abs(p.x - p0.x) + Math.abs(p.y - p0.y) < 3 && !changedAny) return;
      changedAny = true;
      const L = live(), byId = new Map(orig.map((n, i) => [copy ? temps[i].id : n.id, n]));
      if (h.edge === 'move') {
        let d = PT.snap(anchor.tick + dxT, free) - anchor.tick; const minT = Math.min(...orig.map((n) => n.tick)); d = Math.max(-minT, d);
        const dm = -Math.round(dyP / PT.rowH);
        const np = toScale(clamp(anchor.tono + dm, 0, 127)), realDm = np - anchor.tono;
        for (const n of L) { const o = byId.get(n.id); n.tick = o.tick + d; n.tono = clamp(o.tono + realDm, 0, 127); if (realDm && !n.deletreoManual) delete n.deletreo; }
        if (np !== lastPitch) { lastPitch = np; PT.preview(np, anchor.vel); }
      } else if (h.edge === 'r') {
        const end = PT.snap(anchor.tick + anchor.dur + dxT, free), dd = end - (anchor.tick + anchor.dur), minLen = free ? 1 : Math.min(PT.gridTicks(anchor.tick), anchor.dur);
        for (const n of L) { const o = byId.get(n.id); n.dur = Math.max(minLen, o.dur + dd); }
      } else {
        const st = PT.snap(anchor.tick + dxT, free), dd = st - anchor.tick;
        for (const n of L) { const o = byId.get(n.id); const ns = clamp(o.tick + dd, 0, o.tick + o.dur - 1); n.dur = o.tick + o.dur - ns; n.tick = ns; }
      }
      C.sortNotes(t); draw();
    }, () => {
      const L = live().map((n) => ({ ...n }));
      if (copy) { t.notas = t.notas.filter((n) => !temps.some((x) => x.id === n.id)); if (changedAny) { PT.exec(C.cmdNotes(t.id, { add: L }, 'Copiar notas')); PT.sel = new Set(L.map((n) => n.id)); } else draw(); return; }
      // devolver al original y aplicar como un solo comando
      const back = new Map(orig.map((n) => [n.id, n])); t.notas = t.notas.map((n) => (back.has(n.id) ? { ...back.get(n.id) } : n)); C.sortNotes(t);
      if (changedAny) { PT.exec(C.cmdNotes(t.id, { mod: orig.map((o) => ({ before: o, after: L.find((x) => x.id === o.id) })) }, h.edge === 'move' ? 'Mover notas' : 'Cambiar duración')); if (h.edge !== 'move') PT.lastLen = L.find((x) => x.id === anchor.id)?.dur || PT.lastLen; }
      else { draw(); }
    });
  }
  function drawNote(e, free) {
    const t = PT.track(), p0 = pos(e, R.grid), m = toScale(yt(p0.y)); if (m < 0 || m > 127) return;
    const st = PT.snapFloor(xt(p0.x)), g = PT.gridTicks(st);
    const n = { id: C.newId(PT.piece()), tick: free ? Math.round(xt(p0.x)) : st, dur: PT.lastLen || g, tono: m, vel: PT.lastVel || 100, voz: 1, pentagrama: 1 };
    t.notas.push(n); C.sortNotes(t); PT.sel = new Set([n.id]); PT.preview(m, n.vel); draw();
    let stretched = false;
    track(e, (ev, p) => {
      autoScroll(p);
      if (Math.abs(p.x - p0.x) < 4 && !stretched) return; stretched = true;
      const end = PT.snap(xt(p.x), ev.altKey || free); const minLen = (ev.altKey || free) ? 1 : PT.gridTicks(n.tick);
      n.dur = Math.max(minLen, end - n.tick); draw();
    }, () => {
      const final = { ...n }; t.notas = t.notas.filter((x) => x.id !== n.id);
      PT.exec(C.cmdNotes(t.id, { add: [final] }, 'Dibujar nota')); PT.sel = new Set([final.id]); if (stretched) PT.lastLen = final.dur;
      PT.renderInspector(); PT.markScoreSel?.();
    });
  }
  function brush(e, free) {
    const t = PT.track(), p0 = pos(e, R.grid), m = toScale(yt(p0.y)); const len = PT.lastLen || PT.gridTicks(0);
    const added = []; const step = free ? len : Math.max(PT.gridTicks(0), len);
    const put = (tk) => { tk = PT.snapFloor(tk); const s = Math.floor(tk / step) * step; if (added.some((n) => n.tick === s) || t.notas.some((n) => n.tono === m && n.tick === s)) return; const n = { id: C.newId(PT.piece()), tick: s, dur: len, tono: m, vel: PT.lastVel || 100, voz: 1, pentagrama: 1 }; added.push(n); t.notas.push(n); C.sortNotes(t); };
    put(xt(p0.x)); PT.preview(m); draw();
    track(e, (ev, p) => { autoScroll(p); const a = Math.min(xt(p0.x), xt(p.x)), b = Math.max(xt(p0.x), xt(p.x)); for (let k = a; k <= b; k += step / 2) put(k); draw(); }, () => {
      const ids = new Set(added.map((n) => n.id)); t.notas = t.notas.filter((n) => !ids.has(n.id));
      if (added.length) { PT.exec(C.cmdNotes(t.id, { add: added }, 'Pincel')); PT.sel = new Set(ids); }
    });
  }
  function eraseDrag(e) {
    const t = PT.track(); if (!t) return; const gone = [];
    const at = (p) => { const h = hit(p.x, p.y); if (h && !gone.includes(h.n)) { gone.push(h.n); t.notas = t.notas.filter((n) => n !== h.n); draw(); } };
    at(pos(e, R.grid));
    track(e, (ev, p) => at(p), () => { if (!gone.length) return; t.notas.push(...gone); C.sortNotes(t); PT.exec(C.cmdNotes(t.id, { del: gone }, 'Borrar notas')); gone.forEach((n) => PT.sel.delete(n.id)); });
  }
  function cutAt(n, at) {
    const t = PT.track(); if (at <= n.tick || at >= n.tick + n.dur) return toast('Haz clic dentro de la nota, donde quieres cortarla');
    const a = { ...n, dur: at - n.tick }, b = { ...n, id: C.newId(PT.piece()), tick: at, dur: n.tick + n.dur - at };
    H().begin('Cortar nota'); PT.exec(C.cmdNotes(t.id, { mod: [{ before: n, after: a }], add: [b] }, 'Cortar nota')); H().end(); PT.sel = new Set([a.id, b.id]);
  }
  const H = () => PT.H();
  function joinFrom(n) {
    const t = PT.track();
    const next = t.notas.filter((x) => x.tono === n.tono && x.tick >= n.tick + n.dur - 1 && x.id !== n.id).sort((a, b) => a.tick - b.tick)[0];
    if (!next) return toast('No hay otra nota del mismo tono a la derecha');
    PT.exec(C.cmdNotes(t.id, { mod: [{ before: n, after: { ...n, dur: next.tick + next.dur - n.tick } }], del: [next] }, 'Unir notas')); PT.sel = new Set([n.id]);
  }
  /* ---------- regla ---------- */
  function bindRuler() {
    const cv = R.ruler;
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); rulerMenu(e); });
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const p0 = pos(e, cv), t0 = xt(p0.x); let dragging = false;
      track(e, (ev, p) => {
        if (!dragging && Math.abs(p.x - p0.x) < 5) return; dragging = true;
        const a = PT.snap(Math.min(t0, xt(p.x))), b = PT.snap(Math.max(t0, xt(p.x)));
        if (b > a) { PT.loop = { on: true, s: a, e: b }; PT.renderTop(); draw(); }
      }, () => { if (!dragging) { PT.seek(PT.snap(t0)); PT.cursor = PT.pos; } else if (PT.player.playing) PT.play(PT.posTick()); }, cv);
    });
  }
  function rulerMenu(e) {
    const p = PT.piece(), at = PT.snap(xt(pos(e, R.ruler).x)), barStart = PT.bars().filter((b) => b.start <= at).pop()?.start ?? 0;
    const items = [
      ['Marcador aquí…', () => { const t = prompt('Texto del marcador (letra de ensayo)', 'A'); if (t) PT.exec(C.cmdSet((pp) => pp, 'marcadores', p.marcadores, [...p.marcadores.filter((x) => x.tick !== at), { tick: at, texto: t }].sort((a, b) => a.tick - b.tick), 'Marcador')); }],
      ['Cambio de tempo aquí…', () => { const v = parseFloat(prompt('Tempo (BPM) desde ' + PT.fmtPos(at), Math.round(C.bpmAt(p, at)))); if (v > 0) PT.exec(C.cmdSet((pp) => pp, 'mapaTempo', p.mapaTempo, [...p.mapaTempo.filter((x) => x.tick !== at), { tick: at, bpm: clamp(v, 10, 400) }].sort((a, b) => a.tick - b.tick), 'Tempo')); }],
      ['Cambio de compás aquí (desde el compás)…', () => { const v = prompt('Compás (por ejemplo 3/4 o 6/8) desde el compás ' + PT.fmtPos(barStart).split('.')[0], '3/4'); const m = v && v.match(/^(\d+)\s*\/\s*(\d+)$/); if (m) PT.exec(C.cmdSet((pp) => pp, 'mapaCompas', p.mapaCompas, [...p.mapaCompas.filter((x) => x.tick !== barStart), { tick: barStart, num: +m[1], den: +m[2] }].sort((a, b) => a.tick - b.tick), 'Compás')); }],
      ['Cambio de tonalidad aquí…', () => { const v = prompt('Armadura: número de sostenidos (2) o de bemoles (−3), y «m» si es menor. Ej.: 2 · −3m', '0'); const m = v && v.trim().match(/^(-?\d+)\s*(m?)$/); if (m) PT.exec(C.cmdSet((pp) => pp, 'mapaTonalidad', p.mapaTonalidad, [...p.mapaTonalidad.filter((x) => x.tick !== barStart), { tick: barStart, fifths: clamp(+m[1], -7, 7), modo: m[2] ? 'menor' : 'mayor' }].sort((a, b) => a.tick - b.tick), 'Tonalidad')); }],
      ['Quitar cambios aquí', () => { H().begin('Quitar cambios'); ['marcadores', 'mapaTempo', 'mapaCompas', 'mapaTonalidad'].forEach((k) => { const keep = p[k].filter((x) => x.tick === 0 && k !== 'marcadores' ? true : x.tick !== at && x.tick !== barStart); if (keep.length !== p[k].length) PT.exec(C.cmdSet((pp) => pp, k, p[k], keep)); }); H().end(); }],
    ];
    const m = el('div', { class: 'soli-menu pr-menu', role: 'menu', style: `left:${e.clientX}px;top:${e.clientY}px` }, items.map(([l, fn]) => el('button', { role: 'menuitem', onclick: () => { m.remove(); fn(); } }, l)));
    document.body.append(m); m.querySelector('button').focus();
    const off = (ev) => { if (!m.contains(ev.target)) { m.remove(); window.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => window.addEventListener('pointerdown', off, true)); m.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') m.remove(); ev.stopPropagation(); });
  }
  /* ---------- teclado de piano ---------- */
  function bindKeys() {
    const cv = R.keys; let held = null;
    cv.addEventListener('wheel', (e) => { e.preventDefault(); PT.sy = clamp(PT.sy + e.deltaY, 0, Math.max(0, 128 * PT.rowH - R.H)); size(); draw(); }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      const m = yt(pos(e, cv).y); if (m < 0 || m > 127) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) { const ids = (PT.track()?.notas || []).filter((n) => n.tono === m).map((n) => n.id); PT.select(ids, e.shiftKey && (e.ctrlKey || e.metaKey)); toast(`${ids.length} nota(s) de ${C.toneName(m, C.keyAt(PT.piece(), 0)?.fifths ?? null)} seleccionadas`); return; }
      held = m; PT.liveOn(m, 100); if (PT.step || PT.entry) PT.stepInsert(m, 100);
      track(e, (ev, p) => { const k = yt(p.y); if (k !== held && k >= 0 && k <= 127) { PT.liveOff(held); held = k; PT.liveOn(k, 100); } }, () => { PT.liveOff(held); held = null; }, cv);
    });
  }
  /* ---------- carril inferior ---------- */
  function bindLane() {
    const s = sel(LANES, PT.lane, (v) => { PT.lane = v; buildLaneHead(); draw(); }, { 'aria-label': 'Carril' });
    function buildLaneHead() {
      const extra = PT.lane === 'vel' ? el('button', { class: 'btn pt-b', title: 'Escalar la velocity de la selección (o de todas)', onclick: () => { const v = parseFloat(prompt('Escalar velocity (%)', '110')); if (v > 0) PT.editNotes('Escalar velocity', (xs) => xs.map((n) => ({ ...n, vel: clamp(Math.round(n.vel * v / 100), 1, 127) })), sOrAll()); } }, 'Escalar %')
        : el('button', { class: 'btn pt-b', title: 'Quitar puntos que no cambian nada', onclick: () => reducePoints() }, 'Reducir puntos');
      R.laneHead.replaceChildren(s, extra, el('small', { class: 'pt-hint' }, 'Arrastra para dibujar · Mayús: línea/rampa · botón derecho: borrar'));
    }
    buildLaneHead();
    const cv = R.lane;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (guardLocked() && PT.lane !== 'tempo') return;
      const p0 = pos(e, cv), line = e.shiftKey, erase = e.button === 2;
      if (PT.lane === 'vel') return velDrag(e, p0, line);
      laneDrag(e, p0, line, erase);
    });
  }
  function velDrag(e, p0, line) {
    const t = PT.track(), cands = PT.sel.size ? t.notas.filter((n) => PT.sel.has(n.id)) : t.notas;
    const orig = new Map(cands.map((n) => [n.id, n.vel]));
    let last = p0;
    const applyAt = (xa, xb, va, vb) => { const a = Math.min(xa, xb), b = Math.max(xa, xb); for (const n of cands) { const x = tx(n.tick); if (x >= a - 3 && x <= b + 3) { const f = b > a ? (x - xa) / (xb - xa) : 0; n.vel = clamp(Math.round(va + (vb - va) * clamp(f, 0, 1)), 1, 127); } } };
    if (!line) applyAt(p0.x, p0.x, laneVal(p0.y), laneVal(p0.y));
    track(e, (ev, p) => {
      if (line) { for (const n of cands) n.vel = orig.get(n.id); R.laneLine = { x0: p0.x, y0: p0.y, x1: p.x, y1: p.y }; applyAt(p0.x, p.x, laneVal(p0.y), laneVal(p.y)); }
      else { applyAt(last.x, p.x, laneVal(last.y), laneVal(p.y)); last = p; }
      draw();
    }, () => {
      R.laneLine = null;
      const mods = cands.filter((n) => n.vel !== orig.get(n.id)).map((n) => ({ before: { ...n, vel: orig.get(n.id) }, after: { ...n } }));
      for (const n of cands) n.vel = orig.get(n.id);
      if (mods.length) { PT.exec(C.cmdNotes(t.id, { mod: mods }, 'Velocity')); PT.lastVel = mods[mods.length - 1].after.vel; } else draw();
    }, R.lane);
  }
  function laneTarget() {
    const t = PT.track();
    if (PT.lane === 'tempo') return { obj: (pp) => pp, key: 'mapaTempo', vkey: 'bpm', get: () => PT.piece().mapaTempo, filt: () => true, mk: (tick, v) => ({ tick, bpm: v }) };
    if (PT.lane === 'bend') return { obj: (pp) => C.trackById(pp, t.id), key: 'pitchBend', vkey: 'valor', get: () => t.pitchBend, filt: () => true, mk: (tick, v) => ({ tick, valor: v }) };
    if (PT.lane === 'pres') return { obj: (pp) => C.trackById(pp, t.id), key: 'presion', vkey: 'valor', get: () => t.presion, filt: () => true, mk: (tick, v) => ({ tick, valor: v }) };
    const cc = +PT.lane.slice(2);
    return { obj: (pp) => C.trackById(pp, t.id), key: 'eventosCC', vkey: 'valor', get: () => t.eventosCC, filt: (x) => x.cc === cc, mk: (tick, v) => ({ tick, cc, valor: v }) };
  }
  function laneDrag(e, p0, line, erase) {
    const L = laneTarget(), target = L.obj(PT.piece()); if (!target) return;
    const before = JSON.parse(JSON.stringify(L.get()));
    const step = PT.lane === 'tempo' ? Math.max(Q / 4, PT.gridTicks(0)) : PT.grid === 'libre' ? Q / 16 : PT.gridTicks(0);
    const setRange = (ta, tb, va, vb) => {
      const a = Math.max(0, Math.min(ta, tb)), b = Math.max(ta, tb);
      let arr = target[L.key].filter((x) => !(L.filt(x) && x.tick >= PT.snapFloor(a) && x.tick <= b && !(PT.lane === 'tempo' && x.tick === 0 && erase)));
      if (!erase) for (let k = PT.snapFloor(a); k <= b; k += step) { const f = tb !== ta ? (k - ta) / (tb - ta) : 0; arr.push(L.mk(k, Math.round(va + (vb - va) * clamp(f, 0, 1)))); }
      if (PT.lane === 'tempo') { arr = arr.filter((x, i, A) => A.findIndex((y) => y.tick === x.tick) === i); if (!arr.some((x) => x.tick === 0)) arr.push(L.mk(0, C.bpmAt(PT.piece(), 0))); }
      target[L.key] = arr.sort((x, y) => x.tick - y.tick);
    };
    let last = { t: xt(p0.x), v: laneVal(p0.y) };
    if (!line) setRange(last.t, last.t, last.v, last.v);
    draw();
    track(e, (ev, p) => {
      const now = { t: xt(p.x), v: laneVal(p.y) };
      if (line && !erase) { target[L.key] = JSON.parse(JSON.stringify(before)); R.laneLine = { x0: p0.x, y0: p0.y, x1: p.x, y1: p.y }; setRange(xt(p0.x), now.t, laneVal(p0.y), now.v); }
      else { setRange(last.t, now.t, last.v, now.v); last = now; }
      PT.ver++; draw();
    }, () => {
      R.laneLine = null; const after = JSON.parse(JSON.stringify(target[L.key])); target[L.key] = before;
      if (JSON.stringify(after) !== JSON.stringify(before)) PT.exec(C.cmdSet(L.obj, L.key, before, after, PT.lane === 'tempo' ? 'Tempo' : 'Controlador'));
      else draw();
    }, R.lane);
  }
  function reducePoints() {
    const L = laneTarget(), arr = L.get(); if (!arr?.length) return;
    const keep = []; let prev = null;
    for (const x of arr.slice().sort((a, b) => a.tick - b.tick)) { if (!L.filt(x)) { keep.push(x); continue; } if (prev && prev[L.vkey] === x[L.vkey]) continue; keep.push(x); prev = x; }
    const n = arr.length - keep.length;
    if (n) PT.exec(C.cmdSet(L.obj, L.key, arr, keep, 'Reducir puntos'));
    toast(n ? `✓ ${n} punto(s) redundantes quitados` : 'No había puntos redundantes');
  }
})();
