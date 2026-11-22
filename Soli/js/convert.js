'use strict';
/* =========================================================================
 * SOLI — Convertir MP3 → WAV (archivos sueltos o carpetas enteras)
 *  - Todo ocurre en tu computador: no sube nada a internet ni al servidor.
 *  - Conserva la frecuencia de muestreo original de cada MP3 (o la que elijas)
 *    y escribe WAV de 16 bits (con dither), 24 bits o 32 bits flotante.
 *  - Carpetas: recorre las subcarpetas y repite la misma estructura. En Chrome
 *    o Edge puede escribir directamente en una carpeta «WAV» junto a la
 *    original o en la carpeta que elijas; si no, entrega un ZIP.
 * ========================================================================= */
const SonoraConvert = (() => {
  const SN = window.Sonora;
  const { el, toast } = SN;
  const canPickDir = typeof window.showDirectoryPicker === 'function';
  const MP3 = /\.mp3$/i, OTHER = /\.(m4a|aac|ogg|oga|opus|flac|wav|aif|aiff|webm)$/i;

  /* ---------- frecuencia original: cabecera del primer frame MP3 (o de WAV/FLAC) ---------- */
  function sourceRate(bytes, name) {
    const u = new Uint8Array(bytes);
    if (MP3.test(name)) {
      let i = 0;
      if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) i = 10 + ((u[6] & 0x7f) << 21 | (u[7] & 0x7f) << 14 | (u[8] & 0x7f) << 7 | (u[9] & 0x7f)) + (u[5] & 0x10 ? 10 : 0);
      for (const lim = Math.min(u.length - 4, i + 1 << 20); i < lim; i++) {
        if (u[i] !== 0xff || (u[i + 1] & 0xe0) !== 0xe0) continue;
        const ver = (u[i + 1] >> 3) & 3, layer = (u[i + 1] >> 1) & 3, sri = (u[i + 2] >> 2) & 3, br = u[i + 2] >> 4;
        if (ver === 1 || layer === 0 || sri === 3 || br === 0 || br === 15) continue;
        return [44100, 48000, 32000][sri] / (ver === 3 ? 1 : ver === 2 ? 2 : 4);
      }
      return null;
    }
    if (u[0] === 0x52 && u[1] === 0x49 && u[8] === 0x57) return new DataView(bytes).getUint32(24, true); // RIFF/WAVE
    if (u[0] === 0x66 && u[1] === 0x4c && u[2] === 0x61 && u[3] === 0x43) return (u[18] << 12) | (u[19] << 4) | (u[20] >> 4); // fLaC
    return null;
  }
  /** Decodifica sin remuestrear: el contexto de decodificación usa la frecuencia del archivo. */
  async function decode(file, rateOpt) {
    const bytes = await file.arrayBuffer();
    const sr = rateOpt === 'orig' ? sourceRate(bytes, file.name) || Engine.ctx.sampleRate : +rateOpt;
    const c = new OfflineAudioContext(1, 1, sr);
    const buf = await c.decodeAudioData(bytes);
    return { buf, sr };
  }
  /* ---------- WAV PCM 16 / 24 bits o IEEE float 32 ---------- */
  function wav(buf, bits) {
    const nch = buf.numberOfChannels, sr = buf.sampleRate, len = buf.length, B = bits / 8, fl = bits === 32;
    const bytes = len * nch * B, ab = new ArrayBuffer(44 + bytes), dv = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); dv.setUint32(4, 36 + bytes, true); ws(8, 'WAVE'); ws(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, fl ? 3 : 1, true); dv.setUint16(22, nch, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * nch * B, true); dv.setUint16(32, nch * B, true); dv.setUint16(34, bits, true);
    ws(36, 'data'); dv.setUint32(40, bytes, true);
    const ch = []; for (let c = 0; c < nch; c++) ch.push(buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i++) for (let c = 0; c < nch; c++) {
      const s = ch[c][i];
      if (fl) { dv.setFloat32(o, s, true); o += 4; }
      else if (B === 3) { const v = Math.max(-1, Math.min(1, s)), x = Math.round(v < 0 ? v * 0x800000 : v * 0x7fffff); dv.setUint8(o, x & 255); dv.setUint8(o + 1, (x >> 8) & 255); dv.setUint8(o + 2, (x >> 16) & 255); o += 3; }
      else { const v = Math.max(-1, Math.min(1, s + (Math.random() - Math.random()) / 32768)); dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }
  /* ---------- ZIP sin compresión (los WAV no se comprimen bien de todos modos) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zipper() {
    const parts = [], central = []; let off = 0;
    const le = (n, b) => { const a = new Uint8Array(b); for (let i = 0; i < b; i++) a[i] = (n >>> (8 * i)) & 255; return a; };
    return {
      async add(path, blob) {
        const name = new TextEncoder().encode(path), data = new Uint8Array(await blob.arrayBuffer()), crc = crc32(data), sz = data.length;
        const head = [le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(name.length, 2), le(0, 2), name];
        parts.push(...head, data);
        central.push(le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(sz, 4), le(sz, 4), le(name.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(off, 4), name);
        off += 30 + name.length + sz;
      },
      blob() {
        const csz = central.reduce((a, b) => a + b.length, 0), n = central.length / 18;
        return new Blob([...parts, ...central, le(0x06054b50, 4), le(0, 2), le(0, 2), le(n, 2), le(n, 2), le(csz, 4), le(off, 4), le(0, 2)], { type: 'application/zip' });
      },
      get size() { return off; },
    };
  }
  /* ---------- reunir archivos ---------- */
  async function walk(dir, prefix = '', out = []) {
    for await (const [name, h] of dir.entries()) {
      if (h.kind === 'directory') { if (name === 'WAV' && !prefix) continue; await walk(h, prefix + name + '/', out); }
      else out.push({ path: prefix + name, get: () => h.getFile() });
    }
    return out;
  }
  async function fromDrop(dt) {
    const items = [...dt.items].filter((i) => i.kind === 'file'), out = [];
    const readEntry = (en, prefix) => new Promise((res) => {
      if (en.isFile) en.file((f) => { out.push({ path: prefix + f.name, get: async () => f }); res(); }, res);
      else { const r = en.createReader(), all = []; const more = () => r.readEntries(async (xs) => { if (!xs.length) { for (const x of all) await readEntry(x, prefix + en.name + '/'); res(); } else { all.push(...xs); more(); } }, res); more(); }
    });
    for (const it of items) { const en = it.webkitGetAsEntry?.(); if (en) await readEntry(en, ''); else { const f = it.getAsFile(); if (f) out.push({ path: f.name, get: async () => f }); } }
    return out;
  }

  /* ---------- ventana ---------- */
  function open() {
    const st = { list: [], src: null, dir: null, busy: false, cancel: false, done: 0 };
    const m = el('div', { class: 'modal', id: 'convert-modal' });
    const card = el('div', { class: 'modal-card wide conv' });
    const opt = (label, choices, def) => { const s = el('select', {}, choices.map(([v, n]) => el('option', { value: v, selected: v === def }, n))); return [el('label', { class: 'field' }, el('span', {}, label), s), s]; };
    const [bitsF, bits] = opt('Formato', [['16', 'WAV 16 bits (CD, el más compatible)'], ['24', 'WAV 24 bits'], ['32', 'WAV 32 bits flotante']], '16');
    const [rateF, rate] = opt('Frecuencia', [['orig', 'La original de cada archivo'], ['44100', '44,1 kHz'], ['48000', '48 kHz (video, consolas)']], 'orig');
    const others = el('input', { type: 'checkbox' });
    const [destF, dest] = opt('Guardar en', [], '');
    const fillDest = () => {
      dest.innerHTML = '';
      const o = [];
      if (canPickDir && st.dir) o.push(['inside', 'Una carpeta «WAV» dentro de la carpeta elegida']);
      o.push(['zip', st.list.length > 1 ? 'Un ZIP descargado' : 'Descargar el WAV']);
      if (canPickDir) o.push(['pick', 'Otra carpeta que elijo…']);
      o.forEach(([v, n]) => dest.append(el('option', { value: v }, n)));
    };
    const listBox = el('div', { class: 'conv-list' }), sum = el('p', { class: 'hint' }), bar = el('div', { class: 'pbar big' }, el('i', { style: 'width:0%' }));
    const want = (p) => MP3.test(p) || (others.checked && OTHER.test(p) && !/\.wav$/i.test(p));
    const setFiles = (files, src, dir = null) => { st.all = files; st.src = src; st.dir = dir; refresh(); };
    const refresh = () => {
      st.list = (st.all || []).filter((f) => want(f.path)).sort((a, b) => a.path.localeCompare(b.path));
      fillDest(); listBox.innerHTML = '';
      st.list.slice(0, 400).forEach((f, i) => listBox.append(el('div', { class: 'conv-row', 'data-i': i }, el('span', { class: 'p' }, f.path), el('span', { class: 's' }, ''))));
      const skipped = (st.all || []).length - st.list.length;
      sum.textContent = st.list.length ? `${st.list.length} archivo${st.list.length > 1 ? 's' : ''} para convertir${st.list.length > 400 ? ' (se muestran los primeros 400)' : ''}${skipped ? ` · ${skipped} se omiten (no son MP3${others.checked ? ' ni audio' : ''})` : ''}` : (st.all ? 'No hay archivos MP3 en lo que elegiste.' : 'Elige archivos o una carpeta, o arrástralos aquí.');
      goBtn.disabled = !st.list.length || st.busy;
    };
    others.onchange = refresh;
    const fileIn = el('input', { type: 'file', multiple: true, accept: '.mp3,audio/*', hidden: true, onchange: (e) => setFiles([...e.target.files].map((f) => ({ path: f.name, get: async () => f })), 'files') });
    const dirIn = el('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: (e) => setFiles([...e.target.files].map((f) => ({ path: f.webkitRelativePath.split('/').slice(1).join('/') || f.name, get: async () => f })), 'folder') });
    const pickDir = async () => {
      if (!canPickDir) return dirIn.click();
      try { const d = await window.showDirectoryPicker({ id: 'soli-mp3', mode: 'readwrite' }); sum.textContent = 'Leyendo la carpeta…'; setFiles(await walk(d), 'folder', d); } catch (e) { if (e.name !== 'AbortError') toast('No se pudo abrir la carpeta: ' + e.message); }
    };
    const row = (i) => listBox.querySelector(`.conv-row[data-i="${i}"] .s`);
    const goBtn = el('button', { class: 'btn primary', disabled: true, onclick: () => run() }, 'Convertir a WAV');
    const stopBtn = el('button', { class: 'btn', style: 'display:none', onclick: () => { st.cancel = true; stopBtn.disabled = true; } }, 'Detener');
    async function run() {
      let target = null, zip = null;
      const where = dest.value;
      try {
        if (where === 'inside') { if ((await st.dir.requestPermission?.({ mode: 'readwrite' })) === 'denied') throw new Error('sin permiso para escribir'); target = await st.dir.getDirectoryHandle('WAV', { create: true }); }
        else if (where === 'pick') target = await window.showDirectoryPicker({ id: 'soli-wav', mode: 'readwrite' });
        else zip = st.list.length > 1 ? zipper() : null;
      } catch (e) { if (e.name !== 'AbortError') toast('No se pudo usar esa carpeta: ' + e.message); return; }
      st.busy = true; st.cancel = false; goBtn.disabled = true; stopBtn.style.display = ''; stopBtn.disabled = false;
      const t0 = performance.now(); let ok = 0, bad = 0, bytes = 0;
      for (let i = 0; i < st.list.length && !st.cancel; i++) {
        const f = st.list[i], s = row(i); if (s) { s.textContent = 'convirtiendo…'; s.className = 's on'; s.closest('.conv-row')?.scrollIntoView({ block: 'nearest' }); }
        try {
          const file = await f.get(), { buf, sr } = await decode(file, rate.value), blob = wav(buf, +bits.value);
          const out = f.path.replace(/\.[^./]+$/, '') + '.wav';
          if (target) {
            let d = target; const segs = out.split('/'); for (const seg of segs.slice(0, -1)) d = await d.getDirectoryHandle(seg, { create: true });
            const w = await (await d.getFileHandle(segs[segs.length - 1], { create: true })).createWritable(); await w.write(blob); await w.close();
          } else if (zip) await zip.add(out, blob);
          else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = out.split('/').pop(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
          bytes += blob.size; ok++;
          if (s) { s.textContent = `${(sr / 1000).toLocaleString('es', { maximumFractionDigits: 1 })} kHz · ${buf.numberOfChannels === 1 ? 'mono' : 'estéreo'} · ${Math.floor(buf.duration / 60)}:${String(Math.round(buf.duration % 60)).padStart(2, '0')} ✓`; s.className = 's ok'; }
        } catch (e) { bad++; if (s) { s.textContent = 'no se pudo leer'; s.className = 's bad'; s.title = e.message || String(e); } }
        bar.firstChild.style.width = Math.round(((i + 1) / st.list.length) * 100) + '%';
        await new Promise((r) => setTimeout(r, 0));
      }
      if (zip && ok) { const a = document.createElement('a'); a.href = URL.createObjectURL(zip.blob()); a.download = (st.src === 'folder' ? 'WAV' : 'Soli WAV') + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      sum.textContent = `${st.cancel ? 'Detenido. ' : ''}${ok} convertido${ok === 1 ? '' : 's'}${bad ? ` · ${bad} con error` : ''} · ${(bytes / 1048576).toFixed(1)} MB en ${secs} s` + (target ? ` · guardado en la carpeta «${target.name}»` : zip ? ' · ZIP descargado' : '');
      st.busy = false; stopBtn.style.display = 'none'; st.lastResult = { ok, bad, bytes };
      bar.firstChild.style.width = '100%';
      const where2 = target ? `en la carpeta «${target.name}»` : zip ? 'en un ZIP (Descargas)' : 'en Descargas';
      window.SoliUI.finish(m, {
        ok: ok > 0, title: ok ? `Listo: ${ok} archivo${ok === 1 ? '' : 's'} convertido${ok === 1 ? '' : 's'} a WAV` : 'No se convirtió ningún archivo',
        detail: `${st.cancel ? 'Detenido antes de terminar. ' : ''}Guardado ${where2} · ${(bytes / 1048576).toFixed(1)} MB en ${secs} s${bad ? ` · ${bad} no se pudo${bad === 1 ? '' : 'ieron'} leer (marcado${bad === 1 ? '' : 's'} en la lista)` : ''}.`,
        again: ['Convertir otros', () => { m.remove(); open(); }],
      });
      m.dataset.done = String(++st.done);
    }
    const drop = el('div', { class: 'stems-drop conv-drop' }, el('b', {}, 'Arrastra aquí MP3 o carpetas'),
      el('div', { class: 'conv-pick' }, el('button', { class: 'btn', onclick: () => fileIn.click() }, 'Elegir archivos'), el('button', { class: 'btn', onclick: pickDir }, 'Elegir carpeta'), fileIn, dirIn));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
    drop.addEventListener('drop', async (e) => { e.preventDefault(); drop.classList.remove('dragover'); const fs = await fromDrop(e.dataTransfer); setFiles(fs, fs.some((f) => f.path.includes('/')) ? 'folder' : 'files'); });
    card.append(el('header', { class: 'modal-head' }, el('h2', {}, 'Convertir MP3 a WAV'), el('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => { st.cancel = true; m.remove(); } }, '✕')),
      el('p', { class: 'hint' }, 'Un archivo, varios o carpetas enteras (con sus subcarpetas). Se convierte en tu computador; no se sube nada.' + (canPickDir ? '' : ' Este navegador no puede escribir en carpetas: el resultado se descarga en un ZIP.')),
      drop, el('div', { class: 'conv-opts' }, bitsF, rateF, destF), el('label', { class: 'check' }, others, 'También convertir otros formatos (M4A, AAC, OGG, OPUS, FLAC, AIFF)'),
      sum, listBox, bar, el('div', { class: 'modal-actions' }, stopBtn, goBtn));
    m.append(card); m.addEventListener('keydown', (e) => e.stopPropagation());
    m.addEventListener('click', (e) => { if (e.target === m && !st.busy) m.remove(); });
    document.body.append(m); refresh();
    m._st = st; m._setFiles = setFiles;
    return m;
  }
  return { open, decode, wav, sourceRate, zipper };
})();
window.SonoraConvert = SonoraConvert;
