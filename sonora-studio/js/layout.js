'use strict';
/* =========================================================================
 * SOLI — Personalización de la interfaz, edición y «Acerca de»
 *  - panelGrid: paneles reordenables / redimensionables / plegables
 *  - divisores arrastrables (biblioteca y panel inferior)
 *  - temas, color de acento, tamaño de interfaz, vistas visibles
 *  - SonoraEdition: punto único para una futura edición con donaciones o
 *    licencia. Hoy todo está desbloqueado; nada depende de un pago.
 * ========================================================================= */
const SonoraEdition = (() => {
  const cfg = window.SONORA_CONFIG || {};
  const E = {
    name: 'Soli', version: '0.15.2', edition: cfg.edition || 'community',
    support: { url: '', reminder: false, every: 15, message: '', ...(cfg.support || {}) },
    /** Punto de extensión: hoy siempre true. Una edición futura puede consultar aquí una licencia. */
    has(feature) { void feature; return true; },
    launches() { try { const n = +(localStorage.getItem('sonora_launches') || 0) + 1; localStorage.setItem('sonora_launches', n); return n; } catch (e) { return 0; } },
  };
  return E;
})();

const SonoraLayout = (() => {
  const SN = window.Sonora;
  const { S, el, $, $$, toast } = SN;
  const uid = () => window.SonoraCollab?.me?.()?.id || 'local';
  const KEY = () => 'sonora_ui_' + uid();
  const DEFAULT = { theme: 'studio', accent: '#19b89a', zoom: 1, browser: true, devices: true, browserW: 250, devicesH: 168, hidden: ['session'], grids: {}, v5: true, v6: true };
  let ui = load();
  function load() {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY()) || '{}'), u = { ...DEFAULT, ...stored };
      // v0.5: Visual se quitó; Sesión queda oculta por defecto (se activa en ⚙ → Vistas en la barra)
      if (!u.v5) { u.v5 = true; u.hidden = [...new Set([...(u.hidden || []).filter((v) => v !== 'visual'), 'session'])]; }
      // v0.15: un solo acento (verde azulado de la barra); quien conservaba el violeta de fábrica pasa al nuevo
      if (!stored.v6) { u.v6 = true; if (u.accent === '#8b6cff') u.accent = DEFAULT.accent; }
      return u;
    } catch (e) { return { ...DEFAULT }; }
  }
  function save() { try { localStorage.setItem(KEY(), JSON.stringify(ui)); } catch (e) { /* */ } }
  const THEMES = {
    studio: { name: 'Estudio', vars: { '--bg': '#111318', '--bg2': '#14171c', '--panel': '#171a20', '--panel2': '#1d222a', '--line': '#252b34', '--line2': '#303640' } },
    stage: { name: 'Escenario (negro)', vars: { '--bg': '#000000', '--bg2': '#07080b', '--panel': '#0e1015', '--panel2': '#161920', '--line': '#1f232d', '--line2': '#2c3240' } },
    midnight: { name: 'Medianoche', vars: { '--bg': '#070b18', '--bg2': '#0c1226', '--panel': '#121a33', '--panel2': '#18223f', '--line': '#22305a', '--line2': '#2e3f70' } },
    slate: { name: 'Pizarra', vars: { '--bg': '#15171c', '--bg2': '#1b1e25', '--panel': '#22262f', '--panel2': '#2a2f3a', '--line': '#343a48', '--line2': '#424a5c' } },
  };
  // texto sobre el acento: oscuro si el color es claro, blanco si es oscuro (contraste ≥ 4,5:1)
  function onAccent(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff';
    const c = [0, 2, 4].map((i) => { const v = parseInt(m[1].substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return L > 0.18 ? '#04120e' : '#fff';
  }
  function applyUI() {
    const r = document.documentElement.style;
    Object.entries(THEMES[ui.theme]?.vars || THEMES.studio.vars).forEach(([k, v]) => r.setProperty(k, v));
    r.setProperty('--accent', ui.accent); r.setProperty('--on-accent', onAccent(ui.accent)); r.setProperty('--browser-w', ui.browserW + 'px'); r.setProperty('--devices-h', ui.devicesH + 'px');
    document.body.style.zoom = ui.zoom === 1 ? '' : ui.zoom;
    document.body.classList.toggle('no-browser', !ui.browser); document.body.classList.toggle('no-devices', !ui.devices);
    $$('#views button').forEach((b) => { b.hidden = ui.hidden.includes(b.dataset.view); });
    window.dispatchEvent(new Event('resize'));
  }

  /* ---------------- rejilla de paneles ---------------- */
  function panelGrid(view, panels) {
    const g = (ui.grids[view] = ui.grids[view] || { order: [], span: {}, collapsed: {} });
    const ids = panels.map((p) => p.id);
    g.order = g.order.filter((id) => ids.includes(id)).concat(ids.filter((id) => !g.order.includes(id)));
    const grid = el('div', { class: 'panel-grid' });
    const rerender = () => { save(); SN.Views[view.replace(/\d+$/, '')]?.render(); }; // «live2» = nueva distribución de la vista live
    g.order.forEach((id) => {
      const p = panels.find((x) => x.id === id), span = g.span[id] || p.span || 1, collapsed = g.collapsed[id] ?? !!p.collapsed;
      const head = el('header', { class: 'panel-head', draggable: 'true', title: 'Arrastra para mover el panel' },
        el('span', { class: 'grip' }, '⠿'), el('h3', {}, p.title), el('span', { class: 'grow' }),
        el('button', { class: 'icon-btn ghost', title: 'Cambiar ancho', onclick: (e) => { e.stopPropagation(); g.span[id] = (span % 3) + 1; rerender(); } }, ['▯', '▭', '▬'][span - 1]),
        el('button', { class: 'icon-btn ghost', title: collapsed ? 'Desplegar' : 'Plegar', onclick: (e) => { e.stopPropagation(); g.collapsed[id] = !collapsed; rerender(); } }, collapsed ? '▸' : '▾'));
      const node = el('section', { class: 'panel' + (collapsed ? ' collapsed' : ''), 'data-panel': id, style: `grid-column: span ${span}` }, head, collapsed ? null : el('div', { class: 'panel-body' }, p.body()));
      head.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-sonora-panel', id); e.dataTransfer.effectAllowed = 'move'; node.classList.add('dragging'); });
      head.addEventListener('dragend', () => node.classList.remove('dragging'));
      node.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('application/x-sonora-panel')) { e.preventDefault(); node.classList.add('drop'); } });
      node.addEventListener('dragleave', () => node.classList.remove('drop'));
      node.addEventListener('drop', (e) => {
        const from = e.dataTransfer.getData('application/x-sonora-panel'); node.classList.remove('drop');
        if (!from || from === id) return; e.preventDefault();
        const o = g.order.filter((x) => x !== from); o.splice(o.indexOf(id), 0, from); g.order = o; rerender();
      });
      grid.append(node);
    });
    return grid;
  }

  /* ---------------- divisores ---------------- */
  function splitters() {
    const main = $('.main'), browser = $('.browser'), devices = $('#devices');
    const v = el('div', { class: 'splitter v', title: 'Arrastra para cambiar el ancho de la biblioteca' });
    browser.after(v);
    const h = el('div', { class: 'splitter h', title: 'Arrastra para cambiar el alto del panel' });
    devices.before(h);
    const drag = (node, fn) => node.addEventListener('pointerdown', (e) => {
      e.preventDefault(); node.setPointerCapture(e.pointerId); node.classList.add('on');
      const mv = (ev) => { fn(ev); applyUI(); };
      const up = () => { node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); node.classList.remove('on'); save(); };
      node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up);
    });
    drag(v, (e) => { ui.browserW = Math.round(Math.min(520, Math.max(170, (e.clientX - main.getBoundingClientRect().left) / (ui.zoom || 1)))); });
    drag(h, (e) => { ui.devicesH = Math.round(Math.min(420, Math.max(90, (window.innerHeight - e.clientY) / (ui.zoom || 1)))); });
  }

  /* ---------------- diálogo de personalización ---------------- */
  function openCustomize() {
    const m = el('div', { class: 'modal' }), body = el('div', { class: 'custom-box' });
    const draw = () => {
      body.innerHTML = '';
      const chk = (label, k) => { const i = el('input', { type: 'checkbox', checked: !!ui[k] }); i.onchange = () => { ui[k] = i.checked; save(); applyUI(); }; return el('label', { class: 'check' }, i, label); };
      body.append(
        el('h4', { class: 'mini' }, 'Tema'), el('div', { class: 'seg-btns' }, Object.entries(THEMES).map(([id, t]) => el('button', { class: ui.theme === id ? 'on' : '', onclick: () => { ui.theme = id; save(); applyUI(); draw(); } }, t.name))),
        el('h4', { class: 'mini' }, 'Color de acento'), el('div', { class: 'swatches' }, ['#19b89a', '#3b82f6', '#8b6cff', '#06b6d4', '#f59e0b', '#f43f5e', '#ec4899'].map((c) => el('button', { class: 'sw' + (ui.accent === c ? ' on' : ''), style: `--pc:${c}`, onclick: () => { ui.accent = c; save(); applyUI(); draw(); } }))),
        el('h4', { class: 'mini' }, 'Tamaño de la interfaz'), el('div', { class: 'seg-btns' }, [[0.9, 'Compacta'], [1, 'Normal'], [1.1, 'Grande'], [1.25, 'Muy grande']].map(([z, n]) => el('button', { class: ui.zoom === z ? 'on' : '', onclick: () => { ui.zoom = z; save(); applyUI(); draw(); } }, n))),
        el('h4', { class: 'mini' }, 'Paneles'), chk('Mostrar la biblioteca (izquierda)', 'browser'), chk('Mostrar el panel de efectos de pista (abajo)', 'devices'),
        el('p', { class: 'hint' }, 'Arrastra el borde de la biblioteca o del panel inferior para cambiar su tamaño. En Live, arrastra la cabecera ⠿ de un panel para moverlo, usa ▯▭▬ para su ancho y ▾ para plegarlo.'),
        el('h4', { class: 'mini' }, 'Vistas en la barra'), el('div', { class: 'perm-grid' }, $$('#views button').map((b) => { const i = el('input', { type: 'checkbox', checked: !ui.hidden.includes(b.dataset.view) }); i.onchange = () => { ui.hidden = i.checked ? ui.hidden.filter((x) => x !== b.dataset.view) : [...ui.hidden, b.dataset.view]; save(); applyUI(); }; return el('label', { class: 'check' }, i, b.textContent.replace(/^\d/, '').trim()); })),
        el('div', { class: 'modal-actions' }, el('button', { class: 'btn ghost', onclick: () => { ui = { ...DEFAULT, grids: {} }; save(); applyUI(); SN.renderAll(); draw(); toast('Interfaz restablecida'); } }, 'Restablecer todo'), el('button', { class: 'btn primary', onclick: () => m.remove() }, 'Listo')));
    };
    m.append(el('div', { class: 'modal-card' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Personalizar la interfaz'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), el('p', { class: 'hint' }, 'Estos ajustes se guardan para tu usuario en este equipo; cada persona acomoda Soli a su gusto.'), body));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m); draw();
  }

  /* ---------------- acerca de / apoyar ---------------- */
  function openAbout(reminder) {
    const E = SonoraEdition, m = el('div', { class: 'modal' });
    m.append(el('div', { class: 'modal-card about' }, el('header', { class: 'modal-head' }, el('h2', {}, reminder ? 'Gracias por usar Soli' : 'Acerca de Soli'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')),
      el('p', {}, el('b', {}, `${E.name} ${E.version}`), ' · estudio de sonido para teatro, cine y música en vivo.'),
      el('p', { class: 'hint' }, 'Arreglo, mezcla, editor, máster, instrumento, separación de pistas, producción, diseño sonoro, función y Live.'),
      el('div', { class: 'support' }, el('h4', { class: 'mini' }, 'Apoyar el proyecto'),
        E.support.url ? [el('p', {}, E.support.message || 'Soli es gratuito y funciona completo. Si te sirve, puedes apoyar su desarrollo con una donación.'), el('a', { class: 'btn primary', href: E.support.url, target: '_blank', rel: 'noopener' }, '♥ Donar')]
          : el('p', { class: 'hint' }, 'Soli funciona completo y sin límites. Más adelante habrá una forma de apoyar el proyecto con donaciones.')),
      el('div', { class: 'support' }, el('h4', { class: 'mini' }, 'Diagnóstico'),
        el('p', { class: 'hint' }, `Errores registrados en este navegador: ${window.SonoraLog?.list().length || 0}. El informe incluye la versión, el navegador y los errores; no incluye contraseñas ni el proyecto.`),
        el('button', { class: 'btn small', onclick: async (e) => { const ok = await window.SonoraLog?.copy(); e.target.textContent = ok ? '✓ Informe copiado' : '✓ Informe descargado'; } }, 'Copiar informe de errores')),
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn', onclick: () => m.remove() }, reminder ? 'Seguir usando Soli' : 'Cerrar'))));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m);
  }

  /* ---------------- botones de la barra superior ---------------- */
  function topButtons() {
    const bar = $('.top-actions'), help = $('#btn-help');
    const add = (attrs, icon) => { const b = el('button', { class: 'btn', ...attrs }, SoliIcons.svg(icon)); bar.insertBefore(b, help); return b; };
    const sep = (before) => bar.insertBefore(el('span', { class: 'tb-sep', 'aria-hidden': 'true' }), before);
    const midi = add({ id: 'midi-dot', class: 'btn ovf', title: 'MIDI y controladores', onclick: () => SonoraMIDI.openSettings() }, 'piano');
    add({ class: 'btn ovf', title: 'Plugins', onclick: () => SonoraPluginUI.openManager() }, 'plug');
    add({ class: 'btn ovf', title: 'Control remoto: celular y OSC', onclick: () => SonoraRemote.openModal() }, 'smartphone');
    // menú de desbordamiento: en barras estrechas MIDI, plugins, remoto y ayuda pasan aquí, en el mismo orden
    add({ id: 'tb-more', class: 'btn', title: 'Más herramientas', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => overflowMenu(e.currentTarget) }, 'ellipsis');
    const cfg = add({ title: 'Personalizar la interfaz', onclick: openCustomize }, 'settings');
    help.classList.add('ovf');
    sep(midi); sep(cfg); // [deshacer · rehacer] | [MIDI · plugins · remoto] | [ajustes · ayuda] | exportar
    $('.topbar .logo').addEventListener('click', () => openAbout(false));
    window.SoliTips?.scan($('.topbar'));
  }
  /** Menú [···] de la fila 1: lista los botones marcados .ovf con su icono, nombre y atajo; cada entrada pulsa el botón original. */
  function overflowMenu(anchor) {
    const old = $('#tb-menu'); if (old) { old.remove(); anchor.setAttribute('aria-expanded', 'false'); return; }
    const items = $$('.topbar .top-actions .ovf');
    const menu = el('div', { id: 'tb-menu', class: 'soli-menu', role: 'menu', 'aria-label': 'Más herramientas' });
    const outside = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(false); };
    const close = (focus) => { menu.remove(); anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside, true); if (focus) anchor.focus(); };
    items.forEach((b) => {
      const t = b.dataset.tip || b.title || b.getAttribute('aria-label') || '', m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(t);
      const icon = b.querySelector('svg')?.cloneNode(true);
      menu.append(el('button', { role: 'menuitem', tabindex: '-1', onclick: () => { close(false); b.click(); } }, icon, el('span', {}, m ? m[1] : t), m ? el('kbd', {}, m[2]) : null));
    });
    menu.addEventListener('keydown', (e) => {
      const bs = [...menu.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); bs[0].focus(); } else if (e.key === 'End') { e.preventDefault(); bs[bs.length - 1].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); }
      e.stopPropagation();
    });
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.top = r.bottom + 4 + 'px'; menu.style.left = Math.max(4, Math.min(innerWidth - menu.offsetWidth - 4, r.right - menu.offsetWidth)) + 'px';
    anchor.setAttribute('aria-expanded', 'true'); document.addEventListener('pointerdown', outside, true);
    menu.querySelector('button')?.focus();
  }
  /* ---------------- fila 2: navegación ---------------- */
  function navSetup() {
    const nav = $('#views'); if (!nav) return;
    nav.querySelectorAll('button').forEach((b) => {
      const n = b.querySelector('span')?.textContent.trim(), label = [...b.childNodes].filter((x) => x.nodeType === 3).map((x) => x.textContent).join('').trim();
      const extra = b.getAttribute('title');
      b.setAttribute('title', `${label}${extra ? ': ' + extra.charAt(0).toLowerCase() + extra.slice(1) : ''}${n ? ` (${n})` : ''}`);
    });
    // etiquetas de grupo: se ocultan solo cuando con ellas la navegación ya no cabe (umbral medido, no supuesto)
    // si aun sin etiquetas no cabe, los botones se acercan (menos relleno) antes de que haga falta desplazar
    let wideNeed = 0, tightNeed = 0;
    const over = () => nav.scrollWidth > nav.clientWidth + 1;
    const fit = () => {
      const cl = nav.classList;
      if (!cl.contains('compact')) { if (over()) { wideNeed = nav.scrollWidth; cl.add('compact'); } }
      if (cl.contains('compact') && !cl.contains('tight')) { if (over()) { tightNeed = nav.scrollWidth; cl.add('tight'); } else if (nav.clientWidth >= wideNeed) cl.remove('compact'); }
      else if (cl.contains('tight') && nav.clientWidth >= tightNeed) { cl.remove('tight'); if (over()) cl.add('tight'); }
    };
    const edges = () => { const m = nav.scrollWidth - nav.clientWidth; nav.classList.toggle('more-l', m > 1 && nav.scrollLeft > 1); nav.classList.toggle('more-r', m > 1 && nav.scrollLeft < m - 1); };
    const sync = () => {
      nav.querySelectorAll('button').forEach((b) => { if (b.classList.contains('active')) { if (b.getAttribute('aria-current') !== 'page') b.setAttribute('aria-current', 'page'); } else if (b.hasAttribute('aria-current')) b.removeAttribute('aria-current'); });
      fit();
      const a = nav.querySelector('button.active'); if (a && nav.scrollWidth > nav.clientWidth) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      edges();
    };
    new MutationObserver(sync).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    nav.addEventListener('scroll', edges, { passive: true });
    new ResizeObserver(sync).observe(nav);
    sync(); window.SoliTips?.scan($('.viewbar'));
  }
  /* ---------------- bloque de identidad: nombre del proyecto y estado de guardado ---------------- */
  const Ident = { name: '', state: '', text: '' };
  function paintIdent() {
    const proj = $('#tb-proj'), nm = $('#tb-name'), st = $('#tb-state'); if (!proj) return;
    const t = (S.production?.title || '').trim();
    if (t !== Ident.name) { Ident.name = t; nm.textContent = t; nm.title = t; }
    proj.hidden = !t;
    st.hidden = !Ident.text; st.dataset.s = Ident.state; st.lastChild.textContent = Ident.text;
  }
  /** Lo llaman collab.js al guardar o sincronizar: «ok», «saving», «off» (con servidor) o «local» (solo en este navegador). */
  function setSaveState(state, text) { Ident.state = state; Ident.text = text; paintIdent(); }
  function init() {
    ui = load(); topButtons(); navSetup(); splitters(); applyUI(); paintIdent(); setInterval(paintIdent, 1500);
    // versión visible en la pantalla de inicio (para saber qué copia se abrió)
    document.querySelector('.splash-card')?.append(Object.assign(document.createElement('div'), { className: 'splash-version', textContent: 'Versión ' + SonoraEdition.version }));
    const n = SonoraEdition.launches(), s = SonoraEdition.support;
    if (s.reminder && s.url && n > 1 && n % (s.every || 15) === 0) setTimeout(() => openAbout(true), 4000);
    if (/^https?:/.test(location.protocol) && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    insecureNotice();
    SonoraMIDI.init(false);
  }
  /* H-07: por http://IP (no localhost) el navegador apaga micrófono, grabación, MIDI, salida de audio,
   * pantalla encendida y modo sin conexión. Se avisa una vez, con qué hacer. */
  function insecureNotice() {
    if (window.isSecureContext || !/^https?:/.test(location.protocol)) return;
    const port = location.port ? ':' + location.port : '';
    const bar = el('div', { class: 'insecure-bar', role: 'status' },
      el('b', {}, '⚠ Abriste Soli por la red sin conexión segura.'),
      el('span', {}, ` Aquí el navegador desactiva: micrófono y grabación, MIDI, elegir la salida de audio, pantalla siempre encendida y uso sin conexión. Para la función abre Soli en la PC del servidor con http://localhost${port}`),
      el('button', { class: 'icon-btn', 'aria-label': 'Cerrar aviso', title: 'Cerrar aviso', onclick: () => bar.remove() }, '✕'));
    document.body.append(bar);
  }
  return { panelGrid, openCustomize, openAbout, init, setSaveState, reload: () => { ui = load(); applyUI(); }, viewVisible: (v) => !ui.hidden.includes(v) };
})();

window.SonoraEdition = SonoraEdition;

window.SonoraLayout = SonoraLayout;
