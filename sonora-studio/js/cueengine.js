'use strict';
/* =========================================================================
 * SOLI — Función: motor de cues para teatro
 *  Inspirado en Show Cue Systems. Cada cue tiene sub-cues: audio, control
 *  de otros cues (stop, fade, soltar bucle, hibernar, pánico), cambio de
 *  nivel, crossfade, ir a, invocar, envío a la consola (OSC/MIDI), acción
 *  de Soli y nota/memo. Todo se agenda sobre el reloj del audio: si la
 *  interfaz se congela, lo ya disparado y sus auto-start siguen a tiempo.
 *  Los archivos nunca se modifican: inicio, fin, bucle y nivel son
 *  parámetros del cue.
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, $, toast, ctx } = SN;
  const dbToGain = SN.dbToGain;
  const RAMP = 0.008; // anti-clic: todo «corte a 0 s» baja en 8 ms
  const LEAD = 0.004; // margen para agendar «ahora» en el reloj del audio
  const ZONES = [
    { id: 'frente', name: 'Frente', ch: '1-2', fold: [1, 1] },
    { id: 'sub', name: 'Sub', ch: '3', fold: [0.7, 0.7] },
    { id: 'lateral_izq', name: 'Lateral izq.', ch: '4', fold: [1, 0] },
    { id: 'lateral_der', name: 'Lateral der.', ch: '5', fold: [0, 1] },
    { id: 'atras', name: 'Atrás', ch: '6-7', fold: [0.7, 0.7] },
    { id: 'arriba', name: 'Arriba', ch: '8', fold: [0.7, 0.7] },
  ];
  const SUBT = {
    audio: 'Audio', sfr: 'Control de cues', level: 'Cambio de nivel', xfade: 'Crossfade', goto: 'Ir a cue',
    call: 'Invocar cue', send: 'Enviar a consola', action: 'Acción de Soli', note: 'Nota / memo',
  };
  const SFR = { stop: 'Stop (corte)', fade_out_stop: 'Fade-out y stop', release_loop: 'Soltar bucle', hibernate: 'Hibernar', fade_out_hibernate: 'Fade-out e hibernar', resume: 'Reanudar', panic: 'PÁNICO (silencio absoluto)' };
  const TGT = { cue: 'Cue(s) concreta(s)', prev: 'Cue anterior', allPrev: 'Todas las anteriores', all: 'Todo lo que suena', except: 'Todo excepto…', role: 'Por tipo de sonido' };
  const ACT = { manual: 'Manual (GO)', auto: 'Auto-start', hotkey: 'Tecla rápida', callable: 'Invocable', marker: 'Marcador de otra cue' };
  const POINT = { start: 'después del inicio', end: 'después del final', before_end: 'antes del final' };
  const STATES = {
    disabled: ['Deshabilitada', '⊘'], error: ['Error', '⚠'], skipped: ['Omitida', '↷'], completed: ['Terminada', '✓'], playing: ['Sonando', '▶'], fading: ['Fundiendo', '↘'],
    paused: ['En pausa', '⏸'], hibernating: ['Hibernando', '☾'], standby: ['En espera', '●'], scheduled: ['Agendada', '⏱'], ready: ['Lista', '○'],
  };
  const RESERVED = ['Space', 'Enter', 'S', 'Escape', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
  // tiempos y puntos de bucle en muestras exactas: sin interpolación (que apagaría los agudos)
  const snap = (t) => Math.round(t * ctx.sampleRate) / ctx.sampleRate;
  const num = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (s) => { if (!isFinite(s)) return '∞'; s = Math.max(0, s); const m = Math.floor(s / 60); return (m ? m + ':' + String(Math.floor(s % 60)).padStart(2, '0') : Math.floor(s % 60)) + '.' + Math.floor((s % 1) * 10) + (m ? '' : ' s'); };
  const clock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const P = () => S.production;
  // las cues de versiones anteriores se migran al primer uso (también si solo opera el celular o el AKAI)
  const cues = () => { const l = P()?.cues || []; if (l.length && (l[0]._v !== 2 || l[l.length - 1]._v !== 2)) migrate(); return l; };
  const can = (perm) => (SN.Hooks.can ? SN.Hooks.can(perm) : true);
  const byCode = (code) => cues().find((c) => c.code === code);

  /* =================== configuración del show =================== */
  function cfg() {
    const p = P(); if (!p) return null;
    const c = p.showCfg || (p.showCfg = {});
    c.mode ??= 'stereo'; c.channels ??= 8; c.fadeAll ??= 1; c.bank ??= 1; c.simulate ??= true; c.midiOut ??= '';
    c.master ??= { db: 0, mute: false, dim: false };
    c.zones ??= {}; ZONES.forEach((z) => { c.zones[z.id] ??= { ch: z.ch, db: 0, mute: false }; });
    c.cols ??= { scene: true, page: false, trig: true, act: true, zones: true, dur: true };
    c.locked ??= false;
    return c;
  }

  /* =================== modelo: migrar cues antiguas =================== */
  function zonesFromLoc(loc = '') {
    const l = loc.toLowerCase(), z = [];
    if (/frente|centro|front/.test(l)) z.push('frente');
    if (/sub/.test(l)) z.push('sub');
    if (/laterales|lateral(?! de)(?! izq)(?! der)/.test(l) && !/entrada|salida/.test(l)) z.push('lateral_izq', 'lateral_der');
    if (/entrada|izq/.test(l)) z.push('lateral_izq');
    if (/salida|der/.test(l)) z.push('lateral_der');
    if (/atr[aá]s|fondo/.test(l)) z.push('atras');
    if (/arriba/.test(l)) z.push('arriba');
    return [...new Set(z.length ? z : ['frente'])];
  }
  const isLiveExec = (c) => /^Vivo/i.test(c.exec || '') && !/respaldo/i.test(c.exec || '');
  function newAudioSub(o = {}) {
    return { type: 'audio', startAt: 0, endAt: 0, fadeIn: 0, fadeOut: 0, curve: 'lin', db: 0, loop: { on: false, start: 0, end: 0, count: 0 }, outs: [{ zone: 'frente', db: 0, pan: 0 }], lowDb: null, rel: 0, after: 'cue', env: '', backup: false, ...o };
  }
  function newSub(type) {
    switch (type) {
      case 'audio': return newAudioSub({ src: 'own' });
      case 'sfr': return { type, action: 'stop', target: { kind: 'prev', codes: [] }, fade: null, rel: 0 };
      case 'level': return { type, target: { kind: 'prev', codes: [] }, db: -10, pan: null, dur: 2, curve: 'lin', rel: 0 };
      case 'xfade': return { type, out: '', in: '', dur: 3, rel: 0 };
      case 'goto': return { type, cue: '', play: false, rel: 0 };
      case 'call': return { type, cue: '', args: ['', '', '', ''], rel: 0 };
      case 'send': return { type, proto: 'osc', msg: '', rel: 0 };
      case 'action': return { type, id: '', arg: null, rel: 0 };
      default: return { type: 'note', kind: 'memo', text: '' };
    }
  }
  function migrate() {
    const list = P()?.cues || [];
    list.forEach((c, i) => {
      if (c._v === 2) return;
      c.enabled ??= true; c.exclusive ??= false; c.confirm ??= false; c.page ??= ''; c.when ??= ''; c.opNotes ??= '';
      const prev = list[i - 1];
      c.act ??= prev && prev.auto === true ? { type: 'auto', ref: 'prev', point: 'start', delay: 0 } : { type: 'manual' };
      const subs = [];
      if (c.action === 'silence') subs.push({ type: 'sfr', action: 'panic', target: { kind: 'all', codes: [] }, fade: null, rel: 0 });
      else {
        if (c.stopAmb) subs.push({ type: 'sfr', action: 'fade_out_stop', target: { kind: 'role', role: 'amb', codes: [] }, fade: 2, rel: 0 });
        if (isLiveExec(c)) subs.push({ type: 'note', kind: 'memo', text: 'EN VIVO: ' + (c.effect || '') });
        subs.push(newAudioSub({ fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0, db: c.levelDb || 0, loop: { on: !!c.loop, start: 0, end: 0, count: 0 }, outs: zonesFromLoc(c.loc).map((zone) => ({ zone, db: 0, pan: 0 })), backup: isLiveExec(c) }));
      }
      if (c.osc?.trim()) subs.push({ type: 'send', proto: 'osc', msg: c.osc, rel: 0 });
      if (c.also) subs.push({ type: 'action', id: c.also, arg: c.alsoArg ?? null, rel: 0 });
      c.subs = c.subs || subs;
      c._v = 2;
    });
  }

  /* =================== salidas: zonas, máster, medidores =================== */
  const Z = {}; let fold = null, mon = null, disc = null, built = false;
  function chList(spec) { return String(spec || '').split(/[-,\s]+/).map((x) => parseInt(x, 10)).filter((x) => x >= 1); }
  function build() {
    if (built) return; built = true;
    fold = ctx.createChannelMerger(2); mon = ctx.createGain(); fold.connect(mon); // «mon»: salida estéreo permanente (monitor y grabación)
    ZONES.forEach((z) => {
      const n = { in: ctx.createGain(), fader: ctx.createGain(), master: ctx.createGain(), an: ctx.createAnalyser(), split: ctx.createChannelSplitter(2), mono: ctx.createGain(), links: [], peak: 0, rms: 0, hold: 0 };
      n.an.fftSize = 1024; n.buf = new Float32Array(n.an.fftSize);
      n.mono.channelCount = 1; n.mono.channelCountMode = 'explicit'; n.mono.gain.value = 0.5;
      n.in.connect(n.fader); n.fader.connect(n.master); n.master.connect(n.an); n.master.connect(n.split);
      n.split.connect(n.mono, 0); n.split.connect(n.mono, 1);
      Z[z.id] = n;
    });
    route();
  }
  /** Conecta cada zona a la salida: estéreo (todas las zonas mezcladas en 1‑2) o canales discretos. */
  function route() {
    if (!built) return;
    const c = cfg() || { mode: 'stereo', channels: 2, zones: {} };
    try { mon.disconnect(ctx.destination); } catch (e) { /* */ }
    if (disc) { try { disc.disconnect(); } catch (e) { /* */ } disc = null; }
    ZONES.forEach((z) => { const n = Z[z.id]; n.links.forEach((g) => { try { g.disconnect(); } catch (e) { /* */ } }); n.links = []; });
    const link = (n, fromMono, fromCh, dest, input, gain) => {
      const g = ctx.createGain(); g.gain.value = gain; n.links.push(g);
      if (fromMono) n.mono.connect(g); else n.split.connect(g, fromCh);
      g.connect(dest, 0, input);
    };
    // pliegue estéreo: siempre existe (monitor, grabación de prueba)
    ZONES.forEach((z) => {
      const n = Z[z.id], stereo = chList(c.zones[z.id]?.ch || z.ch).length >= 2;
      if (stereo) { link(n, false, 0, fold, 0, z.fold[0]); link(n, false, 1, fold, 1, z.fold[1]); }
      else { link(n, true, 0, fold, 0, z.fold[0]); link(n, true, 0, fold, 1, z.fold[1]); }
    });
    const max = ctx.destination.maxChannelCount || 2;
    if (c.mode === 'discrete' && max > 2) {
      const N = clamp(c.channels || 8, 2, max);
      try { ctx.destination.channelCount = N; ctx.destination.channelCountMode = 'explicit'; ctx.destination.channelInterpretation = 'discrete'; } catch (e) { /* */ }
      disc = ctx.createChannelMerger(N);
      ZONES.forEach((z) => {
        const n = Z[z.id], chs = chList(c.zones[z.id]?.ch || z.ch).filter((x) => x <= N);
        if (chs.length >= 2) { link(n, false, 0, disc, chs[0] - 1, 1); link(n, false, 1, disc, chs[1] - 1, 1); }
        else if (chs.length === 1) link(n, true, 0, disc, chs[0] - 1, 1);
      });
      disc.connect(ctx.destination);
    } else {
      try { if (ctx.destination.channelCount !== 2) { ctx.destination.channelCount = 2; ctx.destination.channelInterpretation = 'speakers'; } } catch (e) { /* */ }
      mon.connect(ctx.destination);
    }
    applyMix();
  }
  function applyMix() {
    if (!built) return;
    const c = cfg(); if (!c) return;
    const m = c.master, mg = m.mute ? 0 : dbToGain(m.db) * (m.dim ? dbToGain(-20) : 1), t = ctx.currentTime;
    ZONES.forEach((z) => {
      const n = Z[z.id], zc = c.zones[z.id];
      n.fader.gain.setTargetAtTime(zc.mute ? 0 : dbToGain(zc.db), t, 0.01);
      n.master.gain.setTargetAtTime(mg, t, 0.01);
    });
  }
  function meters() {
    let mp = 0, mr = 0;
    ZONES.forEach((z) => {
      const n = Z[z.id]; n.an.getFloatTimeDomainData(n.buf);
      let p = 0, s = 0; for (let i = 0; i < n.buf.length; i++) { const v = Math.abs(n.buf[i]); if (v > p) p = v; s += v * v; }
      n.peak = Math.max(p, n.peak * 0.9); n.rms = Math.sqrt(s / n.buf.length);
      if (p > 0.891) n.hold = performance.now();
      mp = Math.max(mp, n.peak); mr = Math.max(mr, n.rms);
    });
    return { peak: mp, rms: mr };
  }

  /* =================== motor =================== */
  const R = {
    inst: [], timers: [], st: {}, cursor: 0, sel: null, multi: new Set(), log: [], last: null, paused: null,
    showT0: null, scene: null, sceneT0: null, tab: 'cues', side: 'insp', q: '', arm: null, memo: null, dialog: false,
    warn: { focus: false, device: '', peakAt: 0, stopped: false }, held: new Map(), lastGo: 0, seq: 0,
  };
  /* T2-09: la cue «en espera» se guarda en el proyecto (showCfg.standby). Si la página se recarga o se cierra
   * en plena función, al volver queda en espera la misma cue y NO se dispara nada solo. */
  let cursorNow = 0;
  Object.defineProperty(R, 'cursor', {
    enumerable: true,
    get: () => cursorNow,
    set: (v) => { cursorNow = v; try { const c = cues()[v], g = cfg(); if (g && c && g.standby !== c.code) g.standby = c.code; } catch (e) { /* proyecto aún sin cargar */ } },
  });
  const st = (code) => R.st[code] || (R.st[code] = {});
  function log(code, text, how = '', err = false) {
    const d = new Date();
    R.log.unshift({ at: d.toLocaleTimeString(), iso: d.toISOString(), code: code || '—', text, how, err });
    if (R.log.length > 2000) R.log.length = 2000;
    if (err) R.dirtyLog = true;
  }
  function assetBuf(code, variant = 0) {
    const a = P()?.assets.find((x) => x.code === code); if (!a) return null;
    const v = a.variants?.[variant]; const id = v?.bufferId || a.bufferId;
    return id ? S.buffers[id] || null : null;
  }
  const baseName = (n) => String(n || '').replace(/\.[a-z0-9]{2,4}$/i, '').trim().toLowerCase();
  function fileBuf(name) {
    const b = baseName(name); if (!b) return null;
    const a = P()?.assets.find((x) => x.code.toLowerCase() === b);
    if (a) return assetBuf(a.code, 0);
    const pre = P()?.assets.find((x) => b.startsWith(x.code.toLowerCase()) && b.length === x.code.length + 1);
    if (pre) { const L = b.slice(-1).toUpperCase(), vi = (pre.variants || []).findIndex((v) => (v.label || '').trim().toUpperCase().startsWith(L)); const r = assetBuf(pre.code, Math.max(0, vi)); if (r) return r; }
    return Object.values(S.buffers).find((x) => baseName(x.name) === b) || null;
  }
  /** Audio de un sub-cue: el de la cue (por defecto), un sonido del plan, uno de la biblioteca o un archivo por nombre. */
  function subBuf(c, sub) {
    if (sub.bufferId && S.buffers[sub.bufferId]) return S.buffers[sub.bufferId];
    if (sub.asset) return assetBuf(sub.asset, sub.variant || 0);
    if (sub.file) {
      const b = fileBuf(sub.file);
      // T2-09: un audio enlazado por nombre queda fijado por su id: así se guarda con el proyecto y se descarga al recargar
      if (b?.id && !String(b.id).startsWith('lib:') && sub.bufferId !== b.id) sub.bufferId = b.id;
      return b;
    }
    if (sub.src === 'own') return null;
    return window.SonoraProduction?.cueBuffer?.(c) || null;
  }
  function plan(sub, b) {
    const dur = b.buffer.duration, sa = snap(clamp(num(sub.startAt), 0, Math.max(0, dur - 0.002)));
    const ea = num(sub.endAt) > sa ? Math.min(dur, snap(num(sub.endAt))) : dur;
    let lp = null;
    if (sub.loop?.on) {
      const s = snap(clamp(num(sub.loop.start), sa, ea)), e = num(sub.loop.end) > s ? Math.min(ea, snap(num(sub.loop.end))) : ea;
      if (e - s > 0.005) lp = { s, e, n: Math.max(0, Math.round(num(sub.loop.count))) };
    }
    return { sa, ea, lp };
  }
  const firstB = (pl) => pl.lp.e - pl.sa;
  const loopStopE = (pl, passes) => firstB(pl) + (passes - 1) * (pl.lp.e - pl.lp.s);
  function totalE(i) { const pl = i.pl; if (!pl.lp) return pl.ea - pl.sa; if (!i.passes) return Infinity; return loopStopE(pl, i.passes) + (pl.ea - pl.lp.e); }
  function stopSrc(s, t) { if (t < s._stop) { s._stop = t; try { s.stop(t); } catch (e) { /* */ } } }
  function mkSrc(i) { const s = ctx.createBufferSource(); s.buffer = i.buf.buffer; s._stop = Infinity; s.connect(i.fadeG); i.srcs.push(s); return s; }
  /** Agenda la reproducción de una instancia desde «e» segundos de su línea de tiempo. */
  function schedule(i, when, e) {
    when = snap(when); e = snap(e);
    const pl = i.pl; i.srcs = []; i.loopSrc = null;
    const total = totalE(i);
    if (!pl.lp) { const s = mkSrc(i), len = Math.max(0.001, total - e); s.start(when, pl.sa + e, len); s._stop = when + len; }
    else {
      const L = pl.lp.e - pl.lp.s, fb = firstB(pl), stopE = i.passes ? loopStopE(pl, i.passes) : Infinity;
      const tail = (at, into) => { const len = pl.ea - pl.lp.e - into; if (len > 0.001) { const s = mkSrc(i); s.start(at, pl.lp.e + into, len); s._stop = at + len; } };
      if (e < stopE) {
        const s = mkSrc(i); s.loop = true; s.loopStart = pl.lp.s; s.loopEnd = pl.lp.e;
        s.start(when, e < fb ? pl.sa + e : pl.lp.s + ((e - fb) % L));
        i.loopSrc = s;
        if (isFinite(stopE)) { stopSrc(s, when + stopE - e); tail(when + stopE - e, 0); }
      } else tail(when, e - stopE);
    }
    i.t0 = when - e; i.end = i.t0 + total; i.started = when;
  }
  function ramp(param, to, at, dur, curve, from) {
    if (dur <= 0.0005) { param.setValueAtTime(to, at); return; }
    if (curve !== 'log') { param.linearRampToValueAtTime(to, at + dur); return; }
    const n = Math.max(8, Math.min(64, Math.round(dur * 12))), f = Math.max(from ?? 1e-3, 1e-3), t = Math.max(to, 1e-3);
    for (let k = 1; k <= n; k++) { const x = k / n; param.linearRampToValueAtTime(k === n ? to : Math.exp(Math.log(f) + (Math.log(t) - Math.log(f)) * x), at + dur * x); }
  }
  /** Congela el parámetro en «at» y deja ahí un punto de partida explícito para la rampa siguiente. */
  function hold(param, at, value) {
    const v = at <= ctx.currentTime + 0.02 ? param.value : value;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at); else param.cancelScheduledValues(at);
    param.setValueAtTime(v, at);
  }
  function setLevel(i, to, at, dur, curve = 'lin') {
    const g = i.lvlG.gain; hold(g, at, i.lvl); ramp(g, to, at, dur, curve, i.lvl); i.lvl = to;
  }
  function fadeShape(i) {
    const g = i.fadeG.gain, sub = i.sub, fi = num(i.fadeIn ?? sub.fadeIn), fo = num(sub.fadeOut);
    g.cancelScheduledValues(0);
    if (fi > 0) { g.setValueAtTime(0, i.t0); ramp(g, 1, i.t0, fi, sub.curve, 0); } else g.setValueAtTime(1, Math.max(0, i.t0));
    if (fo > 0 && isFinite(i.end) && i.end - fo > i.t0 + fi) { g.setValueAtTime(1, i.end - fo); ramp(g, 0, i.end - fo, fo, sub.curve, 1); }
  }
  function envShape(i) {
    const pts = String(i.sub.env || '').split(/[,;\n]+/).map((x) => x.split(':').map(Number)).filter((p) => p.length === 2 && !isNaN(p[0]) && !isNaN(p[1])).sort((a, b) => a[0] - b[0]);
    if (!pts.length) return;
    const g = i.envG.gain; g.setValueAtTime(dbToGain(pts[0][1]), i.t0);
    pts.forEach(([t, db]) => g.linearRampToValueAtTime(dbToGain(db), i.t0 + t));
  }
  function setEnd(i, t) {
    i.end = t;
    if (isFinite(t)) { const w = i.waiters.splice(0); w.forEach((fn) => fn(t)); }
    if (i.F) checkF(i.F);
  }
  function cueEnd(F) { let e = F.minEnd; for (const i of F.insts) { if (!isFinite(i.end)) return Infinity; e = Math.max(e, i.end); } return e; }
  function checkF(F) { if (!F.waiters.length) return; const e = cueEnd(F); if (isFinite(e)) F.waiters.splice(0).forEach((fn) => fn(e)); }
  function later(at, fn) {
    const d = (at - ctx.currentTime) * 1000;
    if (d <= 8) { fn(); return; }
    const T = { at, fn }; T.id = setTimeout(() => { R.timers = R.timers.filter((x) => x !== T); fn(); }, d - 4); R.timers.push(T);
  }
  const pn = (v, params) => { if (typeof v === 'string' && v.trim().startsWith('$')) { const k = v.trim().slice(1); return num(params?.[k]); } return num(v); };

  /** Crea y agenda una instancia de audio. */
  function startAudio(c, sub, at, F, opts = {}) {
    const b = subBuf(c, sub);
    if (!b) { st(c.code).err = 'Archivo faltante' + (sub.file ? ': ' + sub.file : ''); log(c.code, st(c.code).err, F.how, true); return null; }
    build();
    const i = { id: ++R.seq, code: c.code, c, cue: c, sub, buf: b, F, srcs: [], waiters: [], outs: [], state: 'playing', pl: plan(sub, b), fadeIn: opts.fadeIn, params: F.params };
    i.passes = i.pl.lp ? (i.pl.lp.n || null) : null;
    i.fadeG = ctx.createGain(); i.envG = ctx.createGain(); i.duckG = ctx.createGain(); i.lvlG = ctx.createGain();
    i.fadeG.connect(i.envG); i.envG.connect(i.duckG); i.duckG.connect(i.lvlG);
    i.lvl = dbToGain(pn(sub.db, F.params) + num(opts.trimDb));
    i.lvlG.gain.value = i.lvl;
    if (R.dialog && sub.lowDb != null && sub.lowDb !== '') i.duckG.gain.value = dbToGain(num(sub.lowDb));
    (sub.outs?.length ? sub.outs : [{ zone: 'frente', db: 0, pan: 0 }]).forEach((o) => {
      const g = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = dbToGain(num(o.db)); p.pan.value = clamp(num(o.pan), -1, 1);
      i.lvlG.connect(g); g.connect(p); p.connect((Z[o.zone] || Z.frente).in); i.outs.push({ g, p, zone: o.zone });
    });
    schedule(i, at, 0); fadeShape(i); envShape(i);
    R.inst.push(i);
    return i;
  }
  /** Ejecuta las sub-cues de una cue a partir del instante «when» (reloj del audio). */
  function fireCue(c, when, how = 'GO', chain = null, opts = {}) {
    if (!c) return null;
    chain = chain || { seen: new Set(), depth: 0 };
    if (chain.seen.has(c.code) || chain.depth > 32) { log(c.code, 'Llamada circular bloqueada (la cue ya está en esta cadena)', how, true); toast(`${c.code}: llamada circular bloqueada`); return null; }
    if (!c.enabled) { log(c.code, 'Deshabilitada: no se dispara', how); return null; }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    build();
    const ch2 = { seen: new Set([...chain.seen, c.code]), depth: chain.depth + 1 };
    const F = { code: c.code, c, t0: when, insts: [], waiters: [], how, params: opts.params || null, minEnd: when };
    const s = st(c.code); s.err = null; s.skipped = false; s.done = false; s.firedAt = when;
    let prev = null;
    (c.subs || []).forEach((sub) => {
      if (sub.off) return;
      if (sub.type === 'audio' && sub.backup && !opts.backup) return;
      const rel = pn(sub.rel, F.params);
      const run = (at) => {
        F.minEnd = Math.max(F.minEnd, at);
        if (sub.type === 'audio') return startAudio(c, sub, at, F, opts);
        doSub(c, sub, at, F, ch2); return null;
      };
      if (sub.type === 'audio' && sub.after === 'prev' && prev) {
        // encadenado al audio anterior de la misma cue: si aquel se corta, este ya no entra
        const p0 = prev;
        if (isFinite(p0.end)) { const i = run(p0.end + rel); if (i) { F.insts.push(i); (p0.next ||= []).push(i); prev = i; } }
        else {
          const ph = { end: Infinity, waiters: [], ph: true }; F.insts.push(ph); (p0.next ||= []).push(ph);
          p0.waiters.push((end) => {
            if (p0.cut || ph.cut) { setEnd(ph, end); return; }
            const i = run(end + rel);
            if (i) { ph.real = i; i.next = ph.next; i.waiters.push((e) => setEnd(ph, e)); if (isFinite(i.end)) setEnd(ph, i.end); } else setEnd(ph, end);
          });
          prev = ph;
        }
      } else {
        const i = run(when + rel);
        if (sub.type === 'audio' && i) { F.insts.push(i); prev = i; }
      }
    });
    F.insts.forEach((i) => { i.F = F; });
    log(c.code, (c.effect || c.code) + (when > ctx.currentTime + 0.05 ? ` (en ${fmt(when - ctx.currentTime)})` : ''), how);
    // auto-start y marcadores que dependen de esta cue: se agendan ya, sobre el reloj del audio
    const list = cues(), idx = list.indexOf(c);
    list.forEach((d, j) => {
      const a = d.act; if (!a || !d.enabled || d === c) return;
      const ref = !a.ref || a.ref === 'prev' ? list[j - 1]?.code : a.ref;
      if (ref !== c.code) return;
      if (a.type === 'auto') {
        const dl = num(a.delay);
        if (a.point === 'start' || !a.point) fireCue(d, when + dl, 'auto', ch2);
        else {
          const go2 = (end) => { if (R.cancelGen === gen && !F.cut) fireCue(d, a.point === 'before_end' ? Math.max(when, end - dl) : end + dl, 'auto', ch2); };
          const gen = R.cancelGen;
          if (isFinite(cueEnd(F))) go2(cueEnd(F)); else F.waiters.push(go2);
        }
      } else if (a.type === 'marker') fireCue(d, when + num(a.marker), 'marcador', ch2);
    });
    if (idx >= 0) markScene(c);
    R.last = c.code;
    window.SonoraCollab?.broadcastCue?.(c.code);
    return F;
  }
  R.cancelGen = 0;
  function alive(at, exceptCode) { return R.inst.filter((i) => !i.dead && i.code !== exceptCode && i.t0 <= at + 1e-3 && (i.end > at || i.state === 'hib')); }
  function targets(c, t = {}, at) {
    const list = cues(), idx = list.indexOf(c), live = alive(at, c.code);
    const codes = new Set((t.codes || []).filter(Boolean));
    switch (t.kind) {
      case 'cue': return live.filter((i) => codes.has(i.code));
      case 'prev': { const p = list[idx - 1]?.code; return live.filter((i) => i.code === p); }
      case 'allPrev': { const s = new Set(list.slice(0, Math.max(0, idx)).map((x) => x.code)); return live.filter((i) => s.has(i.code)); }
      case 'except': return live.filter((i) => !codes.has(i.code));
      case 'role': return live.filter((i) => window.SonoraProduction?.cueRole?.(i.c) === t.role);
      default: return live;
    }
  }
  function doSub(c, sub, at, F, chain) {
    const now = ctx.currentTime; at = Math.max(at, now);
    switch (sub.type) {
      case 'sfr': {
        const tg = targets(c, sub.target || { kind: sub.action === 'panic' ? 'all' : 'prev' }, at), fo = sub.fade != null && sub.fade !== '' ? num(sub.fade) : null;
        tg.forEach((i) => {
          if (sub.action === 'panic' && i.F) i.F.cut = true; // tras un PÁNICO, sus auto-start ya no entran
          if (sub.action === 'stop' || sub.action === 'panic') stopInst(i, at, fo ?? 0);
          else if (sub.action === 'fade_out_stop') stopInst(i, at, fo ?? (num(i.sub.fadeOut) || 2), i.sub.curve);
          else if (sub.action === 'release_loop') release(i, at);
          else if (sub.action === 'hibernate') hibernate(i, at, fo ?? 0);
          else if (sub.action === 'fade_out_hibernate') hibernate(i, at, fo ?? (num(i.sub.fadeOut) || 2));
          else if (sub.action === 'resume') resumeInst(i, at);
        });
        if (sub.action === 'panic' && (!sub.target || sub.target.kind === 'all')) { later(at, () => { window.SonoraLauncher?.panic?.(); window.SonoraPads?.stopAllPads?.(0.01); }); }
        log(c.code, `${SFR[sub.action] || sub.action} → ${tg.length ? [...new Set(tg.map((i) => i.code))].join(', ') : 'nada sonando'}`, F.how);
        break;
      }
      case 'level': {
        const tg = targets(c, sub.target || { kind: 'prev' }, at);
        tg.forEach((i) => {
          setLevel(i, dbToGain(pn(sub.db, F.params)), at, num(sub.dur), sub.curve);
          if (sub.pan !== null && sub.pan !== '' && sub.pan != null) i.outs.forEach((o) => { o.p.pan.setValueAtTime(o.p.pan.value, at); o.p.pan.linearRampToValueAtTime(clamp(num(sub.pan), -1, 1), at + Math.max(0.01, num(sub.dur))); });
        });
        log(c.code, `Nivel ${num(sub.db)} dB en ${num(sub.dur)} s → ${tg.length ? [...new Set(tg.map((i) => i.code))].join(', ') : 'nada sonando'}`, F.how);
        break;
      }
      case 'xfade': {
        const d = Math.max(0.05, num(sub.dur));
        alive(at, c.code).filter((i) => i.code === sub.out).forEach((i) => stopInst(i, at, d, 'lin'));
        const inc = byCode(sub.in); if (inc) fireCue(inc, at, 'crossfade', chain, { fadeIn: d });
        break;
      }
      case 'goto': later(at, () => { const k = cues().findIndex((x) => x.code === sub.cue); if (k < 0) return log(c.code, 'Ir a: no existe ' + sub.cue, F.how, true); R.cursor = k; log(c.code, 'Ir a ' + sub.cue, F.how); if (sub.play) fireCue(cues()[k], ctx.currentTime + LEAD, 'ir a', chain); refresh(); }); break;
      case 'call': {
        const t = byCode(sub.cue);
        if (!t) { log(c.code, 'Invocar: no existe ' + sub.cue, F.how, true); break; }
        const names = (t.act?.params || []).map((p) => p.name), params = {};
        names.forEach((n, k) => { params[n] = sub.args?.[k] !== '' && sub.args?.[k] != null ? sub.args[k] : t.act.params[k].def; });
        fireCue(t, at, 'invocada', chain, { params });
        break;
      }
      case 'send': later(at, () => sendOut(sub, c.code, F.params)); break;
      case 'action': later(at, () => { if (sub.id && window.SonoraActions) { SonoraActions.run(sub.id, sub.arg); log(c.code, 'Acción: ' + (SonoraActions.actions.get(sub.id)?.name || sub.id), F.how); } }); break;
      case 'note': later(at, () => { if (sub.kind === 'memo' && sub.text) { R.memo = { code: c.code, text: sub.text, until: Date.now() + 10000 }; } }); break;
      default: break;
    }
  }
  function stopInst(i, at = ctx.currentTime, fade = 0, curve = 'lin') {
    if (i.ph) { i.cut = true; if (i.real) stopInst(i.real, at, fade, curve); return; }
    if (i.dead) return;
    at = Math.max(at, ctx.currentTime);
    i.cut = true; (i.next || []).forEach((n) => { if (n.ph || n.t0 > at) stopInst(n, at, 0); });
    if (i.state === 'hib') { killInst(i); setEnd(i, at); return; }
    if (i.t0 >= at - 1e-4 && i.started >= at - 1e-4) { i.srcs.forEach((s) => stopSrc(s, 0)); i.cancelled = true; setEnd(i, at); return; }
    const d = Math.max(fade, RAMP);
    setLevel(i, 0, at, d, fade > RAMP ? curve : 'lin');
    const stopT = at + d + 0.003;
    i.srcs.forEach((s) => stopSrc(s, stopT));
    i.state = fade > RAMP ? 'fading' : 'stopping'; i.fadeAt = at;
    if (stopT < i.end) setEnd(i, stopT);
  }
  function release(i, at = ctx.currentTime) {
    if (i.dead || !i.pl.lp || i.passes || !i.loopSrc) return;
    const pl = i.pl, L = pl.lp.e - pl.lp.s, fb = firstB(pl), e = Math.max(at, ctx.currentTime) - i.t0 + 0.03;
    i.passes = e < fb ? 1 : Math.floor((e - fb) / L) + 2;
    const stopAt = i.t0 + loopStopE(pl, i.passes);
    stopSrc(i.loopSrc, stopAt);
    const len = pl.ea - pl.lp.e; if (len > 0.001) { const s = mkSrc(i); s.start(stopAt, pl.lp.e, len); s._stop = stopAt + len; }
    setEnd(i, i.t0 + totalE(i));
    const fo = num(i.sub.fadeOut), g = i.fadeG.gain;
    if (fo > 0) { hold(g, i.end - fo, 1); ramp(g, 0, i.end - fo, fo, i.sub.curve, 1); }
    log(i.code, 'Bucle soltado: sigue hasta el final', '');
  }
  function hibernate(i, at = ctx.currentTime, fade = 0) {
    if (i.dead || i.state === 'hib' || i.ph) return;
    at = Math.max(at, ctx.currentTime);
    const d = Math.max(fade, RAMP);
    i.lvlBefore = i.lvl;
    setLevel(i, 0, at, d, fade > RAMP ? i.sub.curve : 'lin');
    i.srcs.forEach((s) => stopSrc(s, at + d + 0.003));
    i.hibE = Math.max(0, at + d - i.t0); i.state = 'hib'; i.end = Infinity;
  }
  function resumeInst(i, at = ctx.currentTime) {
    if (i.dead || i.state !== 'hib') return;
    at = Math.max(at, ctx.currentTime + LEAD);
    schedule(i, at, i.hibE || 0);
    i.fadeG.gain.cancelScheduledValues(0); i.fadeG.gain.setValueAtTime(1, at);
    const fo = num(i.sub.fadeOut); if (fo > 0 && isFinite(i.end)) { i.fadeG.gain.setValueAtTime(1, i.end - fo); ramp(i.fadeG.gain, 0, i.end - fo, fo, i.sub.curve, 1); }
    const to = i.lvlBefore ?? dbToGain(num(i.sub.db)); i.lvl = 0; setLevel(i, to, at, 0.05);
    i.state = 'playing';
    setEnd(i, i.end);
  }
  function killInst(i) {
    i.dead = true; i.srcs.forEach((s) => stopSrc(s, 0));
    setTimeout(() => { [i.fadeG, i.envG, i.duckG, i.lvlG, ...i.outs.flatMap((o) => [o.g, o.p])].forEach((n) => { try { n.disconnect(); } catch (e) { /* */ } }); }, 50);
  }
  // limpieza: instancias terminadas
  function sweep() {
    const now = ctx.currentTime;
    R.inst = R.inst.filter((i) => {
      if (i.dead) return false;
      if (i.state !== 'hib' && i.end < now - 0.25) {
        killInst(i);
        if (!R.inst.some((x) => x !== i && !x.dead && x.code === i.code && (x.end >= now - 0.25 || x.state === 'hib'))) {
          const a = i.c.act?.type; if (a !== 'hotkey' && a !== 'callable' && !i.cancelled) st(i.code).done = true;
        }
        return false;
      }
      return true;
    });
  }

  /* --- envío a la consola (OSC por el servidor) y MIDI (Web MIDI) --- */
  let midiAcc = null;
  async function midiAccess() { if (!midiAcc && navigator.requestMIDIAccess) { try { midiAcc = await navigator.requestMIDIAccess(); } catch (e) { midiAcc = null; } } return midiAcc; }
  async function sendOut(sub, code, params) {
    let msg = String(sub.msg || ''); if (params) msg = msg.replace(/\$(\w+)/g, (m, k) => params[k] ?? m);
    const lines = msg.split('\n').map((x) => x.trim()).filter(Boolean); if (!lines.length) return;
    if (cfg().simulate) { log(code, `Consola (simulada) ${sub.proto.toUpperCase()}: ${lines.join(' | ')}`); return; }
    if (sub.proto === 'midi') {
      const acc = await midiAccess(), out = acc && ([...acc.outputs.values()].find((o) => o.id === cfg().midiOut || o.name === cfg().midiOut) || [...acc.outputs.values()][0]);
      if (!out) return log(code, 'MIDI: no hay salida conectada', '', true);
      lines.forEach((l) => { const [t, ch, a, b] = l.split(/\s+/); const c = clamp(num(ch, 1), 1, 16) - 1;
        if (/^note(on)?$/i.test(t)) out.send([0x90 | c, num(a) & 127, num(b, 100) & 127]);
        else if (/^noteoff$/i.test(t)) out.send([0x80 | c, num(a) & 127, 0]);
        else if (/^cc$/i.test(t)) out.send([0xb0 | c, num(a) & 127, num(b) & 127]);
        else if (/^pc$/i.test(t)) out.send([0xc0 | c, num(a) & 127]); });
      return log(code, `MIDI → ${out.name}: ${lines.join(' | ')}`);
    }
    const C = window.SonoraCollab; if (!C?.online?.()) return log(code, 'Consola: abre Soli con su servidor para enviar OSC', '', true);
    try { const r = await C.api('/api/console/send', { method: 'POST', body: JSON.stringify({ lines: lines.join('\n') }) }); log(code, `Consola OSC: ${r.sent} mensaje(s) enviados`); }
    catch (e) { log(code, 'Consola: ' + e.message, '', true); }
  }

  /* =================== operación =================== */
  const isManual = (c) => c.enabled !== false && (!c.act || c.act.type === 'manual');
  function nextManual(from) { const l = cues(); for (let k = Math.max(0, from); k < l.length; k++) if (isManual(l[k])) return k; return l.length; }
  function exclusivePlaying() { const now = ctx.currentTime; return R.inst.find((i) => !i.dead && i.c.exclusive && i.t0 <= now && i.end > now); }
  function markScene(c) {
    const now = Date.now(); if (!R.showT0) R.showT0 = now;
    if (c.scene && c.scene !== R.scene) { R.scene = c.scene; R.sceneT0 = now; }
  }
  function fire(c, how = 'manual', opts) { if (!c) return; R.arm = null; return fireCue(c, snap(ctx.currentTime + LEAD), how, null, opts); }
  function go(e = {}) {
    if (!can('show') && !can('production')) return toast('No tienes permiso para operar la función');
    const t = performance.now(); if (t - R.lastGo < 180) return; R.lastGo = t;
    const list = cues(); const c = list[R.cursor]; if (!c) return;
    const ex = exclusivePlaying();
    if (ex && !e.force) { toast(`${ex.code} es exclusiva: GO bloqueado (Ctrl+Espacio para forzar)`); log(c.code, `GO bloqueado: ${ex.code} es exclusiva`, 'GO'); return refresh(); }
    if (c.confirm && R.arm !== c.code) { R.arm = c.code; toast(`${c.code} pide confirmación: GO otra vez`); setTimeout(() => { if (R.arm === c.code) { R.arm = null; refresh(); } }, 3000); return refresh(); }
    fire(c, 'GO');
    R.cursor = nextManual(R.cursor + 1);
    refresh(true);
  }
  function goSelected() { const c = R.sel && byCode(R.sel); if (c) { fire(c, 'Go selected'); refresh(); } }
  function skip() {
    const list = cues(), c = list[R.cursor]; if (!c) return;
    st(c.code).skipped = true; log(c.code, 'Omitida', 'Skip');
    R.cursor = nextManual(R.cursor + 1); refresh(true);
  }
  function repeatLast() { const c = R.last && byCode(R.last); if (c) fire(c, 'Repetir'); }
  function cancelPending() { R.cancelGen++; R.timers.forEach((T) => clearTimeout(T.id)); R.timers = []; }
  function stopAll(how = 'Stop All') {
    cancelPending();
    const now = ctx.currentTime;
    R.inst.forEach((i) => { if (i.state === 'hib') { killInst(i); return; } stopInst(i, now, 0); });
    R.paused = null;
    window.SonoraLauncher?.panic?.(); window.SonoraPads?.stopAllPads?.(0.01);
    log('—', 'STOP ALL: todo detenido', how); refresh();
  }
  function fadeAll(secs) {
    const d = secs ?? num(cfg()?.fadeAll, 1);
    cancelPending();
    const now = ctx.currentTime;
    R.inst.forEach((i) => { if (i.state === 'hib') { killInst(i); return; } stopInst(i, now, d); });
    window.SonoraLauncher?.stopAll?.(d);
    log('—', `FADE ALL en ${d} s`, 'Fade All'); refresh();
  }
  function pauseAll() {
    if (R.paused) return resumeAll();
    const now = ctx.currentTime, list = [];
    R.inst.forEach((i) => {
      if (i.dead || i.ph) return;
      if (i.state === 'hib') return;
      if (i.t0 > now) { i.srcs.forEach((s) => stopSrc(s, 0)); list.push({ i, pend: i.t0 - now }); i.state = 'paused'; i.end = Infinity; return; }
      if (i.end <= now) return;
      hibernate(i, now, 0); i.state = 'paused'; list.push({ i });
    });
    const timers = R.timers.map((T) => ({ fn: T.fn, d: T.at - now })); R.timers.forEach((T) => clearTimeout(T.id)); R.timers = [];
    R.paused = { list, timers }; log('—', 'PAUSA de todo', 'Pause All'); refresh();
  }
  function resumeAll() {
    const p = R.paused; if (!p) return; R.paused = null;
    const now = ctx.currentTime + LEAD;
    p.list.forEach(({ i, pend }) => {
      if (i.dead) return;
      if (pend != null) { i.state = 'playing'; schedule(i, now + pend, 0); fadeShape(i); setEnd(i, i.end); }
      else { i.state = 'hib'; resumeInst(i, now); }
    });
    p.timers.forEach((T) => later(now + Math.max(0, T.d), T.fn));
    log('—', 'Reanudar todo', 'Pause All'); refresh();
  }
  function setDialog(on) {
    R.dialog = on; const now = ctx.currentTime;
    R.inst.forEach((i) => { if (i.dead || i.sub.lowDb == null || i.sub.lowDb === '') return; const g = i.duckG.gain; hold(g, now, g.value); g.linearRampToValueAtTime(on ? dbToGain(num(i.sub.lowDb)) : 1, now + 0.5); });
    log('—', on ? 'Bajo diálogo: activado' : 'Bajo diálogo: desactivado'); refresh();
  }
  function setMaster(fn) { const c = cfg(); fn(c.master); c.master.db = clamp(c.master.db, -60, 12); applyMix(); refreshMaster(); }

  /* --- teclas rápidas --- */
  function keyName(e) {
    let k = e.code === 'Space' ? 'Space' : /^F\d{1,2}$/.test(e.key) ? e.key : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key;
    if (e.shiftKey && k !== 'Shift') k = 'Shift+' + k; if (e.altKey && k !== 'Alt') k = 'Alt+' + k;
    return k;
  }
  const hotkeyCues = () => cues().filter((c) => c.act?.type === 'hotkey' && c.act.key && c.enabled && (+c.act.bank || 1) === (+cfg().bank || 1));
  function conflicts() {
    const out = [], seen = new Map();
    cues().filter((c) => c.act?.type === 'hotkey' && c.act.key).forEach((c) => {
      const k = `${+c.act.bank || 1}:${c.act.key}`;
      if (RESERVED.includes(c.act.key)) out.push(`${c.code}: «${c.act.key}» es un atajo de la función`);
      if (seen.has(k)) out.push(`${c.code} y ${seen.get(k)} usan «${c.act.key}» en el banco ${+c.act.bank || 1}`); else seen.set(k, c.code);
    });
    return out;
  }
  function hotkeyDown(c) {
    const m = c.act.mode || 'trigger', playing = R.inst.some((i) => !i.dead && i.code === c.code && i.end > ctx.currentTime);
    if (m === 'toggle' && playing) { stopCue(c, num(c.subs?.find((s) => s.type === 'audio')?.fadeOut)); log(c.code, 'Tecla: detener', 'tecla'); }
    else fire(c, 'tecla', { trimDb: num(c.qhDb) });
    refresh();
  }
  function stopCue(c, fade = 0) { const now = ctx.currentTime; R.inst.filter((i) => !i.dead && i.code === c.code).forEach((i) => stopInst(i, now, fade)); }

  /* =================== importar el guion técnico (JSON / CSV) =================== */
  function pointOf(v = '') { v = String(v).toLowerCase(); return /antes|before/.test(v) ? 'before_end' : /final|end|fin/.test(v) ? 'end' : 'start'; }
  function actFrom(a) {
    if (!a) return { type: 'manual' };
    if (typeof a === 'string') a = { tipo: a };
    const t = String(a.tipo || a.type || 'manual').toLowerCase();
    if (/auto/.test(t)) return { type: 'auto', ref: a.cue || a.referencia || a.ref || a.controlador || 'prev', point: pointOf(a.punto || a.point || a.cuando), delay: num(a.retardo_s ?? a.retardo ?? a.delay ?? a.segundos) };
    if (/hotkey|tecla/.test(t)) return { type: 'hotkey', key: String(a.tecla || a.key || '').replace(/^Key/, ''), mode: /toggle/.test(t) ? 'toggle' : /note/.test(t) ? 'note' : (a.modo || 'trigger'), bank: num(a.banco ?? a.bank, 1) };
    if (/call|invoc/.test(t)) return { type: 'callable', params: (a.parametros || a.params || []).slice(0, 4).map((p) => (typeof p === 'string' ? { name: p, def: '' } : { name: p.nombre || p.name, def: p.defecto ?? p.def ?? '' })) };
    if (/marker|marcador/.test(t)) return { type: 'marker', ref: a.cue || a.referencia || 'prev', marker: num(a.tiempo_s ?? a.marca ?? a.time) };
    return { type: 'manual' };
  }
  function targetFrom(o) {
    if (o == null) return { kind: 'prev', codes: [] };
    if (Array.isArray(o)) return { kind: 'cue', codes: o.map(String) };
    if (typeof o === 'object') { if (o.excepto || o.except) return { kind: 'except', codes: [].concat(o.excepto || o.except).map(String) }; return targetFrom(o.cue || o.cues || o.tipo); }
    const s = String(o).trim(), l = s.toLowerCase();
    if (/^(cue_)?anterior$|^prev/.test(l)) return { kind: 'prev', codes: [] };
    if (/todos?_?(los_)?anteriores|all_?prev/.test(l)) return { kind: 'allPrev', codes: [] };
    if (/^todo|^all|suena/.test(l)) return { kind: 'all', codes: [] };
    return { kind: 'cue', codes: s.split(/[,\s]+/).filter(Boolean) };
  }
  function subFrom(x) {
    const t = String(x.tipo || x.type || (x.archivo || x.file ? 'audio' : 'note')).toLowerCase();
    const rel = x.inicio_relativo ?? x.inicio_relativo_s ?? x.rel ?? 0;
    const after = /anterior|after_end|tras|despues/.test(String(x.inicio || x.tras || x.after || (typeof rel === 'object' ? rel.tras || rel.punto : '') || '')) ? 'prev' : 'cue';
    const relS = typeof rel === 'object' ? num(rel.s ?? rel.segundos ?? rel.retardo_s) : num(rel);
    if (t === 'audio') {
      const lp = x.loop || x.bucle;
      const outs = (x.salidas || x.outputs || []).map((o) => ({ zone: String(o.zona || o.zone || 'frente').toLowerCase().replace(/\s+/g, '_'), db: num(o.nivel_db ?? o.db), pan: num(o.pan) }));
      return newAudioSub({ file: x.archivo || x.file || '', startAt: num(x.start_at ?? x.inicio_s), endAt: num(x.end_at ?? x.fin_s), fadeIn: num(x.fade_in_s ?? x.fade_in), fadeOut: num(x.fade_out_s ?? x.fade_out), curve: /log/i.test(x.curva || x.curve || '') ? 'log' : 'lin', db: num(x.nivel_db ?? x.db),
        loop: lp ? { on: true, start: num(lp.inicio ?? lp.start), end: num(lp.fin ?? lp.end), count: lp.infinito || lp.infinite ? 0 : num(lp.repeticiones ?? lp.count) } : { on: false, start: 0, end: 0, count: 0 },
        outs: outs.length ? outs : zonesFromLoc(x.zona || x.ubicacion || 'frente').map((zone) => ({ zone, db: 0, pan: 0 })), lowDb: x.nivel_bajo_dialogo_db ?? null, rel: relS, after, src: 'own' });
    }
    if (/cross/.test(t)) return { type: 'xfade', out: String(x.saliente || x.out || ''), in: String(x.entrante || x.in || ''), dur: num(x.duracion_s ?? x.dur, 3), rel: relS };
    if (t === 'sfr' || /stop|fade|panic|release|hibern/.test(t)) { const a = String(x.accion || x.action || t).toLowerCase(); return { type: 'sfr', action: SFR[a] ? a : /panic/.test(a) ? 'panic' : /fade.*hib/.test(a) ? 'fade_out_hibernate' : /hib/.test(a) ? 'hibernate' : /release|soltar/.test(a) ? 'release_loop' : /fade/.test(a) ? 'fade_out_stop' : 'stop', target: a === 'panic' && x.objetivo == null ? { kind: 'all', codes: [] } : targetFrom(x.objetivo ?? x.target), fade: x.tiempo_fade_override_s ?? x.fade_s ?? null, rel: relS }; }
    if (/level/.test(t)) return { type: 'level', target: targetFrom(x.objetivo ?? x.target), db: num(x.nivel_db ?? x.db), pan: x.pan ?? null, dur: num(x.duracion_s ?? x.dur), curve: /log/i.test(x.curva || '') ? 'log' : 'lin', rel: relS };
    if (/go_?to|ir/.test(t)) return { type: 'goto', cue: String(x.destino || x.cue || ''), play: !!(x.reproducir ?? x.play), rel: relS };
    if (/call/.test(t)) return { type: 'call', cue: String(x.cue || x.destino || ''), args: [...(x.parametros || x.args || []), '', '', '', ''].slice(0, 4).map(String), rel: relS };
    if (/control|send|osc|midi/.test(t)) { const proto = /midi/i.test(x.protocolo || x.proto || t) ? 'midi' : 'osc'; const ps = x.parametros || x.params; return { type: 'send', proto, msg: [x.mensaje || x.message || '', ...(Array.isArray(ps) ? ps : [])].join(' ').trim(), rel: relS }; }
    return { type: 'note', kind: /memo/.test(t) ? 'memo' : 'note', text: String(x.texto || x.text || x.descripcion || '') };
  }
  function cueFrom(x, k) {
    const g = (...ks) => { for (const n of ks) if (x[n] != null && x[n] !== '') return x[n]; return undefined; };
    const code = String(g('id', 'codigo', 'code', 'cue') || `Q${k + 1}`);
    let subs = (g('subcues', 'sub_cues', 'subs') || []).map(subFrom);
    if (!subs.length && (x.archivo || x.file)) subs = [subFrom(x)];
    const exec = String(g('ejecucion', 'exec') || 'pista').toLowerCase();
    const c = { id: code, code, effect: String(g('descripcion', 'description', 'efecto') || ''), scene: String(g('escena', 'scene') || ''), page: String(g('pagina', 'page') || ''), trigger: String(g('disparo', 'trigger') || ''), when: String(g('cuando_requerido') || ''),
      enabled: g('habilitado', 'enabled') !== false, exclusive: !!g('exclusivo', 'exclusive'), confirm: !!g('confirmar', 'confirm'), exec: exec === 'vivo' ? 'Vivo' : exec === 'mixto' ? 'Mixto' : 'Pista', act: actFrom(g('activacion', 'activation')), subs, opNotes: String(g('notas_operador', 'notes') || ''),
      bank: '', loc: '', recipe: null, action: 'play', asset: null, bufferId: null, levelDb: 0, fadeIn: 0, fadeOut: 0, loop: false, auto: false, notes: '', status: 'pendiente', owner: '', _v: 2 };
    if (c.exec === 'Vivo' && !subs.some((s) => s.type === 'note')) subs.unshift({ type: 'note', kind: 'memo', text: 'EN VIVO: ' + c.effect });
    return c;
  }
  function parseCsv(text) {
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let k = 0; k < text.length; k++) {
      const ch = text[k];
      if (q) { if (ch === '"' && text[k + 1] === '"') { cur += '"'; k++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[k + 1] === '\n') k++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
    return rows.filter((r) => r.some((v) => v.trim())).map((r) => {
      const o = Object.fromEntries(head.map((h, k) => [h, (r[k] || '').trim()]));
      if (o.activacion && /auto/i.test(o.activacion)) o.activacion = { tipo: 'auto_start', punto: o.punto || o.activacion, retardo_s: o.retardo_s, cue: o.referencia || 'prev' };
      if (o.loop && /^(1|si|sí|true|x)$/i.test(o.loop)) o.loop = { infinito: true };
      else delete o.loop;
      return o;
    });
  }
  function importShow(data, mode = 'merge') {
    const arr = Array.isArray(data) ? data : data.cues || data.cue_list || data.lista_cues || data.show?.cues || data.escena?.cues || [];
    if (!arr.length) throw new Error('No encontré cues en el archivo');
    const list = arr.map(cueFrom);
    SN.commit();
    const p = P();
    if (mode === 'replace') p.cues = list;
    else list.forEach((c) => { const k = p.cues.findIndex((x) => x.code === c.code); if (k >= 0) { const old = p.cues[k]; c.asset = old.asset; c.bufferId = old.bufferId; c.status = old.status; c.owner = old.owner; c.recipe = old.recipe; p.cues[k] = c; } else p.cues.push(c); });
    if (data.zonas && typeof data.zonas === 'object') Object.entries(data.zonas).forEach(([z, ch]) => { if (cfg().zones[z]) cfg().zones[z].ch = String(Array.isArray(ch) ? ch.join('-') : ch); });
    R.cursor = nextManual(0); R.chk = null; route();
    const missing = check().missing.length; // check() también fija el id de cada audio encontrado por nombre
    toast(`✓ Importadas ${list.length} cues${missing ? ` · ${missing} con archivo faltante` : ''}`);
    log('—', `Importadas ${list.length} cues`);
    render();
    return list.length;
  }
  function pickImport() {
    const inp = el('input', { type: 'file', accept: '.json,.csv,application/json,text/csv' });
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try { const txt = await f.text(); const data = /\.csv$/i.test(f.name) ? parseCsv(txt) : JSON.parse(txt); const mode = cues().length && confirm('¿Reemplazar la lista actual?\nAceptar: reemplazar · Cancelar: añadir/actualizar por código') ? 'replace' : 'merge'; importShow(data, mode); }
      catch (e) { toast('No se pudo importar: ' + e.message); }
    };
    inp.click();
  }

  /* =================== comprobaciones y avisos =================== */
  function check() {
    const missing = [], problems = [];
    cues().forEach((c) => (c.subs || []).forEach((s, k) => {
      if (s.type !== 'audio' || s.off || s.backup) return;
      if (!subBuf(c, s)) missing.push({ code: c.code, k, file: s.file || (s.src === 'own' ? 'sin audio elegido' : 'sin audio vinculado') });
    }));
    const codes = new Set(cues().map((c) => c.code));
    cues().forEach((c) => (c.subs || []).forEach((s) => {
      const refs = [...(s.target?.kind === 'cue' || s.target?.kind === 'except' ? s.target.codes : []), s.out, s.in, s.type === 'goto' || s.type === 'call' ? s.cue : null].filter(Boolean);
      refs.forEach((r) => { if (!codes.has(r)) problems.push(`${c.code}: apunta a «${r}», que no existe`); });
      if (s.type === 'call' && s.cue && byCode(s.cue)?.act?.type !== 'callable') problems.push(`${c.code}: ${s.cue} no es invocable`);
    }));
    cues().forEach((c) => { if (c.act?.type === 'auto' && c.act.ref && c.act.ref !== 'prev' && !codes.has(c.act.ref)) problems.push(`${c.code}: su auto-start depende de «${c.act.ref}», que no existe`); });
    return { missing, problems, keys: conflicts() };
  }

  /* =================== interfaz =================== */
  const V = { rows: new Map(), act: null, timers: null, warn: null, sb: null, meters: null, root: null };
  function stateOf(c, k) {
    if (!c.enabled) return 'disabled';
    const now = ctx.currentTime, mine = R.inst.filter((i) => !i.dead && i.code === c.code);
    if (mine.some((i) => i.state === 'paused')) return 'paused';
    if (mine.some((i) => i.state === 'hib')) return 'hibernating';
    const on = mine.filter((i) => i.t0 <= now && i.end > now);
    if (on.some((i) => i.state === 'fading')) return 'fading';
    if (on.length) return 'playing';
    if (mine.some((i) => i.t0 > now)) return 'scheduled';
    const s = R.st[c.code] || {};
    if (s.err) return 'error';
    if (s.skipped) return 'skipped';
    if (k === R.cursor) return 'standby';
    if (s.done) return 'completed';
    return 'ready';
  }
  function actBadge(c) {
    const a = c.act || { type: 'manual' };
    if (a.type === 'auto') return `AUTO ${a.point === 'end' ? 'tras fin' : a.point === 'before_end' ? 'antes fin' : 'tras inicio'}${num(a.delay) ? ' +' + num(a.delay) + 's' : ''}${a.ref && a.ref !== 'prev' ? ' de ' + a.ref : ''}`;
    if (a.type === 'hotkey') return `TECLA ${a.key || '?'} · B${+a.bank || 1}`;
    if (a.type === 'callable') return 'INVOCABLE';
    if (a.type === 'marker') return `MARCA ${a.ref && a.ref !== 'prev' ? a.ref : '↑'} @${num(a.marker)}s`;
    return 'GO';
  }
  function cueDur(c) {
    let d = 0;
    for (const s of c.subs || []) {
      if (s.type !== 'audio' || s.off || s.backup) continue;
      const b = subBuf(c, s); if (!b) continue;
      const pl = plan(s, b); if (pl.lp && !pl.lp.n) return Infinity;
      const len = pl.lp ? firstB(pl) + (pl.lp.n - 1) * (pl.lp.e - pl.lp.s) + (pl.ea - pl.lp.e) : pl.ea - pl.sa;
      d = Math.max(d, num(s.rel) + len);
    }
    return d;
  }
  const zonesOf = (c) => [...new Set((c.subs || []).filter((s) => s.type === 'audio').flatMap((s) => (s.outs || []).map((o) => ZONES.find((z) => z.id === o.zone)?.name || o.zone)))].join(', ');
  const locked = () => !!cfg()?.locked;
  const editable = () => !locked() && can('production');

  function render() {
    const box = $('#view-show'); if (!box) return;
    box.innerHTML = '';
    if (!P()) { box.append(el('div', { class: 'empty-state' }, el('h2', {}, 'Sin proyecto'), el('p', {}, 'Abre o crea un proyecto para preparar la función.'))); return; }
    migrate(); cfg(); build(); R.chk = null;
    const tabs = el('div', { class: 'cx-tabs' },
      el('button', { class: 'cx-tab' + (R.tab === 'cues' ? ' on' : ''), onclick: () => { R.tab = 'cues'; render(); } }, 'Cues (GO)'),
      el('button', { class: 'cx-tab' + (R.tab === 'launcher' ? ' on' : ''), onclick: () => { R.tab = 'launcher'; render(); } }, 'Lanzador'));
    if (R.tab === 'launcher') {
      box.append(el('div', { class: 'cx-top' }, tabs), ...[window.SonoraLauncher?.panel(), window.SonoraPads ? el('details', { class: 'show-pads' }, el('summary', {}, 'Pads de efectos'), SonoraPads.panel()) : null].filter(Boolean));
      return;
    }
    const c = cfg();
    V.timers = el('div', { class: 'cx-timers mono' });
    V.meters = el('div', { class: 'cx-mmeter' }, el('i'), el('b'));
    const master = el('div', { class: 'cx-master' },
      el('span', { class: 'mini' }, 'Máster'), V.meters,
      el('input', { type: 'range', min: -40, max: 12, step: 0.5, value: c.master.db, title: 'Máster de la función (Num + / Num −, Num * = 0 dB). No cambia los niveles guardados.', oninput: (e) => setMaster((m) => { m.db = +e.target.value; }) }),
      el('span', { class: 'mono cx-mdb' }, (c.master.db > 0 ? '+' : '') + c.master.db + ' dB'),
      el('button', { class: 'btn small' + (c.master.dim ? ' on' : ''), title: 'Atenuar 20 dB', onclick: () => setMaster((m) => { m.dim = !m.dim; }) }, 'Dim'),
      el('button', { class: 'btn small' + (c.master.mute ? ' danger' : ''), title: 'Silenciar máster (Shift + Num −)', onclick: () => setMaster((m) => { m.mute = !m.mute; }) }, 'Mute'));
    const top = el('div', { class: 'cx-top' }, tabs, V.timers, el('span', { class: 'grow' }),
      el('button', { class: 'btn small' + (R.dialog ? ' on' : ''), title: 'Baja al «nivel bajo diálogo» los sonidos que lo tienen', onclick: () => setDialog(!R.dialog) }, '🗣 Bajo diálogo'),
      el('button', { class: 'btn small' + (c.simulate ? '' : ' on'), title: 'En modo simulado no se envía nada a la consola: solo se registra', onclick: () => { c.simulate = !c.simulate; render(); } }, c.simulate ? '🎚 Consola: simulada' : '🎚 Consola: real'),
      el('button', { class: 'btn small' + (locked() ? ' lockon' : ''), title: 'En modo función no se puede editar la lista', onclick: toggleLock }, locked() ? '🔒 Modo función' : '✎ Modo ensayo'),
      master);
    V.warn = el('div', { class: 'cx-warn' });
    box.append(top, V.warn, el('div', { class: 'cx-cols' }, leftCol(), midCol(), rightCol()));
    refresh(true);
  }
  function toggleLock() {
    const c = cfg();
    if (c.locked && !confirm('¿Salir del modo función? Se podrá editar la lista.')) return;
    c.locked = !c.locked; log('—', c.locked ? 'Modo función (lista bloqueada)' : 'Modo ensayo'); render();
  }
  function leftCol() {
    V.sb = el('div', { class: 'cx-standby' });
    const goBtn = el('button', { class: 'go-btn', onclick: () => go(), title: 'Espacio' }, el('b', {}, 'GO'), el('span', {}, 'Espacio'));
    const ctrls = el('div', { class: 'cx-ctrls' },
      el('button', { class: 'btn', onclick: goSelected, title: 'Dispara la cue resaltada sin mover el cursor (Enter)' }, '▶ Go selected', el('kbd', {}, 'Enter')),
      el('button', { class: 'btn', onclick: skip, title: 'Omitir la cue en espera (S)' }, '↷ Omitir', el('kbd', {}, 'S')),
      el('button', { class: 'btn', onclick: repeatLast, title: 'Volver a disparar la última cue' }, '⟳ Repetir última'),
      el('button', { class: 'btn', onclick: pauseAll, title: 'Congelar y reanudar todo (Ctrl+U)' }, R.paused ? '▶ Reanudar todo' : '⏸ Pausa todo', el('kbd', {}, 'Ctrl+U')),
      el('button', { class: 'btn warnbtn', onclick: () => fadeAll(), title: 'Fade-out de todo (Shift+Esc)' }, `↘ Fade All ${num(cfg().fadeAll, 1)} s`, el('kbd', {}, '⇧Esc')));
    const stopBtn = el('button', { class: 'btn danger cx-stopall', onclick: () => window.SonoraProduction?.silenceAll ? SonoraProduction.silenceAll() : stopAll(), title: 'Detener todo al instante (Esc). Emergencia.' }, '■ STOP ALL', el('kbd', {}, 'Esc'));
    V.act = el('div', { class: 'cx-active' });
    return el('div', { class: 'cx-left' }, V.sb, el('div', { class: 'cx-gorow' }, goBtn, ctrls), V.act, el('div', { class: 'cx-stoprow' }, stopBtn));
  }
  function midCol() {
    const c = cfg(), list = cues();
    const q = el('input', { class: 'cx-search', placeholder: 'Buscar (Ctrl+F)…', value: R.q });
    q.oninput = () => { R.q = q.value; paintList(); }; q.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') q.blur(); });
    const colsMenu = el('details', { class: 'cx-colsmenu' }, el('summary', { class: 'btn small' }, 'Columnas'),
      el('div', {}, ...[['scene', 'Escena'], ['page', 'Página'], ['trig', 'Disparo'], ['act', 'Activación'], ['zones', 'Zonas'], ['dur', 'Duración']].map(([k, n]) => { const i = el('input', { type: 'checkbox', checked: !!c.cols[k] }); i.onchange = () => { c.cols[k] = i.checked; paintList(); }; return el('label', { class: 'check' }, i, n); })));
    const ed = editable();
    const head = el('div', { class: 'cue-list-head' }, el('h3', {}, 'Lista de cues'), q, el('span', { class: 'grow' }), colsMenu,
      el('button', { class: 'btn small', onclick: () => printList() }, '🖶'),
      el('button', { class: 'btn small', disabled: !ed, onclick: pickImport, title: 'Importar el guion técnico (JSON) o una tabla (CSV)' }, 'Importar…'),
      el('button', { class: 'btn small', disabled: !ed, onclick: addCue }, '+ Cue'));
    V.list = el('div', { class: 'cue-list cx-list' });
    V.bulk = el('div', { class: 'cx-bulk' });
    const wrap = el('div', { class: 'show-mid' }, head, V.bulk, V.list);
    paintList(list);
    return wrap;
  }
  function paintList() {
    const box = V.list; if (!box) return;
    box.innerHTML = ''; V.rows.clear();
    const c = cfg(), list = cues(), q = R.q.trim().toLowerCase(), p = P();
    const cols = ['24px', '78px', c.cols.scene ? '44px' : null, c.cols.page ? '38px' : null, '1fr', c.cols.act ? '120px' : null, c.cols.zones ? '110px' : null, c.cols.dur ? '54px' : null].filter(Boolean).join(' ');
    box.style.setProperty('--cx-cols', cols);
    box.append(el('div', { class: 'cx-row cx-head' }, el('span'), el('span', {}, 'Cue'), c.cols.scene ? el('span', {}, 'Esc.') : null, c.cols.page ? el('span', {}, 'Pág.') : null, el('span', {}, c.cols.trig ? 'Disparo · descripción' : 'Descripción'), c.cols.act ? el('span', {}, 'Activación') : null, c.cols.zones ? el('span', {}, 'Zonas') : null, c.cols.dur ? el('span', {}, 'Dur.') : null));
    let scene = null;
    list.forEach((cu, k) => {
      if (q && !`${cu.code} ${cu.effect} ${cu.trigger} ${cu.scene} ${cu.opNotes}`.toLowerCase().includes(q)) return;
      if (!q && cu.scene !== scene) { scene = cu.scene; const s = p.scenes?.find((x) => x.code === scene); box.append(el('div', { class: 'cue-scene' }, el('b', {}, scene ? `Esc. ${scene}` : 'Sin escena'), s ? s.name : '')); }
      const live = cu.exec === 'Vivo', d = cueDur(cu);
      const row = el('div', { class: 'cx-row' + (live ? ' live' : '') + (p.keyChain?.includes(cu.code) ? ' key' : '') + (cu.exclusive ? ' excl' : '') + (R.multi.has(cu.code) ? ' multi' : ''), 'data-code': cu.code, draggable: editable() ? 'true' : null },
        el('span', { class: 'cx-st' }),
        el('span', { class: 'cnum mono' }, cu.code),
        c.cols.scene ? el('span', { class: 'dim' }, cu.scene || '') : null,
        c.cols.page ? el('span', { class: 'dim' }, cu.page || '') : null,
        el('span', { class: 'ctrig' }, c.cols.trig && cu.trigger ? cu.trigger : cu.effect, el('small', {}, c.cols.trig && cu.trigger ? cu.effect : (cu.opNotes || '')),
          live ? el('em', { class: 'cx-livebadge' }, '🎤 VIVO') : null, cu.exclusive ? el('em', { class: 'cx-exbadge' }, 'EXCLUSIVA') : null, cu.confirm ? el('em', { class: 'cx-exbadge' }, 'CONFIRMA') : null),
        c.cols.act ? el('span', { class: 'cx-act ' + (cu.act?.type || 'manual') }, actBadge(cu)) : null,
        c.cols.zones ? el('span', { class: 'dim cx-zones' }, zonesOf(cu)) : null,
        c.cols.dur ? el('span', { class: 'mono dim' }, d ? fmt(d) : '') : null);
      row.onclick = (e) => {
        if (e.ctrlKey || e.metaKey) { R.multi.has(cu.code) ? R.multi.delete(cu.code) : R.multi.add(cu.code); }
        else if (e.shiftKey && R.sel) { const a = list.findIndex((x) => x.code === R.sel); const [x, y] = [Math.min(a, k), Math.max(a, k)]; list.slice(x, y + 1).forEach((z) => R.multi.add(z.code)); }
        else { R.multi.clear(); R.sel = cu.code; }
        paintList(); paintSide(); paintBulk();
      };
      row.ondblclick = () => { R.cursor = k; refresh(true); };
      row.ondragstart = (e) => { e.dataTransfer.setData('text/cue', cu.code); };
      row.ondragover = (e) => { if (editable()) e.preventDefault(); };
      row.ondrop = (e) => { e.preventDefault(); const from = e.dataTransfer.getData('text/cue'); if (!from || from === cu.code || !editable()) return; SN.commit(); const l = cues(), a = l.findIndex((x) => x.code === from); const [m] = l.splice(a, 1); l.splice(l.indexOf(cu), 0, m); paintList(); };
      if (R.sel === cu.code) row.classList.add('sel');
      V.rows.set(cu.code, { row, k });
      box.append(row);
    });
    if (!list.length) box.append(el('div', { class: 'empty-small' }, 'No hay cues. Importa el guion técnico (JSON) o añade cues con «+ Cue».'));
    refresh();
  }
  function paintBulk() {
    const b = V.bulk; if (!b) return; b.innerHTML = '';
    if (R.multi.size < 2 || !editable()) return;
    const sel = cues().filter((c) => R.multi.has(c.code));
    const each = (fn) => { SN.commit(); sel.forEach(fn); paintList(); paintSide(); };
    const zone = el('select', {}, el('option', { value: '' }, 'Zona…'), ZONES.map((z) => el('option', { value: z.id }, z.name)));
    zone.onchange = () => { if (zone.value) each((c) => c.subs.filter((s) => s.type === 'audio').forEach((s) => { s.outs = [{ zone: zone.value, db: 0, pan: 0 }]; })); };
    b.append(el('b', {}, `${sel.length} cues`),
      el('button', { class: 'btn small', onclick: () => { const d = prompt('Subir o bajar el nivel (dB, ej. -3):', '-3'); if (d != null && !isNaN(+d)) each((c) => c.subs.filter((s) => s.type === 'audio').forEach((s) => { s.db = num(s.db) + +d; })); } }, 'Nivel ±dB'),
      el('button', { class: 'btn small', onclick: () => { const v = prompt('Fade in / Fade out en segundos (ej. 2/3):', '0/0'); if (!v) return; const [a, z] = v.split('/').map(Number); each((c) => c.subs.filter((s) => s.type === 'audio').forEach((s) => { if (!isNaN(a)) s.fadeIn = a; if (!isNaN(z)) s.fadeOut = z; })); } }, 'Fades'),
      zone,
      el('button', { class: 'btn small', onclick: () => { const v = prompt('Escena:', sel[0].scene || ''); if (v != null) each((c) => { c.scene = v; }); } }, 'Escena'),
      el('button', { class: 'btn small', onclick: () => each((c) => { c.enabled = !c.enabled; }) }, 'Habilitar / deshabilitar'),
      el('button', { class: 'btn small', onclick: () => renumber(sel) }, 'Renumerar'),
      el('button', { class: 'btn small', onclick: () => copySel() }, 'Copiar'),
      el('button', { class: 'btn small ghost', onclick: () => { if (!confirm(`¿Eliminar ${sel.length} cues?`)) return; SN.commit(); P().cues = cues().filter((c) => !R.multi.has(c.code)); R.multi.clear(); paintList(); paintBulk(); } }, 'Eliminar'),
      el('button', { class: 'btn small ghost', onclick: () => { R.multi.clear(); paintList(); paintBulk(); } }, '✕'));
  }
  function rightCol() {
    const tabs = el('div', { class: 'cx-stabs' }, ...[['insp', 'Inspector'], ['hits', 'Teclas'], ['out', 'Salidas'], ['log', 'Registro']].map(([k, n]) => el('button', { class: 'cx-tab' + (R.side === k ? ' on' : ''), onclick: () => { R.side = k; render(); } }, n)));
    V.side = el('div', { class: 'cx-side' });
    paintSide();
    return el('aside', { class: 'inspector cx-right' }, tabs, V.side);
  }
  function paintSide() {
    const b = V.side; if (!b) return; b.innerHTML = '';
    if (R.side === 'hits') return b.append(hitsPanel());
    if (R.side === 'out') return b.append(outPanel());
    if (R.side === 'log') return b.append(logPanel());
    b.append(inspector());
  }
  function rename(c, code) {
    code = code.trim(); if (!code || code === c.code) return;
    if (byCode(code)) return toast('Ya existe una cue con ese código');
    const old = c.code; SN.commit();
    cues().forEach((x) => {
      if (x.act?.ref === old) x.act.ref = code;
      (x.subs || []).forEach((s) => { if (s.target?.codes) s.target.codes = s.target.codes.map((v) => (v === old ? code : v)); ['out', 'in', 'cue'].forEach((k) => { if (s[k] === old) s[k] = code; }); });
    });
    const kc = P().keyChain; if (kc) P().keyChain = kc.map((v) => (v === old ? code : v));
    c.code = code; c.id = code; R.st[code] = R.st[old]; delete R.st[old]; R.sel = code; paintList(); paintSide();
  }
  function renumber(sel) {
    const list = sel && sel.length ? sel : cues();
    const pre = prompt('Prefijo de la numeración (ej. Q1.):', 'Q1.'); if (pre == null) return;
    const start = +prompt('Número inicial:', '0'), step = +prompt('Incremento:', '1') || 1, digits = String(start + step * list.length).length < 2 ? 2 : String(Math.floor(start + step * list.length)).length;
    const map = new Map(); list.forEach((c, k) => map.set(c.code, pre + String(start + k * step).padStart(digits, '0')));
    const taken = new Set(cues().filter((c) => !map.has(c.code)).map((c) => c.code));
    if ([...map.values()].some((v) => taken.has(v))) return toast('La numeración choca con códigos existentes');
    SN.commit();
    cues().forEach((x) => {
      if (x.act?.ref && map.has(x.act.ref)) x.act.ref = map.get(x.act.ref);
      (x.subs || []).forEach((s) => { if (s.target?.codes) s.target.codes = s.target.codes.map((v) => map.get(v) || v); ['out', 'in', 'cue'].forEach((k) => { if (map.has(s[k])) s[k] = map.get(s[k]); }); });
    });
    list.forEach((c) => { const n = map.get(c.code); R.st[n] = R.st[c.code]; c.code = n; c.id = n; });
    R.multi.clear(); toast(`Renumeradas ${list.length} cues`); paintList(); paintSide(); paintBulk();
  }
  let clip = null;
  function copySel() { clip = cues().filter((c) => R.multi.has(c.code) || (!R.multi.size && c.code === R.sel)).map((c) => JSON.parse(JSON.stringify(c))); if (clip.length) toast(`✓ Copiadas ${clip.length} cues (Ctrl+V para pegar)`); }
  function paste() {
    if (!clip?.length || !editable()) return;
    SN.commit(); const list = cues(); let at = R.sel ? list.findIndex((c) => c.code === R.sel) + 1 : list.length;
    clip.forEach((c) => { const n = JSON.parse(JSON.stringify(c)); let code = n.code + 'b'; while (byCode(code)) code += 'b'; n.code = code; n.id = code; list.splice(at++, 0, n); });
    toast(`Pegadas ${clip.length} cues`); paintList();
  }
  function addCue() {
    const list = cues(), at = R.sel ? list.findIndex((c) => c.code === R.sel) + 1 : list.length;
    const code = prompt('Código de la nueva cue (ej. Q1.13 o FX-02b):', 'Q' + (list.length + 1)); if (!code) return;
    if (byCode(code)) return toast('Ya existe una cue con ese código');
    SN.commit();
    const prev = list[at - 1];
    const c = { id: code, code, scene: prev?.scene || '', page: '', trigger: '', when: '', effect: 'Nueva cue', bank: '', exec: 'Pista', loc: 'Frente', recipe: null, action: 'play', asset: null, bufferId: null, levelDb: 0, fadeIn: 0, fadeOut: 0, loop: false, auto: false, notes: '', opNotes: '', status: 'pendiente', owner: '', enabled: true, exclusive: false, confirm: false, act: { type: 'manual' }, subs: [newAudioSub({ src: 'own' })], _v: 2 };
    list.splice(at, 0, c); R.sel = code; paintList(); paintSide();
  }

  /* --- inspector --- */
  function field(label, input, hint) { return el('label', { class: 'field', title: hint || null }, el('span', {}, label), input); }
  function inp(obj, key, opts = {}) {
    const i = el('input', { type: opts.type || 'text', value: obj[key] ?? '', step: opts.step, min: opts.min, max: opts.max, placeholder: opts.ph || null, disabled: !editable() });
    i.addEventListener('keydown', (e) => e.stopPropagation());
    i.onchange = () => { SN.commit(); obj[key] = opts.type === 'number' ? (i.value === '' && opts.nullable ? null : num(i.value)) : i.value; opts.after?.(); };
    return i;
  }
  function chk(obj, key, label, after) { const i = el('input', { type: 'checkbox', checked: !!obj[key], disabled: !editable() }); i.onchange = () => { SN.commit(); obj[key] = i.checked; after?.(); }; return el('label', { class: 'check' }, i, label); }
  function sel(obj, key, opts, after) { const s = el('select', { disabled: !editable() }, opts.map(([v, n]) => el('option', { value: v, selected: String(obj[key] ?? '') === String(v) }, n))); s.onchange = () => { SN.commit(); obj[key] = s.value; after?.(); }; return s; }
  const cueOpts = (blank = '— elegir —') => [['', blank], ...cues().map((c) => [c.code, `${c.code} · ${(c.effect || '').slice(0, 40)}`])];
  function inspector() {
    const c = R.sel && byCode(R.sel);
    if (!c) return el('div', {}, el('p', { class: 'hint' }, 'Selecciona una cue para ver y ajustar sus sub-cues, activación, niveles y zonas.'), shortcuts());
    const ed = editable(), again = () => { paintSide(); paintList(); };
    const code = el('input', { value: c.code, disabled: !ed, class: 'mono' }); code.addEventListener('keydown', (e) => e.stopPropagation()); code.onchange = () => rename(c, code.value);
    const a = c.act || (c.act = { type: 'manual' });
    const actBox = el('div', { class: 'cx-actbox' }, field('Activación', sel(a, 'type', Object.entries(ACT), () => { if (a.type === 'auto') { a.ref ??= 'prev'; a.point ??= 'start'; a.delay ??= 0; } if (a.type === 'hotkey') { a.mode ??= 'trigger'; a.bank ??= 1; } if (a.type === 'callable') a.params ??= []; again(); })));
    if (a.type === 'auto' || a.type === 'marker') actBox.append(field(a.type === 'auto' ? 'Controlador' : 'Cue con el marcador', sel(a, 'ref', [['prev', 'La cue anterior'], ...cueOpts().slice(1).filter(([v]) => v !== c.code)], again)));
    if (a.type === 'auto') actBox.append(el('div', { class: 'grid2' }, field('Punto', sel(a, 'point', Object.entries(POINT), again)), field(a.point === 'before_end' ? 'Segundos antes' : 'Retardo (s)', inp(a, 'delay', { type: 'number', step: 0.01, after: again }))));
    if (a.type === 'marker') actBox.append(field('Marcador (s desde su inicio)', inp(a, 'marker', { type: 'number', step: 0.01, after: again })));
    if (a.type === 'hotkey') {
      const k = el('input', { value: a.key || '', placeholder: 'Pulsa una tecla', readonly: true, disabled: !ed, class: 'mono' });
      k.addEventListener('keydown', (e) => { e.preventDefault(); e.stopPropagation(); if (['Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) return; const n = keyName(e); if (!/^(Shift\+|Alt\+)*([A-Z]|F\d{1,2})$/.test(n)) return toast('Usa una letra A–Z o F1–F12 (con Shift/Alt si quieres)'); SN.commit(); a.key = n; again(); });
      actBox.append(el('div', { class: 'grid2' }, field('Tecla', k), field('Banco', sel(a, 'bank', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, 'Banco ' + n]), again))), field('Modo', sel(a, 'mode', [['trigger', 'Disparo (trigger)'], ['toggle', 'Alternar (toggle)'], ['note', 'Mientras se mantiene (note)']], again)));
      const cf = conflicts().filter((x) => x.startsWith(c.code)); if (cf.length) actBox.append(el('p', { class: 'warn' }, cf.join(' · ')));
    }
    if (a.type === 'callable') {
      a.params ??= [];
      actBox.append(el('p', { class: 'hint' }, 'Parámetros (hasta 4). Úsalos en los campos numéricos y mensajes como $nombre.'), ...[0, 1, 2, 3].map((k) => { const p = a.params[k] || (a.params[k] = { name: '', def: '' }); return el('div', { class: 'grid2' }, field(`Parámetro ${k + 1}`, inp(p, 'name', { ph: 'nivel' })), field('Por defecto', inp(p, 'def'))); }));
    }
    const subsBox = el('div', { class: 'cx-subs' });
    (c.subs || (c.subs = [])).forEach((s, k) => subsBox.append(subCard(c, s, k)));
    const addT = el('select', { disabled: !ed }, el('option', { value: '' }, '+ Añadir sub-cue…'), Object.entries(SUBT).map(([v, n]) => el('option', { value: v }, n)));
    addT.onchange = () => { if (!addT.value) return; SN.commit(); c.subs.push(newSub(addT.value)); again(); };
    const st0 = R.st[c.code];
    return el('div', { class: 'cx-insp' },
      el('div', { class: 'grid2' }, field('Código', code), field('Ejecución', sel(c, 'exec', [['Pista', 'Pista'], ['Vivo', 'En vivo (alerta)'], ['Mixto', 'Mixto']], again))),
      field('Descripción', inp(c, 'effect', { after: again })),
      field('Disparo (línea o acción del actor)', inp(c, 'trigger', { after: again })),
      el('div', { class: 'grid2' }, field('Escena', inp(c, 'scene', { after: again })), field('Página', inp(c, 'page', { after: again }))),
      field('Cuándo es requerido', inp(c, 'when')),
      el('div', { class: 'cx-flags' }, chk(c, 'enabled', 'Habilitada', again), chk(c, 'exclusive', 'Exclusiva (bloquea GO)', again), chk(c, 'confirm', 'Pedir confirmación', again)),
      actBox,
      el('h4', { class: 'mini' }, 'Sub-cues'), subsBox, addT,
      field('Notas del operador', (() => { const t = el('textarea', { rows: 2, disabled: !ed }); t.value = c.opNotes || ''; t.addEventListener('keydown', (e) => e.stopPropagation()); t.onchange = () => { SN.commit(); c.opNotes = t.value; again(); }; return t; })()),
      st0?.err ? el('p', { class: 'warn' }, '⚠ ' + st0.err) : null,
      el('div', { class: 'insp-actions' },
        el('button', { class: 'btn small', onclick: () => fire(c, 'prueba') }, '▶ Probar'),
        c.subs.some((s) => s.backup) ? el('button', { class: 'btn small', onclick: () => fire(c, 'respaldo', { backup: true }) }, '▶ Respaldo') : null,
        el('button', { class: 'btn small', onclick: () => stopCue(c, 0) }, '■'),
        el('button', { class: 'btn small', onclick: () => { R.cursor = cues().indexOf(c); refresh(true); } }, 'Poner en espera'),
        ed ? el('button', { class: 'btn small ghost', onclick: () => { if (!confirm(`¿Eliminar ${c.code}?`)) return; SN.commit(); P().cues = cues().filter((x) => x !== c); R.sel = null; paintList(); paintSide(); } }, 'Eliminar') : null));
  }
  function targetField(s) {
    s.target ??= { kind: 'prev', codes: [] };
    const t = s.target;
    const codes = el('input', { value: (t.codes || []).join(', '), placeholder: 'Q1.03, AMB-01A', disabled: !editable(), class: 'mono' });
    codes.addEventListener('keydown', (e) => e.stopPropagation()); codes.onchange = () => { SN.commit(); t.codes = codes.value.split(/[,\s]+/).filter(Boolean); };
    return el('div', {}, field('Objetivo', sel(t, 'kind', Object.entries(TGT).filter(([k]) => k !== 'role' || t.kind === 'role'), () => { paintSide(); })), t.kind === 'cue' || t.kind === 'except' ? field('Códigos', codes) : null);
  }
  function subCard(c, s, k) {
    const ed = editable(), again = () => { paintSide(); paintList(); };
    const move = (d) => { SN.commit(); const j = k + d; if (j < 0 || j >= c.subs.length) return; [c.subs[k], c.subs[j]] = [c.subs[j], c.subs[k]]; again(); };
    const head = el('div', { class: 'cx-subhead' }, el('b', {}, `${k + 1}. ${SUBT[s.type] || s.type}`), s.off ? el('em', {}, 'apagada') : null, el('span', { class: 'grow' }),
      ed ? el('button', { class: 'icon-btn', title: 'Subir', onclick: () => move(-1) }, '↑') : null, ed ? el('button', { class: 'icon-btn', title: 'Bajar', onclick: () => move(1) }, '↓') : null,
      ed ? el('button', { class: 'icon-btn', title: s.off ? 'Encender' : 'Apagar', onclick: () => { SN.commit(); s.off = !s.off; again(); } }, s.off ? '◌' : '●') : null,
      ed ? el('button', { class: 'icon-btn', title: 'Quitar', onclick: () => { SN.commit(); c.subs.splice(k, 1); again(); } }, '✕') : null);
    const body = el('div', { class: 'cx-subbody' });
    const relF = () => field('Inicio relativo (s)', inp(s, 'rel', { type: 'number', step: 0.01 }));
    if (s.type === 'audio') {
      const b = subBuf(c, s);
      const srcSel = el('select', { disabled: !ed },
        el('option', { value: 'cue', selected: !s.asset && !s.bufferId && !s.file && s.src !== 'own' }, 'Audio de la cue (Producción)'),
        el('option', { value: '', disabled: true }, '── Sonidos del plan ──'), ...(P().assets || []).map((a) => el('option', { value: 'a:' + a.code, selected: s.asset === a.code }, `${a.code} · ${a.name}`)),
        el('option', { value: '', disabled: true }, '── Biblioteca ──'), ...Object.values(S.buffers).filter((x) => !x.hidden).slice(0, 400).map((x) => el('option', { value: 'b:' + x.id, selected: s.bufferId === x.id }, x.name)),
        s.file ? el('option', { value: 'f', selected: !s.asset && !s.bufferId }, `Archivo: ${s.file}`) : null);
      srcSel.onchange = () => { SN.commit(); const v = srcSel.value; delete s.asset; delete s.bufferId; if (v !== 'f') delete s.file; s.src = v === 'cue' ? undefined : 'own'; if (v.startsWith('a:')) s.asset = v.slice(2); if (v.startsWith('b:')) s.bufferId = v.slice(2); again(); };
      const outs = el('div', { class: 'cx-outs' }, ...(s.outs || []).map((o, j) => el('div', { class: 'cx-outrow' },
        sel(o, 'zone', ZONES.map((z) => [z.id, z.name])), inp(o, 'db', { type: 'number', step: 0.5 }), el('em', {}, 'dB'), inp(o, 'pan', { type: 'number', step: 0.1, min: -1, max: 1 }), el('em', {}, 'pan'),
        ed ? el('button', { class: 'icon-btn', onclick: () => { SN.commit(); s.outs.splice(j, 1); again(); } }, '✕') : null)),
      ed ? el('button', { class: 'btn small ghost', onclick: () => { SN.commit(); (s.outs ||= []).push({ zone: 'frente', db: 0, pan: 0 }); again(); } }, '+ Zona') : null);
      s.loop ??= { on: false, start: 0, end: 0, count: 0 };
      body.append(field('Audio', srcSel), b ? el('p', { class: 'hint mono' }, `${b.name} · ${fmt(b.buffer.duration)} · ${b.buffer.sampleRate / 1000} kHz`) : el('p', { class: 'warn' }, '⚠ Sin audio: ' + (s.file || 'elige uno')),
        el('div', { class: 'grid3' }, field('Inicio (s)', inp(s, 'startAt', { type: 'number', step: 0.01, min: 0 })), field('Fin (s, 0 = final)', inp(s, 'endAt', { type: 'number', step: 0.01, min: 0 })), field('Nivel (dB)', inp(s, 'db', { type: 'text', ph: '0 o $nivel' }))),
        el('div', { class: 'grid3' }, field('Fade in (s)', inp(s, 'fadeIn', { type: 'number', step: 0.1, min: 0 })), field('Fade out (s)', inp(s, 'fadeOut', { type: 'number', step: 0.1, min: 0 })), field('Curva', sel(s, 'curve', [['lin', 'Lineal'], ['log', 'Logarítmica']]))),
        el('div', { class: 'cx-loop' }, chk(s.loop, 'on', 'Bucle sin costura', again), s.loop.on ? el('div', { class: 'grid3' }, field('Desde (s)', inp(s.loop, 'start', { type: 'number', step: 0.001 })), field('Hasta (s, 0 = fin)', inp(s.loop, 'end', { type: 'number', step: 0.001 })), field('Vueltas (0 = ∞)', inp(s.loop, 'count', { type: 'number', step: 1, min: 0 }))) : null),
        el('h5', {}, 'Salidas (zonas)'), outs,
        el('div', { class: 'grid2' }, field('Nivel bajo diálogo (dB)', inp(s, 'lowDb', { type: 'number', step: 0.5, nullable: true, ph: 'no' })), field('Empieza', sel(s, 'after', [['cue', 'Con la cue (+ relativo)'], ['prev', 'Al terminar el audio anterior']]))),
        relF(),
        field('Envolvente de nivel (s:dB, …)', inp(s, 'env', { ph: '0:0, 4:-12, 9:-12, 10:0' }), 'Para bajar bajo el diálogo en tiempos exactos: puntos «segundos:dB» desde el inicio'),
        chk(s, 'backup', 'Solo como respaldo (suena con «▶ Respaldo»)', again));
    } else if (s.type === 'sfr') {
      body.append(field('Acción', sel(s, 'action', Object.entries(SFR), again)), targetField(s), el('div', { class: 'grid2' }, field('Fade (s, vacío = el suyo)', inp(s, 'fade', { type: 'number', step: 0.1, nullable: true })), relF()));
    } else if (s.type === 'level') {
      body.append(targetField(s), el('div', { class: 'grid3' }, field('Nivel (dB)', inp(s, 'db', { type: 'text' })), field('Pan (vacío = igual)', inp(s, 'pan', { type: 'number', step: 0.1, nullable: true })), field('Duración (s)', inp(s, 'dur', { type: 'number', step: 0.1, min: 0 }))), el('div', { class: 'grid2' }, field('Curva', sel(s, 'curve', [['lin', 'Lineal'], ['log', 'Logarítmica']])), relF()));
    } else if (s.type === 'xfade') {
      body.append(field('Sale', sel(s, 'out', cueOpts())), field('Entra', sel(s, 'in', cueOpts())), el('div', { class: 'grid2' }, field('Duración (s)', inp(s, 'dur', { type: 'number', step: 0.1, min: 0.05 })), relF()));
    } else if (s.type === 'goto') {
      body.append(field('Cue destino', sel(s, 'cue', cueOpts())), chk(s, 'play', 'Reproducirla además de ponerla en espera'), relF());
    } else if (s.type === 'call') {
      const t = byCode(s.cue), names = t?.act?.params?.map((p) => p.name).filter(Boolean) || [];
      s.args ??= ['', '', '', ''];
      body.append(field('Cue invocable', sel(s, 'cue', [['', '— elegir —'], ...cues().filter((x) => x.act?.type === 'callable').map((x) => [x.code, `${x.code} · ${x.effect}`])], again)),
        ...names.map((n, j) => field(n, (() => { const i = el('input', { value: s.args[j] ?? '', disabled: !ed, placeholder: t.act.params[j].def }); i.addEventListener('keydown', (e) => e.stopPropagation()); i.onchange = () => { SN.commit(); s.args[j] = i.value; }; return i; })())), relF());
    } else if (s.type === 'send') {
      const ta = el('textarea', { rows: 3, disabled: !ed, class: 'osc-lines', placeholder: s.proto === 'midi' ? 'note 1 60 100\ncc 1 7 90\npc 1 5' : '/ch/01/mix/on 0\n/fx/1/par/02 ,f 0.6' }); ta.value = s.msg || '';
      ta.addEventListener('keydown', (e) => e.stopPropagation()); ta.onchange = () => { SN.commit(); s.msg = ta.value; };
      body.append(field('Protocolo', sel(s, 'proto', [['osc', 'OSC (X32 por red)'], ['midi', 'MIDI (USB)']], again)), field('Mensajes (uno por línea)', ta), relF(),
        el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: () => sendOut(s, c.code) }, 'Probar envío'), el('button', { class: 'btn small ghost', onclick: () => window.SonoraProduction?.openConsole?.() }, '🎚 Consola…')));
    } else if (s.type === 'action') {
      const A = window.SonoraActions, list = A ? A.list().filter((x) => x.run && !x.id.startsWith('cue-') && x.id !== 'none') : [];
      const a = s.id && A?.actions.get(s.id);
      body.append(field('Acción', sel(s, 'id', [['', '— elegir —'], ...list.map((x) => [x.id, x.name])], () => { s.arg = null; again(); })),
        a?.arg ? field(a.arg.label || 'Valor', sel(s, 'arg', [['', '— elegir —'], ...a.arg.options()])) : null, relF());
    } else {
      body.append(field('Tipo', sel(s, 'kind', [['memo', 'Memo (instrucción al operador)'], ['note', 'Nota (marcador)']])), field('Texto', inp(s, 'text')));
    }
    return el('div', { class: 'cx-sub ' + s.type + (s.off ? ' off' : '') }, head, body);
  }
  function shortcuts() {
    return el('div', { class: 'cx-keys' }, el('h4', { class: 'mini' }, 'Atajos'),
      ...[['Espacio', 'GO'], ['Enter', 'Go selected'], ['S', 'Omitir'], ['Esc', 'STOP ALL'], ['Shift+Esc', 'Fade All'], ['Ctrl+U', 'Pausa / reanudar todo'], ['Ctrl+Espacio', 'GO sobre una exclusiva'], ['↑ ↓ Inicio Fin', 'Mover la espera'], ['Ctrl+F', 'Buscar'], ['Num + / − / *', 'Máster ±2 dB / 0 dB'], ['Shift+Num −', 'Mute del máster'], ['Alt+1…8', 'Banco de teclas'], ['Ctrl+C / Ctrl+V', 'Copiar / pegar cues']].map(([k, v]) => el('div', { class: 'cx-key' }, el('kbd', {}, k), el('span', {}, v))));
  }
  function hitsPanel() {
    const c = cfg(), bank = +c.bank || 1;
    const all = cues().filter((x) => x.act?.type === 'hotkey');
    const box = el('div', { class: 'cx-hits' },
      el('div', { class: 'cx-banks' }, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('button', { class: 'btn small' + (n === bank ? ' on' : ''), onclick: () => { c.bank = n; paintSide(); }, title: 'Alt+' + n }, 'B' + n))));
    const mine = all.filter((x) => (+x.act.bank || 1) === bank);
    if (!mine.length) box.append(el('p', { class: 'hint' }, 'No hay teclas en este banco. En el inspector, pon la activación de una cue en «Tecla rápida» para tener efectos condicionales o de respaldo a mano (Quick Hits).'));
    mine.forEach((x) => {
      const on = R.inst.some((i) => !i.dead && i.code === x.code && i.end > ctx.currentTime);
      const vol = el('input', { type: 'range', min: -30, max: 6, step: 0.5, value: num(x.qhDb), title: 'Volumen del disparo rápido' }); vol.oninput = () => { x.qhDb = +vol.value; };
      box.append(el('div', { class: 'cx-hit' + (on ? ' on' : '') },
        el('button', { class: 'cx-hitbtn', onmousedown: () => { hotkeyDown(x); if (x.act.mode === 'note') { const up = () => { stopCue(x, 0.05); window.removeEventListener('mouseup', up); }; window.addEventListener('mouseup', up); } } }, el('kbd', {}, x.act.key || '—'), el('b', {}, x.code), el('small', {}, x.effect)),
        vol, el('button', { class: 'icon-btn', title: 'Repetir', onclick: () => fire(x, 'tecla', { trimDb: num(x.qhDb) }) }, '⟳'), el('button', { class: 'icon-btn', title: 'Detener', onclick: () => stopCue(x, 0) }, '■')));
    });
    const cf = conflicts(); if (cf.length) box.append(el('p', { class: 'warn' }, '⚠ ' + cf.join(' · ')));
    box.append(el('h4', { class: 'mini' }, 'Teclas activas'), ...all.map((x) => el('div', { class: 'cx-key' }, el('kbd', {}, `B${+x.act.bank || 1} · ${x.act.key || '—'}`), el('span', {}, `${x.code} (${x.act.mode || 'trigger'})`))));
    return box;
  }
  function outPanel() {
    const c = cfg(), max = ctx.destination.maxChannelCount || 2, ed = editable();
    const zrows = ZONES.map((z) => {
      const zc = c.zones[z.id];
      const ch = el('input', { value: zc.ch, class: 'mono', style: 'width:54px', disabled: !ed }); ch.addEventListener('keydown', (e) => e.stopPropagation()); ch.onchange = () => { zc.ch = ch.value; route(); };
      const f = el('input', { type: 'range', min: -40, max: 6, step: 0.5, value: zc.db }); f.oninput = () => { zc.db = +f.value; applyMix(); };
      return el('div', { class: 'cx-zone', 'data-z': z.id }, el('b', {}, z.name), ch, f, el('button', { class: 'btn small' + (zc.mute ? ' danger' : ''), onclick: () => { zc.mute = !zc.mute; applyMix(); paintSide(); } }, 'M'), el('div', { class: 'cx-zmeter' }, el('i'), el('u')));
    });
    const mode = el('select', { disabled: !ed }, el('option', { value: 'stereo', selected: c.mode !== 'discrete' }, 'Estéreo: todas las zonas en 1‑2'), el('option', { value: 'discrete', selected: c.mode === 'discrete', disabled: max <= 2 }, `Canales discretos (la interfaz tiene ${max})`));
    mode.onchange = () => { c.mode = mode.value; route(); paintSide(); };
    const chN = el('input', { type: 'number', min: 2, max, value: Math.min(c.channels, max), style: 'width:60px', disabled: !ed }); chN.onchange = () => { c.channels = +chN.value; route(); };
    const fa = el('input', { type: 'number', min: 0.1, max: 20, step: 0.1, value: c.fadeAll, style: 'width:60px' }); fa.onchange = () => { c.fadeAll = +fa.value; };
    const midi = el('select', {}, el('option', { value: '' }, 'MIDI: primera salida'));
    midiAccess().then((acc) => { if (acc) [...acc.outputs.values()].forEach((o) => midi.append(el('option', { value: o.id, selected: c.midiOut === o.id }, o.name))); });
    midi.onchange = () => { c.midiOut = midi.value; };
    return el('div', { class: 'cx-out' },
      el('p', { class: 'hint' }, `Salida: ${ctx.sampleRate / 1000} kHz · ${max} canales disponibles · latencia ${Math.round(((ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000)} ms`),
      field('Modo de salida', mode), c.mode === 'discrete' ? field('Canales a usar', chN) : el('p', { class: 'hint' }, 'En estéreo, los laterales van a cada lado y el resto al centro. Con una interfaz de más canales (o la X32 por USB), usa «canales discretos» para que cada zona salga por su canal.'),
      el('h4', { class: 'mini' }, 'Zonas → canales'), ...zrows,
      el('div', { class: 'grid2' }, field('Fade All (s)', fa), field('Salida MIDI', midi)),
      el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: () => window.SonoraProduction?.openConsole?.() }, '🎚 Consola (OSC)…'), el('button', { class: 'btn small', onclick: saveVersion }, '🕘 Guardar versión de ensayo')));
  }
  function logPanel() {
    const box = el('div', { class: 'cx-log' },
      el('div', { class: 'gen-actions' }, el('button', { class: 'btn small', onclick: exportLog }, '⤓ Exportar registro'), el('button', { class: 'btn small ghost', onclick: () => { R.log = []; paintSide(); } }, 'Vaciar')),
      ...R.log.slice(0, 300).map((l) => el('div', { class: 'log-row' + (l.err ? ' warn' : '') }, el('span', { class: 'mono' }, l.at), el('b', {}, l.code), el('span', {}, l.text, l.how ? el('em', {}, ' · ' + l.how) : null))));
    return box;
  }
  function exportLog() {
    const rows = [['hora', 'cue', 'accion', 'como', 'error'], ...R.log.slice().reverse().map((l) => [l.iso, l.code, l.text, l.how, l.err ? 'sí' : ''])];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: `registro-funcion-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv` }); a.click();
  }
  async function saveVersion() {
    const label = prompt('Nombre de la versión (ej. Ensayo general 12-dic):', 'Ensayo ' + new Date().toLocaleDateString()); if (!label) return;
    try { await window.SonoraCollab?.saveVersion?.(label); toast('✓ Versión guardada: la recuperas en ⋯ → Copias de seguridad'); log('—', 'Versión guardada: ' + label); } catch (e) { toast('No se pudo guardar: ' + e.message); }
  }
  function printList() {
    const w = window.open('', '_blank'); if (!w) return toast('Permite ventanas emergentes para imprimir');
    const esc = (s) => String(s ?? '').replace(/[<&>]/g, (m) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[m]));
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Lista de cues</title><style>body{font:12px system-ui;margin:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}</style><h2>${esc(P().title || 'Función')} · lista de cues</h2><table><tr><th>Cue</th><th>Esc.</th><th>Pág.</th><th>Disparo</th><th>Descripción</th><th>Activación</th><th>Zonas</th><th>Duración</th><th>Notas</th></tr>${cues().map((c) => `<tr><td><b>${esc(c.code)}</b></td><td>${esc(c.scene)}</td><td>${esc(c.page)}</td><td>${esc(c.trigger)}</td><td>${esc(c.effect)}${c.exec === 'Vivo' ? ' <b>(VIVO)</b>' : ''}</td><td>${esc(actBadge(c))}</td><td>${esc(zonesOf(c))}</td><td>${esc(cueDur(c) ? fmt(cueDur(c)) : '')}</td><td>${esc(c.opNotes)}</td></tr>`).join('')}</table>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 200);
  }

  /* --- refresco en vivo (estados, sonando, tiempos, avisos, medidores) --- */
  function refresh(scroll) {
    if (S.view !== 'show' || R.tab !== 'cues' || !V.list) return;
    const now = ctx.currentTime, list = cues();
    if (R.cursor > list.length) R.cursor = list.length;
    V.rows.forEach(({ row, k }, code) => {
      const c = list[k]?.code === code ? list[k] : byCode(code); if (!c) return;
      const s = stateOf(c, list.indexOf(c));
      if (row._st !== s) { row._st = s; row.className = row.className.replace(/ st-\w+/g, '') + ' st-' + s; row.firstChild.textContent = STATES[s][1]; row.firstChild.title = STATES[s][0]; }
      const ar = R.arm === code; row.classList.toggle('armed', ar);
      if (s === 'scheduled') { const t = Math.min(...R.inst.filter((i) => !i.dead && i.code === code && i.t0 > now).map((i) => i.t0)); row.firstChild.title = `Agendada: en ${fmt(t - now)}`; }
    });
    if (scroll) { const r = V.rows.get(list[R.cursor]?.code); r?.row.scrollIntoView({ block: 'center' }); }
    paintStandby(); paintActive(); paintTimers(); paintWarn();
  }
  function paintStandby() {
    const b = V.sb; if (!b) return;
    const list = cues(), c = list[R.cursor], p = P();
    const key = c?.code + '|' + R.arm + '|' + (R.memo?.until || '') + '|' + (c ? stateOf(c, R.cursor) : '') + '|' + R.cursor;
    if (b._k === key) return; b._k = key;
    b.innerHTML = ''; b.className = 'cx-standby standby' + (c && p.keyChain?.includes(c.code) ? ' key' : '') + (c?.subs?.some((s) => s.type === 'sfr' && s.action === 'panic') ? ' silence' : '') + (c?.exec === 'Vivo' ? ' live' : '') + (R.arm && R.arm === c?.code ? ' armed' : '');
    if (R.memo && R.memo.until > Date.now()) b.append(el('div', { class: 'cx-memo' }, el('b', {}, `MEMO · ${R.memo.code}`), R.memo.text));
    if (!c) { b.append(el('div', { class: 'sb-code' }, 'Fin de la lista'), el('p', {}, 'Todas las cues manuales se dispararon u omitieron.')); return; }
    const memos = (c.subs || []).filter((s) => s.type === 'note' && s.text);
    const nxt = list[nextManual(R.cursor + 1)];
    const autos = list.filter((d, j) => d.act?.type === 'auto' && ((d.act.ref === 'prev' || !d.act.ref) ? list[j - 1]?.code === c.code : d.act.ref === c.code));
    b.append(...[
      el('div', { class: 'sb-top' }, el('span', { class: 'eyebrow' }, 'En espera · siguiente GO'), c.exclusive ? el('span', { class: 'keybadge' }, 'EXCLUSIVA') : null, c.confirm ? el('span', { class: 'keybadge' }, R.arm === c.code ? 'GO otra vez para confirmar' : 'Pide confirmación') : null),
      el('div', { class: 'sb-code' }, c.code, el('span', {}, [c.scene && `Escena ${c.scene}`, c.page && `pág. ${c.page}`].filter(Boolean).join(' · '))),
      c.trigger ? el('div', { class: 'sb-trigger' }, el('small', {}, 'Disparo'), c.trigger) : null,
      el('div', { class: 'sb-effect' }, c.effect),
      c.exec === 'Vivo' ? el('div', { class: 'cx-livealert' }, '🎤 EN VIVO: lo hace el actor o la consola. ', c.subs.some((s) => s.backup) ? el('button', { class: 'btn small', onclick: () => fire(c, 'respaldo', { backup: true }) }, '▶ Respaldo') : null) : null,
      ...memos.map((m) => el('div', { class: 'sb-rule' }, m.text)),
      c.opNotes ? el('div', { class: 'sb-rule' }, c.opNotes) : null,
      autos.length ? el('div', { class: 'sb-after' }, el('small', {}, 'Encadena'), autos.map((d) => `${d.code} (${actBadge(d)})`).join(' · ')) : null,
      nxt ? el('div', { class: 'sb-after' }, el('small', {}, 'Después'), el('b', { class: 'mono' }, nxt.code), ' · ', nxt.trigger || nxt.effect) : null].filter(Boolean));
  }
  function paintActive() {
    const b = V.act; if (!b) return;
    const now = ctx.currentTime;
    const on = R.inst.filter((i) => !i.dead && !i.ph && (i.state === 'hib' || i.state === 'paused' || i.end > now - 0.05));
    const key = on.map((i) => i.id + i.state + (i.t0 > now ? 'f' : '') + (isFinite(i.end) ? 'e' : '')).join() + (R.paused ? 'P' : '');
    if (b._k !== key) {
      b._k = key; b.innerHTML = ''; b.append(el('h4', { class: 'mini' }, 'Sonando'));
      if (!on.length) b.append(el('div', { class: 'empty-small' }, 'Nada suena'));
      on.forEach((i) => {
        const role = window.SonoraProduction?.cueRole?.(i.c) || 'sfx', r = SN.roleOf ? SN.roleOf(role) : { color: '#8b6cff' };
        const row = el('div', { class: 'act-row cx-actrow ' + i.state, style: `--rc:${r.color}`, 'data-id': i.id },
          el('span', { class: 'code' }, i.code), el('span', { class: 'an' }, i.buf.name), el('span', { class: 'mono cx-rem' }),
          i.pl.lp && !i.passes ? el('button', { class: 'icon-btn', title: 'Soltar el bucle (sigue hasta el final)', onclick: () => release(i) }, '⟲→') : null,
          i.state === 'hib' ? el('button', { class: 'icon-btn', title: 'Reanudar', onclick: () => resumeInst(i) }, '▶') : el('button', { class: 'icon-btn', title: 'Hibernar (pausar y reanudar después)', onclick: () => hibernate(i, ctx.currentTime, 0.3) }, '☾'),
          el('button', { class: 'icon-btn', title: 'Fundir 2 s', onclick: () => stopInst(i, ctx.currentTime, 2) }, '↘'),
          el('button', { class: 'icon-btn', title: 'Detener', onclick: () => stopInst(i, ctx.currentTime, 0) }, '■'),
          el('i', { class: 'prog' }));
        b.append(row);
      });
    }
    b.querySelectorAll('.cx-actrow').forEach((row) => {
      const i = R.inst.find((x) => x.id === +row.dataset.id); if (!i) return;
      const t = (i.state === 'hib' || i.state === 'paused') ? (i.hibE || 0) : now - i.t0;
      const rem = isFinite(i.end) ? i.end - now : Infinity, tot = totalE(i);
      row.querySelector('.cx-rem').textContent = i.t0 > now ? `en ${fmt(i.t0 - now)}` : i.state === 'hib' ? '☾ ' + fmt(t) : isFinite(rem) ? '−' + fmt(rem) : '⟲ ' + fmt(t);
      row.querySelector('.prog').style.width = (isFinite(tot) ? clamp(t / tot, 0, 1) * 100 : ((t % (i.pl.lp ? i.pl.lp.e - i.pl.lp.s : 1)) / (i.pl.lp ? i.pl.lp.e - i.pl.lp.s : 1)) * 100) + '%';
    });
  }
  function paintTimers() {
    const b = V.timers; if (!b) return;
    const now = Date.now(), last = R.last && R.inst.filter((i) => !i.dead && i.code === R.last && isFinite(i.end));
    const rem = last && last.length ? Math.max(...last.map((i) => i.end)) - ctx.currentTime : 0;
    b.textContent = `Función ${R.showT0 ? clock(now - R.showT0) : '0:00'} · Escena ${R.scene || '—'} ${R.sceneT0 ? clock(now - R.sceneT0) : ''}${rem > 0 ? ` · ${R.last} −${fmt(rem)}` : ''}`;
  }
  function paintWarn() {
    const b = V.warn; if (!b) return;
    const w = [], now = performance.now(), chk = R.chk || (R.chk = { t: 0, v: { missing: [], problems: [], keys: [] } });
    if (now - chk.t > 1500) { chk.v = check(); chk.t = now; }
    if (R.warn.focus) w.push(['red', 'La ventana perdió el foco: las teclas (GO, Esc) no llegan. Haz clic aquí para recuperarlo.']);
    if (R.warn.device) w.push(['red', R.warn.device]);
    if (ctx.state !== 'running' && R.inst.some((i) => !i.dead && i.end > ctx.currentTime)) w.push(['red', 'El audio está detenido (dispositivo o sistema). Haz clic aquí para reanudarlo.']);
    if (now - R.warn.peakAt < 2500) w.push(['amber', 'Pico por encima de −1 dBFS en la salida: baja el nivel de la cue o del máster.']);
    if (R.paused) w.push(['amber', 'TODO EN PAUSA · Ctrl+U para reanudar']);
    const named = chk.v.missing.filter((m) => !/^sin audio/.test(m.file)), bare = chk.v.missing.filter((m) => /^sin audio/.test(m.file));
    if (named.length) w.push(['red', `Archivos faltantes: ${named.slice(0, 6).map((m) => `${m.code} (${m.file})`).join(', ')}${named.length > 6 ? '…' : ''}`]);
    if (bare.length) w.push(['amber', `${bare.length} cue(s) sin audio todavía: ${bare.slice(0, 8).map((m) => m.code).join(', ')}${bare.length > 8 ? '…' : ''}`]);
    chk.v.problems.slice(0, 3).forEach((p) => w.push(['amber', p]));
    chk.v.keys.slice(0, 2).forEach((p) => w.push(['amber', 'Teclas: ' + p]));
    const k = w.map((x) => x[1]).join('|'); if (b._k === k) return; b._k = k;
    b.innerHTML = ''; w.forEach(([lvl, t]) => b.append(el('div', { class: 'cx-w ' + lvl, onclick: () => { window.focus(); R.warn.focus = false; if (ctx.state !== 'running') ctx.resume(); } }, t)));
  }
  function refreshMaster() {
    if (!V.meters) return; const c = cfg();
    const lbl = V.meters.parentNode?.querySelector('.cx-mdb'); if (lbl) lbl.textContent = (c.master.mute ? 'MUTE · ' : '') + (c.master.db > 0 ? '+' : '') + c.master.db + ' dB' + (c.master.dim ? ' · DIM' : '');
    const r = V.meters.parentNode?.querySelector('input[type=range]'); if (r && +r.value !== c.master.db) r.value = c.master.db;
  }
  function tickMeters() {
    if (!built) return;
    const m = meters();
    if (m.peak > 0.891) { if (performance.now() - R.warn.peakAt > 5000) log('—', `Pico de ${(20 * Math.log10(m.peak)).toFixed(1)} dBFS en la salida`, '', true); R.warn.peakAt = performance.now(); }
    if (S.view !== 'show' || R.tab !== 'cues') return;
    const pct = (v) => clamp((20 * Math.log10(Math.max(v, 1e-6)) + 60) / 60, 0, 1) * 100 + '%';
    if (V.meters) { V.meters.firstChild.style.width = pct(m.peak); V.meters.lastChild.style.width = pct(m.rms); V.meters.classList.toggle('clip', performance.now() - R.warn.peakAt < 1500); }
    V.side?.querySelectorAll('.cx-zone').forEach((row) => { const n = Z[row.dataset.z]; const mt = row.querySelector('.cx-zmeter'); mt.firstChild.style.width = pct(n.peak); mt.lastChild.style.width = pct(n.rms); mt.classList.toggle('clip', performance.now() - n.hold < 1500); });
  }
  setInterval(() => { sweep(); tickMeters(); if (S.view === 'show') refresh(); }, 100);

  /* =================== teclado =================== */
  function typing(e) { const t = e.target, tag = t?.tagName; return tag === 'INPUT' && t.type !== 'range' && t.type !== 'checkbox' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable; }
  window.addEventListener('keydown', (e) => {
    if (S.view !== 'show' || R.tab !== 'cues' || typing(e) || document.querySelector('.modal:not(.hidden)') || !P()) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key, code = e.code;
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    if (mod && code === 'Space') { take(); go({ force: true }); return; }
    if (mod && k.toLowerCase() === 'u') { take(); pauseAll(); return; }
    if (mod && k.toLowerCase() === 'f') { take(); $('.cx-search')?.focus(); return; }
    if (mod && k.toLowerCase() === 'c' && editable()) { take(); copySel(); return; }
    if (mod && k.toLowerCase() === 'v' && editable()) { take(); paste(); return; }
    if (mod) return; // Ctrl+Z, etc.: los maneja el estudio
    if (code === 'NumpadAdd') { take(); setMaster((m) => { m.db += 2; }); return; }
    if (code === 'NumpadSubtract') { take(); setMaster((m) => { if (e.shiftKey) m.mute = !m.mute; else m.db -= 2; }); return; }
    if (code === 'NumpadMultiply') { take(); setMaster((m) => { m.db = 0; m.mute = false; m.dim = false; }); return; }
    if (e.altKey && /^Digit[1-8]$/.test(code)) { take(); cfg().bank = +code.slice(5); toast('Banco de teclas ' + cfg().bank); paintSide(); return; }
    // teclas rápidas de las cues (banco activo)
    const name = keyName(e), hk = hotkeyCues().find((c) => c.act.key === name);
    if (hk) { take(); if (e.repeat) return; hotkeyDown(hk); if (hk.act.mode === 'note') R.held.set(name, hk); return; }
    if (code === 'Space') { take(); if (!e.repeat) go(); return; }
    if (k === 'Enter' && e.target.closest?.('.topbar, .viewbar') && e.target.matches('button, [role=button]')) return; // Enter activa el control del header que tiene el foco
    if (k === 'Enter') { take(); goSelected(); return; }
    if (k === 'Escape') { take(); if (e.shiftKey) fadeAll(); else if (window.SonoraProduction?.silenceAll) SonoraProduction.silenceAll(); else stopAll(); return; }
    if (k === 's' || k === 'S') { take(); skip(); return; }
    if (k === 'ArrowDown') { take(); R.cursor = Math.min(cues().length - 1, R.cursor + 1); refresh(true); return; }
    if (k === 'ArrowUp') { take(); R.cursor = Math.max(0, R.cursor - 1); refresh(true); return; }
    if (k === 'Home') { take(); R.cursor = nextManual(0); refresh(true); return; }
    if (k === 'End') { take(); R.cursor = Math.max(0, cues().length - 1); refresh(true); return; }
  }, true);
  window.addEventListener('keyup', (e) => {
    const name = keyName(e).replace(/^(Shift\+|Alt\+)+/, ''), held = [...R.held.entries()].find(([n]) => n.replace(/^(Shift\+|Alt\+)+/, '') === name);
    if (!held) return; R.held.delete(held[0]); stopCue(held[1], Math.max(0.03, num(held[1].subs?.find((s) => s.type === 'audio')?.fadeOut)));
  }, true);
  window.addEventListener('blur', () => { if (S.view === 'show') { R.warn.focus = true; log('—', 'La ventana perdió el foco del teclado', '', true); } });
  window.addEventListener('focus', () => { R.warn.focus = false; });
  let outCount = null;
  navigator.mediaDevices?.addEventListener?.('devicechange', async () => {
    try {
      const n = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput').length;
      if (outCount != null && n < outCount) { R.warn.device = 'Se desconectó un dispositivo de audio. Revisa la interfaz: el show sigue con la salida disponible.'; log('—', 'Dispositivo de audio desconectado', '', true); toast('⚠ Se desconectó un dispositivo de audio'); }
      else if (outCount != null && n > outCount) { R.warn.device = ''; log('—', 'Dispositivo de audio conectado'); }
      outCount = n;
    } catch (e) { /* */ }
  });
  navigator.mediaDevices?.enumerateDevices?.().then((d) => { outCount = d.filter((x) => x.kind === 'audiooutput').length; }).catch(() => {});
  ctx.addEventListener?.('statechange', () => { if (ctx.state !== 'running' && R.inst.some((i) => !i.dead && i.end > ctx.currentTime)) log('—', 'El audio se detuvo (' + ctx.state + ')', '', true); });

  /* =================== acciones (AKAI, celular, OSC) =================== */
  const A = window.SonoraActions;
  if (A) {
    A.define('cue-go', { name: 'GO (siguiente cue)', group: 'Función', run: () => go() });
    A.define('cue-stopall', { name: 'STOP ALL (todo al instante)', group: 'Función', run: () => (window.SonoraProduction?.silenceAll ? SonoraProduction.silenceAll() : stopAll()) });
    A.define('cue-fade', { name: 'Fade All', group: 'Función', run: () => fadeAll() });
    A.define('cue-pause', { name: 'Pausa / reanudar todo', group: 'Función', run: () => pauseAll() });
    A.define('cue-skip', { name: 'Omitir la cue en espera', group: 'Función', run: () => skip() });
    A.define('cue-selected', { name: 'Go selected', group: 'Función', run: () => goSelected() });
    A.define('cue-repeat', { name: 'Repetir la última cue', group: 'Función', run: () => repeatLast() });
    A.define('cue-dialog', { name: 'Bajo diálogo (alternar)', group: 'Función', run: () => setDialog(!R.dialog) });
    A.define('cue-panic', { name: 'Pánico (cortar todo)', group: 'Función', run: () => window.SonoraProduction?.silenceAll?.() });
    A.define('cue-fire', { name: 'Disparar cue…', group: 'Función', arg: { type: 'select', label: 'Cue', options: () => cues().map((c) => [c.code, `${c.code} · ${c.effect}`]) }, run: (code) => fire(byCode(code), 'remoto') });
    A.defineControl?.('cue-master', { name: 'Función: máster', group: 'Función', get: () => (num(cfg()?.master.db) + 40) / 52, set: (v) => setMaster((m) => { m.db = Math.round((v * 52 - 40) * 2) / 2; }) });
  }

  SN.Views.show = { render };
  // Deshacer o un cambio de un compañero reemplaza los datos: lo que suena sigue sonando
  // (cada instancia guarda su sub-cue); solo se vuelve a enrutar y a dibujar.
  SN.Hooks.restored = ((prev) => () => {
    prev?.();
    R.inst.forEach((i) => { const c = byCode(i.code); if (c) { i.c = c; i.cue = c; } });
    if (!R.recovered && P()) {
      R.recovered = true;
      const code = cfg()?.standby, k = code ? cues().findIndex((c) => c.code === code) : -1;
      if (k > 0) { cursorNow = k; log(code, 'Recuperado tras recargar: en espera (no se disparó nada)', 'Sistema'); setTimeout(() => toast(`Función recuperada: en espera ${code}. No se disparó nada.`), 600); }
    }
    if (R.cursor > cues().length) R.cursor = nextManual(0);
    if (built) route();
    if (S.view === 'show') { const a = document.activeElement; if (a && $('#view-show')?.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) R.redraw = true; else render(); }
  })(SN.Hooks.restored);
  document.addEventListener('focusout', () => { if (R.redraw) { R.redraw = false; setTimeout(() => { if (S.view === 'show') render(); }, 0); } });

  window.SonoraCues = {
    R, Z, ZONES, render, fire, fireCue, go, goSelected, skip, stopAll, fadeAll, pauseAll, resumeAll, release, hibernate, resumeInst, stopInst, stopCue, setDialog,
    importShow, parseCsv, check, migrate, cfg, route, stateOf, renumber, saveVersion, meters, tap: () => { build(); return mon; },
    active: () => R.inst.filter((i) => !i.dead && i.end > ctx.currentTime),
  };
})();
