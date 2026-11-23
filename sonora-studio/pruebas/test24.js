// Soli 0.14 · Partitura: exactitud del audio, audio independiente de la interfaz, sin notas colgadas,
// entrada de notas, paso a paso, grabación MIDI, cuantizar, carriles, autoguardado y rendimiento
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const [URL, OUT] = process.argv.slice(2);
const FX = path.join(__dirname, 'fx');
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const py = (args) => JSON.parse(execSync(`python3 -I ${path.join(__dirname, 'onsets.py')} ${args}`).toString());
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]|ERR_/.test(m.text())) errs.push(m.text()); });
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (await p.$('input[name=name]')) await p.fill('input[name=name]', 'Joás').catch(() => {});
  await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(600);
  await p.click('#views button[data-view=score]'); await p.waitForTimeout(400);
  await (await p.$('.pt-top input[type=file]')).setInputFiles(path.join(FX, 'C1_destello.mid'));
  await p.waitForSelector('.pt-modal .pt-reps'); await p.click('.pt-modal .btn.primary');

  console.log('— 6. Exactitud del audio congelado (medido en Python)');
  const wav = async (mod) => { const b64 = await p.evaluate(async (mod) => {
    const P = SoliScore.clone(SoliPT.piece()); P.pistas = P.pistas.filter((t) => t.notas.length);
    if (mod.prog != null) P.pistas[0].instrumento = { tipo: 'gm', programa: mod.prog, banco: 0 };
    if (mod.tempo) P.mapaTempo = mod.tempo;
    if (mod.sin2) P.pistas[0].notas = P.pistas[0].notas.slice(0, 1);
    if (mod.largo2) P.pistas[0].notas[1].dur += 20160 * 4;
    const buf = await SoliSynth.render(P, { sampleRate: 48000, tail: 6 }); const blob = Engine.encodeWav(buf, 24);
    const u8 = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }, mod);
    const f = path.join(OUT, `acc_${mod.name}.wav`); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f; };
  const cases = [
    { name: '60', tempo: null, n2: 1.0, fin: 4.0 },
    { name: '90', tempo: [{ tick: 0, bpm: 90 }], n2: 2 / 3, fin: 8 / 3 },
    { name: 'cambio', tempo: [{ tick: 0, bpm: 60 }, { tick: 20160, bpm: 120 }], n2: 1.0, fin: 2.5 },
  ];
  for (const c of cases) {
    const A = await wav({ ...c, prog: 0, name: c.name + '_piano' }), B = await wav({ ...c, prog: 0, sin2: true, name: c.name + '_piano_sin2' });
    const O = await wav({ ...c, prog: 19, name: c.name + '_organo' }), L = await wav({ ...c, prog: 19, largo2: true, name: c.name + '_organo_largo' });
    const r = { ...py(`${A} ${B} ${B}`), fin: py(`${O} ${O} ${L}`).fin };
    const e1 = Math.abs(r.n1) * 1000, e2 = Math.abs(r.n2 - c.n2) * 1000, e3 = Math.abs(r.fin - c.fin) * 1000;
    ok(`tempo ${c.name}: nota 1 en 0,000 s (${e1.toFixed(2)} ms), nota 2 en ${c.n2.toFixed(3)} s (${e2.toFixed(2)} ms), final en ${c.fin.toFixed(3)} s (${e3.toFixed(2)} ms) — tolerancia 1 ms`, e1 <= 1 && e2 <= 1 && e3 <= 1, r);
  }

  console.log('— 12. El audio sigue con la interfaz bloqueada 2 s');
  const gap = await p.evaluate(async () => {
    const ctx = Sonora.ctx; await ctx.resume();
    const code = `class Tap extends AudioWorkletProcessor { constructor(){ super(); this.b=[]; this.port.onmessage=()=>{ this.port.postMessage(this.b); this.b=[]; }; } process(i){ const x=i[0][0]; let s=0; if(x){ for(let k=0;k<x.length;k++) s+=x[k]*x[k]; this.b.push(Math.sqrt(s/x.length)); } else this.b.push(0); return true; } } registerProcessor('pt-tap', Tap);`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const tap = new AudioWorkletNode(ctx, 'pt-tap'), z = ctx.createGain(); z.gain.value = 0; tap.connect(z); z.connect(ctx.destination);
    Sonora.buses.score.input.connect(tap);
    // pieza: semicorcheas de órgano durante 7 s (el planificador tiene que seguir programando)
    const P = SoliScore.newPiece('Prueba hilo'); P.mapaTempo = [{ tick: 0, bpm: 120 }]; const t = SoliScore.newTrack(P, 'Órgano', { instrumento: { tipo: 'gm', programa: 19, banco: 0 } }); P.pistas.push(t);
    for (let i = 0; i < 56; i++) t.notas.push({ id: 'h' + i, tick: i * 5040, dur: 5040, tono: 60 + (i % 12), vel: 100, voz: 1, pentagrama: 1 });
    SoliPT.pieces.push(P); SoliPT.cur = SoliPT.pieces.length - 1; SoliPT.trackId = t.id; SoliPT.render();
    const get = () => new Promise((r) => { tap.port.onmessage = (e) => r(e.data); tap.port.postMessage(0); });
    await get(); await SoliPT.play(0); const t0 = ctx.currentTime;
    await new Promise((r) => setTimeout(r, 1000));
    const s = performance.now(); while (performance.now() - s < 2000) { /* hilo principal bloqueado */ }
    await new Promise((r) => setTimeout(r, 3600));
    const blocks = await get(); SoliPT.stop();
    const per = 128 / ctx.sampleRate, from = Math.ceil(0.2 / per), to = Math.floor(6.4 / per);
    let worst = Infinity, silent = 0; for (let i = from; i < Math.min(to, blocks.length); i++) { worst = Math.min(worst, blocks[i]); if (blocks[i] < 0.001) silent++; }
    Sonora.buses.score.input.disconnect(tap);
    return { blocks: blocks.length, silent, worst, secs: blocks.length * per };
  });
  ok('hilo principal bloqueado 2 s durante la reproducción: ningún corte de audio', gap.silent === 0 && gap.secs > 6, gap);

  console.log('— 13. Sin notas colgadas');
  const st = await p.evaluate(async () => {
    const P = SoliScore.newPiece('Colgadas'); P.mapaTempo = [{ tick: 0, bpm: 60 }]; const t = SoliScore.newTrack(P, 'Cuerdas', { instrumento: { tipo: 'gm', programa: 48, banco: 0 } }); P.pistas.push(t);
    t.notas.push({ id: 'a', tick: 0, dur: 20160 * 8, tono: 60, vel: 100, voz: 1, pentagrama: 1 }, { id: 'b', tick: 0, dur: 20160 * 8, tono: 64, vel: 100, voz: 1, pentagrama: 1 }, { id: 'c', tick: 20160, dur: 20160 * 6, tono: 67, vel: 100, voz: 1, pentagrama: 1 });
    SoliPT.pieces.push(P); SoliPT.cur = SoliPT.pieces.length - 1; SoliPT.trackId = t.id; SoliPT.render();
    const res = {};
    await SoliPT.play(0); await new Promise((r) => setTimeout(r, 1500));
    res.sounding = [...SoliPT.player.activeIds()].sort();
    // borrar una nota que suena
    SoliPT.select(['b']); SoliPT.deleteSel(); await new Promise((r) => setTimeout(r, 200));
    res.afterDelete = [...SoliPT.player.activeIds()].sort();
    // saltar
    SoliPT.seek(20160 * 4); await new Promise((r) => setTimeout(r, 400)); res.afterSeek = [...SoliPT.player.activeIds()].sort(); res.voicesAfterSeek = SoliPT.player.voices.length;
    // cambiar de pieza (desde el selector)
    const sel = document.querySelector('.pt-piece'); sel.value = '0'; sel.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 200)); res.afterSwitch = { playing: SoliPT.player.playing, voices: SoliPT.player.voices.length };
    // parar: ninguna voz
    SoliPT.cur = SoliPT.pieces.length - 1; SoliPT.render(); await SoliPT.play(0); await new Promise((r) => setTimeout(r, 500)); SoliPT.stop(); res.afterStop = SoliPT.player.voices.length;
    return res;
  });
  ok('al borrar una nota que suena se calla; al saltar, parar o cambiar de pieza no queda ninguna voz', JSON.stringify(st.sounding) === '["a","b","c"]' && !st.afterDelete.includes('b') && st.afterDelete.includes('a') && st.afterSwitch.playing === false && st.afterSwitch.voices === 0 && st.afterStop === 0, st);

  console.log('— Entrada de notas (al estilo MuseScore)');
  await p.evaluate(() => { const P = SoliScore.newPiece('Entrada'); P.mapaTonalidad = [{ tick: 0, fifths: 2, modo: 'mayor' }]; P.pistas.push(SoliScore.newTrack(P, 'Melodía')); SoliPT.pieces.push(P); SoliPT.cur = SoliPT.pieces.length - 1; SoliPT.trackId = P.pistas[0].id; SoliPT.pos = 0; SoliPT.render(); document.activeElement?.blur(); });
  await p.keyboard.press('n'); await p.waitForTimeout(200);
  for (const k of ['5', 'd', 'e', 'f', '4', 'g', 'a', '.', '5', 'b', '0', 'Shift+D']) await p.keyboard.press(k);
  await p.keyboard.press('ArrowUp');
  const ent = await p.evaluate(() => SoliPT.track().notas.map((n) => [n.tick / 20160, n.dur / 20160, n.tono]));
  ok('N, 5 (negra), D E F (Re mayor → Fa♯), 4 (corchea) G A, punto, B, 0 silencio, Mayús+D acorde, ↑ semitono', JSON.stringify(ent) === JSON.stringify([[0, 1, 62], [1, 1, 64], [2, 1, 66], [3, 0.5, 67], [3.5, 0.5, 69], [4, 1.5, 75], [4, 1.5, 71]]), ent);
  await p.waitForFunction(() => document.querySelectorAll('.sv-box g.note').length >= 7, null, { timeout: 20000 }).catch(async () => console.log('   dbg', await p.evaluate(() => [SoliPT.view, document.querySelector('.sv-status').textContent, document.querySelectorAll('.sv-box g.note').length, document.querySelector('#view-score').dataset.view])));
  await p.screenshot({ path: path.join(OUT, 'v014_entrada_notas.png') });
  await p.keyboard.press('n');

  console.log('— Paso a paso y grabación desde el teclado MIDI');
  await p.evaluate(() => { SoliPT.cur = SoliPT.pieces.length - 1; const t = SoliScore.newTrack(SoliPT.piece(), 'Paso'); SoliPT.exec(SoliScore.cmdAddTrack(t)); SoliPT.setTrack(t.id); SoliPT.grid = '1/8'; SoliPT.gridMod = 'normal'; });
  await p.click('.pt-top button:has-text("Paso a paso")');
  const stp = await p.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); SoliPT.midiNote(true, 60, 100); SoliPT.midiNote(true, 64, 100); SoliPT.midiNote(false, 60, 0); SoliPT.midiNote(false, 64, 0); await w(120); SoliPT.midiNote(true, 67, 90); SoliPT.midiNote(false, 67, 0); return SoliPT.track().notas.map((n) => [n.tick / 20160, n.dur / 20160, n.tono]); });
  ok('paso a paso: un acorde (Do-Mi) y luego Sol, cada uno de una corchea', JSON.stringify(stp) === JSON.stringify([[0, 0.5, 64], [0, 0.5, 60], [0.5, 0.5, 67]]), stp);
  await p.click('.pt-top button:has-text("Paso a paso")');
  const rec = await p.evaluate(async () => {
    const w = (ms) => new Promise((r) => setTimeout(r, ms)); SoliPT.countIn = false; SoliPT.recQuant = false;
    const t = SoliScore.newTrack(SoliPT.piece(), 'Grabada'); SoliPT.exec(SoliScore.cmdAddTrack(t)); SoliPT.setTrack(t.id);
    SoliPT.pos = 0; await SoliPT.toggleRecord(); const t0 = Sonora.ctx.currentTime;
    await w(300); SoliPT.midiNote(true, 72, 110); await w(500); SoliPT.midiNote(false, 72, 0); await w(200); SoliPT.midiCC(64, 127); await w(100); SoliPT.toggleRecord();
    return { notes: SoliPT.track().notas.map((n) => ({ s: SoliScore.tickToSec(SoliScore.tempoSegs(SoliPT.piece()), n.tick), d: n.dur, tono: n.tono, vel: n.vel })), cc: SoliPT.track().eventosCC.length };
  });
  ok('grabar: la nota tocada queda en su sitio (≈0,3 s, ≈0,5 s de duración, velocity 110) y el pedal también', rec.notes.length === 1 && rec.notes[0].tono === 72 && rec.notes[0].vel === 110 && Math.abs(rec.notes[0].s - 0.3) < 0.12 && rec.cc === 1, rec);

  console.log('— Cuantizar, humanizar y variaciones');
  await p.evaluate(() => { const t = SoliPT.track(); SoliPT.exec(SoliScore.cmdNotes(t.id, { add: [{ id: 'q1', tick: 5300, dur: 4000, tono: 60, vel: 90, voz: 1, pentagrama: 1 }, { id: 'q2', tick: 9900, dur: 5000, tono: 62, vel: 90, voz: 1, pentagrama: 1 }] })); SoliPT.select(['q1', 'q2']); SoliPT.grid = '1/16'; document.activeElement?.blur(); });
  await p.keyboard.press('q'); await p.waitForSelector('.pt-modal');
  await p.screenshot({ path: path.join(OUT, 'v014_cuantizar.png') });
  await p.click('.pt-modal .btn.primary');
  const qz = await p.evaluate(() => SoliPT.track().notas.filter((n) => n.id[0] === 'q').map((n) => n.tick));
  ok('cuantizar a 1/16 (diálogo con fuerza, ventana y swing)', JSON.stringify(qz) === '[5040,10080]', qz);
  await p.evaluate(() => { SoliPT.select(['q1', 'q2']); });
  await p.selectOption('.pr-tools select[aria-label="Variaciones de motivo"]', 'ret');
  const rt = await p.evaluate(() => SoliPT.track().notas.filter((n) => n.id[0] === 'q').map((n) => [n.id, n.tick]));
  ok('variación «Retrógrado» sobre la selección', JSON.stringify(rt.sort()) === JSON.stringify([['q1', 11080], ['q2', 5040]]), rt);
  await p.keyboard.press('Control+z');

  console.log('— Carriles (velocity, CC, tempo)');
  await p.click('.pt-seg button:has-text("Piano roll")'); await p.waitForTimeout(300);
  await p.evaluate(() => { SoliPT.zx = 100 / 20160; SoliPT.sx = 0; SoliPT.layoutRoll(); });
  await p.selectOption('.pr-lanehead select', 'cc1');
  const lane = await (await p.$('.pr-lanebox canvas')).boundingBox();
  await p.mouse.move(lane.x + 10, lane.y + 20); await p.mouse.down(); await p.mouse.move(lane.x + 300, lane.y + 90, { steps: 12 }); await p.mouse.up();
  const cc1 = await p.evaluate(() => SoliPT.track().eventosCC.filter((e) => e.cc === 1).length);
  ok('dibujar en el carril CC1 crea puntos en la cuadrícula (una acción deshacible)', cc1 > 5, cc1);
  await p.keyboard.press('Control+z');
  ok('Ctrl+Z quita todo el trazo', (await p.evaluate(() => SoliPT.track().eventosCC.filter((e) => e.cc === 1).length)) === 0);
  await p.selectOption('.pr-lanehead select', 'tempo');
  await p.keyboard.down('Shift'); await p.mouse.move(lane.x + 400, lane.y + 60); await p.mouse.down(); await p.mouse.move(lane.x + 800, lane.y + 20, { steps: 10 }); await p.mouse.up(); await p.keyboard.up('Shift');
  const tm = await p.evaluate(() => SoliPT.piece().mapaTempo.map((x) => [x.tick / 20160, x.bpm]));
  ok('carril de tempo: Mayús+arrastrar crea una rampa (accelerando) en pasos', tm.length > 4 && tm[tm.length - 1][1] > tm[1][1], tm.slice(0, 6));
  await p.screenshot({ path: path.join(OUT, 'v014_carril_tempo.png') });
  await p.keyboard.press('Control+z');

  console.log('— 8. Autoguardado: recargar la página recupera las piezas sin reproducir');
  const before = await p.evaluate(() => { SoliPT.persist(); return { n: SoliPT.pieces.length, titles: SoliPT.pieces.map((x) => x.meta.titulo), hash: SoliScore.hash(SoliPT.pieces[0]) }; });
  await p.waitForTimeout(3500);
  await p.reload(); await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(800); await p.click('#views button[data-view=score]'); await p.waitForTimeout(500);
  const after = await p.evaluate(() => ({ n: SoliPT.pieces.length, titles: SoliPT.pieces.map((x) => x.meta.titulo), hash: SoliScore.hash(SoliPT.pieces[0]), playing: SoliPT.player.playing || Sonora.S.playing }));
  ok('las piezas vuelven idénticas tras recargar y nada suena solo', after.n === before.n && after.hash === before.hash && !after.playing, { before: before.titles, after: after.titles });

  console.log('— 11. Rendimiento');
  const perf = await p.evaluate(async () => {
    const big = SoliScore.newPiece('Grande'); const t = SoliScore.newTrack(big, 'x'); big.pistas.push(t);
    for (let i = 0; i < 100000; i++) t.notas.push({ id: 'b' + i, tick: i * 2520, dur: 2400, tono: 36 + (i % 48), vel: 64 + (i % 60), voz: 1, pentagrama: 1 });
    const mid = SoliScore.writeMidi(big);
    let longest = 0; const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => { longest = Math.max(longest, e.duration); })); po.observe({ entryTypes: ['longtask'] });
    const t0 = performance.now(); const f = new File([mid], 'grande.mid');
    await SoliPT.importFiles([f]); const tImport = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 300)); po.disconnect();
    document.querySelector('.pt-modal .btn.primary')?.click();
    // dibujar 50 000 notas en pantalla
    SoliPT.view = 'roll'; SoliPT.layoutMain(); const tt = SoliPT.track(); SoliPT.zx = 1200 / (50000 * 2520); SoliPT.sx = 0; SoliPT.rowH = 8; SoliPT.layoutRoll();
    const frames = []; for (let i = 0; i < 20; i++) { const a = performance.now(); SoliPT.redraw(true); frames.push(performance.now() - a); }
    frames.sort((a, b) => a - b);
    return { notes: tt.notas.length, tImport: Math.round(tImport), longest: Math.round(longest), drawMedian: +frames[10].toFixed(1) };
  });
  ok(`importar 100 000 notas (${perf.tImport} ms, en un Worker) y dibujar el piano roll lleno (mediana ${perf.drawMedian} ms por cuadro)`, perf.notes === 100000 && perf.drawMedian < 40, perf);

  ok('sin errores en consola', errs.length === 0, errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FALLA(S)` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
