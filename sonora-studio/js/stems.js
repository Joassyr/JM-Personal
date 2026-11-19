'use strict';
/* =========================================================================
 * SONORA STUDIO — Separar (stems), tono y tempo
 * Carga mp3/wav/ogg/flac/m4a/mp4, detecta BPM y tonalidad, separa en
 * Voz · Batería · Bajo · Otros, mezcla en vivo, cambia tono/tempo sin
 * deformar y envía al Arreglo o a Live.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const STEMS = [
    { id: 'vocals', name: 'Voz', color: '#f472b6' },
    { id: 'drums', name: 'Batería', color: '#f59e0b' },
    { id: 'bass', name: 'Bajo', color: '#34d399' },
    { id: 'other', name: 'Otros instrumentos', color: '#8b6cff' },
  ];
  const st = {
    file: null, name: '', original: null, analysis: null, stems: null, base: null, rows: {},
    semitones: 0, tempo: 1, method: 'dsp', busy: null, playing: false, startAt: 0, offset: 0, srcs: [], mono: false, server: null,
  };
  const bus = ctx.createGain(); bus.connect(SN.master.input);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const dur = () => (st.stems ? Object.values(st.stems)[0].duration : st.original?.duration || 0);

  async function serverInfo() {
    if (st.server !== null) return st.server;
    if (!/^https?:/.test(location.protocol)) return (st.server = {});
    try { st.server = await (await fetch('/api/status', { cache: 'no-store' })).json(); } catch (e) { st.server = {}; }
    return st.server;
  }
  async function loadFile(f) {
    if (!f) return;
    stop();
    st.busy = { p: 0, msg: 'Leyendo archivo…' }; render();
    try {
      const buf = await ctx.decodeAudioData(await f.arrayBuffer());
      Object.assign(st, { file: f, name: f.name.replace(/\.[^.]+$/, ''), original: buf, stems: null, base: null, analysis: null, semitones: 0, tempo: 1, offset: 0, rows: {}, mono: buf.numberOfChannels < 2 });
      st.busy = { p: 0, msg: 'Detectando tempo y tonalidad…' }; render();
      st.analysis = await SonoraDSP.analyze(buf, (p, m) => { st.busy = { p, msg: m }; updateBusy(); });
      st.busy = null; render();
      toast(`${st.name}: ${st.analysis.bpm ? '≈' + Math.round(st.analysis.bpm) + ' BPM · ' : ''}${st.analysis.key?.name || ''}`);
    } catch (e) {
      st.busy = null; render();
      toast(/mp4|m4v|mov/i.test(f.name) ? 'No se pudo leer el audio del video. Prueba exportándolo como mp3 o wav.' : 'No se pudo leer el archivo: ' + e.message);
    }
  }
  async function separate() {
    if (!st.original) return;
    stop();
    if (st.method === 'ai') return separateAI();
    st.busy = { p: 0, msg: 'Separando pistas…' }; render();
    try {
      const r = await SonoraDSP.separate(st.original, (p, m) => { st.busy = { p, msg: m }; updateBusy(); });
      setStems(r.stems); if (!st.analysis) st.analysis = r.analysis;
      toast(r.mono ? 'Archivo mono: la voz no se puede aislar por posición estéreo; revisa el resultado' : 'Pistas separadas');
    } catch (e) { toast('Error al separar: ' + e.message); }
    st.busy = null; render();
  }
  async function separateAI() {
    const C = window.SonoraCollab;
    if (!C?.online?.()) return toast('La separación con IA necesita el servidor de Sonora');
    st.busy = { p: 0.05, msg: 'Subiendo al servidor…' }; render();
    try {
      const r = await C.api(`/api/separate?name=${encodeURIComponent(st.file.name)}`, { method: 'POST', body: st.file, headers: { 'Content-Type': st.file.type || 'application/octet-stream' } });
      st.busy = { p: 0.8, msg: 'Descargando pistas…' }; updateBusy();
      const stems = {};
      for (const s of STEMS) {
        const res = await fetch(`/api/audio/${encodeURIComponent(r.stems[s.id])}`, { headers: { Authorization: 'Bearer ' + C.token() } });
        stems[s.id] = await ctx.decodeAudioData(await res.arrayBuffer());
      }
      setStems(stems); toast('Pistas separadas con IA (Demucs)');
    } catch (e) { toast('Separación IA: ' + e.message); }
    st.busy = null; render();
  }
  function setStems(stems) {
    st.base = stems; st.stems = { ...stems };
    STEMS.forEach((s) => { st.rows[s.id] = st.rows[s.id] || { vol: 1, mute: false, solo: false, pan: 0 }; });
    if (st.semitones || st.tempo !== 1) applyPitch();
  }
  async function applyPitch() {
    stop();
    const src = st.base || { mix: st.original };
    const keys = Object.keys(src);
    if (!st.semitones && st.tempo === 1) { if (st.base) st.stems = { ...st.base }; else st.mixShifted = null; render(); return; }
    const out = {};
    for (let i = 0; i < keys.length; i++) {
      st.busy = { p: i / keys.length, msg: `Ajustando tono y tempo (${i + 1}/${keys.length})…` }; render();
      out[keys[i]] = await SonoraDSP.pitchTempo(src[keys[i]], st.semitones, st.tempo, (p) => { st.busy = { p: (i + p) / keys.length, msg: st.busy.msg }; updateBusy(); });
    }
    if (st.base) st.stems = out; else st.mixShifted = out.mix;
    st.busy = null; render();
    toast(`Tono ${st.semitones > 0 ? '+' : ''}${st.semitones} · tempo ${Math.round(st.tempo * 100)}%`);
  }

  /* ---------- reproducción sincronizada ---------- */
  function gainFor(id) {
    const r = st.rows[id]; if (!r) return 1;
    const anySolo = Object.values(st.rows).some((x) => x.solo);
    return r.mute || (anySolo && !r.solo) ? 0 : r.vol;
  }
  function play() {
    ctx.resume(); stop(true);
    const when = ctx.currentTime + 0.05;
    const sources = st.stems ? Object.entries(st.stems) : [['mix', st.mixShifted || st.original]];
    if (!sources[0]?.[1]) return;
    for (const [id, b] of sources) {
      const s = ctx.createBufferSource(); s.buffer = b;
      const g = ctx.createGain(), p = ctx.createStereoPanner();
      g.gain.value = id === 'mix' ? 1 : gainFor(id); p.pan.value = st.rows[id]?.pan || 0;
      s.connect(g); g.connect(p); p.connect(bus); s.start(when, Math.min(st.offset, b.duration - 0.01));
      st.srcs.push({ id, s, g, p });
    }
    st.startAt = when - st.offset; st.playing = true; render();
  }
  function stop(keep) {
    if (st.playing) st.offset = Math.min(dur(), ctx.currentTime - st.startAt);
    st.srcs.forEach((x) => { try { x.s.stop(); } catch (e) { /* */ } x.g.disconnect(); }); st.srcs = [];
    st.playing = false;
    if (!keep) render();
  }
  const pos = () => (st.playing ? Math.min(dur(), ctx.currentTime - st.startAt) : st.offset);
  function refreshGains() { st.srcs.forEach((x) => { if (x.id !== 'mix') { x.g.gain.setTargetAtTime(gainFor(x.id), ctx.currentTime, 0.02); x.p.pan.setTargetAtTime(st.rows[x.id].pan, ctx.currentTime, 0.02); } }); }

  /* ---------- salidas ---------- */
  function mixdown() {
    const list = st.stems ? Object.entries(st.stems) : [['mix', st.mixShifted || st.original]];
    const len = Math.max(...list.map(([, b]) => b.length)), out = ctx.createBuffer(2, len, list[0][1].sampleRate);
    for (const [id, b] of list) {
      const g = id === 'mix' ? 1 : gainFor(id), pn = st.rows[id]?.pan || 0, gl = g * Math.min(1, 1 - pn), gr = g * Math.min(1, 1 + pn);
      for (let c = 0; c < 2; c++) { const d = out.getChannelData(c), s = b.getChannelData(Math.min(c, b.numberOfChannels - 1)), k = c ? gr : gl; for (let i = 0; i < s.length; i++) d[i] += s[i] * k; }
    }
    return out;
  }
  const suffix = () => (st.semitones ? ` ${st.semitones > 0 ? '+' : ''}${st.semitones}st` : '') + (st.tempo !== 1 ? ` ${Math.round(st.tempo * 100)}%` : '');
  function downloadAll() {
    if (!st.stems) return SN.download(Engine.encodeWav(mixdown()), `${st.name}${suffix()}.wav`);
    STEMS.forEach((s) => SN.download(Engine.encodeWav(st.stems[s.id]), `${st.name} - ${s.name}${suffix()}.wav`));
    toast('Descargando 4 pistas WAV');
  }
  function addToLibrary() {
    const ids = {};
    if (st.stems) STEMS.forEach((s) => { ids[s.id] = SN.addBuffer(`${st.name} · ${s.name}${suffix()}`, st.stems[s.id], 'Stems'); });
    else ids.mix = SN.addBuffer(`${st.name}${suffix()}`, st.mixShifted || st.original, 'Stems');
    SN.renderLibrary();
    return ids;
  }
  function toArrangement() {
    if (!SN.Hooks.canCreate()) return toast('No tienes permiso para crear pistas');
    const ids = addToLibrary();
    SN.commit();
    const beat = SN.curBeat();
    for (const [k, id] of Object.entries(ids)) {
      const meta = STEMS.find((s) => s.id === k) || { name: 'Mezcla', color: '#6c8cff' };
      const t = SN.createTrack(`${st.name} · ${meta.name}`, { role: 'soundtrack', color: meta.color, volDb: 0 });
      if (st.rows[k]) { t.volDb = st.rows[k].vol > 0 ? 20 * Math.log10(st.rows[k].vol) : -60; t.mute = st.rows[k].mute; t.pan = st.rows[k].pan; }
      t.clips.push(SN.makeClip(id, beat));
    }
    SN.applyAll(); SN.renderAll(); SN.setView('arrange'); toast('Pistas añadidas al arreglo');
  }
  function toLive() {
    if (!window.SonoraLive) return;
    const ids = addToLibrary();
    const tracks = Object.entries(ids).map(([k, id]) => ({ name: (STEMS.find((s) => s.id === k) || { name: 'Mezcla' }).name, bufferId: id, out: 'seq', vol: st.rows[k]?.vol ?? 1, mute: !!st.rows[k]?.mute }));
    const bpm = Math.round((st.analysis?.bpm || 100) * st.tempo);
    SonoraLive.addSong({ name: st.name + suffix(), bpm, key: SonoraDSP.transposeKey(st.analysis?.key, st.semitones), tracks });
    SN.setView('live');
  }

  /* ---------- interfaz ---------- */
  function drawWave(cv, b, color) {
    const d = devicePixelRatio || 1, r = cv.getBoundingClientRect(); cv.width = Math.max(10, r.width * d); cv.height = Math.max(10, r.height * d);
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, data = b.getChannelData(0), spp = data.length / w;
    g.clearRect(0, 0, w, h); g.fillStyle = color;
    for (let x = 0; x < w; x++) { let mx = 0; const s0 = Math.floor(x * spp), s1 = Math.floor((x + 1) * spp); for (let i = s0; i < s1; i += Math.max(1, (s1 - s0) >> 5)) { const v = Math.abs(data[i]); if (v > mx) mx = v; } const y = mx * h * 0.48; g.fillRect(x, h / 2 - y, 1, Math.max(1, 2 * y)); }
  }
  function updateBusy() {
    const b = $('#stems-busy'); if (!b || !st.busy) return;
    b.querySelector('i').style.width = Math.round(st.busy.p * 100) + '%'; b.querySelector('span').textContent = `${st.busy.msg} ${Math.round(st.busy.p * 100)}%`;
  }
  function render() {
    const box = $('#view-stems'); if (!box || SN.S.view !== 'stems') return;
    box.innerHTML = '';
    const input = el('input', { type: 'file', accept: 'audio/*,video/mp4,video/quicktime,.mp3,.wav,.m4a,.mp4,.flac,.ogg', hidden: true, onchange: (e) => loadFile(e.target.files[0]) });
    const drop = el('label', { class: 'stems-drop' + (st.original ? ' small' : '') }, input,
      el('b', {}, st.original ? 'Cambiar archivo' : 'Arrastra aquí una canción o un video'),
      el('span', {}, 'mp3 · wav · m4a · flac · ogg · mp4 (se usa el audio del video)'));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('dragover'); loadFile(e.dataTransfer.files[0]); });
    const head = el('header', { class: 'stems-head' }, el('div', {}, el('div', { class: 'eyebrow' }, 'Separar y transponer'), el('h1', {}, st.original ? st.name : 'Separa una canción en pistas'),
      el('p', { class: 'concept' }, st.original ? `${fmt(st.original.duration)} · ${st.original.numberOfChannels === 2 ? 'estéreo' : 'mono'} · ${st.original.sampleRate} Hz` : 'Aísla la voz, la batería, el bajo y el resto para practicar, hacer pistas de acompañamiento o rearmar un arreglo. Cambia el tono y el tempo sin que suene deformado.')), drop);
    box.append(head);
    if (st.busy) box.append(el('div', { class: 'stems-busy', id: 'stems-busy' }, el('div', { class: 'pbar big' }, el('i', { style: `width:${Math.round(st.busy.p * 100)}%` })), el('span', {}, `${st.busy.msg} ${Math.round(st.busy.p * 100)}%`)));
    if (!st.original) { box.append(explainer()); return; }
    const a = st.analysis;
    const facts = el('div', { class: 'stems-facts' },
      el('div', { class: 'kpi' }, el('span', { class: 'kname' }, 'Tempo detectado'), el('b', {}, a?.bpm ? `${Math.round(a.bpm * st.tempo)} BPM` : '—'), el('span', {}, st.tempo !== 1 && a?.bpm ? `original ${Math.round(a.bpm)}` : 'aproximado')),
      el('div', { class: 'kpi' }, el('span', { class: 'kname' }, 'Tonalidad'), el('b', {}, SonoraDSP.transposeKey(a?.key, st.semitones)), el('span', {}, st.semitones && a?.key ? `original ${a.key.name}` : 'estimada')));
    // separación
    const methodSel = el('div', { class: 'seg-btns' },
      el('button', { class: st.method === 'dsp' ? 'on' : '', onclick: () => { st.method = 'dsp'; render(); } }, 'Rápida · en este equipo'),
      el('button', { class: st.method === 'ai' ? 'on' : '', disabled: !st.server?.demucs, title: st.server?.demucs ? 'Usa Demucs en el servidor' : 'Instala Demucs en la PC del servidor para activarla (ver README)', onclick: () => { st.method = 'ai'; render(); } }, 'IA · Demucs (servidor)'));
    const sepCard = el('section', { class: 'stems-card' }, el('h3', {}, '1 · Separar'),
      el('p', { class: 'hint' }, st.method === 'dsp' ? 'Separación por análisis de señal: rápida y sin instalar nada. Funciona mejor con mezclas estéreo donde la voz está al centro. Puede dejar restos de otros instrumentos.' : 'Separación con inteligencia artificial (Demucs, el mismo tipo de modelo de las apps comerciales). Más limpia; tarda unos minutos.'),
      methodSel, el('button', { class: 'btn primary', disabled: !!st.busy, onclick: separate }, st.stems ? 'Separar de nuevo' : 'Separar en 4 pistas'));
    // tono y tempo
    const semi = el('input', { type: 'range', min: -12, max: 12, step: 1, value: st.semitones });
    const semiLbl = el('b', { class: 'mono' }, `${st.semitones > 0 ? '+' : ''}${st.semitones}`);
    semi.oninput = () => { st.semitones = +semi.value; semiLbl.textContent = `${st.semitones > 0 ? '+' : ''}${st.semitones}`; keyLbl.textContent = SonoraDSP.transposeKey(a?.key, st.semitones); };
    const keyLbl = el('span', { class: 'dim' }, SonoraDSP.transposeKey(a?.key, st.semitones));
    const tmp = el('input', { type: 'range', min: 50, max: 150, step: 1, value: Math.round(st.tempo * 100) });
    const tmpLbl = el('b', { class: 'mono' }, Math.round(st.tempo * 100) + '%');
    tmp.oninput = () => { st.tempo = +tmp.value / 100; tmpLbl.textContent = tmp.value + '%'; };
    const ptCard = el('section', { class: 'stems-card' }, el('h3', {}, '2 · Tono y tempo'),
      el('label', { class: 'slider-row' }, el('span', {}, 'Tono (semitonos)'), semi, semiLbl, keyLbl),
      el('label', { class: 'slider-row' }, el('span', {}, 'Tempo'), tmp, tmpLbl, el('span', { class: 'dim' }, a?.bpm ? `${Math.round(a.bpm * st.tempo)} BPM` : '')),
      el('div', { class: 'gen-actions' }, el('button', { class: 'btn primary', disabled: !!st.busy, onclick: applyPitch }, 'Aplicar'), el('button', { class: 'btn ghost', onclick: () => { st.semitones = 0; st.tempo = 1; applyPitch(); } }, 'Restablecer')),
      el('p', { class: 'hint' }, 'Phase vocoder con enganche de fase: conserva la duración al cambiar el tono y el tono al cambiar el tempo. Siempre se calcula desde el original, así no se acumula pérdida.'));
    box.append(facts, el('div', { class: 'stems-grid' }, sepCard, ptCard));
    // reproductor + mezclador
    const player = el('section', { class: 'stems-player' });
    const bar = el('div', { class: 'stems-pos' }, el('i'));
    bar.onclick = (e) => { const r = bar.getBoundingClientRect(); st.offset = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur(); if (st.playing) play(); else render(); };
    player.append(el('div', { class: 'stems-transport' },
      el('button', { class: 'btn primary', onclick: () => (st.playing ? stop() : play()) }, st.playing ? '❚❚ Pausa' : '▶ Reproducir'),
      el('button', { class: 'btn', onclick: () => { stop(); st.offset = 0; render(); } }, '⏮'),
      el('span', { class: 'mono stems-time' }, `${fmt(pos())} / ${fmt(dur())}`), bar));
    const list = st.stems ? STEMS.map((s) => [s, st.stems[s.id]]) : [[{ id: 'mix', name: 'Mezcla original', color: '#6c8cff' }, st.mixShifted || st.original]];
    for (const [s, b] of list) {
      const r = st.rows[s.id] || (st.rows[s.id] = { vol: 1, mute: false, solo: false, pan: 0 });
      const cv = el('canvas', { class: 'stem-wave' });
      const vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: r.vol, title: 'Volumen' });
      vol.oninput = () => { r.vol = +vol.value; refreshGains(); };
      const pan = el('input', { type: 'range', min: -1, max: 1, step: 0.05, value: r.pan, title: 'Panorama' });
      pan.oninput = () => { r.pan = +pan.value; refreshGains(); };
      const btn = (k, l) => el('button', { class: `mbtn ${k === 'mute' ? 'm' : 's'}${r[k] ? ' on' : ''}`, onclick: () => { r[k] = !r[k]; refreshGains(); render(); } }, l);
      player.append(el('div', { class: 'stem-row', style: `--rc:${s.color}` },
        el('div', { class: 'stem-name' }, el('span', { class: 'dot' }), s.name),
        s.id !== 'mix' ? el('div', { class: 'stem-btns' }, btn('mute', 'M'), btn('solo', 'S')) : el('div'),
        cv, el('div', { class: 'stem-ctl' }, el('label', {}, 'Vol', vol), el('label', {}, 'Pan', pan))));
      requestAnimationFrame(() => drawWave(cv, b, s.color));
    }
    box.append(player);
    box.append(el('section', { class: 'stems-card out' }, el('h3', {}, '3 · Usar el resultado'),
      el('div', { class: 'gen-actions' },
        el('button', { class: 'btn primary', onclick: toLive }, '→ Crear canción en Live'),
        el('button', { class: 'btn', onclick: toArrangement }, '→ Pistas en el Arreglo (para editar)'),
        el('button', { class: 'btn', onclick: () => { addToLibrary(); toast('Guardado en la biblioteca (Stems)'); } }, 'Guardar en biblioteca'),
        el('button', { class: 'btn', onclick: downloadAll }, st.stems ? '⤓ Descargar 4 WAV' : '⤓ Descargar WAV'),
        el('button', { class: 'btn', onclick: () => SN.download(Engine.encodeWav(mixdown()), `${st.name} - mezcla${suffix()}.wav`) }, '⤓ Mezcla con mis niveles')),
      el('p', { class: 'hint' }, 'En el Arreglo cada pista se puede cortar, editar en el Editor y mezclar con su cadena de efectos.')));
  }
  function explainer() {
    return el('div', { class: 'stems-explain' },
      ...[['1', 'Carga', 'Un mp3, wav o el video mp4 del ensayo.'], ['2', 'Separa', 'Voz, batería, bajo y otros instrumentos, cada uno en su pista.'], ['3', 'Ajusta', 'Silencia lo que vas a tocar en vivo, cambia el tono a la voz del cantante o baja el tempo para ensayar.'], ['4', 'Usa', 'Envíalo a Live como secuencia, o al Arreglo para editarlo.']]
        .map(([n, t, d]) => el('div', {}, el('span', { class: 'pn' }, n), el('b', {}, t), el('p', {}, d))));
  }
  setInterval(() => {
    if (SN.S.view !== 'stems' || !st.playing) return;
    const t = $('.stems-time'), i = $('.stems-pos i');
    if (t) t.textContent = `${fmt(pos())} / ${fmt(dur())}`;
    if (i) i.style.width = (pos() / Math.max(0.01, dur())) * 100 + '%';
    if (pos() >= dur() - 0.02) { stop(); st.offset = 0; render(); }
  }, 150);
  SN.Views.stems = { render: () => { serverInfo().then(() => { if (SN.S.view === 'stems' && st.server && !render.done) { render.done = true; render(); } }); render(); } };
  window.SonoraStems = { loadFile, separate, state: st };
})();
