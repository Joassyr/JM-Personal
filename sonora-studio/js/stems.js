'use strict';
/* =========================================================================
 * SOLI — Separar (stems), tono y tempo
 * Carga mp3/wav/ogg/flac/m4a/mp4, detecta BPM y tonalidad, separa en
 * Voz · Batería · Bajo · Otros, mezcla en vivo, cambia tono/tempo sin
 * deformar y envía al Arreglo o a Live.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  /* Catálogo de pistas posibles; se muestran las que trae cada separación. */
  const STEMS = [
    { id: 'vocals', name: 'Voz', color: '#f472b6', voice: true },
    { id: 'backing', name: 'Coros', color: '#e879f9', voice: true },
    { id: 'drums', name: 'Batería', color: '#f59e0b' },
    { id: 'bass', name: 'Bajo', color: '#34d399' },
    { id: 'guitar', name: 'Guitarras', color: '#fb923c' },
    { id: 'piano', name: 'Piano y teclados', color: '#60a5fa' },
    { id: 'winds', name: 'Vientos', color: '#facc15' },
    { id: 'strings', name: 'Cuerdas', color: '#a3e635' },
    { id: 'other', name: 'Otros instrumentos', color: '#8b6cff' },
  ];
  const present = () => STEMS.filter((s) => st.stems?.[s.id]);
  const METHODS = [
    { id: 'dsp', name: 'Rápida', sub: '4 pistas · en este equipo', need: null },
    { id: '6', name: 'IA · 6 pistas', sub: '+ guitarras y piano', need: '6' },
    { id: 'full', name: 'IA · Completa', sub: '+ coros y vientos', need: 'full' },
    { id: '4', name: 'IA · 4 pistas', sub: 'la más rápida con IA', need: '4' },
  ];
  const st = {
    file: null, name: '', original: null, analysis: null, stems: null, base: null, rows: {},
    semitones: 0, tempo: 1, method: 'dsp', formants: true, busy: null, playing: false, startAt: 0, offset: 0, srcs: [], mono: false, server: null,
  };
  const bus = ctx.createGain(); bus.connect(SN.master.input);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const dur = () => (st.stems ? Object.values(st.stems)[0].duration : st.original?.duration || 0);
  // tempo en BPM: la velocidad se guarda como factor (BPM elegido / BPM original)
  const baseBpm = () => st.baseBpm || Math.round(st.analysis?.bpm || 0);
  const curBpm = () => Math.round(baseBpm() * st.tempo);
  const tempoTxt = () => (baseBpm() ? `${curBpm()} BPM` : `tempo ${Math.round(st.tempo * 100)}%`);

  async function serverInfo() {
    if (st.server !== null) return st.server;
    if (!/^https?:/.test(location.protocol)) return (st.server = {});
    try { st.server = await (await fetch('/api/status', { cache: 'no-store' })).json(); } catch (e) { st.server = {}; }
    // el servidor revisa la IA en segundo plano al arrancar: se vuelve a preguntar hasta que termine
    if (st.server.aiChecking) setTimeout(() => { st.server = null; serverInfo().then(() => { if (SN.S.view === 'stems') render(); }); }, 4000);
    return st.server;
  }
  async function loadFile(f) {
    if (!f) return;
    stop();
    st.busy = { p: 0, msg: 'Leyendo archivo…' }; render();
    try {
      const buf = await ctx.decodeAudioData(await f.arrayBuffer());
      Object.assign(st, { file: f, name: f.name.replace(/\.[^.]+$/, ''), original: buf, stems: null, base: null, analysis: null, baseBpm: 0, semitones: 0, tempo: 1, offset: 0, rows: {}, mono: buf.numberOfChannels < 2 });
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
    if (st.method !== 'dsp') return separateAI();
    st.busy = { p: 0, msg: 'Separando pistas…' }; render();
    try {
      const r = await SonoraDSP.separate(st.original, (p, m) => { st.busy = { p, msg: m }; updateBusy(); });
      await setStems(r.stems); if (!st.analysis) st.analysis = r.analysis;
      st.doneMsg = `Listo: ${Object.keys(r.stems).length} pistas separadas`; toast(r.mono ? 'Archivo mono: la voz no se puede aislar por posición estéreo; revisa el resultado' : '✓ ' + st.doneMsg);
    } catch (e) { toast('Error al separar: ' + e.message); }
    st.busy = null; render();
  }
  async function separateAI() {
    const C = window.SonoraCollab;
    if (!C?.online?.()) return toast('La separación con IA necesita el servidor de Soli (ábrelo con «ABRIR SOLI»)');
    const mode = st.method === 'ai' ? '4' : st.method;
    st.busy = { p: 0.01, msg: 'Preparando el audio…' }; render();
    try {
      // se envía el audio ya decodificado en WAV: sirve igual para mp3, m4a o el audio de un mp4
      const wav = Engine.encodeWav(st.original);
      st.busy = { p: 0.02, msg: 'Enviando al motor de IA…' }; updateBusy();
      const r = await C.api(`/api/separate?mode=${mode}&name=${encodeURIComponent(st.name)}`, { method: 'POST', body: wav, headers: { 'Content-Type': 'audio/wav' } });
      let job;
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 1500));
        job = await C.api('/api/separate/' + r.job);
        st.busy = { p: 0.03 + job.progress * 0.9, msg: job.msg || 'Separando…' }; updateBusy();
        if (job.state === 'error') throw new Error(job.error);
        if (job.state === 'done') break;
      }
      st.busy = { p: 0.95, msg: 'Descargando pistas…' }; updateBusy();
      const stems = {};
      for (const [k, id] of Object.entries(job.stems)) {
        const res = await fetch(`/api/audio/${encodeURIComponent(id)}`, { headers: { Authorization: 'Bearer ' + C.token() } });
        stems[k] = await ctx.decodeAudioData(await res.arrayBuffer());
      }
      await setStems(stems); st.doneMsg = `Listo: ${Object.keys(stems).length} pistas separadas con IA`;
      toast(`✓ ${Object.keys(stems).length} pistas separadas con IA` + (job.note ? ' · ' + job.note : ''));
      st.note = job.note || '';
    } catch (e) { toast('Separación IA: ' + e.message); }
    st.busy = null; render();
  }
  function setStems(stems) {
    st.base = stems; st.stems = { ...stems };
    st.rows = {};
    Object.keys(stems).forEach((k) => { st.rows[k] = { vol: 1, mute: false, solo: false, pan: 0 }; });
    if (st.semitones || st.tempo !== 1) return applyPitch(); // se espera: el tono/tempo elegido ya queda aplicado a las pistas nuevas
  }
  async function applyPitch() {
    stop();
    const src = st.base || { mix: st.original };
    const keys = Object.keys(src);
    if (!st.semitones && st.tempo === 1) { if (st.base) st.stems = { ...st.base }; else st.mixShifted = null; render(); return; }
    const out = {};
    for (let i = 0; i < keys.length; i++) {
      st.busy = { p: i / keys.length, msg: `Ajustando tono y tempo (${i + 1}/${keys.length})…` }; render();
      // las voces conservan sus formantes (timbre natural); los instrumentos se transponen tal cual
      const voice = STEMS.find((x) => x.id === keys[i])?.voice || (keys[i] === 'mix' && st.formants);
      out[keys[i]] = await SonoraDSP.pitchTempo(src[keys[i]], st.semitones, st.tempo, (p) => { st.busy = { p: (i + p) / keys.length, msg: st.busy?.msg || 'Ajustando tono y tempo…' }; updateBusy(); }, { formants: st.formants && !!voice });
    }
    if (st.base) st.stems = out; else st.mixShifted = out.mix;
    st.busy = null; render();
    toast(`Tono ${st.semitones > 0 ? '+' : ''}${st.semitones} · ${tempoTxt()}`);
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
  const suffix = () => (st.semitones ? ` ${st.semitones > 0 ? '+' : ''}${st.semitones}st` : '') + (st.tempo !== 1 ? (baseBpm() ? ` ${curBpm()}bpm` : ` ${Math.round(st.tempo * 100)}%`) : '');
  const fileName = (s) => `${st.name} - ${s.name}${suffix()}.wav`.replace(/[\\/:*?"<>|]+/g, '_');
  // una sola pista (la que ocupas)
  function downloadOne(id) {
    if (id === 'mix' || !st.stems) return SN.download(Engine.encodeWav(st.mixShifted || st.original, 24), `${st.name}${suffix()}.wav`);
    const s = STEMS.find((x) => x.id === id); if (!s || !st.stems[id]) return;
    SN.download(Engine.encodeWav(st.stems[id], 24), fileName(s));
    toast(`Descargando «${s.name}» (WAV)`);
  }
  // todas: en un ZIP (una sola descarga) o como archivos sueltos
  async function downloadAll(asZip = true) {
    if (!st.stems) return downloadOne('mix');
    const list = present();
    if (!asZip || !window.SonoraConvert?.zipper) {
      list.forEach((s, i) => setTimeout(() => SN.download(Engine.encodeWav(st.stems[s.id], 24), fileName(s)), i * 400));
      return toast(`Descargando ${list.length} pistas WAV (si el navegador pregunta, permite varias descargas)`);
    }
    st.busy = { p: 0, msg: 'Preparando el ZIP…' }; render();
    try {
      const z = SonoraConvert.zipper();
      for (let i = 0; i < list.length; i++) {
        await z.add(fileName(list[i]), Engine.encodeWav(st.stems[list[i].id], 24));
        st.busy = { p: (i + 1) / list.length, msg: `Preparando el ZIP (${i + 1}/${list.length})…` }; updateBusy();
      }
      SN.download(z.blob(), `${st.name} - pistas${suffix()}.zip`.replace(/[\\/:*?"<>|]+/g, '_'));
      st.busy = null; render(); toast(`✓ ZIP con ${list.length} pistas WAV`);
    } catch (e) { st.busy = null; render(); toast('No se pudo crear el ZIP: ' + e.message + '. Prueba «archivos sueltos».'); }
  }
  function addToLibrary() {
    const ids = {};
    if (st.stems) present().forEach((s) => { ids[s.id] = SN.addBuffer(`${st.name} · ${s.name}${suffix()}`, st.stems[s.id], 'Stems'); });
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
      const t = SN.createTrack(`${st.name} · ${meta.name}`, { role: meta.voice ? 'voz' : 'soundtrack', color: meta.color, volDb: 0 });
      if (st.rows[k]) { t.volDb = st.rows[k].vol > 0 ? 20 * Math.log10(st.rows[k].vol) : -60; t.mute = st.rows[k].mute; t.pan = st.rows[k].pan; }
      t.clips.push(SN.makeClip(id, beat));
    }
    SN.applyAll(); SN.renderAll(); SN.setView('arrange'); toast('✓ Pistas añadidas al arreglo');
  }
  function toLive() {
    if (!window.SonoraLive) return;
    const ids = addToLibrary();
    const tracks = Object.entries(ids).map(([k, id]) => ({ name: (STEMS.find((s) => s.id === k) || { name: 'Mezcla' }).name, bufferId: id, out: 'seq', vol: st.rows[k]?.vol ?? 1, mute: !!st.rows[k]?.mute }));
    const bpm = baseBpm() ? curBpm() : Math.round(100 * st.tempo);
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
  // tono y velocidad se aplican solos (como en un reproductor de práctica), con una pequeña espera
  let ptTimer = null;
  function nudge(kind, d) {
    if (kind === 'semi') st.semitones = Math.max(-12, Math.min(12, st.semitones + d));
    else if (kind === 'bpm' && baseBpm()) return setBpm(curBpm() + d);
    else if (kind === 'bpm') st.tempo = Math.max(0.5, Math.min(1.5, Math.round(st.tempo * 100 + d) / 100)); // sin BPM detectado: pasos de 1 % / 5 %
    else st.tempo = Math.max(0.5, Math.min(1.5, Math.round((st.tempo + d) * 100) / 100));
    render();
    clearTimeout(ptTimer); ptTimer = setTimeout(() => applyPitch(), 700);
  }
  // fija el tempo en un BPM entero (entre la mitad y 1,5 veces el original)
  function setBpm(v) {
    const b = baseBpm(); v = Math.round(+v); if (!b || !Number.isFinite(v)) return;
    const t = Math.max(Math.ceil(b * 0.5), Math.min(Math.floor(b * 1.5), v));
    st.tempo = t / b; render();
    clearTimeout(ptTimer); ptTimer = setTimeout(() => applyPitch(), 700);
  }
  // corrige el BPM original si la detección se equivocó (p. ej. el doble o la mitad); el audio no cambia
  function fixBase() {
    const v = Math.round(+prompt('BPM original de la canción', baseBpm() || ''));
    if (!(v >= 30 && v <= 300)) return;
    st.baseBpm = v; render();
  }
  function tempoStepper() {
    const b = baseBpm(), u = b ? 'BPM' : '%';
    const step = (d) => el('button', { class: Math.abs(d) === 5 ? 'x5' : '', title: `${d > 0 ? '+' : '−'}${Math.abs(d)} ${u}`, 'aria-label': `${d > 0 ? 'Subir' : 'Bajar'} ${Math.abs(d)} ${u}`, onclick: () => nudge('bpm', d) }, `${d > 0 ? '+' : '−'}${Math.abs(d)}`);
    let mid;
    if (b) {
      const inp = el('input', { type: 'number', class: 'mo-bpm', min: Math.ceil(b * 0.5), max: Math.floor(b * 1.5), step: 1, value: curBpm(), 'aria-label': 'Tempo en BPM' });
      inp.onchange = () => setBpm(inp.value);
      inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
      mid = el('b', {}, inp, el('span', {}, ' BPM'), el('button', { class: 'mo-orig', title: 'BPM original detectado. Clic para corregirlo si la detección se equivocó (el doble o la mitad).', onclick: fixBase }, `orig. ${b}`));
    } else mid = el('b', {}, Math.round(st.tempo * 100) + '%', el('button', { class: 'mo-orig', title: 'No se detectó el tempo. Escribe el BPM original para ajustar en BPM.', onclick: fixBase }, 'Poner BPM'));
    return el('div', { class: 'mo-stepper mo-tempo', title: 'Tempo: más lento o más rápido sin cambiar el tono (de 1 en 1 o de 5 en 5 BPM)' }, el('small', {}, 'Tempo'), step(-5), step(-1), mid, step(1), step(5));
  }
  function exportMenu() {
    const sel = el('select', { class: 'mo-export', title: 'Exportar o usar el resultado' },
      el('option', { value: '' }, '⤓ Exportar…'),
      st.stems ? el('optgroup', { label: 'Todas las pistas' },
        el('option', { value: 'zip' }, `Descargar las ${present().length} pistas (un ZIP)`),
        el('option', { value: 'loose' }, `Descargar las ${present().length} pistas (archivos sueltos)`)) : el('option', { value: 'one:mix' }, 'Descargar WAV'),
      st.stems ? el('optgroup', { label: 'Solo una pista' }, ...present().map((x) => el('option', { value: 'one:' + x.id }, `Descargar «${x.name}» (WAV)`))) : null,
      el('option', { value: 'mix' }, 'Descargar la mezcla con mis niveles'),
      el('option', { value: 'live' }, '→ Crear canción en Live'),
      el('option', { value: 'arr' }, '→ Pistas en el Arreglo (para editar)'),
      el('option', { value: 'lib' }, 'Guardar en la biblioteca'));
    sel.onchange = () => { const v = sel.value; sel.value = ''; if (v === 'zip') downloadAll(true); if (v === 'loose') downloadAll(false); if (v.startsWith('one:')) downloadOne(v.slice(4)); if (v === 'mix') SN.download(Engine.encodeWav(mixdown()), `${st.name} - mezcla${suffix()}.wav`); if (v === 'live') toLive(); if (v === 'arr') toArrangement(); if (v === 'lib') { addToLibrary(); toast('✓ Guardado en la biblioteca (Stems)'); } };
    return sel;
  }
  function seekFrom(e, node) { const r = node.getBoundingClientRect(); st.offset = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur(); if (st.playing) play(); else paintPos(); }
  function paintPos() {
    const f = pos() / Math.max(0.01, dur());
    document.querySelectorAll('.mo-cover').forEach((c) => { c.style.width = f * 100 + '%'; });
    const t = $('.stems-time'); if (t) t.textContent = `${fmt(pos())} / ${fmt(dur())}`;
    const i = $('.mo-scrub i'); if (i) i.style.width = f * 100 + '%';
  }
  function render() {
    const box = $('#view-stems'); if (!box || SN.S.view !== 'stems') return;
    box.innerHTML = '';
    const input = el('input', { type: 'file', accept: 'audio/*,video/mp4,video/quicktime,.mp3,.wav,.m4a,.mp4,.flac,.ogg', hidden: true, onchange: (e) => loadFile(e.target.files[0]) });
    const dropZone = (small) => {
      const d = el('label', { class: 'stems-drop' + (small ? ' small' : '') }, input, el('b', {}, small ? 'Otra canción' : 'Arrastra aquí una canción o un video'), small ? null : el('span', {}, 'mp3 · wav · m4a · flac · ogg · mp4 (se usa el audio del video)'));
      d.addEventListener('dragover', (e) => { e.preventDefault(); d.classList.add('dragover'); });
      d.addEventListener('dragleave', () => d.classList.remove('dragover'));
      d.addEventListener('drop', (e) => { e.preventDefault(); d.classList.remove('dragover'); loadFile(e.dataTransfer.files[0]); });
      return d;
    };
    const modes = st.server?.sepModes || [];
    const methodSel = el('select', { class: 'mo-method', title: 'Tipo de separación' }, METHODS.map((m) => {
      const ok = !m.need || modes.includes(m.need);
      return el('option', { value: m.id, selected: st.method === m.id, disabled: !ok }, `${m.name} · ${m.sub}${ok ? '' : ' (instalar IA)'}`);
    }));
    methodSel.onchange = () => { st.method = methodSel.value; render(); };
    const HINTS = {
      dsp: 'Rápida: análisis de señal en tu navegador (voz, batería, bajo, otros). Sin instalar nada, pero deja restos; sirve para ensayar.',
      4: 'IA (Demucs): voz, batería, bajo y otros, limpia. Tarda unos minutos.',
      6: 'IA (Demucs 6): voz, batería, bajo, guitarras, piano y otros.',
      full: 'IA completa: voz principal, coros, batería, bajo, guitarras, piano, vientos y otros. La más lenta.',
    };
    if (!st.original) {
      box.append(el('div', { class: 'mo-empty' },
        el('div', { class: 'eyebrow' }, 'Separar'), el('h1', {}, 'Separa una canción en pistas'),
        el('p', { class: 'concept' }, 'Aísla voz, coros, batería, bajo, guitarras, piano y vientos para ensayar, hacer pistas de acompañamiento o rearmar un arreglo. Cambia el tono y la velocidad sin deformar.'),
        dropZone(false),
        el('div', { class: 'mo-tools' }, el('button', { class: 'btn', title: 'Convierte archivos MP3 sueltos o carpetas enteras a WAV, en tu computador', onclick: () => window.SonoraConvert?.open() }, 'Convertir MP3 a WAV…')),
        el('div', { class: 'mo-method-row' }, el('span', { class: 'dim' }, 'Tipo de separación'), methodSel), el('p', { class: 'hint' }, HINTS[st.method] || HINTS.dsp),
        !modes.length ? el('p', { class: 'hint' }, st.server?.aiChecking ? 'Revisando si la separación con IA está instalada…' : 'La separación con IA se activa ejecutando una vez «instalar-separacion-ia» en la PC del servidor.') : null,
        explainer()));
      return;
    }
    const a = st.analysis;
    const keyNow = SonoraDSP.transposeKey(a?.key, st.semitones);
    // cabecera: canción, datos detectados, separación y exportar
    box.append(el('header', { class: 'mo-head' },
      el('div', { class: 'mo-title' }, el('h1', {}, st.name),
        el('div', { class: 'mo-chips' },
          el('span', { class: 'mo-chip' }, el('small', {}, 'BPM'), baseBpm() ? String(curBpm()) : '—'),
          el('span', { class: 'mo-chip' }, el('small', {}, 'Tonalidad'), keyNow || '—'),
          el('span', { class: 'mo-chip' }, el('small', {}, 'Duración'), fmt(dur())),
          st.stems ? el('span', { class: 'mo-chip' }, el('small', {}, 'Pistas'), String(present().length)) : null)),
      el('div', { class: 'mo-actions' }, methodSel, st.stems && !st.busy ? el('span', { class: 'done-chip', role: 'status' }, '✓ ' + (st.doneMsg || 'Pistas separadas')) : null, el('button', { class: 'btn' + (st.stems ? '' : ' primary'), disabled: !!st.busy, onclick: separate, title: HINTS[st.method] }, st.busy ? 'Separando…' : st.stems ? 'Separar otra vez' : 'Separar'), exportMenu(), el('button', { class: 'btn', title: 'Convierte archivos MP3 sueltos o carpetas enteras a WAV', onclick: () => window.SonoraConvert?.open() }, 'MP3 → WAV'), dropZone(true))));
    if (st.busy) box.append(el('div', { class: 'stems-busy', id: 'stems-busy' }, el('div', { class: 'pbar big' }, el('i', { style: `width:${Math.round(st.busy.p * 100)}%` })), el('span', {}, `${st.busy.msg} ${Math.round(st.busy.p * 100)}%`)));
    if (st.note) box.append(el('p', { class: 'hint' }, st.note));
    // pistas: nombre · M/S · onda con lo reproducido iluminado · volumen
    const list = st.stems ? present().map((x) => [x, st.stems[x.id]]) : [[{ id: 'mix', name: 'Mezcla original', color: '#6c8cff' }, st.mixShifted || st.original]];
    const rows = el('div', { class: 'mo-tracks' });
    for (const [x, buf] of list) {
      const r = st.rows[x.id] || (st.rows[x.id] = { vol: 1, mute: false, solo: false, pan: 0 });
      const cv = el('canvas', { class: 'stem-wave' });
      const wave = el('div', { class: 'mo-wave' }, cv, el('div', { class: 'mo-cover', style: `width:${(pos() / Math.max(0.01, dur())) * 100}%` }));
      wave.onclick = (e) => seekFrom(e, wave);
      const vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: r.vol, title: 'Volumen' });
      const pct = el('span', { class: 'mono' }, Math.round(r.vol * 100) + '%');
      vol.oninput = () => { r.vol = +vol.value; pct.textContent = Math.round(r.vol * 100) + '%'; refreshGains(); };
      const pan = el('input', { type: 'range', min: -1, max: 1, step: 0.05, value: r.pan, title: 'Panorama (izquierda / derecha)', class: 'mo-pan' });
      pan.oninput = () => { r.pan = +pan.value; refreshGains(); };
      const btn = (k, l, tip) => el('button', { class: `mbtn ${k === 'mute' ? 'm' : 's'}${r[k] ? ' on' : ''}`, title: tip, onclick: () => { r[k] = !r[k]; refreshGains(); render(); } }, l);
      const muted = x.id !== 'mix' && gainFor(x.id) === 0;
      rows.append(el('div', { class: 'mo-row' + (muted ? ' muted' : ''), style: `--rc:${x.color}` },
        el('div', { class: 'mo-name' }, el('span', { class: 'dot' }), el('b', {}, x.name)),
        x.id !== 'mix' ? el('div', { class: 'stem-btns' }, btn('mute', 'M', 'Silenciar'), btn('solo', 'S', 'Escuchar solo esta')) : el('div'),
        wave,
        el('div', { class: 'mo-vol' }, vol, pct, pan),
        el('button', { class: 'icon-btn mo-dl', title: `Descargar solo «${x.name}» (WAV)`, 'aria-label': `Descargar ${x.name}`, disabled: !!st.busy, onclick: () => downloadOne(x.id) }, '⤓')));
      requestAnimationFrame(() => drawWave(cv, buf, x.color));
    }
    box.append(rows);
    // barra inferior fija: transporte, línea de tiempo, tono y velocidad
    const scrub = el('div', { class: 'mo-scrub' }, el('i', { style: `width:${(pos() / Math.max(0.01, dur())) * 100}%` }));
    scrub.onclick = (e) => seekFrom(e, scrub);
    const formants = el('label', { class: 'ai-check', title: 'La voz cambia de nota sin cambiar su timbre (no suena a ardilla ni a monstruo)' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = st.formants; c.onchange = () => { st.formants = c.checked; if (st.semitones) nudge('semi', 0); }; return c; })(), 'Voz natural');
    box.append(el('div', { class: 'mo-bar' },
      el('button', { class: 'icon-btn mo-skip', title: 'Al inicio', onclick: () => { stop(); st.offset = 0; render(); } }, '⏮'),
      el('button', { class: 'mo-play', title: 'Reproducir / pausa (Espacio)', onclick: () => (st.playing ? stop() : play()) }, st.playing ? '❚❚' : '▶'),
      el('span', { class: 'mono stems-time' }, `${fmt(pos())} / ${fmt(dur())}`),
      scrub,
      el('div', { class: 'mo-stepper', title: 'Tono: sube o baja en semitonos sin cambiar la velocidad' },
        el('small', {}, 'Tono'), el('button', { onclick: () => nudge('semi', -1) }, '−'), el('b', {}, `${st.semitones > 0 ? '+' : ''}${st.semitones}`, el('span', {}, keyNow ? ' · ' + keyNow : '')), el('button', { onclick: () => nudge('semi', 1) }, '+')),
      tempoStepper(),
      formants,
      (st.semitones || st.tempo !== 1) ? el('button', { class: 'btn small ghost', title: 'Volver al tono y la velocidad originales', onclick: () => { st.semitones = 0; st.tempo = 1; applyPitch(); } }, 'Original') : null));
  }
  function explainer() {
    return el('div', { class: 'stems-explain' },
      ...[['1', 'Carga', 'Un mp3, wav o el video mp4 del ensayo.'], ['2', 'Separa', 'Voz, coros, batería, bajo, guitarras, piano, vientos y otros, cada uno en su pista (con IA).'], ['3', 'Ajusta', 'Silencia lo que vas a tocar en vivo, cambia el tono a la voz del cantante o baja el tempo para ensayar.'], ['4', 'Usa', 'Envíalo a Live como secuencia, o al Arreglo para editarlo.']]
        .map(([n, t, d]) => el('div', {}, el('span', { class: 'pn' }, n), el('b', {}, t), el('p', {}, d))));
  }
  setInterval(() => {
    if (SN.S.view !== 'stems' || !st.playing) return;
    paintPos();
    if (pos() >= dur() - 0.02) { stop(); st.offset = 0; render(); }
  }, 150);
  SN.Views.stems = { onKey(e) { if (e.key === ' ' && st.original) { e.preventDefault(); if (st.playing) stop(); else play(); return true; } return false; }, render: () => { serverInfo().then(() => { if (SN.S.view === 'stems' && st.server && !render.done) { render.done = true; render(); } }); render(); } };
  window.SonoraStems = { loadFile, separate, state: st, nudge, setBpm, downloadOne, downloadAll, play, stop };
})();
