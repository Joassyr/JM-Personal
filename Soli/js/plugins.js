'use strict';
/* =========================================================================
 * SOLI — Plugins
 * API para efectos e instrumentos escritos en JavaScript (Web Audio).
 * Los navegadores no pueden cargar VST/AU nativos; esta API cumple esa función
 * y se puede ampliar con plugins propios (ver plugins/ejemplo-eco-pingpong.js).
 *
 *   SonoraPlugins.register({
 *     id, name, type: 'effect' | 'instrument', author, version, description,
 *     params: [{ k, label, min, max, def, log?, fmt? }],
 *     create(ctx) → { input, output, set(k, v), dispose() }          // efecto
 *     create(ctx, out) → { noteOn(n, vel, t), noteOff(n, t), set, dispose } // instrumento
 *   })
 * ========================================================================= */
const SonoraPlugins = (() => {
  const reg = new Map();
  const listeners = [];
  function register(p) {
    if (!p?.id || !p.name || typeof p.create !== 'function') throw new Error('Plugin inválido: faltan id, name o create()');
    p.type = p.type || 'effect'; p.params = p.params || [];
    reg.set(p.id, p); listeners.forEach((f) => f(p));
    return p;
  }
  const get = (id) => reg.get(id);
  const list = (type) => [...reg.values()].filter((p) => !type || p.type === type);
  const onRegister = (f) => listeners.push(f);
  const defaults = (p) => Object.fromEntries(p.params.map((q) => [q.k, q.def]));

  /* ---------------- efectos incluidos ---------------- */
  const lfo = (c, hz, depth, target) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g); g.connect(target); o.start(); return { o, g }; };
  const pct = (v) => Math.round(v * 100) + '%';
  register({
    id: 'chorus', name: 'Chorus estéreo', type: 'effect', author: 'Soli', version: '1.0', description: 'Ensancha y engrosa voces, guitarras y pads.',
    params: [{ k: 'rate', label: 'Velocidad', min: 0.05, max: 5, def: 0.6, log: true, fmt: (v) => v.toFixed(2) + ' Hz' }, { k: 'depth', label: 'Profundidad', min: 0, max: 1, def: 0.5, fmt: pct }, { k: 'mix', label: 'Mezcla', min: 0, max: 1, def: 0.5, fmt: pct }],
    create(c) {
      const input = c.createGain(), output = c.createGain(), dry = c.createGain(), wet = c.createGain(), split = c.createChannelSplitter(2), merge = c.createChannelMerger(2);
      const dl = c.createDelay(0.05), dr = c.createDelay(0.05); dl.delayTime.value = 0.012; dr.delayTime.value = 0.016;
      input.connect(dry); dry.connect(output); input.connect(split); split.connect(dl, 0); split.connect(dr, 1); dl.connect(merge, 0, 0); dr.connect(merge, 0, 1); merge.connect(wet); wet.connect(output);
      const a = lfo(c, 0.6, 0.004, dl.delayTime), b = lfo(c, 0.6 * 1.1, 0.004, dr.delayTime);
      const set = (k, v) => { if (k === 'rate') { a.o.frequency.value = v; b.o.frequency.value = v * 1.1; } if (k === 'depth') { a.g.gain.value = b.g.gain.value = 0.0005 + v * 0.007; } if (k === 'mix') { wet.gain.value = v; dry.gain.value = 1 - v * 0.5; } };
      return { input, output, set, dispose: () => { a.o.stop(); b.o.stop(); } };
    },
  });
  register({
    id: 'autopan', name: 'Auto‑pan', type: 'effect', author: 'Soli', version: '1.0', description: 'Mueve el sonido de izquierda a derecha. Ideal para apariciones y ambientes.',
    params: [{ k: 'rate', label: 'Velocidad', min: 0.05, max: 8, def: 0.4, log: true, fmt: (v) => v.toFixed(2) + ' Hz' }, { k: 'depth', label: 'Amplitud', min: 0, max: 1, def: 0.8, fmt: pct }],
    create(c) {
      const input = c.createGain(), p = c.createStereoPanner(); input.connect(p);
      const l = lfo(c, 0.4, 0.8, p.pan);
      return { input, output: p, set: (k, v) => { if (k === 'rate') l.o.frequency.value = v; if (k === 'depth') l.g.gain.value = v; }, dispose: () => l.o.stop() };
    },
  });
  register({
    id: 'tremolo', name: 'Trémolo', type: 'effect', author: 'Soli', version: '1.0', description: 'Pulsa el volumen rítmicamente.',
    params: [{ k: 'rate', label: 'Velocidad', min: 0.5, max: 16, def: 5, log: true, fmt: (v) => v.toFixed(1) + ' Hz' }, { k: 'depth', label: 'Profundidad', min: 0, max: 1, def: 0.5, fmt: pct }],
    create(c) {
      const input = c.createGain(), output = c.createGain(); input.connect(output); output.gain.value = 0.75;
      const l = lfo(c, 5, 0.25, output.gain);
      return { input, output, set: (k, v) => { if (k === 'rate') l.o.frequency.value = v; if (k === 'depth') { l.g.gain.value = v / 2; output.gain.value = 1 - v / 2; } }, dispose: () => l.o.stop() };
    },
  });
  register({
    id: 'radio', name: 'Teléfono / radio', type: 'effect', author: 'Soli', version: '1.0', description: 'Voz por teléfono, megáfono o radio antigua (proclama del funcionario).',
    params: [{ k: 'low', label: 'Corte grave', min: 100, max: 1500, def: 350, log: true, fmt: (v) => Math.round(v) + ' Hz' }, { k: 'high', label: 'Corte agudo', min: 1500, max: 8000, def: 3200, log: true, fmt: (v) => Math.round(v) + ' Hz' }, { k: 'drive', label: 'Saturación', min: 0, max: 1, def: 0.4, fmt: pct }],
    create(c) {
      const input = c.createGain(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), sh = c.createWaveShaper(), output = c.createGain();
      hp.type = 'highpass'; lp.type = 'lowpass'; hp.frequency.value = 350; lp.frequency.value = 3200; sh.curve = Engine.driveCurve(0.4); output.gain.value = 1.4;
      input.connect(hp); hp.connect(lp); lp.connect(sh); sh.connect(output);
      return { input, output, set: (k, v) => { if (k === 'low') hp.frequency.value = v; if (k === 'high') lp.frequency.value = v; if (k === 'drive') sh.curve = Engine.driveCurve(v); } };
    },
  });
  register({
    id: 'catedral', name: 'Reverb catedral', type: 'effect', author: 'Soli', version: '1.0', description: 'Espacio enorme y brillante para lo celestial.',
    params: [{ k: 'size', label: 'Tamaño', min: 1, max: 10, def: 6, fmt: (v) => v.toFixed(1) + ' s' }, { k: 'bright', label: 'Brillo', min: 0, max: 1, def: 0.6, fmt: pct }, { k: 'mix', label: 'Mezcla', min: 0, max: 1, def: 0.4, fmt: pct }],
    create(c) {
      const input = c.createGain(), output = c.createGain(), dry = c.createGain(), wet = c.createGain(), cv = c.createConvolver(), hs = c.createBiquadFilter();
      hs.type = 'highshelf'; hs.frequency.value = 4000; cv.buffer = Engine.makeImpulse(c, 6, 2);
      input.connect(dry); dry.connect(output); input.connect(cv); cv.connect(hs); hs.connect(wet); wet.connect(output);
      let size = 6;
      return { input, output, set: (k, v) => { if (k === 'size' && Math.abs(v - size) > 0.4) { size = v; cv.buffer = Engine.makeImpulse(c, v, 2); } if (k === 'bright') hs.gain.value = -8 + v * 14; if (k === 'mix') { wet.gain.value = v; dry.gain.value = 1 - v * 0.4; } } };
    },
  });

  /* ---------------- plugins del usuario ---------------- */
  const KEY = 'sonora_user_plugins';
  const userList = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  function runUser(code, name) {
    // eslint-disable-next-line no-new-func
    new Function('SonoraPlugins', 'Engine', code)(api, Engine);
    return name;
  }
  function installUser(code, name) {
    const before = new Set(reg.keys());
    runUser(code, name);
    const added = [...reg.keys()].filter((k) => !before.has(k));
    if (!added.length) throw new Error('El archivo no registró ningún plugin (debe llamar a SonoraPlugins.register)');
    const ls = userList().filter((x) => x.name !== name); ls.push({ name, code, ids: added });
    try { localStorage.setItem(KEY, JSON.stringify(ls)); } catch (e) { /* almacenamiento lleno */ }
    return added;
  }
  function uninstallUser(name) {
    const ls = userList(), x = ls.find((y) => y.name === name);
    (x?.ids || []).forEach((id) => reg.delete(id));
    try { localStorage.setItem(KEY, JSON.stringify(ls.filter((y) => y.name !== name))); } catch (e) { /* */ }
  }
  userList().forEach((x) => { try { runUser(x.code, x.name); } catch (e) { console.warn('Plugin no cargado', x.name, e); } });

  const api = { register, get, list, onRegister, defaults, installUser, uninstallUser, userList };
  return api;
})();

