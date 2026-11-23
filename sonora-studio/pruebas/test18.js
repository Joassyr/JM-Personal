// Función · motor de cues: pruebas de aceptación (§11 de la especificación del Cue Engine)
const { chromium } = require('playwright');
const [URL, OUT, LONG] = process.argv.slice(2);
const dgram = require('dgram'); const got = []; const udp = dgram.createSocket('udp4'); udp.on('message', (m) => got.push(m)); udp.bind(10098);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const ESC = { zonas: { frente: '1-2', sub: '3' }, cues: [
  { id: 'Q1.00', descripcion: 'Ambiente AMB-01A (corte confiada)', escena: 'I', pagina: '1', disparo: 'Se abre el telón', activacion: 'manual', subcues: [{ tipo: 'audio', archivo: 'amb01a.wav', fade_in_s: 8, loop: { infinito: true }, salidas: [{ zona: 'frente', nivel_db: 0 }], nivel_db: -6 }] },
  { id: 'Q1.01', descripcion: 'Risa de Satanás', ejecucion: 'vivo', disparo: 'Cierre de la danza', subcues: [{ tipo: 'memo', texto: 'Risa en vivo: subir reverb de sala' }, { tipo: 'control_send', protocolo: 'OSC', mensaje: '/ch/01/mix/fader ,f 0.8' }] },
  { id: 'Q1.03', descripcion: 'Crecida', subcues: [{ tipo: 'audio', archivo: 'crecida.wav' }] },
  { id: 'Q1.04', descripcion: 'BOOM', disparo: '“Sin Dios”', subcues: [{ tipo: 'sfr', accion: 'stop', objetivo: 'Q1.03' }, { tipo: 'audio', archivo: 'boom.wav' }] },
  { id: 'Q1.06', descripcion: 'Eco P-ECO-01', subcues: [{ tipo: 'audio', archivo: 'eco.wav', loop: { infinito: true } }] },
  { id: 'Q1.07', descripcion: 'Apagar el eco', subcues: [{ tipo: 'sfr', accion: 'fade_out_stop', objetivo: 'Q1.06', tiempo_fade_override_s: 1 }] },
  { id: 'Q1.08', descripcion: 'Pasos', subcues: [{ tipo: 'audio', archivo: 'pasos.wav' }] },
  { id: 'Q1.09', descripcion: 'Destello', subcues: [{ tipo: 'audio', archivo: 'destello.wav' }] },
  { id: 'Q1.10', descripcion: 'Aparición (+4 s)', activacion: { tipo: 'auto_start', punto: 'despues_del_inicio', retardo_s: 4 }, subcues: [{ tipo: 'audio', archivo: 'aparicion.wav' }] },
  { id: 'Q1.11', descripcion: 'Golpe de mesa (respaldo)', activacion: { tipo: 'hotkey_trigger', tecla: 'G' }, subcues: [{ tipo: 'audio', archivo: 'golpe.wav' }] },
  { id: 'Q1.12', descripcion: 'AMB-01A → AMB-01B', subcues: [{ tipo: 'crossfade', saliente: 'Q1.00', entrante: 'Q1.12B', duracion_s: 6 }] },
  { id: 'Q1.12B', descripcion: 'AMB-01B (inquieta)', activacion: { tipo: 'call_cue' }, subcues: [{ tipo: 'audio', archivo: 'amb01b.wav', loop: { infinito: true }, nivel_db: -6 }] },
  { id: 'ST-02', descripcion: 'Alerta del Vigía: stinger + cama de pulso', subcues: [{ tipo: 'audio', archivo: 'stinger.wav' }, { tipo: 'audio', archivo: 'pulso.wav', inicio: 'tras_anterior', loop: { infinito: true }, nivel_db: -6 }] },
  { id: 'FX-45', descripcion: 'Golpe del choque', escena: 'XI', subcues: [{ tipo: 'audio', archivo: 'golpe45.wav' }] },
  { id: 'FX-46', descripcion: 'Silencio absoluto', escena: 'XI', subcues: [{ tipo: 'sfr', accion: 'panic' }] },
  { id: 'FX-47', descripcion: 'Llanto de Jesús', escena: 'XII', activacion: { tipo: 'auto_start', punto: 'despues_del_inicio', retardo_s: 2 }, subcues: [{ tipo: 'audio', archivo: 'llanto.wav' }] },
  { id: 'Q-MISS', descripcion: 'Cue con archivo faltante', subcues: [{ tipo: 'audio', archivo: 'NO_EXISTE.wav' }] },
] };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1500, height: 920 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message + ' @ ' + (e.stack || '').split('\n')[1])); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.goto(URL); await p.waitForSelector('#auth-form');
  await p.fill('input[name=name]', 'Joás'); await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123');
  await p.click('#auth-form button[type=submit]'); await p.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(500);
  await p.keyboard.press('7'); await p.waitForTimeout(300);
  const sleep = (ms) => p.waitForTimeout(ms);
  const sr = await p.evaluate(async (ESC) => {
    const ctx = Sonora.ctx, sr = ctx.sampleRate;
    window.tone = (name, secs, f, amp = 0.3) => { const n = Math.round(secs * sr), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = amp * Math.sin(2 * Math.PI * f * i / sr); return Sonora.addBuffer(name, buf, 'Pruebas', true); };
    [['amb01a.wav', 2, 200], ['amb01b.wav', 2, 250], ['crecida.wav', 6, 500], ['boom.wav', 1, 700], ['eco.wav', 1, 900], ['pasos.wav', 0.5, 1100], ['destello.wav', 0.3, 1500], ['aparicion.wav', 0.3, 1800], ['golpe.wav', 0.2, 600], ['stinger.wav', 1, 400], ['pulso.wav', 0.5, 300], ['golpe45.wav', 0.5, 350], ['llanto.wav', 1, 450]].forEach(([n, s, f]) => tone(n, s, f));
    const REC = 'class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.buf=[];this.t0=0;this.port.onmessage=(e)=>{if(e.data==="start"){this.on=true;this.buf=[];this.t0=currentTime}else{this.port.postMessage({t0:this.t0,data:Float32Array.from(this.buf)});this.on=false}}}process(i){const x=i[0]&&i[0][0];if(this.on&&x){for(let k=0;k<x.length;k++)this.buf.push(x[k])}else if(this.on&&!x){for(let k=0;k<128;k++)this.buf.push(0)}return true}}registerProcessor("sonora-rec-cues",R)';
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([REC], { type: 'text/javascript' })));
    window.rec = new AudioWorkletNode(ctx, 'sonora-rec-cues', { channelCount: 2, channelCountMode: 'explicit' }); SonoraCues.tap().connect(window.rec); const z = ctx.createGain(); z.gain.value = 0; window.rec.connect(z); z.connect(ctx.destination);
    window.recStart = () => window.rec.port.postMessage('start');
    window.recStop = () => new Promise((r) => { window.rec.port.onmessage = (e) => r(e.data); window.rec.port.postMessage('stop'); });
    window.amp = (d, a, z, f) => { let re = 0, im = 0; for (let i = a; i < z; i++) { re += d[i] * Math.cos(2 * Math.PI * f * i / sr); im += d[i] * Math.sin(2 * Math.PI * f * i / sr); } return 2 * Math.hypot(re, im) / (z - a); };
    window.at = (rec, t) => Math.round((t - rec.t0) * sr);
    window.onset = (d, from, thr = 0.02) => { for (let i = Math.max(1, from); i < d.length; i++) if (Math.abs(d[i]) > thr) return i; return -1; };
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.C = (code) => Sonora.S.production.cues.find((c) => c.code === code);
    SonoraCues.importShow(ESC, 'replace');
    return sr;
  }, ESC);
  console.log('frecuencia de muestreo', sr);

  console.log('— Importar el guion técnico (JSON)');
  const r0 = await p.evaluate(() => {
    const cs = Sonora.S.production.cues, R = SonoraCues.R;
    return { n: cs.length, cursor: cs[R.cursor]?.code, q110: cs.find((c) => c.code === 'Q1.10').act, st02: C('ST-02').subs.map((s) => s.after), xf: C('Q1.12').subs[0].type, hk: C('Q1.11').act, warn: document.querySelector('.cx-warn')?.textContent || '' };
  });
  ok('se importan las 17 cues con su activación y sub-cues', r0.n === 17 && r0.q110.type === 'auto' && r0.q110.delay === 4 && r0.xf === 'xfade' && r0.hk.key === 'G' && r0.st02[1] === 'prev', r0);
  ok('al abrir avisa del archivo faltante', /Archivos faltantes.*Q-MISS.*NO_EXISTE/.test(r0.warn), r0.warn.slice(0, 120));

  console.log('— 5 · Cadena de la Escena I');
  await p.click('.cx-timers');
  const r5a = await p.evaluate(async () => {
    recStart(); const t0 = Sonora.ctx.currentTime;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    const F = SonoraCues.R.inst.find((i) => i.code === 'Q1.00'); await wait(8600);
    const rec = await recStop(), d = rec.data, s = F.t0;
    const a = (t) => amp(d, at(rec, s + t), at(rec, s + t + 0.1), 200);
    return { a2: a(1.95), a4: a(3.95), a85: a(8.3), full: 0.3 * Sonora.dbToGain(-6) * Math.SQRT1_2, cursor: C(Sonora.S.production.cues[SonoraCues.R.cursor].code).code, lat: +((s - t0) * 1000).toFixed(1) };
  });
  ok('Q1.00 entra con fade-in de 8 s al nivel base (−6 dB)', Math.abs(r5a.a2 / r5a.full - 0.25) < 0.04 && Math.abs(r5a.a4 / r5a.full - 0.5) < 0.04 && Math.abs(r5a.a85 / r5a.full - 1) < 0.04, r5a);
  ok('GO mueve la espera a la siguiente cue manual y dispara en < 10 ms', r5a.cursor === 'Q1.01' && r5a.lat < 10, { cursor: r5a.cursor, ms: r5a.lat });
  const r5b = await p.evaluate(async () => {
    SonoraCues.go(); await wait(250);
    return { memo: SonoraCues.R.memo?.text, osc: SonoraCues.R.log.some((l) => /simulada.*\/ch\/01\/mix\/fader/.test(l.text)), live: !!document.querySelector('.cx-standby.live') || C('Q1.01').exec === 'Vivo', cursor: Sonora.S.production.cues[SonoraCues.R.cursor].code };
  });
  ok('cue en vivo: memo visible y envío a la consola en modo simulado (solo registro)', r5b.memo && r5b.osc && r5b.cursor === 'Q1.03', r5b);
  const r5c = await p.evaluate(async () => {
    recStart(); SonoraCues.go(); await wait(700); SonoraCues.go(); const t4 = SonoraCues.R.inst.find((i) => i.code === 'Q1.04').t0; await wait(400);
    const rec = await recStop(), d = rec.data;
    return { before: amp(d, at(rec, t4 - 0.2), at(rec, t4 - 0.05), 500), after: amp(d, at(rec, t4 + 0.015), at(rec, t4 + 0.2), 500), boom: amp(d, at(rec, t4 + 0.02), at(rec, t4 + 0.2), 700) };
  });
  ok('Q1.03 (crecida) cortada en seco por Q1.04 (BOOM), sin cola', r5c.before > 0.2 && r5c.after < 0.003 && r5c.boom > 0.2, r5c);
  const r5d = await p.evaluate(async () => {
    recStart(); SonoraCues.go(); await wait(600); SonoraCues.go(); const t7 = Sonora.ctx.currentTime; await wait(1600);
    const rec = await recStop(), d = rec.data;
    return { pre: amp(d, at(rec, t7 - 0.2), at(rec, t7 - 0.02), 900), mid: amp(d, at(rec, t7 + 0.45), at(rec, t7 + 0.55), 900), post: amp(d, at(rec, t7 + 1.05), at(rec, t7 + 1.2), 900), alive: SonoraCues.R.inst.some((i) => !i.dead && i.code === 'Q1.06') };
  });
  ok('Q1.07 apaga el eco en 1 s', r5d.pre > 0.2 && Math.abs(r5d.mid / r5d.pre - 0.5) < 0.12 && r5d.post < 0.003 && !r5d.alive, r5d);

  console.log('— 2 y 3 · Independencia y precisión del auto-start (+4 s)');
  const r3 = await p.evaluate(async () => {
    SonoraCues.stopAll('prueba'); await wait(300); SonoraCues.go(); // Q1.08 pasos
    await wait(700);
    recStart(); SonoraCues.go(); const t9 = SonoraCues.R.inst.find((i) => i.code === 'Q1.09').t0;
    const b0 = performance.now(); while (performance.now() - b0 < 5000) { /* interfaz congelada 5 s: el auto-start cae dentro */ }
    await wait(300);
    const rec = await recStop(), d = rec.data;
    const o9 = onset(d, at(rec, t9) - 50), o10 = onset(d, at(rec, t9 + 3.9));
    const f10 = amp(d, o10 + 10, o10 + 1000, 1800);
    return { dms: +(((o10 - o9) / Sonora.ctx.sampleRate - 4) * 1000).toFixed(3), f10: +f10.toFixed(3) };
  });
  ok('con la interfaz congelada 5 s, el auto-start +4 s sonó a tiempo', Math.abs(r3.dms) <= 1 && r3.f10 > 0.2, r3);
  const r3b = await p.evaluate(async () => {
    const SC = SonoraCues; Sonora.S.production.showCfg.master.mute = true; SC.route();
    const c9 = C('Q1.09'), diffs = []; let base = Sonora.ctx.currentTime + 0.2;
    for (let k = 0; k < 100; k++) {
      const F = SC.fireCue(c9, base + k * 0.0371, 'prueba');
      const i10 = SC.R.inst.filter((i) => i.code === 'Q1.10').pop();
      diffs.push((i10.t0 - F.t0) * 1000 - 4000);
    }
    SC.stopAll('prueba'); Sonora.S.production.showCfg.master.mute = false; SC.route();
    return { maxErrMs: Math.max(...diffs.map(Math.abs)), n: diffs.length };
  });
  ok('100 repeticiones: el +4 s se agenda en el reloj del audio con error < 1 ms', r3b.n === 100 && r3b.maxErrMs < 1, r3b);

  console.log('— 1 · Carga: 12 archivos a la vez con fades');
  const r1 = await p.evaluate(async (long) => {
    const SC = SonoraCues, list = Sonora.S.production.cues, secs = long ? 600 : 8;
    const fr = [310, 370, 430, 490, 550, 610, 670, 730, 790, 850, 910, 970];
    fr.forEach((f, k) => { tone('carga' + k, 4, f, 0.04); list.push({ code: 'L' + k, effect: 'Carga ' + k, scene: 'Z', enabled: true, act: { type: 'callable' }, subs: [{ type: 'audio', file: 'carga' + k, loop: { on: true, start: 0, end: 0, count: 0 }, fadeIn: 1 + k * 0.1, fadeOut: 0.5, outs: [{ zone: 'frente', db: 0, pan: 0 }], db: 0 }], _v: 2 }); });
    recStart(); const t0 = Sonora.ctx.currentTime; fr.forEach((f, k) => SC.fire(SC.R && list.find((c) => c.code === 'L' + k), 'carga'));
    let late = 0, last = performance.now(); const iv = setInterval(() => { const n = performance.now(); late = Math.max(late, n - last - 50); last = n; }, 50);
    await wait(secs * 1000);
    clearInterval(iv);
    const n = SC.R.inst.filter((i) => !i.dead && /^L\d+$/.test(i.code)).length;
    list.filter((c) => /^L\d+$/.test(c.code)).forEach((c) => SC.stopCue(c, 0.5));
    await wait(700);
    const rec = await recStop(), d = rec.data, sr = Sonora.ctx.sampleRate;
    const bound = fr.reduce((a, f) => a + 2 * Math.PI * f * 0.04 / sr, 0) * 1.05;
    let maxD = 0; for (let i = at(rec, t0 + 0.05); i < at(rec, t0 + secs); i++) maxD = Math.max(maxD, Math.abs(d[i] - d[i - 1]));
    const w = []; for (let t = 2.5; t < secs - 0.2; t += 0.25) { let s = 0; const a = at(rec, t0 + t), z = a + Math.round(0.25 * sr); for (let i = a; i < z; i++) s += d[i] * d[i]; w.push(Math.sqrt(s / (z - a))); }
    list.splice(list.findIndex((c) => c.code === 'L0'), 12);
    return { n, maxD: +maxD.toFixed(4), bound: +bound.toFixed(4), rmsMin: +Math.min(...w).toFixed(4), rmsMax: +Math.max(...w).toFixed(4), lateMs: Math.round(late), secs };
  }, !!LONG);
  ok(`12 sonidos a la vez durante ${r1.secs} s: sin clics ni cortes`, r1.n === 12 && r1.maxD <= r1.bound && r1.rmsMin > 0.6 * r1.rmsMax, r1);
  ok('la interfaz no se bloquea (retraso máximo del temporizador < 100 ms)', r1.lateMs < 100, r1.lateMs);

  console.log('— 4 · Bucle sin costura (sample-accurate) y Loop Release');
  const r4 = await p.evaluate(async (long) => {
    const ctx = Sonora.ctx, sr = ctx.sampleRate, n = Math.round(0.5 * sr), buf = ctx.createBuffer(1, n, sr), dd = buf.getChannelData(0);
    const ls = Math.round(0.1 * sr), le = Math.round(0.35 * sr); dd[ls] = 0.9; dd[Math.round(0.45 * sr)] = 0.5;
    const id = Sonora.addBuffer('marcas.wav', buf, 'Pruebas', true);
    const list = Sonora.S.production.cues;
    list.push({ code: 'LOOP', effect: 'Bucle de prueba', enabled: true, act: { type: 'callable' }, subs: [{ type: 'audio', bufferId: id, src: 'own', loop: { on: true, start: ls / sr, end: le / sr, count: 0 }, outs: [{ zone: 'frente', db: 0, pan: 0 }], db: 0 }], _v: 2 });
    list.push({ code: 'LOOP3', effect: 'Bucle ×3', enabled: true, act: { type: 'callable' }, subs: [{ type: 'audio', bufferId: id, src: 'own', loop: { on: true, start: ls / sr, end: le / sr, count: 3 }, outs: [{ zone: 'frente', db: 0, pan: 0 }], db: 0 }], _v: 2 });
    const secs = long ? 600 : 6;
    recStart(); const F = SonoraCues.fire(C('LOOP'), 'prueba'); await wait(secs * 1000);
    const i = F.insts[0]; SonoraCues.release(i); const end = i.end; await wait(Math.max(0, (end - ctx.currentTime) * 1000) + 300);
    const rec = await recStop(), d = rec.data, peaks = [];
    for (let k = 0; k < d.length; k++) if (d[k] > 0.55) peaks.push(k);
    const gaps = peaks.slice(1).map((v, k) => v - peaks[k]);
    const half = []; for (let k = 0; k < d.length; k++) if (d[k] > 0.3 && d[k] < 0.4) half.push(k);
    recStart(); const F3 = SonoraCues.fire(C('LOOP3'), 'prueba'); await wait(1300);
    const r3 = await recStop(); let n3 = 0; for (let k = 0; k < r3.data.length; k++) if (r3.data[k] > 0.55) n3++;
    let mx = 0, mxi = 0; for (let k = 0; k < d.length; k++) if (Math.abs(d[k]) > mx) { mx = Math.abs(d[k]); mxi = k; }
    return { mx, mxi, len: d.length, nI: F.insts.length, L: le - ls, loops: peaks.length, gapsOk: gaps.every((g) => g === le - ls), gapSet: [...new Set(gaps)], tail: half.length === 1 && half[0] > peaks[peaks.length - 1], dead: i.dead || i.end < ctx.currentTime, n3, end3: +(F3.insts[0].end - F3.t0).toFixed(4), secs };
  }, !!LONG);
  ok(`bucle de ${r4.secs} s: cada vuelta exactamente a ${r4.L} muestras, sin hueco`, r4.loops > 10 && r4.gapsOk, { loops: r4.loops, gaps: r4.gapSet });
  ok('Loop Release: termina la vuelta y sigue hasta el final del archivo', r4.tail && r4.dead, r4);
  ok('bucle de 3 vueltas: 3 pasadas y sigue al final (0,1 + 3×0,25 + 0,15 = 1,0 s)', r4.n3 === 3 && Math.abs(r4.end3 - 1.0) < 1e-3, { n3: r4.n3, end3: r4.end3 });

  console.log('— 5 (cont.) · Crossfade 6 s y ST-02 con un solo GO');
  const r5e = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues;
    SC.stopAll('prueba'); await wait(100);
    SC.fire(C('Q1.00'), 'prueba', { fadeIn: 0.01 }); await wait(300);
    recStart(); SC.R.sel = 'ST-02'; SC.goSelected(); const st = SC.R.inst.find((i) => i.code === 'ST-02').t0;
    await wait(1500);
    SC.R.cursor = list.findIndex((c) => c.code === 'Q1.12'); SC.go(); const tx = Sonora.ctx.currentTime;
    await wait(6400);
    const rec = await recStop(), d = rec.data, sr = Sonora.ctx.sampleRate;
    const k = at(rec, st + 1.0); let maxD = 0; for (let i = k - 200; i < k + 200; i++) maxD = Math.max(maxD, Math.abs(d[i] - d[i - 1]));
    let zero = 0; for (let i = k - 100; i < k + 100; i++) if (Math.abs(d[i]) < 1e-6 && Math.abs(d[i - 1]) < 1e-6) zero++;
    return {
      bedOn: amp(d, at(rec, st + 1.01), at(rec, st + 1.2), 300), stEnd: amp(d, at(rec, st + 1.01), at(rec, st + 1.2), 400),
      a_mid: amp(d, at(rec, tx + 2.9), at(rec, tx + 3.1), 200), b_mid: amp(d, at(rec, tx + 2.9), at(rec, tx + 3.1), 250),
      a_end: amp(d, at(rec, tx + 6.1), at(rec, tx + 6.3), 200), b_end: amp(d, at(rec, tx + 6.1), at(rec, tx + 6.3), 250), bed_end: amp(d, at(rec, tx + 6.1), at(rec, tx + 6.3), 300),
      full: 0.3 * Sonora.dbToGain(-6) * Math.SQRT1_2, zero, maxD: +maxD.toFixed(4),
    };
  });
  ok('ST-02: el stinger y la cama de pulso con un solo GO, sin hueco', r5e.bedOn > 0.1 && r5e.stEnd < 0.003 && r5e.zero === 0, r5e);
  ok('Q1.12 cruza AMB-01A → AMB-01B en 6 s', Math.abs(r5e.a_mid / r5e.full - 0.5) < 0.1 && Math.abs(r5e.b_mid / r5e.full - 0.5) < 0.1 && r5e.a_end < 0.003 && Math.abs(r5e.b_end / r5e.full - 1) < 0.06, r5e);
  ok('…sin detener nada más (la cama de ST-02 sigue)', r5e.bed_end > 0.1, r5e.bed_end);

  console.log('— 6 · Cadena del nacimiento: FX-45 → FX-46 PÁNICO → silencio → FX-47');
  const r6 = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues;
    SC.R.cursor = list.findIndex((c) => c.code === 'FX-45');
    recStart(); SC.go(); await wait(300); SC.go(); const t46 = SC.R.inst.find((i) => i.code === 'FX-47').t0 - 2;
    const t47 = t46 + 2; await wait(3500);
    const rec = await recStop(), d = rec.data; let mx = 0;
    for (let i = at(rec, t46 + 0.02); i < at(rec, t47 - 0.002); i++) mx = Math.max(mx, Math.abs(d[i]));
    const o = onset(d, at(rec, t47) - 100);
    return { dbfs: mx ? +(20 * Math.log10(mx)).toFixed(1) : -Infinity, onsetMs: +((o - at(rec, t47)) / Sonora.ctx.sampleRate * 1000).toFixed(3), llanto: amp(d, o + 10, o + 40000, 450), otros: amp(d, o + 10, o + 40000, 250) + amp(d, o + 10, o + 40000, 300) };
  });
  ok('silencio real después del PÁNICO (< −90 dBFS) aunque sonaban ambiente y cama', r6.dbfs < -90, r6.dbfs);
  ok('FX-47 (llanto) entra limpio y a tiempo, sin nada más', Math.abs(r6.onsetMs) <= 1 && r6.llanto > 0.2 && r6.otros < 0.003, r6);

  const r6b = await p.evaluate(async () => {
    const SC = SonoraCues; SC.stopAll('prueba'); await wait(150);
    SC.fire(C('ST-02'), 'prueba'); await wait(300); SC.fire(C('FX-46'), 'prueba'); await wait(1200);
    const bed = SC.R.inst.some((i) => !i.dead && i.code === 'ST-02' && i.end > Sonora.ctx.currentTime);
    SC.stopAll('prueba'); return { bed };
  });
  ok('PÁNICO durante el stinger: la cama encadenada ya no entra', !r6b.bed, r6b);

  console.log('— 7 · Omitir y espera');
  await p.click('.cx-timers');
  const r7 = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues; SC.stopAll('prueba');
    SC.R.cursor = list.findIndex((c) => c.code === 'Q1.07'); SC.render(); await wait(100);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', bubbles: true }));
    const cur = list[SC.R.cursor].code, st = ['Q1.07', 'Q1.08'].map((c) => SC.stateOf(C(c), list.indexOf(C(c))));
    SC.go(); await wait(100); const i10 = SC.R.inst.find((i) => i.code === 'Q1.10'), i9 = SC.R.inst.find((i) => i.code === 'Q1.09');
    return { cur, st, d: i10 && i9 ? +((i10.t0 - i9.t0)).toFixed(6) : null, sched: SC.stateOf(C('Q1.10'), list.indexOf(C('Q1.10'))) };
  });
  ok('S omite Q1.07 y Q1.08 y la espera pasa a Q1.09', r7.cur === 'Q1.09' && r7.st.join() === 'skipped,skipped', r7);
  ok('…y el siguiente auto-start sigue funcionando (Q1.10 agendada a +4 s)', r7.d === 4 && r7.sched === 'scheduled', r7);

  console.log('— Operación: pausa, hibernar, exclusiva, confirmación, teclas, nivel, invocar, ir a');
  const r8 = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues, ctx = Sonora.ctx; SC.stopAll('prueba'); await wait(50);
    // pausa todo: un auto-start pendiente conserva su distancia
    const F = SC.fire(C('Q1.09'), 'prueba'); const i10 = SC.R.inst.filter((i) => i.code === 'Q1.10' && !i.dead).pop(); const due = i10.t0;
    await wait(1000); SC.pauseAll(); const pausedState = SC.stateOf(C('Q1.10'), list.indexOf(C('Q1.10'))); await wait(1500); const tRes = ctx.currentTime; SC.resumeAll();
    const shift = +(i10.t0 - due).toFixed(2);
    SC.stopAll('prueba');
    // hibernar y reanudar el ambiente
    const H = SC.fire(C('Q1.00'), 'prueba', { fadeIn: 0.01 }).insts[0]; await wait(400); SC.hibernate(H); await wait(200); const hib = SC.stateOf(C('Q1.00'), 0); SC.resumeInst(H); await wait(200); const back = SC.stateOf(C('Q1.00'), 0);
    // cambio de nivel sobre lo que suena
    C('Q1.12').subs.push({ type: 'level', target: { kind: 'cue', codes: ['Q1.00'] }, db: -26, dur: 0.5, curve: 'lin', rel: 0 }); C('Q1.12').subs[0].off = true;
    SC.fire(C('Q1.12'), 'prueba'); await wait(700); const lvl = H.lvl; C('Q1.12').subs.pop(); C('Q1.12').subs[0].off = false;
    SC.stopAll('prueba');
    // exclusiva y confirmación
    C('Q1.03').exclusive = true; SC.R.cursor = list.findIndex((c) => c.code === 'Q1.03'); SC.R.lastGo = 0; SC.go(); await wait(250);
    const cur1 = SC.R.cursor; SC.R.lastGo = 0; SC.go(); const blocked = SC.R.cursor === cur1 && !SC.R.inst.some((i) => i.code === 'Q1.04' && !i.dead);
    SC.R.lastGo = 0; SC.go({ force: true }); const forced = SC.R.inst.some((i) => i.code === 'Q1.04' && !i.dead); C('Q1.03').exclusive = false; SC.stopAll('prueba');
    C('Q1.08').confirm = true; SC.R.cursor = list.findIndex((c) => c.code === 'Q1.08'); SC.R.lastGo = 0; SC.go(); const armed = SC.R.arm === 'Q1.08' && !SC.R.inst.some((i) => i.code === 'Q1.08' && !i.dead); await wait(250); SC.go(); const fired = SC.R.inst.some((i) => i.code === 'Q1.08' && !i.dead); C('Q1.08').confirm = false;
    // invocar con parámetro y protección circular
    list.push({ code: 'CALLEE', effect: 'Invocable', enabled: true, act: { type: 'callable', params: [{ name: 'nivel', def: '-3' }] }, subs: [{ type: 'audio', file: 'golpe.wav', db: '$nivel', outs: [{ zone: 'frente', db: 0, pan: 0 }] }], _v: 2 });
    list.push({ code: 'CALLER', effect: 'Invoca', enabled: true, act: { type: 'callable' }, subs: [{ type: 'call', cue: 'CALLEE', args: ['-12', '', '', ''], rel: 0 }], _v: 2 });
    list.push({ code: 'LOOPA', effect: 'A', enabled: true, act: { type: 'callable' }, subs: [{ type: 'call', cue: 'LOOPB', args: [] }], _v: 2 }, { code: 'LOOPB', effect: 'B', enabled: true, act: { type: 'callable' }, subs: [{ type: 'call', cue: 'LOOPA', args: [] }], _v: 2 });
    SC.fire(C('CALLER'), 'prueba'); const ci = SC.R.inst.find((i) => i.code === 'CALLEE' && !i.dead); const calledDb = ci ? +(20 * Math.log10(ci.lvl)).toFixed(2) : null;
    SC.fire(C('LOOPA'), 'prueba'); const circ = SC.R.log.some((l) => l.code === 'LOOPA' && /circular/.test(l.text));
    list.push({ code: 'GOTO', effect: 'Ir a', enabled: true, act: { type: 'callable' }, subs: [{ type: 'goto', cue: 'FX-45', play: false, rel: 0 }], _v: 2 });
    SC.fire(C('GOTO'), 'prueba'); await wait(50); const gotoCur = list[SC.R.cursor].code;
    SC.stopAll('prueba');
    return { pausedState, shift, resumedAt: +(tRes).toFixed(1), hib, back, lvlDb: +(20 * Math.log10(lvl)).toFixed(1), blocked, forced, armed, fired, calledDb, circ, gotoCur };
  });
  ok('Pausa todo congela un auto-start pendiente y al reanudar conserva su distancia', r8.pausedState === 'paused' && r8.shift >= 1.4 && r8.shift <= 1.7, r8);
  ok('Hibernar y reanudar una cue', r8.hib === 'hibernating' && r8.back === 'playing', { hib: r8.hib, back: r8.back });
  ok('Level change baja lo que suena al nivel pedido', r8.lvlDb === -26, r8.lvlDb);
  ok('cue exclusiva bloquea GO; Ctrl+Espacio lo fuerza', r8.blocked && r8.forced, r8);
  ok('confirmación: el primer GO arma, el segundo dispara', r8.armed && r8.fired, r8);
  ok('invocar con parámetro ($nivel = −12 dB) y bloqueo de llamada circular', r8.calledDb === -12 && r8.circ, r8);
  ok('Ir a: mueve la espera', r8.gotoCur === 'FX-45', r8.gotoCur);

  const r9 = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues;
    list.push({ code: 'HK-T', effect: 'Toggle', enabled: true, act: { type: 'hotkey', key: 'T', mode: 'toggle', bank: 1 }, subs: [{ type: 'audio', file: 'amb01a.wav', loop: { on: true, start: 0, end: 0, count: 0 }, outs: [{ zone: 'frente', db: 0, pan: 0 }] }], _v: 2 });
    list.push({ code: 'HK-N', effect: 'Nota', enabled: true, act: { type: 'hotkey', key: 'N', mode: 'note', bank: 1 }, subs: [{ type: 'audio', file: 'amb01b.wav', loop: { on: true, start: 0, end: 0, count: 0 }, outs: [{ zone: 'frente', db: 0, pan: 0 }] }], _v: 2 });
    list.push({ code: 'HK-S', effect: 'Choca', enabled: true, act: { type: 'hotkey', key: 'S', mode: 'trigger', bank: 1 }, subs: [], _v: 2 });
    SC.render(); await wait(100);
    const key = (type, k) => document.dispatchEvent(new KeyboardEvent(type, { key: k.toLowerCase(), code: 'Key' + k, bubbles: true }));
    const on = (c) => SC.R.inst.some((i) => !i.dead && i.code === c && i.end > Sonora.ctx.currentTime);
    key('keydown', 'G'); await wait(60); const g = on('Q1.11');
    key('keydown', 'T'); await wait(60); const t1 = on('HK-T'); key('keyup', 'T'); key('keydown', 'T'); await wait(120); const t2 = on('HK-T');
    key('keydown', 'N'); await wait(100); const n1 = on('HK-N'); key('keyup', 'N'); await wait(150); const n2 = on('HK-N');
    const conflict = SC.check().keys.some((x) => /HK-S/.test(x));
    list.splice(list.findIndex((c) => c.code === 'HK-S'), 1);
    SC.stopAll('prueba');
    return { g, t1, t2, n1, n2, conflict };
  });
  ok('teclas rápidas: disparo (G), alternar (T) y mientras se mantiene (N)', r9.g && r9.t1 && !r9.t2 && r9.n1 && !r9.n2, r9);
  ok('detecta el conflicto con un atajo de la función (S)', r9.conflict);

  console.log('— Consola: OSC real a la X32 (aquí, un receptor local)');
  await p.evaluate(async () => {
    await SonoraCollab.api('/api/console', { method: 'POST', body: JSON.stringify({ host: '127.0.0.1', port: 10098, model: 'x32' }) });
    Sonora.S.production.showCfg.simulate = false; SonoraCues.fire(C('Q1.01'), 'prueba'); await wait(400); Sonora.S.production.showCfg.simulate = true;
  });
  await sleep(300);
  const addr = got.map((m) => m.toString('latin1').split('\0')[0]);
  ok('con la consola en «real», la cue envía el OSC', addr.includes('/ch/01/mix/fader'), addr);

  console.log('— 8 · Fallos simulados');
  const r10 = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues;
    SC.R.cursor = list.findIndex((c) => c.code === 'Q-MISS'); SC.go(); await wait(250);
    const miss = SC.stateOf(C('Q-MISS'), list.indexOf(C('Q-MISS')));
    window.dispatchEvent(new Event('blur')); await wait(250); const focus = [...document.querySelectorAll('.cx-w.red')].some((x) => /foco/.test(x.textContent));
    window.dispatchEvent(new Event('focus'));
    const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices); let fake = 3;
    navigator.mediaDevices.enumerateDevices = async () => Array.from({ length: fake }, (_, k) => ({ kind: 'audiooutput', deviceId: 'd' + k }));
    navigator.mediaDevices.dispatchEvent(new Event('devicechange')); await wait(100); fake = 2; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); await wait(250);
    const dev = [...document.querySelectorAll('.cx-w.red')].some((x) => /desconectó/.test(x.textContent));
    navigator.mediaDevices.enumerateDevices = real;
    SC.fire(C('Q1.00'), 'prueba'); await wait(100); await Sonora.ctx.suspend(); await wait(250);
    const stopped = [...document.querySelectorAll('.cx-w.red')].some((x) => /audio está detenido/.test(x.textContent));
    await Sonora.ctx.resume(); SC.stopAll('prueba'); SC.R.warn.device = '';
    return { miss, focus, dev, stopped, alive: !!document.querySelector('.cx-list') };
  });
  ok('archivo faltante: la cue queda en error y el show sigue', r10.miss === 'error' && r10.alive, r10);
  ok('pérdida de foco del teclado: barra roja', r10.focus);
  ok('dispositivo de audio desconectado: barra roja', r10.dev);
  ok('audio detenido por el sistema: aviso para reanudar', r10.stopped);

  console.log('— Edición: renumerar, modo función, registro, Esc / Shift+Esc');
  const r11 = await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues;
    window.prompt = (() => { const a = ['Z.', '0', '1']; return () => a.shift(); })();
    SC.renumber([C('Q1.03'), C('Q1.04')]);
    const ref = C('Z.01')?.subs[0].target.codes[0];
    Sonora.S.production.showCfg.locked = true; SC.R.sel = 'Z.00'; SC.render(); await wait(100);
    const lockedInputs = [...document.querySelectorAll('.cx-insp input:not([type=range])')].every((i) => i.disabled) && document.querySelector('.cue-list-head button:last-child').disabled;
    Sonora.S.production.showCfg.locked = false; SC.render();
    SC.fire(C('Q1.00'), 'prueba', { fadeIn: 0.01 }); await wait(150);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', shiftKey: true, bubbles: true })); await wait(100);
    const fading = SC.stateOf(C('Q1.00'), 0); await wait(1300); const gone = !SC.R.inst.some((i) => !i.dead && i.code === 'Q1.00');
    SC.fire(C('Q1.00'), 'prueba', { fadeIn: 0.01 }); await wait(150);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); await wait(400); const stopAll = !SC.R.inst.some((i) => !i.dead && i.code === 'Q1.00');
    return { ref, lockedInputs, fading, gone, stopAll, log: SC.R.log.length, manual: SC.R.log.filter((l) => l.how === 'GO').length };
  });
  ok('renumerar actualiza las referencias (Q1.04 sigue cortando a la antigua Q1.03)', r11.ref === 'Z.00', r11.ref);
  ok('modo función: la lista no se puede editar', r11.lockedInputs);
  ok('Shift+Esc = Fade All (1 s); Esc = STOP ALL', r11.fading === 'fading' && r11.gone && r11.stopAll, r11);
  ok('registro de eventos con hora, cue y si fue manual o automático', r11.log > 20 && r11.manual > 5, { log: r11.log, manual: r11.manual });

  await p.evaluate(async () => {
    const SC = SonoraCues, list = Sonora.S.production.cues; SC.stopAll('prueba');
    ['CALLEE', 'CALLER', 'LOOPA', 'LOOPB', 'GOTO', 'HK-T', 'HK-N', 'LOOP', 'LOOP3'].forEach((c) => { const k = list.findIndex((x) => x.code === c); if (k >= 0) list.splice(k, 1); });
    SC.R.cursor = list.findIndex((c) => c.code === 'Q1.06'); SC.R.sel = 'ST-02'; SC.R.log = SC.R.log.filter((l) => !/prueba|carga/.test(l.how));
    SC.fire(C('Q1.00'), 'GO', { fadeIn: 0.01 }); SC.fire(C('ST-02'), 'GO'); SC.render();
  });
  await sleep(1500); await p.screenshot({ path: OUT + '/funcion-cues.png' });
  await p.evaluate(() => { SonoraCues.R.side = 'out'; SonoraCues.render(); }); await sleep(600); await p.screenshot({ path: OUT + '/funcion-salidas.png' });
  await p.evaluate(() => { SonoraCues.stopAll('prueba'); SonoraCues.R.side = 'insp'; });
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  udp.close(); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
