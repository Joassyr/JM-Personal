// v0.7: arranque con sesión recordada (sin permiso de autoplay), efectos aislados por pista/clip, asistente
const { chromium } = require('playwright');
const fs = require('fs');
const [OUT, URL, LOG] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const posts = () => fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).filter((r) => r.m === 'POST');
(async () => {
  const b = await chromium.launch(); // SIN --autoplay-policy: como el Chrome del usuario
  const errs = [];
  const mk = async (name) => { const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(name + ' PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/401|400|403/.test(m.text())) errs.push(name + ' CONSOLE ' + m.text()); }); return p; };
  const A = await mk('admin');
  await A.goto(URL); await A.waitForSelector('#auth-form');
  await A.fill('input[name=name]', 'Joás'); await A.fill('input[name=username]', 'admin'); await A.fill('input[name=password]', 'secreto123');
  await A.click('#auth-form button[type=submit]');
  await A.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await A.click('#btn-start'); await A.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  await A.waitForTimeout(2500);
  // 1) volver a abrir con la sesión recordada: antes se quedaba en «Conectando con el equipo…»
  const t0 = Date.now(); await A.reload();
  let opened = false; try { await A.waitForSelector('#splash', { state: 'detached', timeout: 20000 }); opened = true; } catch (e) { /* */ }
  ok('con la sesión recordada abre sin quedarse en «Conectando…»', opened, { seg: ((Date.now() - t0) / 1000).toFixed(1), texto: opened ? null : await A.evaluate(() => document.querySelector('#splash-progress span')?.textContent) });
  const st0 = await A.evaluate(() => Sonora.ctx.state);
  await A.mouse.click(700, 500); await A.waitForTimeout(300);
  ok('el audio se enciende con el primer clic', (await A.evaluate(() => Sonora.ctx.state)) === 'running', [st0, await A.evaluate(() => Sonora.ctx.state)]);

  // 2) un efecto de clip o de pista NO afecta a las demás pistas
  const iso = await A.evaluate(async () => {
    const ctx = Sonora.ctx, sr = 44100, buf = ctx.createBuffer(2, sr, sr);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < sr; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * 220 * i / sr); }
    const id = Sonora.addBuffer('Guitarra test', buf, 'Pruebas');
    const g = Sonora.createTrack('Guitarra', { role: 'score', volDb: 0 }), v = Sonora.createTrack('Voz', { role: 'voz', volDb: 0 });
    [g, v].forEach((t) => { t.fx.reverbMix = 0; t.fx.delayMix = 0; Sonora.applyTrack(t); t.clips.push(Sonora.makeClip(id, 0)); });
    Sonora.renderAll();
    const sig = (bb) => { const d = bb.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i += 7) s += d[i] * d[i]; return s; };
    const v0 = sig(await Sonora.renderOffline(v)), g0 = sig(await Sonora.renderOffline(g));
    g.clips[0].efx = [{ id: 'distorsion', on: true, params: { drive: 0.9 } }];
    const v1 = sig(await Sonora.renderOffline(v)), g1 = sig(await Sonora.renderOffline(g));
    g.fx.reverbMix = 0.6; Sonora.applyTrack(g);
    const v2 = sig(await Sonora.renderOffline(v));
    Sonora.S.tracks.forEach((t) => { if (t !== g && t !== v) t.mute = true; });
    Sonora.seek(0); Sonora.play(); await new Promise((r) => setTimeout(r, 300));
    const live = Sonora.S.srcs.filter((s) => s.chain).length; Sonora.pause();
    Sonora.S.tracks.forEach((t) => { t.mute = false; });
    return { v0, v1, v2, g0, g1, live, vEfx: v.clips[0].efx?.length || 0 };
  });
  ok('distorsión en el clip de guitarra: la voz suena igual', Math.abs(iso.v1 - iso.v0) < 1e-6 && iso.vEfx === 0, iso);
  ok('…y la guitarra sí cambia', Math.abs(iso.g1 - iso.g0) > 1e-3, [iso.g0, iso.g1]);
  ok('reverb de la pista guitarra: la voz sigue igual', Math.abs(iso.v2 - iso.v0) < 1e-6);
  ok('en vivo, solo el clip con capas lleva cadena', iso.live === 1, iso.live);

  // 3) asistente
  await A.click('#btn-assistant'); await A.waitForSelector('#assistant.open .ai-key');
  ok('el administrador ve cómo activarlo', !!(await A.$('#assistant .ai-key input[type=password]')));
  await A.fill('#assistant .ai-key input', 'sk-ant-bad-0000000000000000000000'); await A.click('#assistant .ai-key .btn.primary');
  await A.waitForTimeout(1500);
  const badMsg = await A.evaluate(() => [...document.querySelectorAll('#assistant .ai-key p.hint')].pop()?.textContent);
  ok('clave inválida: lo dice claro', /no es válida/.test(badMsg || ''), badMsg);
  await A.fill('#assistant .ai-key input', 'sk-ant-test-1234567890abcdefghijKEY9'); await A.click('#assistant .ai-key .btn.primary');
  await A.waitForSelector('#ai-input', { timeout: 5000 });
  const st = await A.evaluate(() => SonoraCollab.api('/api/assistant'));
  ok('clave guardada; al navegador solo llega una pista', st.configured && st.hint === '…KEY9' && !JSON.stringify(st).includes('1234567890'), st);
  await A.selectOption('#assistant .ai-quick', 'falta');
  await A.waitForSelector('#assistant .ai-msg.assistant .ai-tools', { timeout: 10000 });
  const ans = await A.evaluate(() => { const bb = [...document.querySelectorAll('#assistant .ai-msg.assistant .ai-bubble')].pop(); return { html: bb.innerHTML, text: bb.textContent }; });
  ok('responde en streaming con tabla y lista', /<table>/.test(ans.html) && /<li><b>FX-13<\/b>/.test(ans.html) && /Veo tu plan/.test(ans.text), ans.text.slice(0, 120));
  const last = posts().pop();
  ok('pide a claude-opus-5-5 con respaldo y esfuerzo', last.body.model === 'claude-opus-5-5' && /server-side-fallback-2026-07-01/.test(last.beta) && last.body.fallbacks === 'default' && last.body.output_config?.effort === 'medium' && last.body.stream === true, { beta: last.beta, fb: last.body.fallbacks, eff: last.body.output_config });
  const sys = JSON.stringify(last.body.system);
  ok('envía el contexto: plan, pistas y efectos de clip', /planDeProduccion/.test(sys) && /Se nos ha dado un niño/.test(sys) && /Guitarra/.test(sys) && /Distorsi/.test(sys));
  await A.click('#assistant .ai-check input'); await A.fill('#ai-input', 'Receta de una risa en catedral'); await A.press('#ai-input', 'Enter');
  await A.waitForFunction(() => document.querySelectorAll('#assistant .ai-msg.assistant .ai-tools').length === 2, null, { timeout: 10000 });
  const r2 = posts().pop();
  ok('conversación con historial; sin proyecto si se desmarca', r2.body.messages.length === 3 && !/planDeProduccion/.test(JSON.stringify(r2.body.system)), r2.body.messages.map((m) => m.role));
  await A.screenshot({ path: OUT + '/assistant.png' });
  await A.reload(); await A.waitForSelector('#splash', { state: 'detached', timeout: 20000 });
  await A.click('#btn-assistant'); await A.waitForTimeout(500);
  ok('la conversación se conserva al recargar', (await A.$$('#assistant .ai-msg')).length === 4);

  // 4) músico: puede consultar, no ve la configuración
  await A.evaluate(() => SonoraCollab.api('/api/users', { method: 'POST', body: JSON.stringify({ name: 'Ana', username: 'ana', password: 'violin123', role: 'musico' }) }));
  const M = await mk('musico'); await M.goto(URL); await M.waitForSelector('#auth-form');
  await M.fill('input[name=username]', 'ana'); await M.fill('input[name=password]', 'violin123'); await M.click('#auth-form button[type=submit]');
  await M.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  await M.click('#btn-assistant'); await M.waitForSelector('#ai-input');
  ok('el músico no ve la clave ni ⚙', !(await M.$('#assistant [title="Configurar la clave de la API"]')));
  const forb = await M.evaluate(() => SonoraCollab.api('/api/assistant/key', { method: 'POST', body: JSON.stringify({ key: '' }) }).then(() => 'ok', (e) => e.message));
  ok('…ni puede cambiarla', /administrador/.test(forb), forb);
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