/* ---------------- integración con el estudio ---------------- */
(() => {
  const SN = window.Sonora;
  const { el, $, toast } = SN;
  const live = new Map(); // trackId → { sig, insts: [{ id, plugin, inst, params }] }
  const sigOf = (t) => (t.plugins || []).map((p) => p.id + (p.on === false ? '0' : '1')).join('|');
  function build(c, t) {
    return (t.plugins || []).filter((p) => p.on !== false && SonoraPlugins.get(p.id)).map((p) => {
      const pl = SonoraPlugins.get(p.id), inst = pl.create(c);
      const params = { ...SonoraPlugins.defaults(pl), ...(p.params || {}) };
      Object.entries(params).forEach(([k, v]) => inst.set?.(k, v));
      return { id: p.id, plugin: pl, inst, params: { ...params } };
    });
  }
  SN.Hooks.trackApplied = (t, ch) => {
    const sig = sigOf(t), cur = live.get(t.id);
    if (!cur || cur.sig !== sig || cur.ch !== ch) {
      const insts = build(SN.ctx, t);
      ch.setInserts(insts.map((x) => ({ input: x.inst.input, output: x.inst.output, dispose: x.inst.dispose })));
      live.set(t.id, { sig, ch, insts });
      return;
    }
    const act = (t.plugins || []).filter((p) => p.on !== false && SonoraPlugins.get(p.id));
    cur.insts.forEach((x, i) => { const want = { ...SonoraPlugins.defaults(x.plugin), ...(act[i]?.params || {}) }; for (const [k, v] of Object.entries(want)) if (x.params[k] !== v) { x.inst.set?.(k, v); x.params[k] = v; } });
  };
  SN.Hooks.offlineChannel = (off, c, t) => { const insts = build(off, t); c.setInserts(insts.map((x) => ({ input: x.inst.input, output: x.inst.output }))); };

  /* tarjeta en el panel de dispositivos */
  SN.Hooks.devicesExtra = (box, t) => {
    const ed = SN.Hooks.canEdit(t);
    const card = el('div', { class: 'card on plugin-card' }, el('h4', {}, 'Plugins'));
    const body = el('div', { class: 'kn plugins-row' });
    (t.plugins || []).forEach((p, i) => {
      const pl = SonoraPlugins.get(p.id);
      if (!pl) { body.append(el('div', { class: 'plug missing' }, el('b', {}, p.id), el('span', {}, 'no instalado'))); return; }
      const params = { ...SonoraPlugins.defaults(pl), ...(p.params || {}) };
      body.append(el('div', { class: 'plug' + (p.on === false ? ' off' : '') },
        el('header', {}, el('b', {}, pl.name),
          el('button', { class: 'icon-btn ghost', title: p.on === false ? 'Activar' : 'Bypass', disabled: !ed, onclick: () => { SN.commit(); p.on = p.on === false; SN.applyTrack(t); SN.renderDevices(); } }, p.on === false ? '○' : '●'),
          el('button', { class: 'icon-btn ghost', title: 'Quitar', disabled: !ed, onclick: () => { SN.commit(); t.plugins.splice(i, 1); SN.applyTrack(t); SN.renderDevices(); } }, '✕')),
        el('div', { class: 'kn' }, pl.params.map((q) => SN.knob({ label: q.label, min: q.min, max: q.max, value: params[q.k], def: q.def, log: q.log, fmt: q.fmt || ((v) => v.toFixed(2)), onStart: SN.commit, onInput: (v) => { p.params = { ...(p.params || {}), [q.k]: v }; SN.applyTrack(t); } })))));
    });
    const add = el('select', { class: 'plugin-add', disabled: !ed }, el('option', { value: '' }, '+ Añadir plugin…'), SonoraPlugins.list('effect').map((p) => el('option', { value: p.id }, p.name)));
    add.onchange = () => { if (!add.value) return; SN.commit(); t.plugins = t.plugins || []; t.plugins.push({ id: add.value, on: true, params: {} }); SN.applyTrack(t); SN.renderDevices(); };
    body.append(el('div', { class: 'col' }, add, el('button', { class: 'btn small ghost', onclick: openManager }, 'Gestionar…')));
    card.append(body); box.append(card);
  };

  function openManager() {
    const m = el('div', { class: 'modal' });
    const listBox = el('div', { class: 'plug-list' });
    const render = () => {
      listBox.innerHTML = '';
      const users = SonoraPlugins.userList();
      SonoraPlugins.list().forEach((p) => {
        const u = users.find((x) => x.ids?.includes(p.id));
        listBox.append(el('div', { class: 'plug-item' }, el('span', { class: 'code' }, p.type === 'instrument' ? 'INS' : 'FX'),
          el('div', {}, el('b', {}, p.name), el('p', {}, p.description || ''), el('span', { class: 'dim' }, `${p.author || 'Desconocido'} · v${p.version || '1.0'}${u ? ' · instalado por ti' : ' · incluido'}`)),
          u ? el('button', { class: 'btn small danger', onclick: () => { SonoraPlugins.uninstallUser(u.name); render(); toast('Plugin desinstalado'); } }, 'Desinstalar') : null));
      });
    };
    const file = el('input', { type: 'file', accept: '.js,text/javascript', hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (!confirm(`Un plugin es código que se ejecuta en Soli. Instala solo plugins de personas de confianza.\n\n¿Instalar «${f.name}»?`)) return;
      try { const ids = SonoraPlugins.installUser(await f.text(), f.name); toast('✓ Instalado: ' + ids.join(', ')); render(); SN.renderDevices(); } catch (err) { toast('No se pudo instalar: ' + err.message); }
    } });
    m.append(el('div', { class: 'modal-card wide' },
      el('header', { class: 'modal-head' }, el('h2', {}, 'Plugins'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')),
      el('p', { class: 'hint' }, 'Instrumentos de Native Instruments, Spitfire Audio y otras marcas (VST3 / AU): se usan desde Instrumento → Sonido → «Plugin externo». Soli les manda las notas y recibe su sonido. Librerías SFZ, SF2 y Decent Sampler: Instrumento → Sonido → «Librería». También puedes instalar plugins de Web Audio escritos en JavaScript (.js); hay un ejemplo en la carpeta plugins/.'),
      el('div', { class: 'gen-actions' }, el('button', { class: 'btn', onclick: () => window.SonoraExt?.openGuide() }, 'Cómo usar Kontakt, Komplete y Spitfire…'), el('button', { class: 'btn', onclick: () => { m.remove(); SN.setView('instrument'); } }, 'Ir a Instrumento')),
      el('div', { class: 'gen-actions' }, el('label', { class: 'btn primary' }, '+ Instalar plugin (.js)', file)), listBox));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m); render();
  }
  window.SonoraPluginUI = { openManager };
})();

window.SonoraPlugins = SonoraPlugins;
