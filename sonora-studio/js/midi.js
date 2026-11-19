'use strict';
/* =========================================================================
 * SONORA STUDIO — MIDI (Web MIDI API)
 *  Teclas → Instrumento · Pads (canal de pads) → Pads · Perillas/CC →
 *  controles (volúmenes, opacidad, filtro…) o acciones. Sustain (CC64).
 *  Preajuste AKAI MPK mini: pads 36–51 en canal 10, perillas CC 70–77.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { el, $, toast } = SN;
  const M = { access: null, inputs: [], log: [], learn: null, flash: 0, error: null };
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
    M.inputs.forEach((i) => { i.onmidimessage = onMsg; });
  }
  function onMsg(e) {
    const [st, d1, d2 = 0] = e.data, type = st & 0xf0, chan = (st & 0x0f) + 1;
    if (type === 0xf0) return;
    M.flash = performance.now(); pulseDot();
    const desc = type === 0x90 && d2 ? `Nota ${d1} · vel ${d2}` : type === 0x80 || type === 0x90 ? `Nota ${d1} suelta` : type === 0xb0 ? `CC ${d1} = ${d2}` : type === 0xe0 ? `Pitch bend` : `0x${st.toString(16)}`;
    M.log.unshift(`Canal ${chan} · ${desc}`); M.log.length = Math.min(M.log.length, 10);
    if (document.querySelector('#midi-log')) document.querySelector('#midi-log').textContent = M.log.join('\n');
    const pads = P();
    // modo aprender
    if (M.learn && (type === 0x90 && d2 || type === 0xb0)) {
      const L = M.learn; M.learn = null;
      if (L.kind === 'pad' && type === 0x90) { for (const [n, i] of Object.entries(pads.notes)) if (i === L.index) delete pads.notes[n]; pads.notes[d1] = L.index; pads.padChannel = chan; SN.commit(); toast(`Pad ${L.index < 8 ? 'A' : 'B'}${(L.index % 8) + 1} ← nota ${d1} (canal ${chan})`); }
      else if (L.kind === 'cc' && type === 0xb0) { pads.ccs[d1] = L.target; SN.commit(); toast(`Perilla CC ${d1} → ${SonoraActions.controls.get(L.target)?.name || SonoraActions.actions.get(L.target.split(':')[1])?.name || L.target}`); }
      L.done?.(); if (document.querySelector('#midi-modal')) renderModal();
      return;
    }
    const isPadChan = !pads.padChannel || pads.padChannel === 0 || chan === pads.padChannel;
    if (type === 0x90 || type === 0x80) {
      const on = type === 0x90 && d2 > 0;
      if (isPadChan && pads.notes[d1] != null) { SonoraPads.trigger(pads.notes[d1], d2 / 127, !on); return; }
      if (on) SonoraInstrument.noteOn(d1, d2 / 127); else SonoraInstrument.noteOff(d1);
      return;
    }
    if (type === 0xb0) {
      if (d1 === 64) { SonoraInstrument.setSustain(d2 >= 64); return; }
      const target = pads.ccs[d1];
      if (!target) return;
      if (target.startsWith('action:')) { const [, id, arg] = target.split(':'); if (d2 >= 64) SonoraActions.run(id, arg); return; }
      SonoraActions.setControl(target, d2 / 127);
    }
  }
  function learnPad(index, done) { init(true).then((a) => { if (!a) return; M.learn = { kind: 'pad', index, done }; toast('Golpea el pad del controlador…'); }); }
  function learnCC(target, done) { init(true).then((a) => { if (!a) return; M.learn = { kind: 'cc', target, done }; toast('Mueve la perilla o el fader del controlador…'); }); }

  /* ---------------- indicador y ajustes ---------------- */
  function renderDot() {
    const d = $('#midi-dot'); if (!d) return;
    const n = M.inputs.filter((i) => i.state === 'connected').length;
    d.className = 'btn' + (n ? ' on' : ''); d.title = n ? `MIDI: ${M.inputs.map((i) => i.name).join(', ')}` : 'MIDI: sin dispositivos (clic para configurar)';
    d.textContent = n ? `🎹 ${n}` : '🎹';
  }
  function pulseDot() { const d = $('#midi-dot'); if (!d) return; d.classList.add('flash'); clearTimeout(pulseDot.t); pulseDot.t = setTimeout(() => d.classList.remove('flash'), 120); }
  function renderModal() {
    const body = document.querySelector('#midi-modal .modal-body'); if (!body) return;
    body.innerHTML = '';
    const pads = P();
    const devs = M.access ? M.inputs.map((i) => el('div', { class: 'dev-row' + (i.state === 'connected' ? ' on' : '') }, el('span', { class: 'sync-dot ' + (i.state === 'connected' ? 'ok' : 'off') }), el('b', {}, i.name || 'Dispositivo'), el('span', { class: 'dim' }, i.manufacturer || ''))) : [];
    const chan = el('select', {}, el('option', { value: 0, selected: !pads.padChannel }, 'Cualquier canal'), Array.from({ length: 16 }, (_, i) => el('option', { value: i + 1, selected: pads.padChannel === i + 1 }, `Canal ${i + 1}${i === 9 ? ' (MPK mini)' : ''}`)));
    chan.onchange = () => { SN.commit(); pads.padChannel = +chan.value; };
    const ccRows = Object.entries(pads.ccs).sort((a, b) => a[0] - b[0]).map(([cc, target]) => {
      const s = el('select', {}, el('optgroup', { label: 'Controles (fader)' }, SonoraActions.listControls().map((c) => el('option', { value: c.id, selected: target === c.id }, c.name))),
        el('optgroup', { label: 'Acciones (botón)' }, SonoraActions.list().filter((a) => a.run && !a.arg).map((a) => el('option', { value: 'action:' + a.id, selected: target === 'action:' + a.id }, a.name))));
      s.onchange = () => { SN.commit(); pads.ccs[cc] = s.value; };
      return el('div', { class: 'cc-row' }, el('span', { class: 'mono' }, `CC ${cc}`), s, el('button', { class: 'icon-btn ghost', onclick: () => { SN.commit(); delete pads.ccs[cc]; renderModal(); } }, '✕'));
    });
    const newTarget = el('select', {}, SonoraActions.listControls().map((c) => el('option', { value: c.id }, c.name)));
    body.append(
      M.error && !M.access ? el('p', { class: 'warn' }, M.error) : null,
      !M.access ? el('button', { class: 'btn primary', onclick: async () => { await init(true); renderModal(); } }, 'Activar MIDI') : null,
      el('h4', { class: 'mini' }, 'Dispositivos'), devs.length ? el('div', {}, devs) : el('p', { class: 'hint' }, M.access ? 'Conecta tu controlador por USB; aparece aquí al instante.' : 'Pulsa «Activar MIDI» y acepta el permiso del navegador.'),
      el('h4', { class: 'mini' }, 'Pads'), el('div', { class: 'row-form' }, el('label', { class: 'field' }, el('span', {}, 'Canal de los pads'), chan),
        el('button', { class: 'btn', onclick: () => { SN.commit(); const d = SonoraPads.defaults(); pads.notes = d.notes; pads.ccs = d.ccs; pads.padChannel = d.padChannel; renderModal(); toast('Preajuste AKAI MPK mini aplicado'); } }, 'Preajuste AKAI MPK mini')),
      el('p', { class: 'hint' }, 'Las notas del canal de pads disparan los Pads; las demás tocan el Instrumento. Para asignar un pad a otra nota, abre Pads → ✎ Asignar → «Aprender nota MIDI».'),
      el('h4', { class: 'mini' }, 'Perillas y faders (CC)'), el('div', { class: 'cc-list' }, ccRows),
      el('div', { class: 'row-form' }, newTarget, el('button', { class: 'btn', onclick: () => learnCC(newTarget.value, renderModal) }, '🎹 Aprender perilla')),
      el('h4', { class: 'mini' }, 'Monitor'), el('pre', { id: 'midi-log', class: 'midi-log' }, M.log.join('\n') || 'Toca algo en el controlador…'));
  }
  function openSettings() {
    init(false);
    document.querySelector('#midi-modal')?.remove();
    const m = el('div', { class: 'modal', id: 'midi-modal' }, el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'MIDI y controladores'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), el('div', { class: 'modal-body' })));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m); renderModal();
  }
  window.SonoraMIDI = { init, openSettings, learnPad, learnCC, state: M };
})();
