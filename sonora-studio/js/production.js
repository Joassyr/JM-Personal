'use strict';
/* =========================================================================
 * SONORA STUDIO — Producción de la obra, Diseño sonoro y Función (cues)
 * Vistas: 'production' (tablero), 'design' (generadores + narración),
 *         'show' (reproductor de cues para la función en vivo).
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, $$, toast, ROLES, roleOf, ctx } = SN;

  const STATUS = [
    { id: 'pendiente', name: 'Pendiente', color: '#6b7280' },
    { id: 'progreso', name: 'En progreso', color: '#f59e0b' },
    { id: 'revision', name: 'En revisión', color: '#60a5fa' },
    { id: 'listo', name: 'Listo', color: '#34d399' },
  ];
  const CAT = {
    score: { name: 'Score · Leitmotivs', role: 'score' },
    amb: { name: 'Ambientaciones', role: 'amb' },
    st: { name: 'Soundtracks', role: 'soundtrack' },
    tr: { name: 'Cortinillas', role: 'soundtrack' },
    voz: { name: 'Voces y narración', role: 'voz' },
    fx: { name: 'Efectos (cues FX)', role: 'sfx' },
  };
  const can = (perm) => (SN.Hooks.can ? SN.Hooks.can(perm) : true);
  const P = () => S.production;
  const asset = (code) => P()?.assets.find((a) => a.code === code);
  const cue = (code) => P()?.cues.find((c) => c.code === code);
  const isLive = (c) => /^Vivo/.test(c.exec) && !/respaldo/.test(c.exec);
  const fmtDur = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : s.toFixed(1) + ' s');

  function cueRole(c) {
    if (c.asset) { const a = asset(c.asset); if (a) return CAT[a.cat].role; }
    if (c.recipe?.gen) { const g = SonoraFX.LIST.find((x) => x.id === c.recipe.gen); if (g) return g.role; }
    if (/SFX-03|SFX-04/.test(c.bank)) return 'foley';
    if (/VOZ|SFX-06/.test(c.bank)) return 'voz';
    return 'sfx';
  }
  function cueBuffer(c) {
    if (c.bufferId && S.buffers[c.bufferId]) return S.buffers[c.bufferId];
    if (c.asset) {
      const a = asset(c.asset); if (!a) return null;
      const v = a.variants?.[c.variant || 0];
      const id = v?.bufferId || a.bufferId;
      return id ? S.buffers[id] : null;
    }
    return null;
  }
  const itemBuffer = (it) => (it.bufferId && S.buffers[it.bufferId]) || (it.variants?.[0] && S.buffers[it.variants[0].bufferId]) || null;

  /* =================== recetas (generar sonido sugerido) =================== */
  async function renderRecipeItem(r) {
    if (r.gen) {
      const g = SonoraFX.LIST.find((x) => x.id === r.gen);
      const p = Object.fromEntries(g.params.map((q) => [q.k, q.def]));
      return g.render({ ...p, ...(r.p || {}) });
    }
    if (r.lib) {
      await SN.loadLibraryAt(S.bpm);
      const bufs = r.lib.map((n) => S.buffers[`lib:${n}@${S.bpm}`]?.buffer).filter(Boolean);
      const len = bufs.reduce((a, b) => a + b.length, 0), out = ctx.createBuffer(2, len, ctx.sampleRate);
      let o = 0; for (const b of bufs) { for (let ch = 0; ch < 2; ch++) out.getChannelData(ch).set(b.getChannelData(Math.min(ch, b.numberOfChannels - 1)), o); o += b.length - Math.floor(0.05 * ctx.sampleRate); }
      return out;
    }
    return null;
  }
  function mixLayers(bufs) {
    const len = Math.max(...bufs.map((b) => b.length)), out = ctx.createBuffer(2, len, ctx.sampleRate);
    for (const b of bufs) for (let ch = 0; ch < 2; ch++) { const d = out.getChannelData(ch), s = b.getChannelData(Math.min(ch, b.numberOfChannels - 1)); for (let i = 0; i < s.length; i++) d[i] += s[i] * 0.7; }
    return Engine.normalize(out, 0.8);
  }
  /** Genera el sonido sugerido de un asset o cue y lo vincula (marcado "En revisión"). */
  async function quickGenerate(item, kind) {
    const rec = kind === 'cue' ? (item.recipe ? [item.recipe] : null) : item.recipe;
    if (!rec) return toast('Este elemento no tiene receta sugerida: se compone o se graba');
    toast(`Generando ${item.code}…`);
    SN.commit();
    const variants = rec.filter((r) => r.v);
    if (variants.length) {
      item.variants = [];
      for (const r of variants) { const b = await renderRecipeItem(r); item.variants.push({ label: r.v, bufferId: SN.addBuffer(`${item.code} ${r.v}`, b, 'Producción') }); }
      item.bufferId = item.variants[0].bufferId;
    } else {
      const bufs = []; for (const r of rec) { const b = await renderRecipeItem(r); if (b) bufs.push(b); }
      const b = bufs.length > 1 ? mixLayers(bufs) : bufs[0];
      item.bufferId = SN.addBuffer(`${item.code} ${item.name || item.effect}`, b, 'Producción');
    }
    if (item.status === 'pendiente') item.status = 'revision';
    SN.renderLibrary(); SN.renderAll();
    toast(`${item.code} generado · revísalo y márcalo como Listo cuando te convenza`);
  }
  function linkBuffer(item, bufferId) {
    SN.commit(); item.bufferId = bufferId; item.variants = null;
    if (item.status === 'pendiente') item.status = 'revision';
    SN.renderAll(); toast(`Audio vinculado a ${item.code}`);
  }
  function toArrangement(item, role) {
    const b = itemBuffer(item) || (item.code?.startsWith('FX') && cueBuffer(item)); if (!b) return toast('Primero vincula o genera un audio');
    SN.commit();
    let t = S.tracks.find((x) => (x.role || 'score') === role);
    if (!t) t = SN.createTrack(roleOf(role).name.split(' · ')[0], { role, color: roleOf(role).color });
    t.clips.push(SN.makeClip(b.id, SN.curBeat(), { name: `${item.code} · ${b.name}` }));
    S.selTrack = t.id; SN.renderAll(); SN.setView('arrange'); toast(`${item.code} colocado en «${t.name}»`);
  }
  function selectedClipToItem(item) {
    const f = SN.selClip(); if (!f) return toast('Selecciona un clip en el arreglo');
    const { c } = f, b = S.buffers[c.bufferId], sr = b.buffer.sampleRate;
    const s0 = Math.floor(c.offset * sr), s1 = Math.floor((c.offset + c.duration) * sr);
    const out = ctx.createBuffer(b.buffer.numberOfChannels, s1 - s0, sr);
    for (let ch = 0; ch < out.numberOfChannels; ch++) out.getChannelData(ch).set(b.buffer.getChannelData(ch).subarray(s0, s1));
    linkBuffer(item, SN.addBuffer(`${item.code} · ${c.name}`, out, 'Producción'));
  }

  /* =================== UI comunes =================== */
  const statusOf = (id) => STATUS.find((s) => s.id === id) || STATUS[0];
  function statusSelect(item) {
    const s = el('select', { class: 'pill-select', style: `--sc:${statusOf(item.status).color}`, disabled: !can('production') });
    STATUS.forEach((x) => s.append(el('option', { value: x.id, selected: x.id === item.status }, x.name)));
    s.addEventListener('click', (e) => e.stopPropagation());
    s.onchange = () => { SN.commit(); item.status = s.value; SN.renderAll(); };
    return s;
  }
  function ownerSelect(item) {
    const users = window.SonoraCollab?.users?.() || [];
    const s = el('select', { class: 'owner-select', title: 'Responsable', disabled: !can('production') }, el('option', { value: '' }, 'Sin asignar'));
    const names = new Set(users.map((u) => u.name));
    users.forEach((u) => s.append(el('option', { value: u.name, selected: item.owner === u.name }, u.name)));
    if (item.owner && !names.has(item.owner)) s.append(el('option', { value: item.owner, selected: true }, item.owner));
    s.append(el('option', { value: '__new' }, '+ Escribir nombre…'));
    s.addEventListener('click', (e) => e.stopPropagation());
    s.onchange = () => {
      let v = s.value;
      if (v === '__new') { v = (prompt('Nombre del responsable') || '').trim(); if (!v) { s.value = item.owner || ''; return; } }
      SN.commit(); item.owner = v; SN.renderAll();
    };
    return s;
  }
  let playing = null;
  function playBuf(b, btn) {
    ctx.resume();
    if (playing) { try { playing.src.stop(); } catch (e) { /* */ } const was = playing; playing = null; if (was.btn) was.btn.textContent = '▶'; if (was.b === b) return; }
    const src = ctx.createBufferSource(); src.buffer = b.buffer; src.connect(SN.master.input); src.start();
    playing = { src, b, btn }; if (btn) btn.textContent = '■';
    src.onended = () => { if (playing?.src === src) { playing = null; if (btn) btn.textContent = '▶'; } };
  }
  function audioRow(item, kind) {
    const b = kind === 'cue' ? cueBuffer(item) : itemBuffer(item);
    const row = el('div', { class: 'audio-row' + (b ? ' has' : '') });
    if (b) {
      const pb = el('button', { class: 'icon-btn', title: 'Escuchar', onclick: (e) => { e.stopPropagation(); playBuf(b, pb); } }, '▶');
      row.append(pb, el('span', { class: 'an' }, b.name), el('span', { class: 'ad' }, fmtDur(b.buffer.duration)));
      if (item.variants?.length > 1) row.append(el('span', { class: 'av' }, item.variants.length + ' variantes'));
      if (can('production')) row.append(el('button', { class: 'icon-btn ghost', title: 'Desvincular audio', onclick: (e) => { e.stopPropagation(); SN.commit(); item.bufferId = null; item.variants = null; SN.renderAll(); } }, '✕'));
    } else row.append(el('span', { class: 'drop-hint' }, kind === 'cue' && isLive(item) ? 'Se ejecuta en vivo' : 'Arrastra aquí un sonido de la biblioteca'));
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('dragover'); });
    row.addEventListener('dragleave', () => row.classList.remove('dragover'));
    row.addEventListener('drop', async (e) => {
      e.preventDefault(); row.classList.remove('dragover');
      if (!can('production')) return toast('No tienes permiso de producción');
      let id = e.dataTransfer.getData('application/x-sonora-buffer');
      if (!id && e.dataTransfer.files?.length) id = (await SN.importFiles(e.dataTransfer.files))[0];
      if (id) linkBuffer(item, id);
    });
    return row;
  }

  /* =================== VISTA PRODUCCIÓN =================== */
  const prod = { tab: 'board', filter: 'all', q: '', focus: null };
  function boardItems() {
    const p = P(); if (!p) return [];
    const items = p.assets.map((a) => ({ kind: 'asset', item: a, cat: a.cat }));
    p.cues.filter((c) => !isLive(c) && !c.asset && c.action !== 'silence').forEach((c) => items.push({ kind: 'cue', item: c, cat: 'fx' }));
    return items;
  }
  function progressBar(done, total) {
    return el('div', { class: 'pbar', title: `${done} de ${total} listos` }, el('i', { style: `width:${total ? (done / total) * 100 : 0}%` }));
  }
  function renderProduction() {
    const box = $('#view-production'); box.innerHTML = '';
    const p = P();
    if (!p) {
      box.append(el('div', { class: 'empty-state' }, el('h2', {}, 'Este proyecto no tiene plan de producción'),
        el('p', {}, 'Carga la plantilla de la obra para tener escenas, ambientaciones, soundtracks y la lista de cues del guion técnico.'),
        el('div', { class: 'gen-actions', style: 'justify-content:center' }, el('button', { class: 'btn primary', onclick: () => SonoraScriptImport.pick() }, '⤒ Importar guion técnico (.docx)'), el('button', { class: 'btn', onclick: () => { SN.commit(); S.production = ObraTemplate.create(); SN.renderAll(); } }, 'Cargar plantilla «Se nos ha dado un niño»'))));
      return;
    }
    const items = boardItems();
    const done = items.filter((x) => x.item.status === 'listo').length;
    const head = el('div', { class: 'prod-head' },
      el('div', { class: 'prod-title' }, el('div', { class: 'eyebrow' }, p.subtitle), el('h1', {}, p.title), el('p', { class: 'concept' }, p.concept)),
      el('div', { class: 'prod-kpis' },
        el('div', { class: 'kpi big' }, el('b', {}, `${Math.round((done / Math.max(1, items.length)) * 100)}%`), el('span', {}, `${done} de ${items.length} sonidos listos`), progressBar(done, items.length)),
        ...Object.entries(CAT).map(([k, c]) => {
          const xs = items.filter((x) => x.cat === k), d = xs.filter((x) => x.item.status === 'listo').length;
          return el('button', { class: 'kpi' + (prod.filter === k ? ' on' : ''), style: `--rc:${roleOf(c.role).color}`, onclick: () => { prod.tab = 'board'; prod.filter = prod.filter === k ? 'all' : k; renderProduction(); } },
            el('span', { class: 'kname' }, c.name), el('b', {}, `${d}/${xs.length}`), progressBar(d, xs.length));
        })));
    head.querySelector('.prod-title').append(el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', disabled: !can('production'), title: 'Lee un .docx o .txt y arma el plan: escenas, catálogos y cues', onclick: () => SonoraScriptImport.pick() }, '⤒ Importar guion técnico'), p.source ? el('span', { class: 'hint' }, 'Origen: ' + p.source) : null));
    const tabs = el('div', { class: 'tabs' }, [['board', 'Tablero'], ['scenes', 'Escenas'], ['cues', 'Lista de cues'], ['motifs', 'Leitmotivs'], ['pending', 'Decisiones'], ['guide', 'Guía para empezar']].map(([id, n]) =>
      el('button', { class: prod.tab === id ? 'on' : '', onclick: () => { prod.tab = id; renderProduction(); } }, n)));
    let hideIntro = false; try { hideIntro = localStorage.getItem('sonora_intro_off') === '1'; } catch (e) { /* */ }
    if (!hideIntro) {
      const intro = el('div', { class: 'intro' },
        el('div', { class: 'intro-steps' },
          el('div', {}, el('span', { class: 'pn' }, '1'), el('div', {}, el('b', {}, 'Elige un sonido del tablero'), el('p', {}, 'Empieza por los ambientes (AMB): son los más fáciles y se notan de inmediato.'))),
          el('div', {}, el('span', { class: 'pn' }, '2'), el('div', {}, el('b', {}, 'Pulsa ✦ Diseñar o Generar'), el('p', {}, 'Sonora propone una receta según el guion técnico. Escúchala y ajusta las perillas.'))),
          el('div', {}, el('span', { class: 'pn' }, '3'), el('div', {}, el('b', {}, 'Márcalo como Listo'), el('p', {}, 'Lo que esté vinculado ya suena en la vista Función con su cue.')))),
        el('button', { class: 'btn small ghost', onclick: () => { try { localStorage.setItem('sonora_intro_off', '1'); } catch (e) { /* */ } intro.remove(); } }, 'Entendido'),
        el('button', { class: 'btn small', onclick: () => { prod.tab = 'guide'; renderProduction(); } }, 'Ver la guía completa'));
      box.append(intro);
    }
    box.append(head, tabs);
    const body = el('div', { class: 'prod-body' }); box.append(body);
    ({ board: renderBoard, scenes: renderScenes, cues: renderCueSheet, motifs: renderMotifs, pending: renderPending, guide: renderGuide })[prod.tab](body, items);
  }
  function renderBoard(body, items) {
    const bar = el('div', { class: 'board-bar' });
    const q = el('input', { type: 'search', placeholder: 'Buscar por código, nombre o escena…', value: prod.q });
    q.oninput = () => { prod.q = q.value; renderList(); };
    const st = el('select', {}, el('option', { value: '' }, 'Todos los estados'), STATUS.map((s) => el('option', { value: s.id, selected: prod.status === s.id }, s.name)));
    st.onchange = () => { prod.status = st.value; renderList(); };
    bar.append(q, st, el('span', { class: 'grow' }), el('span', { class: 'hint' }, 'Las recetas ✦ son sugerencias de Sonora: genera, escucha y ajusta en Diseño.'));
    const grid = el('div', { class: 'board' });
    body.append(bar, grid);
    function renderList() {
      grid.innerHTML = '';
      const qq = prod.q.trim().toLowerCase();
      const list = items.filter((x) => (prod.filter === 'all' || x.cat === prod.filter) && (!prod.status || x.item.status === prod.status) &&
        (!qq || [x.item.code, x.item.name, x.item.effect, x.item.scenes, x.item.scene, x.item.trigger].join(' ').toLowerCase().includes(qq)));
      let lastCat = null;
      for (const x of list) {
        if (x.cat !== lastCat && prod.filter === 'all') { grid.append(el('h3', { class: 'board-sep' }, CAT[x.cat].name)); lastCat = x.cat; }
        grid.append(itemCard(x));
      }
      if (!list.length) grid.append(el('div', { class: 'empty-small' }, 'Nada coincide con el filtro.'));
      if (prod.focus) { const n = grid.querySelector(`[data-code="${prod.focus}"]`); if (n) { n.scrollIntoView({ block: 'center' }); n.classList.add('flash'); } prod.focus = null; }
    }
    renderList();
  }
  function itemCard({ kind, item, cat }) {
    const role = kind === 'cue' ? cueRole(item) : CAT[cat].role, r = roleOf(role);
    const recipe = kind === 'cue' ? item.recipe : item.recipe;
    const card = el('article', { class: 'pcard', 'data-code': item.code, style: `--rc:${r.color}` },
      el('header', {}, el('span', { class: 'code' }, item.code), el('h4', {}, kind === 'cue' ? item.effect : item.name), statusSelect(item)),
      el('p', { class: 'desc' }, kind === 'cue' ? `Disparo: ${item.trigger}` : item.desc),
      el('div', { class: 'meta' },
        el('span', {}, 'Esc. ', el('b', {}, kind === 'cue' ? item.scene : item.scenes)),
        kind === 'cue' ? el('span', {}, item.exec) : item.motifs ? el('span', {}, 'Motivos ', el('b', {}, item.motifs)) : null,
        kind === 'cue' ? el('span', {}, item.loc) : item.format ? el('span', {}, item.format) : null),
      item.notes ? el('p', { class: 'rule' }, item.notes) : null,
      audioRow(item, kind),
      el('footer', {},
        ownerSelect(item),
        el('span', { class: 'grow' }),
        recipe ? el('button', { class: 'btn small', title: 'Abre el generador con la receta sugerida', onclick: () => openDesign(item, kind) }, '✦ Diseñar') : null,
        recipe && can('production') ? el('button', { class: 'btn small', title: 'Genera la receta sugerida y la vincula', onclick: () => quickGenerate(item, kind) }, 'Generar') : null,
        kind === 'asset' && item.cat === 'voz' ? el('button', { class: 'btn small', onclick: () => openDesign(item, kind, 'narracion') }, '🎙 Grabar') : null,
        el('button', { class: 'btn small ghost', title: 'Usar el clip seleccionado en el arreglo', onclick: () => selectedClipToItem(item) }, '⇦ Clip'),
        el('button', { class: 'btn small ghost', title: 'Colocar en el arreglo en el cursor', onclick: () => toArrangement(item, role) }, '→ Arreglo')));
    return card;
  }
  function codeChips(text) {
    const codes = [...new Set((text.match(/(AMB|ST|TR|VOZ)-\d+/g) || []))];
    return codes.map((code) => {
      const a = asset(code), s = statusOf(a?.status);
      return el('button', { class: 'chip', style: `--sc:${s.color}`, title: a ? `${a.name} · ${s.name}` : code, onclick: () => { prod.tab = 'board'; prod.filter = 'all'; prod.focus = code; renderProduction(); } }, code);
    });
  }
  function renderScenes(body) {
    const p = P();
    const t = el('table', { class: 'ptable' }, el('thead', {}, el('tr', {}, ['Esc.', 'Escena', 'Dur.', 'Ambientación', 'Soundtrack', 'Motivos', 'Efectos', 'Notas'].map((h) => el('th', {}, h)))));
    const tb = el('tbody'); t.append(tb);
    let act = null;
    for (const s of p.scenes) {
      if (s.act !== act) { act = s.act; tb.append(el('tr', { class: 'act-row' }, el('td', { colspan: 8 }, `Acto ${act}`))); }
      const fx = p.cues.filter((c) => c.scene === s.code), fxNeed = fx.filter((c) => !isLive(c) && c.action !== 'silence'), fxDone = fxNeed.filter((c) => c.status === 'listo' || (c.asset && asset(c.asset)?.status === 'listo'));
      tb.append(el('tr', {},
        el('td', { class: 'mono' }, s.code), el('td', {}, el('b', {}, s.name)), el('td', { class: 'mono' }, s.dur),
        el('td', {}, el('div', { class: 'chips' }, codeChips(s.amb)), el('small', {}, s.amb)),
        el('td', {}, el('div', { class: 'chips' }, codeChips(s.st)), el('small', {}, s.st)),
        el('td', {}, el('div', { class: 'motif-dots' }, p.motifs.filter((m) => new RegExp(`\\b${m.code}\\b`).test(s.motifs)).map((m) => el('span', { style: `--mc:${m.color}`, title: m.name }, m.code))), el('small', {}, s.motifs)),
        el('td', {}, el('div', { class: 'fxcount' }, el('b', {}, `${fxDone.length}/${fxNeed.length}`), ' listos'), el('small', {}, `${fx.length} cues · ${fx.filter(isLive).length} en vivo`)),
        el('td', { class: 'notes' }, s.notes)));
    }
    body.append(el('div', { class: 'table-wrap' }, t));
  }
  function renderCueSheet(body) {
    const p = P();
    body.append(el('div', { class: 'board-bar' }, el('span', { class: 'hint' }, 'Cada fila es una señal del operador. «Ejecución»: Pista = archivo disparado · Vivo = actor o foley en escena · Mixto = ambos. La ubicación se confirma con las bocinas reales del auditorio.'), el('span', { class: 'grow' }), el('button', { class: 'btn primary', onclick: () => SN.setView('show') }, 'Abrir en Función ▶')));
    const t = el('table', { class: 'ptable cues' }, el('thead', {}, el('tr', {}, ['Cue', 'Esc.', 'Disparo', 'Efecto', 'Banco', 'Ejecución', 'Ubicación', 'Audio', 'Estado'].map((h) => el('th', {}, h)))));
    const tb = el('tbody'); t.append(tb);
    for (const c of p.cues) {
      const b = cueBuffer(c), key = p.keyChain.includes(c.code);
      tb.append(el('tr', { class: (key ? 'key ' : '') + (c.action === 'silence' ? 'silence' : '') },
        el('td', { class: 'mono' }, el('b', {}, c.code)), el('td', { class: 'mono' }, c.scene), el('td', {}, c.trigger), el('td', {}, c.effect),
        el('td', { class: 'mono small' }, c.bank), el('td', {}, el('span', { class: 'exec ' + (isLive(c) ? 'live' : /Mixto/.test(c.exec) ? 'mix' : 'track') }, c.exec)), el('td', { class: 'small' }, c.loc),
        el('td', {}, c.action === 'silence' ? el('span', { class: 'exec silence' }, 'SILENCIO') : b ? el('button', { class: 'icon-btn', onclick: (e) => playBuf(b, e.currentTarget) }, '▶') : el('span', { class: 'dim' }, isLive(c) ? 'vivo' : '—')),
        el('td', {}, isLive(c) || c.action === 'silence' ? el('span', { class: 'dim' }, '—') : statusSelect(c.asset ? asset(c.asset) || c : c))));
    }
    body.append(el('div', { class: 'table-wrap' }, t));
  }
  function renderMotifs(body) {
    const p = P();
    const grid = el('div', { class: 'motifs' });
    p.motifs.forEach((m) => {
      const a = asset('MOT-' + m.code);
      grid.append(el('article', { class: 'motif', style: `--mc:${m.color}` },
        el('header', {}, el('span', { class: 'mletter' }, m.code), el('div', {}, el('h3', {}, m.name), el('p', {}, m.represents))),
        el('dl', {}, el('dt', {}, 'Carácter'), el('dd', {}, m.character), el('dt', {}, 'Instrumentación base'), el('dd', {}, m.instr), el('dt', {}, 'Cómo se transforma'), el('dd', {}, m.transform)),
        a ? el('div', { class: 'motif-asset' }, statusSelect(a), ownerSelect(a), audioRow(a, 'asset')) : null));
    });
    const t = el('table', { class: 'ptable evo' }, el('thead', {}, el('tr', {}, el('th', {}, 'Acto'), p.motifs.map((m) => el('th', { style: `--mc:${m.color}` }, el('span', { class: 'mdot' }), m.name)))));
    const tb = el('tbody'); p.evolution.forEach((row) => tb.append(el('tr', {}, row.map((c, i) => el('td', { class: i ? '' : 'mono' }, c))))); t.append(tb);
    body.append(grid, el('h3', { class: 'section' }, 'Evolución por acto'), el('div', { class: 'table-wrap' }, t),
      el('p', { class: 'callout' }, el('b', {}, 'Por qué los leitmotivs los compones tú. '), 'Una melodía que tú tocas es la única forma de garantizar que el tema suene igual en la pista 1 y en la 20. Los generadores de audio pueden dar texturas y orquestación, pero no mantienen una melodía exacta de una pista a otra. Por eso la Fase 1 es el cimiento de todo lo demás.'));
  }
  function renderPending(body) {
    const p = P();
    const t = el('table', { class: 'ptable' }, el('thead', {}, el('tr', {}, ['Tema', 'Estado', 'Qué falta / decisión'].map((h) => el('th', {}, h)))));
    const tb = el('tbody'); t.append(tb);
    p.pending.forEach((d) => {
      const s = el('select', { class: 'pill-select', style: `--sc:${d.state === 'Decidido' ? '#34d399' : d.state === 'Parcial' ? '#f59e0b' : '#6b7280'}`, disabled: !can('production') }, ['Pendiente', 'Parcial', 'Decidido'].map((x) => el('option', { selected: d.state === x }, x)));
      s.onchange = () => { SN.commit(); d.state = s.value; SN.renderAll(); };
      const n = el('div', { class: 'editable', contenteditable: can('production') ? 'true' : 'false' }, d.missing);
      n.addEventListener('keydown', (e) => e.stopPropagation());
      n.onblur = () => { if (n.textContent !== d.missing) { SN.commit(); d.missing = n.textContent; } };
      tb.append(el('tr', {}, el('td', {}, el('b', {}, d.topic)), el('td', {}, s), el('td', {}, n)));
    });
    body.append(el('p', { class: 'hint' }, 'Sonora resuelve una de estas decisiones: la vista Función es un reproductor de cues con FX-01 a FX-54 ya cargados.'), el('div', { class: 'table-wrap' }, t));
  }
  const GUIDE = [
    ['score', 'Score y leitmotivs', 'La música compuesta para la obra. Un leitmotiv es una melodía corta que identifica a un personaje o idea y vuelve transformada.', ['Graba cada motivo tocándolo tú (piano o guitarra) en una pista SC. Así suena igual en todas las piezas.', 'Haz variantes del mismo motivo: eco (con reverb y lejos), fragmento (solo 2–3 notas), completo, deformado (Editor → −1 st, Lo‑Fi) y fanfarria.', 'Nombra cada clip con el motivo y la variante: "P · fragmento".'], 'La música baja unos 8–12 dB cuando hay diálogo.'],
    ['soundtrack', 'Soundtrack y cortinillas', 'Las piezas completas que suenan en cada escena (ST) y las transiciones cortas durante los apagones (TR).', ['Ajusta la duración a la escena: usa Dividir (S) y fundidos en el Arreglo.', 'Las cortinillas duran 8–15 s: deben empezar y terminar en un fundido limpio.', 'ST-15 termina en corte seco: sin fade out ni reverb.'], 'Para entrar y salir sin sobresaltos, usa fundidos de 1–3 s en la Función.'],
    ['amb', 'Ambientes (backgrounds)', 'El "aire" de cada lugar: viento, una sala de piedra, una noche con grillos. El público casi no lo nota, pero sin él la escena se siente vacía.', ['Usa Diseño → Ambiente. Las recetas del tablero ya proponen valores para cada AMB.', 'Un ambiente debe ser un loop sin costura: el Editor tiene «Loop sin costura».', 'Combina capas: genera una base y usa «+ Capa» (por ejemplo, multitud lejana + animales + grillos para AMB-09).'], 'Muy bajo: entre −30 y −20 dB por debajo de la música. Si lo notas, está demasiado alto.'],
    ['foley', 'Foley', 'Los sonidos que hacen los personajes: pasos, puertas, herramientas, ropa. En teatro muchos se hacen en vivo; la pista sirve de respaldo.', ['Graba objetos reales con el micrófono: es lo que mejor suena. Los generadores sirven para ensayar y como respaldo.', 'Sincroniza con la acción: en la Función el operador dispara por palabra o movimiento, no por reloj.', 'Los pasos que se alejan (FX-06) bajan de volumen y pierden agudos: usa «Alejarse».'], 'Natural, al nivel en que lo oirías en la vida real.'],
    ['walla', 'Walla y multitudes', 'El murmullo de mucha gente sin palabras entendibles. Se llama "walla" porque los actores repetían esa palabra para no decir nada concreto.', ['Si tienes un grupo de personas, grábalas murmurando: es lo más real.', 'Con el generador: más personas = más denso; «Distancia» lo aleja; «Eco del lugar» lo pone en una plaza.', 'Nunca debe competir con los diálogos: piensa en él como un ambiente.'], 'Igual que un ambiente: muy por debajo de las voces.'],
    ['voz', 'Voz y narración', 'La narración (VOZ-01) y las voces procesadas (VOZ-02: el consejo y el Coro de Tinieblas).', ['Diseño → Narración muestra el texto como teleprompter y graba tomas.', 'Graba a 15–20 cm del micrófono, en un cuarto con cortinas o ropa (menos eco).', 'Procesos: «Narrador» (claro y presente), «Tinieblas» (grave y oscuro), «Celestial» (brillo y espacio), «Fuera de escena».'], 'La voz manda: todo lo demás se mezcla por debajo.'],
    ['sfx', 'SFX y diseño sonoro', 'Efectos que no existen en la vida real o que se exageran: apariciones celestiales, el BOOM de las tinieblas, la batalla.', ['Empieza por las recetas del tablero (✦) y ajusta las perillas hasta que encaje con la escena.', 'Lo celestial: brillo y espacio, poco volumen. Lo oscuro: grave, sub y distorsión leve.', 'Prueba el efecto con la música de la escena sonando: un efecto aislado engaña.'], 'Los impactos pueden subir, pero sin pasar de −1 dB en el máster.'],
  ];
  function renderGuide(body) {
    const p = P();
    body.append(el('div', { class: 'guide-intro' },
      el('h2', {}, 'Cómo trabajar el sonido de la obra'),
      el('p', {}, 'Sonora organiza el trabajo por categorías. Cada pista del Arreglo tiene una categoría (insignia de color) que la envía a su bus en el Mezclador: así puedes subir o bajar todos los ambientes a la vez y exportar stems por categoría.'),
      el('div', { class: 'rules' }, p.rules.map((r) => el('div', { class: 'rule-card' }, r)))));
    const g = el('div', { class: 'guide' });
    GUIDE.forEach(([role, title, what, tips, level]) => {
      const r = roleOf(role);
      g.append(el('article', { class: 'gcard', style: `--rc:${r.color}` },
        el('header', {}, el('span', { class: 'code' }, r.code), el('h3', {}, title)),
        el('p', {}, what), el('ul', {}, tips.map((t) => el('li', {}, t))), el('p', { class: 'level' }, el('b', {}, 'Nivel orientativo: '), level)));
    });
    body.append(g);
    const phases = [
      ['0', 'Cimientos', 'Duración por escena, coreografías y quién opera. → Lista de cues compartida (vista Producción y Función).'],
      ['1', 'Los 4 leitmotivs', 'Compón y graba T, P, F y C con sus variantes. → Pistas SC.'],
      ['2', '11 ambientaciones', 'Loops sin costura, tres estados para AMB-01. → Diseño → Ambiente.'],
      ['3', 'Bancos de efectos y voces', 'Grabación propia + generadores + bibliotecas libres (verifica licencias).'],
      ['4', '21 soundtracks + 3 cortinillas', 'Por acto, empezando por el Acto I: ST-01 valida el lenguaje de Tinieblas.'],
      ['5', 'Voces', 'Narración final y voces procesadas. → Diseño → Narración.'],
      ['6', 'Guion técnico detallado', 'Pausas, entradas y salidas, volúmenes por cue. → Inspector de la Función.'],
      ['7', 'Ensayo técnico', 'Nivelación con el sonido real del auditorio y respaldo doble (exporta stems y WAV).'],
    ];
    body.append(el('h3', { class: 'section' }, 'Ruta de trabajo (según el guion técnico)'),
      el('ol', { class: 'phases' }, phases.map(([n, t, d]) => el('li', {}, el('span', { class: 'pn' }, n), el('div', {}, el('b', {}, t), el('p', {}, d))))));
  }

  /* =================== VISTA DISEÑO (generadores + narración) =================== */
  const des = { gen: 'viento', params: {}, result: null, target: '', recTakes: [], rec: null };
  function targetOptions() {
    const p = P(); const opts = [];
    if (p) {
      p.assets.forEach((a) => { if (a.recipe?.some((r) => r.v)) a.recipe.forEach((r, i) => opts.push([`asset:${a.code}:${i}`, `${a.code} · ${a.name} — ${r.v}`])); else opts.push([`asset:${a.code}`, `${a.code} · ${a.name}`]); });
      p.cues.filter((c) => !isLive(c) && c.action !== 'silence' && !c.asset).forEach((c) => opts.push([`cue:${c.code}`, `${c.code} · ${c.effect}`]));
    }
    return opts;
  }
  function openDesign(item, kind, special) {
    const rec = kind === 'cue' ? item.recipe : item.recipe?.[0];
    des.aiText = [item.name, item.desc || item.effect].filter(Boolean).join(': ');
    if (special === 'narracion') des.gen = 'narracion';
    else if (window.SonoraSoundAI?.state.status?.configured) des.gen = 'ia'; // con la IA activa, se empieza por ella
    else if (rec?.gen) { des.gen = rec.gen; des.params = { ...(rec.p || {}) }; }
    des.target = kind === 'cue' ? `cue:${item.code}` : `asset:${item.code}${item.recipe?.some((r) => r.v) ? ':0' : ''}`;
    des.result = null;
    SN.setView('design');
  }
  function genDef() { return SonoraFX.LIST.find((g) => g.id === des.gen); }
  function drawPreview(cv, b) {
    const d = window.devicePixelRatio || 1, r = cv.getBoundingClientRect();
    cv.width = Math.max(10, r.width * d); cv.height = Math.max(10, r.height * d);
    const g = cv.getContext('2d'), w = cv.width, h = cv.height; g.clearRect(0, 0, w, h);
    if (!b) return;
    const data = b.getChannelData(0), spp = data.length / w;
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#c4b5fd'); grad.addColorStop(1, '#7c3aed');
    g.fillStyle = grad;
    for (let x = 0; x < w; x++) { let mn = 0, mx = 0; const s0 = Math.floor(x * spp), s1 = Math.floor((x + 1) * spp); for (let i = s0; i < s1; i += Math.max(1, Math.floor((s1 - s0) / 40))) { const v = data[i]; if (v < mn) mn = v; if (v > mx) mx = v; } g.fillRect(x, h / 2 - mx * h * 0.45, 1, Math.max(1, (mx - mn) * h * 0.45)); }
  }
  function renderDesign() {
    const box = $('#view-design'); box.innerHTML = '';
    const list = el('aside', { class: 'gen-list' });
    const groups = {};
    SonoraFX.LIST.forEach((g) => (groups[g.cat] = groups[g.cat] || []).push(g));
    if (window.SonoraSoundAI) list.append(el('button', { class: 'gen-item special ai' + (des.gen === 'ia' ? ' on' : ''), onclick: () => { des.gen = 'ia'; renderDesign(); } }, el('span', { class: 'dot', style: '--rc:#a78bfa' }), '✦ Sonido con IA (describe)'));
    list.append(el('button', { class: 'gen-item special' + (des.gen === 'narracion' ? ' on' : ''), onclick: () => { des.gen = 'narracion'; renderDesign(); } }, el('span', { class: 'dot', style: `--rc:${roleOf('voz').color}` }), 'Narración y voz (grabar)'));
    Object.entries(groups).forEach(([cat, gs]) => {
      list.append(el('div', { class: 'gen-cat' }, cat));
      gs.forEach((g) => list.append(el('button', { class: 'gen-item' + (des.gen === g.id ? ' on' : ''), onclick: () => { des.gen = g.id; des.params = {}; des.result = null; renderDesign(); } }, el('span', { class: 'dot', style: `--rc:${roleOf(g.role).color}` }), g.name)));
    });
    const main = el('section', { class: 'gen-main' });
    box.append(list, main);
    if (des.gen === 'narracion') return renderNarration(main);
    if (des.gen === 'ia' && window.SonoraSoundAI) return SonoraSoundAI.render(main, { des, targetOptions, assignResult, saveResult, resultToArrangement, drawPreview, rerender: renderDesign });
    const g = genDef();
    g.params.forEach((q) => { if (des.params[q.k] == null) des.params[q.k] = q.def; });
    const knobs = el('div', { class: 'gen-params' });
    g.params.forEach((q) => {
      if (q.opts) {
        const s = el('div', { class: 'seg' }, el('span', { class: 'seg-label' }, q.label), el('div', { class: 'seg-btns' }, q.opts.map((o, i) => el('button', { class: Math.round(des.params[q.k]) === i ? 'on' : '', onclick: () => { des.params[q.k] = i; renderDesign(); } }, o))));
        knobs.append(s);
      } else {
        knobs.append(SN.knob({ label: q.label, min: q.min, max: q.max, value: des.params[q.k], def: q.def, fmt: q.fmt || ((v) => v.toFixed(2)), onInput: (v) => { des.params[q.k] = q.step ? Math.round(v / q.step) * q.step : v; } }));
      }
    });
    const cv = el('canvas', { class: 'gen-wave' });
    const status = el('span', { class: 'gen-status' }, des.result ? `${fmtDur(des.result.duration)} · ${des.result.layers || 1} capa(s)` : 'Ajusta las perillas y pulsa Generar');
    const doGen = async (layer) => {
      status.textContent = 'Generando…';
      const b = await g.render({ ...des.params });
      if (layer && des.result) { const m = mixLayers([des.result, b]); m.layers = (des.result.layers || 1) + 1; des.result = m; } else { des.result = b; b.layers = 1; }
      drawPreview(cv, des.result); status.textContent = `${fmtDur(des.result.duration)} · ${des.result.layers} capa(s)`;
      playResult();
    };
    let src = null;
    const playResult = () => { ctx.resume(); if (src) { try { src.stop(); } catch (e) { /* */ } } if (!des.result) return; src = ctx.createBufferSource(); src.buffer = des.result; src.connect(SN.buses[g.role].input); src.start(); };
    const stopResult = () => { if (src) { try { src.stop(); } catch (e) { /* */ } src = null; } };
    const tgt = el('select', { class: 'target-select' }, el('option', { value: '' }, '— Elegir destino de la obra —'), targetOptions().map(([v, n]) => el('option', { value: v, selected: des.target === v }, n)));
    tgt.onchange = () => { des.target = tgt.value; };
    const r = roleOf(g.role);
    main.append(
      el('header', { class: 'gen-head', style: `--rc:${r.color}` }, el('span', { class: 'code' }, r.code), el('div', {}, el('h2', {}, g.name), el('p', {}, g.desc))),
      knobs,
      el('p', { class: 'hint knob-hint' }, 'Perillas: arrastra hacia arriba o abajo (Shift = fino) · rueda del ratón · doble clic vuelve al valor sugerido.'),
      el('div', { class: 'gen-preview' }, cv, status),
      el('div', { class: 'gen-actions' },
        el('button', { class: 'btn' + (des.result ? '' : ' primary'), onclick: () => doGen(false) }, des.result ? '✦ Generar otra vez' : '✦ Generar'),
        el('button', { class: 'btn', title: 'Genera otra versión y la mezcla encima', onclick: () => doGen(true) }, '+ Capa'),
        el('button', { class: 'btn', onclick: playResult }, '▶ Escuchar'),
        el('button', { class: 'btn', onclick: stopResult }, '■'),
        el('span', { class: 'sep' }),
        tgt,
        el('button', { class: 'btn' + (des.result ? ' primary' : ''), onclick: () => assignResult(g.name) }, 'Asignar a la obra'),
        el('button', { class: 'btn', onclick: () => saveResult(g) }, 'Guardar en biblioteca'),
        el('button', { class: 'btn', onclick: () => resultToArrangement(g) }, '→ Arreglo')));
    requestAnimationFrame(() => drawPreview(cv, des.result));
  }
  function resultId(name) {
    if (!des.result) { toast('Primero genera un sonido'); return null; }
    if (des.result._id && S.buffers[des.result._id]) return des.result._id;
    des.result._id = SN.addBuffer(name, des.result, 'Diseño');
    SN.renderLibrary();
    return des.result._id;
  }
  function assignResult(name) {
    if (!des.target) return toast('Elige un destino de la obra');
    if (!can('production')) return toast('No tienes permiso de producción');
    const [kind, code, vi] = des.target.split(':');
    const item = kind === 'cue' ? cue(code) : asset(code);
    const id = resultId(`${code} · ${name}`); if (!id) return;
    if (vi != null) {
      SN.commit();
      const labels = item.recipe.filter((x) => x.v).map((x) => x.v);
      item.variants = item.variants || labels.map((l) => ({ label: l, bufferId: null }));
      item.variants[+vi] = { label: labels[+vi], bufferId: id };
      item.bufferId = item.variants.find((v) => v.bufferId)?.bufferId;
      if (item.status === 'pendiente') item.status = 'revision';
      SN.renderAll(); toast(`${code} — ${labels[+vi]} asignado`);
    } else linkBuffer(item, id);
  }
  function saveResult(g) { if (resultId(g.name)) toast('Guardado en la biblioteca (Diseño)'); }
  function resultToArrangement(g) {
    const id = resultId(g.name); if (!id) return;
    SN.commit();
    let t = S.tracks.find((x) => (x.role || 'score') === g.role);
    if (!t) t = SN.createTrack(roleOf(g.role).name.split(' · ')[0], { role: g.role, color: roleOf(g.role).color });
    t.clips.push(SN.makeClip(id, SN.curBeat())); S.selTrack = t.id; SN.renderAll(); toast(`Colocado en «${t.name}»`);
  }
  function renderNarration(main) {
    const p = P();
    const r = roleOf('voz');
    const prompter = el('div', { class: 'prompter', contenteditable: can('production') ? 'true' : 'false', spellcheck: 'false' }, p?.narration || 'Escribe aquí el texto a narrar…');
    prompter.addEventListener('keydown', (e) => e.stopPropagation());
    prompter.onblur = () => { if (p && prompter.innerText !== p.narration) { SN.commit(); p.narration = prompter.innerText; } };
    const takes = el('div', { class: 'takes' });
    const cv = el('canvas', { class: 'gen-wave' });
    function renderTakes() {
      takes.innerHTML = '';
      if (!des.recTakes.length) takes.append(el('div', { class: 'empty-small' }, 'Aún no hay tomas. Pulsa Grabar y lee el texto con calma.'));
      des.recTakes.forEach((tk, i) => takes.append(el('div', { class: 'take' + (des.result === tk.buf ? ' on' : ''), onclick: () => { des.result = tk.buf; drawPreview(cv, tk.buf); renderTakes(); } },
        el('b', {}, `Toma ${i + 1}`), el('span', {}, tk.fx || 'sin proceso'), el('span', { class: 'mono' }, fmtDur(tk.buf.duration)))));
    }
    const recBtn = el('button', { class: 'btn rec-btn' + (des.rec ? ' on' : '') }, des.rec ? '■ Detener' : '● Grabar toma');
    recBtn.onclick = async () => {
      if (des.rec) { des.rec.stop(); return; }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); } catch (e) { return toast('No se pudo acceder al micrófono (se necesita https o localhost)'); }
      const rec = new MediaRecorder(stream), chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop()); des.rec = null;
        try { const buf = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer()); des.recTakes.push({ buf }); des.result = buf; renderDesign(); } catch (e) { toast('No se pudo procesar la toma'); renderDesign(); }
      };
      rec.start(); des.rec = rec; recBtn.textContent = '■ Detener'; recBtn.classList.add('on');
    };
    const proc = (op, label) => el('button', { class: 'btn', onclick: async () => {
      if (!des.result) return toast('Selecciona una toma');
      const base = des.recTakes.find((t) => t.buf === des.result)?.raw || des.result;
      const out = await SonoraFX.OPS[op](base);
      des.recTakes.push({ buf: out, fx: label, raw: base }); des.result = out; renderDesign();
    } }, label);
    let src = null;
    const tgt = el('select', { class: 'target-select' }, el('option', { value: '' }, '— Elegir destino —'), targetOptions().filter(([v]) => /VOZ|SFX-06|FX-47/.test(v) || v.startsWith('asset:VOZ')).map(([v, n]) => el('option', { value: v, selected: des.target === v }, n)));
    tgt.onchange = () => { des.target = tgt.value; };
    main.append(
      el('header', { class: 'gen-head', style: `--rc:${r.color}` }, el('span', { class: 'code' }, 'VOZ'), el('div', {}, el('h2', {}, 'Narración y voz'), el('p', {}, 'Lee el texto del teleprompter y graba varias tomas. Luego aplica un proceso y asigna la mejor a VOZ-01 o VOZ-02. El guion deja pendiente si la narración será voz IA o un actor: puedes escuchar una referencia con la voz del sistema.'))),
      prompter,
      el('div', { class: 'gen-actions' }, recBtn,
        el('button', { class: 'btn', onclick: () => { if (!window.speechSynthesis) return toast('Este navegador no tiene voz del sistema'); speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(prompter.innerText); u.lang = 'es-ES'; u.rate = 0.88; u.pitch = 0.9; const v = speechSynthesis.getVoices().find((x) => /^es/.test(x.lang)); if (v) u.voice = v; speechSynthesis.speak(u); } }, '🔊 Referencia (voz del sistema)'),
        el('button', { class: 'btn', onclick: () => speechSynthesis?.cancel() }, '■')),
      el('div', { class: 'narr-grid' }, el('div', {}, el('h4', { class: 'mini' }, 'Tomas'), takes),
        el('div', {}, el('h4', { class: 'mini' }, 'Toma seleccionada'), el('div', { class: 'gen-preview' }, cv),
          el('div', { class: 'gen-actions' },
            el('button', { class: 'btn', onclick: () => { ctx.resume(); if (src) try { src.stop(); } catch (e) { /* */ } if (!des.result) return; src = ctx.createBufferSource(); src.buffer = des.result; src.connect(SN.buses.voz.input); src.start(); } }, '▶ Escuchar'),
            el('button', { class: 'btn', onclick: () => { if (src) try { src.stop(); } catch (e) { /* */ } } }, '■')),
          el('h4', { class: 'mini' }, 'Procesos de voz'),
          el('div', { class: 'gen-actions wrap' }, proc('vozNarrador', 'Narrador'), proc('vozCelestial', 'Celestial'), proc('vozTinieblas', 'Tinieblas'), proc('vozFuera', 'Fuera de escena'), proc('vozEco', 'Eco')),
          el('div', { class: 'gen-actions wrap' }, tgt, el('button', { class: 'btn primary', onclick: () => assignResult('Narración') }, 'Asignar'), el('button', { class: 'btn', onclick: () => resultToArrangement({ name: 'Narración', role: 'voz' }) }, '→ Arreglo')))));
    renderTakes();
    requestAnimationFrame(() => drawPreview(cv, des.result));
  }

  /* =================== VISTA FUNCIÓN (reproductor de cues) =================== */
  const show = { standby: 0, active: [], log: [], sel: null, armed: false };
  function showCues() { return P()?.cues || []; }
  function fire(c) {
    ctx.resume();
    if (c.also && window.SonoraActions) SonoraActions.run(c.also, c.alsoArg);
    if (c.osc?.trim()) sendConsole(c.osc, c.code);
    const at = new Date().toLocaleTimeString();
    if (c.action === 'silence') { silenceAll(); show.log.unshift({ code: c.code, text: 'SILENCIO absoluto', at }); return; }
    const b = cueBuffer(c);
    if (!b) { show.log.unshift({ code: c.code, text: isLive(c) ? 'En vivo: ' + c.effect : 'Sin audio vinculado', at, warn: !isLive(c) }); return; }
    if (c.stopAmb) show.active.filter((a) => a.role === 'amb').forEach((a) => fadeOut(a, 2));
    const src = ctx.createBufferSource(); src.buffer = b.buffer; src.loop = !!c.loop;
    const g = ctx.createGain(), role = cueRole(c), now = ctx.currentTime + 0.01, lvl = SN.dbToGain(c.levelDb || 0);
    src.connect(g); g.connect(SN.buses[role].input);
    if (c.fadeIn > 0) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(lvl, now + c.fadeIn); } else g.gain.setValueAtTime(lvl, now);
    src.start(now);
    const entry = { cue: c, src, g, role, start: now, dur: b.buffer.duration, loop: !!c.loop, name: b.name };
    if (!c.loop && c.fadeOut > 0) { g.gain.setValueAtTime(lvl, now + Math.max(0, b.buffer.duration - c.fadeOut)); g.gain.linearRampToValueAtTime(0, now + b.buffer.duration); }
    src.onended = () => { show.active = show.active.filter((x) => x !== entry); };
    show.active.push(entry);
    show.log.unshift({ code: c.code, text: c.effect, at });
    window.SonoraCollab?.broadcastCue?.(c.code);
  }
  function fadeOut(a, secs = 2) {
    const now = ctx.currentTime; a.g.gain.cancelScheduledValues(now); a.g.gain.setValueAtTime(a.g.gain.value, now); a.g.gain.linearRampToValueAtTime(0, now + secs);
    try { a.src.stop(now + secs + 0.05); } catch (e) { /* */ }
    a.fading = true;
  }
  function stopNow(a) { try { a.src.stop(); } catch (e) { /* */ } a.g.disconnect(); }
  function silenceAll() {
    show.active.forEach(stopNow); show.active = [];
    window.SonoraLauncher?.panic();
    window.SonoraLive?.panicNow?.(); // un solo PÁNICO para Función y Live
    if (S.playing) SN.pause();
    if (playing) { try { playing.src.stop(); } catch (e) { /* */ } playing = null; }
  }
  let lastGo = 0;
  function go() {
    const list = showCues(); if (!list.length) return;
    const now = performance.now(); if (now - lastGo < 250) return; lastGo = now; // protección contra doble GO
    document.activeElement?.blur?.();
    if (!can('show') && !can('production')) return toast('No tienes permiso para operar la función');
    const c = list[show.standby]; if (!c) return;
    fire(c);
    show.standby = Math.min(list.length, show.standby + 1);
    if (c.auto && list[show.standby]) setTimeout(go, 30);
    renderShow();
  }
  function renderShow() {
    const box = $('#view-show'); box.innerHTML = '';
    const list = showCues();
    // Función = lanzador por capas (arriba) + lista de cues con GO (abajo)
    const launcher = window.SonoraLauncher ? SonoraLauncher.panel() : null;
    if (!list.length) { box.append(...[launcher, el('div', { class: 'empty-state' }, el('h2', {}, 'No hay cues'), el('p', {}, 'Usa el lanzador de arriba, o carga un guion técnico en Producción para tener la lista de cues con GO.'))].filter(Boolean)); return; }
    const sb = list[show.standby], p = P();
    const next = el('div', { class: 'standby' + (sb && p.keyChain.includes(sb.code) ? ' key' : '') + (sb?.action === 'silence' ? ' silence' : '') });
    if (sb) {
      const b = cueBuffer(sb);
      next.append(...[
        el('div', { class: 'sb-top' }, el('span', { class: 'eyebrow' }, 'En espera · siguiente GO'), p.keyChain.includes(sb.code) ? el('span', { class: 'keybadge' }, 'Cadena clave: del choque al nacimiento') : null),
        el('div', { class: 'sb-code' }, sb.code, el('span', {}, `Escena ${sb.scene}`)),
        el('div', { class: 'sb-trigger' }, el('small', {}, 'Disparo'), sb.trigger),
        el('div', { class: 'sb-effect' }, sb.effect),
        el('div', { class: 'sb-meta' },
          el('span', { class: 'exec ' + (sb.action === 'silence' ? 'silence' : isLive(sb) ? 'live' : /Mixto/.test(sb.exec) ? 'mix' : 'track') }, sb.action === 'silence' ? 'SILENCIO · corta todo' : sb.exec),
          el('span', {}, sb.loc),
          b ? el('span', { class: 'mono' }, `${b.name} · ${fmtDur(b.buffer.duration)}`) : !isLive(sb) && sb.action !== 'silence' ? el('span', { class: 'warn' }, '⚠ Sin audio vinculado') : null),
        sb.notes ? el('div', { class: 'sb-rule' }, sb.notes) : null,
        list[show.standby + 1] ? el('div', { class: 'sb-after' }, el('small', {}, 'Después'), el('b', { class: 'mono' }, list[show.standby + 1].code), ' · ', list[show.standby + 1].trigger) : null].filter(Boolean));
    } else next.append(el('div', { class: 'sb-code' }, 'Fin de la lista'), el('p', {}, 'Todas las cues se han disparado.'));
    const goBtn = el('button', { class: 'go-btn', onclick: go, disabled: !sb }, el('b', {}, 'GO'), el('span', {}, 'Espacio'));
    const ctrls = el('div', { class: 'show-ctrls' },
      el('button', { class: 'btn', onclick: () => { show.standby = Math.max(0, show.standby - 1); renderShow(); } }, '↑ Anterior'),
      el('button', { class: 'btn', onclick: () => { show.standby = Math.min(list.length - 1, show.standby + 1); renderShow(); } }, '↓ Saltar'),
      el('button', { class: 'btn', title: 'Fundir todo en 3 s (Esc)', onclick: () => { show.active.forEach((a) => fadeOut(a, 3)); window.SonoraLauncher?.stopAll(3); } }, 'Fundir todo'),
      el('button', { class: 'btn danger' + (Date.now() - (show.panicArm || 0) < 1500 ? ' armed' : ''), title: 'Cortar todo al instante: dos pulsaciones (o Shift+Esc). Corta también Live y los pads.', onclick: () => { const t = Date.now(); if (t - (show.panicArm || 0) < 1500) { show.panicArm = 0; silenceAll(); toast('PÁNICO: todo en silencio'); } else { show.panicArm = t; toast('PÁNICO: pulsa otra vez para cortar todo'); } renderShow(); } }, 'PÁNICO'));
    const activeBox = el('div', { class: 'active-list' }, el('h4', { class: 'mini' }, 'Sonando'));
    const act = el('div', { class: 'active-items' }); activeBox.append(act);
    const logBox = el('div', { class: 'show-log' }, el('h4', { class: 'mini' }, 'Registro'), show.log.slice(0, 12).map((l) => el('div', { class: 'log-row' + (l.warn ? ' warn' : '') }, el('span', { class: 'mono' }, l.at), el('b', {}, l.code), el('span', {}, l.text))));
    const left = el('div', { class: 'show-left' }, next, el('div', { class: 'go-row' }, goBtn, ctrls), activeBox, logBox);
    // lista
    const table = el('div', { class: 'cue-list' });
    let scene = null;
    list.forEach((c, i) => {
      if (c.scene !== scene) { scene = c.scene; const s = p.scenes.find((x) => x.code === scene); table.append(el('div', { class: 'cue-scene' }, el('b', {}, `Esc. ${scene}`), s ? s.name : '')); }
      const b = cueBuffer(c);
      const row = el('div', { class: 'cue-row' + (i === show.standby ? ' standby' : '') + (i < show.standby ? ' done' : '') + (show.sel === c.code ? ' sel' : '') + (p.keyChain.includes(c.code) ? ' key' : '') + (c.action === 'silence' ? ' silence' : ''), 'data-i': i },
        el('span', { class: 'cnum mono' }, c.code),
        el('span', { class: 'ctrig' }, c.trigger, el('small', {}, c.effect)),
        el('span', { class: 'cexec ' + (c.action === 'silence' ? 'silence' : isLive(c) ? 'live' : /Mixto/.test(c.exec) ? 'mix' : 'track') }, c.action === 'silence' ? 'SIL' : isLive(c) ? 'VIVO' : /Mixto/.test(c.exec) ? 'MIX' : 'PISTA'),
        el('span', { class: 'caudio' + (b ? ' ok' : '') }, c.action === 'silence' ? '—' : b ? '●' : isLive(c) ? '' : '○'),
        el('span', { class: 'cflags' }, c.loop ? '⟲' : '', c.auto ? '↧' : ''));
      row.onclick = () => { show.sel = c.code; renderShow(); };
      row.ondblclick = () => { show.standby = i; renderShow(); };
      table.append(row);
    });
    const insp = renderInspector();
    const need = list.filter((c) => !isLive(c) && c.action !== 'silence'), ready = need.filter((c) => cueBuffer(c));
    const readiness = el('span', { class: 'readiness' + (ready.length === need.length ? ' ok' : ''), title: 'Cues de pista con audio vinculado' }, `${ready.length}/${need.length} con audio`);
    const pads = window.SonoraPads ? el('details', { class: 'show-pads', open: !!show.padsOpen, ontoggle: (e) => { show.padsOpen = e.target.open; } }, el('summary', {}, 'Pads de efectos (opcional)'), SonoraPads.panel()) : null;
    box.append(...[launcher, el('div', { class: 'show-cols' }, left, el('div', { class: 'show-mid' }, el('div', { class: 'cue-list-head' }, el('h3', {}, 'Lista de cues'), readiness, el('span', { class: 'hint' }, 'Clic: editar · Doble clic: poner en espera'), el('span', { class: 'grow' }),
      el('button', { class: 'btn small', onclick: addCue, disabled: !can('production') }, '+ Cue')), table), el('div', { class: 'show-right' }, insp, pads))].filter(Boolean));
    const sbRow = table.querySelector('.cue-row.standby'); if (sbRow) sbRow.scrollIntoView({ block: 'center' });
    show.actEl = act;
    updateActive();
  }
  function renderInspector() {
    const c = show.sel && cue(show.sel);
    const box = el('aside', { class: 'inspector' });
    if (!c) { box.append(el('h4', { class: 'mini' }, 'Inspector'), el('p', { class: 'hint' }, 'Selecciona una cue para ajustar volumen, fundidos, bucle o encadenado.')); return box; }
    const ed = can('production');
    const num = (label, k, min, max, step, unit) => {
      const i = el('input', { type: 'number', min, max, step, value: c[k] || 0, disabled: !ed });
      i.onchange = () => { SN.commit(); c[k] = +i.value; };
      return el('label', { class: 'field' }, el('span', {}, label), el('div', { class: 'with-unit' }, i, el('em', {}, unit)));
    };
    const chk = (label, k, hint) => { const i = el('input', { type: 'checkbox', checked: !!c[k], disabled: !ed }); i.onchange = () => { SN.commit(); c[k] = i.checked; renderShow(); }; return el('label', { class: 'check', title: hint }, i, label); };
    const src = el('select', { disabled: !ed }, el('option', { value: '' }, c.bufferId ? 'Audio propio de la cue' : '— Ninguno —'), P().assets.map((a) => el('option', { value: a.code, selected: c.asset === a.code }, `${a.code} · ${a.name}`)));
    src.onchange = () => { SN.commit(); c.asset = src.value || null; renderShow(); };
    const a = c.asset && asset(c.asset);
    box.append(...[el('h4', { class: 'mini' }, 'Inspector'), el('div', { class: 'insp-code' }, c.code), el('p', {}, c.effect),
      el('label', { class: 'field' }, el('span', {}, 'Origen del audio'), src),
      a?.variants?.length ? (() => { const v = el('select', { disabled: !ed }, a.variants.map((x, i) => el('option', { value: i, selected: (c.variant || 0) === i }, x.label))); v.onchange = () => { SN.commit(); c.variant = +v.value; }; return el('label', { class: 'field' }, el('span', {}, 'Variante'), v); })() : null,
      audioRow(c, 'cue'),
      el('div', { class: 'grid2' }, num('Volumen', 'levelDb', -40, 12, 0.5, 'dB'), num('Fade in', 'fadeIn', 0, 20, 0.1, 's'), num('Fade out', 'fadeOut', 0, 20, 0.1, 's')),
      chk('Bucle (ambientes)', 'loop', 'Repite hasta que otra cue lo funda o lo pares'),
      chk('Fundir ambientes anteriores', 'stopAmb', 'Al disparar, los ambientes que suenan se funden en 2 s'),
      chk('Continuar con la siguiente', 'auto', 'Dispara la siguiente cue inmediatamente'),
      alsoField(c, ed),
      oscField(c, ed),
      el('div', { class: 'insp-actions' }, el('button', { class: 'btn small', onclick: () => fire(c) }, '▶ Probar'), ed ? el('button', { class: 'btn small ghost', onclick: () => { if (!confirm(`¿Eliminar ${c.code} de la lista?`)) return; SN.commit(); P().cues = P().cues.filter((x) => x !== c); show.sel = null; renderShow(); } }, 'Eliminar') : null)].filter(Boolean));
    return box;
  }
  /* --- Control Send: mensajes OSC a la consola al disparar la cue (vía el servidor) --- */
  async function sendConsole(text, code) {
    const C = window.SonoraCollab; if (!C?.online?.()) { toast('OSC a la consola: abre Sonora con el servidor'); return; }
    try { const r = await C.api('/api/console/send', { method: 'POST', body: JSON.stringify({ lines: text }) }); show.log.unshift({ code: code || 'OSC', text: `Consola: ${r.sent} mensaje(s)`, at: new Date().toLocaleTimeString() }); }
    catch (e) { show.log.unshift({ code: code || 'OSC', text: 'Consola: ' + e.message, at: new Date().toLocaleTimeString(), warn: true }); }
  }
  function oscField(c, ed) {
    const ta = el('textarea', { rows: 2, disabled: !ed, placeholder: '/ch/01/mix/on 0\n/main/st/mix/fader 0.75', class: 'osc-lines' }); ta.value = c.osc || '';
    ta.addEventListener('keydown', (e) => e.stopPropagation());
    ta.onchange = () => { SN.commit(); c.osc = ta.value; };
    return el('label', { class: 'field' }, el('span', {}, 'Al disparar, enviar a la consola (OSC, una línea por mensaje)'), ta,
      el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: (e) => { e.preventDefault(); if (ta.value.trim()) sendConsole(ta.value, c.code); } }, 'Probar envío'), el('button', { class: 'btn small ghost', onclick: (e) => { e.preventDefault(); openConsole(); } }, '🎚 Consola…')));
  }
  async function openConsole() {
    const C = window.SonoraCollab; if (!C?.online?.()) return toast('La consola se configura con Sonora abierto desde su servidor');
    let cfg = { host: '', port: 10023, model: 'x32' }; try { cfg = await C.api('/api/console'); } catch (e) { /* */ }
    const host = el('input', { value: cfg.host, placeholder: '192.168.1.50' }), port = el('input', { type: 'number', value: cfg.port, style: 'width:90px' });
    const model = el('select', {}, [['x32', 'Behringer X32 / Midas M32 (OSC, puerto 10023)'], ['xr', 'Behringer XR18 / XR12 (OSC, puerto 10024)'], ['otra', 'Otra consola con OSC']].map(([v, n]) => el('option', { value: v, selected: cfg.model === v }, n)));
    model.onchange = () => { port.value = model.value === 'xr' ? 10024 : model.value === 'x32' ? 10023 : port.value; };
    [host, port].forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
    const msg = el('p', { class: 'hint' }, 'La PC y la consola deben estar en la misma red (cable o Wi‑Fi del router). Las PreSonus StudioLive no usan este protocolo: con ellas, usa los cues MIDI de Live.');
    const m = el('div', { class: 'modal' }, el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Consola de audio (OSC)'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')),
      el('div', { class: 'np-box' }, el('label', {}, el('span', {}, 'Modelo'), model), el('label', {}, el('span', {}, 'IP de la consola'), host), el('label', {}, el('span', {}, 'Puerto'), port), msg,
        el('div', { class: 'row-form' }, el('button', { class: 'btn primary', onclick: async () => { try { await C.api('/api/console', { method: 'POST', body: JSON.stringify({ host: host.value, port: +port.value, model: model.value }) }); toast('Consola guardada'); m.remove(); } catch (e) { msg.textContent = e.message; } } }, 'Guardar'),
          el('button', { class: 'btn', onclick: async () => { try { await C.api('/api/console/send', { method: 'POST', body: JSON.stringify({ lines: '/xinfo' }) }); msg.textContent = 'Enviado /xinfo (consulta inofensiva). Si la consola está en la red, lo recibe.'; } catch (e) { msg.textContent = e.message; } } }, 'Enviar prueba')))));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); }); m.addEventListener('keydown', (e) => e.stopPropagation()); document.body.append(m);
  }
  /** Acción adicional al disparar la cue: salta de sección en Live, toca un pad, etc. */
  function alsoField(c, ed) {
    const A = window.SonoraActions; if (!A) return null;
    const list = A.list().filter((a) => a.run && !a.id.startsWith('cue-') && a.id !== 'none');
    const s = el('select', { disabled: !ed }, el('option', { value: '' }, '— Nada —'), list.map((a) => el('option', { value: a.id, selected: c.also === a.id }, a.name)));
    s.onchange = () => { SN.commit(); c.also = s.value || null; c.alsoArg = null; renderShow(); };
    const a = c.also && A.actions.get(c.also);
    let arg = null;
    if (a?.arg) { arg = el('select', { disabled: !ed }, el('option', { value: '' }, '— elegir —'), a.arg.options().map(([v, n]) => el('option', { value: v, selected: String(c.alsoArg) === String(v) }, n))); arg.onchange = () => { SN.commit(); c.alsoArg = arg.value; }; }
    return el('label', { class: 'field' }, el('span', {}, 'Al disparar, además (Live / pads)'), s, arg);
  }
  function addCue() {
    const list = showCues(), at = Math.min(show.standby, list.length);
    const prev = list[at - 1] || list[0];
    const code = prompt('Código de la nueva cue (por ejemplo AMB-01A o FX-02b):', 'Q-' + (list.length + 1)); if (!code) return;
    SN.commit();
    const c = { id: code, code, scene: prev?.scene || 'I', trigger: 'Definir disparo', effect: 'Nueva cue', bank: '', exec: 'Pista', loc: 'Frente', recipe: null, action: 'play', asset: null, bufferId: null, levelDb: 0, fadeIn: 0, fadeOut: 0, loop: false, auto: false, notes: 'Añadida por el equipo', status: 'pendiente', owner: '' };
    list.splice(at, 0, c); show.sel = code; renderShow();
  }
  function updateActive() {
    const act = show.actEl; if (!act || S.view !== 'show') return;
    act.innerHTML = '';
    if (!show.active.length) act.append(el('div', { class: 'empty-small' }, 'Nada suena'));
    const now = ctx.currentTime;
    show.active.forEach((a) => {
      const t = Math.max(0, now - a.start), pct = a.loop ? ((t % a.dur) / a.dur) * 100 : Math.min(100, (t / a.dur) * 100), r = roleOf(a.role);
      act.append(el('div', { class: 'act-row' + (a.fading ? ' fading' : ''), style: `--rc:${r.color}` },
        el('span', { class: 'code' }, a.cue.code), el('span', { class: 'an' }, a.name), el('span', { class: 'mono' }, a.loop ? '⟲ ' + fmtDur(t) : fmtDur(Math.max(0, a.dur - t))),
        el('button', { class: 'icon-btn', title: 'Fundir 2 s', onclick: () => fadeOut(a, 2) }, '↘'),
        el('i', { class: 'prog', style: `width:${pct}%` })));
    });
  }
  setInterval(() => { if (S.view === 'show') updateActive(); }, 200);
  function showKey(e) {
    if (e.key === ' ') { e.preventDefault(); go(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); if (e.shiftKey) silenceAll(); else { show.active.forEach((a) => fadeOut(a, 3)); window.SonoraLauncher?.stopAll(3); } renderShow(); return true; }
    if (e.key === 'ArrowDown') { e.preventDefault(); show.standby = Math.min(showCues().length - 1, show.standby + 1); renderShow(); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); show.standby = Math.max(0, show.standby - 1); renderShow(); return true; }
    return false;
  }

  /* =================== registro de vistas y arranque =================== */
  SN.Views.production = { render: renderProduction };
  SN.Views.design = { render: renderDesign };
  SN.Views.show = { render: renderShow, onKey: showKey };

  function buildObra() {
    const order = ['score', 'soundtrack', 'amb', 'foley', 'walla', 'voz', 'sfx'];
    const names = { score: 'Leitmotivs', soundtrack: 'Soundtrack', amb: 'Ambientes', foley: 'Foley', walla: 'Walla', voz: 'Voz · Narración', sfx: 'SFX · Diseño' };
    order.forEach((r) => SN.createTrack(names[r], { role: r, color: roleOf(r).color, volDb: r === 'amb' || r === 'walla' ? -12 : -4 }));
    S.production = ObraTemplate.create();
    S.selTrack = S.tracks[0].id;
  }
  let startMode = 'obra';
  SN.Hooks.beforeStart = async (ids, buildDemo) => {
    if (window.SonoraCollab?.hasRemoteProject?.()) return window.SonoraCollab.loadRemoteProject();
    if (startMode === 'demo') { buildDemo(ids); S.production = ObraTemplate.create(); } else buildObra();
    if (window.SonoraCollab?.publishInitial) await window.SonoraCollab.publishInitial();
  };
  document.getElementById('btn-demo')?.addEventListener('click', () => { startMode = 'demo'; document.getElementById('btn-start').click(); });
  window.SonoraProduction = { sendConsole, openConsole, openDesign, cueBuffer, cueRole, fire, go, silenceAll, quickGenerate, buildObra, show };
})();
