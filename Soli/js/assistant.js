'use strict';
/* =========================================================================
 * SOLI — Asistente (Claude) dentro de la app
 *  Panel lateral para consultas y generaciones con el contexto del proyecto:
 *  plan de producción, pistas, clips y selección actual. Habla con el
 *  servidor de Soli (/api/assistant/*), que guarda la clave de la API.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast } = SN;
  const A = { open: false, busy: false, status: null, msgs: [], abort: null, withContext: true, effort: 'medium' };
  const C = () => window.SonoraCollab;
  const histKey = () => 'sonora_ai_' + (C()?.me?.()?.id || 'local');

  const QUICK = [
    ['', 'Consultas rápidas…'],
    ['falta', '¿Qué me falta para la función?', 'Revisa el plan de producción y dime qué me falta para la función: assets y cues pendientes o en revisión, por escena y en orden de urgencia. Termina con los 5 próximos pasos concretos.'],
    ['escena', 'Diseño sonoro de una escena…', 'Propón el diseño sonoro de la escena ', true],
    ['receta', 'Receta para un efecto…', 'Dame la receta para crear este sonido en Soli (generador de Diseño, capas de efectos con valores y orden): ', true],
    ['mezcla', 'Revisar la mezcla actual', 'Revisa la mezcla de las pistas del proyecto (volúmenes, efectos, roles) y dime qué ajustarías y por qué, con valores concretos.'],
    ['clip', 'Efectos para el clip seleccionado', 'Para el clip seleccionado, sugiere capas de efectos (en orden, con valores) según la escena y el propósito del sonido.'],
    ['cues', 'Hoja de cues para el operador', 'Arma la hoja de cues para el operador de la función: tabla por escena con código, disparador (la frase o acción), qué suena, ejecución y notas de seguridad para los momentos encadenados.'],
    ['guion', 'Ordenar un guion técnico (pegar o adjuntar)', 'Ordena este guion técnico para Soli: tablas por escena de cues (código, disparador, efecto, ejecución), assets por categoría (Score, ST, AMB, FOL, WAL, VOZ, SFX) y una lista de pendientes. Guion:\n\n', true],
    ['grabar', 'Plan de grabación de voces', 'Arma un plan de grabación de las voces e instrumentos que faltan: orden de sesiones, micrófono y distancia sugeridos, ajustes de Soli (cuenta atrás, monitoreo, latencia) y qué tomar en cada sesión.'],
  ];

  /* ---------------- contexto del proyecto ---------------- */
  function strip(o) {
    return JSON.parse(JSON.stringify(o || null, (k, v) => (k === 'bufferId' || k === 'color' ? undefined : v)));
  }
  function context() {
    const sel = SN.selClip?.();
    const bufName = (id) => S.buffers[id]?.name || id;
    const tracks = S.tracks.map((t) => ({
      pista: t.name, rol: t.role, volDb: t.volDb, pan: t.pan, mute: !!t.mute, solo: !!t.solo,
      efectosPista: t.fx, plugins: (t.plugins || []).map((p) => p.id || p),
      clips: t.clips.slice(0, 60).map((c) => ({ nombre: c.name || bufName(c.bufferId), inicioBeat: +(+c.start).toFixed(2), duracionSeg: +(+c.duration).toFixed(2), volDb: c.gainDb || 0, fadeIn: c.fadeIn, fadeOut: c.fadeOut, loop: !!c.loop, capas: (c.efx || []).map((x) => (x.on === false ? '(apagada) ' : '') + (SonoraPlugins.get(x.id)?.name || x.id)) })),
      clipsTotales: t.clips.length,
    }));
    const cats = {};
    Object.values(S.buffers).forEach((b) => { if (!b.hidden) cats[b.cat] = (cats[b.cat] || 0) + 1; });
    return JSON.stringify({
      vistaActual: S.view, bpm: S.bpm, compas: S.sig,
      seleccion: { pista: SN.getTrack?.(S.selTrack)?.name || null, clip: sel ? { nombre: sel.c.name || bufName(sel.c.bufferId), pista: sel.t.name, volDb: sel.c.gainDb || 0, loop: !!sel.c.loop, capas: (sel.c.efx || []).map((x) => x.id) } : null },
      audiosPorCategoria: cats,
      pistas: tracks,
      planDeProduccion: strip(S.production),
    });
  }

  /* ---------------- Markdown mínimo y seguro ---------------- */
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  function md(src) {
    const lines = src.replace(/\r/g, '').split('\n'); let html = '', i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; html += `<pre>${esc(buf.join('\n'))}</pre>`; continue; }
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
        const row = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        let t = '<table><thead><tr>' + row(l).map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>'; i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) t += '<tr>' + row(lines[i++]).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>';
        html += t + '</tbody></table>'; continue;
      }
      const h = l.match(/^(#{1,4})\s+(.*)/); if (h) { html += `<h${Math.min(6, h[1].length + 2)}>${inline(h[2])}</h${Math.min(6, h[1].length + 2)}>`; i++; continue; }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
        const ordered = /^\s*\d/.test(l); let t = ordered ? '<ol>' : '<ul>';
        while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) t += `<li>${inline(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`;
        html += t + (ordered ? '</ol>' : '</ul>'); continue;
      }
      if (!l.trim()) { i++; continue; }
      const para = []; while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|\s*([-*•]|\d+[.)])\s|\s*\|)/.test(lines[i])) para.push(lines[i++]);
      if (!para.length) para.push(lines[i++]);
      html += `<p>${para.map(inline).join('<br>')}</p>`;
    }
    return html;
  }

  /* ---------------- historial ---------------- */
  function loadHist() { try { A.msgs = JSON.parse(localStorage.getItem(histKey()) || '[]'); } catch (e) { A.msgs = []; } }
  function saveHist() { try { localStorage.setItem(histKey(), JSON.stringify(A.msgs.slice(-40))); } catch (e) { /* lleno */ } }

  /* ---------------- panel ---------------- */
  async function refreshStatus() {
    if (!C()?.online?.()) { A.status = null; return; }
    try { A.status = await C().api('/api/assistant'); } catch (e) { A.status = { error: e.message }; }
  }
  async function toggle() {
    let d = $('#assistant');
    if (!d) { d = el('aside', { id: 'assistant', class: 'drawer ai-drawer' }); d.addEventListener('keydown', (e) => e.stopPropagation()); document.body.append(d); loadHist(); }
    A.open = !d.classList.contains('open');
    d.classList.toggle('open', A.open);
    $('#btn-assistant')?.classList.toggle('on', A.open);
    if (A.open) { await refreshStatus(); render(); $('#ai-input')?.focus(); }
  }
  function render() {
    const d = $('#assistant'); if (!d) return;
    d.innerHTML = '';
    const isAdmin = C()?.me?.()?.role === 'admin';
    d.append(el('header', {},
      el('h3', {}, '✦ Asistente', el('span', { class: 'ai-sub' }, ' · Claude')),
      el('div', { class: 'ai-head-tools' },
        A.msgs.length ? el('button', { class: 'icon-btn', title: 'Nueva conversación', onclick: () => { if (A.busy) return; A.msgs = []; saveHist(); render(); } }, '⟲') : null,
        isAdmin && A.status?.sdk ? el('button', { class: 'icon-btn', title: 'Configurar la clave de la API', onclick: () => keyForm(true) }, '⚙') : null,
        el('button', { class: 'icon-btn', title: 'Cerrar', onclick: toggle }, '✕'))));
    const body = el('div', { class: 'ai-list', id: 'ai-list' });
    d.append(body);
    if (!C()?.online?.()) {
      body.append(el('div', { class: 'ai-empty' }, el('p', {}, 'El asistente necesita el servidor de Soli.'), el('p', { class: 'hint' }, 'Abre Soli con «ABRIR SOLI» (no con index.html) y entra con tu cuenta.')));
      return;
    }
    const st = A.status || {};
    if (st.error) { body.append(el('div', { class: 'ai-empty' }, el('p', {}, 'No se pudo consultar el asistente: ' + st.error))); return; }
    if (!st.sdk) {
      body.append(el('div', { class: 'ai-empty' }, el('p', {}, 'Falta instalar el asistente en esta PC.'), el('p', { class: 'hint' }, 'Cierra la ventana negra de Soli y vuelve a abrir «ABRIR SOLI» con internet: lo instala solo la primera vez.')));
      return;
    }
    if (!st.configured) { if (isAdmin) keyForm(false, body); else body.append(el('div', { class: 'ai-empty' }, el('p', {}, 'El administrador todavía no activó el asistente.'))); return; }
    if (!A.msgs.length) {
      body.append(el('div', { class: 'ai-empty' },
        el('p', {}, 'Pregunta lo que necesites sobre la obra, el sonido o cómo hacerlo en Soli. Ve tu plan de producción, tus pistas y lo que tengas seleccionado.'),
        el('p', { class: 'hint' }, 'Ejemplos: «¿qué cues de la escena IV no tienen audio?», «receta para una risa de Satanás en catedral», «ordena este guion técnico».')));
    }
    A.msgs.forEach((m, i) => body.append(msgNode(m, i)));
    d.append(composer());
    body.scrollTop = body.scrollHeight;
  }
  function msgNode(m, i) {
    const n = el('div', { class: 'ai-msg ' + m.role + (m.error ? ' err' : '') });
    if (m.role === 'user') n.append(el('div', { class: 'ai-bubble' }, m.content.length > 1200 ? m.content.slice(0, 1200) + '… (' + m.content.length + ' caracteres)' : m.content));
    else {
      const b = el('div', { class: 'ai-bubble md' }); b.innerHTML = md(m.content || (A.busy && i === A.msgs.length - 1 ? '…' : ''));
      n.append(b);
      if (m.notice) n.append(el('p', { class: 'ai-notice' }, m.notice));
      if (m.content && !(A.busy && i === A.msgs.length - 1)) n.append(el('div', { class: 'ai-tools' },
        el('button', { class: 'btn mini', onclick: () => { navigator.clipboard?.writeText(m.content).then(() => toast('✓ Copiado')).catch(() => toast('No se pudo copiar')); } }, 'Copiar'),
        el('button', { class: 'btn mini', onclick: () => SN.download(new Blob([m.content], { type: 'text/markdown' }), 'sonora-asistente.md') }, 'Descargar .md')));
    }
    return n;
  }
  function composer() {
    const ta = el('textarea', { id: 'ai-input', rows: 3, placeholder: 'Escribe tu consulta… (Enter envía · Shift+Enter nueva línea)' });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(ta.value); } });
    const quick = el('select', { class: 'ai-quick', title: 'Consultas frecuentes' }, QUICK.map(([v, n]) => el('option', { value: v }, n)));
    quick.onchange = () => {
      const q = QUICK.find((x) => x[0] === quick.value); quick.value = ''; if (!q) return;
      if (q[3]) { ta.value = q[2]; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } else ask(q[2]);
    };
    const file = el('label', { class: 'btn mini', title: 'Adjuntar un texto (.txt, .md, .csv): guion técnico, lista de cues…' }, '📎 Texto', el('input', { type: 'file', accept: '.txt,.md,.csv,.json,text/*', hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 2e6) return toast('El archivo es muy grande (máx. 2 MB de texto)'); ta.value = (ta.value ? ta.value + '\n\n' : '') + `--- ${f.name} ---\n` + await f.text(); ta.focus(); } }));
    const ctxBox = el('label', { class: 'ai-check', title: 'Enviar el plan de producción, las pistas y la selección actual' }, el('input', { type: 'checkbox', checked: A.withContext, onchange: (e) => { A.withContext = e.target.checked; } }), 'Incluir el proyecto');
    const eff = el('select', { class: 'ai-effort', title: 'Profundidad: más profundo tarda más y cuesta más' }, [['low', 'Rápido'], ['medium', 'Normal'], ['high', 'A fondo']].map(([v, n]) => el('option', { value: v, selected: v === A.effort }, n)));
    eff.onchange = () => { A.effort = eff.value; };
    const send = A.busy
      ? el('button', { class: 'btn', onclick: () => A.abort?.abort() }, '■ Detener')
      : el('button', { class: 'btn primary', onclick: () => ask(ta.value) }, 'Enviar');
    return el('footer', { class: 'ai-composer' }, el('div', { class: 'ai-row' }, quick, eff), ta, el('div', { class: 'ai-row' }, ctxBox, file, send));
  }
  function keyForm(modalMode, into) {
    const inp = el('input', { type: 'password', placeholder: 'sk-ant-…', autocomplete: 'off', spellcheck: 'false' });
    const msg = el('p', { class: 'hint' });
    const save = async (clear) => {
      msg.textContent = clear ? 'Quitando…' : 'Comprobando la clave…';
      try { A.status = await C().api('/api/assistant/key', { method: 'POST', body: JSON.stringify({ key: clear ? '' : inp.value }) }); toast(clear ? 'Clave quitada' : 'Asistente activado'); m?.remove(); render(); } catch (e) { msg.textContent = e.message; }
    };
    const st = A.status || {};
    const box = el('div', { class: 'ai-key' },
      el('p', {}, el('b', {}, 'Activar el asistente')),
      el('ol', { class: 'ai-steps' },
        el('li', {}, 'Entra a platform.claude.com con tu cuenta y agrega créditos (la API se paga por uso, aparte de la suscripción de claude.ai).'),
        el('li', {}, 'En «API Keys», crea una clave y cópiala.'),
        el('li', {}, 'Pégala aquí. Se guarda solo en esta PC, en la carpeta del servidor; nadie del equipo la ve.')),
      st.source === 'env' ? el('p', { class: 'hint' }, 'Ahora se usa la clave de la variable ANTHROPIC_API_KEY.') : st.hint ? el('p', { class: 'hint' }, 'Clave actual: ' + st.hint) : null,
      el('div', { class: 'row-form' }, inp, el('button', { class: 'btn primary', onclick: () => save(false) }, 'Guardar')),
      st.source === 'file' ? el('button', { class: 'btn mini', onclick: () => save(true) }, 'Quitar la clave') : null,
      msg);
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') save(false); });
    let m = null;
    if (modalMode) { m = el('div', { class: 'modal' }, el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Asistente'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), box)); m.addEventListener('click', (e) => { if (e.target === m) m.remove(); }); document.body.append(m); }
    else into.append(box);
    setTimeout(() => inp.focus(), 50);
  }

  /* ---------------- conversación ---------------- */
  async function ask(text) {
    text = (text || '').trim();
    if (!text || A.busy) return;
    A.msgs.push({ role: 'user', content: text });
    const reply = { role: 'assistant', content: '' };
    A.msgs.push(reply); A.busy = true; render();
    A.abort = new AbortController();
    const history = A.msgs.slice(0, -1).filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    let pending = false;
    const paint = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; const nodes = document.querySelectorAll('#ai-list .ai-msg.assistant .ai-bubble'); const b = nodes[nodes.length - 1]; if (b) { b.innerHTML = md(reply.content || '…'); const l = $('#ai-list'); if (l) l.scrollTop = l.scrollHeight; } }); };
    try {
      const r = await fetch('/api/assistant/chat', {
        method: 'POST', signal: A.abort.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + C().token() },
        body: JSON.stringify({ messages: history, context: A.withContext ? context() : '', effort: A.effort }),
      });
      if (!r.ok) { let m = 'Error ' + r.status; try { m = (await r.json()).error || m; } catch (e) { /* */ } throw new Error(m); }
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl; while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1); if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.t === 'text') { reply.content += ev.d; paint(); }
          else if (ev.t === 'notice') reply.notice = ev.d;
          else if (ev.t === 'error') { reply.error = true; reply.content = (reply.content ? reply.content + '\n\n' : '') + '⚠ ' + ev.d; }
        }
      }
    } catch (e) {
      if (e.name === 'AbortError') reply.notice = 'Detenido.';
      else { reply.error = true; reply.content = (reply.content ? reply.content + '\n\n' : '') + '⚠ ' + e.message; }
    }
    if (!reply.content && !reply.error) { reply.error = true; reply.content = '⚠ Sin respuesta.'; }
    A.busy = false; A.abort = null; saveHist(); render();
  }

  /* ---------------- botón en la barra superior ---------------- */
  const btn = el('button', { class: 'btn ai-btn', id: 'btn-assistant', title: 'Asistente (Claude): consultas y generaciones con el contexto del proyecto', 'aria-label': 'Asistente', onclick: toggle }, window.SoliIcons ? SoliIcons.svg('sparkles') : '✦');
  $('#people')?.before(btn);
  window.SonoraAssistant = { toggle, ask, context, md };
})();
