// Soli 0.14: Arreglo con pistas movibles, Partitura (piano roll + partitura + importar/exportar + congelar)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const [URL, OUT] = process.argv.slice(2);
const FX = path.join(__dirname, 'fx');
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[134]|ERR_/.test(m.text())) errs.push(m.text()); });
  
  ctx.on('request', (r) => { if (!r.url().startsWith(URL) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) reqs.push(r.url()); });
  await p.goto(URL); await p.waitForSelector('#auth-form');
  if (await p.$('input[name=name]')) await p.fill('input[name=name]', 'Joás').catch(() => {});
  await p.fill('input[name=username]', 'admin'); await p.fill('input[name=password]', 'secreto123'); await p.click('#auth-form button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('#splash') || document.querySelector('#btn-start')?.offsetParent, null, { timeout: 30000 });
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(800);

  console.log('— Arreglo: mover pistas');
  const names0 = await p.evaluate(() => Sonora.S.tracks.map((t) => t.name));
  const h1 = await p.$$('.row[data-track] .th');
  const bx = await h1[0].boundingBox(), by = await h1[3].boundingBox();
  await p.mouse.move(bx.x + 60, bx.y + 20); await p.mouse.down(); await p.mouse.move(bx.x + 60, bx.y + 40, { steps: 3 });
  await p.mouse.move(by.x + 60, by.y + by.height * 0.8, { steps: 10 });
  const mark = await p.$('.track-drop-mark'); await p.screenshot({ path: path.join(OUT, 'v014_arreglo_mover.png') });
  await p.mouse.up(); await p.waitForTimeout(300);
  const names1 = await p.evaluate(() => Sonora.S.tracks.map((t) => t.name));
  ok('arrastrar la cabecera de la 1.ª pista debajo de la 4.ª la mueve (con línea de destino)', !!mark && names1[3] === names0[0] && names1[0] === names0[1], { antes: names0.slice(0, 5), despues: names1.slice(0, 5) });
  await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
  ok('Ctrl+Z deshace el movimiento', JSON.stringify(await p.evaluate(() => Sonora.S.tracks.map((t) => t.name))) === JSON.stringify(names0));
  await p.click('.row[data-track] .tname >> nth=2'); await p.keyboard.press('Escape').catch(() => {});
  await p.evaluate(() => document.activeElement.blur());
  await p.evaluate(() => Sonora.selectTrack(Sonora.S.tracks[2].id));
  await p.keyboard.press('Alt+ArrowUp'); await p.waitForTimeout(200);
  ok('Alt+↑ sube la pista seleccionada', (await p.evaluate(() => Sonora.S.tracks[1].name)) === names0[2]);
  const mopts = await p.evaluate(() => [...document.querySelectorAll('.row[data-track] .tmenu')[0].options].map((o) => o.textContent));
  ok('el menú ⋯ ofrece Subir, Bajar, Mover al inicio y al final', ['Subir pista (Alt+↑)', 'Bajar pista (Alt+↓)', 'Mover al inicio', 'Mover al final'].every((x) => mopts.includes(x)));

  console.log('— Partitura: importar MIDI y MusicXML');
  await p.click('#views button[data-view=score]'); await p.waitForTimeout(600);
  ok('la vista Partitura abre con piano roll, pistas e inspector', await p.evaluate(() => !!document.querySelector('#view-score.active .pr-wrap canvas') && !!document.querySelector('.pt-trk')));
  await p.screenshot({ path: path.join(OUT, 'v014_partitura_vacia.png') });
  const fin = await p.$('.pt-top input[type=file]');
  await fin.setInputFiles(path.join(FX, 'C1_destello.mid'));
  await p.waitForSelector('.pt-modal .pt-reps', { timeout: 15000 });
  const rep1 = await p.evaluate(() => document.querySelector('.pt-modal').innerText);
  ok('importar C1_destello.mid muestra el informe (2 pistas, 2 notas, 60 BPM, 4/4, sostenidos, pista vacía)', /2 pistas \(Melodia, Armonia\), 2 notas, 1 compás, 60 BPM, 4\/4/.test(rep1) && /sostenidos/.test(rep1) && /vacía/.test(rep1), rep1.split('\n').slice(0, 4));
  await p.screenshot({ path: path.join(OUT, 'v014_informe_midi.png') });
  await p.click('.pt-modal .btn.primary');
  const m1 = await p.evaluate(() => { const P = SoliPT.piece(); return P.pistas.map((t) => t.notas.map((n) => [n.tono, n.tick, n.dur, n.vel])); });
  ok('modelo: tonos 93/92, inicios 0/20160, duraciones 20160/60480', JSON.stringify(m1[0].map((x) => x.slice(0, 3))) === '[[93,0,20160],[92,20160,60480]]' && m1[1].length === 0, m1);
  await fin.setInputFiles(path.join(FX, 'C1_destello.musicxml'));
  await p.waitForSelector('.pt-modal .pt-reps', { timeout: 15000 });
  const rep2 = await p.evaluate(() => document.querySelector('.pt-modal').innerText);
  ok('importar C1_destello.musicxml: Re mayor y DOCTYPE ignorado', /Re mayor/.test(rep2) && /DOCTYPE se ignoró/.test(rep2));
  await p.click('.pt-modal .btn.primary');
  ok('sin peticiones de red fuera de Soli al importar', reqs.length === 0, reqs);
  ok('las dos piezas quedan en el selector', (await p.evaluate(() => [...document.querySelector('.pt-piece').options].map((o) => o.textContent))).slice(0, 3).join('|').includes('C1_destello'));

  console.log('— Partitura (Verovio)');
  await p.click('.pt-seg button:has-text("Dividida")');
  await p.waitForFunction(() => document.querySelector('.sv-box svg'), null, { timeout: 60000 });
  await p.waitForTimeout(500);
  const sv = await p.evaluate(() => { const s = document.querySelector('.sv-box'); return { clef: !!s.querySelector('g.clef'), keySig: s.querySelectorAll('g.keySig use, g.keySig .keyAccid').length, accid: s.querySelectorAll('g.accid').length, notes: [...s.querySelectorAll('g.note')].map((g) => g.dataset.id || g.id), ms: s.dataset.ms }; });
  ok('dibuja clave, armadura de Re mayor (2 alteraciones), Sol♯ con alteración y conserva el id de cada nota', sv.clef && sv.keySig >= 2 && sv.accid >= 1 && sv.notes.length === 2 && sv.notes.every((id) => !!id), sv);
  const clefOct = await p.evaluate(() => !!document.querySelector('.sv-box g.clef [class*="clef"], .sv-box g.clef use') && /8/.test(document.querySelector('.sv-box g.clef')?.innerHTML || '') );
  await p.screenshot({ path: path.join(OUT, 'v014_dividida.png') });
  // clic en la partitura selecciona en el piano roll
  await p.click('.sv-box g.note >> nth=1 >> .notehead', { force: true });
  const selIds = await p.evaluate(() => [...SoliPT.sel]);
  ok('clic en una nota de la partitura la selecciona en el piano roll (mismo id)', selIds.length === 1 && selIds[0] === sv.notes[1], { selIds, svg: sv.notes });
  const insp = await p.evaluate(() => document.querySelector('#pt-insp h3').textContent);
  ok('el inspector muestra la nota Sol♯6', /Sol♯6/.test(insp), insp);
  void clefOct;

  console.log('— Piano roll: dibujar, mover, deshacer');
  await p.click('.pt-seg button:has-text("Piano roll")'); await p.waitForTimeout(300);
  await p.evaluate(() => { SoliPT.trackId = SoliPT.piece().pistas[0].id; SoliPT.sel.clear(); SoliPT.zx = 100 / SoliScore.PPQ; SoliPT.sx = 0; SoliPT.rowH = 14; SoliPT.sy = (127 - 96) * 14; SoliPT.layoutRoll(); });
  const g = await (await p.$('.pr-gridbox canvas')).boundingBox();
  const n0 = await p.evaluate(() => SoliPT.track().notas.length);
  // lápiz: clic crea una nota en la cuadrícula
  const xAt = (beats) => g.x + beats * 100 + 2, yAt = (m) => g.y + (127 - m) * 14 - (127 - 96) * 14 + 7;
  await p.mouse.click(xAt(4.1), yAt(76));
  const added = await p.evaluate(() => SoliPT.track().notas.find((n) => n.tono === 76));
  ok('lápiz: clic crea Mi5 en el tiempo 5 (ajustada a 1/16)', added && added.tick === 4 * 20160 && n0 + 1 === (await p.evaluate(() => SoliPT.track().notas.length)), added);
  // arrastrar para fijar duración
  await p.mouse.move(xAt(6.05), yAt(72)); await p.mouse.down(); await p.mouse.move(xAt(7.4), yAt(72), { steps: 8 }); await p.mouse.up();
  const long = await p.evaluate(() => SoliPT.track().notas.find((n) => n.tono === 72));
  ok('lápiz: arrastrar fija la duración (hasta el 1/16 más cercano: 1,5 tiempos)', long && long.tick === 6 * 20160 && long.dur === 30240, long);
  // mover
  await p.mouse.move(xAt(4.12), yAt(76)); await p.mouse.down(); await p.mouse.move(xAt(5.12), yAt(74), { steps: 6 }); await p.mouse.up();
  const moved = await p.evaluate(() => SoliPT.track().notas.find((n) => n.id === SoliPT.selected()[0]?.id));
  ok('arrastrar una nota la mueve un tiempo y un tono abajo de 2 semitonos', moved && moved.tick === 5 * 20160 && moved.tono === 74, moved);
  const histLen = await p.evaluate(() => SoliPT.H().u.length);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  const back = await p.evaluate(() => SoliPT.track().notas.find((n) => n.tono === 76));
  ok('Ctrl+Z deshace el arrastre completo de una vez', back && back.tick === 4 * 20160 && (await p.evaluate(() => SoliPT.H().u.length)) === histLen - 1);
  await p.keyboard.press('Control+Shift+z');
  // botón derecho borra
  await p.mouse.click(xAt(6.3), yAt(72), { button: 'right' });
  ok('botón derecho borra la nota (como en FL Studio)', !(await p.evaluate(() => SoliPT.track().notas.some((n) => n.tono === 72))));
  // flechas transponen
  await p.evaluate(() => SoliPT.select([SoliPT.track().notas.find((n) => n.tono === 74).id]));
  await p.focus('.pr-gridbox canvas'); await p.keyboard.press('Shift+ArrowUp');
  ok('Mayús+↑ sube una octava', await p.evaluate(() => SoliPT.track().notas.some((n) => n.tono === 86)));
  await p.keyboard.press('Control+d');
  ok('Ctrl+D duplica a continuación', (await p.evaluate(() => SoliPT.track().notas.filter((n) => n.tono === 86).length)) === 2);
  await p.screenshot({ path: path.join(OUT, 'v014_piano_roll.png') });

  console.log('— Reproducir, congelar a audio y exportar');
  await p.evaluate(() => { SoliPT.cur = 0; SoliPT.trackId = SoliPT.piece().pistas[0].id; SoliPT.render(); });
  const fr = await p.evaluate(async () => { const buf = await SoliPT.freeze({ download: false, arrange: false }); const b = buf[0].buf; const d = b.getChannelData(0); const env = (t) => { const a = Math.floor(t * b.sampleRate); let s = 0; for (let i = a; i < a + 48; i++) s += d[i] * d[i]; return Math.sqrt(s / 48); }; let on1 = -1; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > 0.003) { on1 = i / b.sampleRate; break; } return { sr: b.sampleRate, dur: b.duration, on1, lib: Sonora.S.buffers[buf[0].id]?.cat }; });
  ok('congelar: WAV 48 kHz en la biblioteca «Partitura», la nota 1 empieza en 0,000 s', fr.sr === 48000 && fr.lib === 'Partitura' && fr.on1 >= 0 && fr.on1 < 0.001, fr);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => SoliPT.exportAs('mid'))]);
  const midPath = path.join(OUT, 'v014_export.mid'); await dl.saveAs(midPath);
  const mid = fs.readFileSync(midPath); ok('exportar MIDI 960 PPQ', mid.slice(0, 4).toString() === 'MThd' && mid.readUInt16BE(12) === 960);
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => SoliPT.exportAs('musicxml'))]);
  const xmlPath = path.join(OUT, 'v014_export.musicxml'); await dl2.saveAs(xmlPath);
  ok('exportar MusicXML 4.0', /<score-partwise version="4.0">/.test(fs.readFileSync(xmlPath, 'utf8')));

  ok('sin peticiones fuera de Soli en toda la sesión (Verovio incluido)', reqs.length === 0, reqs);
  console.log('— Errores');
  ok('sin errores en consola', errs.length === 0, errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FALLA(S)` : 'TODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
