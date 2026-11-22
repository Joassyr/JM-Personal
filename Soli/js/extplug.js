'use strict';
/* =========================================================================
 * SOLI — Instrumentos de otras marcas
 *  1. «Plugin externo (VST3 / AU)»: Native Instruments (Kontakt, Komplete
 *     Kontrol), Spitfire Audio y cualquier otro. El navegador no puede abrir
 *     plugins nativos, así que Soli hace de puente:
 *        teclado / AKAI → Soli → MIDI → Kontakt o Komplete Kontrol (o tu host)
 *        audio del plugin → cable de audio virtual → Soli (pista, efectos, grabar)
 *     Mide la latencia de ida y vuelta y la descuenta al grabar.
 *  2. «Librería SFZ · SF2 · Decent Sampler»: formatos abiertos que Soli lee
 *     directamente, sin otro programa (Pianobook, VSCO, SoundFonts…). Las
 *     librerías quedan guardadas en este navegador.
 * ========================================================================= */
const SonoraExt = (() => {
  const SN = window.Sonora;
  const { S, el, toast } = SN;
  const ctx = Engine.ctx;
  const NOTE_ES = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
  const noteES = (m) => NOTE_ES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  /* =====================================================================
   * 1 · PUENTE CON PLUGINS NATIVOS
   * ===================================================================== */
  const EXT_KEY = 'soli_ext_bridge';
  const ext = (() => { try { return { ch: 1, latency: 0, level: 1, ...JSON.parse(localStorage.getItem(EXT_KEY) || '{}') }; } catch (e) { return { ch: 1, latency: 0, level: 1 }; } })();
  const saveExt = () => { try { localStorage.setItem(EXT_KEY, JSON.stringify(ext)); } catch (e) { /* */ } };
  const midiAccess = async () => window.SonoraMIDI?.state.access || (await window.SonoraMIDI?.init(true)) || null;
  const outputs = (acc) => (acc ? [...acc.outputs.values()] : []);
  const ctxToPerf = (t) => performance.now() + Math.max(0, t - ctx.currentTime) * 1000;

  SonoraPlugins.register({
    id: 'external', name: 'Plugin externo: Kontakt, Komplete, Spitfire (VST3 / AU)', type: 'instrument', author: 'Soli', version: '1.0',
    description: 'Toca instrumentos de Native Instruments, Spitfire Audio u otras marcas que corren en Kontakt, Komplete Kontrol o tu programa de plugins: Soli les manda las notas por MIDI y recibe su sonido para mezclarlo y grabarlo.',
    create(c, out) {
      const st = { port: null, stream: null, src: null, gain: c.createGain(), meter: c.createAnalyser(), held: new Set(), status: '' };
      st.gain.gain.value = ext.level; st.gain.connect(out); st.gain.connect(st.meter); st.meter.fftSize = 1024;
      const chan = () => Math.max(0, Math.min(15, (ext.ch || 1) - 1));
      async function connectMidi() {
        const acc = await midiAccess(); const outs = outputs(acc);
        st.port = outs.find((o) => o.id === ext.out) || null;
        if (!st.port && outs.length === 1) { st.port = outs[0]; ext.out = st.port.id; saveExt(); }
        return st.port;
      }
      async function connectAudio() {
        try { st.src?.disconnect(); } catch (e) { /* */ }
        st.stream?.getTracks().forEach((t) => t.stop()); st.stream = null; st.src = null;
        if (!ext.in) return null;
        try {
          st.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: ext.in }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } });
          st.src = c.createMediaStreamSource(st.stream); st.src.connect(st.gain);
          return st.src;
        } catch (e) { st.status = 'No se pudo abrir la entrada de audio: ' + e.message; return null; }
      }
      const send = (bytes, t) => { if (st.port) try { st.port.send(bytes, t != null ? ctxToPerf(t) : undefined); } catch (e) { /* */ } };
      const ready = Promise.all([connectMidi(), connectAudio()]);
      const api = {
        ready, st,
        get latency() { return (ext.latency || 0) / 1000; },
        noteOn(n, vel = 0.8, t) { st.held.add(n); send([0x90 | chan(), n & 127, Math.max(1, Math.min(127, Math.round(vel * 127)))], t); },
        noteOff(n, t) { st.held.delete(n); send([0x80 | chan(), n & 127, 0], t); },
        cc(num, v) { send([0xb0 | chan(), num & 127, Math.max(0, Math.min(127, Math.round(v)))]); },
        bend(v) { const x = Math.max(0, Math.min(16383, Math.round((v + 1) * 8191.5))); send([0xe0 | chan(), x & 127, x >> 7]); },
        set() {},
        async reconnect() { await Promise.all([connectMidi(), connectAudio()]); },
        dispose() { st.held.forEach((n) => send([0x80 | chan(), n, 0])); send([0xb0 | chan(), 123, 0]); st.stream?.getTracks().forEach((t) => t.stop()); try { st.gain.disconnect(); } catch (e) { /* */ } },
        ui() { return bridgePanel(api); },
        /** Mide la latencia: manda una nota y busca cuándo vuelve el sonido. */
        async measure() {
          if (!st.port || !st.src) throw new Error(!st.port ? 'Elige la salida MIDI' : 'Elige la entrada de audio');
          await window.SonoraInstrument.ensureWorklet();
          const code = 'class T extends AudioWorkletProcessor{process(i){const c=i[0];if(c&&c[0])this.port.postMessage({t:currentTime,d:c[0].slice()});return true}}registerProcessor("soli-tap",T);';
          if (!api._tap) { await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); api._tap = true; }
          const node = new AudioWorkletNode(c, 'soli-tap', { numberOfOutputs: 0 }), blocks = [];
          node.port.onmessage = (e) => blocks.push(e.data); st.src.connect(node);
          const results = [];
          for (let k = 0; k < 3; k++) {
            blocks.length = 0; await new Promise((r) => setTimeout(r, 250));
            let floor = 0; blocks.forEach((b) => b.d.forEach((x) => { floor = Math.max(floor, Math.abs(x)); }));
            const t0 = c.currentTime + 0.15; send([0x90 | chan(), 60, 110], t0); send([0x80 | chan(), 60, 0], t0 + 0.3);
            blocks.length = 0; await new Promise((r) => setTimeout(r, 1400));
            const thr = Math.max(0.02, floor * 4); let hit = null;
            for (const b of blocks) { if (b.t < t0 - 0.01) continue; const i = b.d.findIndex((x) => Math.abs(x) > thr); if (i >= 0) { hit = b.t + i / c.sampleRate; break; } }
            if (hit != null) results.push((hit - t0) * 1000);
          }
          try { st.src.disconnect(node); } catch (e) { /* */ } node.port.onmessage = null;
          if (!results.length) throw new Error('No llegó sonido. Revisa que el plugin suene y que su salida vaya al cable virtual.');
          results.sort((a, b) => a - b); const ms = Math.round(results[Math.floor(results.length / 2)]);
          ext.latency = Math.max(0, ms); saveExt(); return ms;
        },
      };
      return api;
    },
  });

  async function inputDevices() {
    try { const d = await navigator.mediaDevices.enumerateDevices(); return d.filter((x) => x.kind === 'audioinput'); } catch (e) { return []; }
  }
  function bridgePanel(api) {
    const box = el('div', { class: 'ext-panel' });
    const draw = async () => {
      const acc = await midiAccess(), outs = outputs(acc), ins = await inputDevices();
      const midiSel = el('select', { 'aria-label': 'Salida MIDI' }, el('option', { value: '' }, outs.length ? '— elegir —' : 'No hay salidas MIDI'), outs.map((o) => el('option', { value: o.id, selected: o.id === ext.out }, o.name)));
      midiSel.onchange = async () => { ext.out = midiSel.value; saveExt(); await api.reconnect(); draw(); };
      const chSel = el('select', { 'aria-label': 'Canal MIDI' }, Array.from({ length: 16 }, (_, i) => el('option', { value: i + 1, selected: ext.ch === i + 1 }, 'Canal ' + (i + 1))));
      chSel.onchange = () => { ext.ch = +chSel.value; saveExt(); };
      const inSel = el('select', { 'aria-label': 'Entrada de audio' }, el('option', { value: '' }, '— elegir —'), ins.map((d, i) => el('option', { value: d.deviceId, selected: d.deviceId === ext.in }, d.label || 'Entrada ' + (i + 1))));
      inSel.onchange = async () => { ext.in = inSel.value; saveExt(); await api.reconnect(); draw(); };
      const lvl = el('input', { type: 'range', min: 0, max: 2, step: 0.01, value: ext.level, 'aria-label': 'Nivel de retorno' });
      lvl.oninput = () => { ext.level = +lvl.value; api.st.gain.gain.setTargetAtTime(ext.level, ctx.currentTime, 0.02); saveExt(); };
      const meter = el('div', { class: 'ext-meter' }, el('i'));
      const state = el('p', { class: 'ext-state' });
      const ok = !!api.st.port && !!api.st.src;
      state.textContent = api.st.status || (ok ? `Conectado · ${api.st.port.name} → canal ${ext.ch} · retorno por «${ins.find((d) => d.deviceId === ext.in)?.label || 'entrada'}»${ext.latency ? ` · latencia ${ext.latency} ms (se descuenta al grabar)` : ''}` : 'Elige la salida MIDI y la entrada de audio.');
      state.dataset.s = ok ? 'ok' : 'warn';
      const mBtn = el('button', { class: 'btn small', disabled: !ok }, ext.latency ? 'Medir de nuevo' : 'Medir latencia');
      mBtn.onclick = () => window.SoliUI.run(mBtn, () => api.measure(), { busy: 'Midiendo…', done: (ms) => `${ms} ms ✓`, after: draw });
      box.innerHTML = '';
      box.append(
        el('div', { class: 'ext-grid' },
          el('label', { class: 'field' }, el('span', {}, 'Notas hacia (MIDI)'), midiSel), el('label', { class: 'field' }, el('span', {}, 'Canal'), chSel),
          el('label', { class: 'field' }, el('span', {}, 'Sonido de vuelta (entrada)'), inSel), el('label', { class: 'field' }, el('span', {}, 'Nivel'), lvl)),
        el('div', { class: 'ext-row' }, meter, mBtn, el('button', { class: 'btn small ghost', onclick: openGuide }, 'Cómo conectarlo…')), state);
      const tick = () => { if (!box.isConnected) return; const d = new Float32Array(api.st.meter.fftSize); api.st.meter.getFloatTimeDomainData(d); let p = 0; for (const x of d) p = Math.max(p, Math.abs(x)); meter.firstChild.style.width = Math.min(100, p * 100) + '%'; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    };
    draw();
    return box;
  }
  function openGuide() {
    const win = /Win/.test(navigator.platform), mac = /Mac/.test(navigator.platform);
    const step = (n, t, d) => el('li', {}, el('b', {}, t), el('p', {}, d));
    const m = el('div', { class: 'modal' });
    const done = el('button', { class: 'btn primary', onclick: () => m.remove() }, 'Entendido');
    m.append(el('div', { class: 'modal-card wide guide' },
      el('header', { class: 'modal-head' }, el('h2', {}, 'Native Instruments, Spitfire y otros plugins'), el('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => m.remove() }, '✕')),
      el('p', { class: 'hint' }, 'Los plugins VST3 / AU son programas nativos de Windows o Mac y ningún navegador puede abrirlos dentro. Soli los usa igual: les manda las notas y recibe su sonido. Se prepara una sola vez.'),
      el('ol', { class: 'guide-steps' },
        step(1, 'Un cable MIDI virtual', win ? 'Instala loopMIDI (gratis, de Tobias Erichsen) y crea un puerto llamado «Soli».' : mac ? 'Abre «Configuración de Audio MIDI» → Ventana → Estudio MIDI → doble clic en «Controlador IAC» → activa «El dispositivo está conectado».' : 'Crea un puerto MIDI virtual (por ejemplo con el módulo snd-virmidi).'),
        step(2, 'Un cable de audio virtual', win ? 'Instala VB-CABLE (gratis, de VB-Audio). Aparecen «CABLE Input» (salida) y «CABLE Output» (entrada). Si tu interfaz de audio tiene «loopback», también sirve.' : mac ? 'Instala BlackHole 2ch (gratis, de Existential Audio). Si tu interfaz de audio tiene «loopback», también sirve.' : 'Usa un «null sink» de PulseAudio / PipeWire.'),
        step(3, 'Abre el instrumento', 'Native Instruments: abre Kontakt o Komplete Kontrol como aplicación (sin DAW). Komplete Kontrol también carga instrumentos de otras marcas compatibles con NKS, como muchos de Spitfire. Spitfire Audio: si el instrumento trae versión independiente, ábrela; si no, cárgalo en Komplete Kontrol o en cualquier programa que abra plugins (por ejemplo, tu DAW).'),
        step(4, 'Conecta ese programa', `En sus ajustes de audio y MIDI: entrada MIDI = el puerto «Soli»${win ? ' de loopMIDI' : mac ? ' (Controlador IAC)' : ''}; salida de audio = ${win ? '«CABLE Input»' : mac ? '«BlackHole 2ch»' : 'el null sink'}. Deja el AKAI desconectado en ese programa: lo recibe Soli.`),
        step(5, 'En Soli', `Instrumento → Sonido → «Plugin externo». Notas hacia: «Soli»; Sonido de vuelta: ${win ? '«CABLE Output»' : mac ? '«BlackHole 2ch»' : 'el monitor del null sink'}. Pulsa «Medir latencia» una vez.`),
        step(6, 'Listo', 'Toca con el AKAI: el sonido de Kontakt o Spitfire pasa por la pista de Soli (efectos, mezcla, grabación). Al grabar, Soli descuenta la latencia medida para que la toma quede en su lugar.')),
      el('p', { class: 'hint' }, 'Las librerías en formatos abiertos (SFZ, SF2 y Decent Sampler, como las de Pianobook o VSCO) no necesitan nada de esto: elige «Librería SFZ · SF2 · Decent Sampler» y ábrelas directamente. Los formatos cerrados (.nki de Kontakt, librerías de Spitfire) solo los abren sus propios programas.'),
      el('div', { class: 'modal-actions' }, done)));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m); done.focus();
    return m;
  }

  /* =====================================================================
   * 2 · LIBRERÍAS EN FORMATOS ABIERTOS (SFZ, SF2, Decent Sampler)
   * ===================================================================== */
  const NN = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  /** «c4», «C#3», «eb2», «60» → número MIDI (c4 = 60). */
  function noteNum(v) {
    if (v == null || v === '') return null;
    const s = String(v).trim(); if (/^-?\d+$/.test(s)) return +s;
    const m = s.toLowerCase().match(/^([a-g])([#b♯♭]?)(-?\d)$/); if (!m) return null;
    return NN[m[1]] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0) + (+m[3] + 1) * 12;
  }
  const dbToGain = (db) => Math.pow(10, db / 20);
  /** Lazo «smpl» de un WAV (si el SFZ o el preset no lo indican). */
  function wavLoop(ab) {
    const dv = new DataView(ab); if (dv.byteLength < 12 || dv.getUint32(0) !== 0x52494646) return null;
    for (let o = 12; o + 8 <= dv.byteLength;) {
      const id = dv.getUint32(o), sz = dv.getUint32(o + 4, true);
      if (id === 0x736d706c && sz >= 60 && dv.getUint32(o + 8 + 28, true) > 0) return { start: dv.getUint32(o + 8 + 36 + 8, true), end: dv.getUint32(o + 8 + 36 + 12, true) + 1 };
      o += 8 + sz + (sz & 1);
    }
    return null;
  }
  /* ---------- SFZ ---------- */
  function parseSfz(text) {
    const defs = {};
    text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    text = text.replace(/^\s*#define\s+(\$\w+)\s+(\S+)/gm, (_, k, v) => { defs[k] = v; return ''; });
    for (const [k, v] of Object.entries(defs)) text = text.split(k).join(v);
    const parts = text.split(/(<\w+>)/), regions = [], scope = { control: {}, global: {}, master: {}, group: {} };
    let cur = null, kind = null, includes = 0;
    const opcodes = (s) => { const o = {}; const re = /([\w$]+)=(.*?)(?=\s+[\w$]+=|$)/gs; let m; while ((m = re.exec(s.trim()))) o[m[1]] = m[2].trim(); return o; };
    for (const p of parts) {
      const h = p.match(/^<(\w+)>$/);
      if (h) {
        kind = h[1];
        if (kind === 'region') { cur = {}; regions.push({ base: { ...scope.global, ...scope.master, ...scope.group }, own: cur, ctl: { ...scope.control } }); }
        else { cur = null; if (kind === 'global') { scope.global = {}; scope.master = {}; scope.group = {}; } if (kind === 'master') { scope.master = {}; scope.group = {}; } if (kind === 'group') scope.group = {}; if (kind === 'control') scope.control = {}; }
        continue;
      }
      if (/#include/.test(p)) includes++;
      const o = opcodes(p.replace(/#include[^\n]*/g, ''));
      if (kind === 'region' && cur) Object.assign(cur, o);
      else if (kind && scope[kind]) Object.assign(scope[kind], o);
    }
    const zones = regions.map(({ base, own, ctl }) => {
      const r = { ...base, ...own };
      if (!r.sample) return null;
      if ((r.trigger || 'attack') !== 'attack' && r.trigger !== 'first' && r.trigger !== 'legato') return null;
      const key = noteNum(r.key);
      const lo = noteNum(r.lokey) ?? key ?? 0, hi = noteNum(r.hikey) ?? key ?? 127;
      const root = noteNum(r.pitch_keycenter) ?? key ?? 60;
      return {
        path: ((ctl.default_path || '') + r.sample).replace(/\\/g, '/'), lo, hi, root,
        lovel: +(r.lovel ?? 0), hivel: +(r.hivel ?? 127),
        tune: (+(r.tune || 0)) + 100 * (+(r.transpose || 0)) + 100 * (+(ctl.note_offset || 0)),
        gain: dbToGain(+(r.volume || 0)) * (r.amplitude != null ? +r.amplitude / 100 : 1), pan: Math.max(-1, Math.min(1, +(r.pan || 0) / 100)),
        loopMode: r.loop_mode || r.loopmode || null, loopStart: r.loop_start != null ? +r.loop_start : r.loopstart != null ? +r.loopstart : null, loopEnd: r.loop_end != null ? +r.loop_end : r.loopend != null ? +r.loopend : null,
        attack: +(r.ampeg_attack || 0.002), release: +(r.ampeg_release || 0.25), offset: +(r.offset || 0),
        keytrack: r.pitch_keytrack != null ? +r.pitch_keytrack / 100 : 1,
        seqLen: +(r.seq_length || 1), seqPos: +(r.seq_position || 1),
      };
    }).filter(Boolean);
    return { zones, includes };
  }
  /* ---------- Decent Sampler (.dspreset, XML) ---------- */
  function parseDs(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('El .dspreset no es un XML válido');
    const vol = (v) => (v == null ? 1 : /db$/i.test(v) ? dbToGain(parseFloat(v)) : +v);
    const att = (n, k, ...up) => [n, ...up].map((x) => x?.getAttribute?.(k)).find((v) => v != null && v !== '');
    const zones = [];
    doc.querySelectorAll('groups > group').forEach((g) => {
      const groups = g.parentElement;
      g.querySelectorAll('sample').forEach((s) => {
        const a = (k) => att(s, k, g, groups);
        if ((a('trigger') || 'attack') === 'release') return;
        const root = noteNum(a('rootNote')) ?? 60;
        zones.push({
          path: (s.getAttribute('path') || '').replace(/\\/g, '/'), root, lo: noteNum(a('loNote')) ?? root, hi: noteNum(a('hiNote')) ?? root,
          lovel: +(a('loVel') ?? 1), hivel: +(a('hiVel') ?? 127), tune: 100 * (+(a('tuning') || 0)),
          gain: vol(s.getAttribute('volume')) * vol(g.getAttribute('volume')) * vol(groups.getAttribute('volume')), pan: Math.max(-1, Math.min(1, +(a('pan') || 0) / 100)),
          loopMode: a('loopEnabled') === 'true' ? 'loop_continuous' : null, loopStart: a('loopStart') != null ? +a('loopStart') : null, loopEnd: a('loopEnd') != null ? +a('loopEnd') + 1 : null,
          attack: +(a('attack') || 0.002), release: +(a('release') || 0.25), offset: +(a('start') || 0), keytrack: a('pitchKeyTrack') != null ? +a('pitchKeyTrack') : 1,
          seqLen: +(a('seqLength') || 1), seqPos: +(a('seqPosition') || 1),
        });
      });
    });
    return { zones, name: doc.querySelector('DecentSampler')?.getAttribute('title') || '' };
  }
  /* ---------- SoundFont 2 (.sf2) ---------- */
  function parseSf2(ab) {
    const dv = new DataView(ab), u8 = new Uint8Array(ab);
    const id = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    if (id(0) !== 'RIFF' || id(8) !== 'sfbk') throw new Error('No es un SoundFont 2 (.sf2)');
    const chunks = {};
    const walk = (o, end) => { while (o + 8 <= end) { const cid = id(o), sz = dv.getUint32(o + 4, true); if (cid === 'LIST') walk(o + 12, o + 8 + sz); else chunks[cid] = { o: o + 8, sz }; o += 8 + sz + (sz & 1); } };
    walk(12, ab.byteLength);
    const str = (o, n) => { let s = ''; for (let i = 0; i < n && u8[o + i]; i++) s += String.fromCharCode(u8[o + i]); return s.trim(); };
    const rec = (cid, size, fn) => { const c = chunks[cid]; if (!c) throw new Error('SF2 incompleto: falta ' + cid); const out = []; for (let o = c.o; o + size <= c.o + c.sz; o += size) out.push(fn(o)); return out; };
    const phdr = rec('phdr', 38, (o) => ({ name: str(o, 20), preset: dv.getUint16(o + 20, true), bank: dv.getUint16(o + 22, true), bag: dv.getUint16(o + 24, true) }));
    const pbag = rec('pbag', 4, (o) => dv.getUint16(o, true)), ibag = rec('ibag', 4, (o) => dv.getUint16(o, true));
    const gen = (o) => ({ op: dv.getUint16(o, true), s: dv.getInt16(o + 2, true), lo: u8[o + 2], hi: u8[o + 3], u: dv.getUint16(o + 2, true) });
    const pgen = rec('pgen', 4, gen), igen = rec('igen', 4, gen);
    const inst = rec('inst', 22, (o) => ({ name: str(o, 20), bag: dv.getUint16(o + 20, true) }));
    const shdr = rec('shdr', 46, (o) => ({ name: str(o, 20), start: dv.getUint32(o + 20, true), end: dv.getUint32(o + 24, true), ls: dv.getUint32(o + 28, true), le: dv.getUint32(o + 32, true), rate: dv.getUint32(o + 36, true), pitch: u8[o + 40], corr: dv.getInt8(o + 41), type: dv.getUint16(o + 44, true) }));
    const smpl = chunks.smpl;
    const zonesOf = (bags, gens, from, to, term) => {
      const zs = [];
      for (let b = from; b < to; b++) { const g = {}; for (let i = bags[b]; i < bags[b + 1]; i++) g[gens[i].op] = gens[i]; zs.push(g); }
      const global = zs.length && zs[0][term] == null ? zs.shift() : {};
      return { global, zs: zs.filter((z) => z[term] != null) };
    };
    const presets = phdr.slice(0, -1).map((p, i) => ({ i, name: p.name, bank: p.bank, preset: p.preset })).sort((a, b) => a.bank - b.bank || a.preset - b.preset);
    function build(pi) {
      const p = phdr[pi], P = zonesOf(pbag, pgen, p.bag, phdr[pi + 1].bag, 41), out = [];
      const val = (z, g, op, def) => (z[op] ?? g[op]) ? (z[op] ?? g[op]).s : def;
      const rng = (z, g, op) => { const x = z[op] ?? g[op]; return x ? [x.lo, x.hi] : [0, 127]; };
      for (const pz of P.zs) {
        const ins = inst[pz[41].u], I = zonesOf(ibag, igen, ins.bag, inst[pz[41].u + 1].bag, 53);
        const pk = rng(pz, P.global, 43), pv = rng(pz, P.global, 44);
        for (const iz of I.zs) {
          const sh = shdr[iz[53].u]; if (!sh || sh.type & 0x8000) continue;
          const ik = rng(iz, I.global, 43), iv = rng(iz, I.global, 44);
          const lo = Math.max(pk[0], ik[0]), hi = Math.min(pk[1], ik[1]), lovel = Math.max(pv[0], iv[0]), hivel = Math.min(pv[1], iv[1]);
          if (lo > hi || lovel > hivel) continue;
          const add = (op) => val(iz, I.global, op, 0) + val(pz, P.global, op, 0);
          const off = (fine, coarse) => val(iz, I.global, fine, 0) + 32768 * val(iz, I.global, coarse, 0);
          const root = (iz[58] ?? I.global[58]) ? val(iz, I.global, 58, 60) : sh.pitch === 255 ? 60 : sh.pitch;
          const mode = val(iz, I.global, 54, 0);
          let pan = add(17) / 500; if (!pan && (sh.type & 6) === 4) pan = -1; if (!pan && (sh.type & 6) === 2) pan = 1;
          const tc = (op, def) => { const x = (iz[op] ?? I.global[op]) ? val(iz, I.global, op, def) : def; return Math.pow(2, (x + ((pz[op] ?? P.global[op]) ? val(pz, P.global, op, 0) : 0)) / 1200); };
          out.push({
            sample: iz[53].u, sh, start: sh.start + off(0, 4), end: sh.end + off(1, 12), ls: sh.ls + off(2, 45), le: sh.le + off(3, 50),
            lo, hi, lovel, hivel, root, tune: 100 * add(51) + add(52) + sh.corr, gain: dbToGain(-add(48) / 10 * 0.4), pan: Math.max(-1, Math.min(1, pan)),
            loopMode: mode === 1 || mode === 3 ? 'loop_continuous' : null, attack: Math.max(0.001, tc(34, -12000)), release: Math.min(8, Math.max(0.02, tc(38, -12000))), keytrack: 1, seqLen: 1, seqPos: 1,
          });
        }
      }
      return out;
    }
    const sampleBuffer = (z) => {
      const n = Math.max(1, z.end - z.start), b = ctx.createBuffer(1, n, Math.max(3000, Math.min(384000, z.sh.rate || 44100))), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) { const o = smpl.o + 2 * (z.start + i); d[i] = o + 1 < smpl.o + smpl.sz ? dv.getInt16(o, true) / 32768 : 0; }
      return b;
    };
    return { presets, build, sampleBuffer, name: str(chunks.INAM?.o ?? 0, chunks.INAM?.sz ?? 0) };
  }

  /* ---------- carga de una librería: de archivos a zonas con audio ---------- */
  const LIB = { cur: null, loading: null };
  const libsIndex = async () => (await SonoraStore.get('extlibs')) || [];
  async function decodeFile(blob) { const ab = await blob.arrayBuffer(); const buf = await ctx.decodeAudioData(ab.slice(0)); return { buf, loop: wavLoop(ab) }; }
  /** files: { ruta: Blob }. main: ruta del .sfz / .dspreset / .sf2. preset: índice de preset del SF2. */
  async function loadLib(rec, preset, onProgress) {
    const main = rec.files[rec.main]; if (!main) throw new Error('Falta el archivo principal de la librería');
    let zones = [], presets = null, sf2 = null, title = rec.name;
    if (rec.kind === 'sf2') {
      sf2 = parseSf2(await main.arrayBuffer()); presets = sf2.presets;
      const pi = preset ?? presets[0]?.i; zones = sf2.build(pi); title = rec.name + ' · ' + (presets.find((p) => p.i === pi)?.name || '');
      const cache = new Map();
      zones.forEach((z, k) => { if (!cache.has(z.sample)) cache.set(z.sample, sf2.sampleBuffer(z)); z.buf = cache.get(z.sample); z.loopStart = z.ls - z.start; z.loopEnd = z.le - z.start; onProgress?.((k + 1) / zones.length); });
      zones.preset = pi;
    } else {
      const text = await main.text();
      const parsed = rec.kind === 'sfz' ? parseSfz(text) : parseDs(text); zones = parsed.zones;
      const dir = rec.main.includes('/') ? rec.main.slice(0, rec.main.lastIndexOf('/') + 1) : '';
      const norm = (p) => { const out = []; for (const s of (dir + p).split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
      const lower = new Map(Object.keys(rec.files).map((k) => [k.toLowerCase(), k]));
      const cache = new Map(); let k = 0, missing = 0;
      for (const z of zones) {
        const key = lower.get(norm(z.path).toLowerCase());
        if (!key) { missing++; z.buf = null; continue; }
        if (!cache.has(key)) { try { cache.set(key, await decodeFile(rec.files[key])); } catch (e) { cache.set(key, null); } }
        const d = cache.get(key); z.buf = d?.buf || null;
        if (z.buf && z.loopMode && z.loopMode !== 'no_loop' && z.loopMode !== 'one_shot' && z.loopStart == null && d.loop) { z.loopStart = d.loop.start; z.loopEnd = d.loop.end; }
        onProgress?.(++k / zones.length);
      }
      zones = zones.filter((z) => z.buf); zones.missing = missing;
    }
    if (!zones.length) throw new Error('La librería no tiene muestras que se puedan leer');
    const lo = Math.min(...zones.map((z) => z.lo)), hi = Math.max(...zones.map((z) => z.hi));
    LIB.cur = { id: rec.id, name: title, kind: rec.kind, zones, presets, lo, hi, missing: zones.missing || 0, rr: {} };
    S.extLib = { id: rec.id, preset: zones.preset ?? null };
    return LIB.cur;
  }
  /** Guarda en este navegador los archivos de la librería (para no volver a elegirlos). */
  async function storeLib(name, kind, main, files) {
    const id = 'L' + Date.now().toString(36);
    await SonoraStore.set('extlib:' + id, { id, name, kind, main, files });
    const idx = await libsIndex(); const size = Object.values(files).reduce((a, b) => a + (b.size || 0), 0);
    idx.unshift({ id, name, kind, main, size, at: Date.now() }); await SonoraStore.set('extlibs', idx);
    return { id, name, kind, main, files };
  }
  async function removeLib(id) { await SonoraStore.del('extlib:' + id); await SonoraStore.set('extlibs', (await libsIndex()).filter((x) => x.id !== id)); if (LIB.cur?.id === id) LIB.cur = null; }
  const readRec = (id) => SonoraStore.get('extlib:' + id);

  SonoraPlugins.register({
    id: 'library', name: 'Librería SFZ · SF2 · Decent Sampler', type: 'instrument', author: 'Soli', version: '1.0',
    description: 'Abre librerías de instrumentos en formatos abiertos (Pianobook, VSCO, SoundFonts, Decent Sampler) y tócalas con el teclado o el AKAI.',
    create(c, out) {
      const voices = new Map();
      if (!LIB.cur && S.extLib?.id && !LIB.loading) LIB.loading = readRec(S.extLib.id).then((r) => (r ? loadLib(r, S.extLib.preset) : null)).catch(() => null).finally(() => { LIB.loading = null; window.SonoraInstrument?.render(); });
      const api = {
        noteOn(n, vel = 0.8, t = c.currentTime) {
          const L = LIB.cur; if (!L) { toast('Abre una librería en Instrumento → Sonido'); return; }
          const v127 = Math.max(1, Math.round(vel * 127));
          let zs = L.zones.filter((z) => n >= z.lo && n <= z.hi && v127 >= z.lovel && v127 <= z.hivel);
          if (zs.some((z) => z.seqLen > 1)) { const k = `${n}`; L.rr[k] = (L.rr[k] || 0) + 1; zs = zs.filter((z) => z.seqLen <= 1 || ((L.rr[k] - 1) % z.seqLen) + 1 === z.seqPos); }
          if (!zs.length) return;
          voices.get(n)?.forEach((v) => v.stop(t));
          const list = zs.map((z) => {
            const src = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
            src.buffer = z.buf; src.playbackRate.value = Math.pow(2, ((n - z.root) * 100 * z.keytrack + z.tune) / 1200);
            const sr = z.buf.sampleRate;
            if (z.loopMode && z.loopMode !== 'no_loop' && z.loopMode !== 'one_shot' && z.loopEnd > z.loopStart) { src.loop = true; src.loopStart = z.loopStart / sr; src.loopEnd = z.loopEnd / sr; }
            const amp = z.gain * (0.12 + 0.88 * vel * vel);
            g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + Math.max(0.002, z.attack));
            p.pan.value = z.pan; src.connect(g); g.connect(p); p.connect(out); src.start(t, (z.offset || 0) / sr);
            return { z, stop(at) { const r = Math.max(0.02, z.release); g.gain.cancelScheduledValues(at); g.gain.setValueAtTime(g.gain.value, at); g.gain.setTargetAtTime(0, at, r / 4); try { src.stop(at + r * 1.5 + 0.05); } catch (e) { /* */ } } };
          });
          voices.set(n, list);
        },
        noteOff(n, at = c.currentTime) { const vs = voices.get(n); if (!vs) return; vs.forEach((v) => { if (v.z.loopMode !== 'one_shot') v.stop(Math.max(at, c.currentTime)); }); voices.delete(n); },
        set() {},
        dispose() { voices.forEach((vs) => vs.forEach((v) => v.stop(c.currentTime))); voices.clear(); },
        ui() { return libraryPanel(); },
      };
      return api;
    },
  });
  function libraryPanel() {
    const box = el('div', { class: 'ext-panel' });
    const prog = el('div', { class: 'pbar' }, el('i', { style: 'width:0%' })), msg = el('p', { class: 'ext-state' });
    const fileIn = el('input', { type: 'file', accept: '.sf2,.sfz,.dspreset', multiple: true, hidden: true });
    const dirIn = el('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true });
    const loadRec = async (rec, preset) => {
      prog.hidden = false; msg.dataset.s = ''; msg.textContent = `Cargando «${rec.name}»…`;
      await loadLib(rec, preset, (f) => { prog.firstChild.style.width = Math.round(f * 100) + '%'; });
      prog.hidden = true; draw();
      return LIB.cur;
    };
    const fromFiles = async (list) => {
      const files = {}; list.forEach((f) => { files[(f.webkitRelativePath || f.name).replace(/\\/g, '/')] = f; });
      const mains = Object.keys(files).filter((p) => /\.(sfz|dspreset|sf2)$/i.test(p)).sort();
      if (!mains.length) throw new Error('No encontré ningún .sfz, .dspreset ni .sf2');
      let main = mains[0];
      if (mains.length > 1) { const pick = await choose('¿Qué instrumento abro?', mains.map((p) => [p, p.split('/').slice(-1)[0]])); if (!pick) return null; main = pick; }
      const kind = /\.sf2$/i.test(main) ? 'sf2' : /\.sfz$/i.test(main) ? 'sfz' : 'ds';
      // solo se guarda lo que ese instrumento usa: el principal y sus muestras de audio
      const keep = kind === 'sf2' ? { [main]: files[main] } : Object.fromEntries(Object.entries(files).filter(([p]) => p === main || /\.(wav|flac|ogg|mp3|aif|aiff)$/i.test(p)));
      const rec = await storeLib(main.split('/').slice(-1)[0].replace(/\.\w+$/, ''), kind, main, keep);
      return loadRec(rec);
    };
    const pickBtn = (label, input) => { const b = el('button', { class: 'btn small' }, label); b.onclick = () => input.click(); return b; };
    const handle = (input) => async () => { const list = [...input.files]; input.value = ''; if (!list.length) return; const b = box.querySelector('.ext-open'); try { await window.SoliUI.run(b, () => fromFiles(list), { busy: 'Abriendo…', done: (L) => (L ? `Listo: ${L.zones.length} muestras` : 'Cancelado'), rethrow: true }); } catch (e) { msg.dataset.s = 'warn'; msg.textContent = e.message; prog.hidden = true; } };
    fileIn.onchange = handle(fileIn); dirIn.onchange = handle(dirIn);
    const draw = async () => {
      const L = LIB.cur, idx = await libsIndex();
      box.innerHTML = ''; prog.hidden = true;
      const presetSel = L?.presets ? el('select', { 'aria-label': 'Preset' }, L.presets.map((p) => el('option', { value: p.i, selected: p.i === S.extLib?.preset }, `${String(p.bank).padStart(3, '0')}:${String(p.preset).padStart(3, '0')} ${p.name}`))) : null;
      if (presetSel) presetSel.onchange = async () => { const r = await readRec(L.id); await loadRec(r, +presetSel.value); toast('Preset: ' + LIB.cur.name); };
      if (LIB.loading) { msg.dataset.s = ''; msg.textContent = 'Cargando la librería guardada…'; }
      else if (L) { msg.dataset.s = 'ok'; msg.textContent = `${L.name} · ${L.zones.length} muestras · ${noteES(L.lo)} – ${noteES(L.hi)}${L.missing ? ` · faltan ${L.missing} archivos` : ''}`; }
      else { msg.dataset.s = ''; msg.textContent = 'Abre un .sf2, o la carpeta de una librería SFZ o Decent Sampler.'; }
      const saved = idx.length ? el('div', { class: 'ext-libs' }, el('span', { class: 'mini' }, 'Guardadas en este navegador'), idx.map((x) => el('div', { class: 'ext-lib' + (L?.id === x.id ? ' on' : '') },
        el('span', {}, `${x.name} · ${x.kind === 'ds' ? 'Decent Sampler' : x.kind.toUpperCase()} · ${(x.size / 1048576).toFixed(1)} MB`), el('span', { class: 'grow' }),
        L?.id === x.id ? el('span', { class: 'dim' }, 'en uso') : (() => { const b = el('button', { class: 'btn small' }, 'Usar'); b.onclick = () => window.SoliUI.run(b, async () => loadRec(await readRec(x.id)), { busy: 'Cargando…', done: 'Listo' }); return b; })(),
        el('button', { class: 'icon-btn ghost', title: 'Quitar del navegador', 'aria-label': 'Quitar ' + x.name, onclick: async () => { if (!confirm(`¿Quitar «${x.name}» de este navegador?`)) return; await removeLib(x.id); draw(); } }, '✕')))) : null;
      box.append(el('div', { class: 'ext-row' }, el('span', { class: 'ext-open-w' }, (() => { const b = pickBtn('Abrir archivo .sf2…', fileIn); b.classList.add('ext-open'); return b; })()), pickBtn('Abrir carpeta (SFZ / Decent Sampler)…', dirIn), fileIn, dirIn, presetSel), prog, msg, saved);
    };
    draw();
    return box;
  }
  function choose(title, opts) {
    return new Promise((res) => {
      const m = el('div', { class: 'modal' }), sel = el('select', { size: Math.min(10, opts.length), class: 'choose-list' }, opts.map(([v, n], i) => el('option', { value: v, selected: i === 0 }, n)));
      const close = (v) => { m.remove(); res(v); };
      m.append(el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, title), el('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => close(null) }, '✕')), sel,
        el('div', { class: 'modal-actions' }, el('button', { class: 'btn', onclick: () => close(null) }, 'Cancelar'), el('button', { class: 'btn primary', onclick: () => close(sel.value) }, 'Abrir'))));
      sel.ondblclick = () => close(sel.value); document.body.append(m); sel.focus();
    });
  }
  return { openGuide, parseSfz, parseDs, parseSf2, loadLib, storeLib, removeLib, libsIndex, lib: LIB, ext, noteNum };
})();
window.SonoraExt = SonoraExt;
