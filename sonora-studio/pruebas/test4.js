// Prueba de colaboración: admin + músico en dos navegadores contra el servidor real
const { chromium } = require('playwright');
const OUT = process.argv[2], URL = 'http://localhost:8099/';
const log = (...a) => console.log(...a);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const mk = async (name) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(name + ' PAGEERR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/401/.test(m.text())) errs.push(name + ' CONSOLE ' + m.text()); });
    return p;
  };
  const A = await mk('admin');
  await A.goto(URL); await A.waitForSelector('#auth-form');
  await A.screenshot({ path: OUT + '/v2-setup.png' });
  await A.fill('input[name=name]', 'Director Musical'); await A.fill('input[name=username]', 'director'); await A.fill('input[name=password]', 'secreto123');
  await A.click('#auth-form button[type=submit]');
  await A.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await A.click('#btn-start');
  await A.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  await A.waitForTimeout(1200);
  log('admin tracks', await A.evaluate(() => Sonora.S.tracks.length));
  // crear músico desde el panel
  await A.click('.people button[data-tip="Usuarios y permisos"]'); await A.waitForSelector('.new-user');
  await A.fill('.new-user input[name=name]', 'Ana Violín'); await A.fill('.new-user input[name=username]', 'ana'); await A.fill('.new-user input[name=password]', 'violin123');
  await A.click('.new-user button[type=submit]'); await A.waitForTimeout(600);
  await A.screenshot({ path: OUT + '/v2-admin.png' });
  // asignar la pista Ambientes a Ana
  await A.click('.ucard:has-text("Ana Violín") .track-assign .chip:has-text("Ambientes")'); await A.waitForTimeout(500);
  await A.click('.modal-head .icon-btn');
  // músico entra
  const M = await mk('musico');
  await M.goto(URL); await M.waitForSelector('#auth-form');
  await M.fill('input[name=username]', 'ana'); await M.fill('input[name=password]', 'violin123');
  await M.click('#auth-form button[type=submit]');
  await M.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  await M.waitForTimeout(800);
  log('musico tracks', await M.evaluate(() => Sonora.S.tracks.map((t) => t.name + (Sonora.Hooks.canEdit(t) ? '(edita)' : '(bloq)')).join(', ')));
  log('musico production cues', await M.evaluate(() => Sonora.S.production?.cues.length));
  // admin genera un ambiente y lo pone en el arreglo -> el músico debe recibir clip + audio
  await A.evaluate(async () => { const P = Sonora.S.production; const a = P.assets.find((x) => x.code === 'AMB-06'); await SonoraProduction.quickGenerate(a, 'asset'); });
  await A.waitForTimeout(500);
  await A.evaluate(() => { const t = Sonora.S.tracks.find((x) => x.role === 'amb'); const a = Sonora.S.production.assets.find((x) => x.code === 'AMB-06'); t.clips.push(Sonora.makeClip(a.bufferId, 0)); Sonora.renderAll(); });
  await A.waitForTimeout(2500);
  log('musico ve AMB-06', await M.evaluate(() => { const a = Sonora.S.production.assets.find((x) => x.code === 'AMB-06'); return { status: a.status, hasBuf: !!Sonora.S.buffers[a.bufferId], clips: Sonora.S.tracks.find((x) => x.role === 'amb').clips.length }; }));
  // músico edita su pista asignada (permitido) y una ajena (rechazada)
  await M.evaluate(() => { const t = Sonora.S.tracks.find((x) => x.role === 'amb'); t.volDb = -20; const o = Sonora.S.tracks.find((x) => x.role === 'score'); o.name = 'HACKEADO'; });
  await M.waitForTimeout(1500);
  log('admin ve vol amb', await A.evaluate(() => Sonora.S.tracks.find((x) => x.role === 'amb').volDb), 'nombre score', await A.evaluate(() => Sonora.S.tracks.find((x) => x.role === 'score').name));
  log('musico score revertido', await M.evaluate(() => Sonora.S.tracks.find((x) => x.role === 'score').name));
  // chat
  await M.evaluate(() => document.querySelector('.people button[data-tip="Chat del equipo"]').click());
  await M.fill('#chat footer input', 'Ya escuché AMB-06, me gusta 👍'); await M.press('#chat footer input', 'Enter');
  await A.waitForTimeout(800);
  log('admin chat', await A.evaluate(() => document.querySelector('.people .badge')?.textContent));
  await M.keyboard.press('Escape').catch(() => {});
  await A.keyboard.press('6'); await A.waitForTimeout(400);
  await A.screenshot({ path: OUT + '/v2-collab-admin.png' });
  await M.evaluate(() => Sonora.setView('arrange')); await M.waitForTimeout(400);
  await M.screenshot({ path: OUT + '/v2-collab-musico.png' });
  // reconexión: recarga del músico mantiene el estado
  await M.reload(); await M.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await M.waitForTimeout(800);
  log('musico tras recarga', await M.evaluate(() => ({ clips: Sonora.S.tracks.find((x) => x.role === 'amb').clips.length, vol: Sonora.S.tracks.find((x) => x.role === 'amb').volDb })));
  console.log(errs.join('\n') || 'NO ERRORS');
  await b.close();
})();
