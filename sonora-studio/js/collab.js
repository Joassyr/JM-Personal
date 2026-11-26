'use strict';
/* =========================================================================
 * SOLI — Colaboración en tiempo real
 *  Con servidor (node server/server.js): inicio de sesión, roles y permisos,
 *  sincronización por pista, audio compartido, presencia, chat, escucha
 *  conjunta y panel de administración.
 *  Sin servidor (abriendo index.html): guardar/abrir proyecto en archivo.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, $$, toast, ROLES } = SN;
  const C = { online: false, me: null, users: [], onlineUsers: [], ws: null, token: null, last: { tracks: {}, order: '', master: '', buses: '', production: '', bpm: 0, sig: 0 }, applying: false, follow: false, remote: null, uploaded: new Set(), pendingRender: false, pointerDown: false, chat: [], unread: 0 };
  const PERM_LABEL = { arrange: 'Editar arreglo y clips', allTracks: 'Todas las pistas (si no, solo las asignadas)', createTracks: 'Crear y borrar pistas', mix: 'Mezcla y buses', master: 'Máster y tempo', production: 'Plan de producción', show: 'Operar la función', upload: 'Subir audio' };
  const ROLE_LABEL = { admin: 'Administrador', productor: 'Productor', musico: 'Músico', operador: 'Operador de función', oyente: 'Oyente' };
  const api = async (path, opts = {}) => {
    const r = await fetch(path, { ...opts, headers: { ...(opts.body && !(opts.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...(C.token ? { Authorization: 'Bearer ' + C.token } : {}), ...(opts.headers || {}) }, credentials: 'same-origin' });
    const isJson = (r.headers.get('content-type') || '').includes('json');
    const data = isJson ? await r.json() : r;
    if (!r.ok) throw new Error(data.error || 'Error ' + r.status);
    return data;
  };
  const SYNC_KEYS = ['master', 'buses', 'production', 'live', 'pads', 'sampler', 'funcion', 'partitura'];
  const isAdmin = () => C.me?.role === 'admin';
  const perm = (p) => !C.online || isAdmin() || !!C.me?.perms?.[p];

  /* =================== permisos hacia la app =================== */
  SN.Hooks.can = perm;
  SN.Hooks.canCreate = () => perm('createTracks');
  SN.Hooks.canEdit = (t) => !C.online || isAdmin() || (perm('arrange') && (perm('allTracks') || (C.me.tracks || []).includes(t.id) || t.createdBy === C.me.id));
  SN.Hooks.presenceFor = (trackId) => {
    const xs = C.onlineUsers.filter((u) => u.id !== C.me?.id && u.track === trackId);
    return xs.length ? el('span', { class: 'presence' }, xs.map((u) => el('i', { style: `--uc:${u.color}`, title: `${u.name} está en esta pista` }, initials(u.name)))) : null;
  };
  const initials = (n) => n.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();

  /* =================== audio compartido =================== */
  SN.Hooks.bufferAdded = (id) => {
    if (!C.online || C.applying || id.startsWith('lib:') || C.uploaded.has(id) || !perm('upload')) return;
    C.uploaded.add(id);
    const b = S.buffers[id];
    setTimeout(async () => {
      try {
        const blob = Engine.encodeWav(b.buffer, b.cat === 'Grabaciones' ? 24 : 16);
        await api(`/api/audio/${encodeURIComponent(id)}?name=${encodeURIComponent(b.name)}&cat=${encodeURIComponent(b.cat)}`, { method: 'PUT', body: blob, headers: { 'Content-Type': 'audio/wav' } });
        setSync('ok');
      } catch (e) { C.uploaded.delete(id); toast('No se pudo subir el audio: ' + e.message); }
    }, 0);
  };
  const fetching = new Map(), missing = new Set(), retries = new Map();
  async function retryMissing(id) {
    const n = (retries.get(id) || 0) + 1; retries.set(id, n);
    if (n > 8) return;
    missing.delete(id); await ensureBuffer(id);
    if (S.buffers[id]) { retries.delete(id); scheduleRender(); }
  }
  function ensureBuffer(id) {
    if (!id || S.buffers[id]) return Promise.resolve();
    if (id.startsWith('lib:')) { const bpm = +id.split('@')[1]; return SN.loadLibraryAt(bpm); }
    if (!C.online) return Promise.resolve();
    if (fetching.has(id)) return fetching.get(id);
    const pr = (async () => {
      try {
        const r = await fetch(`/api/audio/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
        if (!r.ok) throw new Error(r.status);
        const name = decodeURIComponent(r.headers.get('X-Soli-Name') || id), cat = decodeURIComponent(r.headers.get('X-Soli-Cat') || 'Equipo');
        const buf = await SN.ctx.decodeAudioData(await r.arrayBuffer());
        C.applying = true; SN.addBuffer(name, buf, cat, cat === 'Ediciones', id); C.applying = false;
        C.uploaded.add(id);
      } catch (e) {
        // el audio puede estar subiéndose todavía: se reintenta al recibir el aviso del servidor o tras una espera
        fetching.delete(id); missing.add(id);
        setTimeout(() => { if (missing.has(id)) retryMissing(id); }, 3000);
      }
    })();
    fetching.set(id, pr);
    return pr;
  }
  function referencedBuffers(doc) { // una pista borrada llega como null: se salta
    const ids = new Set();
    Object.values(doc.tracks || {}).filter(Boolean).forEach((t) => { (t.clips || []).forEach((c) => { ids.add(c.bufferId); (c.versions || []).forEach((v) => ids.add(v.bufferId)); }); (t.slots || []).forEach((s) => s && ids.add(s.bufferId)); });
    const p = doc.production;
    if (p) (p.cues || []).filter(Boolean).forEach((c) => (c.subs || []).forEach((s) => s && s.bufferId && ids.add(s.bufferId))); // audios de las sub-cues (T2-09)
    if (p) { [...(p.assets || []), ...(p.cues || [])].filter(Boolean).forEach((x) => { if (x.bufferId) ids.add(x.bufferId); (x.variants || []).forEach((v) => v.bufferId && ids.add(v.bufferId)); }); }
    return [...ids].filter(Boolean);
  }
  async function ensureAll(doc) {
    const ids = referencedBuffers(doc);
    await Promise.all(ids.map(ensureBuffer));
  }

  /* =================== aplicar estado remoto =================== */
  function applyTracks(map, order) {
    for (const [id, data] of Object.entries(map || {})) {
      const cur = SN.getTrack(id);
      if (!data) { if (cur) { SN.ch(cur)?.disconnect(); SN.channels.delete(id); S.tracks = S.tracks.filter((x) => x !== cur); } delete C.last.tracks[id]; continue; }
      if (cur) Object.assign(cur, data);
      else S.tracks.push({ ...data, arm: false, session: null });
      const t = SN.getTrack(id); SN.attachChannel(t); SN.applyTrack(t);
      C.last.tracks[id] = JSON.stringify(SN.serializeTrack(t));
    }
    if (order) { const pos = new Map(order.map((id, i) => [id, i])); S.tracks.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9)); C.last.order = S.tracks.map((t) => t.id).join(','); }
    SN.applyAll();
  }
  /* H-03: un dato con forma inválida (de otro equipo o de una copia dañada) se ignora con aviso visible
   * y se conserva el último estado válido: Live y Función nunca reciben, por ejemplo, un número en lugar de un objeto. */
  const OBJ_KEYS = ['master', 'buses', 'production', 'live', 'pads', 'sampler', 'funcion', 'partitura'];
  const NAMES = { master: 'Máster', buses: 'buses', production: 'Producción', live: 'Live', pads: 'pads', sampler: 'sampler', funcion: 'Función', partitura: 'Partitura', bpm: 'tempo', sig: 'compás' };
  function cleanDoc(doc, where) {
    if (!doc || typeof doc !== 'object') return {};
    const out = { ...doc }, bad = [];
    for (const k of OBJ_KEYS) if (k in out && out[k] !== null && (typeof out[k] !== 'object' || Array.isArray(out[k]))) { bad.push(k); delete out[k]; }
    if ('bpm' in out && !(typeof out.bpm === 'number' && out.bpm >= 20 && out.bpm <= 999)) { bad.push('bpm'); delete out.bpm; }
    if ('sig' in out && !(Number.isInteger(out.sig) && out.sig >= 1 && out.sig <= 32)) { bad.push('sig'); delete out.sig; }
    if (out.tracks && typeof out.tracks === 'object') { const tr = {}; for (const [id, t] of Object.entries(out.tracks)) { if (t === null || (t && typeof t === 'object' && !Array.isArray(t) && (t.clips === undefined || Array.isArray(t.clips)))) tr[id] = t; else bad.push('pista ' + id); } out.tracks = tr; }
    if (bad.length) { const msg = `Se ignoraron datos dañados (${where}): ${bad.map((k) => NAMES[k] || k).join(', ')}. Se conserva lo anterior.`; console.warn(msg); toast(msg); window.SonoraLog?.add?.('datos', msg); }
    return out;
  }
  async function applyOps(ops, fromName) {
    ops = cleanDoc(ops, fromName ? 'cambio de ' + fromName : 'servidor');
    C.applying = true;
    try {
      if (ops.bpm && ops.bpm !== S.bpm) { S.bpm = ops.bpm; $('#bpm').value = S.bpm; C.last.bpm = S.bpm; }
      if (ops.sig) { S.sig = ops.sig; $('#sig').value = S.sig; C.last.sig = S.sig; }
      if ('tracks' in ops || ops.order) applyTracks(ops.tracks || {}, ops.order);
      if (ops.master) { S.master = ops.master; SN.master.apply(S.master); C.last.master = JSON.stringify(S.master); }
      if (ops.buses) { S.buses = ops.buses; SN.applyBuses(); C.last.buses = JSON.stringify(S.buses); }
      if (ops.production) { S.production = ops.production; C.last.production = JSON.stringify(S.production); }
      ['live', 'pads', 'sampler', 'funcion', 'partitura'].forEach((k) => { if (k in ops) { S[k] = ops[k]; C.last[k] = JSON.stringify(S[k] ?? null); } });
      SN.Hooks.restored();
    } finally { C.applying = false; }
    await ensureAll({ tracks: ops.tracks || {}, production: ops.production });
    if (S.playing && ops.tracks) SN.restartPlayback();
    scheduleRender();
  }
  function scheduleRender() {
    if (C.pointerDown || document.activeElement?.isContentEditable || (document.activeElement?.tagName === 'INPUT' && document.activeElement.type !== 'range')) { C.pendingRender = true; return; }
    C.pendingRender = false; SN.renderAll(); SN.renderLibrary();
  }
  addEventListener('pointerdown', () => { C.pointerDown = true; }, true);
  addEventListener('pointerup', () => { C.pointerDown = false; if (C.pendingRender) setTimeout(scheduleRender, 50); }, true);
  addEventListener('focusout', () => { if (C.pendingRender) setTimeout(scheduleRender, 50); });

  /* =================== enviar cambios locales =================== */
  function diff() {
    const ops = {}; let any = false;
    const seen = new Set();
    for (const t of S.tracks) {
      seen.add(t.id);
      if (C.online && !t.createdBy && C.me) t.createdBy = C.me.id;
      const j = JSON.stringify(SN.serializeTrack(t));
      if (C.last.tracks[t.id] !== j) { (ops.tracks = ops.tracks || {})[t.id] = JSON.parse(j); C.last.tracks[t.id] = j; any = true; }
    }
    for (const id of Object.keys(C.last.tracks)) if (!seen.has(id)) { (ops.tracks = ops.tracks || {})[id] = null; delete C.last.tracks[id]; any = true; }
    const order = S.tracks.map((t) => t.id).join(',');
    if (order !== C.last.order && perm('allTracks')) { ops.order = S.tracks.map((t) => t.id); C.last.order = order; any = true; }
    for (const k of SYNC_KEYS) { const j = JSON.stringify(S[k] ?? null); if (j !== C.last[k]) { ops[k] = S[k]; C.last[k] = j; any = true; } }
    for (const k of ['bpm', 'sig']) if (S[k] !== C.last[k]) { ops[k] = S[k]; C.last[k] = S[k]; any = true; }
    return any ? ops : null;
  }
  function snapshotLast() {
    C.last.tracks = {}; S.tracks.forEach((t) => { C.last.tracks[t.id] = JSON.stringify(SN.serializeTrack(t)); });
    C.last.order = S.tracks.map((t) => t.id).join(','); SYNC_KEYS.forEach((k) => { C.last[k] = JSON.stringify(S[k] ?? null); }); C.last.bpm = S.bpm; C.last.sig = S.sig;
  }
  setInterval(() => {
    if (!C.online || !C.ws || C.ws.readyState !== 1 || C.applying || !C.started) return;
    const ops = diff(); if (ops) { C.ws.send(JSON.stringify({ t: 'patch', ops })); setSync('saving'); }
  }, 300);
  let lastPresence = '';
  setInterval(() => {
    if (!C.ws || C.ws.readyState !== 1) return;
    const p = JSON.stringify({ view: S.view, track: S.selTrack });
    if (p !== lastPresence) { lastPresence = p; C.ws.send(JSON.stringify({ t: 'presence', view: S.view, track: S.selTrack })); }
  }, 700);

  /* =================== WebSocket =================== */
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`); // la sesión viaja en la cookie HttpOnly
    C.ws = ws;
    ws.onopen = () => setSync('ok');
    ws.onclose = () => { setSync('off'); if (C.online) setTimeout(connect, 2000); };
    ws.onmessage = async (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'hello') { C.me = m.me; C.users = m.users; C.onlineUsers = m.online; renderPeople(); }
      else if (m.t === 'presence') { C.onlineUsers = m.online; renderPeople(); if (S.view === 'arrange') SN.renderArrange(); }
      else if (m.t === 'users') { C.users = m.users; renderPeople(); }
      else if (m.t === 'me') { C.me = m.me; renderPeople(); SN.renderAll(); toast('Tus permisos cambiaron'); }
      else if (m.t === 'patch') { const who = C.users.find((u) => u.id === m.from); await applyOps(m.ops, who?.name); flashSync(who); }
      else if (m.t === 'reject') { await applyOps(m.ops); toast('Algunos cambios no se guardaron: no tienes permiso'); }
      else if (m.t === 'ack') setSync('ok');
      else if (m.t === 'audio') { if (missing.has(m.id)) retryMissing(m.id); }
      else if (m.t === 'chat') { C.chat.push(m.msg); if (!$('#chat')?.classList.contains('open') && m.msg.from !== C.me.id) { C.unread++; renderPeople(); } renderChat(); }
      else if (m.t === 'transport' && C.follow) {
        C.remoteTransport = true;
        if (m.action === 'play') { SN.seek(m.beat); SN.play(); toast(`▶ ${m.name} inició la reproducción`); }
        else if (m.action === 'pause') { SN.pause(); SN.seek(m.beat); }
        C.remoteTransport = false;
      } else if (m.t === 'cue') toast(`${m.code} disparada por ${m.name}`);
      else if (m.t === 'control') window.SonoraRemote?.execute(m);
      else if (m.t === 'reload') { C.allowLeave = true; toast(`${m.name || 'El administrador'} ${m.why || 'cambió el proyecto'}. Recargando…`); setTimeout(() => location.reload(), 1500); }
    };
  }
  SN.Hooks.transport = (action, beat) => {
    if (!C.online || !C.follow || C.remoteTransport || !C.ws || C.ws.readyState !== 1) return;
    C.ws.send(JSON.stringify({ t: 'transport', action, beat, bpm: S.bpm }));
  };

  /* =================== proyecto remoto =================== */
  async function fetchProject() { C.remote = await api('/api/project'); C.chat = C.remote.chat || []; }
  async function loadRemoteProject() {
    const doc = cleanDoc(C.remote.doc, 'proyecto del servidor');
    C.applying = true;
    S.bpm = doc.bpm || 100; S.sig = doc.sig || 4; $('#bpm').value = S.bpm; $('#sig').value = S.sig;
    if (S.bpm !== 100) await SN.loadLibraryAt(S.bpm);
    applyTracks(doc.tracks, doc.order);
    if (doc.master) { S.master = doc.master; SN.master.apply(S.master); }
    if (doc.buses) { S.buses = doc.buses; SN.applyBuses(); }
    S.production = doc.production || ObraTemplate.create();
    ['live', 'pads', 'sampler', 'funcion', 'partitura'].forEach((k) => { if (doc[k]) S[k] = doc[k]; });
    SN.Hooks.restored();
    S.selTrack = S.tracks[0]?.id || null;
    C.applying = false;
    progress('Descargando audio del equipo…');
    await ensureAll(doc);
    snapshotLast();
    if (!doc.production) C.last.production = '';
    C.started = true;
  }
  async function publishInitial() { if (!C.online) return; snapshotLast(); C.last.tracks = {}; C.last.order = ''; SYNC_KEYS.forEach((k) => { C.last[k] = ''; }); C.last.bpm = 0; C.last.sig = 0; C.started = true; }

  /* =================== UI: acceso =================== */
  function progress(t) { const s = $('#splash-progress span'); if (s) { $('#splash-progress').style.display = 'block'; s.textContent = t; } }
  function showAuth(setup) {
    const card = $('.splash-card');
    $('#splash-actions').style.display = 'none';
    const form = el('form', { class: 'auth', id: 'auth-form' },
      el('h3', {}, setup ? 'Crear la cuenta de administrador' : 'Iniciar sesión'),
      el('p', { class: 'hint' }, setup ? 'Es la primera vez que se usa este servidor. El administrador crea las cuentas del equipo y otorga permisos.' : 'Entra con la cuenta que te dio el administrador.'),
      setup ? el('label', {}, el('span', {}, 'Tu nombre'), el('input', { name: 'name', required: true, autocomplete: 'name', placeholder: 'Ej. Joás' })) : null,
      el('label', {}, el('span', {}, 'Usuario'), el('input', { name: 'username', required: true, autocomplete: 'username', autocapitalize: 'off' })),
      el('label', {}, el('span', {}, 'Contraseña'), el('input', { name: 'password', type: 'password', required: true, minlength: setup ? 6 : null, autocomplete: setup ? 'new-password' : 'current-password' })),
      el('div', { class: 'auth-err', id: 'auth-err' }),
      el('button', { class: 'btn primary big', type: 'submit' }, setup ? 'Crear y entrar' : 'Entrar'));
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(form));
      try {
        const r = await api(setup ? '/api/setup' : '/api/login', { method: 'POST', body: JSON.stringify(fd) });
        C.me = r.me; // la sesión queda en la cookie HttpOnly; el token no se guarda en el navegador (H-02)
        form.remove(); await enter();
      } catch (err) { $('#auth-err').textContent = err.message; }
    };
    card.insertBefore(form, $('#splash-progress'));
  }
  // si algo falla al entrar, se muestra el motivo y un botón para reintentar (nunca un «Conectando…» infinito)
  function enterFailed(e) {
    console.error(e); window.SonoraLog?.add('arranque', e?.message || e, e?.stack);
    progress('No se pudo abrir el proyecto: ' + (e?.message || e));
    const box = $('#splash-progress'); if (!box || box.querySelector('.retry')) return;
    box.append(el('div', { class: 'retry', style: 'margin-top:10px;display:flex;gap:8px;justify-content:center' },
      el('button', { class: 'btn primary', onclick: () => location.reload() }, 'Reintentar'),
      el('button', { class: 'btn', onclick: async (ev) => { const ok = await window.SonoraLog?.copy(); ev.target.textContent = ok ? '✓ Copiado' : '✓ Descargado'; } }, 'Copiar informe'),
      el('button', { class: 'btn', onclick: async () => { try { localStorage.removeItem('sonora_token'); await fetch('/api/logout', { method: 'POST' }); } catch (e) { /* */ } location.reload(); } }, 'Entrar de nuevo')));
  }
  async function enter() {
    const watchdog = setTimeout(() => { if ($('#splash')) enterFailed(new Error('tarda demasiado. Revisa que la ventana negra de Soli siga abierta.')); }, 90000);
    try { await enterInner(); } catch (e) { enterFailed(e); } finally { clearTimeout(watchdog); }
  }
  async function enterInner() {
    C.online = true;
    window.SonoraLayout?.reload();
    progress('Conectando con el equipo…');
    await fetchProject();
    connect();
    const users = await api('/api/users'); C.users = users.users; C.allUsers = users;
    const has = Object.keys(C.remote.doc.tracks || {}).length > 0 || !!C.remote.doc.production;
    if (has) { await SN.startApp(); }
    else if (perm('production') || isAdmin()) { $('#splash-actions').style.display = ''; $('#splash-actions .hint-first')?.remove(); $('#splash-actions').prepend(el('p', { class: 'hint hint-first' }, 'El proyecto del equipo está vacío. Elige cómo empezar:')); }
    else { progress('El proyecto aún está vacío: espera a que el productor lo cree.'); }
    renderPeople();
  }
  async function boot() {
    if (!/^https?:/.test(location.protocol)) return offlineMode();
    let st;
    try { st = await (await fetch('/api/status', { cache: 'no-store' })).json(); } catch (e) { return offlineMode(); }
    if (!st?.ok) return offlineMode();
    $('#splash-actions').style.display = 'none';
    if (!st.setupNeeded) {
      // sesión recordada por la cookie HttpOnly; un token guardado por versiones anteriores se usa una sola vez para migrar y se borra
      let legacy = null; try { legacy = localStorage.getItem('sonora_token'); localStorage.removeItem('sonora_token'); } catch (e) { /* */ }
      C.token = legacy;
      try { const r = await api('/api/me'); C.me = r.me; C.token = null; return enter(); } catch (e) { C.token = null; }
    }
    showAuth(st.setupNeeded);
  }
  function offlineMode() {
    C.online = false;
    const info = el('p', { class: 'hint offline-note' }, 'Modo local: el proyecto vive en este navegador. Para trabajar en equipo inicia el servidor (node server/server.js) y entra por su dirección.');
    $('#splash-actions')?.append(info);
    renderPeople();
    window.SonoraStore?.get('project').then((rec) => {
      if (!rec?.doc || !$('#splash-actions')) return;
      const when = new Date(rec.savedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const b = el('button', { class: 'btn primary big', id: 'btn-resume', onclick: () => { C.resume = rec; $('#btn-start').click(); } }, `Continuar «${rec.title}»`);
      $('#btn-start').classList.remove('primary'); $('#btn-start').classList.add('ghost');
      // empezar otro proyecto NO borra el guardado: se pide confirmación y se guarda una copia
      $('#btn-start').addEventListener('click', async (e) => {
        if (C.resume || C.confirmedNew) return;
        e.stopImmediatePropagation(); e.preventDefault();
        if (!confirm(`Ya tienes un proyecto guardado: «${rec.title}» (${when}).\n\nSi empiezas otro, el guardado pasa a «Copias de seguridad» y lo puedes recuperar.\n\n¿Empezar otro proyecto?`)) return;
        await pushLocalBackup(rec, 'Antes de empezar otro proyecto');
        C.confirmedNew = true; $('#btn-start').click();
      }, true);
      $('#splash-actions').prepend(b, el('p', { class: 'hint' }, `Guardado automáticamente el ${when}`));
    });
  }

  /* =================== UI: equipo, chat, administración =================== */
  let syncState = 'off';
  function setSync(s) { syncState = s; const d = $('#sync-dot'); if (d) { d.className = 'sync-dot ' + s; d.title = { ok: 'Sincronizado con el equipo', saving: 'Guardando…', off: 'Sin conexión: reintentando…' }[s] || ''; } window.SonoraLayout?.setSaveState?.(s, { ok: 'Sincronizado', saving: 'Guardando…', off: 'Sin conexión' }[s] || ''); }
  function flashSync(who) { const d = $('#sync-dot'); if (d) { d.classList.add('flash'); setTimeout(() => d.classList.remove('flash'), 600); } if (who) $('#sync-dot').title = `Último cambio: ${who.name}`; }
  function renderPeople() {
    const box = $('#people'); if (!box) return;
    box.innerHTML = '';
    const ic = (n) => window.SoliIcons.svg(n);
    const sep = () => el('span', { class: 'tb-sep', 'aria-hidden': 'true' });
    if (!C.online) {
      box.append(
        el('span', { class: 'hint', id: 'autosave-note', title: 'El proyecto se guarda solo en este navegador' }, 'Autoguardado'),
        ...projectButtons());
      window.SoliTips?.scan(box);
      return;
    }
    box.append(...projectButtons(), sep());
    box.append(el('span', { id: 'sync-dot', class: 'sync-dot ' + syncState }));
    box.append(el('button', { class: 'btn' + (C.follow ? ' on' : ''), 'aria-pressed': String(!!C.follow), title: 'Escucha conjunta: cuando alguien da Play, todos los que la tengan activa reproducen desde el mismo punto', onclick: () => { C.follow = !C.follow; renderPeople(); toast(C.follow ? 'Escucha conjunta activada' : 'Escucha conjunta desactivada'); } }, ic('headphones')));
    box.append(el('button', { class: 'btn', title: 'Chat del equipo', onclick: toggleChat }, ic('message-square'), C.unread ? el('span', { class: 'badge' }, C.unread) : null));
    if (isAdmin()) box.append(el('button', { class: 'btn', title: 'Usuarios y permisos', onclick: openAdmin }, ic('users')));
    // conectados: solo los demás (tú tienes tu propio botón a la derecha)
    const others = C.onlineUsers.filter((u) => u.id !== C.me?.id);
    if (others.length) {
      const av = el('div', { class: 'avatars', role: 'list', 'aria-label': 'Conectados' });
      others.slice(0, 5).forEach((u) => av.append(el('i', { role: 'listitem', title: `${u.name} · ${ROLE_LABEL[u.role] || u.role}${u.view ? ' · en ' + u.view : ''}`, 'aria-label': `${u.name}, conectado` }, initials(u.name))));
      if (others.length > 5) av.append(el('i', { class: 'more', role: 'listitem', title: others.slice(5).map((u) => u.name).join(', ') }, '+' + (others.length - 5)));
      box.append(sep(), av);
    }
    box.append(el('button', { class: 'btn me', title: `${C.me?.name} · ${ROLE_LABEL[C.me?.role]} (tu cuenta)`, 'aria-label': `Tu cuenta: ${C.me?.name}`, onclick: openMe }, el('i', {}, initials(C.me?.name || '?'))));
    window.SoliTips?.scan(box);
  }
  function toggleChat() {
    let d = $('#chat');
    if (!d) {
      d = el('aside', { id: 'chat', class: 'drawer' }, el('header', {}, el('h3', {}, 'Chat del equipo'), el('button', { class: 'icon-btn', onclick: toggleChat }, '✕')), el('div', { class: 'chat-list', id: 'chat-list' }));
      const inp = el('input', { placeholder: 'Escribe un mensaje… (Enter)' });
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && inp.value.trim()) { C.ws.send(JSON.stringify({ t: 'chat', text: inp.value })); inp.value = ''; } });
      d.append(el('footer', {}, inp)); document.body.append(d);
    }
    d.classList.toggle('open'); C.unread = 0; renderPeople(); renderChat();
    if (d.classList.contains('open')) d.querySelector('input').focus();
  }
  function renderChat() {
    const l = $('#chat-list'); if (!l) return;
    l.innerHTML = '';
    C.chat.slice(-80).forEach((m) => l.append(el('div', { class: 'msg' + (m.from === C.me?.id ? ' mine' : '') }, el('i', { style: `--uc:${m.color}` }, initials(m.name)), el('div', {}, el('b', {}, m.name, el('span', {}, new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))), el('p', {}, m.text)))));
    l.scrollTop = l.scrollHeight;
  }
  function modal(title, body, wide) {
    const m = el('div', { class: 'modal' }, el('div', { class: 'modal-card' + (wide ? ' wide' : '') }, el('header', { class: 'modal-head' }, el('h2', {}, title), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), body));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    m.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.append(m); return m;
  }
  function openMe() {
    const cur = el('input', { type: 'password', placeholder: 'Contraseña actual' }), nw = el('input', { type: 'password', placeholder: 'Nueva (mín. 6)' });
    const perms = Object.entries(PERM_LABEL).map(([k, n]) => el('li', { class: perm(k) ? 'yes' : 'no' }, perm(k) ? '✓ ' : '— ', n));
    modal('Mi cuenta', el('div', { class: 'me-box' },
      el('p', {}, el('b', {}, C.me.name), ` · ${ROLE_LABEL[C.me.role]} · @${C.me.username}`),
      el('h4', { class: 'mini' }, 'Mis permisos'), el('ul', { class: 'perm-list' }, perms),
      el('h4', { class: 'mini' }, 'Cambiar contraseña'), el('div', { class: 'row-form' }, cur, nw, el('button', { class: 'btn', onclick: async () => { try { await api('/api/me/password', { method: 'POST', body: JSON.stringify({ current: cur.value, password: nw.value }) }); toast('Contraseña cambiada'); cur.value = nw.value = ''; } catch (e) { toast(e.message); } } }, 'Cambiar')),
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn danger', onclick: async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); localStorage.removeItem('sonora_token'); location.reload(); } }, 'Cerrar sesión'))));
  }
  async function openAdmin() {
    const data = await api('/api/users');
    const body = el('div', { class: 'admin' });
    const m = modal('Equipo, roles y permisos', body, true);
    const render = (d) => {
      body.innerHTML = '';
      const form = el('form', { class: 'row-form new-user' },
        el('input', { name: 'name', placeholder: 'Nombre', required: true }), el('input', { name: 'username', placeholder: 'Usuario', required: true, autocapitalize: 'off' }),
        el('input', { name: 'password', placeholder: 'Contraseña inicial', required: true, minlength: 6 }),
        el('select', { name: 'role' }, d.roles.map((r) => el('option', { value: r, selected: r === 'musico' }, ROLE_LABEL[r]))),
        el('button', { class: 'btn primary', type: 'submit' }, '+ Crear usuario'));
      form.onsubmit = async (e) => { e.preventDefault(); try { await api('/api/users', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) }); toast('✓ Usuario creado'); render(await api('/api/users')); } catch (err) { toast(err.message); } };
      body.append(el('p', { class: 'hint' }, 'Cada rol trae permisos por defecto; puedes ajustarlos uno por uno. Un músico sin «Todas las pistas» solo edita las pistas que crea y las que le asignes aquí.'), form);
      const tbl = el('div', { class: 'users' });
      d.users.forEach((u) => {
        const save = async (patch) => { try { await api('/api/users/' + u.id, { method: 'PATCH', body: JSON.stringify(patch) }); render(await api('/api/users')); } catch (e) { toast(e.message); } };
        const role = el('select', {}, d.roles.map((r) => el('option', { value: r, selected: r === u.role }, ROLE_LABEL[r])));
        role.onchange = () => save({ role: role.value });
        const perms = el('div', { class: 'perm-grid' }, d.perms.map((k) => {
          const i = el('input', { type: 'checkbox', checked: u.role === 'admin' || !!u.perms?.[k], disabled: u.role === 'admin' });
          i.onchange = () => save({ perms: { ...u.perms, [k]: i.checked } });
          return el('label', { class: 'check' }, i, PERM_LABEL[k]);
        }));
        const tracks = el('div', { class: 'track-assign' }, el('span', { class: 'mini' }, 'Pistas asignadas'), S.tracks.map((t) => {
          const on = (u.tracks || []).includes(t.id);
          return el('button', { class: 'chip' + (on ? ' on' : ''), style: `--sc:${t.color}`, 'aria-pressed': on ? 'true' : 'false', onclick: () => save({ tracks: on ? u.tracks.filter((x) => x !== t.id) : [...(u.tracks || []), t.id] }) }, (on ? '✓ ' : '') + t.name);
        }));
        tbl.append(el('article', { class: 'ucard', style: `--uc:${u.color}` },
          el('header', {}, el('i', {}, initials(u.name)), el('div', {}, el('b', {}, u.name), el('span', {}, '@' + u.username)), role,
            el('button', { class: 'btn small ghost', onclick: () => { const pw = prompt(`Nueva contraseña para ${u.name} (mín. 6)`); if (pw) save({ password: pw }); } }, 'Restablecer contraseña'),
            u.id !== C.me.id ? el('button', { class: 'btn small danger', onclick: async () => { if (!confirm(`¿Eliminar a ${u.name}?`)) return; try { await api('/api/users/' + u.id, { method: 'DELETE' }); render(await api('/api/users')); } catch (e) { toast(e.message); } } }, 'Eliminar') : null),
          perms, u.role !== 'admin' && !u.perms?.allTracks ? tracks : null));
      });
      body.append(tbl);
    };
    render(data);
    return m;
  }

  /* =================== archivo local (modo sin servidor) =================== */
  function b64(buf) { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
  async function saveFile() {
    toast('Preparando archivo…');
    const doc = { bpm: S.bpm, sig: S.sig, tracks: Object.fromEntries(S.tracks.map((t) => [t.id, SN.serializeTrack(t)])), order: S.tracks.map((t) => t.id), master: S.master, buses: S.buses, production: S.production, live: S.live, pads: S.pads, sampler: S.sampler, funcion: S.funcion, partitura: S.partitura };
    const audio = {};
    for (const id of liveBuffers(doc)) { if (id.startsWith('lib:') || !S.buffers[id]) continue; const b = S.buffers[id]; audio[id] = { name: b.name, cat: b.cat, wav: b64(await Engine.encodeWav(b.buffer).arrayBuffer()) }; }
    const name = (S.production?.title || 'proyecto').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.soli';
    SN.download(new Blob([JSON.stringify({ format: 'sonora-1', doc, audio })], { type: 'application/json' }), name);
    toast('✓ Proyecto guardado: ' + name);
  }
  async function openFile(f) {
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()); if (data.format !== 'sonora-1') throw new Error('Formato no reconocido');
      SN.commit();
      for (const [id, a] of Object.entries(data.audio || {})) {
        if (S.buffers[id]) continue;
        const bin = Uint8Array.from(atob(a.wav), (ch) => ch.charCodeAt(0));
        SN.addBuffer(a.name, await SN.ctx.decodeAudioData(bin.buffer), a.cat, a.cat === 'Ediciones', id);
      }
      await applyDoc(data.doc);
      SN.renderLibrary(); SN.renderAll(); toast('Proyecto abierto');
    } catch (e) { toast('No se pudo abrir: ' + e.message); }
  }

  async function applyDoc(doc) {
    doc = cleanDoc(doc, 'proyecto');
    S.tracks.forEach((t) => { SN.ch(t)?.disconnect(); SN.channels.delete(t.id); }); S.tracks = [];
    S.bpm = doc.bpm || 100; S.sig = doc.sig || 4; $('#bpm').value = S.bpm; $('#sig').value = S.sig;
    await ensureAll(doc); applyTracks(doc.tracks, doc.order);
    S.master = doc.master || S.master; SN.master.apply(S.master); if (doc.buses) { S.buses = doc.buses; SN.applyBuses(); }
    S.production = doc.production || null;
    ['live', 'pads', 'sampler', 'funcion', 'partitura'].forEach((k) => { if (doc[k]) S[k] = doc[k]; });
    S.selTrack = S.tracks[0]?.id || null; SN.Hooks.restored();
  }

  /* =================== autoguardado local (modo sin servidor) =================== */
  const docNow = () => ({ bpm: S.bpm, sig: S.sig, tracks: Object.fromEntries(S.tracks.map((t) => [t.id, SN.serializeTrack(t)])), order: S.tracks.map((t) => t.id), master: S.master, buses: S.buses, production: S.production, live: S.live, pads: S.pads, sampler: S.sampler, funcion: S.funcion, partitura: S.partitura });
  function liveBuffers(doc) { const ids = new Set(referencedBuffers(doc)); (doc.live?.songs || []).forEach((s) => s.tracks.forEach((t) => ids.add(t.bufferId))); Object.values(doc.live?.guideVoices || {}).forEach((id) => ids.add(id)); (doc.pads?.pads || []).forEach((p) => p.action === 'sample' && p.arg && ids.add(p.arg)); (doc.sampler?.zones || []).forEach((z) => ids.add(z.bufferId)); return [...ids].filter(Boolean); }
  const savedBufs = new Set(); let lastAuto = '';
  async function autosave() {
    if (C.online || document.getElementById('splash') || !window.SonoraStore) return;
    const doc = docNow(), j = JSON.stringify(doc);
    if (j === lastAuto) return; lastAuto = j;
    for (const id of liveBuffers(doc)) { if (id.startsWith('lib:') || savedBufs.has(id) || !S.buffers[id]) continue; savedBufs.add(id); const b = S.buffers[id]; await SonoraStore.set('buf:' + id, { name: b.name, cat: b.cat, hidden: !!b.hidden, wav: Engine.encodeWav(b.buffer, b.cat === 'Grabaciones' ? 24 : 16) }); }
    await SonoraStore.set('project', { doc, savedAt: Date.now(), title: S.production?.title || 'Proyecto' });
    setSaved(Date.now());
  }
  setInterval(() => autosave().catch((e) => console.warn('autoguardado', e)), 3000);
  function setSaved(t) { const hm = new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); const n = $('#autosave-note'); if (n) n.textContent = 'Guardado ' + hm; window.SonoraLayout?.setSaveState?.('local', 'Guardado ' + hm); }
  async function loadLocal(rec) {
    const doc = rec.doc;
    for (const id of liveBuffers(doc)) {
      if (S.buffers[id]) continue;
      if (id.startsWith('lib:')) { await SN.loadLibraryAt(+id.split('@')[1]); continue; }
      const r = await SonoraStore.get('buf:' + id); if (!r) continue;
      try { SN.addBuffer(r.name, await SN.ctx.decodeAudioData(await r.wav.arrayBuffer()), r.cat, r.hidden, id); savedBufs.add(id); } catch (e) { console.warn('audio local', id, e); }
    }
    await applyDoc(doc); lastAuto = JSON.stringify(docNow());
  }
  const prevBefore = SN.Hooks.beforeStart;
  SN.Hooks.beforeStart = async (ids, demo) => { if (C.resume) { const r = C.resume; C.resume = null; return loadLocal(r); } return prevBefore(ids, demo); };


  /* =================== proyecto: nuevo, copias de seguridad =================== */
  function projectButtons() {
    const canNew = !C.online || isAdmin();
    const canFile = !C.online || perm('createTracks');
    const ic = (n) => window.SoliIcons.svg(n);
    return [
      canNew ? el('button', { class: 'btn txt', title: 'Crear un proyecto nuevo (el actual queda en Copias de seguridad)', onclick: openNewProject }, ic('plus'), el('span', { class: 'lbl' }, 'Nuevo')) : null,
      canFile ? el('label', { class: 'btn txt', tabindex: '0', role: 'button', title: 'Abrir un proyecto .soli (también abre los .sonora de versiones anteriores)', onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.querySelector('input').click(); } } }, ic('folder-open'), el('span', { class: 'lbl' }, 'Abrir'), el('input', { type: 'file', accept: '.soli,.sonora,.json', hidden: true, onchange: (e) => openFile(e.target.files[0]) })) : null,
      (() => {
        const m = el('select', { class: 'proj-more', 'aria-label': 'Más: guardar en archivo y copias de seguridad' },
          el('option', { value: '' }, '⋯'), el('option', { value: 'save' }, 'Guardar en archivo (.soli)'), el('option', { value: 'backups' }, 'Copias de seguridad…'));
        m.onchange = () => { const v = m.value; m.value = ''; if (v === 'save') saveFile(); if (v === 'backups') openBackups(); };
        return el('span', { class: 'btn more-w', title: 'Guardar en archivo y copias de seguridad' }, ic('ellipsis'), m);
      })(),
    ].filter(Boolean);
  }
  const EMPTY_PLAN = (title) => ({ title, subtitle: '', concept: '', rules: [], motifs: [], evolution: [], scenes: [], assets: [], banks: [], cues: [], keyChain: [], narration: '', pending: [] });
  function openNewProject() {
    const name = el('input', { value: 'Nuevo proyecto', placeholder: 'Nombre del proyecto' });
    const kind = el('select', {},
      el('option', { value: 'roles' }, 'Vacío, con una pista por categoría (Score, ST, AMB, FOL, WAL, VOZ, SFX)'),
      el('option', { value: 'blank' }, 'En blanco, sin pistas'),
      el('option', { value: 'obra' }, 'Plantilla de la obra «Se nos ha dado un niño»'));
    const m = modal('Nuevo proyecto', el('div', { class: 'np-box' },
      el('label', {}, el('span', {}, 'Nombre'), name),
      el('label', {}, el('span', {}, 'Empezar con'), kind),
      el('p', { class: 'hint' }, C.online ? 'El proyecto actual del equipo se guarda en Copias de seguridad (🕘) y todos los conectados pasan al nuevo.' : 'El proyecto actual se guarda en Copias de seguridad (🕘): lo puedes recuperar cuando quieras.'),
      el('div', { class: 'row-form' }, el('button', { class: 'btn primary', onclick: async () => { m.remove(); await newProject(kind.value, name.value.trim() || 'Nuevo proyecto'); } }, 'Crear'), el('button', { class: 'btn', onclick: () => m.remove() }, 'Cancelar'))));
    setTimeout(() => name.select(), 30);
  }
  async function newProject(kind, title) {
    SN.pause?.();
    if (!C.online) await pushLocalBackup({ doc: docNow(), savedAt: Date.now(), title: S.production?.title || 'Proyecto' }, 'Antes de crear «' + title + '»');
    C.applying = true;
    await applyDoc({ bpm: 100, sig: 4, tracks: {}, order: [], master: S.master, buses: S.buses, production: null });
    if (kind === 'obra') SonoraProduction.buildObra();
    else {
      if (kind === 'roles') { const names = { score: 'Score', soundtrack: 'Soundtrack', amb: 'Ambientes', foley: 'Foley', walla: 'Walla', voz: 'Voz', sfx: 'SFX' }; Object.entries(names).forEach(([r, n]) => SN.createTrack(n, { role: r, color: SN.roleOf?.(r)?.color })); }
      S.production = EMPTY_PLAN(title);
    }
    if (S.production) S.production.title = title;
    S.selTrack = S.tracks[0]?.id || null;
    if (C.online) {
      try { await api('/api/project/new', { method: 'POST', body: JSON.stringify({ doc: docNow() }) }); C.allowLeave = true; toast('✓ Proyecto creado. Recargando…'); setTimeout(() => location.reload(), 800); }
      catch (e) { C.applying = false; toast('No se pudo crear: ' + e.message); }
      return;
    }
    C.applying = false; SN.Hooks.restored(); SN.renderLibrary(); SN.renderAll(); await autosave(); toast(`✓ Proyecto «${title}» creado`);
  }
  // copias locales: hasta 15, la más nueva primero (el audio ya vive en el almacén por id)
  async function pushLocalBackup(rec, why) {
    if (!window.SonoraStore || !rec?.doc) return;
    const list = (await SonoraStore.get('backups')) || [];
    list.unshift({ doc: rec.doc, savedAt: rec.savedAt || Date.now(), title: rec.title || 'Proyecto', why, at: Date.now() });
    await SonoraStore.set('backups', list.slice(0, 15));
  }
  let lastBackupJ = '';
  setInterval(async () => {
    if (C.online || document.getElementById('splash') || !window.SonoraStore) return;
    const doc = docNow(), j = JSON.stringify(doc); if (j === lastBackupJ) return;
    if (!lastBackupJ) { lastBackupJ = j; return; }
    lastBackupJ = j; await pushLocalBackup({ doc, title: S.production?.title || 'Proyecto' }, 'Copia automática');
  }, 10 * 60 * 1000);
  async function openBackups() {
    const box = el('div', { class: 'bk-list' }, el('p', { class: 'hint' }, 'Cargando…'));
    const m = modal('Copias de seguridad', box, true);
    const fmt = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    let items = [];
    try {
      if (C.online) items = (await api('/api/backups')).backups.map((b) => ({ ...b, when: b.at }));
      else items = ((await SonoraStore.get('backups')) || []).map((b, i) => ({ i, title: b.title, why: b.why, when: b.at, tracks: Object.keys(b.doc?.tracks || {}).length, clips: Object.values(b.doc?.tracks || {}).reduce((n, t) => n + (t.clips || []).length, 0) }));
    } catch (e) { box.innerHTML = ''; box.append(el('p', {}, e.message)); return; }
    box.innerHTML = '';
    box.append(el('p', { class: 'hint' }, C.online ? 'El servidor guarda una copia del proyecto del equipo cada 10 minutos (si hubo cambios) y antes de crear o restaurar un proyecto. Se conservan las últimas 48.' : 'Este navegador guarda una copia cada 10 minutos (si hubo cambios) y antes de empezar o abrir otro proyecto. Se conservan las últimas 15. Para guardarla fuera del navegador usa ⤓ Guardar.'));
    if (!items.length) { box.append(el('p', {}, 'Todavía no hay copias.')); return; }
    const canRestore = !C.online || isAdmin();
    items.forEach((b) => box.append(el('div', { class: 'bk-row' },
      el('div', {}, el('b', {}, b.title || 'Proyecto'), el('span', { class: 'hint' }, ` · ${fmt(b.when)} · ${b.tracks} pistas, ${b.clips} clips`), b.why ? el('div', { class: 'hint' }, b.why) : null),
      canRestore ? el('button', { class: 'btn', onclick: async () => {
        if (!confirm('¿Restaurar esta copia? El proyecto actual se guarda antes como otra copia.')) return;
        m.remove();
        if (C.online) { try { await api('/api/backups/restore', { method: 'POST', body: JSON.stringify({ name: b.name }) }); C.allowLeave = true; toast('✓ Copia restaurada. Recargando…'); setTimeout(() => location.reload(), 800); } catch (e) { toast(e.message); } return; }
        const list = (await SonoraStore.get('backups')) || []; const rec = list[b.i]; if (!rec) return;
        await pushLocalBackup({ doc: docNow(), title: S.production?.title || 'Proyecto' }, 'Antes de restaurar una copia');
        SN.pause?.(); await loadLocal(rec); SN.renderLibrary(); SN.renderAll(); await autosave(); toast('✓ Copia restaurada');
      } }, 'Restaurar') : null)));
  }

  /* =================== no perder el trabajo al refrescar o retroceder =================== */
  function flushNow() {
    if (C.online) { if (C.ws?.readyState === 1 && C.started && !C.applying) { const ops = diff(); if (ops) C.ws.send(JSON.stringify({ t: 'patch', ops })); } }
    else autosave().catch(() => {});
  }
  const appOpen = () => !document.getElementById('splash');
  window.addEventListener('beforeunload', (e) => {
    if (!appOpen() || C.allowLeave) return;
    flushNow();
    e.preventDefault(); e.returnValue = ''; // el navegador pregunta «¿Salir del sitio?»
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && appOpen()) flushNow(); });
  window.addEventListener('pagehide', () => { if (appOpen()) flushNow(); });
  // el botón «atrás» del navegador (o del mouse) no saca de la app
  let trapped = false;
  const trapBack = () => { if (trapped || !appOpen()) return; trapped = true; history.pushState({ sonora: 1 }, ''); };
  window.addEventListener('popstate', () => {
    if (!appOpen() || C.allowLeave) return;
    history.pushState({ sonora: 1 }, '');
    toast('«Atrás» está desactivado para no perder tu trabajo. Para salir, cierra la pestaña.');
  });
  setInterval(trapBack, 1000);

  window.SonoraCollab = {
    api, cleanDoc, token: () => '', send: (o) => { if (C.online && C.ws?.readyState === 1) C.ws.send(JSON.stringify(o)); },
    users: () => C.users, me: () => C.me, online: () => C.online,
    hasRemoteProject: () => C.online && C.remote && (Object.keys(C.remote.doc.tracks || {}).length > 0 || !!C.remote.doc.production),
    loadRemoteProject, publishInitial,
    newProject, pushLocalBackup, openBackups, flushNow,
    /** Guarda una versión con nombre (por ejemplo, un ensayo) entre las copias de seguridad. */
    saveVersion: async (label) => {
      if (C.online) { await flushNow?.(); return api('/api/backups', { method: 'POST', body: JSON.stringify({ why: 'Versión: ' + label }) }); }
      return pushLocalBackup({ doc: docNow(), savedAt: Date.now(), title: S.production?.title || 'Proyecto' }, 'Versión: ' + label);
    },
    broadcastCue: (code) => { if (C.online && C.ws?.readyState === 1) C.ws.send(JSON.stringify({ t: 'cue', code })); },
  };
  boot();
})();
