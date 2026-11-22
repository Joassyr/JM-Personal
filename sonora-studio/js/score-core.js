'use strict';
/* =========================================================================
 * SOLI — Partitura · núcleo (score-core)
 * Modelo de la pieza, comandos con deshacer, importación y exportación de
 * MIDI, MusicXML y MXL, y el formato propio .soli-pieza.
 * No conoce el DOM, el canvas ni Web Audio: funciona igual en la página,
 * en un Web Worker y en Node (pruebas).
 * Tiempo musical: ticks enteros, 20160 por negra (múltiplo de 960 y 10080).
 * ========================================================================= */
(function (root) {
  const PPQ = 20160;
  const VEL_DEFECTO = 90;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };

  class ImportError extends Error { constructor(msg) { super(msg); this.name = 'ImportError'; } }

  /* ====================== deletreo ====================== */
  const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const STEP_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const ES = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const ORDER_SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const pitchOf = (d) => (d.octava + 1) * 12 + STEP_PC[d.paso] + (d.alter || 0);
  /** Alteraciones de la armadura: { F: 1, C: 1 } para Re mayor. */
  function keyAlters(fifths) {
    const a = {}; const f = fifths | 0;
    if (f > 0) ORDER_SHARPS.slice(0, f).forEach((s) => { a[s] = 1; });
    if (f < 0) ORDER_SHARPS.slice().reverse().slice(0, -f).forEach((s) => { a[s] = -1; });
    return a;
  }
  /** Deletrea un tono MIDI según la tonalidad (fifths). Sin tonalidad (null): sostenidos. */
  function spell(tono, fifths) {
    const pc = ((tono % 12) + 12) % 12, ka = keyAlters(fifths || 0);
    // 1) nota de la escala
    for (const s of STEPS) { const alt = ka[s] || 0; if ((((STEP_PC[s] + alt) % 12) + 12) % 12 === pc) return mk(s, alt, tono); }
    // 2) cromática: sostenidos en tonalidades con sostenidos (o sin tonalidad), bemoles en las de bemoles
    const useFlat = (fifths || 0) < 0;
    for (const s of STEPS) for (const alt of useFlat ? [-1, 1, 0] : [1, -1, 0]) if ((((STEP_PC[s] + alt) % 12) + 12) % 12 === pc && alt !== (ka[s] || 0)) return mk(s, alt, tono);
    return mk('C', 0, tono);
  }
  function mk(paso, alter, tono) { const octava = Math.floor((tono - STEP_PC[paso] - alter) / 12) - 1; return { paso, alter, octava }; }
  /** La otra forma de escribir la misma nota (Sol♯ ↔ La♭). */
  function enharmonic(d, prefer) {
    const t = pitchOf(d);
    const cands = [];
    for (const s of STEPS) for (const alt of [-2, -1, 0, 1, 2]) { const x = mk(s, alt, t); if (pitchOf(x) === t) cands.push(x); }
    const score = (x) => (prefer === 'sharp' ? (x.alter > 0 ? 0 : x.alter === 0 ? 1 : 2) : prefer === 'flat' ? (x.alter < 0 ? 0 : x.alter === 0 ? 1 : 2) : Math.abs(x.alter)) * 10 + Math.abs(x.alter);
    const others = cands.filter((x) => !(x.paso === d.paso && x.alter === d.alter)).sort((a, b) => score(a) - score(b));
    return prefer ? (cands.sort((a, b) => score(a) - score(b))[0]) : (others[0] || d);
  }
  const nameES = (d) => ES[d.paso] + (d.alter === 1 ? '♯' : d.alter === -1 ? '♭' : d.alter === 2 ? '𝄪' : d.alter === -2 ? '𝄫' : '') + d.octava;
  const toneName = (t, fifths) => nameES(spell(t, fifths));
  /** Semitonos → desplazamiento de armadura (cuántas quintas). */
  const fifthsShift = (semis) => { let f = (((semis * 7) % 12) + 12) % 12; if (f > 6) f -= 12; return f; };

  /* ====================== modelo ====================== */
  const GM_FAMILIAS = ['Piano', 'Percusión cromática', 'Órgano', 'Guitarra', 'Bajo', 'Cuerdas', 'Conjunto', 'Metales', 'Lengüeta', 'Flauta', 'Lead', 'Pad', 'Efectos', 'Étnicos', 'Percusión', 'Efectos de sonido'];
  const GM = ['Piano de cola', 'Piano brillante', 'Piano eléctrico de cola', 'Piano honky-tonk', 'Piano eléctrico 1', 'Piano eléctrico 2', 'Clavecín', 'Clavinet', 'Celesta', 'Glockenspiel', 'Caja de música', 'Vibráfono', 'Marimba', 'Xilófono', 'Campanas tubulares', 'Dulcémele', 'Órgano drawbar', 'Órgano percusivo', 'Órgano rock', 'Órgano de iglesia', 'Armonio', 'Acordeón', 'Armónica', 'Bandoneón', 'Guitarra nylon', 'Guitarra acero', 'Guitarra jazz', 'Guitarra limpia', 'Guitarra apagada', 'Guitarra saturada', 'Guitarra distorsión', 'Armónicos de guitarra', 'Bajo acústico', 'Bajo con dedos', 'Bajo con púa', 'Bajo sin trastes', 'Bajo slap 1', 'Bajo slap 2', 'Bajo sintético 1', 'Bajo sintético 2', 'Violín', 'Viola', 'Violonchelo', 'Contrabajo', 'Cuerdas trémolo', 'Cuerdas pizzicato', 'Arpa', 'Timbales', 'Ensamble de cuerdas 1', 'Ensamble de cuerdas 2', 'Cuerdas sintéticas 1', 'Cuerdas sintéticas 2', 'Coro «Aah»', 'Voz «Ooh»', 'Voz sintética', 'Golpe de orquesta', 'Trompeta', 'Trombón', 'Tuba', 'Trompeta con sordina', 'Corno francés', 'Sección de metales', 'Metales sintéticos 1', 'Metales sintéticos 2', 'Saxo soprano', 'Saxo alto', 'Saxo tenor', 'Saxo barítono', 'Oboe', 'Corno inglés', 'Fagot', 'Clarinete', 'Flautín', 'Flauta', 'Flauta dulce', 'Flauta de pan', 'Botella', 'Shakuhachi', 'Silbido', 'Ocarina', 'Lead cuadrada', 'Lead diente de sierra', 'Lead calíope', 'Lead chiff', 'Lead charango', 'Lead voz', 'Lead quintas', 'Lead bajo', 'Pad new age', 'Pad cálido', 'Pad polisintético', 'Pad coro', 'Pad arco', 'Pad metálico', 'Pad halo', 'Pad barrido', 'FX lluvia', 'FX banda sonora', 'FX cristal', 'FX atmósfera', 'FX brillo', 'FX duendes', 'FX ecos', 'FX ciencia ficción', 'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Gaita', 'Violín folk', 'Shanai', 'Campanilla', 'Agogó', 'Tambores de acero', 'Bloque de madera', 'Taiko', 'Tom melódico', 'Tambor sintético', 'Platillo invertido', 'Traste de guitarra', 'Respiración', 'Mar', 'Pájaros', 'Teléfono', 'Helicóptero', 'Aplausos', 'Disparo'];
  const COLORES = ['#8b6cff', '#00d9b0', '#ff4d7d', '#ffb020', '#3aa0ff', '#9fe05a', '#ff7a45', '#d05cff', '#4de0ff'];
  function newId(p, pre = 'n') { p.seq = (p.seq || 0) + 1; return pre + p.seq.toString(36); }
  function newTrack(p, nombre, extra = {}) {
    const i = p.pistas.length;
    return Object.assign({
      id: newId(p, 'p'), nombre: nombre || 'Pista ' + (i + 1), color: COLORES[i % COLORES.length], mute: false, solo: false, bloqueada: false,
      instrumento: { tipo: 'gm', programa: 0, banco: 0 }, canal: Math.min(15, i >= 9 ? i + 1 : i), volumen: 100, pan: 0,
      transposicion: { semitonos: 0, octava: 0 }, pentagramas: 1, claves: [], notas: [], eventosCC: [], pitchBend: [], presion: [], cambiosPrograma: [],
    }, extra);
  }
  function newPiece(titulo = 'Pieza nueva') {
    const p = { formato: 'soli-pieza', version: 1, ppq: PPQ, seq: 0, meta: { titulo, compositor: '', motivo: '', variante: '', notas: '', usadoEn: '' },
      mapaTempo: [{ tick: 0, bpm: 120 }], mapaCompas: [{ tick: 0, num: 4, den: 4 }], mapaTonalidad: [], marcadores: [], pistas: [] };
    return p;
  }
  const trackById = (p, id) => p.pistas.find((t) => t.id === id);
  const byTick = (a, b) => a.tick - b.tick;
  const sortNotes = (t) => t.notas.sort((a, b) => a.tick - b.tick || b.tono - a.tono || (a.id < b.id ? -1 : 1));
  function endTick(p) {
    let e = 0;
    for (const t of p.pistas) for (const n of t.notas) e = Math.max(e, n.tick + n.dur);
    for (const m of p.marcadores) e = Math.max(e, m.tick);
    return e;
  }

  /* ---------- mapas de tempo, compás y tonalidad ---------- */
  function tempoSegs(p) {
    const m = (p.mapaTempo || []).slice().sort(byTick);
    if (!m.length || m[0].tick > 0) m.unshift({ tick: 0, bpm: m[0]?.bpm || 120 });
    const segs = []; let sec = 0;
    for (let i = 0; i < m.length; i++) {
      if (i && m[i].tick === m[i - 1].tick) { segs[segs.length - 1].bpm = m[i].bpm; continue; }
      if (segs.length) { const s = segs[segs.length - 1]; sec += (m[i].tick - s.tick) / PPQ * 60 / s.bpm; }
      segs.push({ tick: m[i].tick, bpm: m[i].bpm, sec });
    }
    return segs;
  }
  function tickToSec(segs, t) { let s = segs[0]; for (const x of segs) { if (x.tick <= t) s = x; else break; } return s.sec + (t - s.tick) / PPQ * 60 / s.bpm; }
  function secToTick(segs, sec) { let s = segs[0]; for (const x of segs) { if (x.sec <= sec) s = x; else break; } return s.tick + (sec - s.sec) * s.bpm / 60 * PPQ; }
  const bpmAt = (p, t) => { let b = 120; for (const x of (p.mapaTempo || []).slice().sort(byTick)) { if (x.tick <= t) b = x.bpm; else break; } return b; };
  const sigAt = (p, t) => { let s = { num: 4, den: 4 }; for (const x of (p.mapaCompas || []).slice().sort(byTick)) { if (x.tick <= t) s = x; else break; } return s; };
  const keyAt = (p, t) => { let k = null; for (const x of (p.mapaTonalidad || []).slice().sort(byTick)) { if (x.tick <= t) k = x; else break; } return k; };
  const barLen = (s) => PPQ * 4 * s.num / s.den;
  /** Lista de compases {i, start, len, num, den} que cubre hasta `until`. */
  function bars(p, until) {
    const sigs = (p.mapaCompas || []).slice().sort(byTick);
    if (!sigs.length || sigs[0].tick > 0) sigs.unshift({ tick: 0, num: 4, den: 4 });
    const out = []; let t = 0, k = 0, cur = sigs[0];
    const end = Math.max(until || 0, 1);
    while (t < end || !out.length) {
      while (k + 1 < sigs.length && sigs[k + 1].tick <= t) cur = sigs[++k];
      let len = barLen(cur);
      if (k + 1 < sigs.length && sigs[k + 1].tick < t + len && sigs[k + 1].tick > t) len = sigs[k + 1].tick - t;
      out.push({ i: out.length, start: t, len, num: cur.num, den: cur.den });
      t += len; if (out.length > 100000) break;
    }
    return out;
  }
  function barAt(p, tick) {
    const bs = bars(p, tick + 1); const b = bs[bs.length - 1];
    const beat = PPQ * 4 / b.den, inBar = tick - b.start;
    return { bar: b.i + 1, beat: Math.floor(inBar / beat) + 1, tick: inBar % beat, b };
  }
  /** Deletreo efectivo de una nota (manual o calculado con la tonalidad vigente). Escrito: con la transposición del instrumento. */
  function noteSpelling(p, t, n) {
    if (n.deletreo && n.deletreoManual) return n.deletreo;
    const tr = trTotal(t), k = keyAt(p, n.tick), f = k ? k.fifths + fifthsShift(-tr) : (tr ? fifthsShift(-tr) : null);
    return n.deletreo && pitchOf(n.deletreo) === n.tono - tr ? n.deletreo : spell(n.tono - tr, f);
  }
  const trTotal = (t) => (t.transposicion?.semitonos || 0) + 12 * (t.transposicion?.octava || 0);

  /* ====================== comandos y deshacer ====================== */
  function cmdNotes(trackId, { add = [], del = [], mod = [] }, label = 'Editar notas') {
    add = clone(add); del = clone(del); mod = clone(mod);
    return {
      label,
      apply(p) { const t = trackById(p, trackId); if (!t) return; const kill = new Set(del.map((n) => n.id)); const m = new Map(mod.map((x) => [x.after.id, x.after]));
        t.notas = t.notas.filter((n) => !kill.has(n.id)).map((n) => (m.has(n.id) ? clone(m.get(n.id)) : n)); add.forEach((n) => t.notas.push(clone(n))); sortNotes(t); },
      undo(p) { const t = trackById(p, trackId); if (!t) return; const kill = new Set(add.map((n) => n.id)); const m = new Map(mod.map((x) => [x.before.id, x.before]));
        t.notas = t.notas.filter((n) => !kill.has(n.id)).map((n) => (m.has(n.id) ? clone(m.get(n.id)) : n)); del.forEach((n) => t.notas.push(clone(n))); sortNotes(t); },
    };
  }
  /** Cambia una propiedad: target(p) devuelve el objeto, key la propiedad. */
  function cmdSet(target, key, before, after, label = 'Cambiar') {
    before = before === undefined ? undefined : clone(before); after = after === undefined ? undefined : clone(after);
    const put = (p, v) => { const o = target(p); if (!o) return; if (v === undefined) delete o[key]; else o[key] = clone(v); };
    return { label, apply(p) { put(p, after); }, undo(p) { put(p, before); } };
  }
  function cmdAddTrack(track, index, label = 'Añadir pista') {
    track = clone(track);
    return { label, apply(p) { p.pistas.splice(index ?? p.pistas.length, 0, clone(track)); }, undo(p) { p.pistas = p.pistas.filter((t) => t.id !== track.id); } };
  }
  function cmdRemoveTrack(p0, id, label = 'Eliminar pista') {
    const i = p0.pistas.findIndex((t) => t.id === id), track = clone(p0.pistas[i]);
    return { label, apply(p) { p.pistas = p.pistas.filter((t) => t.id !== id); }, undo(p) { p.pistas.splice(i, 0, clone(track)); } };
  }
  function cmdMoveTrack(from, to, label = 'Mover pista') {
    return { label, apply(p) { const [t] = p.pistas.splice(from, 1); p.pistas.splice(to, 0, t); }, undo(p) { const [t] = p.pistas.splice(to, 1); p.pistas.splice(from, 0, t); } };
  }
  const composite = (cmds, label) => ({ label, apply(p) { cmds.forEach((c) => c.apply(p)); }, undo(p) { cmds.slice().reverse().forEach((c) => c.undo(p)); } });
  class History {
    constructor(piece) { this.p = piece; this.u = []; this.r = []; this.tx = null; this.version = 0; this.onChange = null; }
    run(cmd) { cmd.apply(this.p); if (this.tx) this.tx.push(cmd); else { this.u.push(cmd); this.r = []; if (this.u.length > 2000) this.u.shift(); } this.bump(cmd.label); return cmd; }
    begin(label) { if (!this.tx) { this.tx = []; this.txLabel = label; } }
    end() { const l = this.tx; this.tx = null; if (l && l.length) { this.u.push(composite(l, this.txLabel)); this.r = []; } }
    undo() { if (this.tx) this.end(); const c = this.u.pop(); if (!c) return null; c.undo(this.p); this.r.push(c); this.bump('Deshacer: ' + c.label); return c; }
    redo() { const c = this.r.pop(); if (!c) return null; c.apply(this.p); this.u.push(c); this.bump('Rehacer: ' + c.label); return c; }
    bump(why) { this.version++; this.onChange && this.onChange(why); }
  }

  /* ====================== transformaciones (puras) ====================== */
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
  /** Cuantizar: fuerza 0–1, ventana 0–1 (fracción de la cuadrícula; fuera de ella no se mueve), modo 'inicio' | 'ambos', swing 0–1. */
  function quantize(notes, grid, { fuerza = 1, ventana = 1, modo = 'inicio', swing = 0, origen = 0 } = {}) {
    const q = (t) => {
      const k = Math.round((t - origen) / grid); let target = origen + k * grid;
      if (swing && k % 2 === 1) target += Math.round(swing * grid / 2);
      const d = target - t; if (Math.abs(d) > ventana * grid / 2 + 1e-9) return t;
      return Math.round(t + d * fuerza);
    };
    return notes.map((n) => { const s = Math.max(0, q(n.tick)); let dur = n.dur; if (modo === 'ambos') { const e = q(n.tick + n.dur); dur = Math.max(Math.round(grid * (fuerza < 1 ? 0.25 : 1)), e - s); } return { ...n, tick: s, dur: Math.max(1, dur) }; });
  }
  function humanize(notes, { ticks = PPQ / 32, vel = 8, seed = 7 } = {}) {
    const r = rng(seed);
    return notes.map((n) => ({ ...n, tick: Math.max(0, Math.round(n.tick + (r() * 2 - 1) * ticks)), vel: clamp(Math.round(n.vel + (r() * 2 - 1) * vel), 1, 127) }));
  }
  function legato(notes) {
    const starts = [...new Set(notes.map((n) => n.tick))].sort((a, b) => a - b);
    return notes.map((n) => { const nx = starts.find((s) => s > n.tick); return nx == null ? { ...n } : { ...n, dur: nx - n.tick }; });
  }
  const staccato = (notes, pct = 0.5) => notes.map((n) => ({ ...n, dur: Math.max(1, Math.round(n.dur * pct)) }));
  const transpose = (notes, semis) => notes.map((n) => { const x = { ...n, tono: clamp(n.tono + semis, 0, 127) }; if (x.deletreo && !x.deletreoManual) delete x.deletreo; return x; });
  function invert(notes) { if (!notes.length) return []; const axis = notes.slice().sort((a, b) => a.tick - b.tick)[0].tono; return notes.map((n) => { const x = { ...n, tono: clamp(2 * axis - n.tono, 0, 127) }; delete x.deletreo; return x; }); }
  function retrograde(notes) { if (!notes.length) return []; const s = Math.min(...notes.map((n) => n.tick)), e = Math.max(...notes.map((n) => n.tick + n.dur)); return notes.map((n) => ({ ...n, tick: s + (e - (n.tick + n.dur)) })); }
  function scaleTime(notes, f) { if (!notes.length) return []; const s = Math.min(...notes.map((n) => n.tick)); return notes.map((n) => ({ ...n, tick: Math.round(s + (n.tick - s) * f), dur: Math.max(1, Math.round(n.dur * f)) })); }
  function resolveOverlaps(notes) {
    const out = notes.map((n) => ({ ...n })).sort((a, b) => a.tick - b.tick);
    const last = new Map();
    for (const n of out) { const prev = last.get(n.tono); if (prev && prev.tick + prev.dur > n.tick) prev.dur = Math.max(1, n.tick - prev.tick); last.set(n.tono, n); }
    return out;
  }
  /** Cambiar de modo: mayor ↔ menor (natural) respecto a una tónica. */
  function changeMode(notes, tonicPc, to) {
    const map = to === 'menor' ? { 4: 3, 9: 8, 11: 10 } : { 3: 4, 8: 9, 10: 11 };
    return notes.map((n) => { const d = (((n.tono - tonicPc) % 12) + 12) % 12; if (map[d] == null) return { ...n }; const x = { ...n, tono: n.tono + (map[d] - d) }; delete x.deletreo; return x; });
  }

  /* ====================== informe de importación ====================== */
  function newReport(nombre) { return { archivo: nombre || '', importado: [], aproximado: [], ignorado: [], avisos: [], cuenta: {} }; }
  const bump = (rep, k, n = 1) => { rep.cuenta[k] = (rep.cuenta[k] || 0) + n; };
  function summarize(p, rep) {
    const notas = p.pistas.reduce((a, t) => a + t.notas.length, 0), nb = bars(p, endTick(p)).length;
    const k = keyAt(p, 0), s = sigAt(p, 0);
    const tonal = k ? ' ' + keyName(k.fifths, k.modo) + '.' : '.';
    rep.resumen = `${p.pistas.length} pista${p.pistas.length === 1 ? '' : 's'} (${p.pistas.map((t) => t.nombre).join(', ')}), ${notas} nota${notas === 1 ? '' : 's'}, ${nb} compás${nb === 1 ? '' : 'es'}, ${fmtBpm(bpmAt(p, 0))} BPM, ${s.num}/${s.den}${k ? ',' : ''}${tonal}`;
    rep.importado.unshift(rep.resumen);
    return rep;
  }
  const fmtBpm = (b) => (Math.round(b * 100) / 100).toString().replace('.', ',');
  const MAJ = ['Do♭', 'Sol♭', 'Re♭', 'La♭', 'Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Re', 'La', 'Mi', 'Si', 'Fa♯', 'Do♯'];
  const MIN = ['La♭', 'Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Re', 'La', 'Mi', 'Si', 'Fa♯', 'Do♯', 'Sol♯', 'Re♯', 'La♯'];
  const keyName = (f, modo) => (modo === 'menor' ? MIN[f + 7] + ' menor' : MAJ[f + 7] + ' mayor');
  function reportText(rep) {
    const sec = (t, l) => (l.length ? `\n${t}\n` + l.map((x) => '  • ' + x).join('\n') : '');
    return `Informe de importación — ${rep.archivo}\n` + sec('Lo que se importó:', rep.importado) + sec('Lo que se aproximó:', rep.aproximado) + sec('Lo que se ignoró:', rep.ignorado) + sec('Avisos:', rep.avisos) + '\n';
  }

  /* ====================== MIDI ====================== */
  function readMidi(buf, nombre = 'archivo.mid', opts = {}) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), rep = newReport(nombre);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const str4 = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    if (u8.length < 14 || str4(0) !== 'MThd') throw new ImportError('No es un archivo MIDI (falta la cabecera MThd).');
    const hl = dv.getUint32(4), fmt = dv.getUint16(8), ntr = dv.getUint16(10), div = dv.getUint16(12);
    if (div & 0x8000) throw new ImportError('Este MIDI usa división por tiempo SMPTE (fotogramas). Soli solo admite tiempo musical (ticks por negra). Reexpórtalo con PPQ desde tu programa.');
    if (fmt === 2) throw new ImportError('Este MIDI es de formato 2 (patrones independientes). Soli admite los formatos 0 y 1.');
    if (!div) throw new ImportError('El MIDI no indica su resolución (ticks por negra = 0).');
    let o = 8 + hl, rounded = 0;
    const conv = (t) => { const x = t * PPQ / div, r = Math.round(x); if (Math.abs(r - x) > 1e-9) rounded++; return r; };
    const raw = [];
    for (let k = 0; k < ntr && o + 8 <= u8.length; k++) {
      while (o + 8 <= u8.length && str4(o) !== 'MTrk') o += 8 + dv.getUint32(o + 4);
      if (o + 8 > u8.length) { rep.avisos.push(`El archivo declara ${ntr} pistas pero solo tiene ${k}.`); break; }
      const len = dv.getUint32(o + 4), end = Math.min(u8.length, o + 8 + len); if (o + 8 + len > u8.length) rep.avisos.push(`La pista ${k + 1} está cortada (archivo incompleto).`);
      let p = o + 8, t = 0, run = 0; const tr = { name: '', ev: [], meta: [] };
      const vlq = () => { let v = 0, c = 0; do { c = u8[p++]; v = (v << 7) | (c & 127); } while (c & 128 && p < end); return v; };
      while (p < end) {
        t += vlq(); let st = u8[p];
        if (st & 0x80) p++; else { if (!run) { rep.avisos.push(`Byte inesperado en la pista ${k + 1}; se dejó de leer esa pista.`); break; } st = run; }
        if (st === 0xFF) { const ty = u8[p++], l = vlq(), d = u8.subarray(p, p + l); p += l; tr.meta.push({ t, ty, d }); if (ty === 0x2F) break; continue; }
        if (st === 0xF0 || st === 0xF7) { const l = vlq(); p += l; bump(rep, 'sysex'); continue; }
        run = st; const hi = st & 0xF0, ch = st & 15;
        const a = u8[p++], b = hi === 0xC0 || hi === 0xD0 ? 0 : u8[p++];
        tr.ev.push({ t, hi, ch, a, b });
      }
      raw.push(tr); o += 8 + len;
    }
    const pc = newPiece(nombre.replace(/\.[^.]+$/, ''));
    pc.mapaTempo = []; pc.mapaCompas = [];
    const dec = (d) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(d); } catch (e) { return String.fromCharCode(...d); } };
    raw.forEach((tr, k) => {
      for (const m of tr.meta) {
        if (m.ty === 0x51 && m.d.length >= 3) { const us = (m.d[0] << 16) | (m.d[1] << 8) | m.d[2]; pc.mapaTempo.push({ tick: conv(m.t), bpm: Math.round(60e6 / us * 1000) / 1000 }); }
        else if (m.ty === 0x58 && m.d.length >= 2) pc.mapaCompas.push({ tick: conv(m.t), num: m.d[0], den: Math.pow(2, m.d[1]) });
        else if (m.ty === 0x59 && m.d.length >= 2) { const sf = m.d[0] > 127 ? m.d[0] - 256 : m.d[0]; pc.mapaTonalidad.push({ tick: conv(m.t), fifths: sf, modo: m.d[1] ? 'menor' : 'mayor' }); }
        else if (m.ty === 0x03) tr.name = tr.name || dec(m.d).trim();
        else if (m.ty === 0x06 || m.ty === 0x07) pc.marcadores.push({ tick: conv(m.t), texto: dec(m.d).trim() });
        else if (m.ty === 0x05) bump(rep, 'letra');
        else if (m.ty === 0x01 || m.ty === 0x02) bump(rep, 'texto');
      }
    });
    const dedupe = (arr) => { const m = new Map(); arr.sort(byTick).forEach((x) => m.set(x.tick, x)); return [...m.values()]; };
    pc.mapaTempo = dedupe(pc.mapaTempo); pc.mapaCompas = dedupe(pc.mapaCompas); pc.mapaTonalidad = dedupe(pc.mapaTonalidad);
    if (!pc.mapaTempo.length) { pc.mapaTempo = [{ tick: 0, bpm: 120 }]; rep.avisos.push('El MIDI no indica tempo: se usó 120 BPM (el valor estándar).'); }
    if (!pc.mapaCompas.length) { pc.mapaCompas = [{ tick: 0, num: 4, den: 4 }]; rep.avisos.push('El MIDI no indica compás: se usó 4/4.'); }
    if (!pc.mapaTonalidad.length) rep.aproximado.push('El MIDI no trae tonalidad: las notas negras se escriben con sostenidos (Sol♯, no La♭). Puedes fijar la tonalidad o cambiar el deletreo de cada nota.');
    let unclosed = 0, zero = 0, overlap = 0;
    raw.forEach((tr, k) => {
      const notesEv = tr.ev.filter((e) => e.hi === 0x90 || e.hi === 0x80);
      const hasNotes = notesEv.some((e) => e.hi === 0x90 && e.b > 0);
      if (fmt === 1 && k === 0 && !hasNotes) { if (tr.name && !opts.keepTitle) pc.meta.titulo = tr.name; return; } // pista de tempo: se absorbe
      const chans = [...new Set(tr.ev.filter((e) => e.hi !== 0xF0).map((e) => e.ch))];
      const split = chans.length > 1 && hasNotes;
      if (split) rep.aproximado.push(`La pista «${tr.name || 'Pista ' + (k + 1)}» tenía ${chans.length} canales: se separó en ${chans.length} pistas (una por canal).`);
      (split ? chans : [chans[0] ?? 0]).forEach((ch) => {
        const evs = split ? tr.ev.filter((e) => e.ch === ch) : tr.ev;
        const nm = (tr.name || (fmt === 0 ? pc.meta.titulo : 'Pista ' + (pc.pistas.length + 1))) + (split ? ` (canal ${ch + 1})` : '');
        const t = newTrack(pc, nm, { canal: ch });
        if (ch === 9) t.instrumento = { tipo: 'percusion', programa: 0, banco: 128 };
        const open = new Map(); let lastT = 0, bank = 0;
        const close = (key, at) => { const q = open.get(key); if (!q || !q.length) return false; const n = q.shift(); n.dur = conv(at) - n.tick; if (n.dur <= 0) { zero++; n.dur = PPQ / 64; } return true; };
        for (const e of evs) {
          lastT = Math.max(lastT, e.t);
          if (e.hi === 0x90 && e.b > 0) {
            const key = e.ch * 128 + e.a; if (open.get(key)?.length) overlap++;
            const n = { id: newId(pc), tick: conv(e.t), dur: 0, tono: e.a, vel: e.b, voz: 1, pentagrama: 1 };
            t.notas.push(n); if (!open.has(key)) open.set(key, []); open.get(key).push(n);
          } else if (e.hi === 0x80 || (e.hi === 0x90 && e.b === 0)) close(e.ch * 128 + e.a, e.t);
          else if (e.hi === 0xB0) {
            if (e.a === 0) bank = e.b;
            if (e.t === 0 && e.a === 7) t.volumen = e.b; else if (e.t === 0 && e.a === 10) t.pan = Math.round((e.b - 64) / 64 * 100) / 100;
            else t.eventosCC.push({ tick: conv(e.t), cc: e.a, valor: e.b });
          } else if (e.hi === 0xC0) { if (e.t === 0 && !t.cambiosPrograma.length) { if (ch !== 9) t.instrumento = { tipo: 'gm', programa: e.a, banco: bank }; } else t.cambiosPrograma.push({ tick: conv(e.t), programa: e.a, banco: bank }); }
          else if (e.hi === 0xE0) t.pitchBend.push({ tick: conv(e.t), valor: ((e.b << 7) | e.a) - 8192 });
          else if (e.hi === 0xD0) t.presion.push({ tick: conv(e.t), valor: e.a });
          else if (e.hi === 0xA0) bump(rep, 'presionPolifonica');
        }
        const endT = raw[k].meta.find((m) => m.ty === 0x2F)?.t ?? lastT;
        for (const q of open.values()) for (const n of q) { unclosed++; n.dur = Math.max(PPQ / 64, conv(endT) - n.tick); }
        sortNotes(t); pc.pistas.push(t);
        if (!t.notas.length) rep.avisos.push(`La pista «${t.nombre}» está vacía: se conservó para componer en ella.`);
      });
    });
    if (fmt === 0 && !pc.pistas.length) pc.pistas.push(newTrack(pc, pc.meta.titulo));
    if (rounded) rep.aproximado.push(`${rounded} posición(es) se redondearon al tick más cercano (resolución ${div} → ${PPQ}).`);
    else rep.importado.push(`Resolución ${div} ticks por negra → ${PPQ}: conversión exacta, sin redondeo.`);
    if (unclosed) rep.avisos.push(`${unclosed} nota(s) no tenían final (note-off): se cerraron al final de su pista.`);
    if (zero) rep.aproximado.push(`${zero} nota(s) duraban cero: se les dio la duración mínima (1/64).`);
    if (overlap) rep.avisos.push(`${overlap} nota(s) se superponían con otra del mismo tono: se emparejaron en orden.`);
    if (rep.cuenta.sysex) rep.ignorado.push(`${rep.cuenta.sysex} mensaje(s) de sistema exclusivo (SysEx).`);
    if (rep.cuenta.letra) rep.ignorado.push(`${rep.cuenta.letra} evento(s) de letra.`);
    if (rep.cuenta.texto) rep.ignorado.push(`${rep.cuenta.texto} evento(s) de texto o copyright.`);
    if (rep.cuenta.presionPolifonica) rep.ignorado.push(`${rep.cuenta.presionPolifonica} evento(s) de presión polifónica.`);
    rep.importado.push(`MIDI formato ${fmt}, ${ntr} pista(s) en el archivo${fmt === 1 && raw[0] && !raw[0].ev.some((e) => e.hi === 0x90) ? ' (la pista de tempo se absorbió en el mapa de tempo)' : ''}.`);
    return { piece: pc, report: summarize(pc, rep) };
  }

  function writeMidi(p, { ppq = 960 } = {}) {
    const conv = (t) => Math.round(t * ppq / PPQ);
    const bytes = [];
    const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    const vlq = (v) => { const out = [v & 127]; v >>>= 7; while (v) { out.unshift((v & 127) | 128); v >>>= 7; } return out; };
    const enc = (s) => [...new TextEncoder().encode(s)];
    const chunk = (evs) => {
      evs.sort((a, b) => a.t - b.t || a.o - b.o);
      const d = []; let last = 0;
      for (const e of evs) { d.push(...vlq(Math.max(0, e.t - last)), ...e.b); last = Math.max(last, e.t); }
      d.push(0, 0xFF, 0x2F, 0);
      return [0x4D, 0x54, 0x72, 0x6B, ...u32(d.length), ...d];
    };
    const meta = (t, ty, data, o = 0) => ({ t, o, b: [0xFF, ty, ...vlq(data.length), ...data] });
    const tracks = [];
    const t0 = [meta(0, 0x03, enc(p.meta?.titulo || 'Soli'))];
    for (const x of p.mapaTempo) { const us = Math.round(60e6 / x.bpm); t0.push(meta(conv(x.tick), 0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255], 1)); }
    for (const x of p.mapaCompas) t0.push(meta(conv(x.tick), 0x58, [x.num, Math.round(Math.log2(x.den)), 24, 8], 1));
    for (const x of p.mapaTonalidad) t0.push(meta(conv(x.tick), 0x59, [x.fifths & 255, x.modo === 'menor' ? 1 : 0], 1));
    for (const x of p.marcadores) t0.push(meta(conv(x.tick), 0x06, enc(x.texto), 2));
    tracks.push(chunk(t0));
    for (const t of p.pistas) {
      const ch = t.instrumento?.tipo === 'percusion' ? 9 : clamp(t.canal | 0, 0, 15), evs = [meta(0, 0x03, enc(t.nombre))];
      if (ch !== 9) { if (t.instrumento?.banco) evs.push({ t: 0, o: 2, b: [0xB0 | ch, 0, t.instrumento.banco & 127] }); evs.push({ t: 0, o: 3, b: [0xC0 | ch, (t.instrumento?.programa || 0) & 127] }); }
      evs.push({ t: 0, o: 3, b: [0xB0 | ch, 7, clamp(Math.round(t.volumen ?? 100), 0, 127)] }, { t: 0, o: 3, b: [0xB0 | ch, 10, clamp(Math.round(64 + (t.pan || 0) * 64), 0, 127)] });
      for (const x of t.cambiosPrograma || []) evs.push({ t: conv(x.tick), o: 3, b: [0xC0 | ch, x.programa & 127] });
      for (const x of t.eventosCC || []) evs.push({ t: conv(x.tick), o: 4, b: [0xB0 | ch, x.cc & 127, clamp(x.valor | 0, 0, 127)] });
      for (const x of t.pitchBend || []) { const v = clamp(x.valor + 8192, 0, 16383); evs.push({ t: conv(x.tick), o: 4, b: [0xE0 | ch, v & 127, v >> 7] }); }
      for (const x of t.presion || []) evs.push({ t: conv(x.tick), o: 4, b: [0xD0 | ch, clamp(x.valor | 0, 0, 127)] });
      for (const n of t.notas) {
        const s = conv(n.tick), e = Math.max(s + 1, conv(n.tick + n.dur));
        evs.push({ t: s, o: 6, b: [0x90 | ch, n.tono & 127, clamp(n.vel | 0, 1, 127)] }, { t: e, o: 5, b: [0x80 | ch, n.tono & 127, 64] });
      }
      tracks.push(chunk(evs));
    }
    bytes.push(0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (ppq >> 8) & 255, ppq & 255);
    const out = new Uint8Array(bytes.length + tracks.reduce((a, t) => a + t.length, 0)); out.set(bytes, 0);
    let o = bytes.length; for (const t of tracks) { out.set(t, o); o += t.length; }
    return out;
  }

  /* ====================== XML (lector propio, seguro y sin red) ======================
   * No descarga DTD ni entidades externas, ignora el DOCTYPE y solo expande las
   * 5 entidades estándar y las numéricas. */
  function parseXml(src, rep) {
    let i = 0; const n = src.length;
    const doc = { name: '#doc', attrs: {}, kids: [], text: '' }, stack = [doc];
    const ent = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(c); } catch (x) { return ''; } }
      const m2 = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e]; if (m2) return m2;
      if (rep) bump(rep, 'entidad'); return m;
    });
    if (src.charCodeAt(0) === 0xFEFF) i = 1;
    while (i < n) {
      const lt = src.indexOf('<', i);
      if (lt < 0) { stack[stack.length - 1].text += ent(src.slice(i)); break; }
      if (lt > i) stack[stack.length - 1].text += ent(src.slice(i, lt));
      if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
      if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt + 9); stack[stack.length - 1].text += src.slice(lt + 9, e < 0 ? n : e); i = e < 0 ? n : e + 3; continue; }
      if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt + 2); i = e < 0 ? n : e + 2; continue; }
      if (src.startsWith('<!', lt)) { // DOCTYPE (con o sin subconjunto interno): se salta sin interpretarlo
        let j = lt + 2, depth = 0;
        while (j < n) { const c = src[j]; if (c === '[') depth++; else if (c === ']') depth--; else if (c === '>' && depth <= 0) break; else if (c === '"' || c === "'") { const q = src.indexOf(c, j + 1); j = q < 0 ? n : q; } j++; }
        if (rep) bump(rep, 'doctype'); i = j + 1; continue;
      }
      if (src[lt + 1] === '/') { const e = src.indexOf('>', lt); const nm = src.slice(lt + 2, e).trim(); while (stack.length > 1) { const top = stack.pop(); if (top.name === nm) break; } i = e + 1; continue; }
      // etiqueta de apertura
      let j = lt + 1; while (j < n && !/[\s/>]/.test(src[j])) j++;
      const node = { name: src.slice(lt + 1, j).replace(/^.*:/, ''), attrs: {}, kids: [], text: '' };
      const re = /\s*([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/y; re.lastIndex = j;
      let m; while ((m = re.exec(src))) { node.attrs[m[1].replace(/^.*:/, '')] = ent(m[3] ?? m[4]); j = re.lastIndex; }
      while (j < n && /\s/.test(src[j])) j++;
      const selfClose = src[j] === '/'; const e = src.indexOf('>', j);
      stack[stack.length - 1].kids.push(node);
      if (!selfClose) stack.push(node);
      i = e < 0 ? n : e + 1;
    }
    return doc.kids.find((k) => k.name !== '#text') || null;
  }
  const kid = (x, nm) => x && x.kids.find((k) => k.name === nm);
  const kids = (x, nm) => (x ? x.kids.filter((k) => k.name === nm) : []);
  const txt = (x, nm) => { const k = nm ? kid(x, nm) : x; return k ? k.text.trim() : null; };
  const num = (x, nm, d) => { const v = txt(x, nm); return v == null || v === '' || isNaN(+v) ? d : +v; };

  /* ====================== MusicXML: importar ====================== */
  const DYN = { pppp: 20, ppp: 30, pp: 42, p: 56, mp: 70, mf: 84, f: 98, ff: 110, fff: 120, ffff: 127, sf: 110, sfz: 112, fp: 98, fz: 110, rf: 100 };
  const DUR_DEF = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625 };
  function readMusicXml(text, nombre = 'archivo.musicxml', opts = {}) {
    const rep = newReport(nombre), velDef = opts.velDefecto ?? VEL_DEFECTO;
    if (text.length > (opts.maxBytes || 20 * 1024 * 1024)) throw new ImportError('El archivo supera el tamaño máximo (20 MB).');
    const x = parseXml(text, rep);
    if (!x) throw new ImportError('El archivo no contiene XML legible.');
    if (x.name === 'score-timewise') throw new ImportError('Este MusicXML es «score-timewise» (por compases). Soli lee el formato normal «score-partwise»: reexpórtalo desde MuseScore o Sibelius como MusicXML.');
    if (x.name !== 'score-partwise') throw new ImportError(`No es un MusicXML de partitura (raíz <${x.name}>).`);
    const pc = newPiece(txt(kid(x, 'work'), 'work-title') || txt(x, 'movement-title') || nombre.replace(/\.[^.]+$/, ''));
    pc.mapaTempo = []; pc.mapaCompas = [];
    const ident = kid(x, 'identification'); const comp = kids(ident, 'creator').find((c) => c.attrs.type === 'composer'); if (comp) pc.meta.compositor = comp.text.trim();
    const pl = kid(x, 'part-list'), partInfo = {};
    for (const sp of kids(pl, 'score-part')) {
      const mi = kid(sp, 'midi-instrument'), si = kid(sp, 'score-instrument');
      partInfo[sp.attrs.id] = { name: txt(sp, 'part-name') || txt(sp, 'part-abbreviation') || sp.attrs.id, ch: num(mi, 'midi-channel', 0), prog: num(mi, 'midi-program', 0), vol: num(mi, 'volume', null), pan: num(mi, 'pan', null), unp: num(mi, 'midi-unpitched', null), inst: txt(si, 'instrument-name') || '' };
    }
    const usedIds = new Set();
    const ignored = {};
    const ign = (k) => { ignored[k] = (ignored[k] || 0) + 1; };
    let measureStarts = null, rounded = 0, grace = 0;
    const parts = kids(x, 'part');
    parts.forEach((part, pi) => {
      const info = partInfo[part.attrs.id] || { name: part.attrs.id || 'Parte ' + (pi + 1), ch: 0, prog: 0 };
      const t = newTrack(pc, info.name, { canal: clamp((info.ch || pi + 1) - 1, 0, 15) });
      if (info.prog) t.instrumento = { tipo: 'gm', programa: clamp(info.prog - 1, 0, 127), banco: 0 };
      if (info.vol != null) t.volumen = Math.round(info.vol * 127 / 100);
      if (info.pan != null) t.pan = Math.round(info.pan / 90 * 100) / 100;
      if (info.ch === 10 || info.unp != null) t.instrumento = { tipo: 'percusion', programa: 0, banco: 128 };
      let div = 1, pos = 0, mStart = 0, lastStart = 0, curVel = velDef, transp = { chromatic: 0, octave: 0 };
      const starts = []; const ties = new Map(); // clave tono+voz → nota abierta por ligadura
      const toTick = (d) => { const v = d * PPQ / div, r = Math.round(v); if (Math.abs(v - r) > 1e-9) rounded++; return r; };
      kids(part, 'measure').forEach((m, mi) => {
        mStart = measureStarts ? (measureStarts[mi] ?? mStart) : mStart;
        if (!measureStarts) starts.push(mStart);
        pos = 0; let maxPos = 0;
        for (const e of m.kids) {
          if (e.name === 'attributes') {
            const d = num(e, 'divisions', null); if (d) div = d;
            const k = kid(e, 'key'); if (k && pi === 0 && kid(k, 'fifths')) pc.mapaTonalidad.push({ tick: mStart + toTick(pos), fifths: num(k, 'fifths', 0), modo: txt(k, 'mode') === 'minor' ? 'menor' : 'mayor' });
            const ti = kid(e, 'time'); if (ti && pi === 0 && kid(ti, 'beats')) pc.mapaCompas.push({ tick: mStart + toTick(pos), num: +String(txt(ti, 'beats')).split('+').reduce((a, b) => a + +b, 0), den: num(ti, 'beat-type', 4) });
            const st = num(e, 'staves', null); if (st) t.pentagramas = Math.max(t.pentagramas, st);
            for (const c of kids(e, 'clef')) t.claves.push({ tick: mStart + toTick(pos), signo: txt(c, 'sign') || 'G', linea: num(c, 'line', 2), octavaCambio: num(c, 'clef-octave-change', 0), pentagrama: +(c.attrs.number || 1) });
            const tp = kid(e, 'transpose'); if (tp) { transp = { chromatic: num(tp, 'chromatic', 0), octave: num(tp, 'octave-change', 0) }; t.transposicion = { semitonos: transp.chromatic, octava: transp.octave }; }
            ['measure-style', 'staff-details'].forEach((k2) => kids(e, k2).forEach(() => ign(k2 === 'measure-style' ? 'estilo de compás' : 'detalles de pentagrama')));
          } else if (e.name === 'backup') pos -= num(e, 'duration', 0);
          else if (e.name === 'forward') { pos += num(e, 'duration', 0); maxPos = Math.max(maxPos, pos); }
          else if (e.name === 'direction' || e.name === 'sound') {
            const snd = e.name === 'sound' ? e : kid(e, 'sound');
            const at = mStart + toTick(pos + num(e, 'offset', 0));
            let tempo = snd && snd.attrs.tempo != null ? +snd.attrs.tempo : null;
            for (const dt of kids(e, 'direction-type')) {
              const mt = kid(dt, 'metronome');
              if (mt && tempo == null && kid(mt, 'per-minute')) { const bu = DUR_DEF[txt(mt, 'beat-unit')] || 1; tempo = num(mt, 'per-minute', 0) * bu * (kid(mt, 'beat-unit-dot') ? 1.5 : 1); }
              const dy = kid(dt, 'dynamics'); if (dy) { const v = dy.kids[0]?.name; if (DYN[v]) { curVel = DYN[v]; (t.dinamicas = t.dinamicas || []).push({ tick: at, valor: v }); } }
              const rh = kid(dt, 'rehearsal'); if (rh && pi === 0) pc.marcadores.push({ tick: at, texto: rh.text.trim() });
              if (kid(dt, 'words')) ign('textos de expresión'); if (kid(dt, 'wedge')) ign('reguladores (crescendo/diminuendo)'); if (kid(dt, 'pedal')) ign('pedal'); if (kid(dt, 'octave-shift')) ign('líneas de 8va');
            }
            if (snd?.attrs.dynamics != null) curVel = clamp(Math.round(+snd.attrs.dynamics * 90 / 100), 1, 127);
            if (tempo && pi === 0) pc.mapaTempo.push({ tick: at, bpm: Math.round(tempo * 1000) / 1000 });
          } else if (e.name === 'barline') {
            if (kid(e, 'repeat')) ign('barras de repetición (se reproducen sin repetir)'); if (kid(e, 'ending')) ign('casillas de 1.ª/2.ª vez');
          } else if (e.name === 'harmony') ign('cifrado de acordes');
          else if (e.name === 'figured-bass') ign('bajo cifrado');
          else if (e.name === 'print' || e.name === 'bookmark' || e.name === 'link') { /* maquetación: no aplica */ }
          else if (e.name === 'note') {
            const isChord = !!kid(e, 'chord'), isGrace = !!kid(e, 'grace'), isRest = !!kid(e, 'rest'), isCue = !!kid(e, 'cue');
            let d = num(e, 'duration', 0);
            const start = isChord ? lastStart : pos;
            if (!isChord) lastStart = pos;
            if (isGrace) { grace++; d = div / 8; }
            if (!isChord && !isGrace) { pos += d; maxPos = Math.max(maxPos, pos); }
            if (isRest || isCue) continue;
            const voz = num(e, 'voice', 1), staff = num(e, 'staff', 1);
            let tono, deletreo = null;
            const pt = kid(e, 'pitch'), un = kid(e, 'unpitched');
            if (pt) { deletreo = { paso: txt(pt, 'step'), alter: Math.round(num(pt, 'alter', 0)), octava: num(pt, 'octave', 4) }; if (num(pt, 'alter', 0) % 1) ign('microtonos (alteraciones de cuarto de tono)'); tono = pitchOf(deletreo) + transp.chromatic + 12 * transp.octave; }
            else if (un) { const ins = kid(e, 'instrument'); const pin = ins && Object.values(partInfo).find(() => false); tono = info.unp || 38; const dmap = { F4: 36, C5: 38, G5: 42, A5: 49, E4: 41, A4: 45, D5: 48, F5: 51 }; const key = txt(un, 'display-step') + txt(un, 'display-octave'); if (dmap[key]) tono = dmap[key]; void pin; }
            else continue;
            let tickS = mStart + toTick(start), dur = Math.max(1, toTick(d));
            if (isGrace) { tickS = Math.max(0, tickS - dur); }
            const tieT = kids(e, 'tie').map((k) => k.attrs.type), tiedT = kids(kid(e, 'notations'), 'tied').map((k) => k.attrs.type);
            const tStop = tieT.includes('stop') || tiedT.includes('stop'), tStart = tieT.includes('start') || tiedT.includes('start');
            const key = tono + ':' + voz + ':' + staff;
            if (tStop && ties.has(key)) { const prev = ties.get(key); prev.dur = tickS + dur - prev.tick; if (!tStart) ties.delete(key); continue; }
            const n = { id: '', tick: tickS, dur, tono: clamp(tono, 0, 127), vel: e.attrs.dynamics != null ? clamp(Math.round(+e.attrs.dynamics * 90 / 100), 1, 127) : curVel, voz, pentagrama: staff };
            const rid = e.attrs.id && !usedIds.has(e.attrs.id) && /^[\w.-]{1,40}$/.test(e.attrs.id) ? e.attrs.id : null;
            n.id = rid || newId(pc); usedIds.add(n.id);
            if (deletreo && (deletreo.alter !== spell(pitchOf(deletreo), null).alter || true)) n.deletreo = deletreo;
            const nt = kid(e, 'notations');
            if (nt) {
              const ar = kid(nt, 'articulations');
              if (ar) for (const a of ar.kids) { if (['staccato', 'staccatissimo', 'accent', 'tenuto', 'strong-accent'].includes(a.name)) (n.art = n.art || []).push(a.name); else ign('articulaciones no soportadas'); }
              if (kid(nt, 'slur')) ign('ligaduras de expresión'); if (kid(nt, 'fermata')) ign('calderones'); if (kid(nt, 'ornaments')) ign('ornamentos'); if (kid(nt, 'arpeggiate')) ign('arpegiados'); if (kid(nt, 'technical')) ign('indicaciones técnicas');
            }
            if (kid(e, 'lyric')) ign('letra');
            if (isGrace) n.adorno = true;
            t.notas.push(n);
            if (tStart) ties.set(key, n);
          }
        }
        if (!measureStarts) {
          const dts = sigAt(pc, mStart), expected = barLen(dts) * div / PPQ;
          const len = m.attrs.implicit === 'yes' ? maxPos : Math.max(maxPos, maxPos > 0 ? expected : expected);
          mStart += toTick(len);
        }
      });
      if (!measureStarts) { measureStarts = starts; measureStarts.push(mStart); }
      if (ties.size) rep.avisos.push(`${ties.size} ligadura(s) de la parte «${t.nombre}» no tenían nota de destino: se cerraron.`);
      // velocity desde la dinámica actual también para notas de la parte; staccato: la nota se conserva escrita, la reproducción la acorta
      sortNotes(t); pc.pistas.push(t);
      if (!t.notas.length) rep.avisos.push(`La parte «${t.nombre}» está vacía: se conservó para componer en ella.`);
    });
    const dedupe = (arr) => { const m = new Map(); arr.sort(byTick).forEach((v) => m.set(v.tick, v)); return [...m.values()]; };
    pc.mapaTempo = dedupe(pc.mapaTempo); pc.mapaCompas = dedupe(pc.mapaCompas); pc.mapaTonalidad = dedupe(pc.mapaTonalidad);
    if (!pc.mapaTempo.length) { pc.mapaTempo = [{ tick: 0, bpm: 120 }]; rep.avisos.push('La partitura no indica tempo: se usó 120 BPM.'); }
    if (!pc.mapaCompas.length) pc.mapaCompas = [{ tick: 0, num: 4, den: 4 }];
    rep.importado.push(`MusicXML «score-partwise» con ${parts.length} parte(s).`);
    if (rep.cuenta.doctype) rep.importado.push('La declaración DOCTYPE se ignoró: no se descargó nada de internet.');
    if (rep.cuenta.entidad) rep.ignorado.push(`${rep.cuenta.entidad} entidad(es) XML desconocida(s) (no se expandieron).`);
    if (rounded) rep.aproximado.push(`${rounded} duración(es) se redondearon al tick más cercano.`);
    if (grace) rep.aproximado.push(`${grace} nota(s) de adorno: se tocan como una nota breve (1/32) justo antes de su nota.`);
    const noVel = pc.pistas.some((t) => t.notas.length);
    if (noVel) rep.aproximado.push(`Velocity: el MusicXML no la guarda; se usó ${velDef} por defecto y las dinámicas (p, mf, f…) donde las hay.`);
    for (const [k, v] of Object.entries(ignored)) rep.ignorado.push(`${v} × ${k}.`);
    return { piece: pc, report: summarize(pc, rep) };
  }

  /* ====================== MusicXML: exportar ====================== */
  const TYPES = [['whole', 4], ['half', 2], ['quarter', 1], ['eighth', 0.5], ['16th', 0.25], ['32nd', 0.125], ['64th', 0.0625]];
  const CANDS = TYPES.flatMap(([type, q]) => [0, 1, 2].map((dots) => ({ type, dots, base: q * PPQ, len: q * PPQ * (dots === 0 ? 1 : dots === 1 ? 1.5 : 1.75) }))).filter((c) => c.dots < 2).sort((a, b) => b.len - a.len || a.dots - b.dots);
  const xmlEsc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  /** Descompone una duración en figuras escribibles: [{len, type, dots, tuplet}] (len en ticks). */
  function decompose(pos, L) {
    const out = [];
    const bin = (p0, len) => {
      let p = p0, rem = len;
      while (rem > 0) {
        let pick = null;
        // fuera de tiempo: primero se completa hasta el siguiente tiempo (corchea + negra ligadas, no corchea con dos puntillos)
        const lim = p % PPQ ? Math.min(rem, PPQ - (p % PPQ)) : rem;
        for (const c of CANDS) {
          if (c.len > lim || c.len % 1) continue;
          const align = c.dots ? Math.min(c.base, PPQ) : Math.min(c.base, PPQ);
          if (p % align === 0 && (p % PPQ === 0 || (p % c.base === 0 && !c.dots))) { pick = { len: c.len, type: c.type, dots: c.dots }; break; }
        }
        if (!pick) { // sin figura alineada: la más grande que quepa
          for (const [type, q] of TYPES) { const v = q * PPQ; if (v <= rem) { pick = { len: v, type, dots: 0 }; break; } }
        }
        if (!pick) return false;
        out.push(pick); p += pick.len; rem -= pick.len;
      }
      return true;
    };
    const tup = (p0, len, n, m) => { // n notas en el tiempo de m
      let p = p0, rem = len;
      while (rem > 0) {
        let pick = null;
        for (const [type, q] of TYPES) { const v = q * PPQ * m / n; if (v <= rem + 1e-9 && Number.isInteger(v)) { pick = { len: v, type, dots: 0, tuplet: [n, m] }; break; } }
        if (!pick) return false;
        out.push(pick); p += pick.len; rem -= pick.len;
      }
      return true;
    };
    const U = PPQ / 16; // fusa doble (1/64)
    if (L % U === 0) { bin(pos, L); return { parts: out, exact: true }; }
    for (const [n, m] of [[3, 2], [5, 4], [7, 4], [6, 4]]) {
      const unit = U * m / n; // tresillo de 1/64…
      for (let k = 1; k * unit * 0 + k <= 64; k++) {
        const tl = k * (PPQ / 8) * m / n; if (!Number.isInteger(tl) || tl > L) break;
        if ((L - tl) % U === 0) { out.length = 0; if (bin(pos, L - tl) && tup(pos + L - tl, tl, n, m)) return { parts: out, exact: true }; }
      }
      void unit;
    }
    // aproximado: figura escrita redondeada a 1/64; la duración real se conserva en <duration>
    out.length = 0; const R = Math.max(U, Math.round(L / U) * U); bin(pos, R);
    let acc = 0; out.forEach((x, i) => { if (i === out.length - 1) x.len = L - acc; acc += x.len; });
    return { parts: out, exact: false };
  }
  /** Asigna voces: acordes (mismo inicio y duración) juntos; lo que se superpone va a otra voz. */
  function voicesOf(notes) {
    const vs = [];
    const sorted = notes.slice().sort((a, b) => a.tick - b.tick || b.tono - a.tono);
    for (const n of sorted) {
      const pref = (n.voz || 1) - 1;
      const fits = (v) => { const l = v[v.length - 1]; return !l || l.tick + l.dur <= n.tick || (l.tick === n.tick && l.dur === n.dur); };
      let vi = vs[pref] && fits(vs[pref]) ? pref : vs.findIndex(fits);
      if (vi < 0 || vi === undefined) { vi = vs.length; }
      while (vs.length <= vi) vs.push([]);
      vs[vi].push(n);
    }
    return vs.filter((v) => v.length).map((v) => { const ev = []; for (const n of v) { const l = ev[ev.length - 1]; if (l && l.tick === n.tick) l.notes.push(n); else ev.push({ tick: n.tick, dur: n.dur, notes: [n] }); } return ev; });
  }
  const snapTo = (t) => { const a = Math.round(t / (PPQ / 16)) * (PPQ / 16), b = Math.round(t / (PPQ / 12)) * (PPQ / 12); return Math.abs(a - t) <= Math.abs(b - t) ? a : b; };
  /**
   * Exporta MusicXML 4.0 (score-partwise).
   * opts.display: cuantiza la notación para mostrarla (la duración real se conserva al exportar).
   * opts.tracks: ids de pistas a incluir. opts.concierto: escribe en sonido real (sin transposición).
   */
  function writeMusicXml(p, opts = {}) {
    const report = { aproximado: 0 };
    let tracks = p.pistas.filter((t) => !opts.tracks || opts.tracks.includes(t.id));
    const end = Math.max(endTick(p), 1);
    const bs = bars(p, end);
    // notas preparadas por pista (posiblemente cuantizadas para la vista)
    const prep = tracks.map((t) => {
      let ns = t.notas.filter((n) => !n.adorno || !opts.display);
      if (opts.display) ns = ns.map((n) => { const s = snapTo(n.tick), e = Math.max(s + PPQ / 16, snapTo(n.tick + n.dur)); return { ...n, tick: s, dur: e - s }; });
      return ns;
    });
    // divisiones mínimas que representan todo exactamente
    let g = PPQ; const addG = (v) => { if (v) g = gcd(g, v); };
    bs.forEach((b) => { addG(b.start); addG(b.len); });
    prep.forEach((ns) => ns.forEach((n) => { addG(n.tick); addG(n.dur); }));
    for (const ns of prep) for (const n of ns) { const d = decompose(0, n.dur); d.parts.forEach((x) => addG(x.len)); }
    if (opts.display) addG(PPQ / 48);
    let divisions = PPQ / g; divisions = (divisions * 4) / gcd(divisions, 4); if (PPQ % divisions) divisions = PPQ / g;
    const D = (ticks) => Math.round(ticks * divisions / PPQ);
    const L = [];
    L.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    L.push('<score-partwise version="4.0">');
    L.push(`<work><work-title>${xmlEsc(p.meta?.titulo || 'Sin título')}</work-title></work>`);
    L.push('<identification>' + (p.meta?.compositor ? `<creator type="composer">${xmlEsc(p.meta.compositor)}</creator>` : '') + '<encoding><software>Soli</software></encoding></identification>');
    L.push('<part-list>');
    tracks.forEach((t, i) => {
      const perc = t.instrumento?.tipo === 'percusion';
      L.push(`<score-part id="P${i + 1}"><part-name>${xmlEsc(t.nombre)}</part-name><score-instrument id="P${i + 1}-I1"><instrument-name>${xmlEsc(perc ? 'Percusión' : GM[t.instrumento?.programa || 0])}</instrument-name></score-instrument>` +
        `<midi-instrument id="P${i + 1}-I1"><midi-channel>${perc ? 10 : clamp((t.canal | 0) + 1, 1, 16)}</midi-channel>${perc ? '' : `<midi-program>${(t.instrumento?.programa || 0) + 1}</midi-program>`}<volume>${Math.round((t.volumen ?? 100) * 100 / 127)}</volume><pan>${Math.round((t.pan || 0) * 90)}</pan></midi-instrument></score-part>`);
    });
    L.push('</part-list>');
    tracks.forEach((t, ti) => {
      const perc = t.instrumento?.tipo === 'percusion';
      const tr = (opts.concierto ? 0 : trTotal(t)) - (opts.desplazar || 0);
      const ns = prep[ti];
      let staves = Math.max(1, t.pentagramas || 1, ...ns.map((n) => n.pentagrama || 1));
      const staffOf = (n) => (staves > 1 ? (n.pentagrama > 1 ? n.pentagrama : (t.pentagramas > 1 && !n.pentagramaFijo && n.tono < 60 ? 2 : (n.pentagrama || 1))) : 1);
      if (perc) staves = 1;
      const clefsFor = (st) => {
        const cl = (t.claves || []).filter((c) => (c.pentagrama || 1) === st).sort(byTick);
        if (cl.length) return cl;
        if (perc) return [{ tick: 0, signo: 'percussion', linea: 2, octavaCambio: 0 }];
        const mine = ns.filter((n) => staffOf(n) === st), avg = mine.length ? mine.reduce((a, n) => a + n.tono - tr, 0) / mine.length : (st === 2 ? 48 : 67);
        if (staves > 1) return [st === 1 ? { tick: 0, signo: 'G', linea: 2, octavaCambio: 0 } : { tick: 0, signo: 'F', linea: 4, octavaCambio: 0 }];
        return [avg < 55 ? { tick: 0, signo: 'F', linea: 4, octavaCambio: 0 } : avg > 86 ? { tick: 0, signo: 'G', linea: 2, octavaCambio: 1 } : { tick: 0, signo: 'G', linea: 2, octavaCambio: 0 }];
      };
      const byStaff = []; for (let s = 1; s <= staves; s++) byStaff.push(voicesOf(ns.filter((n) => staffOf(n) === s)));
      L.push(`<part id="P${ti + 1}">`);
      let lastKey = null, lastSig = null;
      bs.forEach((b, bi) => {
        L.push(`<measure number="${bi + 1}"${bi === 0 && b.len < barLen(b) ? ' implicit="yes"' : ''}>`);
        const k = keyAt(p, b.start), wf = k ? k.fifths + (tr ? fifthsShift(-tr) : 0) : (tr ? fifthsShift(-tr) : 0);
        const attrs = [];
        if (bi === 0) attrs.push(`<divisions>${divisions}</divisions>`);
        const kk = `${wf}:${k?.modo}`; if (bi === 0 || kk !== lastKey) { if (!perc) attrs.push(`<key><fifths>${wf}</fifths>${k ? `<mode>${k.modo === 'menor' ? 'minor' : 'major'}</mode>` : ''}</key>`); lastKey = kk; }
        const sk = `${b.num}/${b.den}`; if (bi === 0 || (sk !== lastSig && b.len === barLen(b))) { attrs.push(`<time><beats>${b.num}</beats><beat-type>${b.den}</beat-type></time>`); lastSig = sk; }
        if (bi === 0 && staves > 1) attrs.push(`<staves>${staves}</staves>`);
        for (let s = 1; s <= staves; s++) {
          const cl = clefsFor(s).filter((c) => (bi === 0 ? c.tick <= b.start : c.tick >= b.start && c.tick < b.start + b.len && c.tick > 0));
          const c = cl[cl.length - 1];
          if (c) attrs.push(`<clef${staves > 1 ? ` number="${s}"` : ''}><sign>${c.signo}</sign>${c.signo !== 'percussion' ? `<line>${c.linea}</line>` : ''}${c.octavaCambio ? `<clef-octave-change>${c.octavaCambio}</clef-octave-change>` : ''}</clef>`);
        }
        if (bi === 0 && tr && !opts.display) { const oc = Math.trunc(tr / 12), ch = tr - 12 * oc; attrs.push(`<transpose><diatonic>${diatonicOf(ch)}</diatonic><chromatic>${ch}</chromatic>${oc ? `<octave-change>${oc}</octave-change>` : ''}</transpose>`); }
        if (attrs.length) L.push('<attributes>' + attrs.join('') + '</attributes>');
        if (ti === 0) {
          for (const x of p.mapaTempo.filter((x) => x.tick >= b.start && x.tick < b.start + b.len)) { const bpm = Math.round(x.bpm * 100) / 100; L.push(`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type>${x.tick > b.start ? `<offset>${D(x.tick - b.start)}</offset>` : ''}<sound tempo="${bpm}"/></direction>`); }
          for (const x of p.marcadores.filter((x) => x.tick >= b.start && x.tick < b.start + b.len)) L.push(`<direction placement="above"><direction-type><rehearsal>${xmlEsc(x.texto)}</rehearsal></direction-type>${x.tick > b.start ? `<offset>${D(x.tick - b.start)}</offset>` : ''}</direction>`);
        }
        let firstVoice = true, vnum = 0;
        for (let s = 1; s <= staves; s++) {
          const voices = byStaff[s - 1].length ? byStaff[s - 1] : [[]];
          voices.forEach((ev, vi) => {
            vnum++;
            const v = (s - 1) * 4 + vi + 1;
            if (!firstVoice) L.push(`<backup><duration>${D(b.len)}</duration></backup>`);
            firstVoice = false;
            let cur = b.start; const bEnd = b.start + b.len;
            const accState = {}; const ka = keyAlters(wf);
            const segs = ev.filter((c) => c.tick < bEnd && c.tick + c.dur > b.start);
            if (!segs.length) { if (vi === 0) L.push(`<note><rest measure="yes"/><duration>${D(b.len)}</duration><voice>${v}</voice>${staves > 1 ? `<staff>${s}</staff>` : ''}</note>`); else L.push(`<forward><duration>${D(b.len)}</duration><voice>${v}</voice>${staves > 1 ? `<staff>${s}</staff>` : ''}</forward>`); return; }
            const emitRest = (from, len) => {
              if (len <= 0) return;
              if (vi > 0) { L.push(`<forward><duration>${D(len)}</duration><voice>${v}</voice>${staves > 1 ? `<staff>${s}</staff>` : ''}</forward>`); return; }
              const dd = decompose(from - b.start, len); if (!dd.exact) report.aproximado++;
              let tupOpen = false;
              dd.parts.forEach((x, xi) => { const nx = dd.parts[xi + 1]; const tStart = x.tuplet && !tupOpen, tStop = x.tuplet && (!nx || !nx.tuplet); if (tStart) tupOpen = true; if (tStop) tupOpen = false;
                L.push(`<note><rest/><duration>${D(x.len)}</duration><voice>${v}</voice><type>${x.type}</type>${'<dot/>'.repeat(x.dots)}${x.tuplet ? `<time-modification><actual-notes>${x.tuplet[0]}</actual-notes><normal-notes>${x.tuplet[1]}</normal-notes></time-modification>` : ''}${staves > 1 ? `<staff>${s}</staff>` : ''}${tStart || tStop ? `<notations>${tStart ? '<tuplet type="start"/>' : ''}${tStop && !tStart ? '<tuplet type="stop"/>' : ''}</notations>` : ''}</note>`); });
            };
            for (const c of segs) {
              const s0 = Math.max(c.tick, b.start), e0 = Math.min(c.tick + c.dur, bEnd);
              if (s0 > cur) emitRest(cur, s0 - cur);
              const dd = decompose(s0 - b.start, e0 - s0); if (!dd.exact) report.aproximado++;
              let tupOpen = false;
              dd.parts.forEach((x, xi) => {
                const fragStart = xi === 0 && c.tick >= b.start, fragEnd = xi === dd.parts.length - 1 && c.tick + c.dur <= bEnd;
                const tieStop = !fragStart, tieStart = !fragEnd;
                const nx = dd.parts[xi + 1]; const tS = x.tuplet && !tupOpen, tE = x.tuplet && (!nx || !nx.tuplet); if (tS) tupOpen = true; if (tE) tupOpen = false;
                c.notes.slice().sort((a2, b2) => a2.tono - b2.tono).forEach((n, ci) => {
                  const sp = perc ? null : (n.deletreo && n.deletreoManual ? n.deletreo : (n.deletreo && pitchOf(n.deletreo) === n.tono - tr ? n.deletreo : spell(n.tono - tr, wf === 0 && !k && !tr ? null : wf)));
                  const fid = fragStart && xi === 0 ? n.id : `${n.id}~${b.i}-${xi}`;
                  let acc = '';
                  if (sp) {
                    const keyS = sp.paso + sp.octava, curA = keyS in accState ? accState[keyS] : (ka[sp.paso] || 0);
                    if (!tieStop && curA !== sp.alter) acc = `<accidental>${{ '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }[sp.alter]}</accidental>`;
                    accState[keyS] = sp.alter;
                  }
                  const pitchX = perc ? `<unpitched><display-step>${drumDisplay(n.tono)[0]}</display-step><display-octave>${drumDisplay(n.tono)[1]}</display-octave></unpitched>` : `<pitch><step>${sp.paso}</step>${sp.alter ? `<alter>${sp.alter}</alter>` : ''}<octave>${sp.octava}</octave></pitch>`;
                  const nots = [];
                  if (tieStop) nots.push('<tied type="stop"/>'); if (tieStart) nots.push('<tied type="start"/>');
                  if (ci === 0 && tS) nots.push('<tuplet type="start"/>'); if (ci === 0 && tE && !tS) nots.push('<tuplet type="stop"/>');
                  if (fragStart && xi === 0 && n.art?.length) nots.push('<articulations>' + n.art.map((a) => `<${a}/>`).join('') + '</articulations>');
                  L.push(`<note id="${xmlEsc(fid)}"${!perc ? ` dynamics="${Math.round(n.vel * 100 / 90 * 100) / 100}"` : ''}>${ci ? '<chord/>' : ''}${pitchX}<duration>${D(x.len)}</duration>${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}<voice>${v}</voice><type>${x.type}</type>${'<dot/>'.repeat(x.dots)}${acc}${x.tuplet ? `<time-modification><actual-notes>${x.tuplet[0]}</actual-notes><normal-notes>${x.tuplet[1]}</normal-notes></time-modification>` : ''}${perc ? '<notehead>' + (drumDisplay(n.tono)[2] || 'normal') + '</notehead>' : ''}${staves > 1 ? `<staff>${s}</staff>` : ''}${nots.length ? '<notations>' + nots.join('') + '</notations>' : ''}</note>`);
                });
              });
              cur = e0;
            }
            if (cur < bEnd) emitRest(cur, bEnd - cur);
          });
        }
        void vnum;
        L.push('</measure>');
      });
      L.push('</part>');
    });
    L.push('</score-partwise>');
    const out = L.join('\n');
    return opts.withReport ? { xml: out, aproximadas: report.aproximado, divisions } : out;
  }
  function diatonicOf(semis) { const m = { 0: 0, 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6 }; return semis < 0 ? -m[-semis % 12] : m[semis % 12]; }
  /** GM percusión → posición en el pentagrama de percusión [paso, octava, cabeza]. */
  function drumDisplay(t) {
    const m = { 35: ['F', 4], 36: ['F', 4], 37: ['C', 5, 'x'], 38: ['C', 5], 40: ['C', 5], 39: ['C', 5, 'x'], 41: ['E', 4], 43: ['G', 4], 45: ['A', 4], 47: ['B', 4], 48: ['D', 5], 50: ['E', 5], 42: ['G', 5, 'x'], 44: ['D', 4, 'x'], 46: ['G', 5, 'circle-x'], 49: ['A', 5, 'x'], 57: ['A', 5, 'x'], 51: ['F', 5, 'x'], 59: ['F', 5, 'x'], 53: ['F', 5, 'diamond'], 54: ['E', 5, 'x'], 56: ['E', 5, 'triangle'] };
    return m[t] || ['B', 4, 'normal'];
  }

  /* ====================== ZIP (MXL) ====================== */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zipStore(files) { // { nombre: Uint8Array } sin compresión
    const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
    const le16 = (v) => [v & 255, (v >> 8) & 255], le32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    for (const [name, data] of Object.entries(files)) {
      const nm = enc.encode(name), c = crc32(data);
      const head = [0x50, 0x4B, 3, 4, ...le16(20), ...le16(0x0800), ...le16(0), ...le16(0), ...le16(0x21), ...le32(c), ...le32(data.length), ...le32(data.length), ...le16(nm.length), ...le16(0)];
      parts.push(new Uint8Array(head), nm, data);
      cd.push(new Uint8Array([0x50, 0x4B, 1, 2, ...le16(20), ...le16(20), ...le16(0x0800), ...le16(0), ...le16(0), ...le16(0x21), ...le32(c), ...le32(data.length), ...le32(data.length), ...le16(nm.length), ...le16(0), ...le16(0), ...le16(0), ...le16(0), ...le32(0), ...le32(off)]), nm);
      off += head.length + nm.length + data.length;
    }
    const cdLen = cd.reduce((a, b) => a + b.length, 0), n = Object.keys(files).length;
    const end = new Uint8Array([0x50, 0x4B, 5, 6, 0, 0, 0, 0, ...le16(n), ...le16(n), ...le32(cdLen), ...le32(off), 0, 0]);
    const all = [...parts, ...cd, end], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const a of all) { out.set(a, o); o += a.length; }
    return out;
  }
  async function unzip(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054B50) { e = i; break; }
    if (e < 0) throw new ImportError('El archivo .mxl está dañado (no es un ZIP válido).');
    const n = dv.getUint16(e + 10, true); let o = dv.getUint32(e + 16, true); const files = {};
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(o, true) !== 0x02014B50) throw new ImportError('El archivo .mxl está dañado (directorio del ZIP ilegible).');
      const method = dv.getUint16(o + 10, true), csize = dv.getUint32(o + 20, true), nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
      const name = dec.decode(u8.subarray(o + 46, o + 46 + nl));
      const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), ds = lo + 30 + lnl + lxl;
      files[name] = { method, data: u8.subarray(ds, ds + csize) };
      o += 46 + nl + xl + cl;
    }
    const read = async (name) => {
      const f = files[name]; if (!f) return null;
      if (f.method === 0) return f.data;
      if (f.method !== 8) throw new ImportError('El .mxl usa una compresión no soportada.');
      if (typeof DecompressionStream === 'undefined') throw new ImportError('Este navegador no puede descomprimir .mxl.');
      const ds = new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(ds).arrayBuffer());
    };
    return { names: Object.keys(files), read };
  }
  async function readMxl(buf, nombre = 'archivo.mxl', opts = {}) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let z; try { z = await unzip(u8); } catch (e) { throw e instanceof ImportError ? e : new ImportError('El archivo .mxl está dañado.'); }
    const dec = new TextDecoder();
    let rootPath = null;
    const cont = await z.read('META-INF/container.xml').catch(() => null);
    if (cont) { const cx = parseXml(dec.decode(cont)); const rf = kids(kid(cx, 'rootfiles'), 'rootfile')[0]; rootPath = rf?.attrs['full-path'] || null; }
    if (!rootPath) rootPath = z.names.find((nm) => /\.(musicxml|xml)$/i.test(nm) && !nm.startsWith('META-INF')) || null;
    if (!rootPath) throw new ImportError('El .mxl no contiene ninguna partitura (falta META-INF/container.xml).');
    let data; try { data = await z.read(rootPath); } catch (e) { throw new ImportError('El .mxl está dañado: no se pudo descomprimir la partitura.'); }
    if (!data) throw new ImportError(`El .mxl indica «${rootPath}» pero ese archivo no está dentro.`);
    const r = readMusicXml(dec.decode(data), nombre, opts);
    r.report.importado.push(`Archivo comprimido .mxl: se leyó «${rootPath}» (el primer rootfile).`);
    return r;
  }
  function writeMxl(p, opts = {}) {
    const enc = new TextEncoder();
    const container = '<?xml version="1.0" encoding="UTF-8"?>\n<container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';
    return zipStore({ mimetype: enc.encode('application/vnd.recordare.musicxml'), 'META-INF/container.xml': enc.encode(container), 'score.musicxml': enc.encode(writeMusicXml(p, opts)) });
  }

  /* ====================== .soli-pieza ====================== */
  const NOTE_KEYS = ['id', 'tick', 'dur', 'tono', 'vel', 'deletreo', 'deletreoManual', 'voz', 'pentagrama', 'art', 'adorno'];
  const TRACK_KEYS = ['id', 'nombre', 'color', 'mute', 'solo', 'bloqueada', 'instrumento', 'canal', 'volumen', 'pan', 'transposicion', 'pentagramas', 'claves', 'dinamicas', 'notas', 'eventosCC', 'pitchBend', 'presion', 'cambiosPrograma'];
  const pick = (o, ks) => { const r = {}; for (const k of ks) if (o[k] !== undefined) r[k] = o[k]; return r; };
  function canonical(p) {
    return {
      formato: 'soli-pieza', version: 1, ppq: PPQ, seq: p.seq || 0,
      ...(p.soundfont ? { soundfont: p.soundfont } : {}),
      meta: pick(p.meta || {}, ['titulo', 'compositor', 'motivo', 'variante', 'notas', 'usadoEn']),
      mapaTempo: (p.mapaTempo || []).slice().sort(byTick).map((x) => pick(x, ['tick', 'bpm'])),
      mapaCompas: (p.mapaCompas || []).slice().sort(byTick).map((x) => pick(x, ['tick', 'num', 'den'])),
      mapaTonalidad: (p.mapaTonalidad || []).slice().sort(byTick).map((x) => pick(x, ['tick', 'fifths', 'modo'])),
      marcadores: (p.marcadores || []).slice().sort(byTick).map((x) => pick(x, ['tick', 'texto'])),
      pistas: (p.pistas || []).map((t) => { const c = pick(t, TRACK_KEYS); c.notas = (t.notas || []).slice().sort((a, b) => a.tick - b.tick || b.tono - a.tono || (a.id < b.id ? -1 : 1)).map((n) => pick(n, NOTE_KEYS)); ['eventosCC', 'pitchBend', 'presion', 'cambiosPrograma'].forEach((k) => { c[k] = (t[k] || []).slice().sort(byTick); }); return c; }),
    };
  }
  const saveSoliPieza = (p) => JSON.stringify(canonical(p), null, 1);
  function loadSoliPieza(text) {
    let o; try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new ImportError('El archivo .soli-pieza no es JSON válido.'); }
    if (!o || o.formato !== 'soli-pieza') throw new ImportError('No es un archivo .soli-pieza.');
    if (o.version > 1) throw new ImportError(`Este .soli-pieza es de una versión más nueva (${o.version}). Actualiza Soli.`);
    const base = newPiece(); const p = { ...base, ...canonical({ ...base, ...o }) };
    p.pistas = p.pistas.map((t) => ({ ...newTrack({ pistas: [], seq: 0 }, t.nombre), ...t }));
    return p;
  }
  const hash = (p) => { const c = canonical(p); delete c.seq; const s = JSON.stringify(c); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

  /** Importa cualquier archivo admitido. Devuelve {piece, report}. */
  async function importAny(name, buf, opts = {}) {
    const ext = (name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if ((opts.maxBytes || 20 * 1024 * 1024) < u8.length) throw new ImportError(`El archivo pesa ${(u8.length / 1048576).toFixed(1)} MB: el máximo es ${Math.round((opts.maxBytes || 20971520) / 1048576)} MB.`);
    if (ext === 'mid' || ext === 'midi' || ext === 'kar') return readMidi(u8, name, opts);
    if (ext === 'mxl') return readMxl(u8, name, opts);
    if (ext === 'musicxml' || ext === 'xml') return readMusicXml(new TextDecoder().decode(u8), name, opts);
    if (ext === 'soli-pieza' || ext === 'json') { const p = loadSoliPieza(new TextDecoder().decode(u8)); const rep = newReport(name); rep.importado.push('Formato propio .soli-pieza: sin pérdidas.'); return { piece: p, report: summarize(p, rep) }; }
    if (u8[0] === 0x4D && u8[1] === 0x54) return readMidi(u8, name, opts);
    if (u8[0] === 0x50 && u8[1] === 0x4B) return readMxl(u8, name, opts);
    throw new ImportError(`Formato no admitido: «${name}». Usa .mid, .midi, .musicxml, .xml, .mxl o .soli-pieza.`);
  }

  const API = {
    PPQ, VEL_DEFECTO, GM, GM_FAMILIAS, COLORES, ImportError,
    spell, enharmonic, pitchOf, nameES, toneName, keyAlters, keyName, fifthsShift,
    newPiece, newTrack, newId, trackById, sortNotes, endTick, tempoSegs, tickToSec, secToTick, bpmAt, sigAt, keyAt, bars, barAt, barLen, noteSpelling, trTotal,
    cmdNotes, cmdSet, cmdAddTrack, cmdRemoveTrack, cmdMoveTrack, composite, History,
    quantize, humanize, legato, staccato, transpose, invert, retrograde, scaleTime, resolveOverlaps, changeMode, rng,
    readMidi, writeMidi, parseXml, readMusicXml, writeMusicXml, readMxl, writeMxl, zipStore, unzip, decompose,
    canonical, saveSoliPieza, loadSoliPieza, hash, importAny, reportText, clone, drumDisplay,
  };
  root.SoliScore = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof self !== 'undefined' ? self : this);
