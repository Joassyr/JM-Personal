'use strict';
/* =========================================================================
 * SONORA STUDIO — Efectos por clip (capas, como en Premiere)
 *  Cada clip del Arreglo tiene su propio volumen, fundidos, bucle y una pila
 *  de CAPAS de efectos (eco, catedral, sala, filtro, EQ, radio…). Las capas
 *  no tocan el audio: se aplican al reproducir y al exportar. Se encienden,
 *  apagan, reordenan o quitan cuando quieras, sin deshacer nada.
 *    clip.efx = [{ id: <plugin de efecto>, on: true, params: {…} }]
 *  Usa los mismos plugins de efecto que las pistas (incluidos los tuyos).
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, toast } = SN;
  const P = SonoraPlugins;
  const pct = (v) => Math.round(v * 100) + '%';
  const hz = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) + ' Hz';
  const db = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';

  /* ---------------- efectos que faltaban (sirven también como inserts de pista) ---------------- */
  P.register({
    id: 'eco', name: 'Eco', type: 'effect', author: 'Sonora', version: '1.0', description: 'Repeticiones del sonido: de un eco corto a un valle lejano.',
    params: [{ k: 'time', label: 'Tiempo', min: 0.05, max: 1.5, def: 0.35, log: true, fmt: (v) => Math.round(v * 1000) + ' ms' }, { k: 'fb', label: 'Repeticiones', min: 0, max: 0.9, def: 0.45, fmt: pct }, { k: 'tone', label: 'Tono', min: 800, max: 12000, def: 4500, log: true, fmt: hz }, { k: 'mix', label: 'Mezcla', min: 0, max: 1, def: 0.35, fmt: pct }],
    create(c) {
      const input = c.createGain(), output = c.createGain(), dry = c.createGain(), wet = c.createGain(), d = c.createDelay(2), fb = c.createGain(), lp = c.createBiquadFilter();
      lp.type = 'lowpass'; input.connect(dry); dry.connect(output); input.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(output);
      return { input, output, set: (k, v) => { if (k === 'time') d.delayTime.value = v; if (k === 'fb') fb.gain.value = v; if (k === 'tone') lp.frequency.value = v; if (k === 'mix') wet.gain.value = v; } };
    },
  });
  P.register({
    id: 'sala', name: 'Reverb de sala', type: 'effect', author: 'Sonora', version: '1.0', description: 'Ambiente de habitación, salón o templo pequeño.',
    params: [{ k: 'size', label: 'Tamaño', min: 0.3, max: 4, def: 1.6, fmt: (v) => v.toFixed(1) + ' s' }, { k: 'mix', label: 'Mezcla', min: 0, max: 1, def: 0.3, fmt: pct }],
    create(c) {
      const input = c.createGain(), output = c.createGain(), dry = c.createGain(), wet = c.createGain(), cv = c.createConvolver();
      cv.buffer = Engine.makeImpulse(c, 1.6, 3); input.connect(dry); dry.connect(output); input.connect(cv); cv.connect(wet); wet.connect(output);
      let size = 1.6;
      return { input, output, set: (k, v) => { if (k === 'size' && Math.abs(v - size) > 0.15) { size = v; cv.buffer = Engine.makeImpulse(c, v, 3); } if (k === 'mix') { wet.gain.value = v; dry.gain.value = 1 - v * 0.3; } } };
    },
  });
  P.register({
    id: 'filtro', name: 'Filtro', type: 'effect', author: 'Sonora', version: '1.0', description: 'Quita graves o agudos: voz lejana, a través de una pared, bajo el agua.',
    params: [{ k: 'type', label: 'Tipo', min: 0, max: 2, def: 0, fmt: (v) => ['Paso bajo', 'Paso alto', 'Paso banda'][Math.round(v)] }, { k: 'freq', label: 'Frecuencia', min: 60, max: 16000, def: 2000, log: true, fmt: hz }, { k: 'q', label: 'Resonancia', min: 0.3, max: 12, def: 0.9, log: true, fmt: (v) => v.toFixed(1) }],
    create(c) {
      const f = c.createBiquadFilter();
      return { input: f, output: f, set: (k, v) => { if (k === 'type') f.type = ['lowpass', 'highpass', 'bandpass'][Math.round(v)]; if (k === 'freq') f.frequency.value = v; if (k === 'q') f.Q.value = v; } };
    },
  });
  P.register({
    id: 'eq3', name: 'Ecualizador', type: 'effect', author: 'Sonora', version: '1.0', description: 'Graves, medios y agudos.',
    params: [{ k: 'low', label: 'Graves', min: -18, max: 18, def: 0, fmt: db }, { k: 'mid', label: 'Medios', min: -18, max: 18, def: 0, fmt: db }, { k: 'high', label: 'Agudos', min: -18, max: 18, def: 0, fmt: db }],
    create(c) {
      const lo = c.createBiquadFilter(), mi = c.createBiquadFilter(), hi = c.createBiquadFilter();
      lo.type = 'lowshelf'; lo.frequency.value = 200; mi.type = 'peaking'; mi.frequency.value = 1200; mi.Q.value = 0.8; hi.type = 'highshelf'; hi.frequency.value = 5000;
      lo.connect(mi); mi.connect(hi);
      return { input: lo, output: hi, set: (k, v) => { ({ low: lo, mid: mi, high: hi })[k].gain.value = v; } };
    },
  });
  P.register({
    id: 'distorsion', name: 'Distorsión', type: 'effect', author: 'Sonora', version: '1.0', description: 'Calienta o rompe el sonido: de saturación suave a amplificador roto.',
    params: [{ k: 'drive', label: 'Cantidad', min: 0, max: 1, def: 0.35, fmt: pct }, { k: 'mix', label: 'Mezcla', min: 0, max: 1, def: 1, fmt: pct }],
    create(c) {
      const input = c.createGain(), output = c.createGain(), dry = c.createGain(), wet = c.createGain(), sh = c.createWaveShaper(); sh.oversample = '4x';
      input.connect(dry); dry.connect(output); input.connect(sh); sh.connect(wet); wet.connect(output);
      return { input, output, set: (k, v) => { if (k === 'drive') { sh.curve = Engine.driveCurve(0.05 + v); } if (k === 'mix') { wet.gain.value = v; dry.gain.value = 1 - v; } } };
    },
  });

  /* ---------------- cadena de capas al reproducir / exportar ---------------- */
  const active = (clip) => (clip.efx || []).filter((x) => x.on !== false && P.get(x.id));
  /** Arma la cadena de un clip en cualquier contexto (tiempo real u offline). */
  function chainFor(ctx, clip) {
    const fx = active(clip); if (!fx.length) return null;
    const input = ctx.createGain(), insts = [];
    let last = input;
    for (const x of fx) {
      const pl = P.get(x.id); let inst;
      try { inst = pl.create(ctx); } catch (e) { console.warn('efecto de clip', x.id, e); continue; }
      const params = { ...P.defaults(pl), ...(x.params || {}) };
      for (const [k, v] of Object.entries(params)) inst.set?.(k, v);
      last.connect(inst.input); last = inst.output; insts.push({ x, inst });
    }
    return { input, output: last, insts, clipId: clip.id };
  }
  SN.Hooks.clipChain = chainFor;
  /** Cambio de una perilla: se aplica en vivo a las capas que están sonando. */
  function liveSet(clip, x, k, v) {
    for (const s of S.srcs) if (s.chain?.clipId === clip.id) s.chain.insts.forEach((it) => { if (it.x === x) it.inst.set?.(k, v); });
    if (SN.S.ed.preview?.chain?.clipId === clip.id) SN.S.ed.preview.chain.insts.forEach((it) => { if (it.x === x) it.inst.set?.(k, v); });
  }
  const restructure = () => { if (S.playing) SN.restartPlayback(); };

  /* ---------------- inspector del clip (panel inferior del Arreglo) ---------------- */
  function panel(box, t, c) {
    const edit = SN.Hooks.canEdit(t);
    const card = (title, on, ...kids) => el('div', { class: 'card' + (on ? ' on' : '') }, el('h4', {}, ...[].concat(title)), el('div', { class: 'kn' }, ...kids));
    const redraw = () => { SN.renderDevices(); SN.renderArrange(); };
    const K = (label, value, def, min, max, fmt, onInput, log) => SN.knob({ label, min, max, value, def, log, fmt, onStart: SN.commit, onInput });
    // propiedades del clip
    const loop = el('label', { class: 'check', title: 'Repite el sonido: arrastra el borde derecho del clip para alargarlo tanto como quieras' }, (() => { const x = el('input', { type: 'checkbox' }); x.checked = !!c.loop; x.disabled = !edit; x.onchange = () => { SN.commit(); c.loop = x.checked; if (!c.loop) { const b = S.buffers[c.bufferId]; c.duration = Math.min(c.duration, b.buffer.duration - c.offset); } redraw(); restructure(); }; return x; })(), el('span', {}, 'Repetir (loop)'));
    box.append(card(['Clip', el('span', { class: 'dim' }, c.name)], true,
      K('Volumen', c.gainDb || 0, 0, -40, 12, db, (v) => { c.gainDb = v; restructure(); }),
      K('Fade in', c.fadeIn || 0, 0, 0, Math.max(0.05, c.duration / 2), (v) => v.toFixed(2) + ' s', (v) => { c.fadeIn = v; SN.renderArrange(); }),
      K('Fade out', c.fadeOut || 0, 0, 0, Math.max(0.05, c.duration / 2), (v) => v.toFixed(2) + ' s', (v) => { c.fadeOut = v; SN.renderArrange(); }),
      el('div', { class: 'col' }, loop,
        el('button', { class: 'btn small', onclick: () => SN.openEditor(c.id), title: 'Recortar, normalizar, cambiar tono… (con versiones)' }, '✎ Editor'))));
    // capas de efectos
    (c.efx || []).forEach((x, i) => {
      const pl = P.get(x.id);
      if (!pl) { box.append(card(['⚠ ' + x.id, el('button', { class: 'icon-btn ghost', onclick: () => { SN.commit(); c.efx.splice(i, 1); redraw(); restructure(); } }, '✕')], false, el('span', { class: 'dim' }, 'Plugin no instalado'))); return; }
      const params = { ...P.defaults(pl), ...(x.params || {}) };
      const on = x.on !== false;
      const eye = el('button', { class: 'layer-eye' + (on ? ' on' : ''), title: on ? 'Apagar esta capa (el efecto deja de sonar)' : 'Encender esta capa', disabled: !edit, onclick: () => { SN.commit(); x.on = !on; redraw(); restructure(); } }, on ? '◉' : '○');
      const tools = el('span', { class: 'layer-tools' },
        i > 0 ? el('button', { class: 'icon-btn ghost', title: 'Subir (se aplica antes)', disabled: !edit, onclick: () => { SN.commit(); c.efx.splice(i - 1, 0, c.efx.splice(i, 1)[0]); redraw(); restructure(); } }, '◀') : null,
        i < c.efx.length - 1 ? el('button', { class: 'icon-btn ghost', title: 'Bajar (se aplica después)', disabled: !edit, onclick: () => { SN.commit(); c.efx.splice(i + 1, 0, c.efx.splice(i, 1)[0]); redraw(); restructure(); } }, '▶') : null,
        el('button', { class: 'icon-btn ghost', title: 'Quitar esta capa', disabled: !edit, onclick: () => { SN.commit(); c.efx.splice(i, 1); redraw(); restructure(); toast('Capa quitada (el audio no cambió)'); } }, '✕'));
      box.append(el('div', { class: 'card fx-layer' + (on ? ' on' : ' off') },
        el('h4', {}, eye, el('span', { class: 'layer-name' }, `${i + 1} · ${pl.name}`), tools),
        el('div', { class: 'kn' }, pl.params.map((q) => SN.knob({ label: q.label, min: q.min, max: q.max, value: params[q.k], def: q.def, log: q.log, fmt: q.fmt || ((v) => v.toFixed(2)), onStart: SN.commit, onInput: (v) => { x.params = { ...(x.params || {}), [q.k]: v }; liveSet(c, x, q.k, v); } })))));
    });
    const add = el('select', { class: 'add-fx', disabled: !edit }, el('option', { value: '' }, '+ Agregar efecto…'),
      el('optgroup', { label: 'Espacio' }, ['sala', 'catedral', 'eco'].filter((id) => P.get(id)).map((id) => el('option', { value: id }, P.get(id).name))),
      el('optgroup', { label: 'Tono y color' }, ['eq3', 'filtro', 'radio', 'distorsion'].filter((id) => P.get(id)).map((id) => el('option', { value: id }, P.get(id).name))),
      el('optgroup', { label: 'Movimiento' }, ['chorus', 'tremolo', 'autopan'].filter((id) => P.get(id)).map((id) => el('option', { value: id }, P.get(id).name))),
      (() => { const mine = P.list('effect').filter((p) => !['sala', 'catedral', 'eco', 'eq3', 'filtro', 'radio', 'distorsion', 'chorus', 'tremolo', 'autopan'].includes(p.id)); return mine.length ? el('optgroup', { label: 'Mis plugins' }, mine.map((p) => el('option', { value: p.id }, p.name))) : null; })());
    add.onchange = () => { if (!add.value) return; SN.commit(); (c.efx = c.efx || []).push({ id: add.value, on: true, params: {} }); redraw(); restructure(); toast(`Capa «${P.get(add.value).name}» agregada al clip`); };
    box.append(el('div', { class: 'card add-layer' }, el('h4', {}, 'Capas de efectos'), add,
      el('p', { class: 'dim' }, (c.efx || []).length ? 'Se aplican en orden, de izquierda a derecha. ◉ apaga una capa sin perderla.' : 'Los efectos van en capas encima del clip: el audio original no se toca.')));
  }
  window.SonoraClipFX = { panel, chainFor, active };
})();
