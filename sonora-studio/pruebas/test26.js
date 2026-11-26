// Separar 0.15.1: descargar todas las pistas (ZIP o sueltas) o solo una; tempo en BPM con pasos de 1 y 5
const { chromium } = require('playwright');
const [URL, OUT] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const login = async (p, user, pass, name) => {
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (name && await p.$('input[name=name]')) await p.fill('input[name=name]', name);
  await p.fill('input[name=username]', user); await p.fill('input[name=password]', pass);
  await p.click('#auth-form button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 }); await p.waitForTimeout(400);
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); } await p.waitForTimeout(800);
};
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await login(p, 'admin', 'secreto123', 'Prueba');
  await p.click('#views button[data-view=stems]'); await p.waitForTimeout(300);
  // canción sintética: bombo a 120 BPM + bajo + tono agudo (8 s, estéreo)
  await p.evaluate(async () => {
    const sr = 44100, n = sr * 8, oc = new OfflineAudioContext(2, n, sr);
    const buf = oc.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) { const t = i / sr, bt = t % 0.5; d[i] = 0.6 * Math.exp(-bt * 30) * Math.sin(2 * Math.PI * 60 * bt) + 0.15 * Math.sin(2 * Math.PI * 110 * t) + 0.08 * Math.sin(2 * Math.PI * (c ? 880 : 660) * t); } }
    const f = new File([Sonora.Engine ? Sonora.Engine.encodeWav(buf) : Engine.encodeWav(buf)], 'Prueba 120.wav', { type: 'audio/wav' });
    window.__dl = []; Sonora.download = (blob, name) => window.__dl.push({ name, size: blob.size, type: blob.type, blob });
    await SonoraStems.loadFile(f);
  });
  await p.waitForFunction(() => SonoraStems.state.analysis && !SonoraStems.state.busy, null, { timeout: 60000 });
  const det = await p.evaluate(() => Math.round(SonoraStems.state.analysis.bpm || 0));
  ok('se detecta el BPM original (≈120)', Math.abs(det - 120) <= 2 || Math.abs(det - 60) <= 1 || Math.abs(det - 240) <= 2, det);

  console.log('— Tempo en BPM');
  const T = await p.evaluate(() => {
    const q = () => document.querySelector('.mo-tempo');
    return { label: q().querySelector('small').textContent, steps: [...q().querySelectorAll('button:not(.mo-orig)')].map((x) => x.textContent), val: q().querySelector('.mo-bpm')?.value, unit: q().querySelector('b span')?.textContent.trim() };
  });
  ok('el control se llama Tempo y tiene −5 −1 +1 +5', T.label === 'Tempo' && T.steps.join(' ') === '−5 −1 +1 +5', T);
  ok('muestra un BPM entero editable', T.unit === 'BPM' && String(det) === T.val, T);
  // fija el original en 120 para que las cuentas sean exactas
  await p.evaluate(() => { SonoraStems.state.baseBpm = 120; SonoraStems.state.tempo = 1; Sonora.Views.stems.render(); });
  const click = async (label) => { await p.evaluate((l) => [...document.querySelectorAll('.mo-tempo button')].find((x) => x.textContent === l).click(), label); await p.waitForTimeout(60); return p.evaluate(() => [document.querySelector('.mo-tempo .mo-bpm').value, SonoraStems.state.tempo]); };
  ok('+1 → 121 BPM', (await click('+1'))[0] === '121');
  ok('+5 → 126 BPM', (await click('+5'))[0] === '126');
  ok('−5 → 121 BPM', (await click('−5'))[0] === '121');
  const r1 = await click('−1');
  ok('−1 → 120 BPM y la velocidad vuelve exactamente a 1', r1[0] === '120' && r1[1] === 1, r1);
  await p.fill('.mo-tempo .mo-bpm', '97'); await p.press('.mo-tempo .mo-bpm', 'Enter'); await p.waitForTimeout(80);
  const typed = await p.evaluate(() => [document.querySelector('.mo-tempo .mo-bpm').value, SonoraStems.state.tempo, document.querySelector('.mo-chips').textContent]);
  ok('escribir 97 deja el tempo en 97 BPM (factor 97/120) y el encabezado lo refleja', typed[0] === '97' && Math.abs(typed[1] - 97 / 120) < 1e-9 && typed[2].includes('97'), typed);
  await p.fill('.mo-tempo .mo-bpm', '400'); await p.press('.mo-tempo .mo-bpm', 'Enter'); await p.waitForTimeout(80);
  ok('no pasa de 1,5× el original (180 BPM)', (await p.evaluate(() => document.querySelector('.mo-tempo .mo-bpm').value)) === '180');
  await p.fill('.mo-tempo .mo-bpm', '20'); await p.press('.mo-tempo .mo-bpm', 'Enter'); await p.waitForTimeout(80);
  ok('no baja de la mitad del original (60 BPM)', (await p.evaluate(() => document.querySelector('.mo-tempo .mo-bpm').value)) === '60');
  // aplica de verdad el cambio (vocoder) a 110 BPM y comprueba la duración
  await p.evaluate(() => SonoraStems.setBpm(110));
  await p.waitForTimeout(900); await p.waitForFunction(() => !SonoraStems.state.busy, null, { timeout: 120000 });
  const durs = await p.evaluate(() => [SonoraStems.state.original.duration, SonoraStems.state.mixShifted?.duration]);
  ok('a 110 BPM el audio dura 120/110 veces más (sin cambiar el tono)', durs[1] && Math.abs(durs[1] / durs[0] - 120 / 110) < 0.01, durs);

  console.log('— Separar y descargar');
  await p.evaluate(() => { SonoraStems.state.method = 'dsp'; return SonoraStems.separate(); });
  await p.waitForFunction(() => SonoraStems.state.stems && !SonoraStems.state.busy, null, { timeout: 180000 });
  await p.waitForTimeout(300);
  const sd = await p.evaluate(() => Object.values(SonoraStems.state.stems).map((b) => +b.duration.toFixed(2)));
  ok('al separar con el tempo cambiado, las pistas salen ya a 110 BPM', sd.every((d) => Math.abs(d / 8 - 120 / 110) < 0.01), sd);
  const info = await p.evaluate(() => ({ rows: document.querySelectorAll('.mo-row').length, dl: [...document.querySelectorAll('.mo-row .mo-dl')].map((x) => x.title), opts: [...document.querySelectorAll('.mo-export option, .mo-export optgroup')].map((o) => o.tagName === 'OPTGROUP' ? '[' + o.label + ']' : o.value) }));
  ok('cada pista tiene su botón de descargar', info.rows > 1 && info.dl.length === info.rows, info.dl);
  ok('el menú ofrece todas (ZIP / sueltas) y cada pista por separado', info.opts.includes('zip') && info.opts.includes('loose') && info.opts.filter((o) => o.startsWith('one:')).length === info.rows && info.opts.includes('[Solo una pista]'), info.opts);
  await p.evaluate(() => { window.__dl = []; document.querySelectorAll('.mo-row .mo-dl')[0].click(); });
  const one = await p.evaluate(() => window.__dl.map((d) => [d.name, d.type, d.size]));
  ok('el botón de una pista descarga solo esa, en WAV, con el tempo en el nombre', one.length === 1 && /\.wav$/.test(one[0][0]) && /110bpm/.test(one[0][0]) && one[0][2] > 44, one);
  await p.evaluate(() => { window.__dl = []; const s = document.querySelector('.mo-export'); s.value = 'one:' + Object.keys(SonoraStems.state.stems)[1]; s.dispatchEvent(new Event('change')); });
  const one2 = await p.evaluate(() => window.__dl.map((d) => d.name));
  ok('«Solo una pista» desde el menú descarga una', one2.length === 1, one2);
  await p.evaluate(() => { window.__dl = []; const s = document.querySelector('.mo-export'); s.value = 'zip'; s.dispatchEvent(new Event('change')); });
  await p.waitForFunction(() => window.__dl.length && !SonoraStems.state.busy, null, { timeout: 60000 });
  const zip = await p.evaluate(async () => {
    const d = window.__dl[0], u = new Uint8Array(await d.blob.arrayBuffer()), dv = new DataView(u.buffer);
    let eocd = u.length - 22; const count = dv.getUint16(eocd + 10, true);
    const names = []; let off = 0; for (let i = 0; i < count; i++) { const nl = dv.getUint16(off + 26, true), sz = dv.getUint32(off + 18, true); names.push(new TextDecoder().decode(u.slice(off + 30, off + 30 + nl)) + ':' + new TextDecoder().decode(u.slice(off + 30 + nl, off + 34 + nl))); off += 30 + nl + sz; }
    return { name: d.name, type: d.type, pk: u[0] === 0x50 && u[1] === 0x4b, count, names, stems: Object.keys(SonoraStems.state.stems).length, files: window.__dl.length };
  });
  ok('«Todas (ZIP)» descarga UN archivo .zip válido con una WAV por pista', zip.files === 1 && zip.pk && /\.zip$/.test(zip.name) && zip.count === zip.stems && zip.names.every((n) => /\.wav:RIFF$/.test(n)), zip);
  await p.evaluate(() => { window.__dl = []; const s = document.querySelector('.mo-export'); s.value = 'loose'; s.dispatchEvent(new Event('change')); });
  await p.waitForTimeout(400 * 10);
  const loose = await p.evaluate(() => [window.__dl.length, Object.keys(SonoraStems.state.stems).length]);
  ok('«Todas (archivos sueltos)» descarga una WAV por pista', loose[0] === loose[1], loose);
  if (OUT) await p.screenshot({ path: `${OUT}/separar_descargas_tempo.png` });
  ok('sin errores de página', errs.length === 0, errs);
  console.log(fails ? `FALLAS: ${fails}` : 'TODO OK'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
