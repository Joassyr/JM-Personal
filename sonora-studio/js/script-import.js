'use strict';
/* =========================================================================
 * SONORA STUDIO — Importar guion técnico (.docx / .txt / .md)
 *  Lee el documento en el navegador, reconoce por sus encabezados las tablas
 *  de escenas, motivos, catálogos (AMB / ST / TR / VOZ / SFX), cues (FX) y
 *  decisiones, y construye el plan de producción. No modifica el contenido:
 *  solo lo ordena. Las recetas de sonido se añaden como sugerencias.
 * ========================================================================= */
const SonoraScriptImport = (() => {
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

  /* ---------------- .docx → bloques (párrafos y tablas) ---------------- */
  async function unzipEntry(buf, wanted) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1; for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('El archivo no es un .docx válido');
    const n = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true), lho = dv.getUint32(off + 42, true);
      const name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nl));
      if (name === wanted) {
        const lnl = dv.getUint16(lho + 26, true), lel = dv.getUint16(lho + 28, true), start = lho + 30 + lnl + lel, data = u8.subarray(start, start + csize);
        if (method === 0) return new TextDecoder().decode(data);
        if (method !== 8) throw new Error('Compresión no compatible');
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(stream).text();
      }
      off += 46 + nl + el + cl;
    }
    throw new Error('No se encontró el contenido del documento');
  }
  function docxBlocks(xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    const pText = (p) => [...p.getElementsByTagNameNS(W, '*')].filter((n) => ['t', 'tab', 'br'].includes(n.localName)).map((n) => (n.localName === 't' ? n.textContent : n.localName === 'tab' ? '\t' : '\n')).join('');
    const blocks = [];
    const walk = (node) => {
      for (const ch of node.children) {
        if (ch.localName === 'p') { const t = pText(ch).trim(); if (t) blocks.push({ type: 'p', text: t }); }
        else if (ch.localName === 'tbl') {
          const rows = [...ch.children].filter((r) => r.localName === 'tr').map((r) => [...r.children].filter((c) => c.localName === 'tc').map((c) => [...c.getElementsByTagNameNS(W, 'p')].map(pText).join('\n').trim()));
          if (rows.length) blocks.push({ type: 'table', rows });
        } else if (ch.localName === 'sdt' || ch.localName === 'sdtContent') walk(ch);
      }
    };
    walk(body);
    return blocks;
  }
  function textBlocks(text) {
    const blocks = [], lines = text.split(/\r?\n/);
    let table = null;
    for (const ln of lines) {
      if (/^\s*\|.*\|\s*$/.test(ln)) { // tabla Markdown
        if (/^\s*\|[\s:|-]+\|\s*$/.test(ln)) continue;
        const cells = ln.trim().slice(1, -1).split('|').map((c) => c.trim());
        if (!table) { table = { type: 'table', rows: [] }; blocks.push(table); }
        table.rows.push(cells);
      } else if (ln.includes('\t') && ln.split('\t').length >= 3) {
        if (!table) { table = { type: 'table', rows: [] }; blocks.push(table); }
        table.rows.push(ln.split('\t').map((c) => c.trim()));
      } else { table = null; if (ln.trim()) blocks.push({ type: 'p', text: ln.trim().replace(/^#+\s*/, '') }); }
    }
    return blocks;
  }

  /* ---------------- recetas sugeridas por palabras clave ---------------- */
  const RECIPES = [
    [/riser.*boom|boom|impacto grave/, { lib: ['Riser 4s', 'Impacto Cinemático'] }], [/risas/, { gen: 'risas', p: {} }],
    [/pasos.*(alejan|salida|salen)/, { gen: 'pasos', p: { away: 0.8 } }], [/pasos.*(apresurad|corriendo)/, { gen: 'pasos', p: { rate: 4, away: -0.8 } }], [/pasos/, { gen: 'pasos', p: {} }],
    [/desaparici/, { gen: 'desaparicion', p: {} }], [/aparici/, { gen: 'aparicion', p: {} }], [/destello|brillo/, { gen: 'destello', p: {} }], [/barrido/, { gen: 'barrido', p: {} }], [/impacto luminoso/, { gen: 'impactoluz', p: {} }],
    [/golpe.*mesa/, { gen: 'taller', p: { tool: 2, n: 1 } }], [/herramienta|madera|martill/, { gen: 'taller', p: {} }], [/pergamino|libros|papel/, { gen: 'pergamino', p: {} }], [/puerta/, { gen: 'puerta', p: {} }], [/agua|tela|domestic/, { gen: 'agua', p: {} }],
    [/desenvain/, { gen: 'desenvainar', p: {} }], [/choque.*(corte seco|miguel|final)/, { gen: 'choque', p: {} }], [/espada|escudo|batalla/, { gen: 'espadas', p: {} }], [/rugido/, { gen: 'rugido', p: {} }], [/retirada/, { gen: 'retirada', p: {} }], [/latido/, { gen: 'latidos', p: {} }],
    [/llanto/, { gen: 'bebe', p: {} }], [/susurro/, { gen: 'susurros', p: {} }], [/fogata|fuego|crepit/, { gen: 'fogata', p: {} }], [/animales|establo|oveja/, { gen: 'establo', p: {} }],
    [/multitud|plaza|pueblo lleno|gente/, { gen: 'multitud', p: {} }], [/templo|incienso|palacio|salon amplio/, { gen: 'templo', p: {} }], [/salon de piedra|corte|drone grave/, { gen: 'sala', p: {} }],
    [/noche|estrellad|grillo/, { gen: 'noche', p: {} }], [/viento|desierto|camino/, { gen: 'viento', p: {} }], [/interior|casa|taller|domestica/, { gen: 'interior', p: {} }], [/lluvia/, { gen: 'lluvia', p: {} }],
  ];
  const guess = (text) => { const t = norm(text); for (const [re, r] of RECIPES) if (re.test(t)) return JSON.parse(JSON.stringify(r)); return null; };

  /* ---------------- bloques → plan de producción ---------------- */
  const CODE = /^(AMB|ST|TR|VOZ|SFX|MOT|FX)\s?-?\s?(\d{1,3}[A-Za-z]?)$/;
  const catOf = { AMB: 'amb', ST: 'st', TR: 'tr', VOZ: 'voz', MOT: 'score' };
  const MOTIF_COLORS = ['#f43f5e', '#fbbf24', '#34d399', '#93c5fd', '#c084fc', '#fb923c'];
  function col(header, ...names) { for (const n of names) { const i = header.findIndex((h) => h === n || h.startsWith(n)); if (i >= 0) return i; } return -1; }
  function build(blocks, fileName) {
    const P = { title: '', subtitle: '', concept: '', rules: [], motifs: [], evolution: [], scenes: [], assets: [], banks: [], cues: [], keyChain: [], narration: '', pending: [], source: fileName };
    const paras = blocks.filter((b) => b.type === 'p').map((b) => b.text);
    P.title = (paras[0] || fileName.replace(/\.[^.]+$/, '')).replace(/\s+/g, ' ');
    P.title = P.title === P.title.toUpperCase() ? P.title.charAt(0) + P.title.slice(1).toLowerCase() : P.title;
    P.subtitle = paras.slice(1, 3).join(' · ').slice(0, 160);
    const ci = blocks.findIndex((b) => b.type === 'p' && /^(\d+\.\s*)?concepto/i.test(b.text));
    if (ci >= 0) { const nx = blocks.slice(ci + 1).filter((b) => b.type === 'p'); P.concept = nx[0]?.text || ''; P.rules = nx.slice(1, 5).map((b) => b.text).filter((t) => t.length < 260 && !/^\d+\./.test(t)); }
    const seen = new Set();
    for (const b of blocks) {
      if (b.type !== 'table' || b.rows.length < 2) continue;
      const H = b.rows[0].map(norm), rows = b.rows.slice(1);
      const cell = (r, i) => (i >= 0 ? (r[i] || '').trim() : '');
      if (H[0] === 'motivo' && (H.some((h) => h.startsWith('que representa')) || H.some((h) => h.startsWith('caracter')))) {
        const iR = col(H, 'que representa', 'representa'), iC = col(H, 'caracter'), iI = col(H, 'instrumentacion'), iT = col(H, 'como se transforma', 'transforma');
        rows.forEach((r, k) => { const m = r[0].match(/^([A-Z])\s*[·\-:.]\s*(.+)$/) || [null, r[0].charAt(0).toUpperCase(), r[0]]; P.motifs.push({ code: m[1], name: m[2].trim(), represents: cell(r, iR), character: cell(r, iC), instr: cell(r, iI), transform: cell(r, iT), color: MOTIF_COLORS[k % MOTIF_COLORS.length] }); });
      } else if (H[0] === 'acto' && P.motifs.length && H.length === P.motifs.length + 1) {
        P.evolution = rows.map((r) => r.slice());
      } else if (H[0].startsWith('esc') && H.includes('escena')) {
        const iN = col(H, 'escena'), iD = col(H, 'dur'), iA = col(H, 'ambientacion'), iS = col(H, 'soundtrack'), iM = col(H, 'motivos', 'motivo'), iF = col(H, 'efectos'), iO = col(H, 'notas');
        rows.forEach((r) => P.scenes.push({ code: r[0].trim(), act: '', name: cell(r, iN), dur: cell(r, iD), amb: cell(r, iA), st: cell(r, iS), motifs: cell(r, iM), fx: cell(r, iF), notes: cell(r, iO) }));
      } else if (H[0] === 'cue' && (H.includes('disparo (momento)') || H.some((h) => h.startsWith('disparo')) || H.includes('efecto'))) {
        const iE = col(H, 'esc'), iT = col(H, 'disparo'), iF = col(H, 'efecto'), iB = col(H, 'banco'), iX = col(H, 'ejecucion'), iL = col(H, 'ubicacion');
        rows.forEach((r) => {
          const code = r[0].replace(/\s+/g, '').toUpperCase(); if (!/^[A-Z]+-?\d+/.test(code) || seen.has(code)) return; seen.add(code);
          const effect = cell(r, iF), bank = cell(r, iB), exec = cell(r, iX) || 'Pista';
          const silence = /silencio/i.test(effect) && /(mute|absoluto|todo)/i.test(effect);
          const linked = /^(AMB|ST|TR|VOZ)-\d+$/.test(bank) && !/^Vivo/.test(exec) ? bank : null;
          P.cues.push({ id: code, code, scene: cell(r, iE), trigger: cell(r, iT), effect, bank, exec, loc: cell(r, iL), recipe: silence || linked ? null : guess(effect), action: silence ? 'silence' : 'play', asset: linked, bufferId: null, levelDb: 0, fadeIn: 0, fadeOut: 0, loop: /^AMB/.test(linked || ''), auto: false, stopAmb: false, notes: '', status: 'pendiente', owner: '' });
        });
      } else if (H.includes('paso') && H.includes('cue')) {
        const iC = col(H, 'cue'), iR = col(H, 'regla');
        rows.forEach((r) => { const m = cell(r, iC).match(/FX-\d+/); if (m) { P.keyChain.push(m[0]); P._rules = P._rules || {}; P._rules[m[0]] = cell(r, iR); } });
      } else if (H.includes('tema') && H.includes('estado')) {
        const iS = col(H, 'estado'), iM = col(H, 'que falta', 'falta', 'decision');
        rows.forEach((r) => P.pending.push({ topic: r[0], state: cell(r, iS) || 'Pendiente', missing: cell(r, iM) }));
      } else if (H[0] === 'codigo' || rows.every((r) => CODE.test((r[0] || '').replace(/\s/g, '')))) {
        const iN = col(H, 'nombre', 'banco'), iE = col(H, 'escenas', 'esc', 'entre'), iF = col(H, 'formato', 'duracion'), iM = col(H, 'motivo'), iO = col(H, 'origen');
        const descCols = H.map((h, i) => (/descripcion|funcion|caracter|contenido/.test(h) ? i : -1)).filter((i) => i >= 0);
        rows.forEach((r) => {
          const code = r[0].replace(/\s+/g, '').toUpperCase(), m = code.match(CODE); if (!m || seen.has(code)) return; seen.add(code);
          const desc = descCols.map((i) => cell(r, i)).filter(Boolean).join(' ');
          if (m[1] === 'SFX') { P.banks.push([code, cell(r, iN), cell(r, iE), desc, cell(r, iO), /foley|humana|camino/i.test(cell(r, iN)) ? 'foley' : /nacimiento|voz/i.test(cell(r, iN)) ? 'voz' : 'sfx']); return; }
          const cat = catOf[m[1]]; if (!cat) return;
          const rec = cat === 'amb' ? guess(cell(r, iN) + ' ' + desc) : null;
          P.assets.push({ code, cat, name: cell(r, iN), scenes: cell(r, iE), desc, format: cell(r, iF), recipe: rec ? [rec] : null, motifs: cell(r, iM), status: 'pendiente', owner: '', bufferId: null, notes: '' });
        });
      }
    }
    // escenas desde títulos «ESCENA I — NOMBRE» si no hubo tabla
    if (!P.scenes.length) {
      let act = '';
      paras.forEach((t) => {
        const a = t.match(/^ACTO\s+([IVXLC\d]+)/i); if (a) act = a[1];
        const m = t.match(/^ESCENA\s+([IVXLC\d]+)\s*[—–\-:.]\s*(.+?)(\s*\((?:duraci[oó]n[^)]*:\s*)?([^)]*)\))?\s*$/i);
        if (m) P.scenes.push({ code: m[1].toUpperCase(), act, name: m[2].trim().replace(/\s+/g, ' '), dur: m[4] || '', amb: '', st: '', motifs: '', fx: '', notes: '' });
      });
    }
    // actos: se infieren del texto si las escenas no los traen
    const acts = []; let cur = '';
    paras.forEach((t) => { const a = t.match(/^ACTO\s+([IVXLC\d]+)/i); if (a) cur = a[1]; const s = t.match(/^ESCENA\s+([IVXLC\d]+)/i); if (s && cur) acts.push([s[1].toUpperCase(), cur]); });
    P.scenes.forEach((s, i) => { if (!s.act) s.act = acts.find((x) => x[0] === s.code)?.[1] || (P.evolution.length ? P.evolution[Math.min(P.evolution.length - 1, Math.floor(i / Math.ceil(P.scenes.length / P.evolution.length)))][0] : ''); });
    // códigos sueltos en texto plano: «AMB-01: Corte de tinieblas»
    paras.forEach((t) => {
      const m = t.match(/^((?:AMB|ST|TR|VOZ|MOT|FX)-\d{1,3})\s*[:·|\-–—]\s*(.{3,})$/); if (!m || seen.has(m[1])) return; seen.add(m[1]);
      const pre = m[1].split('-')[0];
      if (pre === 'FX') P.cues.push({ id: m[1], code: m[1], scene: '', trigger: m[2], effect: m[2], bank: '', exec: 'Pista', loc: '', recipe: guess(m[2]), action: 'play', asset: null, bufferId: null, levelDb: 0, fadeIn: 0, fadeOut: 0, loop: false, auto: false, stopAmb: false, notes: '', status: 'pendiente', owner: '' });
      else P.assets.push({ code: m[1], cat: catOf[pre], name: m[2].slice(0, 80), scenes: '', desc: m[2], format: '', recipe: pre === 'AMB' && guess(m[2]) ? [guess(m[2])] : null, motifs: '', status: 'pendiente', owner: '', bufferId: null, notes: '' });
    });
    if (P.motifs.length && !P.assets.some((a) => a.cat === 'score')) P.motifs.forEach((m) => P.assets.unshift({ code: 'MOT-' + m.code, cat: 'score', name: 'Leitmotiv ' + m.name, scenes: 'Toda la obra', desc: [m.character, m.instr].filter(Boolean).join(' '), format: 'Demo', recipe: null, motifs: m.code, status: 'pendiente', owner: '', bufferId: null, notes: '' }));
    if (P._rules) { P.cues.forEach((c) => { if (P._rules[c.code]) c.notes = P._rules[c.code]; }); delete P._rules; }
    const order = { score: 0, amb: 1, st: 2, tr: 3, voz: 4 };
    P.assets.sort((a, b) => order[a.cat] - order[b.cat] || a.code.localeCompare(b.code, 'es', { numeric: true }));
    return P;
  }
  async function parseFile(file) {
    let blocks;
    if (/\.docx$/i.test(file.name)) blocks = docxBlocks(await unzipEntry(await file.arrayBuffer(), 'word/document.xml'));
    else if (/\.(txt|md|markdown|csv|tsv)$/i.test(file.name)) blocks = textBlocks(await file.text());
    else if (/\.pdf$/i.test(file.name)) throw new Error('Los PDF no se pueden leer con fiabilidad: guarda el guion como .docx (Word o Google Docs → Descargar → .docx) y vuelve a intentarlo');
    else if (/\.doc$/i.test(file.name)) throw new Error('El formato .doc antiguo no es compatible: guárdalo como .docx');
    else throw new Error('Formato no compatible. Usa .docx, .txt o .md');
    return build(blocks, file.name);
  }

  /* ---------------- vista previa y aplicación ---------------- */
  function openDialog(file) {
    const SN = window.Sonora, { el, toast, S } = SN;
    const m = el('div', { class: 'modal' }), body = el('div', { class: 'import-box' }, el('p', {}, 'Leyendo el guion…'));
    m.append(el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Importar guion técnico'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), body));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m);
    parseFile(file).then((P) => {
      const count = (c) => P.assets.filter((a) => a.cat === c).length;
      const found = [['Escenas', P.scenes.length], ['Leitmotivs', P.motifs.length], ['Ambientaciones', count('amb')], ['Soundtracks', count('st')], ['Cortinillas', count('tr')], ['Voces', count('voz')], ['Bancos de efectos', P.banks.length], ['Cues', P.cues.length], ['Decisiones', P.pending.length]];
      const total = P.scenes.length + P.assets.length + P.cues.length;
      const withRecipe = P.assets.filter((a) => a.recipe).length + P.cues.filter((c) => c.recipe).length;
      const tracks = el('input', { type: 'checkbox', checked: true });
      body.innerHTML = '';
      body.append(el('div', { class: 'import-title' }, el('div', { class: 'eyebrow' }, file.name), el('h3', {}, P.title), P.subtitle ? el('p', { class: 'hint' }, P.subtitle) : null),
        el('div', { class: 'import-counts' }, found.map(([n, v]) => el('div', { class: 'kpi' + (v ? '' : ' zero') }, el('b', {}, v), el('span', { class: 'kname' }, n)))),
        total ? el('p', {}, `Sonora propone una receta de sonido para ${withRecipe} elementos, según su descripción. Son sugerencias: el texto del guion se conserva tal cual.`) : el('p', { class: 'warn' }, 'No se reconoció ninguna tabla de escenas, catálogo o cues. El guion debe tener tablas con encabezados como «Código / Nombre / Escenas / Descripción» o «Cue / Esc. / Disparo / Efecto».'),
        P.scenes.length && !P.cues.length ? el('p', { class: 'hint' }, 'Parece un guion teatral (escenas y diálogos) sin lista de cues. Se crearán las escenas; los sonidos puedes añadirlos después.') : null,
        el('label', { class: 'check' }, tracks, 'Crear una pista por categoría si el proyecto aún no las tiene'),
        S.production ? el('p', { class: 'warn' }, 'Este proyecto ya tiene un plan de producción. Al importar se reemplaza (puedes deshacerlo con Ctrl+Z); el audio ya vinculado a códigos que coincidan se conserva.') : null,
        el('div', { class: 'modal-actions' }, el('button', { class: 'btn', onclick: () => m.remove() }, 'Cancelar'), el('button', { class: 'btn primary', disabled: !total, onclick: () => { apply(P, tracks.checked); m.remove(); } }, 'Crear plan de producción')));
    }).catch((e) => { body.innerHTML = ''; body.append(el('p', { class: 'warn' }, e.message)); toast('No se pudo importar el guion'); });
  }
  function apply(P, makeTracks) {
    const SN = window.Sonora, { S } = SN;
    SN.commit();
    const old = S.production;
    if (old) { // conserva audio, estado y responsables de los códigos que coinciden
      const keep = (list, olds) => list.forEach((x) => { const o = olds.find((y) => y.code === x.code); if (o) ['bufferId', 'variants', 'status', 'owner'].forEach((k) => { if (o[k] != null && o[k] !== '') x[k] = o[k]; }); });
      keep(P.assets, old.assets || []); keep(P.cues, old.cues || []);
      if (!P.narration) P.narration = old.narration || '';
    }
    S.production = P;
    if (makeTracks) {
      const names = { score: 'Leitmotivs', soundtrack: 'Soundtrack', amb: 'Ambientes', foley: 'Foley', walla: 'Walla', voz: 'Voz · Narración', sfx: 'SFX · Diseño' };
      Object.keys(names).forEach((r) => { if (!S.tracks.some((t) => (t.role || 'score') === r)) SN.createTrack(names[r], { role: r, color: SN.roleOf(r).color, volDb: r === 'amb' || r === 'walla' ? -12 : -4 }); });
    }
    SN.renderAll(); SN.setView('production');
    SN.toast(`Plan creado: ${P.scenes.length} escenas, ${P.assets.length} sonidos y ${P.cues.length} cues`);
  }
  function pick() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.docx,.txt,.md,.markdown';
    i.onchange = () => i.files[0] && openDialog(i.files[0]); i.click();
  }
  return { parseFile, build, openDialog, pick, apply, docxBlocks, unzipEntry };
})();

window.SonoraScriptImport = SonoraScriptImport;
