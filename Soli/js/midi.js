'use strict';
/* =========================================================================
 * SOLI — MIDI (Web MIDI API)
 *  El controlador es un CONTROLADOR GENERAL: cualquier tecla, pad, perilla,
 *  fader o botón se asigna a cualquier función de Soli (subir volumen,
 *  cambiar de sonido, pausar, grabar, GO, saltar de sección…).
 *   1. Mapa MIDI  (pads.map): nota o CC → acción o control.  Manda sobre lo demás.
 *   2. Pads       (pads.notes): notas del canal de pads → los 16 pads.
 *   3. Resto de notas → Instrumento. CC64 = sustain, CC1 (rueda/joystick) = vibrato, pitch bend = afinación.
 *  Preajuste AKAI MPK mini: pads 36–51 en canal 10, perillas K1–K8 = CC 70–77.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { el, $, toast } = SN;
  const A = () => window.SonoraActions;
  const M = { access: null, inputs: [], log: [], learn: null, flash: 0, error: null, last: {}, held: new Map() };
  const P = () => SonoraPads.pads();

  async function init(interactive) {
    if (M.access) return M.access;
    if (!navigator.requestMIDIAccess) { M.error = 'Este navegador no tiene MIDI. Usa Chrome o Edge.'; if (interactive) toast(M.error); return null; }
    try {
      M.access = await navigator.requestMIDIAccess({ sysex: false });
      M.access.onstatechange = () => { bind(); renderDot(); if (document.querySelector('#midi-modal')) renderModal(); };
      bind(); renderDot();
      return M.access;
    } catch (e) { M.error = 'Permiso MIDI denegado'; if (interactive) toast('No se pudo activar MIDI: ' + e.message); return null; }
  }
  function bind() {
    M.inputs = [...M.access.inputs.values()];
    M.inputs.forEach((i) => { i.onmidimessage = (e) => handle(e.data); });
  }

  /* ---------------- descripción de una asignación ---------------- */
  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (n) => NOTE[n % 12] + (Math.floor(n / 12) - 1);
  const srcName = (m) => (m.kind === 'note' ? `Nota ${m.num} (${noteName(m.num)})` : `CC ${m.num}`) + (m.ch ? ` · canal ${m.ch}` : '');
  function targetName(m) {
    const a = A().actions.get(m.target), c = A().controls.get(m.target);
    if (c) return c.name;
    if (!a) return '— sin asignar —';
    if (a.arg && m.arg != null) { const o = a.arg.options().find(([v]) => String(v) === String(m.arg)); return `${a.name.replace(/…$/, '')}: ${o ? o[1] : m.arg}`; }
    return a.name;
  }
  const findMap = (kind, ch, num) => P().map.find((m) => m.kind === kind && m.num === num && (!m.ch || m.ch === ch));

  /* ---------------- mensajes ---------------- */
  const noteMap = new Map(); // nota tocada → nota que sonó (respeta la octava del instrumento)
  function handle(data) {
    const [st, d1, d2 = 0] = data, type = st & 0xf0, chan = (st & 0x0f) + 1;
    if (type === 0xf0) return;
    M.flash = performance.now(); pulseDot();
    const on = type === 0x90 && d2 > 0;
    const desc = on ? `Nota ${d1} (${noteName(d1)}) · vel ${d2}` : type === 0x80 || type === 0x90 ? `Nota ${d1} suelta` : type === 0xb0 ? `CC ${d1} = ${d2}` : type === 0xe0 ? `Pitch bend ${((d2 << 7) | d1) - 8192}` : `0x${st.toString(16)}`;
    M.log.unshift(`Canal ${chan} · ${desc}`); M.log.length = Math.min(M.log.length, 10);
    const lg = document.querySelector('#midi-log'); if (lg) lg.textContent = M.log.join('\n');
    const pads = P();

    /* modo aprender */
    if (M.learn && (on || type === 0xb0)) {
      const L = M.learn; M.learn = null;
      if (L.kind === 'pad' && on) {
        for (const [n, i] of Object.entries(pads.notes)) if (i === L.index) delete pads.notes[n];
        SN.commit(); pads.notes[d1] = L.index; pads.padChannel = chan;
        toast(`Pad ${L.index < 8 ? 'A' : 'B'}${(L.index % 8) + 1} ← nota ${d1} (canal ${chan})`);
      } else if (L.kind === 'map') {
        const kind = on ? 'note' : 'cc';
        SN.commit();
        pads.map = pads.map.filter((m) => !(m.kind === kind && m.num === d1));
        const ctl = A().controls.has(L.target);
        pads.map.push({ kind, ch: L.anyChannel ? 0 : chan, num: d1, target: L.target, arg: L.arg ?? null, mode: kind === 'cc' ? (ctl ? 'abs' : 'button') : 'press' });
        toast(`${kind === 'note' ? 'Nota ' + d1 : 'CC ' + d1} → ${targetName({ target: L.target, arg: L.arg })}`);
      } else { M.learn = L; return; }
      L.done?.(); if (document.querySelector('#midi-modal')) renderModal();
      return;
    }

    if (type === 0x90 || type === 0x80) {
      // 1. mapa general
      const m = findMap('note', chan, d1);
      if (m) {
        if (A().controls.has(m.target)) { if (on) A().setControl(m.target, d2 / 127); return; }
        if (on) A().run(m.target, m.arg, d2 / 127); else A().run(m.target, m.arg, 0, true);
        return;
      }
      // 2. pads
      const isPadChan = !pads.padChannel || chan === pads.padChannel;
      if (isPadChan && pads.notes[d1] != null) { SonoraPads.trigger(pads.notes[d1], d2 / 127, !on); return; }
      // Partitura abierta: grabación, paso a paso y vista previa con el instrumento de la pista
      if (window.SoliPT?.midiNote?.(on, d1, d2)) return;
      // 3. instrumento (con la octava elegida en Instrumento)
      const I = window.SonoraInstrument; if (!I) return;
      if (on) { const n = d1 + I.state.octave * 12; noteMap.set(d1, n); I.noteOn(n, d2 / 127); } else { I.noteOff(noteMap.get(d1) ?? d1); noteMap.delete(d1); }
      return;
    }
    if (type === 0xe0) { window.SonoraInstrument?.setBend((((d2 << 7) | d1) - 8192) / 8192); return; }
    if (type === 0xb0) {
      const m = findMap('cc', chan, d1);
      const prev = M.last[d1] ?? 0; M.last[d1] = d2;
      if (!m && window.SoliPT?.midiCC?.(d1, d2)) return;
      if (!m) { if (d1 === 64) window.SonoraInstrument?.setSustain(d2 >= 64); else if (d1 === 1) window.SonoraInstrument?.setMod?.(d2 / 127); return; }
      if (A().controls.has(m.target)) {
        if (m.mode === 'rel') {
          // codificadores sin fin: 1–63 suben, 65–127 bajan
          const step = d2 === 0 || d2 === 64 ? 0 : d2 < 64 ? d2 : d2 - 128;
          const cur = A().getControl(m.target) ?? 0.5;
          A().setControl(m.target, cur + step / 100);
        } else A().setControl(m.target, d2 / 127);
        return;
      }
      // botón por CC: se dispara al cruzar la mitad (no se repite mientras se mantiene)
      if (prev < 64 && d2 >= 64) A().run(m.target, m.arg, d2 / 127);
      else if (prev >= 64 && d2 < 64) A().run(m.target, m.arg, 0, true);
    }
  }
  function learnPad(index, done) { init(true).then((a) => { if (!a) return; M.learn = { kind: 'pad', index, done }; toast('Golpea el pad del controlador…'); renderLearn(); }); }
  function learnMap(target, arg, done) { init(true).then((a) => { if (!a) return; M.learn = { kind: 'map', target, arg, done, anyChannel: true }; toast('Toca la tecla, el pad o mueve la perilla del controlador…'); renderLearn(); }); }
  /* compatibilidad con llamadas anteriores */
  const learnCC = (target, done) => learnMap(target, null, done);

  /* ---------------- indicador y ajustes ---------------- */
  function renderDot() {
    const d = $('#midi-dot'); if (!d) return;
    const n = M.inputs.filter((i) => i.state === 'connected').length;
    d.className = 'btn' + (n ? ' on' : ''); d.title = n ? `MIDI: ${M.inputs.map((i) => i.name).join(', ')}` : 'MIDI: sin dispositivos (clic para configurar)';
    d.textContent = n ? `🎹 ${n}` : '🎹';
  }
  function pulseDot() { const d = $('#midi-dot'); if (!d) return; d.classList.add('flash'); clearTimeout(pulseDot.t); pulseDot.t = setTimeout(() => d.classList.remove('flash'), 120); }
  function renderLearn() { const b = document.querySelector('#midi-learn-state'); if (b) b.textContent = M.learn ? 'Esperando… toca o mueve un control del aparato (Esc para cancelar)' : ''; }

  /** Selector de función: acciones (botón) y controles (perilla/fader), por grupos. */
  function targetSelect(value, withControls = true) {
    const groups = {};
    A().list().filter((a) => a.id !== 'none' && (a.run || a.arg)).forEach((a) => ((groups[a.group] = groups[a.group] || []).push(['a', a])));
    if (withControls) A().listControls().forEach((c) => ((groups[c.group] = groups[c.group] || []).push(['c', c])));
    return el('select', {}, el('option', { value: '' }, '— elegir función —'), Object.entries(groups).map(([g, xs]) => el('optgroup', { label: g },
      xs.map(([k, x]) => el('option', { value: x.id, selected: value === x.id }, k === 'c' ? `🎚 ${x.name}` : x.name)))));
  }
  function argSelect(target, value, onch) {
    const a = A().actions.get(target); if (!a?.arg) return null;
    const s = el('select', {}, el('option', { value: '' }, `— ${a.arg.label.toLowerCase()} —`), a.arg.options().map(([v, n]) => el('option', { value: v, selected: String(value) === String(v) }, n)));
    s.onchange = () => onch(s.value === '' ? null : s.value);
    return s;
  }
  function renderModal() {
    const body = document.querySelector('#midi-modal .modal-body'); if (!body) return;
    body.innerHTML = '';
    const pads = P();
    const devs = M.access ? M.inputs.map((i) => el('div', { class: 'dev-row' + (i.state === 'connected' ? ' on' : '') }, el('span', { class: 'sync-dot ' + (i.state === 'connected' ? 'ok' : 'off') }), el('b', {}, i.name || 'Dispositivo'), el('span', { class: 'dim' }, i.manufacturer || ''))) : [];

    // mapa general
    const rows = pads.map.slice().sort((a, b) => (a.kind === b.kind ? a.num - b.num : a.kind === 'cc' ? -1 : 1)).map((m) => {
      const isCtl = A().controls.has(m.target);
      const ts = targetSelect(m.target, true);
      ts.onchange = () => { SN.commit(); m.target = ts.value; m.arg = null; m.mode = A().controls.has(m.target) ? (m.kind === 'cc' ? 'abs' : 'press') : m.kind === 'cc' ? 'button' : 'press'; renderModal(); };
      const as = argSelect(m.target, m.arg, (v) => { SN.commit(); m.arg = v; });
      const mode = m.kind === 'cc' && isCtl ? (() => { const s = el('select', { title: 'Perillas normales: Absoluta. Perillas sin tope (encoders): Relativa' }, [['abs', 'Absoluta'], ['rel', 'Relativa (sin fin)']].map(([v, n]) => el('option', { value: v, selected: m.mode === v }, n))); s.onchange = () => { SN.commit(); m.mode = s.value; }; return s; })() : null;
      return el('div', { class: 'map-row' }, el('span', { class: 'mono map-src' }, (m.kind === 'note' ? '⬤ ' : '◎ ') + srcName(m)), ts, as || el('span'), mode || el('span'),
        el('button', { class: 'icon-btn ghost', title: 'Quitar', onclick: () => { SN.commit(); pads.map.splice(pads.map.indexOf(m), 1); renderModal(); } }, '✕'));
    });
    const newT = targetSelect('', true);
    let newArg = null;
    const argHolder = el('span');
    newT.onchange = () => { newArg = null; argHolder.innerHTML = ''; const s = argSelect(newT.value, null, (v) => { newArg = v; }); if (s) argHolder.append(s); };
    const chan = el('select', {}, el('option', { value: 0, selected: !pads.padChannel }, 'Cualquier canal'), Array.from({ length: 16 }, (_, i) => el('option', { value: i + 1, selected: pads.padChannel === i + 1 }, `Canal ${i + 1}${i === 9 ? ' (MPK mini)' : ''}`)));
    chan.onchange = () => { SN.commit(); pads.padChannel = +chan.value; };

    body.append(...[
      M.error && !M.access ? el('p', { class: 'warn' }, M.error) : null,
      !M.access ? el('button', { class: 'btn primary', onclick: async () => { await init(true); renderModal(); } }, 'Activar MIDI') : null,
      el('h4', { class: 'mini' }, 'Dispositivos'), devs.length ? el('div', {}, devs) : el('p', { class: 'hint' }, M.access ? 'Conecta tu controlador por USB; aparece aquí al instante.' : 'Pulsa «Activar MIDI» y acepta el permiso del navegador.'),

      el('h4', { class: 'mini' }, 'Asignar un control del aparato a una función'),
      el('p', { class: 'hint' }, '1. Elige la función (por ejemplo «Reproducir», «Sonido siguiente» o «🎚 Pista seleccionada · volumen»). 2. Pulsa «Aprender» y toca la tecla, el pad o mueve la perilla. Las funciones con 🎚 son continuas (perillas y faders); las demás son botones.'),
      el('div', { class: 'row-form learn-row' }, newT, argHolder,
        el('button', { class: 'btn primary', onclick: () => { if (!newT.value) return toast('Primero elige una función'); learnMap(newT.value, newArg, renderModal); } }, '🎹 Aprender'),
        el('span', { id: 'midi-learn-state', class: 'dim' })),
      el('div', { class: 'map-list' }, rows.length ? rows : el('p', { class: 'hint' }, 'Sin asignaciones todavía.')),

      el('h4', { class: 'mini' }, 'Pads'),
      el('div', { class: 'row-form' }, el('label', { class: 'field' }, el('span', {}, 'Canal de los pads'), chan),
        el('button', { class: 'btn', onclick: () => { SN.commit(); const d = SonoraPads.defaults(); pads.notes = d.notes; pads.map = d.map; pads.padChannel = d.padChannel; renderModal(); toast('Preajuste AKAI MPK mini aplicado'); } }, 'Preajuste AKAI MPK mini')),
      el('p', { class: 'hint' }, 'Las notas del canal de pads disparan los 16 pads (cada pad tiene su propia función: Live → Pads → ✎ Asignar). Las demás notas tocan el Instrumento, salvo las que asignes arriba. El joystick del MPK mini afina (pitch bend) y el pedal o CC 64 hace sustain.'),
      el('h4', { class: 'mini' }, 'Monitor'), el('pre', { id: 'midi-log', class: 'midi-log' }, M.log.join('\n') || 'Toca algo en el controlador…')].filter(Boolean));
    renderLearn();
  }
  function openSettings() {
    init(false);
    document.querySelector('#midi-modal')?.remove();
    const m = el('div', { class: 'modal', id: 'midi-modal' }, el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'MIDI · controlador general'), el('button', { class: 'icon-btn', onclick: () => { M.learn = null; m.remove(); } }, '✕')), el('div', { class: 'modal-body' })));
    m.addEventListener('click', (e) => { if (e.target === m) { M.learn = null; m.remove(); } });
    m.addEventListener('keydown', (e) => { if (e.key === 'Escape' && M.learn) { e.stopPropagation(); M.learn = null; renderLearn(); } });
    document.body.append(m); renderModal();
  }
  window.SonoraMIDI = { init, openSettings, learnPad, learnCC, learnMap, handle, state: M };
})();
