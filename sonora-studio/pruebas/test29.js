// T2-11 · Exportar desde el Arreglo: completo, todas las pistas (ZIP o sueltas), una pista (⤓), por categoría,
// región del bucle, 44,1/48 kHz y 16/24/32 bits. Uso: node test29.js http://localhost:PUERTO/ [carpeta de capturas]
const { chromium } = require('playwright');
const [URL, OUT] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (await p.$('input[name=name]')) await p.fill('input[name=name]', 'Admin');
  await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#splash') || (document.querySelector('#btn-start')?.offsetParent && !document.querySelector('#btn-start').disabled), null, { timeout: 60000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(600);
  await p.evaluate(() => {
    const SN = Sonora, ctx = SN.ctx, sr = ctx.sampleRate;
    const tone = (name, secs, f) => { const n = Math.round(secs * sr), buf = ctx.createBuffer(2, n, sr); for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = 0.25 * Math.sin(2 * Math.PI * f * i / sr); } return SN.addBuffer(name, buf, 'Pruebas'); };
    SN.S.tracks.slice().forEach((t) => { SN.S.tracks = SN.S.tracks.filter((x) => x !== t); });
    SN.S.bpm = 120; document.querySelector('#bpm').value = 120;
    const mk = (name, role, f, at) => { const t = SN.createTrack(name, { role }); t.clips.push(SN.makeClip(tone(name + '.wav', 2, f), at)); return t; };
    mk('Cuerdas', 'soundtrack', 220, 0); mk('Piano', 'soundtrack', 330, 2); mk('Pasos', 'foley', 880, 4);
    SN.S.loop = { on: true, start: 0, end: 4 };
    window.__dl = []; Sonora.download = (blob, name) => window.__dl.push({ name, blob });
    SN.applyAll(); SN.setView('arrange'); SN.renderAll();
    window.wavInfo = async (blob) => { const dv = new DataView(await blob.arrayBuffer()); return { fmt: dv.getUint16(20, true), ch: dv.getUint16(22, true), sr: dv.getUint32(24, true), bits: dv.getUint16(34, true), frames: dv.getUint32(40, true) / (dv.getUint16(22, true) * dv.getUint16(34, true) / 8) }; };
    window.unzip = async (blob) => { const u = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(u.buffer); const n = dv.getUint16(u.length - 22 + 10, true), out = []; let off = 0; for (let i = 0; i < n; i++) { const nl = dv.getUint16(off + 26, true), sz = dv.getUint32(off + 18, true); out.push({ name: new TextDecoder().decode(u.slice(off + 30, off + 30 + nl)), blob: new Blob([u.slice(off + 30 + nl, off + 30 + nl + sz)]) }); off += 30 + nl + sz; } return out; };
  });
  await p.waitForTimeout(300);
  const heads = await p.evaluate(() => [...document.querySelectorAll('#arr-rows .th .tdl')].map((x) => x.getAttribute('aria-label')));
  ok('cada pista tiene su botón ⤓', heads.length === 3, heads);
  await p.click('#arr-export'); await p.waitForSelector('#arrexport');
  await p.waitForTimeout(400); if (OUT) await p.screenshot({ path: OUT + '/arreglo_exportar.png' });
  const opts = await p.evaluate(() => [...document.querySelectorAll('#arrexport .ax-opt b')].map((x) => x.textContent));
  ok('el diálogo ofrece: completo, todas, una, por categoría, rango, frecuencia y bits', ['Arreglo completo', 'Todas las pistas por separado', 'Solo una pista', 'Por categoría', 'Todo el arreglo', 'Solo la región del bucle', '44,1 kHz', '48 kHz', '16 bits', '24 bits', '32 flotante'].every((x) => opts.includes(x)), opts);
  ok('«Solo una pista» propone una pista con clips', await p.evaluate(() => !!document.querySelector('#arrexport select').value));
  const pick = (name, val) => p.evaluate(([n, v]) => { const i = document.querySelector(`#arrexport input[name=${n}][value="${v}"]`); i.checked = true; i.dispatchEvent(new Event('change')); }, [name, val]);
  const exportNow = async () => { await p.evaluate(() => { window.__dl = []; }); await p.click('#arrexport .modal-actions .btn.primary'); await p.waitForFunction(() => /Listo|No se pudo/.test(document.querySelector('#arrexport .ax-status').textContent), null, { timeout: 60000 }); return p.evaluate(() => document.querySelector('#arrexport .ax-status').textContent); };

  console.log('— Todas las pistas');
  await pick('what', 'tracks'); await pick('pack', 'zip'); await pick('sr', 48000); await pick('bits', 24); await pick('range', 'all');
  const st1 = await exportNow();
  const z = await p.evaluate(async () => { const d = window.__dl; const files = await unzip(d[0].blob); return { n: d.length, zip: d[0].name, files: await Promise.all(files.map(async (f) => ({ name: f.name, ...(await wavInfo(f.blob)) }))) }; });
  ok('un solo ZIP con una WAV por pista (48 kHz, 24 bits)', z.n === 1 && /\.zip$/.test(z.zip) && z.files.length === 3 && z.files.every((f) => f.sr === 48000 && f.bits === 24 && f.fmt === 1), { st1, z });
  ok('los archivos llevan el orden y el nombre de la pista', z.files.map((f) => f.name).join('|') === '01 Cuerdas.wav|02 Piano.wav|03 Pasos.wav', z.files.map((f) => f.name));
  await pick('pack', 'loose'); await exportNow();
  ok('o como archivos sueltos', (await p.evaluate(() => window.__dl.map((d) => d.name))).length === 3);

  console.log('— Arreglo completo, región del bucle y formatos');
  await pick('what', 'mix'); await pick('sr', 44100); await pick('bits', 16); await exportNow();
  const mix = await p.evaluate(async () => ({ n: window.__dl.length, name: window.__dl[0].name, ...(await wavInfo(window.__dl[0].blob)) }));
  ok('completo: un WAV 44,1 kHz / 16 bits', mix.n === 1 && mix.sr === 44100 && mix.bits === 16 && mix.fmt === 1 && /mezcla/.test(mix.name), mix);
  await pick('range', 'loop'); await exportNow();
  const lp = await p.evaluate(async () => ({ name: window.__dl[0].name, ...(await wavInfo(window.__dl[0].blob)) }));
  ok('solo el bucle: dura exactamente la región (4 tiempos a 120 = 2 s)', lp.frames === 2 * 44100 && /bucle/.test(lp.name), lp);
  await pick('range', 'all'); await pick('bits', 32); await exportNow();
  const f32 = await p.evaluate(async () => wavInfo(window.__dl[0].blob));
  ok('32 bits flotante (formato IEEE)', f32.fmt === 3 && f32.bits === 32, f32);
  await pick('what', 'roles'); await pick('pack', 'loose'); await pick('bits', 24); await exportNow();
  ok('por categoría: un stem por categoría usada (ST y FOL)', (await p.evaluate(() => window.__dl.map((d) => d.name.split(' ')[0]).sort().join())) === 'FOL,ST');
  await p.evaluate(() => document.querySelector('#arrexport').remove());

  console.log('— Una pista con su botón ⤓');
  await p.evaluate(() => { window.__dl = []; }); await p.click('#arr-rows .th .tdl >> nth=1');
  await p.waitForFunction(() => window.__dl.length === 1, null, { timeout: 30000 });
  const one = await p.evaluate(async () => ({ name: window.__dl[0].name, ...(await wavInfo(window.__dl[0].blob)) }));
  ok('⤓ exporta solo esa pista (con el último formato: 44,1 kHz / 24 bits)', one.name === 'Piano.wav' && one.sr === 44100 && one.bits === 24, one);
  const peak = await p.evaluate(async () => { const buf = await Sonora.ctx.decodeAudioData(await window.__dl[0].blob.arrayBuffer()); let m = 0; buf.getChannelData(0).forEach((v) => { m = Math.max(m, Math.abs(v)); }); return +m.toFixed(3); });
  ok('la pista sale sin el máster: su nivel es el del canal (0,25 × ley de panorama −3 dB = 0,177)', Math.abs(peak - 0.25 * Math.SQRT1_2) < 0.01, peak);
  ok('sin errores de página', errs.length === 0, errs);
  console.log(fails ? `FALLAS: ${fails}` : 'TODO OK'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
