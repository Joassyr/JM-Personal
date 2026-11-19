'use strict';
/* =========================================================================
 * SONORA STUDIO — Visual (capas tipo VJ para la pantalla LED)
 *  Capas × columnas de clips: video, imagen, texto, audio y generadores
 *  animados. Opacidad, fusión, fundido entre clips, tono y desenfoque por
 *  capa. Columnas, negro, fundido, reactividad al audio y ventana de salida.
 * ========================================================================= */

/* Almacén local (IndexedDB) para medios y autoguardado */
const SonoraStore = (() => {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('sonora-studio', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', mode), s = t.objectStore('kv'), r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)).catch((e) => console.warn('almacén', e)),
    del: (k) => tx('readwrite', (s) => s.delete(k)).catch(() => {}),
    keys: () => tx('readonly', (s) => s.getAllKeys()).catch(() => []),
  };
})();

(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const A = SonoraActions;
  const COLS = 8;
  const BLENDS = [['source-over', 'Normal'], ['screen', 'Pantalla'], ['lighter', 'Sumar (luz)'], ['multiply', 'Multiplicar'], ['overlay', 'Superponer'], ['difference', 'Diferencia']];

  /* ---------------- estado ---------------- */
  const V = () => {
    if (!S.visual) {
      const layer = (name) => ({ id: SN.nid('vl'), name, opacity: 1, blend: 'source-over', fade: 1, hue: 0, blur: 0, bypass: false, clips: Array(COLS).fill(null), active: null });
      S.visual = { w: 1920, h: 1080, master: 1, layers: [layer('Fondo'), layer('Capa 2'), layer('Capa 3'), layer('Textos')], reactive: 0.5 };
      const L0 = S.visual.layers[0], L3 = S.visual.layers[3];
      L0.clips[0] = { type: 'gen', gen: 'night', name: 'Cielo nocturno' }; L0.clips[1] = { type: 'gen', gen: 'rays', name: 'Luz celestial' }; L0.clips[2] = { type: 'gen', gen: 'fire', name: 'Fuego' }; L0.clips[3] = { type: 'gen', gen: 'smoke', name: 'Niebla' };
      S.visual.layers[1].clips[0] = { type: 'gen', gen: 'stars', name: 'Estrellas' }; S.visual.layers[1].clips[1] = { type: 'gen', gen: 'particles', name: 'Partículas doradas' };
      L3.clips[0] = { type: 'text', name: 'Título', text: 'Se nos ha dado un niño', color: '#fff7e0', size: 0.09 };
      L3.clips[1] = { type: 'text', name: 'Isaías 9:6', text: 'Porque un niño nos es nacido,\nhijo nos es dado', color: '#ffffff', size: 0.06 };
    }
    return S.visual;
  };
  const RT = { layers: new Map(), master: 1, masterTarget: 1, blackout: false, lastCol: -1, level: 0 };
  const media = new Map(); // id → { type, name, url, el, blob }

  /* ---------------- medios ---------------- */
  async function addMedia(file) {
    const type = file.type.startsWith('video') ? 'video' : file.type.startsWith('image') ? 'image' : file.type.startsWith('audio') ? 'audio' : null;
    if (!type) { toast('Formato no compatible: ' + file.name); return null; }
    const id = SN.nid('m-');
    if (type === 'audio') { const ids = await SN.importFiles([file]); return ids[0] ? { type: 'audio', bufferId: ids[0], name: file.name.replace(/\.[^.]+$/, '') } : null; }
    await registerMedia(id, file, type, file.name.replace(/\.[^.]+$/, ''));
    SonoraStore.set('media:' + id, { blob: file, type, name: file.name });
    window.SonoraCollab?.uploadMedia?.(id, file, type);
    return { type, mediaId: id, name: file.name.replace(/\.[^.]+$/, '') };
  }
  async function registerMedia(id, blob, type, name) {
    const url = URL.createObjectURL(blob);
    let node;
    if (type === 'image') { node = new Image(); node.src = url; await node.decode().catch(() => {}); }
    else { node = document.createElement('video'); node.src = url; node.loop = true; node.muted = true; node.playsInline = true; node.preload = 'auto'; }
    media.set(id, { type, name, url, el: node, blob });
    return media.get(id);
  }
  async function ensureMedia(id) {
    if (!id || media.has(id)) return;
    const rec = await SonoraStore.get('media:' + id);
    if (rec?.blob) { await registerMedia(id, rec.blob, rec.type, rec.name); return; }
    const b = await window.SonoraCollab?.fetchMedia?.(id);
    if (b) { await registerMedia(id, b.blob, b.type, b.name); SonoraStore.set('media:' + id, b); }
  }

  /* ---------------- generadores ---------------- */
  const rnd = (seed) => { let s = seed || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const GENS = {
    night: { name: 'Cielo nocturno + estrella', init: (w, h) => { const r = rnd(7); return { stars: Array.from({ length: 260 }, () => [r() * w, r() * h * 0.85, r() * 1.6 + 0.3, r() * 6]) }; },
      draw(g, w, h, t, s, lv) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#02030a'); gr.addColorStop(0.7, '#0a1030'); gr.addColorStop(1, '#1b1a3a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (const [x, y, r, p] of s.stars) { g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 2 + p); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
        g.globalAlpha = 1; const sx = w * 0.72, sy = h * 0.2, R = h * (0.06 + 0.02 * Math.sin(t * 1.3) + lv * 0.05);
        const glow = g.createRadialGradient(sx, sy, 0, sx, sy, R * 4); glow.addColorStop(0, 'rgba(255,250,220,1)'); glow.addColorStop(0.15, 'rgba(255,230,160,.6)'); glow.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = glow; g.fillRect(sx - R * 4, sy - R * 4, R * 8, R * 8);
        g.strokeStyle = 'rgba(255,245,210,.8)'; g.lineWidth = 2; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4 + t * 0.05; g.beginPath(); g.moveTo(sx - Math.cos(a) * R * 3, sy - Math.sin(a) * R * 3); g.lineTo(sx + Math.cos(a) * R * 3, sy + Math.sin(a) * R * 3); g.stroke(); } } },
    stars: { name: 'Estrellas', init: (w, h) => { const r = rnd(3); return { s: Array.from({ length: 400 }, () => [r() * w, r() * h, r() * 2 + 0.2, r() * 9, r() * 0.3 + 0.05]) }; },
      draw(g, w, h, t, st, lv) { g.clearRect(0, 0, w, h); for (const [x, y, r, p, sp] of st.s) { const yy = (y + t * sp * 20) % h; g.globalAlpha = Math.max(0, 0.3 + 0.7 * Math.sin(t * 3 * sp * 5 + p)) * (0.6 + lv); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, yy, r, 0, 7); g.fill(); } g.globalAlpha = 1; } },
    rays: { name: 'Luz celestial', draw(g, w, h, t, s, lv) { g.fillStyle = '#05060c'; g.fillRect(0, 0, w, h); const cx = w / 2, cy = -h * 0.15;
      for (let i = 0; i < 18; i++) { const a = Math.PI / 2 + (i - 9) * 0.09 + Math.sin(t * 0.3 + i) * 0.02, len = h * 1.6, wd = 0.03 + 0.02 * Math.sin(t * 0.7 + i * 1.7);
        const gr = g.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len); gr.addColorStop(0, `rgba(255,245,210,${0.35 + lv * 0.4})`); gr.addColorStop(1, 'rgba(255,230,170,0)'); g.fillStyle = gr;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a - wd) * len, cy + Math.sin(a - wd) * len); g.lineTo(cx + Math.cos(a + wd) * len, cy + Math.sin(a + wd) * len); g.fill(); }
      const halo = g.createRadialGradient(cx, 0, 0, cx, 0, h * 0.6); halo.addColorStop(0, 'rgba(255,255,240,.7)'); halo.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = halo; g.fillRect(0, 0, w, h); } },
    particles: { name: 'Partículas doradas', init: (w, h) => { const r = rnd(11); return { p: Array.from({ length: 220 }, () => [r() * w, r() * h, r() * 3 + 1, r() * 6, r() * 0.6 + 0.2]) }; },
      draw(g, w, h, t, st, lv) { g.clearRect(0, 0, w, h); for (const q of st.p) { const x = (q[0] + Math.sin(t * 0.4 + q[3]) * 40) % w, y = (q[1] - t * 30 * q[4] % h + h) % h; const gr = g.createRadialGradient(x, y, 0, x, y, q[2] * 4); gr.addColorStop(0, `rgba(255,215,120,${0.9})`); gr.addColorStop(1, 'rgba(255,190,80,0)'); g.fillStyle = gr; g.globalAlpha = 0.5 + 0.5 * Math.sin(t + q[3]) * (0.5 + lv); g.fillRect(x - q[2] * 4, y - q[2] * 4, q[2] * 8, q[2] * 8); } g.globalAlpha = 1; } },
    smoke: { name: 'Niebla', init: (w, h) => { const r = rnd(5); return { b: Array.from({ length: 14 }, () => [r() * w, h * (0.5 + r() * 0.5), (0.3 + r() * 0.4) * h, r() * 6, r() * 0.5 + 0.2]) }; },
      draw(g, w, h, t, st) { g.clearRect(0, 0, w, h); for (const [x, y, r, p, sp] of st.b) { const xx = (x + t * 20 * sp) % (w + r) - r / 2; const gr = g.createRadialGradient(xx, y, 0, xx, y, r); gr.addColorStop(0, 'rgba(180,190,210,.22)'); gr.addColorStop(1, 'rgba(180,190,210,0)'); g.fillStyle = gr; g.fillRect(xx - r, y - r, 2 * r, 2 * r); void p; } } },
    fire: { name: 'Fuego', init: (w, h) => { const r = rnd(9); return { e: Array.from({ length: 160 }, () => [r() * w, r(), r() * 6]) }; },
      draw(g, w, h, t, st, lv) { const gr = g.createLinearGradient(0, h, 0, h * 0.3); gr.addColorStop(0, `rgba(255,120,20,${0.8 + 0.2 * Math.sin(t * 9)})`); gr.addColorStop(0.4, 'rgba(200,40,10,.45)'); gr.addColorStop(1, 'rgba(20,5,0,0)'); g.fillStyle = '#050100'; g.fillRect(0, 0, w, h); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (const q of st.e) { const life = (t * (0.3 + q[1] * 0.5) + q[1]) % 1, x = q[0] + Math.sin(t * 2 + q[2]) * 20, y = h - life * h * (0.6 + lv * 0.4); g.globalAlpha = 1 - life; g.fillStyle = life < 0.3 ? '#ffd27a' : '#ff6a1a'; g.beginPath(); g.arc(x, y, 2 + 3 * (1 - life), 0, 7); g.fill(); } g.globalAlpha = 1; } },
    gradient: { name: 'Degradado vivo', draw(g, w, h, t, s, lv, c) { const a = (c.hueA ?? 260) + t * 6, b = a + 60 + lv * 60; const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, `hsl(${a},70%,${18 + lv * 20}%)`); gr.addColorStop(1, `hsl(${b},70%,10%)`); g.fillStyle = gr; g.fillRect(0, 0, w, h); } },
    pulse: { name: 'Pulso al audio', draw(g, w, h, t, s, lv) { g.clearRect(0, 0, w, h); const r = h * (0.1 + lv * 0.6); const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r); gr.addColorStop(0, 'rgba(167,139,250,.9)'); gr.addColorStop(1, 'rgba(167,139,250,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } },
    solid: { name: 'Color sólido', draw(g, w, h, t, s, lv, c) { g.fillStyle = c.color || '#000'; g.fillRect(0, 0, w, h); } },
    darkness: { name: 'Tinieblas', init: (w, h) => { const r = rnd(13); return { b: Array.from({ length: 10 }, () => [r() * w, r() * h, (0.3 + r() * 0.5) * h, r() * 6]) }; },
      draw(g, w, h, t, st, lv) { g.fillStyle = '#050003'; g.fillRect(0, 0, w, h); for (const [x, y, r, p] of st.b) { const xx = x + Math.sin(t * 0.2 + p) * 80, yy = y + Math.cos(t * 0.17 + p) * 60; const gr = g.createRadialGradient(xx, yy, 0, xx, yy, r); gr.addColorStop(0, `rgba(120,10,25,${0.25 + lv * 0.3})`); gr.addColorStop(1, 'rgba(60,0,10,0)'); g.fillStyle = gr; g.fillRect(xx - r, yy - r, 2 * r, 2 * r); } } },
  };

  /* ---------------- compositor ---------------- */
  const comp = document.createElement('canvas'), cg = comp.getContext('2d');
  function resize() { const v = V(); if (comp.width !== v.w || comp.height !== v.h) { comp.width = v.w; comp.height = v.h; RT.layers.forEach((r) => { r.cv.width = v.w; r.cv.height = v.h; r.state = {}; }); } }
  function rt(layer) {
    if (!RT.layers.has(layer.id)) { const cv = document.createElement('canvas'); cv.width = comp.width; cv.height = comp.height; RT.layers.set(layer.id, { cv, g: cv.getContext('2d'), cur: null, prev: null, state: {}, audio: null }); }
    return RT.layers.get(layer.id);
  }
  function clipKey(c) { return c ? JSON.stringify(c) : ''; }
  function triggerClip(li, ci) {
    const v = V(), layer = v.layers[li]; if (!layer) return;
    const r = rt(layer), clip = ci == null ? null : layer.clips[ci];
    const now = performance.now() / 1000;
    if (r.cur) { r.prev = { ...r.cur, outStart: now }; stopClipMedia(r.prev, layer.fade); }
    layer.active = clip ? ci : null;
    r.cur = clip ? { clip, ci, start: now, key: clipKey(clip) } : null;
    if (clip) startClipMedia(r.cur, layer);
    if (S.view === 'visual') markActive();
  }
  function startClipMedia(cur, layer) {
    const c = cur.clip;
    if (c.type === 'video') { ensureMedia(c.mediaId).then(() => { const m = media.get(c.mediaId); if (!m) return; const vEl = m.el; vEl.currentTime = 0; vEl.playbackRate = c.speed || 1; vEl.muted = !c.audio; if (c.audio) attachVideoAudio(m, layer); vEl.play().catch(() => {}); }); }
    if (c.type === 'audio' && S.buffers[c.bufferId]) {
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = S.buffers[c.bufferId].buffer; s.loop = c.loop !== false;
      g.gain.value = 0; g.gain.setTargetAtTime(layer.opacity * RT.master, ctx.currentTime, Math.max(0.01, layer.fade / 4));
      s.connect(g); g.connect(SN.buses[c.role || 'amb'].input); s.start(); cur.audio = { s, g };
    }
  }
  function stopClipMedia(prev, fade) {
    const c = prev.clip;
    if (c.type === 'video') { const m = media.get(c.mediaId); if (m) setTimeout(() => { const still = [...RT.layers.values()].some((r) => r.cur?.clip?.mediaId === c.mediaId); if (!still) m.el.pause(); }, fade * 1000 + 100); }
    if (prev.audio) { prev.audio.g.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fade / 4)); try { prev.audio.s.stop(ctx.currentTime + fade + 0.2); } catch (e) { /* */ } }
  }
  function attachVideoAudio(m, layer) { if (m.audioNode) return; try { m.audioNode = ctx.createMediaElementSource(m.el); m.gain = ctx.createGain(); m.audioNode.connect(m.gain); m.gain.connect(SN.buses.sfx.input); } catch (e) { /* ya conectado */ } void layer; }
  function triggerColumn(ci) { V().layers.forEach((l, li) => triggerClip(li, l.clips[ci] ? ci : null)); RT.lastCol = ci; }
  function drawSource(g, clip, w, h, t, r, slot) {
    if (clip.type === 'gen') {
      const gen = GENS[clip.gen]; if (!gen) return;
      const key = slot + clip.gen;
      if (!r.state[key]) r.state[key] = gen.init ? gen.init(w, h) : {};
      gen.draw(g, w, h, t * (clip.speed || 1), r.state[key], RT.level * V().reactive * 2, clip);
    } else if (clip.type === 'image' || clip.type === 'video') {
      const m = media.get(clip.mediaId); if (!m) { ensureMedia(clip.mediaId); return; }
      const src = m.el, sw = src.videoWidth || src.naturalWidth, sh = src.videoHeight || src.naturalHeight; if (!sw) return;
      const sc = (clip.fit === 'contain' ? Math.min : Math.max)(w / sw, h / sh);
      g.drawImage(src, (w - sw * sc) / 2, (h - sh * sc) / 2, sw * sc, sh * sc);
    } else if (clip.type === 'text') {
      const fs = Math.round(h * (clip.size || 0.07)); g.font = `600 ${fs}px Georgia, 'Times New Roman', serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = clip.color || '#fff'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = fs * 0.4;
      const lines = String(clip.text || '').split('\n'); lines.forEach((ln, i) => g.fillText(ln, w / 2, h * (clip.y ?? 0.5) + (i - (lines.length - 1) / 2) * fs * 1.25));
      g.shadowBlur = 0;
    }
  }
  const lvBuf = new Float32Array(1024);
  function frame() {
    requestAnimationFrame(frame);
    const v = V(); resize();
    SN.master.analyser.getFloatTimeDomainData(lvBuf); let s = 0; for (let i = 0; i < lvBuf.length; i++) s += lvBuf[i] * lvBuf[i];
    RT.level = RT.level * 0.85 + Math.min(1, Math.sqrt(s / lvBuf.length) * 4) * 0.15;
    RT.master += ((RT.blackout ? 0 : v.master) - RT.master) * (RT.fadeSpeed || 0.25);
    const w = comp.width, h = comp.height, t = performance.now() / 1000;
    cg.globalCompositeOperation = 'source-over'; cg.globalAlpha = 1; cg.filter = 'none'; cg.fillStyle = '#000'; cg.fillRect(0, 0, w, h);
    for (const layer of v.layers) {
      const r = rt(layer);
      if (r.cur && r.cur.key !== clipKey(layer.clips[r.cur.ci])) { if (layer.clips[r.cur.ci]) { r.cur.clip = layer.clips[r.cur.ci]; r.cur.key = clipKey(r.cur.clip); } else r.cur = null; }
      if (layer.bypass || (!r.cur && !r.prev)) continue;
      r.g.clearRect(0, 0, w, h);
      const items = [];
      if (r.prev) { const k = 1 - (t - r.prev.outStart) / Math.max(0.01, layer.fade); if (k <= 0) r.prev = null; else items.push([r.prev, k, 'p']); }
      if (r.cur) items.push([r.cur, Math.min(1, (t - r.cur.start) / Math.max(0.01, layer.fade)), 'c']);
      for (const [it, k, slot] of items) { r.g.globalAlpha = k; drawSource(r.g, it.clip, w, h, t - it.start, r, slot); r.g.globalAlpha = 1; }
      if (r.cur?.audio) r.cur.audio.g.gain.setTargetAtTime(layer.opacity * RT.master, ctx.currentTime, 0.05);
      cg.globalAlpha = Math.max(0, Math.min(1, layer.opacity)) * RT.master;
      cg.globalCompositeOperation = layer.blend || 'source-over';
      cg.filter = layer.hue || layer.blur ? `hue-rotate(${layer.hue || 0}deg) blur(${layer.blur || 0}px)` : 'none';
      cg.drawImage(r.cv, 0, 0);
    }
    cg.globalAlpha = 1; cg.globalCompositeOperation = 'source-over'; cg.filter = 'none';
    document.querySelectorAll('canvas.vis-preview').forEach((p) => { const pg = p.getContext('2d'); if (p.width !== p.clientWidth * (devicePixelRatio || 1)) { p.width = Math.max(10, p.clientWidth * (devicePixelRatio || 1)); p.height = p.width * h / w; } pg.drawImage(comp, 0, 0, p.width, p.height); });
    if (out.win && !out.win.closed && out.cv) { const og = out.cv.getContext('2d'); if (out.cv.width !== w) { out.cv.width = w; out.cv.height = h; } og.drawImage(comp, 0, 0); }
  }
  requestAnimationFrame(frame);

  /* ---------------- ventana de salida ---------------- */
  const out = { win: null, cv: null };
  async function openOutput() {
    let feat = 'popup,width=960,height=540';
    try { if (window.getScreenDetails) { const sd = await window.getScreenDetails(); const other = sd.screens.find((x) => x !== sd.currentScreen); if (other) feat = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`; } } catch (e) { /* sin permiso */ }
    const w = window.open('', 'sonora-salida', feat);
    if (!w) return toast('El navegador bloqueó la ventana: permite ventanas emergentes para Sonora');
    w.document.title = 'Sonora · Salida de video';
    w.document.body.innerHTML = '';
    const st = w.document.createElement('style'); st.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden;cursor:none}canvas{width:100vw;height:100vh;object-fit:contain;display:block}#fs{position:fixed;inset:auto 16px 16px auto;font:14px system-ui;padding:10px 16px;border-radius:8px;border:0;background:#8b6cff;color:#fff;cursor:pointer}';
    w.document.head.append(st);
    const cv = w.document.createElement('canvas'); w.document.body.append(cv);
    const b = w.document.createElement('button'); b.id = 'fs'; b.textContent = 'Pantalla completa (doble clic)'; w.document.body.append(b);
    const fs = () => { w.document.documentElement.requestFullscreen?.().catch(() => {}); b.remove(); };
    b.onclick = fs; cv.ondblclick = fs;
    out.win = w; out.cv = cv;
    toast('Salida abierta: arrástrala a la pantalla LED y pulsa «Pantalla completa»');
  }

  /* ---------------- interfaz ---------------- */
  let sel = null; // { li, ci }
  function markActive() {
    document.querySelectorAll('.vclip').forEach((n) => { const l = V().layers[+n.dataset.li]; n.classList.toggle('active', l?.active === +n.dataset.ci); });
    document.querySelectorAll('.vcol').forEach((n) => n.classList.toggle('active', RT.lastCol === +n.dataset.ci));
    document.querySelectorAll('.vis-black').forEach((n) => n.classList.toggle('on', RT.blackout));
  }
  function clipLabel(c) { return c.type === 'gen' ? (GENS[c.gen]?.name || c.gen) : c.name || c.type; }
  const ICON = { gen: '✦', image: '▣', video: '▶', text: 'T', audio: '♪' };
  function gridPanel() {
    const v = V(), box = el('div', { class: 'vgrid', style: `--cols:${COLS}` });
    box.append(el('div', { class: 'vcorner' }, 'Capas'));
    for (let ci = 0; ci < COLS; ci++) box.append(el('button', { class: 'vcol' + (RT.lastCol === ci ? ' active' : ''), 'data-ci': ci, onclick: () => triggerColumn(ci) }, `▼ ${ci + 1}`));
    v.layers.map((l, li) => [l, li]).reverse().forEach(([layer, li]) => {
      const op = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: layer.opacity, title: 'Opacidad (en clips de audio: volumen)' }); op.oninput = () => { layer.opacity = +op.value; };
      const bl = el('select', { title: 'Fusión' }, BLENDS.map(([k, n]) => el('option', { value: k, selected: layer.blend === k }, n))); bl.onchange = () => { SN.commit(); layer.blend = bl.value; };
      const nm = el('input', { class: 'vl-name', value: layer.name }); nm.addEventListener('keydown', (e) => e.stopPropagation()); nm.onchange = () => { SN.commit(); layer.name = nm.value; };
      box.append(el('div', { class: 'vlayer' + (layer.bypass ? ' bypass' : '') }, el('div', { class: 'vl-top' }, nm,
        el('button', { class: 'icon-btn ghost', title: layer.bypass ? 'Activar capa' : 'Ocultar capa', onclick: () => { layer.bypass = !layer.bypass; render(); } }, layer.bypass ? '○' : '●'),
        el('button', { class: 'icon-btn ghost', title: 'Detener la capa', onclick: () => triggerClip(li, null) }, '■')), op, bl));
      for (let ci = 0; ci < COLS; ci++) {
        const c = layer.clips[ci];
        const cell = el('div', { class: 'vclip' + (c ? ' full' : '') + (layer.active === ci ? ' active' : '') + (sel?.li === li && sel?.ci === ci ? ' sel' : ''), 'data-li': li, 'data-ci': ci, title: c ? clipLabel(c) : 'Arrastra un generador, imagen, video o audio' },
          c ? [c.type === 'image' && media.get(c.mediaId) ? el('img', { src: media.get(c.mediaId).url, alt: '' }) : el('span', { class: 'vico' }, ICON[c.type]), el('small', {}, clipLabel(c))] : null);
        cell.onclick = () => { if (c) { triggerClip(li, layer.active === ci ? null : ci); } sel = { li, ci }; renderInspectorOnly(); markSel(); };
        cell.oncontextmenu = (e) => { e.preventDefault(); if (!c) return; SN.commit(); layer.clips[ci] = null; if (layer.active === ci) triggerClip(li, null); render(); };
        cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('dragover'); });
        cell.addEventListener('dragleave', () => cell.classList.remove('dragover'));
        cell.addEventListener('drop', async (e) => {
          e.preventDefault(); cell.classList.remove('dragover');
          const gen = e.dataTransfer.getData('application/x-sonora-gen'), bid = e.dataTransfer.getData('application/x-sonora-buffer');
          let clip = null;
          if (gen) clip = gen === 'text' ? { type: 'text', name: 'Texto', text: 'Escribe aquí', color: '#ffffff', size: 0.07 } : { type: 'gen', gen, name: GENS[gen].name };
          else if (bid) clip = { type: 'audio', bufferId: bid, name: S.buffers[bid]?.name || 'Audio', loop: true, role: 'amb' };
          else if (e.dataTransfer.files?.length) clip = await addMedia(e.dataTransfer.files[0]);
          if (clip) { SN.commit(); layer.clips[ci] = clip; sel = { li, ci }; render(); }
        });
        box.append(cell);
      }
    });
    return box;
  }
  function markSel() { document.querySelectorAll('.vclip').forEach((n) => n.classList.toggle('sel', sel && +n.dataset.li === sel.li && +n.dataset.ci === sel.ci)); }
  function sourcesPanel() {
    const box = el('div', { class: 'vsources' });
    box.append(el('div', { class: 'mini' }, 'Generadores (arrástralos a una celda)'));
    const gens = el('div', { class: 'chips wrap' });
    [...Object.entries(GENS), ['text', { name: 'Texto' }]].forEach(([id, g]) => { const c = el('span', { class: 'gen-chip', draggable: 'true' }, ICON[id === 'text' ? 'text' : 'gen'] + ' ' + g.name); c.addEventListener('dragstart', (e) => e.dataTransfer.setData('application/x-sonora-gen', id)); gens.append(c); });
    const file = el('input', { type: 'file', accept: 'image/*,video/*,audio/*', multiple: true, hidden: true, onchange: async (e) => {
      for (const f of e.target.files) { const clip = await addMedia(f); if (!clip) continue; const L = V().layers; let placed = false; for (let li = 0; li < L.length && !placed; li++) for (let ci = 0; ci < COLS && !placed; ci++) if (!L[li].clips[ci]) { SN.commit(); L[li].clips[ci] = clip; placed = true; } }
      render();
    } });
    box.append(gens, el('div', { class: 'mini' }, 'Medios'), el('label', { class: 'btn small' }, '+ Importar imágenes, videos o audio', file),
      el('p', { class: 'hint' }, 'También puedes arrastrar archivos o sonidos de la biblioteca directo a una celda. Los clips de audio usan la opacidad de su capa como volumen.'));
    return box;
  }
  function inspector() {
    const box = el('div', { class: 'vinspector' });
    const layer = sel && V().layers[sel.li], c = layer?.clips[sel.ci];
    if (!layer) { box.append(el('p', { class: 'hint' }, 'Selecciona una capa o celda para editarla.')); return box; }
    const num = (label, obj, k, min, max, step) => { const i = el('input', { type: 'range', min, max, step, value: obj[k] ?? 0 }); i.oninput = () => { obj[k] = +i.value; }; i.onchange = () => SN.commit(); return el('label', { class: 'slider-row' }, el('span', {}, label), i); };
    box.append(el('div', { class: 'mini' }, `Capa: ${layer.name}`), num('Fundido entre clips (s)', layer, 'fade', 0, 6, 0.1), num('Tono', layer, 'hue', 0, 360, 1), num('Desenfoque', layer, 'blur', 0, 20, 0.5));
    if (c) {
      box.append(el('div', { class: 'mini' }, `Clip: ${clipLabel(c)}`));
      if (c.type === 'text') { const ta = el('textarea', { rows: 3 }, c.text || ''); ta.addEventListener('keydown', (e) => e.stopPropagation()); ta.oninput = () => { c.text = ta.value; }; ta.onchange = () => SN.commit(); const col = el('input', { type: 'color', value: c.color || '#ffffff' }); col.oninput = () => { c.color = col.value; }; box.append(ta, el('label', { class: 'slider-row' }, el('span', {}, 'Color'), col), num('Tamaño', c, 'size', 0.02, 0.2, 0.005), num('Altura', c, 'y', 0.1, 0.9, 0.01)); }
      if (c.type === 'gen') box.append(num('Velocidad', c, 'speed', 0.1, 4, 0.05), c.gen === 'solid' ? (() => { const col = el('input', { type: 'color', value: c.color || '#000000' }); col.oninput = () => { c.color = col.value; }; return el('label', { class: 'slider-row' }, el('span', {}, 'Color'), col); })() : null);
      if (c.type === 'video') { box.append(num('Velocidad', c, 'speed', 0.25, 2, 0.05)); const a = el('input', { type: 'checkbox', checked: !!c.audio }); a.onchange = () => { SN.commit(); c.audio = a.checked; }; box.append(el('label', { class: 'check' }, a, 'Reproducir el audio del video')); }
      if (c.type === 'image' || c.type === 'video') { const f = el('select', {}, [['cover', 'Llenar pantalla'], ['contain', 'Ajustar sin recortar']].map(([k, n]) => el('option', { value: k, selected: (c.fit || 'cover') === k }, n))); f.onchange = () => { SN.commit(); c.fit = f.value; }; box.append(el('label', { class: 'field' }, el('span', {}, 'Encuadre'), f)); }
      if (c.type === 'audio') { const r = el('select', {}, SN.ROLES.map((x) => el('option', { value: x.id, selected: (c.role || 'amb') === x.id }, x.name))); r.onchange = () => { SN.commit(); c.role = r.value; }; box.append(el('label', { class: 'field' }, el('span', {}, 'Sale por el bus'), r)); }
    }
    return box;
  }
  function renderInspectorOnly() { const i = $('#view-visual .vinspector'); if (i) i.replaceWith(inspector()); }
  function outputPanel() {
    const v = V();
    const m = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: v.master }); m.oninput = () => { v.master = +m.value; };
    const re = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: v.reactive }); re.oninput = () => { v.reactive = +re.value; };
    const res = el('select', {}, [['1920x1080', 'Full HD 1920×1080'], ['1280x720', 'HD 1280×720'], ['3840x2160', '4K 3840×2160'], ['1080x1920', 'Vertical 1080×1920'], ['2560x1080', 'Panorámica 2560×1080']].map(([k, n]) => el('option', { value: k, selected: `${v.w}x${v.h}` === k }, n)));
    res.onchange = () => { SN.commit(); const [w, h] = res.value.split('x').map(Number); v.w = w; v.h = h; };
    return el('div', { class: 'vout' }, el('canvas', { class: 'vis-preview' }),
      el('div', { class: 'gen-actions wrap' },
        el('button', { class: 'btn primary', onclick: openOutput }, '⧉ Abrir salida (pantalla LED)'),
        el('button', { class: 'btn vis-black' + (RT.blackout ? ' on' : ''), onclick: () => { blackout(); } }, '■ Negro'),
        el('button', { class: 'btn', onclick: () => fadeMaster() }, 'Fundir')),
      el('label', { class: 'slider-row' }, el('span', {}, 'Máster'), m), el('label', { class: 'slider-row' }, el('span', {}, 'Reacción al audio'), re), el('label', { class: 'field' }, el('span', {}, 'Resolución'), res));
  }
  function blackout(force) { RT.blackout = force ?? !RT.blackout; RT.fadeSpeed = 0.35; markActive(); }
  function fadeMaster() { RT.blackout = !RT.blackout; RT.fadeSpeed = 0.03; markActive(); }
  function render() {
    const box = $('#view-visual'); if (!box || S.view !== 'visual') return;
    box.innerHTML = '';
    V().layers.forEach((l) => l.clips.forEach((c) => c?.mediaId && ensureMedia(c.mediaId)));
    const panels = [
      { id: 'preview', title: 'Salida', body: outputPanel, span: 1 },
      { id: 'grid', title: 'Capas y clips', body: gridPanel, span: 2 },
      { id: 'sources', title: 'Fuentes', body: sourcesPanel, span: 1 },
      { id: 'inspector', title: 'Inspector', body: inspector, span: 1 },
      { id: 'pads', title: 'Pads', body: () => SonoraPads.panel(), span: 1 },
    ];
    box.append(window.SonoraLayout ? SonoraLayout.panelGrid('visual', panels) : el('div', {}, panels.map((p) => p.body())));
  }
  function miniPanel() {
    return el('div', { class: 'vmini' }, el('canvas', { class: 'vis-preview' }),
      el('div', { class: 'vmini-cols' }, Array.from({ length: COLS }, (_, ci) => el('button', { class: 'vcol' + (RT.lastCol === ci ? ' active' : ''), 'data-ci': ci, onclick: () => triggerColumn(ci) }, ci + 1))),
      el('div', { class: 'gen-actions' }, el('button', { class: 'btn small vis-black' + (RT.blackout ? ' on' : ''), onclick: () => blackout() }, '■ Negro'), el('button', { class: 'btn small', onclick: openOutput }, '⧉ Salida'), el('button', { class: 'btn small ghost', onclick: () => SN.setView('visual') }, 'Abrir Visual')));
  }

  A.define('visual-column', { name: 'Visual: lanzar columna…', group: 'Visual', arg: { type: 'select', label: 'Columna', options: () => Array.from({ length: COLS }, (_, i) => [i, 'Columna ' + (i + 1)]) }, run: (i) => triggerColumn(+i) });
  A.define('visual-next-column', { name: 'Visual: siguiente columna', group: 'Visual', run: () => triggerColumn((RT.lastCol + 1) % COLS) });
  A.define('visual-blackout', { name: 'Visual: negro (on/off)', group: 'Visual', run: () => blackout() });
  A.define('visual-fade', { name: 'Visual: fundir a negro / volver', group: 'Visual', run: fadeMaster });
  A.defineControl('visual-master', { name: 'Visual · máster', group: 'Visual', set: (v) => { V().master = v; } });
  [0, 1, 2, 3].forEach((i) => A.defineControl('visual-layer-' + i, { name: `Visual · opacidad capa ${i + 1}`, group: 'Visual', set: (v) => { const l = V().layers[i]; if (l) l.opacity = v; } }));
  SN.Views.visual = { render };
  window.SonoraVisual = { triggerColumn, triggerClip, blackout, openOutput, miniPanel, remoteState: () => ({ columns: COLS, active: RT.lastCol, blackout: RT.blackout }), media, registerMedia, ensureMedia };
})();

window.SonoraStore = SonoraStore;
