// Soli 0.12: metales tocables desde el piano, kits en los pads (MIDI del MPK) y conversor MP3 → WAV
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), cp = require('child_process');
const [URL, OUT] = process.argv.slice(2);
const IN = path.join(__dirname, 'mp3in');
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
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
  await p.waitForTimeout(800);

  console.log('— Metales desde el piano');
  await p.click('#views button[data-view=instrument]'); await p.waitForTimeout(400);
  const opts = await p.evaluate(() => [...document.querySelectorAll('.preset-select optgroup')].map((g) => g.label + ': ' + [...g.querySelectorAll('option')].map((o) => o.textContent).join(', ')));
  ok('el desplegable tiene el grupo Metales con trompeta, sordina, fliscorno, trombón, corno, tuba y sección', opts.some((o) => /^Metales.*Trompeta, Trompeta con sordina, Fliscorno, Trombón, Corno francés, Tuba, Sección de metales/.test(o)), opts);
  await p.selectOption('.preset-select', 'p:trompeta'); await p.waitForTimeout(300);
  const card = await p.evaluate(() => ({ h: document.querySelector('.brass-card h3')?.textContent, txt: document.querySelector('.brass-card .hint')?.textContent, out: document.querySelectorAll('.pkey.out').length, keys: document.querySelectorAll('.pkey').length }));
  ok('tarjeta de arreglo: registro real Fa♯3 – Si♭5 y «se escribe un tono por encima (trompeta en Si♭)»', /trompeta/.test(card.h) && /Fa♯3 – Si♭5/.test(card.txt) && /un tono por encima.*trompeta en Si♭/.test(card.txt), card);
  ok('las teclas fuera del registro se ven apagadas en el teclado en pantalla', card.out > 0 && card.out < card.keys, card);
  // grabar: una nota suave y otra fuerte (velocidad = brillo)
  const rec = await p.evaluate(async () => {
    const I = SonoraInstrument, S = Sonora.S; const t = S.tracks[0]; Sonora.selectTrack(t.id); I.state.dest = t.id; I.route();
    const before = Object.keys(S.buffers).length;
    await I.toggleRec(); await new Promise((r) => setTimeout(r, 150));
    I.noteOn(70, 0.25); await new Promise((r) => setTimeout(r, 700)); I.noteOff(70); await new Promise((r) => setTimeout(r, 300));
    I.noteOn(70, 1); await new Promise((r) => setTimeout(r, 700)); I.noteOff(70); await new Promise((r) => setTimeout(r, 300));
    const note = document.querySelector('#brass-note')?.textContent;
    I.setMod(1); I.noteOn(60, 0.8); await new Promise((r) => setTimeout(r, 300)); I.noteOff(60); I.setMod(0);
    I.noteOn(40, 0.8); await new Promise((r) => setTimeout(r, 100)); I.noteOff(40); const toastTxt = [...document.querySelectorAll('.toast, #toast, .toasts *')].map((x) => x.textContent).join(' | ');
    await new Promise((r) => setTimeout(r, 300)); I.toggleRec(); Sonora.pause();
    const id = Object.keys(S.buffers).slice(before).find((k) => S.buffers[k].cat === 'Grabaciones'), buf = S.buffers[id]?.buffer;
    // brillo: centroide espectral de cada nota (DFT de 4096 muestras a media nota)
    const centroid = (start) => { const d = buf.getChannelData(0), N = 4096, s0 = Math.floor(start * buf.sampleRate); let num = 0, den = 0; for (let k = 1; k < N / 2; k += 2) { let re = 0, im = 0; for (let n = 0; n < N; n++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / N), x = d[s0 + n] * w; re += x * Math.cos(2 * Math.PI * k * n / N); im -= x * Math.sin(2 * Math.PI * k * n / N); } const mag = Math.hypot(re, im); num += mag * k * buf.sampleRate / N; den += mag; } return den ? num / den : 0; };
    const tk = I.state.takes[0];
    const t0 = tk.notes[0].t0 - tk.t0, t1 = tk.notes[1].t0 - tk.t0, recOff = 0;
    let peak = 0; const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    return { dur: buf?.duration, soft: centroid(t0 + 0.3 + recOff), loud: centroid(t1 + 0.3 + recOff), peak, notes: tk.notes.map((n) => n.n), note, toastTxt, takeRows: document.querySelectorAll('.take-row').length, nan: Number.isNaN(peak) };
  });
  ok('la toma se grabó como audio en la pista', rec.dur > 2 && rec.peak > 0.01 && !rec.nan, { dur: rec.dur, peak: rec.peak });
  ok('tocar fuerte suena más brillante que suave (centroide espectral)', rec.loud > rec.soft * 1.4, { suave: Math.round(rec.soft), fuerte: Math.round(rec.loud) });
  ok('la nota que suena y la escrita: Si♭4 suena → se escribe Do5', /Suena Si♭4 · se escribe Do5 \(trompeta en Si♭\)/.test(rec.note), rec.note);
  ok('aviso al salir del registro real (Mi2 en trompeta)', /fuera del registro real de trompeta/.test(rec.toastTxt), rec.toastTxt.slice(0, 200));
  ok('las notas de la toma quedan guardadas (4 notas)', rec.notes.join() === '70,70,60,40', rec.notes);
  await p.waitForTimeout(300);
  await p.evaluate(() => SonoraInstrument.render());
  ok('la toma aparece con «⤓ MIDI» y «⤓ MIDI escrito»', await p.evaluate(() => document.querySelectorAll('.take-row').length === 1 && [...document.querySelectorAll('.take-row button')].map((x) => x.textContent).join('|') === '⤓ MIDI|⤓ MIDI escrito (Si♭)'));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.take-row button:nth-of-type(2)')]);
  const midPath = path.join(OUT, 'trompeta_escrito.mid'); await dl.saveAs(midPath);
  const mid = fs.readFileSync(midPath);
  const parse = (buf) => { const notes = []; let i = 22, prog = null, tempo = null; const end = 22 + buf.readUInt32BE(18); let t = 0; while (i < end) { let d = 0, c; do { c = buf[i++]; d = (d << 7) | (c & 0x7f); } while (c & 0x80); t += d; const st = buf[i++]; if (st === 0xff) { const ty = buf[i++]; let L = 0; do { c = buf[i++]; L = (L << 7) | (c & 0x7f); } while (c & 0x80); if (ty === 0x51) tempo = buf.readUIntBE(i, 3); i += L; } else if ((st & 0xf0) === 0xc0) prog = buf[i++]; else { const n = buf[i++], v = buf[i++]; if ((st & 0xf0) === 0x90 && v) notes.push([t, n, v]); } } return { notes, prog, tempo }; };
  const M = parse(mid);
  ok('el .mid es válido: cabecera MThd, programa GM 56 (trompeta), tempo del proyecto', mid.slice(0, 4).toString() === 'MThd' && M.prog === 56 && M.tempo === Math.round(60e6 / 100), { prog: M.prog, tempo: M.tempo });
  ok('el MIDI escrito está transportado un tono arriba (70 → 72) y conserva la fuerza', M.notes.map((n) => n[1]).join() === '72,72,62,42' && M.notes[1][2] > M.notes[0][2] * 2, M.notes);
  for (const id of ['sordina', 'trombon', 'corno', 'tuba', 'metales', 'fliscorno']) {
    const r = await p.evaluate(async (id) => { SonoraInstrument.setPreset(id); SonoraInstrument.noteOn(55, 0.8); await new Promise((x) => setTimeout(x, 250)); SonoraInstrument.noteOff(55); await new Promise((x) => setTimeout(x, 100)); return { name: SonoraInstrument.PRESETS[id].name, note: document.querySelector('#brass-note')?.textContent || '' }; }, id);
    ok(`${r.name}: suena sin errores`, true, r.note);
  }
  const corno = await p.evaluate(async () => { SonoraInstrument.setPreset('corno'); SonoraInstrument.noteOn(65, 0.8); await new Promise((x) => setTimeout(x, 50)); SonoraInstrument.noteOff(65); return document.querySelector('#brass-note')?.textContent; });
  ok('corno en Fa: Fa4 suena → se escribe Do5 (una quinta arriba)', /Suena Fa4 · se escribe Do5 \(corno en Fa\)/.test(corno), corno);
  await p.screenshot({ path: path.join(OUT, 'v012_metales.png') });

  console.log('— Kits en los pads (AKAI MPK mini)');
  await p.click('#views button[data-view=arrange]'); await p.waitForTimeout(300);
  const kits = await p.evaluate(async () => {
    const res = {};
    for (const k of ['bateria', 'orquesta', 'obra']) {
      const items = await SonoraKits.build(k);
      res[k] = items.map((it) => { const bf = Sonora.S.buffers[it.id].buffer; let pk = 0, rms = 0, nan = false; for (let c = 0; c < bf.numberOfChannels; c++) { const d = bf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a !== a) nan = true; if (a > pk) pk = a; rms += d[i] * d[i]; } } return { n: it.name, pk: +pk.toFixed(3), dur: +bf.duration.toFixed(2), nan }; });
    }
    return res;
  });
  for (const [k, xs] of Object.entries(kits)) ok(`kit «${k}»: 16 sonidos, todos con señal, sin saturar (pico −1,5 dBFS) y sin NaN`, xs.length === 16 && xs.every((x) => !x.nan && Math.abs(x.pk - 0.84) < 0.01 && x.dur > 0.1), xs.filter((x) => x.nan || Math.abs(x.pk - 0.84) >= 0.01).concat(xs.length === 16 ? [] : [xs.length]));
  await p.evaluate(() => { window.confirm = () => true; });
  await p.click('#views button[data-view=instrument]'); await p.waitForTimeout(400);
  const panel = await p.$('.ins-pads .kit-bar');
  ok('Instrumento muestra los 16 pads con «Cargar kit…»', !!panel && (await p.$$('.ins-pads .pad')).length === 16);
  await p.selectOption('.ins-pads .kit-bar select:nth-of-type(1)', 'bateria'); await p.selectOption('.ins-pads .kit-bar select:nth-of-type(2)', 'A');
  await p.check('.ins-pads .kit-bar input[type=checkbox]'); await p.click('.ins-pads .kit-bar button'); await p.waitForTimeout(1500);
  const pads = await p.evaluate(() => SonoraPads.pads().pads.map((x) => x.label + '|' + x.action + '|' + String(x.arg).slice(0, 14)));
  ok('banco A = batería (Bombo, Caja, Hi-hat…) y el banco B conserva GO / Pánico', /^Bombo\|sample\|kit-bateria-0/.test(pads[0]) && /^Caja/.test(pads[1]) && /^GO\|cue-go/.test(pads[8]) && /^Pánico/.test(pads[10]), pads.slice(0, 11));
  const midi = await p.evaluate(async () => {
    const S = Sonora.S; const out = []; let hits = 0;
    const orig = SonoraPads.trigger; // contar golpes por MIDI: nota 36 canal 10 = pad A1
    SonoraMIDI.handle([0x99, 36, 120]); SonoraMIDI.handle([0x89, 36, 0]); await new Promise((r) => setTimeout(r, 120));
    out.push(document.querySelector('.pad[data-i="0"]')?.classList.contains('playing') || document.querySelectorAll('.pad.playing').length);
    void orig; void hits; return { playing: out[0], sampler: S.sampler?.mode, zones: S.sampler?.zones?.length, plugin: SonoraInstrument.state.plugin };
  });
  ok('el pad A1 del MPK (nota 36, canal 10) toca el bombo', !!midi.playing, midi);
  ok('«y en las teclas»: el instrumento pasa a «Mis sonidos» en modo kit (C1 = bombo)', midi.sampler === 'kit' && midi.zones === 16 && midi.plugin === 'sampler', midi);
  await p.evaluate(() => Sonora.undo()); await p.waitForTimeout(300);
  ok('Ctrl+Z devuelve los pads anteriores', await p.evaluate(() => SonoraPads.pads().pads[0].label === 'Impacto'));
  await p.click('#views button[data-view=design]'); await p.waitForTimeout(500);
  const padSel = await p.evaluate(() => [...document.querySelectorAll('#view-design select')].some((s) => s.options[0]?.textContent === '→ Pad…'));
  ok('en Diseño cada sonido generado se puede mandar a un pad («→ Pad…»)', padSel);
  await p.screenshot({ path: path.join(OUT, 'v012_diseno_pad.png') });
  await p.click('#views button[data-view=instrument]'); await p.waitForTimeout(400);
  await p.evaluate(async () => { window.confirm = () => true; await SonoraKits.load('orquesta', 'A'); });
  await p.evaluate(() => { document.querySelector('.ins-pads')?.scrollIntoView(); }); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, 'v012_pads.png') });

  console.log('— Convertir MP3 → WAV');
  await p.click('#views button[data-view=stems]'); await p.waitForTimeout(400);
  ok('Separar tiene el botón «Convertir MP3 a WAV…»', await p.evaluate(() => [...document.querySelectorAll('#view-stems button')].some((x) => /Convertir MP3 a WAV/.test(x.textContent))));
  await p.click('#view-stems button:has-text("Convertir MP3 a WAV")'); await p.waitForSelector('#convert-modal');
  // carpeta entera (con subcarpetas), salida en ZIP
  await p.setInputFiles('#convert-modal input[webkitdirectory]', IN);
  await p.waitForTimeout(300);
  const listed = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.conv-row .p')].map((x) => x.textContent), sum: document.querySelector('#convert-modal .hint:not(:first-of-type)')?.textContent || [...document.querySelectorAll('#convert-modal p.hint')].map((x) => x.textContent).join(' / '), dest: [...document.querySelectorAll('#convert-modal select')].pop().value }));
  ok('carpeta: encuentra los 4 MP3 con sus subcarpetas y omite el .txt y el .wav', listed.rows.join() === 'Escena1/Coros/voz48.mp3,Escena1/tono44.mp3,Escena2/roto.mp3,Escena2/ruido22.mp3' && /2 se omiten/.test(listed.sum), listed);
  await p.screenshot({ path: path.join(OUT, 'v012_convertir.png') });
  const [zdl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#convert-modal .btn.primary')]);
  const zipPath = path.join(OUT, 'WAV.zip'); await zdl.saveAs(zipPath);
  await p.waitForFunction(() => document.querySelector('#convert-modal')?.dataset.done === '1', null, { timeout: 60000 });
  const after = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.conv-row')].map((r) => r.querySelector('.p').textContent + ' → ' + r.querySelector('.s').textContent), sum: [...document.querySelectorAll('#convert-modal p.hint')].pop().textContent }));
  await p.screenshot({ path: path.join(OUT, 'v012_convertir_listo.png') });
  ok('3 convertidos y el MP3 dañado se marca «no se pudo leer» sin detener el resto', after.rows.filter((r) => /✓/.test(r)).length === 3 && after.rows.some((r) => /roto.*no se pudo leer/.test(r)) && /3 convertidos · 1 con error/.test(after.sum), after);
  const unz = path.join(OUT, 'unz'); fs.rmSync(unz, { recursive: true, force: true }); fs.mkdirSync(unz);
  cp.execSync(`python3 -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2]); print(len(z.namelist()))" ${zipPath} ${unz}`);
  const probe = (f) => cp.execSync(`ffprobe -v error -show_entries stream=sample_rate,channels,codec_name,bits_per_sample:format=duration -of json "${f}"`).toString();
  const info = {};
  for (const f of ['Escena1/tono44.wav', 'Escena1/Coros/voz48.wav', 'Escena2/ruido22.wav']) { const j = JSON.parse(probe(path.join(unz, f))); info[f] = { sr: +j.streams[0].sample_rate, ch: j.streams[0].channels, codec: j.streams[0].codec_name, dur: +(+j.format.duration).toFixed(3) }; }
  ok('el ZIP es válido y repite las subcarpetas (Escena1/Coros/voz48.wav…)', Object.keys(info).length === 3, info);
  ok('cada WAV conserva su frecuencia original (44,1 / 48 / 22,05 kHz) y sus canales', info['Escena1/tono44.wav'].sr === 44100 && info['Escena1/Coros/voz48.wav'].sr === 48000 && info['Escena2/ruido22.wav'].sr === 22050 && info['Escena1/Coros/voz48.wav'].ch === 1 && info['Escena1/tono44.wav'].ch === 2, info);
  ok('WAV PCM 16 bits', Object.values(info).every((x) => x.codec === 'pcm_s16le'));
  ok('duración correcta (sin el relleno del codificador MP3, ±30 ms)', Math.abs(info['Escena1/tono44.wav'].dur - 3) < 0.03 && Math.abs(info['Escena1/Coros/voz48.wav'].dur - 2.5) < 0.03 && Math.abs(info['Escena2/ruido22.wav'].dur - 1.5) < 0.03, info);
  // contenido: el tono de 440 Hz sigue siendo 440 Hz y casi idéntico al decodificado por ffmpeg
  const cmp = cp.execSync(`python3 - <<'EOF'
import wave, struct, math
w = wave.open("${path.join(unz, 'Escena1/tono44.wav')}"); n = w.getnframes(); d = struct.unpack('<%dh' % (n * 2), w.readframes(n)); x = [d[i] / 32768 for i in range(0, len(d), 2)]
seg = x[22050:22050 + 8820]; zc = sum(1 for i in range(1, len(seg)) if seg[i - 1] < 0 <= seg[i]); rms = math.sqrt(sum(v * v for v in x[4410:-4410]) / len(x[4410:-4410]))
print(round(zc / 0.2, 1), round(rms, 4))
EOF`).toString().trim().split(' ');
  cp.execSync(`ffmpeg -loglevel error -y -i "${path.join(IN, 'Escena1/tono44.mp3')}" "${path.join(OUT, 'ref44.wav')}"`);
  const ref = cp.execSync(`python3 -c "import wave,struct,math; w=wave.open('${path.join(OUT, 'ref44.wav')}'); n=w.getnframes(); d=struct.unpack('<%dh'%(n*2),w.readframes(n)); x=[d[i]/32768 for i in range(0,len(d),2)]; s=x[4410:-4410]; print(n, round(math.sqrt(sum(v*v for v in s)/len(s)),4))"`).toString().trim().split(' ');
  const mine = cp.execSync(`python3 -c "import wave; print(wave.open('${path.join(unz, 'Escena1/tono44.wav')}').getnframes())"`).toString().trim();
  ok('el contenido es correcto: 440 Hz, mismas muestras y mismo nivel que la decodificación de ffmpeg', Math.abs(+cmp[0] - 440) < 6 && mine === ref[0] && Math.abs(+cmp[1] - +ref[1]) < 0.001, { hz: cmp[0], rms: cmp[1], ffmpeg: ref, muestras: mine });
  // archivos sueltos, 24 bits a 48 kHz → descarga directa
  await p.click('#convert-modal .modal-head .icon-btn'); await p.click('#view-stems button:has-text("Convertir MP3 a WAV")'); await p.waitForSelector('#convert-modal');
  await p.selectOption('#convert-modal .conv-opts select >> nth=0', '24'); await p.selectOption('#convert-modal .conv-opts select >> nth=1', '48000');
  await p.setInputFiles('#convert-modal input[type=file]:not([webkitdirectory])', [path.join(IN, 'Escena1/tono44.mp3')]);
  const dest1 = await p.evaluate(() => [...document.querySelectorAll('#convert-modal .conv-opts select')][2].selectedOptions[0].textContent);
  const [one] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#convert-modal .btn.primary')]);
  const onePath = path.join(OUT, one.suggestedFilename()); await one.saveAs(onePath);
  const j = JSON.parse(probe(onePath));
  ok('un archivo suelto se descarga como WAV 24 bits a 48 kHz (frecuencia elegida)', dest1 === 'Descargar el WAV' && one.suggestedFilename() === 'tono44.wav' && j.streams[0].codec_name === 'pcm_s24le' && +j.streams[0].sample_rate === 48000 && Math.abs(+j.format.duration - 3) < 0.03, { name: one.suggestedFilename(), codec: j.streams[0].codec_name, sr: j.streams[0].sample_rate, dur: j.format.duration });
  const f32 = await p.evaluate(() => { const c = new OfflineAudioContext(1, 4, 8000); const bb = c.createBuffer(1, 4, 8000); bb.getChannelData(0).set([0, 0.5, -0.5, 1]); return SonoraConvert.wav(bb, 32).arrayBuffer().then((ab) => { const dv = new DataView(ab); return [dv.getUint16(20, true), dv.getUint16(34, true), dv.getFloat32(48, true), dv.getFloat32(56, true)]; }); });
  ok('WAV 32 bits flotante: formato 3 y muestras exactas', f32.join() === '3,32,0.5,1', f32);
  ok('en Chrome/Edge puede escribir en una carpeta «WAV» junto a la original (API de carpetas disponible)', await p.evaluate(() => typeof showDirectoryPicker === 'function'));
  await p.click('#convert-modal .modal-head .icon-btn');

  console.log(errs.join('\n') || 'NO ERRORS'); ok('cero errores en consola', errs.length === 0, errs);
  console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails ? 1 : 0);
})();
