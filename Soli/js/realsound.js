'use strict';
/* =========================================================================
 * SOLI — Diseño con sonidos reales
 *  En cada generador de Diseño hay tres fuentes, de la más real a la más
 *  controlable:
 *   · Grabación real (Freesound.org): grabaciones reales con licencia libre.
 *     Soli arma la búsqueda a partir del generador y sus perillas, deja
 *     escuchar cada resultado y lo trae a Diseño con su crédito.
 *   · IA (ElevenLabs): crea el sonido desde una descripción realista armada
 *     con las mismas perillas.
 *   · Sintético: el generador de siempre (sin internet).
 * ========================================================================= */
const SonoraReal = (() => {
  const SN = window.Sonora;
  const { S, el, toast, ctx } = SN;
  const C = () => window.SonoraCollab;
  const R = { status: null, results: {}, q: {}, playing: null };
  const pick = (arr, i) => arr[Math.max(0, Math.min(arr.length - 1, Math.round(i)))];
  const lvl = (v, a, b, c) => (v < 0.34 ? a : v < 0.67 ? b : c);
  /** Búsqueda (inglés, lo que mejor encuentra en Freesound) y descripción para la IA, según generador y perillas. */
  const MAP = {
    viento: (p) => [lvl(p.int, 'gentle breeze wind', 'wind ambience', 'strong wind storm howling'), `${lvl(p.int, 'Gentle night breeze', 'Steady wind', 'Strong howling desert wind')} blowing outdoors, ${p.gust > 0.5 ? 'with gusts' : 'steady'}, realistic field recording`],
    noche: () => ['night crickets ambience', 'Quiet countryside night ambience with crickets and distant insects, realistic field recording'],
    fogata: () => ['campfire crackling', 'Close campfire crackling and popping wood, realistic outdoor recording'],
    lluvia: (p) => [lvl(p.int ?? 0.5, 'light rain', 'rain ambience', 'heavy rain storm'), `${lvl(p.int ?? 0.5, 'Light', 'Steady', 'Heavy')} rain falling, realistic field recording`],
    sala: () => ['stone hall room tone castle', 'Large empty stone hall room tone with soft distant reverb, realistic'],
    templo: () => ['church interior ambience quiet', 'Quiet ancient temple interior ambience, soft air and distant echoes, realistic'],
    interior: () => ['house interior room tone fireplace', 'Warm small house interior ambience, quiet room tone, realistic'],
    establo: () => ['barn animals sheep donkey', 'Stable at night with sheep, a donkey and soft hay movements, realistic recording'],
    multitud: (p) => [lvl(p.size ?? 0.5, 'small crowd murmur', 'crowd walla murmur', 'large crowd murmur'), 'Crowd of people murmuring indistinctly in a town square, realistic walla'],
    susurros: () => ['whispers crowd', 'Several people whispering indistinctly, close and secretive, realistic'],
    risas: () => ['crowd laughter', 'Group of people laughing together, natural and realistic'],
    pasos: (p) => { const s = pick(['stone', 'dirt', 'wood', 'sand'], p.surf || 0); return [`footsteps ${s}${p.rate > 3 ? ' running' : ' walking'}`, `${p.rate > 3 ? 'Running' : 'Walking'} footsteps on ${s}, ${Math.round(p.steps || 8)} steps, realistic foley`]; },
    puerta: (p) => ['knocking wooden door', `${Math.round(p.n || 3)} ${p.force > 0.6 ? 'loud urgent' : 'gentle'} knocks on a heavy wooden door, realistic foley`],
    taller: () => ['carpentry workshop hammer saw wood', 'Carpenter workshop: hammer on wood and hand saw, realistic recording'],
    pergamino: () => ['paper scroll unroll', 'Old parchment scroll being unrolled and handled, realistic foley'],
    agua: () => ['water pouring jug', 'Water poured from a clay jug into a bowl, realistic foley'],
    aparicion: () => ['magical shimmer angelic choir', 'Heavenly angelic appearance: shimmering choir and bright chimes swelling, cinematic'],
    desaparicion: () => ['magic disappear whoosh', 'Magical disappearance: shimmer fading into a soft whoosh, cinematic'],
    destello: () => ['sparkle chime glitter', 'Short bright sparkle chime, magical glitter, clean'],
    impactoluz: () => ['cinematic impact bright', 'Bright cinematic impact with shimmering tail, powerful'],
    barrido: () => ['whoosh sweep', 'Smooth cinematic whoosh sweep from left to right'],
    latidos: (p) => ['heartbeat', `Human heartbeat ${p.bpm > 90 ? 'racing fast' : 'slow and steady'}, close and deep, realistic`],
    rugido: () => ['monster roar demon', 'Deep demonic monster roar with growl, terrifying, cinematic'],
    retirada: () => ['dark drone fade out', 'Dark ominous drone fading away into silence, cinematic'],
    desenvainar: () => ['sword unsheath', 'Metal sword drawn from its sheath, sharp ring, realistic foley'],
    espadas: () => ['sword fight clash', 'Sword battle: several metal swords clashing, realistic foley'],
    choque: () => ['sword clash hit', 'Single heavy sword clash impact with metallic ring'],
    bebe: () => ['baby crying newborn', 'Newborn baby crying softly, realistic'],
  };
  const queryOf = (gen, p) => (MAP[gen.id] ? MAP[gen.id](p || {}) : [gen.name, gen.desc || gen.name]);

  async function refresh() {
    if (!C()?.online?.()) { R.status = { offline: true }; return R.status; }
    try { R.status = await C().api('/api/freesound'); } catch (e) { R.status = { error: e.message }; }
    return R.status;
  }
  async function get(p) { const r = await fetch(p, { headers: { Authorization: 'Bearer ' + C().token() } }); if (!r.ok) { let m = 'Error ' + r.status; try { m = (await r.json()).error || m; } catch (e) { /* */ } throw new Error(m); } return r; }
  const stop = () => { if (R.playing) { try { R.playing.stop(); } catch (e) { /* */ } R.playing = null; } };
  const cache = new Map();
  async function fetchSound(id) {
    if (cache.has(id)) return cache.get(id);
    const r = await get('/api/freesound/sound/' + id), credit = decodeURIComponent(r.headers.get('X-Credit') || '');
    const buf = await ctx.decodeAudioData(await r.arrayBuffer()); buf.credit = credit; cache.set(id, buf); return buf;
  }
  function keyForm(box, rerender) {
    const inp = el('input', { type: 'password', placeholder: 'Clave de Freesound', autocomplete: 'off', spellcheck: 'false' });
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    const btn = el('button', { class: 'btn primary' }, 'Activar');
    btn.onclick = () => window.SoliUI.run(btn, async () => { R.status = await C().api('/api/freesound/key', { method: 'POST', body: JSON.stringify({ key: inp.value }) }); }, { busy: 'Guardando…', done: 'Activado', toast: 'Listo: sonidos reales activados', after: () => setTimeout(rerender, 600) });
    box.append(el('div', { class: 'ai-key' }, el('p', {}, el('b', {}, 'Activar los sonidos reales (Freesound, gratis)')),
      el('ol', { class: 'ai-steps' }, el('li', {}, 'Crea una cuenta en freesound.org.'), el('li', {}, 'Pide tu clave en freesound.org/apiv2/apply (es inmediata y gratuita).'), el('li', {}, 'Pega la «Client secret / API key» aquí. Se guarda solo en la PC del servidor.')),
      el('div', { class: 'row-form' }, inp, btn)));
  }
  /**
   * Sección «Sonido real / IA» del generador. h: { gen, params, role, onResult(buffer, info), rerender }
   */
  function panel(h) {
    const g = h.gen, box = el('section', { class: 'real-box' });
    const [q0, prompt0] = queryOf(g, h.params);
    const draw = async () => {
      box.innerHTML = '';
      const st = R.status || (await refresh());
      const head = el('div', { class: 'real-head' }, el('b', {}, 'Más real'), el('span', { class: 'hint' }, 'Grabaciones reales de Freesound o una versión creada con IA, a partir de este mismo sonido y sus perillas.'));
      box.append(head);
      if (st.offline) { box.append(el('p', { class: 'hint' }, 'Necesita el servidor de Soli (ábrelo con «ABRIR SOLI») e internet.')); return; }
      const isAdmin = C()?.me?.()?.role === 'admin';
      // --- grabaciones reales ---
      const qIn = el('input', { value: R.q[g.id] ?? q0, 'aria-label': 'Buscar en Freesound', spellcheck: 'false' }); qIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') sBtn.click(); });
      const free = el('input', { type: 'checkbox', checked: true });
      const list = el('div', { class: 'real-list' });
      const paint = (res) => {
        list.innerHTML = '';
        if (!res) return;
        if (!res.results.length) { list.append(el('p', { class: 'hint' }, 'Sin resultados. Prueba con otras palabras (en inglés funciona mejor).')); return; }
        res.results.forEach((x) => {
          const play = el('button', { class: 'icon-btn', title: 'Escuchar', 'aria-label': 'Escuchar ' + x.name }, '▶');
          play.onclick = () => window.SoliUI.run(play, async () => { stop(); const b = await fetchSound(x.id); ctx.resume(); R.playing = ctx.createBufferSource(); R.playing.buffer = b; R.playing.connect((SN.buses[g.role] || SN.buses.sfx).input); R.playing.start(); }, { toast: false, hold: 400 });
          const use = el('button', { class: 'btn small primary' }, 'Usar');
          use.onclick = () => window.SoliUI.run(use, async () => { stop(); const b = await fetchSound(x.id); h.onResult(b, { source: 'freesound', credit: b.credit, name: x.name }); }, { busy: 'Trayendo…', done: 'En Diseño', toast: `Listo: «${x.name}» de ${x.user} en Diseño` });
          list.append(el('div', { class: 'real-row' }, play,
            el('div', { class: 'real-meta' }, el('b', {}, x.name), el('small', {}, `${x.user} · ${x.duration.toFixed(1)} s · ${x.license}${x.rating ? ' · ★ ' + x.rating.toFixed(1) : ''}`)),
            el('a', { class: 'icon-btn ghost', href: x.url, target: '_blank', rel: 'noopener', title: 'Ver en Freesound', 'aria-label': 'Ver en Freesound' }, '↗'), use));
        });
      };
      const sBtn = el('button', { class: 'btn' }, 'Buscar');
      sBtn.onclick = () => window.SoliUI.run(sBtn, async () => { R.q[g.id] = qIn.value; const p = new URLSearchParams({ q: qIn.value, free: free.checked ? '1' : '0', max: g.role === 'amb' ? 120 : 30 }); R.results[g.id] = await (await get('/api/freesound/search?' + p)).json(); paint(R.results[g.id]); return R.results[g.id].count; }, { busy: 'Buscando…', done: (n) => `${n.toLocaleString('es')} encontrados`, toast: false });
      const realCol = el('div', { class: 'real-col' }, el('h4', { class: 'mini' }, 'Grabación real · Freesound'));
      if (st.error) realCol.append(el('p', { class: 'hint' }, st.error));
      else if (!st.configured) { if (isAdmin) keyForm(realCol, draw); else realCol.append(el('p', { class: 'hint' }, 'El administrador todavía no activó Freesound.')); }
      else { realCol.append(el('div', { class: 'row-form' }, qIn, sBtn), el('label', { class: 'check', title: 'CC0 y CC BY: se pueden usar en la obra dando crédito al autor. Desmarca para incluir también licencias no comerciales.' }, free, 'Solo licencias libres (CC0 y CC BY)'), list); paint(R.results[g.id]); }
      // --- IA ---
      const ai = window.SonoraSoundAI?.state.status, aiCol = el('div', { class: 'real-col' }, el('h4', { class: 'mini' }, 'Con IA · ElevenLabs'));
      const pIn = el('textarea', { rows: 2, spellcheck: 'false' }); pIn.value = prompt0; pIn.addEventListener('keydown', (e) => e.stopPropagation());
      const aBtn = el('button', { class: 'btn' }, 'Crear con IA');
      aBtn.onclick = () => window.SoliUI.run(aBtn, async () => { const loop = g.role === 'amb'; const b = await window.SonoraSoundAI.generateOne({ text: pIn.value, loop, duration: loop ? 20 : '' }); h.onResult(b, { source: 'ia', credit: 'Creado con IA (ElevenLabs)', name: g.name }); }, { busy: 'Creando…', done: 'En Diseño', toast: `Listo: «${g.name}» creado con IA` });
      if (ai == null && window.SonoraSoundAI) window.SonoraSoundAI.refresh().then(() => { if (box.isConnected && window.SonoraSoundAI.state.status?.configured) draw(); });
      if (ai?.configured) aiCol.append(pIn, el('div', { class: 'row-form' }, aBtn));
      else aiCol.append(el('p', { class: 'hint' }, 'Actívala en Diseño → «Sonido con IA» (necesita una clave de ElevenLabs).'));
      box.append(el('div', { class: 'real-cols' }, realCol, aiCol));
    };
    draw();
    return box;
  }
  /** Lista de créditos de los sonidos reales usados (para el programa de mano). */
  function credits() {
    return [...new Set(Object.values(S.buffers).filter((b) => !b.hidden && b.credit && /freesound/.test(b.credit)).map((b) => b.credit))];
  }
  return { panel, refresh, queryOf, credits, state: R };
})();
window.SonoraReal = SonoraReal;
