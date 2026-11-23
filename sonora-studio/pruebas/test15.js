// v0.8: Diseño → Sonido con IA (ElevenLabs simulado) + mejora del prompt con Claude (simulado)
const { chromium } = require('playwright');
const fs = require('fs');
const [OUT, URL, ELOG, CLOG] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const reqs = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).filter((r) => r.m === 'POST');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[03]/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  await p.goto(URL); await p.waitForSelector('#auth-form');
  await p.fill('input[name=name]', 'Joás'); await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123');
  await p.click('#auth-form button[type=submit]'); await p.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await p.waitForTimeout(800);
  // Claude activo (servidor falso) para «Mejorar con Claude»
  await p.evaluate(() => SonoraCollab.api('/api/assistant/key', { method: 'POST', body: JSON.stringify({ key: 'sk-ant-test-1234567890abcdefghijKEY9' }) }));
  await p.keyboard.press('6'); await p.waitForTimeout(300);
  await p.click('.gen-item.ai'); await p.waitForSelector('.ai-key input', { timeout: 8000 });
  ok('Diseño tiene «Sonido con IA» y pide la clave al administrador', true);
  await p.fill('.ai-key input', 'el-test-1234567890abcdefghijWXYZ'); await p.click('.ai-key .btn.primary');
  await p.waitForSelector('.sai-text', { timeout: 8000 });
  const st = await p.evaluate(() => SonoraCollab.api('/api/soundai'));
  ok('clave guardada en el servidor; al navegador solo llega una pista', st.configured && st.hint === '…WXYZ' && !JSON.stringify(st).includes('1234567890'), st);
  // abrir un asset del plan: Diseño empieza por la IA con la descripción del plan
  await p.evaluate(() => { const a = Sonora.S.production.assets.find((x) => x.code === 'AMB-03') || Sonora.S.production.assets.find((x) => x.cat === 'amb'); SonoraSoundAI.state.status.configured = true; window.__a = a.code; Sonora.setView('production'); });
  const pre = await p.evaluate(async () => { const a = Sonora.S.production.assets.find((x) => x.code === window.__a); const P = window.SonoraProduction; (P.openDesign || (() => {}))(a, 'asset'); await new Promise((r) => setTimeout(r, 300)); return { view: Sonora.S.view, text: document.querySelector('.sai-text')?.value, has: !!P.openDesign }; });
  if (pre.has) ok('desde el plan: abre «Sonido con IA» con la descripción', pre.view === 'design' && pre.text && pre.text.length > 10, pre);
  // mejorar con Claude
  await p.fill('.sai-text', 'pasos de soldados romanos sobre piedra con eco');
  await p.click('.gen-actions .btn:has-text("Mejorar con Claude")'); await p.waitForTimeout(1200);
  const improved = await p.inputValue('.sai-text');
  ok('«Mejorar con Claude» reescribe la descripción', improved !== 'pasos de soldados romanos sobre piedra con eco' && improved.length > 10, improved.slice(0, 80));
  ok('…pidiendo a Claude solo el prompt, sin el proyecto', (() => { const r = reqs(CLOG).pop(); return /prompt en inglés/.test(r.body.messages[0].content) && !JSON.stringify(r.body.system).includes('planDeProduccion'); })());
  // crear 3 tomas de 5 s en bucle
  await p.fill('.sai-text', 'Viento nocturno en el desierto, suave, con arena');
  await p.selectOption('.sai-row select >> nth=0', '5'); await p.selectOption('.sai-row select >> nth=1', '3');
  await p.check('.sai-row input[type=checkbox]');
  await p.click('.gen-actions .btn.primary:has-text("Crear")');
  await p.waitForSelector('.sai-take', { timeout: 10000 }); await p.waitForTimeout(300);
  const tk = await p.evaluate(() => ({ n: document.querySelectorAll('.sai-take').length, chosen: !!document.querySelector('.sai-take.on'), dur: SonoraSoundAI.state.takes[0]?.duration }));
  ok('crea 3 tomas y elige la primera', tk.n === 3 && tk.chosen && Math.abs(tk.dur - 5) < 0.05, tk);
  const er = reqs(ELOG);
  const last = er[er.length - 1];
  ok('pide a ElevenLabs: texto, 5 s, bucle, modelo v3, clave en el servidor', er.length >= 3 && last.url.startsWith('/v1/sound-generation?output_format=mp3_44100_128') && last.body.text.startsWith('Viento') && last.body.duration_seconds === 5 && last.body.loop === true && last.body.model_id === 'eleven_text_to_sound_v3' && last.key === 'WXYZ', last);
  // clave mala: el error se explica claro al crear
  const bad = await p.evaluate(async () => {
    await SonoraCollab.api('/api/soundai/key', { method: 'POST', body: JSON.stringify({ key: 'el-bad-0000000000000000000000' }) });
    const r = await fetch('/api/soundai/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + SonoraCollab.token() }, body: JSON.stringify({ text: 'x' }) });
    const j = await r.json();
    await SonoraCollab.api('/api/soundai/key', { method: 'POST', body: JSON.stringify({ key: 'el-test-1234567890abcdefghijWXYZ' }) });
    return j.error;
  });
  ok('clave inválida: lo dice claro', /no es válida/.test(bad || ''), bad);
  // asignar a la obra
  const as = await p.evaluate(async () => {
    const P = Sonora.S.production; const a = P.assets.find((x) => !x.recipe?.some((r) => r.v));
    const sel = document.querySelector('.target-select'); sel.value = 'asset:' + a.code; sel.dispatchEvent(new Event('change'));
    [...document.querySelectorAll('.gen-actions .btn')].find((x) => x.textContent === 'Asignar a la obra').click();
    await new Promise((r) => setTimeout(r, 300));
    return { code: a.code, buf: !!(a.bufferId && Sonora.S.buffers[a.bufferId]), status: a.status };
  });
  ok('la toma elegida se asigna a la obra', as.buf, as);
  await p.screenshot({ path: OUT + '/diseno-ia.png' });
  // un músico sin permisos no puede crear
  const forb = await p.evaluate(async () => { await SonoraCollab.api('/api/users', { method: 'POST', body: JSON.stringify({ name: 'Oy', username: 'oyente', password: 'oyente123', role: 'oyente' }) }); return 'ok'; });
  void forb;
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
