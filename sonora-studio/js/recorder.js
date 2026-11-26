'use strict';
/* =========================================================================
 * SOLI — Grabación
 *  - Sin pérdida: PCM en coma flotante desde un AudioWorklet (no MP3/Opus).
 *  - Entrada elegible (micrófono o interfaz), entrada 1, 2 o estéreo 1+2.
 *  - Monitoreo opcional a través de los efectos de la pista.
 *  - Medidor de entrada con aviso de saturación.
 *  - Cuenta previa de 1 o 2 compases.
 *  - Compensación de latencia (automática + ajuste manual en ms).
 *  - Tomas: si grabas encima de una toma anterior, las dos quedan como
 *    versiones del clip (Editor → Versiones) y eliges la mejor.
 *  - Con el bucle activo, la grabación termina al final del bucle (punch out).
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const KEY = 'sonora_rec';
  const R = Object.assign({ deviceId: '', input: 'mono1', monitor: false, countIn: 1, offsetMs: 0 }, (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } })());
  const saveCfg = () => { try { localStorage.setItem(KEY, JSON.stringify(R)); } catch (e) { /* */ } };
  const RT = { stream: null, src: null, split: null, merge: null, meter: null, mon: null, node: null, chunks: null, t0: null, track: null, map: null, peak: 0, clipAt: 0, countTimer: null, devices: [] };

  /* ---------------- entrada ---------------- */
  async function openInput() {
    if (RT.stream && RT.stream.active && RT.streamDev === R.deviceId) return true;
    closeInput();
    try {
      RT.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: R.deviceId ? { exact: R.deviceId } : undefined, channelCount: { ideal: 2 }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      toast(e.name === 'NotAllowedError' ? 'Permite el acceso al micrófono en el navegador para grabar' : 'No se pudo abrir la entrada de audio: ' + e.message);
      return false;
    }
    RT.streamDev = R.deviceId;
    RT.src = ctx.createMediaStreamSource(RT.stream);
    RT.split = ctx.createChannelSplitter(2); RT.src.connect(RT.split);
    RT.merge = ctx.createChannelMerger(2);
    RT.meter = ctx.createAnalyser(); RT.meter.fftSize = 1024;
    RT.mon = ctx.createGain(); RT.mon.gain.value = 0;
    routeInput();
    listDevices();
    return true;
  }
  function closeInput() {
    if (RT.stream) RT.stream.getTracks().forEach((t) => t.stop());
    [RT.src, RT.split, RT.merge, RT.mon].forEach((n) => { try { n?.disconnect(); } catch (e) { /* */ } });
    Object.assign(RT, { stream: null, src: null, split: null, merge: null, mon: null, streamDev: null });
  }
  /** mono1 / mono2 → los dos lados con la misma entrada; stereo → 1 izquierda, 2 derecha. */
  function routeInput() {
    if (!RT.split) return;
    try { RT.split.disconnect(); } catch (e) { /* */ }
    try { RT.merge.disconnect(); } catch (e) { /* */ }
    const twoCh = (RT.stream?.getAudioTracks()[0]?.getSettings().channelCount || 1) > 1;
    const a = R.input === 'mono2' && twoCh ? 1 : 0, b = R.input === 'stereo' && twoCh ? 1 : a;
    RT.split.connect(RT.merge, a, 0); RT.split.connect(RT.merge, b, 1);
    RT.merge.connect(RT.meter); RT.merge.connect(RT.mon);
    if (RT.node) RT.merge.connect(RT.node);
    routeMonitor();
  }
  function routeMonitor() {
    if (!RT.mon) return;
    try { RT.mon.disconnect(); } catch (e) { /* */ }
    const t = armedTrack();
    if (t) RT.mon.connect(SN.ch(t).input);
    RT.mon.gain.setTargetAtTime(R.monitor ? 1 : 0, ctx.currentTime, 0.02);
  }
  async function listDevices() {
    try { RT.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); } catch (e) { RT.devices = []; }
    if (document.querySelector('#rec-modal')) renderModal();
  }
  const armedTrack = () => S.tracks.find((x) => x.arm) || null;

  /* ---------------- latencia ---------------- */
  function autoLatency() {
    const out = ctx.outputLatency || ctx.baseLatency || 0.01;
    const inp = RT.stream?.getAudioTracks()[0]?.getSettings().latency ?? 0.01;
    return out + inp;
  }
  const latency = () => Math.max(0, autoLatency() + R.offsetMs / 1000);

  /* ---------------- worklet ---------------- */
  let wl = null;
  function ensureWorklet() {
    if (wl) return wl;
    if (!ctx.audioWorklet) return Promise.reject(new Error('inseguro'));
    const code = `class R2 extends AudioWorkletProcessor{process(i){const c=i[0];if(c&&c.length){this.port.postMessage({t:currentTime,c:c.map(x=>x.slice())});}return true}}registerProcessor('sonora-rec2',R2);`;
    wl = ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    return wl;
  }

  /* ---------------- grabar ---------------- */
  function click(t, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 1760 : 1100;
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.06);
  }
  async function toggle() {
    if (S.recording || RT.countTimer) return stop();
    ctx.resume();
    let t = armedTrack();
    if (t && !SN.Hooks.canEdit(t)) return toast('No tienes permiso para grabar en ' + t.name);
    if (!t) { SN.commit(); t = SN.createTrack('Grabación ' + (S.tracks.length + 1), { color: '#ff4d7d', role: 'voz' }); t.arm = true; SN.selectTrack(t.id); SN.renderAll(); }
    if (!(await openInput())) return;
    try { await ensureWorklet(); } catch (e) { return toast(!window.isSecureContext ? 'Grabar necesita abrir Soli en esta PC (http://localhost) o por HTTPS: el navegador lo bloquea al entrar por la IP de la red' : 'Este navegador no permite grabar sin pérdida; usa Chrome o Edge'); }
    routeMonitor();
    const node = new AudioWorkletNode(ctx, 'sonora-rec2', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
    RT.chunks = [[], []]; RT.t0 = null;
    node.port.onmessage = (e) => { if (!RT.chunks) return; const { t: tt, c } = e.data; if (RT.t0 == null) RT.t0 = tt; RT.chunks[0].push(c[0]); RT.chunks[1].push(c[1] || c[0]); };
    RT.node = node; RT.merge.connect(node);
    RT.track = t;
    const begin = () => {
      RT.countTimer = null;
      if (!S.playing) SN.play();
      RT.map = { startCtx: S.startCtx, startBeat: S.startBeat, spb: SN.spb(), from: Math.max(S.startCtx, ctx.currentTime) };
      S.recording = true; S.recTrack = t.id; S.recStart = SN.curBeat();
      SN.updateTransportUI(); toast('● Grabando en ' + t.name + (S.loop.on ? ' (se detiene al final del bucle)' : ''));
    };
    const bars = !S.playing ? +R.countIn || 0 : 0;
    if (bars) {
      const spb = SN.spb(), n = bars * S.sig, t0 = ctx.currentTime + 0.1;
      for (let i = 0; i < n; i++) click(t0 + i * spb, i % S.sig === 0);
      toast(`Cuenta previa: ${bars} compás${bars > 1 ? 'es' : ''}…`);
      $('#t-rec')?.classList.add('count');
      RT.countTimer = setTimeout(() => { $('#t-rec')?.classList.remove('count'); begin(); }, (t0 + n * spb - ctx.currentTime - 0.06) * 1000);
    } else begin();
  }
  function stop(at) {
    if (RT.countTimer) { clearTimeout(RT.countTimer); RT.countTimer = null; $('#t-rec')?.classList.remove('count'); discard(); toast('Grabación cancelada'); return; }
    if (!S.recording) return;
    S.recording = false; SN.updateTransportUI();
    const stopAt = Math.min(ctx.currentTime, at ?? Infinity);
    setTimeout(() => finish(stopAt), 150); // deja llegar los últimos bloques
  }
  function discard() { if (RT.node) { try { RT.merge?.disconnect(RT.node); } catch (e) { /* */ } RT.node.port.onmessage = null; RT.node = null; } RT.chunks = null; }
  function finish(stopAt) {
    const chunks = RT.chunks, t0 = RT.t0, map = RT.map, t = RT.track;
    discard();
    if (!chunks || t0 == null || !map) return;
    const sr = ctx.sampleRate, lat = latency();
    const total = chunks[0].reduce((a, b) => a + b.length, 0);
    // la primera muestra útil: lo que sonó (en la línea de tiempo del transporte) a partir de map.from
    let i0 = Math.max(0, Math.round((map.from + lat - t0) * sr));
    const i1 = Math.min(total, Math.round((stopAt + lat - t0) * sr));
    if (i1 - i0 < sr * 0.05) return toast('Toma demasiado corta');
    const buf = ctx.createBuffer(2, i1 - i0, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c); let o = 0;
      for (const x of chunks[c]) { const a = Math.max(0, i0 - o), b = Math.min(x.length, i1 - o); if (b > a) d.set(x.subarray(a, b), o + a - i0); o += x.length; if (o >= i1) break; }
    }
    const startBeat = map.startBeat + (t0 + i0 / sr - lat - map.startCtx) / map.spb;
    const takeN = t.clips.reduce((n, c) => n + (c.take ? (c.versions?.length || 1) : 0), 0) + 1;
    const id = SN.addBuffer(`${t.name} · toma ${takeN}`, buf, 'Grabaciones');
    SN.commit();
    const clip = SN.makeClip(id, Math.max(0, startBeat), { fadeIn: 0.005, fadeOut: 0.01, take: true, name: `Toma ${takeN}` });
    // tomas: si se superpone con una toma anterior en la misma pista, se agrupan como versiones
    const a = clip.start, z = clip.start + clip.duration / map.spb;
    const prev = t.clips.filter((c) => c.take && c.start < z && c.start + c.duration / map.spb > a && Math.min(z, c.start + c.duration / map.spb) - Math.max(a, c.start) > (z - a) * 0.5);
    if (prev.length) {
      const old = prev[prev.length - 1];
      const vs = (old.versions || [{ bufferId: old.bufferId, offset: old.offset, duration: old.duration, label: old.name || 'Toma anterior' }]).map((v) => ({ start: old.start, ...v }));
      clip.versions = [...vs, { bufferId: id, offset: 0, duration: clip.duration, start: clip.start, label: `Toma ${takeN}` }];
      clip.vi = clip.versions.length - 1;
      t.clips = t.clips.filter((c) => c !== old);
    }
    t.clips.push(clip);
    SN.renderAll(); SN.renderLibrary();
    toast(prev.length ? `Toma ${takeN} grabada · las tomas anteriores están en Editor → Versiones` : `Toma ${takeN} grabada en ${t.name}`);
  }

  /* ---------------- medidor ---------------- */
  const md = new Float32Array(1024);
  function level() {
    if (!RT.meter) return 0;
    RT.meter.getFloatTimeDomainData(md); let p = 0; for (const v of md) p = Math.max(p, Math.abs(v));
    if (p >= 0.98) RT.clipAt = performance.now();
    RT.peak = Math.max(p, RT.peak * 0.92);
    return RT.peak;
  }
  function drawMeters() {
    const v = level(), clip = performance.now() - RT.clipAt < 1500;
    document.querySelectorAll('.rec-meter').forEach((m) => { m.style.setProperty('--lv', Math.min(1, Math.sqrt(v)).toFixed(3)); m.classList.toggle('clip', clip); });
    const lbl = document.querySelector('#rec-db'); if (lbl) lbl.textContent = v > 0.0001 ? (20 * Math.log10(v)).toFixed(1) + ' dB' : '−∞';
    requestAnimationFrame(drawMeters);
  }
  requestAnimationFrame(drawMeters);

  /* ---------------- ajustes ---------------- */
  function renderModal() {
    const body = document.querySelector('#rec-modal .modal-body'); if (!body) return;
    body.innerHTML = '';
    const sel = (val, opts, f) => { const s = el('select', {}, opts.map(([v, n]) => el('option', { value: v, selected: String(val) === String(v) }, n))); s.onchange = () => { f(s.value); saveCfg(); }; return s; };
    const dev = sel(R.deviceId, [['', 'Predeterminada del sistema'], ...RT.devices.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => [d.deviceId, d.label || `Entrada ${i + 1}`])], async (v) => { R.deviceId = v; saveCfg(); closeInput(); await openInput(); renderModal(); });
    const st = RT.stream?.getAudioTracks()[0]?.getSettings() || {};
    const off = el('input', { type: 'range', min: -100, max: 200, step: 1, value: R.offsetMs });
    const offLbl = el('b', { class: 'mono' }, `${R.offsetMs} ms`);
    off.oninput = () => { R.offsetMs = +off.value; offLbl.textContent = `${R.offsetMs} ms`; totLbl.textContent = Math.round(latency() * 1000) + ' ms'; saveCfg(); };
    const totLbl = el('b', { class: 'mono' }, Math.round(latency() * 1000) + ' ms');
    const t = armedTrack();
    body.append(...[
      el('div', { class: 'rec-live' }, el('div', { class: 'rec-meter big' }, el('i')), el('span', { id: 'rec-db', class: 'mono' }, '—'),
        !RT.stream ? el('button', { class: 'btn primary', onclick: async () => { await openInput(); renderModal(); } }, 'Activar entrada') : el('span', { class: 'dim' }, `${st.channelCount || 1} canal(es) · ${ctx.sampleRate} Hz`)),
      el('p', { class: 'hint' }, 'Canta o toca fuerte: el medidor debe llegar a la zona amarilla sin ponerse rojo. Si se pone rojo, baja la ganancia en tu interfaz o aléjate del micrófono.'),
      el('div', { class: 'grid2' },
        el('label', { class: 'field' }, el('span', {}, 'Entrada (micrófono o interfaz)'), dev),
        el('label', { class: 'field' }, el('span', {}, 'Canal de la interfaz'), sel(R.input, [['mono1', 'Entrada 1 (mono)'], ['mono2', 'Entrada 2 (mono)'], ['stereo', 'Entradas 1 + 2 (estéreo)']], (v) => { R.input = v; routeInput(); })),
        el('label', { class: 'field' }, el('span', {}, 'Cuenta previa'), sel(R.countIn, [[0, 'Sin cuenta'], [1, '1 compás'], [2, '2 compases']], (v) => { R.countIn = +v; })),
        el('label', { class: 'field' }, el('span', {}, 'Escucharme mientras grabo'), sel(R.monitor ? 1 : 0, [[0, 'No (escucho directo de la interfaz)'], [1, 'Sí, con los efectos de la pista']], (v) => { R.monitor = v === '1'; routeMonitor(); }))),
      R.monitor ? el('p', { class: 'warn' }, 'Usa audífonos: con parlantes el micrófono capta el sonido y se acopla.') : null,
      el('h4', { class: 'mini' }, 'Compensación de latencia'),
      el('p', { class: 'hint' }, 'Soli corrige el retraso entre lo que escuchas y lo que grabas, para que la toma quede a tiempo. Si al escucharla queda adelantada o atrasada respecto al click, ajústalo aquí (positivo = adelanta la toma).'),
      el('label', { class: 'slider-row' }, el('span', {}, 'Ajuste manual'), off, offLbl),
      el('p', { class: 'dim' }, 'Automática: ', el('b', { class: 'mono' }, Math.round(autoLatency() * 1000) + ' ms'), ' · Total aplicada: ', totLbl),
      el('h4', { class: 'mini' }, 'Cómo grabar'),
      el('ol', { class: 'rec-steps' },
        el('li', {}, 'Arma la pista con ● en su cabecera', t ? el('span', { class: 'dim' }, ` (armada: ${t.name})`) : el('span', { class: 'dim' }, ' (si no hay ninguna, Soli crea «Grabación»)')),
        el('li', {}, 'Coloca el cursor donde empiezas y pulsa ● o la tecla R. Activa el metrónomo (M) si grabas con click.'),
        el('li', {}, 'Para repetir una parte, vuelve a grabar encima: cada intento queda como toma y en Editor → Versiones eliges la mejor.'),
        el('li', {}, 'Con el bucle (L) activo, la grabación se detiene sola al final del bucle.')),
      el('p', { class: 'hint' }, 'Se graba sin compresión (PCM de 32 bits en memoria; se guarda y exporta a 24 bits).')].filter(Boolean));
  }
  function openSettings() {
    document.querySelector('#rec-modal')?.remove();
    const m = el('div', { class: 'modal', id: 'rec-modal' }, el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Grabación'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), el('div', { class: 'modal-body' })));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m);
    listDevices(); renderModal();
    if (navigator.mediaDevices?.getUserMedia) openInput().then(() => renderModal());
  }
  if (navigator.mediaDevices?.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listDevices);

  $('#t-rec-set')?.addEventListener('click', openSettings);
  window.SonoraRecorder = { toggle, stop, openSettings, settings: R, latency, armedTrack, routeMonitor, state: RT };
})();
