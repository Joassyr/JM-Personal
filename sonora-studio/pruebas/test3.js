const { chromium } = require('playwright');
const OUT = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href);
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/v2-splash.png' });
  await p.click('#btn-start');
  await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 });
  // generadores
  const gens = await p.evaluate(async () => {
    const out = [];
    for (const g of SonoraFX.LIST) {
      const par = Object.fromEntries(g.params.map((q) => [q.k, q.def]));
      const t0 = performance.now();
      try {
        const buf = await g.render(par);
        let pk = 0; const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
        out.push(`${g.id}: ${buf.duration.toFixed(1)}s peak=${pk.toFixed(2)} nan=${Number.isNaN(pk)} ${Math.round(performance.now() - t0)}ms`);
      } catch (e) { out.push(`${g.id}: ERROR ${e.message}`); }
    }
    for (const op of Object.keys(SonoraFX.OPS)) {
      const src = await SonoraFX.LIST.find((x) => x.id === 'multitud').render({ dur: 3, n: 4, agit: 1, dist: 0.3, space: 0.3 });
      try { const r = await SonoraFX.OPS[op](src); out.push(`op ${op}: ${r.duration.toFixed(2)}s`); } catch (e) { out.push(`op ${op}: ERROR ${e.message}`); }
    }
    return out;
  });
  console.log(gens.join('\n'));
  const info = await p.evaluate(() => ({ tracks: Sonora.S.tracks.map((t) => t.role + ':' + t.name), assets: Sonora.S.production.assets.length, cues: Sonora.S.production.cues.length }));
  console.log(JSON.stringify(info));
  await p.keyboard.press('5'); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + '/v2-production.png' });
  // generar AMB-01 (variantes) y FX-02 (lib) y FX-10
  await p.evaluate(async () => { const P = Sonora.S.production; await SonoraProduction.quickGenerate(P.assets.find((a) => a.code === 'AMB-01'), 'asset'); await SonoraProduction.quickGenerate(P.cues.find((c) => c.code === 'FX-02'), 'cue'); await SonoraProduction.quickGenerate(P.cues.find((c) => c.code === 'FX-10'), 'cue'); await SonoraProduction.quickGenerate(P.cues.find((c) => c.code === 'FX-47'), 'cue'); });
  await p.waitForTimeout(300);
  await p.click('.tabs button >> nth=1'); await p.waitForTimeout(200); await p.screenshot({ path: OUT + '/v2-scenes.png' });
  await p.click('.tabs button >> nth=5'); await p.waitForTimeout(200); await p.screenshot({ path: OUT + '/v2-guide.png' });
  await p.keyboard.press('6'); await p.waitForTimeout(200);
  await p.click('.gen-item:has-text("Multitud")'); await p.click('.synth-box summary'); await p.click('text=✦ Generar sintético'); await p.waitForTimeout(2500);
  await p.screenshot({ path: OUT + '/v2-design.png' });
  await p.click('.gen-item.special:not(.ai)'); await p.waitForTimeout(200); await p.screenshot({ path: OUT + '/v2-narration.png' });
  await p.keyboard.press('7'); await p.waitForTimeout(300);
  // GO dos veces (FX-01 vivo, FX-02 pista)
  await p.keyboard.press(' '); await p.waitForTimeout(350); await p.keyboard.press(' '); await p.waitForTimeout(600);
  const act = await p.evaluate(() => SonoraProduction.show.active.map((a) => a.cue.code));
  console.log('active after 2 GO', act);
  await p.screenshot({ path: OUT + '/v2-show.png' });
  // salto a FX-46 silencio
  await p.evaluate(() => { const s = SonoraProduction.show; s.standby = Sonora.S.production.cues.findIndex((c) => c.code === 'FX-45'); Sonora.setView('show'); });
  await p.keyboard.press(' '); await p.waitForTimeout(350); await p.keyboard.press(' '); await p.waitForTimeout(200);
  console.log('after silence', await p.evaluate(() => SonoraProduction.show.active.length));
  await p.screenshot({ path: OUT + '/v2-show-key.png' });
  await p.keyboard.press('2'); await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/v2-mixer.png' });
  await p.keyboard.press('1'); await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/v2-arrange.png' });
  const r = await p.evaluate(async () => { const b = await Sonora.renderOffline(null); return b ? b.duration : null; });
  console.log('render', r);
  console.log(errs.join('\n') || 'NO ERRORS');
  await b.close();
})();
