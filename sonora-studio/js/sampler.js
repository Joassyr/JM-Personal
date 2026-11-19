'use strict';
/* =========================================================================
 * SONORA STUDIO — Plugin «Mis sonidos» (sampler)
 *  Instrumento hecho con TUS grabaciones o archivos:
 *   - Cromático: un sonido (o varios por registro) repartido en todo el teclado.
 *   - Kit: cada sonido en su propia tecla o pad (C1 = nota 36 = pad A1 del MPK).
 *  Se elige en Instrumento → Sonido → «🔌 Mis sonidos». La configuración se
 *  guarda con el proyecto (S.sampler) y se comparte con el equipo.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, toast } = SN;
  const NOTES = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
  const noteName = (n) => NOTES[n % 12] + (Math.floor(n / 12) - 1);
  const cfg = () => (S.sampler = S.sampler || { mode: 'chromatic', zones: [], attack: 0.003, release: 0.25, gain: 0.9, loop: false });
  /** Lee la nota del nombre del archivo: «Piano C4», «violin_A#3», «Do4», «60». */
  function noteFromName(name) {
    const en = name.match(/(?:^|[^a-z])([A-G])(#|b)?(-?\d)(?![\d])/i);
    if (en) { const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[en[1].toUpperCase()]; return base + (en[2] === '#' ? 1 : en[2] === 'b' ? -1 : 0) + (+en[3] + 1) * 12; }
    const es = name.match(/(Do|Re|Mi|Fa|Sol|La|Si)(#|b)?(-?\d)/i);
    if (es) { const base = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 }[es[1].toLowerCase()]; return base + (es[2] === '#' ? 1 : es[2] === 'b' ? -1 : 0) + (+es[3] + 1) * 12; }
    const num = name.match(/(?:^|\D)(\d{2,3})(?:\D|$)/); if (num && +num[1] >= 21 && +num[1] <= 108) return +num[1];
    return null;
  }
  function addZone(bufferId) {
    const c = cfg(), b = S.buffers[bufferId]; if (!b) return;
    SN.commit();
    const used = new Set(c.zones.map((z) => z.root));
    let root = c.mode === 'kit' ? 36 : noteFromName(b.name) ?? 60;
    while (used.has(root) && root < 127) root++;
    c.zones.push({ bufferId, root });
    c.zones.sort((a, z) => a.root - z.root);
  }

  SonoraPlugins.register({
    id: 'sampler', name: 'Mis sonidos (sampler)', type: 'instrument', author: 'Sonora', version: '1.0',
    description: 'Toca tus propios sonidos con el teclado o los pads: un sonido afinado en todas las teclas, varios por registro, o un kit con un sonido por tecla.',
    create(ctx, out) {
      const voices = new Map();
      function zoneFor(n) {
        const c = cfg(), zs = c.zones.filter((z) => S.buffers[z.bufferId]);
        if (!zs.length) return null;
        if (c.mode === 'kit') return zs.find((z) => z.root === n) || null;
        return zs.reduce((best, z) => (Math.abs(z.root - n) < Math.abs(best.root - n) ? z : best), zs[0]);
      }
      return {
        noteOn(n, vel = 0.8, t = ctx.currentTime) {
          const c = cfg(), z = zoneFor(n);
          if (!z) { if (!cfg().zones.length) toast('Mis sonidos: agrega un sonido en Instrumento → Sonido'); return; }
          voices.get(n)?.stop(t);
          const src = ctx.createBufferSource(), g = ctx.createGain();
          src.buffer = S.buffers[z.bufferId].buffer;
          if (c.mode !== 'kit') src.playbackRate.value = Math.pow(2, (n - z.root) / 12);
          src.loop = !!c.loop;
          const amp = c.gain * (0.3 + 0.7 * vel);
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + Math.max(0.001, c.attack));
          src.connect(g); g.connect(out); src.start(t);
          const v = { stop(at) { const r = Math.max(0.01, cfg().release); g.gain.cancelScheduledValues(at); g.gain.setValueAtTime(g.gain.value, at); g.gain.setTargetAtTime(0, at, r / 4); try { src.stop(at + r * 2 + 0.05); } catch (e) { /* */ } } };
          src.onended = () => { if (voices.get(n) === v) voices.delete(n); };
          voices.set(n, v);
        },
        noteOff(n, at = ctx.currentTime) {
          const c = cfg(); const v = voices.get(n); if (!v) return;
          if (c.mode === 'kit' && !c.loop) return; // en un kit el golpe suena completo
          v.stop(Math.max(at, ctx.currentTime)); voices.delete(n);
        },
        set() {},
        dispose() { voices.forEach((v) => v.stop(ctx.currentTime)); voices.clear(); },
        ui() { return panel(); },
      };
    },
  });

  /* ---------------- interfaz (dentro de Instrumento) ---------------- */
  function panel() {
    const c = cfg(), redraw = () => window.SonoraInstrument?.render();
    const sel = (val, opts, f) => { const s = el('select', {}, opts.map(([v, n]) => el('option', { value: v, selected: String(val) === String(v) }, n))); s.onchange = () => { SN.commit(); f(s.value); redraw(); }; return s; };
    const noteOpts = Array.from({ length: 73 }, (_, i) => [24 + i, `${noteName(24 + i)} · ${24 + i}`]);
    const lib = Object.values(S.buffers).filter((b) => !b.hidden);
    const cats = {}; lib.forEach((b) => (cats[b.cat] = cats[b.cat] || []).push(b));
    const add = el('select', { class: 'add-song' }, el('option', { value: '' }, '+ Agregar un sonido de la biblioteca…'),
      Object.entries(cats).map(([cat, bs]) => el('optgroup', { label: cat }, bs.map((b) => el('option', { value: b.id }, b.name)))));
    add.onchange = () => { if (add.value) { addZone(add.value); redraw(); } };
    const files = el('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: true, onchange: async (e) => { const ids = await SN.importFiles(e.target.files, 'Mis sonidos'); ids.forEach(addZone); redraw(); } });
    const rows = c.zones.map((z, i) => {
      const b = S.buffers[z.bufferId];
      return el('div', { class: 'zone-row' },
        el('span', { class: 'zone-name', title: b?.name }, b ? b.name : '(sonido no disponible)'),
        sel(z.root, noteOpts, (v) => { z.root = +v; c.zones.sort((a, q) => a.root - q.root); }),
        el('button', { class: 'icon-btn ghost', title: 'Probar', onclick: () => window.SonoraInstrument?.noteOn(z.root) }, '▶'),
        el('button', { class: 'icon-btn ghost', title: 'Quitar', onclick: () => { SN.commit(); c.zones.splice(i, 1); redraw(); } }, '✕'));
    });
    const knob = (label, k, min, max, fmt, log) => SN.knob({ label, min, max, value: c[k], def: { attack: 0.003, release: 0.25, gain: 0.9 }[k], log, fmt, onInput: (v) => { c[k] = v; } });
    return el('div', { class: 'sampler' },
      el('div', { class: 'grid2' },
        el('label', { class: 'field' }, el('span', {}, 'Modo'), sel(c.mode, [['chromatic', 'Cromático: el sonido se afina en todas las teclas'], ['kit', 'Kit: un sonido por tecla o pad']], (v) => { c.mode = v; if (v === 'kit') c.zones.forEach((z, k) => { z.root = 36 + k; }); })),
        el('label', { class: 'check', title: 'Para sonidos largos (pads, drones): suena mientras mantienes la tecla' }, (() => { const x = el('input', { type: 'checkbox' }); x.checked = !!c.loop; x.onchange = () => { SN.commit(); c.loop = x.checked; }; return x; })(), el('span', {}, 'Repetir en bucle mientras se mantiene'))),
      el('div', { class: 'zone-list' }, rows.length ? rows : el('p', { class: 'hint' }, c.mode === 'kit' ? 'Agrega tus golpes o efectos: el primero queda en C1 (pad A1 del MPK mini), el siguiente en C#1 (A2)…' : 'Agrega un sonido (una nota de tu instrumento, tu voz, una campana…). Si el nombre del archivo trae la nota —«Violin A4.wav», «Do3»— se ubica solo; con varios sonidos, cada tecla usa el más cercano.')),
      el('div', { class: 'row-form' }, add, el('label', { class: 'btn small' }, '＋ Importar archivos', files)),
      el('div', { class: 'kn' }, knob('Ataque', 'attack', 0.001, 2, (v) => (v < 1 ? Math.round(v * 1000) + 'ms' : v.toFixed(1) + 's'), true), knob('Relajación', 'release', 0.01, 5, (v) => v.toFixed(2) + 's', true), knob('Volumen', 'gain', 0.05, 1.5, (v) => Math.round(v * 100) + '%')));
  }
  window.SonoraSampler = { noteFromName, addZone, cfg };
})();
