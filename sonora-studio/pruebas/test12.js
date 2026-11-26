// v0.8: no perder trabajo (refrescar, atrás, empezar otro), proyecto nuevo, copias de seguridad
const { chromium } = require('playwright');
const [URL] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const watch = (p, name) => { p.on('pageerror', (e) => errs.push(name + ' PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]/.test(m.text())) errs.push(name + ' CONSOLE ' + m.text()); }); };

  // ---------- modo local (index.html) ----------
  console.log('— Modo local');
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const L = await ctx.newPage(); watch(L, 'local');
  await L.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href); await L.waitForTimeout(500);
  await L.click('#btn-start'); await L.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  await L.evaluate(() => { const t = Sonora.S.tracks[0]; t.name = 'MI TRABAJO'; t.clips.push(Sonora.makeClip(Object.keys(Sonora.S.buffers)[0], 0)); Sonora.renderAll(); });
  await L.waitForTimeout(3800); // autoguardado cada 3 s
  // «atrás» no saca de la app
  await L.goBack({ timeout: 3000 }).catch(() => {}); await L.waitForTimeout(500);
  ok('«atrás» no sale de la app', await L.evaluate(() => !!window.Sonora && !document.querySelector('#splash') && Sonora.S.tracks[0].name === 'MI TRABAJO'));
  // refrescar pide confirmación
  let asked = false; L.once('dialog', async (d) => { asked = d.type() === 'beforeunload'; await d.dismiss(); });
  await L.reload({ timeout: 4000 }).catch(() => {}); await L.waitForTimeout(500);
  ok('refrescar pide confirmación', asked);
  // si igual se refresca, el trabajo vuelve
  L.on('dialog', (d) => d.accept());
  await L.reload(); await L.waitForSelector('#btn-resume', { timeout: 10000 });
  // «Empezar otro» sobre un guardado: pregunta y guarda copia
  let msg = ''; L.removeAllListeners('dialog'); L.once('dialog', async (d) => { msg = d.message(); await d.dismiss(); });
  await L.click('#btn-start'); await L.waitForTimeout(500);
  ok('empezar otro proyecto encima del guardado pregunta antes', /Ya tienes un proyecto guardado/.test(msg) && !!(await L.$('#splash')));
  await L.click('#btn-resume'); await L.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  ok('«Continuar» recupera el trabajo', await L.evaluate(() => Sonora.S.tracks[0].name === 'MI TRABAJO' && Sonora.S.tracks[0].clips.length > 0));
  // Nuevo proyecto
  ok('botón «＋ Nuevo» junto a Abrir', await L.evaluate(() => { const bs = [...document.querySelectorAll('#people .btn')].map((x) => x.textContent.trim()); return bs.indexOf('Nuevo') >= 0 && bs.indexOf('Nuevo') === bs.indexOf('Abrir') - 1; }));
  await L.click('#people button:has-text("Nuevo")'); await L.waitForSelector('.np-box');
  await L.fill('.np-box input', 'Cantata de Pascua'); await L.selectOption('.np-box select', 'roles'); await L.click('.np-box .btn.primary');
  await L.waitForTimeout(800);
  const np = await L.evaluate(() => ({ title: Sonora.S.production?.title, tracks: Sonora.S.tracks.map((t) => t.role).join(','), clips: Sonora.S.tracks.reduce((n, t) => n + t.clips.length, 0) }));
  ok('nuevo proyecto vacío con pistas por categoría', np.title === 'Cantata de Pascua' && np.tracks === 'score,soundtrack,amb,foley,walla,voz,sfx' && np.clips === 0, np);
  await L.selectOption('#people .proj-more', 'backups'); await L.waitForSelector('.bk-row');
  const bk = await L.$$eval('.bk-row', (rs) => rs.map((r) => r.textContent));
  ok('el proyecto anterior quedó en Copias de seguridad', bk.some((t) => /Antes de crear «Cantata de Pascua»/.test(t)), bk.slice(0, 2));
  L.once('dialog', (d) => d.accept());
  await L.click('.bk-row:has-text("Antes de crear") .btn'); await L.waitForTimeout(1500);
  ok('restaurar la copia devuelve el trabajo', await L.evaluate(() => Sonora.S.tracks[0].name === 'MI TRABAJO'));

  // ---------- modo equipo (servidor) ----------
  console.log('— Modo equipo');
  const A = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); watch(A, 'admin');
  await A.goto(URL); await A.waitForSelector('#auth-form');
  await A.fill('input[name=name]', 'Joás'); await A.fill('input[name=username]', 'admin'); await A.fill('input[name=password]', 'secreto123');
  await A.click('#auth-form button[type=submit]'); await A.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await A.click('#btn-start'); await A.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await A.waitForTimeout(1500);
  await A.evaluate(() => { Sonora.S.tracks[0].name = 'EQUIPO GRANDE'; Sonora.renderAll(); });
  await A.waitForTimeout(1200);
  const B = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); watch(B, 'admin2');
  await B.goto(URL); await B.waitForSelector('#auth-form'); await B.fill('input[name=username]', 'admin'); await B.fill('input[name=password]', 'secreto123');
  await B.click('#auth-form button[type=submit]'); await B.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  A.on('dialog', (d) => d.accept());
  await A.click('#people button:has-text("Nuevo")'); await A.waitForSelector('.np-box');
  await A.fill('.np-box input', 'Obra 2027'); await A.selectOption('.np-box select', 'blank'); await A.click('.np-box .btn.primary');
  await A.waitForTimeout(3500); await A.waitForSelector('#splash', { state: 'detached', timeout: 30000 }).catch(() => {});
  await B.waitForTimeout(1500); await B.waitForSelector('#splash', { state: 'detached', timeout: 30000 }).catch(() => {});
  const after = await A.evaluate(() => ({ t: Sonora.S.production?.title, n: Sonora.S.tracks.length }));
  const afterB = await B.evaluate(() => ({ t: Sonora.S.production?.title, n: Sonora.S.tracks.length }));
  ok('el equipo pasa al proyecto nuevo (los dos navegadores)', after.t === 'Obra 2027' && after.n === 0 && afterB.t === 'Obra 2027', { after, afterB });
  const list = await A.evaluate(() => SonoraCollab.api('/api/backups'));
  const prev = list.backups.find((x) => /creó un proyecto nuevo/.test(x.why));
  ok('el servidor guardó copia del proyecto anterior', !!prev && prev.tracks === 7, list.backups.slice(0, 2));
  await A.evaluate((name) => SonoraCollab.api('/api/backups/restore', { method: 'POST', body: JSON.stringify({ name }) }), prev.name);
  await A.waitForTimeout(3500); await A.waitForSelector('#splash', { state: 'detached', timeout: 30000 }).catch(() => {});
  ok('restaurar la copia en el equipo', await A.evaluate(() => Sonora.S.tracks[0]?.name === 'EQUIPO GRANDE'));
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
