'use strict';
/* =========================================================================
 * SOLI — Diseño: «Sonido con IA»
 *  Escribe lo que quieres oír y la IA de efectos de sonido (ElevenLabs) lo
 *  crea: varias tomas para elegir, de hasta 30 s, en bucle si es un ambiente.
 *  Claude (el asistente) puede convertir la descripción del plan en un
 *  prompt detallado. La toma elegida se asigna a la obra como cualquier otra.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const C = () => window.SonoraCollab;
  const AI = { status: null, busy: false, takes: [] };
  const DURS = [['', 'Automática'], ['1', '1 s'], ['2', '2 s'], ['3', '3 s'], ['5', '5 s'], ['8', '8 s'], ['10', '10 s'], ['15', '15 s'], ['20', '20 s'], ['30', '30 s (máx.)']];
  let player = null;
  const stopPlay = () => { if (player) { try { player.stop(); } catch (e) { /* */ } player = null; } };
  function play(buf, role) { ctx.resume(); stopPlay(); player = ctx.createBufferSource(); player.buffer = buf; player.connect((SN.buses[role] || SN.buses.sfx).input); player.start(); }

  async function refresh() {
    if (!C()?.online?.()) { AI.status = { offline: true }; return; }
    try { AI.status = await C().api('/api/soundai'); } catch (e) { AI.status = { error: e.message }; }
    try { AI.assistant = await C().api('/api/assistant'); } catch (e) { AI.assistant = null; }
  }
  /** Claude reescribe la descripción (en español) como prompt de efecto de sonido. */
  async function improve(text) {
    const r = await fetch('/api/assistant/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + C().token() },
      body: JSON.stringify({ effort: 'low', context: '', messages: [{ role: 'user', content: 'Convierte esta descripción en un prompt en inglés para un generador de efectos de sonido por IA. Incluye la fuente del sonido, el material, el espacio o la acústica, la distancia y el carácter. Responde solo con el prompt, en una línea y sin comillas, con un máximo de 45 palabras.\n\nDescripción: ' + text }] }),
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Error ' + r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', out = '', err = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; const ev = JSON.parse(l); if (ev.t === 'text') out += ev.d; if (ev.t === 'error') err = ev.d; } }
    if (err && !out) throw new Error(err);
    return out.trim().replace(/^["«]|["»]$/g, '');
  }
  async function generateOne(o) {
    const r = await fetch('/api/soundai/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + C().token() }, body: JSON.stringify(o) });
    if (!r.ok) { let m = 'Error ' + r.status; try { m = (await r.json()).error || m; } catch (e) { /* */ } throw new Error(m); }
    return ctx.decodeAudioData(await r.arrayBuffer());
  }

  function keyForm(box, rerender) {
    const inp = el('input', { type: 'password', placeholder: 'Clave de ElevenLabs', autocomplete: 'off', spellcheck: 'false' });
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    const msg = el('p', { class: 'hint' });
    const save = async (clear) => { try { AI.status = await C().api('/api/soundai/key', { method: 'POST', body: JSON.stringify({ key: clear ? '' : inp.value }) }); toast(clear ? 'Clave quitada' : 'IA de sonido activada'); rerender(); } catch (e) { msg.textContent = e.message; } };
    box.append(el('div', { class: 'ai-key' },
      el('p', {}, el('b', {}, 'Activar la IA de sonido (ElevenLabs)')),
      el('ol', { class: 'ai-steps' },
        el('li', {}, 'Crea una cuenta en elevenlabs.io. El plan gratuito trae créditos para probar; cada segundo de sonido usa unos 40 créditos.'),
        el('li', {}, 'En tu perfil → «API Keys», crea una clave con permiso de «Sound Effects» y cópiala.'),
        el('li', {}, 'Pégala aquí. Se guarda solo en la PC del servidor; nadie del equipo la ve.')),
      AI.status?.hint ? el('p', { class: 'hint' }, 'Clave actual: ' + AI.status.hint) : null,
      el('div', { class: 'row-form' }, inp, el('button', { class: 'btn primary', onclick: () => save(false) }, 'Guardar')),
      AI.status?.source === 'file' ? el('button', { class: 'btn mini', onclick: () => save(true) }, 'Quitar la clave') : null, msg));
  }

  /** Panel de Diseño. h = utilidades de production.js (destino, asignar, guardar, dibujar). */
  function render(main, h) {
    const des = h.des, isAdmin = C()?.me?.()?.role === 'admin';
    const head = el('header', { class: 'gen-head', style: '--rc:#a78bfa' }, el('span', { class: 'code' }, 'IA'),
      el('div', {}, el('h2', {}, 'Sonido con IA'), el('p', {}, 'Describe el sonido y la IA lo crea: pasos, puertas, multitudes, viento, golpes, ambientes. Pide varias tomas y elige la mejor.')),
      isAdmin && AI.status?.configured ? el('button', { class: 'icon-btn', title: 'Clave de ElevenLabs', onclick: () => { const b = el('div'); keyForm(b, () => { m.remove(); h.rerender(); }); const m = el('div', { class: 'modal' }, el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Sonido con IA'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), b)); m.addEventListener('click', (e) => { if (e.target === m) m.remove(); }); document.body.append(m); } }, '⚙') : null);
    main.append(head);
    const st = AI.status;
    if (!st) { main.append(el('p', { class: 'hint' }, 'Consultando…')); refresh().then(h.rerender); return; }
    if (st.offline) { main.append(el('div', { class: 'ai-empty' }, el('p', {}, 'La IA de sonido necesita el servidor de Soli.'), el('p', { class: 'hint' }, 'Abre Soli con «ABRIR SOLI» (no con index.html) y entra con tu cuenta.'))); return; }
    if (st.error) { main.append(el('p', {}, 'No se pudo consultar: ' + st.error)); return; }
    if (!st.configured) { if (isAdmin) keyForm(main, () => h.rerender()); else main.append(el('p', {}, 'El administrador todavía no activó la IA de sonido.')); return; }

    // si el asistente se activó después de entrar, el botón «Mejorar con Claude» aparece igual
    if (!AI.assistant?.configured && Date.now() - (AI.askedAt || 0) > 5000) { AI.askedAt = Date.now(); C().api('/api/assistant').then((a) => { AI.assistant = a; if (a?.configured) h.rerender(); }).catch(() => {}); }
    const text = el('textarea', { class: 'sai-text', rows: 3, placeholder: 'Ejemplo: pasos lentos de soldados romanos sobre piedra, en un pasillo con eco, se acercan' });
    text.value = des.aiText || '';
    text.addEventListener('keydown', (e) => e.stopPropagation());
    text.oninput = () => { des.aiText = text.value; };
    const dur = el('select', {}, DURS.map(([v, n]) => el('option', { value: v, selected: String(des.aiDur || '') === v }, n))); dur.onchange = () => { des.aiDur = dur.value; };
    const loop = el('input', { type: 'checkbox', checked: !!des.aiLoop }); loop.onchange = () => { des.aiLoop = loop.checked; };
    const infl = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: des.aiInfl ?? 0.3 }); infl.oninput = () => { des.aiInfl = +infl.value; };
    const takes = el('select', {}, [1, 2, 3].map((n) => el('option', { value: n, selected: (des.aiTakesN || 2) === n }, n === 1 ? '1 toma' : n + ' tomas'))); takes.onchange = () => { des.aiTakesN = +takes.value; };
    const roles = el('select', { title: 'Por qué bus suena y a qué pista va' }, SN.ROLES.map((r) => el('option', { value: r.id, selected: (des.aiRole || 'sfx') === r.id }, r.code + ' — ' + r.name))); roles.onchange = () => { des.aiRole = roles.value; };
    const status = el('span', { class: 'hint sai-status' }, AI.busy ? 'Creando…' : AI.takes.length ? `${AI.takes.length} toma(s): escucha y elige` : 'Describe el sonido y pulsa Crear');
    const genBtn = el('button', { class: 'btn primary', disabled: AI.busy, onclick: async () => {
      const t = text.value.trim(); if (!t) return toast('Describe el sonido');
      AI.busy = true; h.rerender();
      const n = des.aiTakesN || 2, o = { text: t, duration: des.aiDur || '', loop: !!des.aiLoop, influence: des.aiInfl ?? 0.3 };
      const res = await Promise.allSettled(Array.from({ length: n }, () => generateOne(o)));
      AI.busy = false;
      const ok = res.filter((r) => r.status === 'fulfilled').map((r) => r.value), bad = res.find((r) => r.status === 'rejected');
      ok.forEach((b) => { b._prompt = t; AI.takes.unshift(b); }); AI.takes = AI.takes.slice(0, 12);
      if (bad && !ok.length) toast(bad.reason.message);
      else if (ok.length) { des.result = ok[0]; des.result.layers = 1; play(ok[0], des.aiRole || 'sfx'); }
      h.rerender();
    } }, AI.busy ? 'Creando…' : '✦ Crear sonido');
    const improveBtn = AI.assistant?.configured ? el('button', { class: 'btn', title: 'Claude convierte tu descripción en un prompt detallado (en inglés, que la IA de sonido entiende mejor)', onclick: async (e) => {
      const t = text.value.trim(); if (!t) return toast('Escribe primero una descripción');
      e.target.disabled = true; e.target.textContent = 'Mejorando…';
      try { text.value = des.aiText = await improve(t); toast('Prompt mejorado por Claude'); } catch (err) { toast('No se pudo mejorar: ' + err.message); }
      e.target.disabled = false; e.target.textContent = '✦ Mejorar con Claude';
    } }, '✦ Mejorar con Claude') : null;
    main.append(
      el('label', { class: 'field sai-field' }, el('span', {}, 'Describe el sonido (en español o inglés)'), text),
      el('div', { class: 'sai-row' },
        el('label', { class: 'field' }, el('span', {}, 'Duración'), dur),
        el('label', { class: 'field' }, el('span', {}, 'Tomas'), takes),
        el('label', { class: 'field' }, el('span', {}, 'Categoría'), roles),
        el('label', { class: 'field sai-infl' }, el('span', {}, 'Libre ↔ Literal'), infl),
        el('label', { class: 'check', title: 'Para ambientes: el final empata con el principio' }, loop, 'En bucle')),
      el('div', { class: 'gen-actions' }, genBtn, improveBtn, status));
    // tomas
    const list = el('div', { class: 'sai-takes' });
    AI.takes.forEach((b, i) => {
      const cv = el('canvas', { class: 'sai-wave' });
      list.append(el('div', { class: 'sai-take' + (des.result === b ? ' on' : '') },
        el('button', { class: 'btn small', onclick: () => play(b, des.aiRole || 'sfx') }, '▶'),
        el('div', { class: 'sai-meta' }, el('b', {}, `Toma ${AI.takes.length - i} · ${b.duration.toFixed(1)} s`), el('small', {}, b._prompt)),
        cv,
        el('button', { class: 'btn small' + (des.result === b ? ' primary' : ''), onclick: () => { des.result = b; des.result.layers = 1; h.rerender(); } }, des.result === b ? '✓ Elegida' : 'Elegir')));
      requestAnimationFrame(() => h.drawPreview(cv, b));
    });
    if (AI.takes.length) main.append(list);
    // destino de la obra, como en los demás generadores
    const g = { name: 'IA · ' + (des.aiText || 'sonido').slice(0, 40), role: des.aiRole || 'sfx' };
    const tgt = el('select', { class: 'target-select' }, el('option', { value: '' }, '— Elegir destino de la obra —'), h.targetOptions().map(([v, n]) => el('option', { value: v, selected: des.target === v }, n)));
    tgt.onchange = () => { des.target = tgt.value; };
    main.append(el('div', { class: 'gen-actions' },
      el('button', { class: 'btn', onclick: stopPlay }, '■'),
      el('span', { class: 'sep' }), tgt,
      el('button', { class: 'btn' + (des.result ? ' primary' : ''), disabled: !des.result, onclick: (e) => window.SoliUI.run(e.currentTarget, () => h.assignResult(g.name), { busy: 'Asignando…', done: 'Asignado', toast: false }) }, 'Asignar a la obra'),
      el('button', { class: 'btn', disabled: !des.result, onclick: (e) => window.SoliUI.run(e.currentTarget, () => h.saveResult(g), { done: 'Guardado', toast: false }) }, 'Guardar en biblioteca'),
      el('button', { class: 'btn', disabled: !des.result, onclick: (e) => window.SoliUI.run(e.currentTarget, () => h.resultToArrangement(g), { done: 'En el arreglo', toast: false }) }, '→ Arreglo')));
  }
  // al entrar con el servidor, se averigua una vez si la IA está activa (Diseño la abre primero)
  const iv = setInterval(() => { if (AI.status) return clearInterval(iv); if (C()?.online?.() && C()?.me?.()) refresh(); }, 2000);
  window.SonoraSoundAI = { render, refresh, state: AI, generateOne };
})();
