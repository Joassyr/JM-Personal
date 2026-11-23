const { chromium } = require('playwright');
const [URL, OUT, W, H] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: +W || 1440, height: +H || 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (await p.$('input[name=name]')) await p.fill('input[name=name]', 'Joás').catch(() => {});
  await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 });
  await p.screenshot({ path: `${OUT}/00_splash.png` });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(800);
  const views = await p.$$eval('#views button[data-view]', (bs) => bs.map((x) => x.dataset.view));
  console.log('views', views.join(','));
  for (const v of views) { await p.click(`#views button[data-view=${v}]`); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${v}.png` }); }
  console.log('errs', errs.join('|'));
  await b.close();
})();
