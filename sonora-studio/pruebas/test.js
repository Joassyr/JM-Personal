const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href);
  await p.click('#btn-start');
  await p.waitForSelector('#splash', { state: 'detached', timeout: 30000 });
  const out = process.argv[2];
  await p.screenshot({ path: out + '/arrange.png' });
  await p.keyboard.press('Space'); await p.waitForTimeout(1500);
  const beat = await p.evaluate(() => Sonora.S.posBeat);
  console.log('beat after 1.5s', beat);
  await p.keyboard.press('Space');
  // drag a clip
  const clip = await p.$('.clip'); const bb = await clip.boundingBox();
  await p.mouse.move(bb.x + bb.width/2, bb.y + 30); await p.mouse.down(); await p.mouse.move(bb.x + bb.width/2 + 80, bb.y + 30, {steps:5}); await p.mouse.up();
  await p.keyboard.press('Control+z');
  for (const v of ['2','3','5']) { await p.keyboard.press(v); await p.waitForTimeout(400); await p.screenshot({ path: out + `/view${v}.png` }); }
  // session launch
  await p.keyboard.press('2'); await p.click('.scene-btn >> nth=2'); await p.waitForTimeout(2500); await p.screenshot({ path: out + '/session-play.png' });
  await p.evaluate(() => Sonora.pause());
  // editor
  await p.keyboard.press('1');
  await p.dblclick('.clip >> nth=0'); await p.waitForTimeout(300);
  const cv = await (await p.$('#ed-canvas')).boundingBox();
  await p.mouse.move(cv.x + cv.width*0.2, cv.y + 80); await p.mouse.down(); await p.mouse.move(cv.x + cv.width*0.5, cv.y+80,{steps:4}); await p.mouse.up();
  for (const op of ['reverse','normalize','pitchDown12','reverb','denoise','stutter','cut','lofi','reverseReverb']) { await p.evaluate(o => Sonora.edApply(o), op); await p.waitForTimeout(150); }
  await p.screenshot({ path: out + '/editor.png' });
  const r = await p.evaluate(async () => { const b = await Sonora.renderOffline(null); return b ? [b.duration, b.numberOfChannels] : null; });
  console.log('render', r);
  console.log(errs.join('\n') || 'NO ERRORS');
  await b.close();
})();
