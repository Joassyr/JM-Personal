const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href);
  await p.click('#btn-start');
  await p.waitForSelector('#splash', { state: 'detached', timeout: 30000 });
  const getStart = () => p.evaluate(() => Sonora.S.tracks.find((t) => t.name === 'Pad').clips[0].start);
  console.log('pad start before', await getStart());
  let target;
  for (const n of await p.$$('.clip')) { if ((await n.innerText()).includes('Pad')) { target = n; break; } }
  const bb = await target.boundingBox();
  await p.mouse.move(bb.x + 60, bb.y + 30); await p.mouse.down();
  await p.mouse.move(bb.x + 60 + 72, bb.y + 30, { steps: 6 }); await p.mouse.up();
  console.log('pad start after drag', await getStart());
  await p.keyboard.press('Control+z');
  console.log('pad start after undo', await getStart());
  await p.evaluate(() => Sonora.seek(6));
  await p.click('.th >> nth=4');
  await p.keyboard.press('s');
  console.log('pad clips after split', await p.evaluate(() => Sonora.S.tracks.find((t) => t.name === 'Pad').clips.length));
  await p.screenshot({ path: process.argv[2] + '/arrange2.png' });
  console.log(errs.join('\n') || 'NO ERRORS');
  await b.close();
})();
