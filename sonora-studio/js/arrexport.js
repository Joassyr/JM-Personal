/* =========================================================================
 * SOLI — Exportar desde el Arreglo (0.15.2, T2-11)
 * Qué: el arreglo completo (mezcla con el máster), todas las pistas por
 *      separado, solo una pista o por categoría (stems SC, ST, AMB…).
 * Rango: todo el arreglo o solo la región del bucle.
 * Formato: 44,1 o 48 kHz · 16 bits (con dither TPDF), 24 bits o 32 flotante.
 * Varias pistas: un ZIP (una sola descarga) o archivos sueltos.
 * Las pistas salen sin el máster (para mezclar en otro lado); el arreglo
 * completo sale con el máster, igual que «Exportar WAV».
 * Los audios originales nunca se modifican.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast } = SN;
  const KEY = 'soli_arrexport';
  const DEF = { what: 'mix', range: 'all', sr: 48000, bits: 24, pack: 'zip' };
  const load = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { return { ...DEF }; } };
  const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* */ } };
  const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'pista';
  const projName = () => safe(S.production?.title || 'Soli');
  const tracksWithClips = () => S.tracks.filter((t) => t.clips.length);
  const rolesWithClips = () => SN.ROLES.filter((r) => S.tracks.some((t) => (t.role || 'score') === r.id && t.clips.length));
  const hasLoop = () => S.loop && S.loop.end > S.loop.start;
  const fmtLabel = (o) => `${o.sr === 44100 ? '44,1' : '48'} kHz · ${o.bits === 32 ? '32 flotante' : o.bits + ' bits'}`;

  /** Recorta a la región del bucle (en segundos exactos), sin la cola del render. */
  function crop(buf, o) {
    if (o.range !== 'loop' || !hasLoop()) return buf;
    const spb = SN.spb(), a = Math.floor(S.loop.start * spb * buf.sampleRate), b = Math.min(buf.length, Math.ceil(S.loop.end * spb * buf.sampleRate));
    if (b <= a) return buf;
    const out = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length: b - a, sampleRate: buf.sampleRate });
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(a, b), c);
    return out;
  }
  const suffix = (o) => (o.range === 'loop' && hasLoop() ? ' (bucle)' : '');
  async function renderOne(kind, item, o) {
    const buf = kind === 'mix' ? await SN.renderOffline(null, null, { sr: o.sr }) : kind === 'track' ? await SN.renderOffline(item, null, { sr: o.sr }) : await SN.renderOffline(null, item.id, { sr: o.sr });
    if (!buf) return null;
    return window.Engine.encodeWav(crop(buf, o), o.bits);
  }

  /** Exporta según las opciones. Devuelve un texto de resumen (lo muestra el botón). */
  async function run(o, progress = () => {}) {
    if (!S.tracks.some((t) => t.clips.length)) throw new Error('el arreglo está vacío');
    const jobs = [];
    if (o.what === 'mix') jobs.push(['mix', null, `${projName()} - mezcla${suffix(o)}.wav`]);
    if (o.what === 'tracks') tracksWithClips().forEach((t, i) => jobs.push(['track', t, `${String(i + 1).padStart(2, '0')} ${safe(t.name)}${suffix(o)}.wav`]));
    if (o.what === 'one') { const t = S.tracks.find((x) => x.id === (o.track || S.selTrack)); if (!t) throw new Error('elige una pista'); if (!t.clips.length) throw new Error('la pista no tiene clips'); jobs.push(['track', t, `${safe(t.name)}${suffix(o)}.wav`]); }
    if (o.what === 'roles') rolesWithClips().forEach((r) => jobs.push(['role', r, `${r.code} ${safe(r.name.split('·')[0])}${suffix(o)}.wav`]));
    if (!jobs.length) throw new Error('no hay pistas con clips');
    const zip = jobs.length > 1 && o.pack === 'zip' ? window.SonoraConvert?.zipper?.() : null;
    let n = 0;
    for (const [kind, item, name] of jobs) {
      progress(`Exportando ${n + 1} de ${jobs.length}: ${name}`);
      const blob = await renderOne(kind, item, o); if (!blob) continue;
      if (zip) await zip.add(name, blob); else { SN.download(blob, name); if (jobs.length > 1) await new Promise((r) => setTimeout(r, 350)); }
      n++;
    }
    if (zip) SN.download(zip.blob(), `${projName()} - ${o.what === 'roles' ? 'stems por categoría' : 'pistas'}${suffix(o)}.zip`);
    return `${n === 1 ? '1 archivo' : n + ' archivos'}${zip ? ' en un ZIP' : ''} · WAV ${fmtLabel(o)}`;
  }

  /** ⤓ de una pista: exporta solo esa, con el último formato elegido. */
  async function quick(t) {
    if (!t.clips.length) return toast('La pista no tiene clips');
    const o = { ...load(), what: 'one', track: t.id, range: 'all' };
    toast(`Exportando «${t.name}»…`);
    try { const r = await run(o); toast('✓ ' + r); } catch (e) { toast('No se pudo exportar: ' + e.message); }
  }

  function open() {
    const o = load(); if (o.what === 'one') o.track = S.selTrack;
    const m = el('div', { class: 'modal', id: 'arrexport' });
    const radio = (name, val, label, hint, disabled) => { const i = el('input', { type: 'radio', name, value: val, disabled: !!disabled }); i.checked = o[name] == val; i.onchange = () => { o[name] = name === 'sr' || name === 'bits' ? +val : val; paint(); }; return el('label', { class: 'ax-opt' + (disabled ? ' off' : '') }, i, el('span', {}, el('b', {}, label), hint ? el('small', {}, hint) : null)); };
    const trackSel = el('select', { 'aria-label': 'Pista a exportar' }, ...S.tracks.map((t) => el('option', { value: t.id }, `${t.name}${t.clips.length ? '' : ' (sin clips)'}`)));
    trackSel.value = o.track || (S.tracks.find((t) => t.id === S.selTrack && t.clips.length) || tracksWithClips()[0] || S.tracks[0])?.id || ''; trackSel.onchange = () => { o.track = trackSel.value; o.what = 'one'; paint(); };
    const nT = tracksWithClips().length, nR = rolesWithClips().length;
    const status = el('p', { class: 'hint ax-status', role: 'status' });
    const go = el('button', { class: 'btn primary' }, '⤓ Exportar');
    const packRow = el('div', { class: 'ax-row' });
    function paint() {
      packRow.hidden = !(o.what === 'tracks' || o.what === 'roles');
      const n = o.what === 'tracks' ? nT : o.what === 'roles' ? nR : 1;
      status.textContent = `${n === 1 ? '1 archivo' : n + ' archivos'} · WAV ${fmtLabel(o)}${o.range === 'loop' && hasLoop() ? ' · solo la región del bucle' : ''}${o.what !== 'mix' ? ' · sin el máster' : ' · con el máster'}`;
    }
    go.onclick = async () => {
      save({ ...o, track: undefined }); go.disabled = true; const old = go.textContent;
      try { const r = await run(o, (t) => { status.textContent = t; }); status.textContent = '✓ Listo: ' + r; go.textContent = '✓ Exportado'; toast('✓ ' + r); setTimeout(() => { go.textContent = old; go.disabled = false; }, 1600); } catch (e) { status.textContent = 'No se pudo exportar: ' + e.message; go.textContent = old; go.disabled = false; }
    };
    m.append(el('div', { class: 'modal-card ax-card' },
      el('header', { class: 'modal-head' }, el('h2', {}, 'Exportar desde el Arreglo'), el('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onclick: () => m.remove() }, '✕')),
      el('h4', { class: 'mini' }, 'Qué'),
      el('div', { class: 'ax-grid' },
        radio('what', 'mix', 'Arreglo completo', 'La mezcla con el máster, como la escuchas'),
        radio('what', 'tracks', 'Todas las pistas por separado', `${nT} pista${nT === 1 ? '' : 's'} con clips · cada una en su archivo`, !nT),
        el('label', { class: 'ax-opt' }, (() => { const i = el('input', { type: 'radio', name: 'what', value: 'one' }); i.checked = o.what === 'one'; i.onchange = () => { o.what = 'one'; o.track = trackSel.value; paint(); }; return i; })(), el('span', {}, el('b', {}, 'Solo una pista'), trackSel)),
        radio('what', 'roles', 'Por categoría', nR ? `${nR} stem${nR === 1 ? '' : 's'}: ${rolesWithClips().map((r) => r.code).join(', ')}` : 'ninguna categoría con clips', !nR)),
      el('h4', { class: 'mini' }, 'Rango'),
      el('div', { class: 'ax-row' }, radio('range', 'all', 'Todo el arreglo'), radio('range', 'loop', 'Solo la región del bucle', hasLoop() ? '' : 'marca un bucle con L', !hasLoop())),
      el('h4', { class: 'mini' }, 'Formato WAV'),
      el('div', { class: 'ax-row' }, radio('sr', 44100, '44,1 kHz'), radio('sr', 48000, '48 kHz')),
      el('div', { class: 'ax-row' }, radio('bits', 16, '16 bits', 'con dither'), radio('bits', 24, '24 bits'), radio('bits', 32, '32 flotante')),
      packRow,
      status,
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn', onclick: () => m.remove() }, 'Cerrar'), go)));
    packRow.append(el('span', { class: 'ax-lbl' }, 'Varias pistas:'), radio('pack', 'zip', 'Un ZIP', 'una sola descarga'), radio('pack', 'loose', 'Archivos sueltos'));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    m.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') m.remove(); });
    document.body.append(m); paint(); go.focus();
  }
  $('#arr-export')?.addEventListener('click', open);
  window.SonoraArrExport = { open, run, quick };
})();
