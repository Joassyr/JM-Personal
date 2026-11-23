// Live v2 · pruebas de aceptación (§20 de la especificación, las que se pueden en un navegador sin hardware)
const { chromium } = require('playwright');
const [URL, OUT] = process.argv.slice(2);
const dgram = require('dgram'); const got = []; const udp = dgram.createSocket('udp4'); udp.on('message', (m) => got.push(m)); udp.bind(10099);
const oscStr = (buf, off) => { let e = off; while (buf[e] !== 0) e++; return [buf.toString('utf8', off, e), (e + 4) & ~3]; };
const parseOsc = (buf) => { let [addr, off] = oscStr(buf, 0); let tags; [tags, off] = oscStr(buf, off); const args = []; for (const t of tags.slice(1)) { if (t === 'i') { args.push(buf.readInt32BE(off)); off += 4; } else if (t === 'f') { args.push(buf.readFloatBE(off)); off += 4; } else { let v; [v, off] = oscStr(buf, off); args.push(v); } } return [{ addr, args, tags }]; };
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message + ' @ ' + (e.stack || '').split('\n')[1])); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.goto(URL); await p.waitForSelector('#auth-form');
  await p.fill('input[name=name]', 'Joás'); await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123');
  await p.click('#auth-form button[type=submit]'); await p.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(500);
  await p.keyboard.press('8'); await p.waitForTimeout(300);
  // utilidades en la página: canciones de prueba y grabadora del audio real (AudioWorklet)
  await p.evaluate(async () => {
    const ctx = Sonora.ctx, sr = ctx.sampleRate;
    window.mk = (name, secsPerSection, freqs, extra = {}) => {
      const len = Math.round(secsPerSection * freqs.length * sr), buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
      let ph = 0; for (let i = 0; i < len; i++) { const f = freqs[Math.min(freqs.length - 1, Math.floor(i / (secsPerSection * sr)))]; ph += 2 * Math.PI * f / sr; d[i] = 0.3 * Math.sin(ph); }
      return Sonora.addBuffer(name, buf, 'Pruebas', true);
    };
    const REC = 'class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.buf=[];this.t0=0;this.port.onmessage=(e)=>{if(e.data==="start"){this.on=true;this.buf=[];this.t0=currentTime}else{this.port.postMessage({t0:this.t0,data:Float32Array.from(this.buf)});this.on=false}}}process(i){const x=i[0]&&i[0][0];if(this.on&&x){for(let k=0;k<x.length;k++)this.buf.push(x[k])}else if(this.on&&!x){for(let k=0;k<128;k++)this.buf.push(0)}return true}}registerProcessor("sonora-rec-test",R)';
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([REC], { type: 'text/javascript' })));
    window.rec = new AudioWorkletNode(ctx, 'sonora-rec-test'); SonoraLive.buses.seq.connect(window.rec); const z = ctx.createGain(); z.gain.value = 0; window.rec.connect(z); z.connect(ctx.destination);
    window.recStart = () => window.rec.port.postMessage('start');
    window.recStop = () => new Promise((r) => { window.rec.port.onmessage = (e) => r(e.data); window.rec.port.postMessage('stop'); });
    const st = Sonora.S.live.settings || (Sonora.S.live.settings = {}); st.countIn = 0; st.click = false; st.guideCues = false;
  });
  const sleep = (ms) => p.waitForTimeout(ms);

  console.log('— 1 · Salto limpio, en su sitio, y con la interfaz congelada');
  const r1 = await p.evaluate(async () => {
    const sr = Sonora.ctx.sampleRate, id = mk('A', 1, [220, 330, 440, 880]);
    const s = SonoraLive.addSong({ name: 'Saltos', bpm: 240, sig: 4, tracks: [{ name: 'Teclado', bufferId: id }], sections: ['Intro', 'Verso', 'Coro', 'Final'].map((n, i) => ({ id: 's' + i, name: n, bar: i + 1, color: '#60a5fa' })) });
    Sonora.S.live.settings.confirmJumps = false;
    recStart(); SonoraLive.play(0); const E = SonoraLive.engine;
    await new Promise((r) => setTimeout(r, 300));
    SonoraLive.queueSection(3); const B = E.pending.B;
    const t = performance.now(); while (performance.now() - t < 1500) { /* la interfaz congelada 1,5 s, justo durante el salto */ }
    await new Promise((r) => setTimeout(r, 600));
    const rec = await recStop(); SonoraLive.stop();
    const d = rec.data, idx = (tt) => Math.round((tt - rec.t0) * sr);
    // frecuencia por ventanas de 4 ms alrededor del salto (cruces por cero)
    const zc = (a, z) => { let n = 0; for (let i = a + 1; i < z; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) n++; return n / 2 / ((z - a) / sr); };
    const iB = idx(B); let switchAt = null;
    for (let i = iB - Math.round(0.05 * sr); i < iB + Math.round(0.05 * sr); i += Math.round(0.002 * sr)) { if (zc(i, i + Math.round(0.004 * sr)) > 650) { switchAt = (i - iB) / sr; break; } }
    let maxJump = 0; for (let i = iB - Math.round(0.02 * sr); i < iB + Math.round(0.02 * sr); i++) maxJump = Math.max(maxJump, Math.abs(d[i] - d[i - 1]));
    let normal = 0; for (let i = iB - Math.round(0.2 * sr); i < iB - Math.round(0.1 * sr); i++) normal = Math.max(normal, Math.abs(d[i] - d[i - 1]));
    return { seg: E.segs.map((x) => +x.pos.toFixed(3)), committedAt: +(E.segs[1]?.ctx - B).toFixed(6), switchMs: switchAt == null ? null : +(switchAt * 1000).toFixed(1), maxJump: +maxJump.toFixed(4), normal: +normal.toFixed(4), song: s.id };
  });
  ok('el salto cae en el final de la sección (compás exacto)', r1.committedAt === 0 && r1.seg[1] === 3, r1);
  ok('el audio cambió en su sitio aunque la interfaz estuvo congelada', r1.switchMs !== null && Math.abs(r1.switchMs) <= 6, r1.switchMs);
  ok('sin clic en el cambio (cruce de 8 ms)', r1.maxJump < 0.08, { maxJump: r1.maxJump, normal: r1.normal });
  const r1b = await p.evaluate(async () => {
    const id = mk('A2', 0.5, [220, 330, 440, 880]);
    const s = SonoraLive.addSong({ name: 'Saltos rápidos', bpm: 480, sig: 4, tracks: [{ name: 'T', bufferId: id }], sections: ['A', 'B', 'C', 'D'].map((n, i) => ({ id: 'q' + i, name: n, bar: i + 1, color: '#34d399' })) });
    const E = SonoraLive.engine; SonoraLive.play(0); let okN = 0, n = 0; const errs = [];
    for (let k = 0; k < 20; k++) {
      await new Promise((r) => setTimeout(r, 60));
      const target = (E.cur.oi + 2) % 4; SonoraLive.queueSection(target); const B = E.pending.B, want = SonoraLive.order(s)[target].bar - 1;
      await new Promise((r) => setTimeout(r, Math.max(0, (B - Sonora.ctx.currentTime) * 1000) + 40));
      n++; const last = E.segs[E.segs.length - 1]; if (Math.abs(last.ctx - B) < 1e-9 && Math.abs(last.pos - want * 0.5) < 1e-9) okN++; else errs.push([last.ctx - B, last.pos]);
    }
    SonoraLive.stop(); return { okN, n, errs: errs.slice(0, 3) };
  });
  ok('20 saltos seguidos, todos en la muestra agendada', r1b.okN === r1b.n, r1b);

  console.log('— 2 · Cuantización: próximo compás y próximo tiempo');
  const r2 = await p.evaluate(async () => {
    const id = mk('Q', 2, [220, 330, 440, 550]);
    SonoraLive.addSong({ name: 'Cuantizar', bpm: 240, sig: 4, tracks: [{ name: 'T', bufferId: id }], sections: ['A', 'B', 'C', 'D'].map((n, i) => ({ id: 'z' + i, name: n, bar: 1 + i * 2, color: '#f472b6' })) });
    const E = SonoraLive.engine, out = {};
    for (const q of ['section', 'bar', 'beat']) {
      SonoraLive.play(0); await new Promise((r) => setTimeout(r, 300));
      const posQ = E.cur.start + (Sonora.ctx.currentTime - E.cur.ctxStart);
      SonoraLive.queueSection(2, q); const B = E.pending.B, at = E.cur.start + (B - E.cur.ctxStart);
      out[q] = { at: +at.toFixed(6), posQ: +posQ.toFixed(3) };
      SonoraLive.stop(); await new Promise((r) => setTimeout(r, 50));
    }
    return out;
  });
  const onGrid = (x, u) => Math.abs(x / u - Math.round(x / u)) < 1e-6;
  ok('al final de la sección (2 compases = 2 s)', r2.section.at === 2, r2.section);
  ok('al próximo compás (1 s)', r2.bar.at === 1, r2.bar);
  ok('al próximo tiempo (múltiplo de 0,25 s, después de ahora)', onGrid(r2.beat.at, 0.25) && r2.beat.at > r2.beat.posQ && r2.beat.at - r2.beat.posQ <= 0.3, r2.beat);

  console.log('— 3 · Loops');
  const r3 = await p.evaluate(async () => {
    const s = Sonora.S.live.songs.find((x) => x.name === 'Saltos'); Sonora.S.live.current = s.id;
    const E = SonoraLive.engine; SonoraLive.play(0); await new Promise((r) => setTimeout(r, 200));
    SonoraLive.liveLoop(); const loopN = E.loopOnce;
    await new Promise((r) => setTimeout(r, 2200)); const afterLoop = E.segs.map((x) => x.pos);
    SonoraLive.toggleInfinite(); await new Promise((r) => setTimeout(r, 2200)); const inf = E.segs.map((x) => x.pos);
    SonoraLive.toggleInfinite(); await new Promise((r) => setTimeout(r, 1200)); const off = E.segs.map((x) => x.pos);
    SonoraLive.stop(); return { loopN, afterLoop, inf, off };
  });
  ok('LOOP: la sección se repite una vez más y sigue', r3.loopN === 1 && r3.afterLoop.slice(0, 3).join() === '0,0,1', r3.afterLoop);
  ok('∞: repite hasta desactivarlo, luego sigue el arreglo', r3.inf.slice(-2).every((x) => x === r3.inf[r3.inf.length - 1]) && r3.off[r3.off.length - 1] > r3.inf[r3.inf.length - 1], { inf: r3.inf, off: r3.off });

  console.log('— 4 · Guía dinámica');
  const r4 = await p.evaluate(async () => {
    const st = Sonora.S.live.settings; st.guideCues = true; st.lead = 0.5;
    const s = Sonora.S.live.songs.find((x) => x.name === 'Saltos'); Sonora.S.live.current = s.id;
    const E = SonoraLive.engine; SonoraLive.play(0); await new Promise((r) => setTimeout(r, 100));
    const nat = { B: E.pending.B, at: E.pending.guideAt };
    SonoraLive.queueSection(3, 'beat'); const late = { B: E.pending.B, at: E.pending.guideAt };
    await new Promise((r) => setTimeout(r, 500)); const jumped = E.segs[E.segs.length - 1];
    SonoraLive.stop(); st.guideCues = false;
    return { natural: +(nat.B - nat.at).toFixed(4), lateAt: late.at, jumpedOnTime: Math.abs(jumped.ctx - late.B) < 1e-9 && jumped.pos === 3 };
  });
  ok('el clip de la sección que sigue suena ½ compás antes', r4.natural === 0.5, r4);
  ok('si no cabe, no suena y la música salta igual a tiempo', r4.lateAt === null && r4.jumpedOnTime, r4);

  console.log('— 5 · Transiciones entre canciones');
  const r5 = await p.evaluate(async () => {
    const a = SonoraLive.addSong({ name: 'X', bpm: 240, sig: 4, tracks: [{ name: 'T', bufferId: mk('X', 1, [220, 220]) }], sections: [{ id: 'x1', name: 'Intro', bar: 1, color: '#fff' }] });
    const c = SonoraLive.addSong({ name: 'Y', bpm: 180, sig: 4, tracks: [{ name: 'T', bufferId: mk('Y', 2, [440, 440]) }], sections: [{ id: 'y1', name: 'Intro', bar: 1, color: '#fff' }] });
    a.transition = { type: 'autolink', secs: 5 }; Sonora.S.live.current = a.id;
    const E = SonoraLive.engine; SonoraLive.play(0); const end = E.cur.ctxStart + 2;
    await new Promise((r) => setTimeout(r, 2200));
    const auto = { song: E.songId === c.id, at: +(E.segs[0].ctx - end).toFixed(6) };
    SonoraLive.stop();
    a.transition = { type: 'crossfade', secs: 1.5 }; Sonora.S.live.current = a.id; SonoraLive.play(0);
    await new Promise((r) => setTimeout(r, 1200)); const oldDeck = E.oldDecks[E.oldDecks.length - 1];
    const mid = { song: E.songId === c.id, oldGain: oldDeck ? +oldDeck.master.gain.value.toFixed(2) : null, newGain: +E.deck.master.gain.value.toFixed(2) };
    SonoraLive.stop(); return { auto, mid };
  });
  ok('AutoLink: la siguiente empieza en la muestra exacta del final', r5.auto.song && r5.auto.at === 0, r5.auto);
  ok('Crossfade de potencia constante (a mitad: ~0,7 / ~0,7)', r5.mid.song && r5.mid.oldGain > 0.4 && r5.mid.oldGain < 0.95 && r5.mid.newGain > 0.4, r5.mid);

  console.log('— 6 · Tono y tempo pre-renderizados');
  const r6 = await p.evaluate(async () => {
    const sr = Sonora.ctx.sampleRate;
    const ka = mk('Teclado 440', 2, [440, 440, 440, 440]), kd = mk('Drums 440', 2, [440, 440, 440, 440]);
    const s = SonoraLive.addSong({ name: 'Transpuesta', bpm: 100, sig: 4, tracks: [{ name: 'Teclado', bufferId: ka }, { name: 'Drums', bufferId: kd }] });
    s.arrangement.semis = 3; s.arrangement.tempoDelta = 8; Sonora.S.live.current = s.id;
    const blocked = !SonoraLive.songReady(s); SonoraLive.play(0); const notPlaying = !SonoraLive.engine.playing;
    const info = await SonoraCollab.api('/api/live/render-info');
    await SonoraLive.prepare(s);
    const f = (id) => { const bb = Sonora.S.buffers[id].buffer, d = bb.getChannelData(0); let n = 0; const a = Math.round(bb.length * 0.2), z = Math.round(bb.length * 0.8); for (let i = a + 1; i < z; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) n++; return n / 2 / ((z - a) / sr); };
    const kId = s.renders[s.tracks[0].id], dId = s.renders[s.tracks[1].id];
    return { blocked, notPlaying, engine: info.engine, ready: SonoraLive.songReady(s), keys: Math.round(f(kId)), drums: Math.round(f(dId)), dur: +Sonora.S.buffers[kId].buffer.duration.toFixed(2), want: +(8 * 100 / 108).toFixed(2), afinables: s.tracks.map((t) => t.afinable) };
  });
  ok('una canción con tono/tempo cambiado no arranca sin prepararla', r6.blocked && r6.notPlaying, r6);
  ok('se prepara con Rubber Band en el servidor', r6.engine === 'ffmpeg' || r6.engine === 'pedalboard', r6.engine);
  ok('+3 semitonos: el teclado sube (440 → 523 Hz); la batería no se transpone', Math.abs(r6.keys - 523) <= 6 && Math.abs(r6.drums - 440) <= 6 && r6.afinables.join() === 'true,false', r6);
  ok('+8 BPM: la duración se ajusta (8 s → 7,41 s)', Math.abs(r6.dur - r6.want) < 0.08, { dur: r6.dur, want: r6.want });

  console.log('— 7 · Automatización y estado al saltar');
  const r7 = await p.evaluate(async () => {
    const s = Sonora.S.live.songs.find((x) => x.name === 'Saltos'); Sonora.S.live.current = s.id;
    s.automations = [{ id: 'au1', bar: 2, mode: 'gradual', bars: 2, active: true, actions: [{ target: 'bus:musica', vol: -12, mute: false }] }];
    const g = SonoraLive.buses.nodes.musica.auto.gain, E = SonoraLive.engine;
    SonoraLive.play(0); await new Promise((r) => setTimeout(r, 2000 - 0 * 1));
    const mid = +g.value.toFixed(3);
    SonoraLive.stop(); SonoraLive.play(0); await new Promise((r) => setTimeout(r, 200));
    SonoraLive.queueSection(3); await new Promise((r) => setTimeout(r, 1000));
    const afterJump = +g.value.toFixed(3); SonoraLive.stop(); s.automations = [];
    return { mid, afterJump, want: +Math.pow(10, -12 / 20).toFixed(3) };
  });
  ok('gradual de 2 compases: a la mitad va por el medio', r7.mid < 0.9 && r7.mid > r7.want, r7);
  ok('saltar al final deja la mezcla como si hubiera pasado (−12 dB)', Math.abs(r7.afterJump - r7.want) < 0.01, r7);

  console.log('— 8 · Operación: cola, confirmar, cancelar, teclas, Stage Lock, PÁNICO');
  const r8 = await p.evaluate(async () => {
    const st = Sonora.S.live.settings; st.confirmJumps = true;
    const s = Sonora.S.live.songs.find((x) => x.name === 'Saltos'); Sonora.S.live.current = s.id; Sonora.setView('live');
    SonoraLive.play(0); await new Promise((r) => setTimeout(r, 100));
    document.querySelector('#view-live .section-btn[data-oi="2"]').click(); const armed = SonoraLive.engine.armed;
    const k = (key, extra = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));
    k('Escape'); const cancelled = SonoraLive.engine.armed === null && !SonoraLive.engine.queued;
    document.querySelector('#view-live .section-btn[data-oi="2"]').click(); k('Enter'); const queued = SonoraLive.engine.queued?.oi;
    const locked = !!document.querySelector('#view-live .lockb') && !document.querySelector('#view-live .song-item .icon-btn');
    k('2', { code: 'Digit2' }); const selected = Sonora.S.live.current === Sonora.S.live.songs[1].id, stillPlaying = SonoraLive.engine.playing && SonoraLive.engine.songId === s.id;
    k('p'); await new Promise((r) => setTimeout(r, 100)); const padOn = !!SonoraKeyPads.state.voice; k('p'); const padOff = !SonoraKeyPads.state.voice;
    SonoraProduction.silenceAll(); const panic = !SonoraLive.engine.playing;
    return { armed, cancelled, queued, locked, selected, stillPlaying, padOn, padOff, panic };
  });
  ok('clic en sección = EN COLA; Esc cancela; Return confirma', r8.armed === 2 && r8.cancelled && r8.queued === 2, r8);
  ok('Stage Lock: mientras suena no se puede quitar canciones', r8.locked);
  ok('la tecla 2 selecciona otra canción sin interrumpir la que suena', r8.selected && r8.stillPlaying);
  ok('P enciende y apaga el pad', r8.padOn && r8.padOff);
  ok('el PÁNICO de Función corta también Live', r8.panic);

  console.log('— 9 · Fallos simulados y Check Show');
  const r9 = await p.evaluate(async () => {
    const s = SonoraLive.addSong({ name: 'Rota', bpm: 120, sig: 4, tracks: [{ name: 'Falta', bufferId: 'no-existe' }, { name: 'Bien', bufferId: mk('Bien', 2, [300, 300]) }, { name: 'Corta', bufferId: mk('Corta', 1, [300]) }] });
    Sonora.S.live.current = s.id; SonoraLive.play(0); const plays = SonoraLive.engine.playing;
    SonoraLive.queueSection(99); const noJump = !SonoraLive.engine.queued;
    SonoraLive.stop();
    const rows = await SonoraLive.checkShow(); document.querySelector('.modal .icon-btn')?.click();
    const row = rows.find((x) => x.name === 'Rota');
    return { plays, noJump, estado: row.estado, issues: row.issues };
  });
  ok('falta un archivo: suena lo demás y no se cae', r9.plays);
  ok('salto a una sección que no existe: se rechaza', r9.noJump);
  ok('Check Show marca el archivo faltante y los stems de distinta duración', r9.estado === 'error' && r9.issues.some((x) => /falta/.test(x)) && r9.issues.some((x) => /no duran lo mismo/.test(x)), r9.issues);

  console.log('— 10 · Envío OSC a la consola (Control Send)');
  const r10 = await p.evaluate(async () => {
    await SonoraCollab.api('/api/console', { method: 'POST', body: JSON.stringify({ host: '127.0.0.1', port: 10099, model: 'x32' }) });
    return SonoraCollab.api('/api/console/send', { method: 'POST', body: JSON.stringify({ lines: '/ch/01/mix/on 0\n/main/st/mix/fader ,f 0.75\nbasura' }) });
  });
  await sleep(300);
  const dec = got.map((m) => parseOsc(m)[0]);
  ok('la consola recibe los mensajes válidos (y se ignora lo que no es OSC)', r10.sent === 2 && dec.length === 2, r10);
  ok('…con dirección y tipo correctos (entero y float)', dec[0]?.addr === '/ch/01/mix/on' && dec[0].args[0] === 0 && dec[1]?.addr === '/main/st/mix/fader' && Math.abs(dec[1].args[0] - 0.75) < 1e-6, dec);

  await p.evaluate(() => { const s = Sonora.S.live.songs.find((x) => x.name === 'Saltos'); Sonora.S.live.current = s.id; s.notes = 'Mantener el coro hasta indicación del director.'; Sonora.S.live.settings.mode = 'escenario'; SonoraLive.play(0); });
  await sleep(700); await p.screenshot({ path: OUT + '/live-escenario.png' });
  await p.evaluate(() => { SonoraLive.stop(); Sonora.S.live.settings.mode = 'edicion'; SonoraLive.render(); });
  await sleep(300); await p.screenshot({ path: OUT + '/live-edicion.png' });
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  udp.close(); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
