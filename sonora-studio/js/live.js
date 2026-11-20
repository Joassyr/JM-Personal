'use strict';
/* =========================================================================
 * SONORA STUDIO — Live (reproducción de secuencias)
 *  Setlist · canciones con pistas (secuencia / guía) · secciones con saltos
 *  en cola (al terminar la sección, en el próximo compás o inmediato) ·
 *  click y voces guía · salida dividida L/R para in‑ear · dispositivo de salida.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const A = SonoraActions;
  const SECTION_NAMES = ['Intro', 'Verso', 'Pre‑coro', 'Coro', 'Puente', 'Instrumental', 'Interludio', 'Solo', 'Final', 'Tag', 'Escena', 'Transición'];
  const SECTION_COLORS = { Intro: '#60a5fa', Verso: '#34d399', 'Pre‑coro': '#a3e635', Coro: '#f472b6', Puente: '#fbbf24', Instrumental: '#22d3ee', Interludio: '#94a3b8', Solo: '#fb923c', Final: '#f43f5e', Tag: '#c084fc', Escena: '#8b6cff', Transición: '#64748b' };
  const colorFor = (name) => SECTION_COLORS[Object.keys(SECTION_COLORS).find((k) => name?.startsWith(k))] || '#8b6cff';

  const L = () => {
    if (!S.live) S.live = { songs: [], current: null, settings: { split: true, swap: false, jump: 'section', autoNext: false, seqVol: 1, guideVol: 1, click: true, lead: 1, countIn: 1, guideCues: true }, guideVoices: {} };
    return S.live;
  };
  const song = () => L().songs.find((s) => s.id === L().current) || L().songs[0] || null;
  const spBeat = (s) => 60 / (s.bpm || 120);
  const spBar = (s) => spBeat(s) * (s.sig || 4);
  const songLen = (s) => Math.max(1, ...s.tracks.map((t) => S.buffers[t.bufferId]?.buffer.duration || 0));
  const secStart = (s, sec) => (sec.bar - 1) * spBar(s);
  const sortedSections = (s) => s.sections.slice().sort((a, b) => a.bar - b.bar);
  function sectionAt(s, pos) {
    const xs = sortedSections(s); let idx = -1;
    xs.forEach((x, i) => { if (secStart(s, x) <= pos + 1e-6) idx = i; });
    return { idx, list: xs };
  }
  function sectionEnd(s, i, list) { return i + 1 < list.length ? secStart(s, list[i + 1]) : songLen(s); }

  /* ---------------- grafo de salida ---------------- */
  const seqBus = ctx.createGain(), guideBus = ctx.createGain(), liveOut = ctx.createGain();
  const seqMono = ctx.createGain(), guideMono = ctx.createGain(), merger = ctx.createChannelMerger(2);
  [seqMono, guideMono].forEach((g) => { g.channelCount = 1; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers'; });
  liveOut.connect(ctx.destination);
  const meterSeq = ctx.createAnalyser(), meterGuide = ctx.createAnalyser(); seqBus.connect(meterSeq); guideBus.connect(meterGuide);
  function routeOutputs() {
    const st = L().settings;
    [seqBus, guideBus, seqMono, guideMono, merger].forEach((n) => { try { n.disconnect(); } catch (e) { /* */ } });
    seqBus.connect(meterSeq); guideBus.connect(meterGuide);
    seqBus.gain.value = st.seqVol; guideBus.gain.value = st.guideVol;
    if (st.split) {
      seqBus.connect(seqMono); guideBus.connect(guideMono);
      const [gi, si] = st.swap ? [1, 0] : [0, 1];
      guideMono.connect(merger, 0, gi); seqMono.connect(merger, 0, si); merger.connect(liveOut);
    } else { seqBus.connect(liveOut); guideBus.connect(liveOut); }
  }

  /* ---------------- motor de reproducción ---------------- */
  const E = { playing: false, segs: [], srcs: [], queued: null, jumpAt: null, repeat: false, announced: new Set(), nextClick: 0, countEnd: 0, songId: null };
  function ctxToSong(t) { let seg = E.segs[0]; for (const s of E.segs) if (s.ctx <= t + 1e-6) seg = s; return seg ? t - seg.ctx + seg.pos : 0; }
  const position = () => (E.playing ? Math.max(0, ctxToSong(ctx.currentTime)) : (E.pausedAt || 0));
  function startSources(s, when, from) {
    const list = [];
    const anySolo = s.tracks.some((t) => t.solo);
    for (const t of s.tracks) {
      const b = S.buffers[t.bufferId]?.buffer; if (!b || from >= b.duration) continue;
      const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
      src.buffer = b; g.gain.value = t.mute || (anySolo && !t.solo) ? 0 : t.vol ?? 1; p.pan.value = t.pan || 0;
      src.connect(g); g.connect(p); p.connect(t.out === 'guide' ? guideBus : seqBus);
      src.start(when, from); list.push({ src, g, t });
    }
    return list;
  }
  function play(from) {
    const s = song(); if (!s) return toast('Agrega una canción al setlist');
    ctx.resume(); routeOutputs(); stopSources(E.srcs);
    const st = L().settings, now = ctx.currentTime + 0.08;
    const pos = from ?? E.pausedAt ?? 0;
    const count = st.click && st.countIn && pos === 0 ? st.countIn * spBar(s) : 0;
    const when = now + count;
    E.srcs = startSources(s, when, pos);
    E.segs = [{ ctx: when, pos }]; E.playing = true; E.songId = s.id; E.queued = null; E.jumpAt = null; E.announced.clear();
    E.countEnd = when; E.nextClick = now; E.countStart = now; E.countBeats = count ? Math.round(count / spBeat(s)) : 0;
    render();
  }
  function stopSources(list, at) { list.forEach((x) => { try { x.src.stop(at ?? 0); } catch (e) { /* */ } if (!at) x.g.disconnect(); }); }
  function stop() { if (!E.playing) { E.pausedAt = 0; render(); return; } E.pausedAt = position(); stopSources(E.srcs); E.srcs = []; E.playing = false; E.queued = null; E.jumpAt = null; render(); }
  function toggle() { if (E.playing) stop(); else play(); }
  function queueSection(i) {
    const s = song(); if (!s) return;
    const list = sortedSections(s); if (!list[i]) return;
    if (!E.playing) { E.pausedAt = secStart(s, list[i]); play(E.pausedAt); return; }
    E.queued = i; E.jumpAt = null; render();
  }
  function scheduleJump(s, boundaryCtx, targetPos) {
    stopSources(E.srcs, boundaryCtx);
    const old = E.srcs; setTimeout(() => old.forEach((x) => { try { x.g.disconnect(); } catch (e) { /* */ } }), Math.max(0, (boundaryCtx - ctx.currentTime) * 1000 + 300));
    E.srcs = startSources(s, boundaryCtx, targetPos);
    E.segs = E.segs.filter((x) => x.ctx < boundaryCtx).concat([{ ctx: boundaryCtx, pos: targetPos }]);
  }
  function nextBoundary(s) {
    const pos = position(), { idx, list } = sectionAt(s, pos), st = L().settings;
    const end = idx >= 0 ? sectionEnd(s, idx, list) : (list[0] ? secStart(s, list[0]) : songLen(s));
    let boundaryPos = end;
    if (E.queued != null && st.jump === 'bar') boundaryPos = Math.ceil((pos + 0.02) / spBar(s)) * spBar(s);
    if (E.queued != null && st.jump === 'now') boundaryPos = pos + 0.06;
    const target = E.queued != null ? list[E.queued] : E.repeat && idx >= 0 ? list[idx] : null;
    return { boundaryPos, boundaryCtx: ctx.currentTime + (boundaryPos - pos), target, idx, list, natural: list[idx + 1] || null };
  }
  function playGuideVoice(name, at) {
    const id = L().guideVoices?.[name] || L().guideVoices?.[(name || '').split(' ')[0]];
    if (id && S.buffers[id]) { const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = S.buffers[id].buffer; g.gain.value = 1; src.connect(g); g.connect(guideBus); src.start(Math.max(at, ctx.currentTime)); return; }
    // sin voz grabada: dos tonos (el segundo más agudo) como aviso
    [0, 0.14].forEach((dt, k) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = k ? 1320 : 880; const t = Math.max(at, ctx.currentTime) + dt; g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(g); g.connect(guideBus); o.start(t); o.stop(t + 0.14); });
  }
  function click(at, accent) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = accent ? 1600 : 1050; g.gain.setValueAtTime(accent ? 0.5 : 0.32, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.04); o.connect(g); g.connect(guideBus); o.start(at); o.stop(at + 0.05); }
  setInterval(() => {
    if (!E.playing) return;
    const s = L().songs.find((x) => x.id === E.songId); if (!s) return;
    const st = L().settings, now = ctx.currentTime, ahead = now + 0.15;
    // click (incluye la cuenta previa)
    if (st.click) {
      for (let g = 0; g < 16 && E.nextClick < ahead; g++) {
        const t = E.nextClick;
        if (t < E.countEnd - 1e-3) { const k = Math.round((t - E.countStart) / spBeat(s)); click(t, k % (s.sig || 4) === 0); E.nextClick += spBeat(s); continue; }
        const pos = ctxToSong(t), bi = Math.round(pos / spBeat(s));
        if (Math.abs(pos - bi * spBeat(s)) > 0.012) { E.nextClick = t + (Math.ceil(pos / spBeat(s)) * spBeat(s) - pos); continue; }
        if (t >= now - 0.01) click(t, bi % (s.sig || 4) === 0);
        E.nextClick += spBeat(s);
      }
    }
    if (now < E.countEnd) return;
    const nb = nextBoundary(s);
    // voz guía: anuncia lo que viene, «lead» compases antes
    if (st.guideCues) {
      const upcoming = nb.target || nb.natural;
      const key = `${upcoming?.id}@${Math.round(nb.boundaryCtx * 10)}`;
      const at = nb.boundaryCtx - st.lead * spBar(s);
      if (upcoming && !E.announced.has(key) && at <= ahead && at >= now - 0.3 && nb.boundaryCtx > now + 0.2) { E.announced.add(key); playGuideVoice(upcoming.name, at); }
    }
    // salto en cola / repetición
    if (nb.target && !E.jumpAt && nb.boundaryCtx <= ahead) {
      E.jumpAt = nb.boundaryCtx; const targetPos = secStart(s, nb.target);
      scheduleJump(s, nb.boundaryCtx, targetPos);
      const wasQueued = E.queued; E.queued = null;
      setTimeout(() => { E.jumpAt = null; if (wasQueued != null) render(); }, Math.max(0, (nb.boundaryCtx - now) * 1000 + 30));
    }
    // fin de la canción
    if (position() >= songLen(s) - 0.02 && !E.jumpAt) {
      stop(); E.pausedAt = 0;
      if (st.autoNext) { nextSong(); play(0); } else render();
    }
  }, 25);
  function nextSong(dir = 1) {
    const xs = L().songs; if (!xs.length) return;
    const i = xs.findIndex((s) => s.id === L().current);
    const n = xs[(i + dir + xs.length) % xs.length];
    const was = E.playing; if (was) stop();
    L().current = n.id; E.pausedAt = 0; render();
  }

  /* ---------------- canciones ---------------- */
  function addSong({ name, bpm = 100, sig = 4, key = '', tracks = [], sections = null }) {
    const s = { id: SN.nid('song'), name, bpm, sig, key, tracks: tracks.map((t) => ({ id: SN.nid('lt'), out: 'seq', vol: 1, mute: false, solo: false, pan: 0, ...t })), sections: sections || [{ id: SN.nid('sec'), name: 'Intro', bar: 1, color: colorFor('Intro') }] };
    SN.commit(); L().songs.push(s); L().current = s.id; render(); toast(`«${name}» agregada al setlist`);
    return s;
  }
  async function addFromFiles(files) {
    const ids = await SN.importFiles(files); if (!ids.length) return;
    const tracks = ids.map((id) => { const n = S.buffers[id].name; return { name: n, bufferId: id, out: /click|guia|guía|guide|cue|metr/i.test(n) ? 'guide' : 'seq' }; });
    let bpm = 100;
    try { const a = await SonoraDSP.analyze(S.buffers[tracks.find((t) => t.out === 'seq')?.bufferId || ids[0]].buffer); if (a.bpm) bpm = Math.round(a.bpm); } catch (e) { /* */ }
    addSong({ name: S.buffers[ids[0]].name.replace(/[-_ ]*(click|guia|mix|full|seq).*$/i, '') || 'Canción', bpm, tracks });
  }
  async function addFromArrangement() {
    toast('Renderizando el arreglo por categorías…');
    const tracks = [];
    for (const r of SN.ROLES) {
      if (!S.tracks.some((t) => (t.role || 'score') === r.id && t.clips.length)) continue;
      const buf = await SN.renderOffline(null, r.id); if (!buf) continue;
      tracks.push({ name: r.name.split(' · ')[0], bufferId: SN.addBuffer(`Live · ${r.name}`, buf, 'Live', true) });
    }
    if (!tracks.length) return toast('El arreglo está vacío');
    const sections = [];
    if (S.loop?.end > S.loop?.start) sections.push({ id: SN.nid('sec'), name: 'Escena', bar: Math.floor(S.loop.start / S.sig) + 1, color: colorFor('Escena') });
    addSong({ name: S.production?.title || 'Arreglo', bpm: S.bpm, sig: S.sig, tracks, sections: sections.length ? [{ id: SN.nid('sec'), name: 'Intro', bar: 1, color: colorFor('Intro') }, ...sections] : null });
  }
  function addSectionHere(name) {
    const s = song(); if (!s) return;
    const bar = Math.max(1, Math.round(position() / spBar(s)) + 1);
    SN.commit();
    const ex = s.sections.find((x) => x.bar === bar);
    if (ex) { ex.name = name; ex.color = colorFor(name); } else s.sections.push({ id: SN.nid('sec'), name, bar, color: colorFor(name) });
    s.sections.sort((a, b) => a.bar - b.bar); render();
  }

  /* ---------------- voces guía ---------------- */
  async function recordGuide(name, btn) {
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast('No se pudo acceder al micrófono'); }
    const rec = new MediaRecorder(stream), chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => { stream.getTracks().forEach((t) => t.stop()); try { const b = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer()); SN.commit(); L().guideVoices[name] = SN.addBuffer(`Guía · ${name}`, Engine.normalize(b, 0.9), 'Guía', true); render(); toast(`Voz guía «${name}» grabada`); } catch (err) { toast('No se pudo procesar la grabación'); } };
    rec.start(); btn.textContent = '■ 1.5 s'; btn.classList.add('on'); setTimeout(() => rec.stop(), 1500);
  }

  /* ---------------- interfaz ---------------- */
  const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  function panelSetlist() {
    const box = el('div', { class: 'setlist' });
    L().songs.forEach((s, i) => box.append(el('button', { class: 'song-item' + (song()?.id === s.id ? ' on' : ''), onclick: () => { if (E.playing && E.songId !== s.id) stop(); L().current = s.id; E.pausedAt = 0; render(); } },
      el('span', { class: 'mono' }, String(i + 1).padStart(2, '0')), el('div', {}, el('b', {}, s.name), el('small', {}, `${s.bpm} BPM${s.key ? ' · ' + s.key : ''} · ${s.sections.length} secciones`)))));
    if (!L().songs.length) box.append(el('div', { class: 'empty-small' }, 'El setlist está vacío. Agrega canciones con stems, desde Separar o desde el Arreglo.'));
    box.append(addSongMenu());
    return box;
  }
  /** Un solo desplegable para agregar canciones (antes eran tres botones). */
  function addSongMenu() {
    const files = el('input', { type: 'file', accept: 'audio/*,video/mp4', multiple: true, hidden: true, onchange: (e) => addFromFiles(e.target.files) });
    const s = el('select', { class: 'add-song' }, el('option', { value: '' }, '+ Agregar canción…'),
      el('option', { value: 'files' }, 'Desde archivos (una pista por archivo)'), el('option', { value: 'stems' }, 'Separar una canción (mp3/mp4)…'), el('option', { value: 'arr' }, 'Desde el Arreglo actual'));
    s.onchange = () => { const v = s.value; s.value = ''; if (v === 'files') files.click(); if (v === 'stems') SN.setView('stems'); if (v === 'arr') addFromArrangement(); };
    return el('div', { class: 'add-song-row' }, s, files);
  }
  let outRefresh = null;
  /** Salida, click y guía: se configura antes de la función, no ocupa la pantalla de escenario. */
  function openOutput() {
    document.querySelector('#live-out-modal')?.remove();
    const body = el('div', { class: 'modal-body' });
    const m = el('div', { class: 'modal', id: 'live-out-modal' }, el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Salida, click y guía'), el('button', { class: 'icon-btn', onclick: () => { outRefresh = null; m.remove(); } }, '✕')), body));
    m.addEventListener('click', (e) => { if (e.target === m) { outRefresh = null; m.remove(); } });
    outRefresh = () => { body.innerHTML = ''; body.append(panelOutput()); };
    outRefresh(); document.body.append(m);
  }
  function outSummary() {
    const st = L().settings;
    return [st.split ? 'Dividida L/R' : 'Estéreo', st.click ? 'Click' : null, st.guideCues ? 'Guía' : null].filter(Boolean).join(' · ');
  }
  // tonalidad de la canción: la usan los pads de tonalidad («seguir la canción»)
  function keySelect(s) {
    const ks = window.SonoraKeyPads?.KEYS || ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const sel = el('select', { class: 'song-key', title: 'Tonalidad de la canción (los pads de tonalidad la siguen)' }, el('option', { value: '' }, 'Tonalidad —'),
      ks.map((k) => el('option', { value: k, selected: s.key === k }, k)), ks.map((k) => el('option', { value: k + 'm', selected: s.key === k + 'm' }, k + 'm')));
    if (s.key && ![...sel.options].some((o) => o.value === s.key)) sel.append(el('option', { value: s.key, selected: true }, s.key));
    sel.onchange = () => { SN.commit(); s.key = sel.value; render(); };
    return sel;
  }
  function panelSong() {
    const s = song(); const box = el('div', { class: 'live-song' });
    if (!s) { box.append(el('div', { class: 'empty-small' }, 'Elige o agrega una canción.')); return box; }
    const pos = position(), { idx, list } = sectionAt(s, pos), st = L().settings;
    const name = el('input', { class: 'song-name', value: s.name }); name.addEventListener('keydown', (e) => e.stopPropagation()); name.onchange = () => { SN.commit(); s.name = name.value; };
    const bpm = el('input', { type: 'number', min: 40, max: 240, value: s.bpm, title: 'BPM de la canción (define compases, click y saltos)' }); bpm.onchange = () => { SN.commit(); s.bpm = +bpm.value; render(); };
    box.append(el('div', { class: 'live-top' },
      el('button', { class: 'go-btn live-play' + (E.playing ? ' on' : ''), onclick: toggle }, el('b', {}, E.playing ? '■' : '▶'), el('span', {}, 'Espacio')),
      el('div', { class: 'live-meta' }, name, el('div', { class: 'live-meta-row' }, el('label', {}, 'BPM ', bpm), keySelect(s), el('span', { class: 'mono live-time' }, `${fmt(pos)} / ${fmt(songLen(s))}`), el('span', { class: 'mono live-bar' }, `Compás ${Math.floor(pos / spBar(s)) + 1}`))),
      el('div', { class: 'live-modes' },
        el('div', { class: 'seg-btns' }, [['section', 'Al terminar sección'], ['bar', 'Próximo compás'], ['now', 'Inmediato']].map(([v, n]) => el('button', { class: st.jump === v ? 'on' : '', onclick: () => { st.jump = v; render(); } }, n))),
        el('div', { class: 'gen-actions' }, el('button', { class: 'btn' + (E.repeat ? ' on' : ''), title: 'Repite la sección actual hasta que elijas otra (R)', onclick: () => { E.repeat = !E.repeat; render(); } }, '⟲ Repetir sección'), el('button', { class: 'btn', onclick: () => nextSong(-1) }, '⏮'), el('button', { class: 'btn', onclick: () => nextSong(1) }, '⏭'), el('button', { class: 'btn' + (st.autoNext ? ' on' : ''), onclick: () => { st.autoNext = !st.autoNext; render(); } }, 'Auto‑siguiente')))));
    const secGrid = el('div', { class: 'sections' });
    list.forEach((x, i) => {
      const start = secStart(s, x), end = sectionEnd(s, i, list), pr = i === idx ? Math.min(1, (pos - start) / Math.max(0.01, end - start)) : 0;
      secGrid.append(el('button', { class: 'section-btn' + (i === idx && E.playing ? ' current' : '') + (E.queued === i ? ' queued' : '') + (i < idx ? ' done' : ''), style: `--sc:${x.color}`, onclick: () => queueSection(i), title: `Compás ${x.bar}` },
        el('span', { class: 'sn' }, i + 1 < 10 ? String(i + 1) : ''), el('b', {}, x.name), el('small', {}, `c. ${x.bar} · ${fmt(end - start)}`), el('i', { class: 'sp', style: `width:${pr * 100}%` })));
    });
    box.append(secGrid);
    const tl = el('canvas', { class: 'live-timeline' });
    tl.onclick = (e) => { const r = tl.getBoundingClientRect(), p = ((e.clientX - r.left) / r.width) * songLen(s); if (E.playing) play(p); else { E.pausedAt = p; render(); } };
    box.append(tl); requestAnimationFrame(() => drawTimeline(tl, s));
    const nameSel = el('select', {}, SECTION_NAMES.map((n) => el('option', {}, n)));
    box.append(el('div', { class: 'gen-actions wrap sec-tools' }, el('span', { class: 'mini' }, 'Secciones'), nameSel, el('button', { class: 'btn small', onclick: () => addSectionHere(nameSel.value) }, '+ Marcar aquí'),
      el('button', { class: 'btn small ghost', onclick: () => editSections(s) }, '✎ Editar secciones')));
    return box;
  }
  function drawTimeline(cv, s) {
    const d = devicePixelRatio || 1, r = cv.getBoundingClientRect(); cv.width = Math.max(10, r.width * d); cv.height = Math.max(10, r.height * d);
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, len = songLen(s), list = sortedSections(s);
    g.clearRect(0, 0, w, h);
    list.forEach((x, i) => { const a = secStart(s, x) / len * w, b = sectionEnd(s, i, list) / len * w; g.fillStyle = x.color + '55'; g.fillRect(a, 0, b - a - 1, h); g.fillStyle = x.color; g.fillRect(a, 0, 2 * d, h); g.font = `${10 * d}px Inter`; g.fillStyle = '#e6e9f2'; g.fillText(x.name, a + 5 * d, 13 * d); });
    const p = position() / len * w; g.fillStyle = '#fff'; g.fillRect(p, 0, 2 * d, h);
  }
  function editSections(s) {
    const m = el('div', { class: 'modal' }), body = el('div', { class: 'sec-edit' });
    const draw = () => {
      body.innerHTML = '';
      sortedSections(s).forEach((x) => {
        const n = el('input', { value: x.name, list: 'sec-names' }), b = el('input', { type: 'number', min: 1, value: x.bar });
        [n, b].forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
        n.onchange = () => { SN.commit(); x.name = n.value; x.color = colorFor(n.value); render(); };
        b.onchange = () => { SN.commit(); x.bar = Math.max(1, +b.value); render(); draw(); };
        body.append(el('div', { class: 'sec-row', style: `--sc:${x.color}` }, el('span', { class: 'dot' }), n, el('label', {}, 'Compás ', b), el('button', { class: 'icon-btn', onclick: () => { SN.commit(); s.sections = s.sections.filter((y) => y !== x); render(); draw(); } }, '✕')));
      });
      const every = el('input', { type: 'number', min: 1, value: 8, style: 'width:60px' });
      body.append(el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: () => { SN.commit(); const last = Math.max(...s.sections.map((x) => x.bar), 1); s.sections.push({ id: SN.nid('sec'), name: 'Verso', bar: last + 8, color: colorFor('Verso') }); render(); draw(); } }, '+ Sección'),
        el('span', { class: 'hint' }, 'o dividir cada'), every, el('span', { class: 'hint' }, 'compases'), el('button', { class: 'btn small', onclick: () => { SN.commit(); const n = Math.max(1, +every.value), bars = Math.ceil(songLen(s) / spBar(s)); s.sections = []; for (let b = 1, k = 0; b <= bars; b += n, k++) s.sections.push({ id: SN.nid('sec'), name: k ? `Parte ${k + 1}` : 'Intro', bar: b, color: k ? '#8b6cff' : colorFor('Intro') }); render(); draw(); } }, 'Aplicar')));
    };
    m.append(el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Secciones · ' + s.name), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')),
      el('datalist', { id: 'sec-names' }, SECTION_NAMES.map((n) => el('option', { value: n }))), body));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m); draw();
  }
  function panelTracks() {
    const s = song(); const box = el('div', { class: 'live-tracks' });
    if (!s) return box;
    s.tracks.forEach((t) => {
      const vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: t.vol ?? 1 }); vol.oninput = () => { t.vol = +vol.value; refreshGains(); }; vol.onchange = () => SN.commit();
      const out = el('select', {}, [['seq', 'Secuencia'], ['guide', 'Guía / click']].map(([v, n]) => el('option', { value: v, selected: t.out === v }, n)));
      out.onchange = () => { SN.commit(); t.out = out.value; if (E.playing) play(position()); else render(); };
      const btn = (k, l) => el('button', { class: `mbtn ${k === 'mute' ? 'm' : 's'}${t[k] ? ' on' : ''}`, onclick: () => { t[k] = !t[k]; refreshGains(); render(); } }, l);
      box.append(el('div', { class: 'lt-row' + (t.out === 'guide' ? ' guide' : '') }, el('b', {}, t.name), btn('mute', 'M'), btn('solo', 'S'), out, vol,
        el('button', { class: 'icon-btn ghost', title: 'Quitar pista', onclick: () => { SN.commit(); s.tracks = s.tracks.filter((x) => x !== t); render(); } }, '✕')));
    });
    const add = el('select', {}, el('option', { value: '' }, '+ Añadir pista de la biblioteca…'), Object.values(S.buffers).filter((b) => !b.hidden).map((b) => el('option', { value: b.id }, b.name)));
    add.onchange = () => { if (!add.value) return; SN.commit(); s.tracks.push({ id: SN.nid('lt'), name: S.buffers[add.value].name, bufferId: add.value, out: 'seq', vol: 1, pan: 0 }); render(); };
    box.append(add);
    return box;
  }
  function refreshGains() { const s = song(); if (!s) return; const anySolo = s.tracks.some((t) => t.solo); E.srcs.forEach((x) => x.g.gain.setTargetAtTime(x.t.mute || (anySolo && !x.t.solo) ? 0 : x.t.vol ?? 1, ctx.currentTime, 0.02)); }
  function panelOutput() {
    const st = L().settings, box = el('div', { class: 'live-out' });
    const tog = (k, label, hint) => el('label', { class: 'check', title: hint }, (() => { const i = el('input', { type: 'checkbox', checked: !!st[k] }); i.onchange = () => { st[k] = i.checked; routeOutputs(); render(); }; return i; })(), label);
    const lvl = (k, label) => { const i = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: st[k] }); i.oninput = () => { st[k] = +i.value; routeOutputs(); }; return el('label', { class: 'slider-row' }, el('span', {}, label), i); };
    box.append(
      el('div', { class: 'split-diagram' + (st.split ? ' on' : '') }, el('div', { class: 'ch' }, el('b', {}, st.split ? (st.swap ? 'L · Secuencia' : 'L · Guía') : 'L+R'), el('small', {}, st.split ? (st.swap ? 'al público (PA)' : 'a los in‑ear / monitores') : 'todo mezclado')), el('div', { class: 'ch' }, el('b', {}, st.split ? (st.swap ? 'R · Guía' : 'R · Secuencia') : 'estéreo'), el('small', {}, st.split ? (st.swap ? 'a los in‑ear / monitores' : 'al público (PA)') : ''))),
      tog('split', 'Salida dividida (guía y secuencia en lados separados)', 'Como los programas de playback: con un cable en Y mandas la guía a los monitores y la secuencia a la consola'),
      st.split ? tog('swap', 'Invertir lados (L ↔ R)') : null,
      lvl('seqVol', 'Secuencia'), lvl('guideVol', 'Guía'),
      tog('click', 'Click en la guía (con 1 compás de cuenta)'), tog('guideCues', 'Anunciar la siguiente sección'),
      el('label', { class: 'slider-row' }, el('span', {}, 'Anunciar'), (() => { const s = el('select', {}, [[0.5, '½ compás antes'], [1, '1 compás antes'], [2, '2 compases antes']].map(([v, n]) => el('option', { value: v, selected: st.lead === v }, n))); s.onchange = () => { st.lead = +s.value; }; return s; })()));
    const dev = el('select', {}, el('option', { value: '' }, 'Salida predeterminada del sistema'));
    if (ctx.setSinkId && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((ds) => ds.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default').forEach((d, i) => dev.append(el('option', { value: d.deviceId, selected: ctx.sinkId === d.deviceId }, d.label || `Salida ${i + 1}`))));
      dev.onchange = async () => { try { await ctx.setSinkId(dev.value); toast('Salida de audio cambiada'); } catch (e) { toast('No se pudo cambiar la salida: ' + e.message); } };
      box.append(el('label', { class: 'field' }, el('span', {}, 'Interfaz de audio (todo Sonora)'), dev), el('p', { class: 'hint' }, 'Si no ves los nombres, permite el micrófono una vez: el navegador solo los muestra después de dar permiso.'));
    }
    const gv = el('div', { class: 'guide-voices' }, el('div', { class: 'mini' }, 'Voces guía (se graban 1,5 s con tu voz)'));
    SECTION_NAMES.slice(0, 10).forEach((n) => {
      const has = L().guideVoices[n] && S.buffers[L().guideVoices[n]];
      const rb = el('button', { class: 'btn small', onclick: (e) => recordGuide(n, e.currentTarget) }, has ? '● Regrabar' : '● Grabar');
      gv.append(el('div', { class: 'gv-row' }, el('span', { class: 'dot', style: `--rc:${colorFor(n)}` }), el('b', {}, n), has ? el('button', { class: 'icon-btn', onclick: () => playGuideVoice(n, ctx.currentTime) }, '▶') : el('span', { class: 'dim' }, 'tonos'), rb));
    });
    box.append(gv);
    return box;
  }
  function render() {
    const box = $('#view-live'); if (!box || S.view !== 'live') return;
    const scroll = box.scrollTop;
    box.innerHTML = '';
    // como Playback: setlist a la izquierda, la canción y sus secciones al centro; los ajustes, aparte
    const panels = [
      { id: 'setlist', title: 'Setlist', body: panelSetlist, span: 1 },
      { id: 'song', title: 'Canción y secciones', body: panelSong, span: 2 },
      { id: 'tracks', title: 'Pistas de la canción', body: panelTracks, span: 2 },
      { id: 'keypads', title: 'Pads de tonalidad', body: () => window.SonoraKeyPads ? SonoraKeyPads.panel() : el('div'), span: 1 },
    ];
    box.append(el('div', { class: 'live-bar' },
      el('span', { class: 'dim' }, 'Salida: ', el('b', {}, outSummary())),
      el('button', { class: 'btn small', onclick: openOutput }, '🎧 Salida, click y guía'),
      el('button', { class: 'btn small ghost', onclick: () => window.SonoraMIDI?.openSettings() }, '🎹 MIDI')));
    box.append(window.SonoraLayout ? SonoraLayout.panelGrid('live2', panels) : el('div', {}, panels.map((p) => p.body())));
    outRefresh?.();
    box.scrollTop = scroll;
  }
  setInterval(() => {
    if (S.view !== 'live' || !E.playing) return;
    const s = song(); if (!s) return;
    const pos = position(), { idx, list } = sectionAt(s, pos);
    document.querySelectorAll('.section-btn').forEach((b, i) => {
      b.classList.toggle('current', i === idx); b.classList.toggle('done', i < idx); b.classList.toggle('queued', E.queued === i);
      const sp = b.querySelector('.sp'); if (sp) sp.style.width = i === idx ? Math.min(100, (pos - secStart(s, list[i])) / Math.max(0.01, sectionEnd(s, i, list) - secStart(s, list[i])) * 100) + '%' : '0';
    });
    const t = $('.live-time'); if (t) t.textContent = `${fmt(pos)} / ${fmt(songLen(s))}`;
    const b = $('.live-bar'); if (b) b.textContent = `Compás ${Math.floor(pos / spBar(s)) + 1}`;
    const tl = $('.live-timeline'); if (tl) drawTimeline(tl, s);
  }, 100);

  /* ---------------- acciones, teclado y estado remoto ---------------- */
  A.define('live-toggle', { name: 'Live: play / stop', group: 'Live', run: toggle });
  A.define('live-section', { name: 'Live: ir a sección…', group: 'Live', arg: { type: 'select', label: 'Sección', options: () => Array.from({ length: 12 }, (_, i) => [i, 'Sección ' + (i + 1)]) }, run: (i) => queueSection(+i) });
  A.define('live-next-section', { name: 'Live: siguiente sección', group: 'Live', run: () => { const s = song(); if (!s) return; const { idx } = sectionAt(s, position()); queueSection(Math.min(s.sections.length - 1, (E.queued ?? idx) + 1)); } });
  A.define('live-prev-section', { name: 'Live: sección anterior', group: 'Live', run: () => { const s = song(); if (!s) return; const { idx } = sectionAt(s, position()); queueSection(Math.max(0, (E.queued ?? idx) - 1)); } });
  A.define('live-repeat', { name: 'Live: repetir sección', group: 'Live', run: () => { E.repeat = !E.repeat; render(); } });
  A.define('live-next-song', { name: 'Live: siguiente canción', group: 'Live', run: () => nextSong(1) });
  A.define('live-prev-song', { name: 'Live: canción anterior', group: 'Live', run: () => nextSong(-1) });
  A.defineControl('live-seq', { name: 'Live · volumen secuencia', group: 'Live', set: (v) => { L().settings.seqVol = v * 1.5; routeOutputs(); } });
  A.defineControl('live-guide', { name: 'Live · volumen guía', group: 'Live', set: (v) => { L().settings.guideVol = v * 1.5; routeOutputs(); } });
  SN.Views.live = {
    render,
    onKey(e) {
      if (e.key === ' ') { e.preventDefault(); toggle(); return true; }
      if (/^[1-9]$/.test(e.key)) { queueSection(+e.key - 1); return true; }
      if (e.key === 'ArrowRight') { A.run('live-next-section'); return true; }
      if (e.key === 'ArrowLeft') { A.run('live-prev-section'); return true; }
      if (e.key.toLowerCase() === 'r') { A.run('live-repeat'); return true; }
      return false;
    },
  };
  function remoteState() {
    const s = song(); if (!s) return { song: null, songs: L().songs.map((x) => x.name) };
    const { idx, list } = sectionAt(s, position());
    return { song: s.name, songs: L().songs.map((x) => x.name), sections: list.map((x) => ({ name: x.name, color: x.color })), current: E.playing ? idx : -1, queued: E.queued, playing: E.playing, repeat: E.repeat };
  }
  window.SonoraLive = { song, buses: { seq: seqBus }, addSong, play, stop, toggle, queueSection, nextSong, remoteState, engine: E, routeOutputs, render, openOutput };
})();
