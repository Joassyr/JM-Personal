// T2-09 · Función: al recargar o volver a abrir no suena nada solo; la lista, el cursor (en espera) y los audios siguen.
// Uso: node test28.js http://localhost:PUERTO/
const { chromium } = require('playwright');
const [URL] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const ESC = { cues: [
  { id: 'Q1', descripcion: 'Ambiente en bucle', subcues: [{ tipo: 'audio', archivo: 'amb.wav', loop: { infinito: true } }] },
  { id: 'Q2', descripcion: 'Auto-start 1 s después de Q1', activacion: { tipo: 'auto_start', punto: 'despues_del_inicio', retardo_s: 1, ref: 'Q1' }, subcues: [{ tipo: 'audio', archivo: 'golpe.wav' }] },
  { id: 'Q3', descripcion: 'Siguiente', subcues: [{ tipo: 'audio', archivo: 'golpe.wav' }] },
] };
const enter = async (p, first) => {
  await p.goto(URL);
  if (first) { await p.waitForSelector('#auth-form'); await p.fill('input[name=name]', 'Op'); await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]'); }
  await p.waitForFunction(() => !document.querySelector('#splash') || (document.querySelector('#btn-start')?.offsetParent && !document.querySelector('#btn-start').disabled), null, { timeout: 60000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(600); await p.keyboard.press('7'); await p.waitForTimeout(400);
};
const level = (p) => p.evaluate(() => new Promise((r) => { const an = Sonora.ctx.createAnalyser(); SonoraCues.tap().connect(an); setTimeout(() => { const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let s = 0; for (const v of d) s += v * v; r(Math.sqrt(s / d.length)); }, 300); }));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await enter(p, true);
  await p.evaluate((ESC) => {
    const ctx = Sonora.ctx, sr = ctx.sampleRate;
    const tone = (name, secs, f) => { const n = Math.round(secs * sr), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * f * i / sr); return Sonora.addBuffer(name, buf, 'Pruebas'); };
    tone('amb.wav', 2, 300); tone('golpe.wav', 3, 700);
    SonoraCues.importShow(ESC, 'replace');
  }, ESC);
  await p.waitForTimeout(400);
  await p.evaluate(() => SonoraCues.go()); await p.waitForTimeout(1600);
  const before = await p.evaluate(() => ({ active: SonoraCues.active().map((i) => i.code), cursor: SonoraCues.R.cursor }));
  ok('antes de recargar: Q1 en bucle y Q2 (auto-start) suenan', before.active.includes('Q1') && before.active.includes('Q2'), before);
  ok('y hay sonido', (await level(p)) > 0.01);
  await p.waitForTimeout(1500); // que el cambio llegue al servidor

  console.log('— Recargar la página en plena función');
  await enter(p, false); await p.waitForTimeout(2500);
  const after = await p.evaluate(() => ({ active: SonoraCues.active().map((i) => i.code), cues: Sonora.S.production.cues.map((c) => c.code), cursor: SonoraCues.R.cursor, states: Sonora.S.production.cues.map((c) => SonoraCues.stateOf?.(c)) }));
  ok('al volver no suena ninguna cue sola', after.active.length === 0, after.active);
  ok('silencio en la salida de Función', (await level(p)) < 1e-4);
  ok('la lista de cues sigue completa', ['Q1', 'Q2', 'Q3'].every((c) => after.cues.includes(c)), after.cues);
  ok('la cue en espera sigue donde estaba', after.cursor === before.cursor, { antes: before.cursor, despues: after.cursor });
  await p.evaluate(() => SonoraCues.go()); await p.waitForTimeout(800);
  const again = await p.evaluate(() => SonoraCues.active().map((i) => i.code));
  ok('GO después de recargar dispara la cue en espera (y sus audios cargaron)', again.length >= 1, again);
  await p.evaluate(() => SonoraCues.stopAll('prueba'));

  console.log('— Cerrar y volver a abrir (pestaña nueva)');
  await p.close(); const q = await ctx.newPage(); q.on('pageerror', (e) => errs.push(e.message)); q.on('dialog', (d) => d.accept());
  await enter(q, false); await q.waitForTimeout(2500);
  ok('al abrir de nuevo tampoco suena nada solo', (await q.evaluate(() => SonoraCues.active().length)) === 0 && (await level(q)) < 1e-4);
  ok('sin errores de página', errs.length === 0, errs.slice(0, 3));
  console.log(fails ? `FALLAS: ${fails}` : 'TODO OK'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
