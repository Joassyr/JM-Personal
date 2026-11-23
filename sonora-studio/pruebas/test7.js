// Servidor: control remoto (celular), OSC por UDP, ajustes, Demucs simulado, medios
const { chromium, devices } = require('playwright');
const dgram = require('dgram');
const OUT = process.argv[2], URL = 'http://localhost:8099/';
const log = (...a) => console.log(...a);
function osc(addr, ...args) { const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]); let tags = ','; const parts = []; for (const a of args) { if (typeof a === 'number') { tags += 'f'; const b = Buffer.alloc(4); b.writeFloatBE(a); parts.push(b); } else { tags += 's'; parts.push(pad(Buffer.from(a))); } } return Buffer.concat([pad(Buffer.from(addr)), pad(Buffer.from(tags)), ...parts]); }
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const A = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  A.on('pageerror', (e) => errs.push('PC PAGEERR ' + e.message)); A.on('console', (m) => { if (m.type() === 'error' && !/401/.test(m.text())) errs.push('PC CONSOLE ' + m.text()); });
  await A.goto(URL); await A.waitForSelector('#auth-form');
  await A.fill('input[name=name]', 'Director'); await A.fill('input[name=username]', 'director'); await A.fill('input[name=password]', 'secreto123');
  await A.click('#auth-form button[type=submit]'); await A.waitForSelector('#splash-actions .hint-first', { timeout: 15000 });
  await A.click('#btn-start'); await A.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await A.waitForTimeout(1000);
  log('status', await A.evaluate(async () => (await fetch('/api/status')).json()));
  // receptor + una canción en Live
  await A.evaluate(() => { SonoraRemote.setReceiver(true); SonoraLive.addSong({ name: 'Himno', bpm: 240, tracks: [{ name: 'Pad', bufferId: 'lib:Pad Cm (4 compases)@100' }], sections: [{ id: 'a', name: 'Intro', bar: 1, color: '#60a5fa' }, { id: 'b', name: 'Coro', bar: 3, color: '#f472b6' }] }); });
  await A.waitForTimeout(1200);
  // celular
  const ph = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  ph.on('pageerror', (e) => errs.push('CEL PAGEERR ' + e.message));
  await ph.goto(URL + 'remote.html'); await ph.waitForSelector('form');
  await ph.fill('input[name=username]', 'director'); await ph.fill('input[name=password]', 'secreto123'); await ph.click('form button');
  await ph.waitForSelector('.big', { timeout: 10000 }); await ph.waitForTimeout(800);
  log('celular ve cue', await ph.evaluate(() => document.querySelector('.code')?.textContent));
  await ph.screenshot({ path: OUT + '/v3-phone-show.png' });
  await ph.click('.big'); await A.waitForTimeout(700);
  log('PC tras GO del celular: en espera', await A.evaluate(() => Sonora.S.production.cues[SonoraProduction.show.standby].code));
  await ph.click('nav button[data-tab=live]'); await ph.waitForTimeout(400);
  await ph.screenshot({ path: OUT + '/v3-phone-live.png' });
  await ph.click('.sec >> nth=1'); await A.waitForTimeout(700);
  log('PC Live tras tocar «Coro»', await A.evaluate(() => ({ playing: SonoraLive.engine.playing, pos: +(Sonora.ctx.currentTime - SonoraLive.engine.segs[0].ctx + SonoraLive.engine.segs[0].pos).toFixed(1) })));
  await ph.click('nav button[data-tab=pads]'); await ph.waitForTimeout(300); await ph.screenshot({ path: OUT + '/v3-phone-pads.png' });
  await A.evaluate(() => SonoraLive.stop());
  // OSC: activar y enviar paquetes UDP reales
  log('ajustes osc', await A.evaluate(async () => SonoraCollab.api('/api/settings', { method: 'POST', body: JSON.stringify({ osc: { enabled: true, port: 9123 } }) })));
  await A.waitForTimeout(500);
  const sock = dgram.createSocket('udp4'); const send = (buf) => new Promise((r) => sock.send(buf, 9123, '127.0.0.1', r));
  const sb0 = await A.evaluate(() => SonoraProduction.show.standby);
  await send(osc('/sonora/go', 1)); await A.waitForTimeout(500); await send(osc('/sonora/go', 0)); // soltar no debe disparar
  await send(osc('/sonora/fader/master', 0.25)); await send(osc('/sonora/pad/3', 1));
  await A.waitForTimeout(700);
  log('OSC', await A.evaluate((sb0) => ({ goAvanzó: SonoraProduction.show.standby - sb0, masterDb: +Sonora.S.master.outDb.toFixed(1) }), sb0));
  sock.close();
  // Demucs simulado
  log('demucs', await A.evaluate(async () => {
    const buf = Sonora.S.buffers['lib:Kick@100'].buffer; const f = new File([Engine.encodeWav(buf)], 'mi cancion.wav', { type: 'audio/wav' });
    Sonora.setView('stems'); await SonoraStems.loadFile(f); SonoraStems.state.method = 'ai'; await SonoraStems.separate();
    return { stems: Object.keys(SonoraStems.state.stems || {}), dur: SonoraStems.state.stems?.vocals.duration };
  }));
  const B = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  B.on('pageerror', (e) => errs.push('PC2 PAGEERR ' + e.message));
  await B.goto(URL); await B.waitForSelector('#auth-form'); await B.fill('input[name=username]', 'director'); await B.fill('input[name=password]', 'secreto123'); await B.click('#auth-form button[type=submit]');
  await B.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); await B.waitForTimeout(1500);
  log('otro equipo recibe', await B.evaluate(async () => { return { canciones: Sonora.S.live?.songs.length, pads: Sonora.S.pads?.pads.length, stems: Object.keys(Sonora.S.buffers).filter((k) => k.startsWith('u-sep')).length }; }));
  await B.evaluate(() => Sonora.setView('live')); await B.waitForTimeout(300); await B.screenshot({ path: OUT + '/v3-live-collab.png' });
  console.log(errs.join('\n') || 'NO ERRORS');
  await b.close();
})();
