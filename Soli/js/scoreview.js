'use strict';
/* =========================================================================
 * SOLI — Partitura · vista de partitura (Verovio) y entrada de notas
 * El modelo se convierte en MusicXML y Verovio (en un Worker) lo dibuja en
 * SVG. Nunca se edita el SVG: se edita el modelo y se vuelve a dibujar.
 * Clic en una nota = la misma nota en el piano roll (por su id).
 * Entrada de notas al estilo MuseScore: N, letras A–G, 1–7, punto, 0.
 * ========================================================================= */
(() => {
  const SN = window.Sonora, PT = window.SoliPT; if (!SN || !PT) return;
  const { el, toast } = SN;
  const C = window.SoliScore, Q = C.PPQ;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const V = { host: null, box: null, bar: null, scale: 42, pan: true, concierto: false, shift: 0, hidden: new Set(), busy: false, again: false, map: new Map(), pages: [], loaded: false };

  PT.buildScore = (host) => {
    V.host = host;
    V.bar = el('div', { class: 'sv-bar', role: 'toolbar', 'aria-label': 'Partitura' });
    V.box = el('div', { class: 'sv-box', tabindex: '0', 'aria-label': 'Partitura (solo lectura; edita en el piano roll o con la entrada de notas)' });
    V.status = el('div', { class: 'sv-status', 'aria-live': 'polite' });
    host.append(V.bar, V.status, V.box);
    V.box.addEventListener('click', (e) => {
      let g = e.target.closest('g.note');
      if (!g) { // cabezas huecas (blancas, redondas) o clic cerca: la nota más cercana
        let best = null, bd = 22;
        V.box.querySelectorAll('g.note').forEach((x) => { const r = (x.querySelector('.notehead') || x).getBoundingClientRect(); const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)); if (d < bd) { bd = d; best = x; } });
        g = best; if (!g) return;
      }
      const id = (g.dataset.id || g.id).split('~')[0]; if (!PT.findNote(id)) return;
      PT.selectNoteId(id, e.shiftKey); if (PT.entry) { const f = PT.findNote(id); PT.cursor = f.n.tick + f.n.dur; PT.redraw?.(); }
      const f = PT.findNote(id); if (f) PT.preview(f.n.tono, f.n.vel);
    });
    buildBar();
  };
  function buildBar() {
    const p = PT.piece(); if (!p || !V.bar) return;
    const size = el('input', { type: 'range', min: 20, max: 90, value: V.scale, 'aria-label': 'Tamaño', title: 'Tamaño de la partitura', onchange: () => { V.scale = +size.value; PT.renderScore(); } });
    const mode = el('div', { class: 'pt-seg' }, el('button', { class: V.pan ? 'on' : '', title: 'Una sola línea que se desplaza (como Sibelius)', onclick: () => { V.pan = true; buildBar(); PT.renderScore(); } }, 'Panorámica'), el('button', { class: V.pan ? '' : 'on', title: 'Páginas', onclick: () => { V.pan = false; buildBar(); PT.renderScore(); } }, 'Páginas'));
    const conc = el('label', { class: 'check', title: 'Sonido real: los instrumentos transpositores se escriben como suenan' }, el('input', { type: 'checkbox', checked: V.concierto, onchange: (e) => { V.concierto = e.target.checked; PT.renderScore(); } }), 'Sonido real');
    const shift = el('select', { 'aria-label': 'Transponer la vista', title: 'Transponer solo la vista (no cambia la música)', onchange: () => { V.shift = +shift.value; PT.renderScore(); } }, Array.from({ length: 25 }, (_, i) => i - 12).map((v) => el('option', { value: v, selected: v === V.shift }, v === 0 ? 'Vista sin transponer' : `Vista ${v > 0 ? '+' : ''}${v} semitonos`)));
    const tracks = el('details', { class: 'sv-tracks' }, el('summary', {}, 'Pistas'), p.pistas.map((t) => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: !V.hidden.has(t.id), onchange: (e) => { if (e.target.checked) V.hidden.delete(t.id); else V.hidden.add(t.id); PT.renderScore(); } }), t.nombre)));
    V.bar.replaceChildren(el('div', { class: 'pr-l' }, 'Tamaño', size), mode, conc, shift, tracks,
      el('button', { class: 'btn pt-b', title: 'Descargar la partitura como SVG', onclick: exportSvg }, 'SVG'),
      el('button', { class: 'btn pt-b', title: 'Imprimir o guardar como PDF (desde el diálogo de impresión)', onclick: printScore }, 'Imprimir / PDF'));
  }
  PT.buildScoreBar = buildBar;
  PT.renderScore = async () => {
    if (!V.box || !PT.piece()) return;
    if (PT.view === 'roll') return;
    if (V.busy) { V.again = true; return; }
    V.busy = true; V.again = false;
    const p = PT.piece(), tracks = p.pistas.filter((t) => !V.hidden.has(t.id)).map((t) => t.id);
    if (!tracks.length) { V.box.replaceChildren(el('p', { class: 'pt-hint sv-empty' }, 'No hay pistas visibles.')); V.busy = false; return; }
    if (!V.loaded) V.status.textContent = 'Cargando el motor de partitura (la primera vez tarda unos segundos)…';
    const w = Math.max(400, V.box.clientWidth - 24);
    const options = { scale: V.scale, svgViewBox: !V.pan, breaks: V.pan ? 'none' : 'auto', pageWidth: V.pan ? 60000 : Math.round(w * 100 / V.scale), pageMarginLeft: 50, pageMarginRight: 50, pageMarginTop: 40, pageMarginBottom: 40, spacingSystem: 12 };
    const t0 = performance.now();
    const r = await PT.call({ type: 'render', piece: C.canonical(p), xmlOpts: { display: true, tracks, concierto: V.concierto, desplazar: V.shift }, options });
    V.busy = false; V.loaded = true;
    if (!r.ok) { V.status.textContent = 'No se pudo dibujar la partitura: ' + r.error; }
    else {
      V.status.textContent = '';
      V.pages = r.pages;
      V.box.innerHTML = r.pages.map((s, i) => `<div class="sv-page" data-page="${i + 1}">${s}</div>`).join('');

      V.map = new Map();
      V.box.querySelectorAll('g.note').forEach((g) => { const id = (g.dataset.id || g.id).split('~')[0]; if (!V.map.has(id)) V.map.set(id, []); V.map.get(id).push(g); });
      V.box.dataset.ms = Math.round(performance.now() - t0);
      PT.markScoreSel();
    }
    if (V.again) PT.renderScore();
  };
  PT.markScoreSel = () => {
    if (!V.box) return;
    V.box.querySelectorAll('g.note.sel').forEach((g) => g.classList.remove('sel'));
    let first = null;
    for (const id of PT.sel) (V.map.get(id) || []).forEach((g) => { g.classList.add('sel'); first = first || g; });
    if (first && !PT.player.playing) scrollInto(first);
  };
  function scrollInto(g) {
    const r = g.getBoundingClientRect(), b = V.box.getBoundingClientRect();
    if (r.left < b.left + 20 || r.right > b.right - 20) V.box.scrollLeft += r.left - b.left - b.width * 0.3;
    if (r.top < b.top + 10 || r.bottom > b.bottom - 10) V.box.scrollTop += r.top - b.top - b.height * 0.3;
  }
  let lastPlaying = new Set();
  /** Durante la reproducción: resalta lo que suena y sigue el cabezal. */
  PT.scoreFollow = () => {
    if (!V.box || PT.view === 'roll' || !V.map.size) return;
    const now = PT.player.playing ? PT.player.activeIds() : new Set();
    for (const id of lastPlaying) if (!now.has(id)) (V.map.get(id) || []).forEach((g) => g.classList.remove('playing'));
    let first = null;
    for (const id of now) (V.map.get(id) || []).forEach((g) => { g.classList.add('playing'); first = first || g; });
    if (first && ![...lastPlaying].some((x) => now.has(x))) scrollInto(first);
    lastPlaying = now;
  };
  function exportSvg() {
    if (!V.pages.length) return toast('Abre la vista de partitura primero');
    const nm = (PT.piece().meta.titulo || 'partitura').replace(/[\\/:*?"<>|]+/g, '_');
    if (V.pages.length === 1) SN.download(new Blob([V.pages[0]], { type: 'image/svg+xml' }), nm + '.svg');
    else { const enc = new TextEncoder(); SN.download(new Blob([C.zipStore(Object.fromEntries(V.pages.map((s, i) => [`${nm}-p${i + 1}.svg`, enc.encode(s)])))], { type: 'application/zip' }), nm + '-svg.zip'); }
    toast('✓ Partitura descargada en SVG');
  }
  async function printScore() {
    const p = PT.piece();
    const r = await PT.call({ type: 'render', piece: C.canonical(p), xmlOpts: { display: true, tracks: p.pistas.filter((t) => !V.hidden.has(t.id)).map((t) => t.id), concierto: V.concierto, desplazar: V.shift }, options: { scale: 40, breaks: 'auto', pageWidth: 2100, pageHeight: 2970, adjustPageHeight: false, header: 'auto' } });
    if (!r.ok) return toast('No se pudo preparar la impresión: ' + r.error);
    const f = el('iframe', { style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0', 'aria-hidden': 'true' }); document.body.append(f);
    const d = f.contentDocument; d.open(); d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${(p.meta.titulo || 'Partitura').replace(/</g, '')}</title><style>@page{size:A4;margin:0}body{margin:0}div{page-break-after:always;width:210mm;height:297mm}svg{width:100%;height:auto}</style></head><body>${r.pages.map((s) => `<div>${s}</div>`).join('')}</body></html>`); d.close();
    setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.parentNode && f.parentNode.removeChild(f), 60000); }, 300);
  }

  /* ---------- entrada de notas (al estilo MuseScore) ---------- */
  const DUR_KEYS = { 1: Q / 16, 2: Q / 8, 3: Q / 4, 4: Q / 2, 5: Q, 6: 2 * Q, 7: 4 * Q, 8: 8 * Q };
  const STEP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  PT.entryVoice = 1;
  let lastPitch = 67;
  PT.entryKey = (e) => {
    const k = e.key, low = k.toLowerCase(), t = PT.track(), p = PT.piece();
    if (!t) return false;
    if (DUR_KEYS[k] && !e.altKey) { PT.entryDur = DUR_KEYS[k]; PT.renderInspector(); PT.redraw?.(); toast('Duración: ' + PT.durName(PT.entryLen())); return true; }
    if (e.altKey && /^[1-4]$/.test(k)) { PT.entryVoice = +k; toast('Voz ' + k); return true; }
    if (k === '.') { PT.entryDot = !PT.entryDot; PT.renderInspector(); PT.redraw?.(); toast('Puntillo ' + (PT.entryDot ? 'sí' : 'no')); return true; }
    if (k === '0') { PT.cursor += PT.entryLen(); PT.redraw?.(); PT.renderInspector(); return true; }
    if (k === 'Escape') { PT.toggleEntry(); return true; }
    if (STEP[low] != null && !e.ctrlKey && !e.metaKey) {
      if (t.bloqueada) { toast('La pista está bloqueada'); return true; }
      // nota de la escala (con la armadura) más cercana a la anterior
      const ka = C.keyAlters(C.keyAt(p, PT.cursor)?.fifths || 0), alt = ka[low.toUpperCase()] || 0, pc = (STEP[low] + alt + 12) % 12;
      let best = null; for (let o = -1; o <= 9; o++) { const m = (o + 1) * 12 + pc; if (m < 0 || m > 127) continue; if (best == null || Math.abs(m - lastPitch) < Math.abs(best - lastPitch)) best = m; }
      const chord = e.shiftKey, last = PT.lastEntered && t.notas.find((n) => n.id === PT.lastEntered);
      const at = chord && last ? last.tick : PT.cursor, len = chord && last ? last.dur : PT.entryLen();
      if (chord && last) { best = last.tono + ((pc - last.tono % 12 + 12) % 12 || 12); }
      best = clamp(best, 0, 127);
      const n = { id: C.newId(p), tick: at, dur: len, tono: best, vel: 90, voz: PT.entryVoice, pentagrama: 1 };
      if (!chord) { const over = t.notas.filter((x) => (x.voz || 1) === PT.entryVoice && x.tick < at + len && x.tick + x.dur > at); if (over.length) PT.exec(C.cmdNotes(t.id, { del: over.filter((x) => x.tick >= at), mod: over.filter((x) => x.tick < at).map((x) => ({ before: x, after: { ...x, dur: at - x.tick } })) }, 'Sobrescribir')); }
      PT.exec(C.cmdNotes(t.id, { add: [n] }, 'Escribir nota'));
      PT.lastEntered = n.id; lastPitch = best; if (!chord) PT.cursor = at + len;
      PT.sel = new Set([n.id]); PT.preview(n.tono); PT.redraw?.(); PT.renderInspector(); PT.scrollToTick?.(PT.cursor);
      return true;
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      const d = (k === 'ArrowUp' ? 1 : -1) * (e.ctrlKey || e.metaKey ? 12 : 1);
      const ns = PT.selected(); if (!ns.length) return true;
      PT.editNotes('Transponer', (xs) => C.transpose(xs, d), ns); lastPitch = clamp(lastPitch + d, 0, 127); PT.preview(ns[0].tono + d); e.preventDefault(); return true;
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { PT.cursor = Math.max(0, PT.cursor + (k === 'ArrowRight' ? 1 : -1) * PT.entryLen()); PT.redraw?.(); PT.renderInspector(); e.preventDefault(); return true; }
    if (k === '+') { const last = PT.lastEntered && t.notas.find((n) => n.id === PT.lastEntered); if (last) { PT.exec(C.cmdNotes(t.id, { mod: [{ before: last, after: { ...last, dur: last.dur + PT.entryLen() } }] }, 'Ligadura')); PT.cursor = last.tick + last.dur + PT.entryLen(); } return true; }
    if (k === 'Backspace' || k === 'Delete') { const ns = PT.selected(); if (ns.length) { const s0 = Math.min(...ns.map((n) => n.tick)); PT.deleteSel(); PT.cursor = s0; PT.redraw?.(); } e.preventDefault(); return true; }
    return false;
  };
})();
