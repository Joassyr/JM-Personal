// Pruebas de aceptación del núcleo de Partitura (Node, sin navegador)
const fs = require('fs'), path = require('path');
const C = require(require('path').join(__dirname, '..', 'js', 'score-core.js'));
const FX = path.join(__dirname, 'fx');
let fails = 0; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const notesOf = (p) => p.pistas.flatMap((t) => t.notas.map((n) => [n.tono, n.tick, n.dur]));
(async () => {
  // 1. equivalencia MIDI / XML
  const mid = C.importAny('C1_destello.mid', fs.readFileSync(path.join(FX, 'C1_destello.mid')));
  const xml = C.importAny('C1_destello.musicxml', fs.readFileSync(path.join(FX, 'C1_destello.musicxml')));
  const [a, b] = await Promise.all([mid, xml]);
  console.log(C.reportText(a.report)); console.log(C.reportText(b.report));
  ok(JSON.stringify(notesOf(a.piece)) === JSON.stringify([[93, 0, 20160], [92, 20160, 60480]]), '1. MIDI: tonos 93/92, inicios 0/20160, duraciones 20160/60480');
  ok(JSON.stringify(notesOf(b.piece)) === JSON.stringify([[93, 0, 20160], [92, 20160, 60480]]), '1. XML: mismos tonos, inicios y duraciones');
  ok(a.piece.mapaTempo[0].bpm === 60 && b.piece.mapaTempo[0].bpm === 60, '1. tempo 60 en ambos');
  ok(C.sigAt(a.piece, 0).num === 4 && C.sigAt(b.piece, 0).den === 4, '1. compás 4/4');
  ok(a.piece.pistas.length === 2 && a.piece.pistas[1].nombre === 'Armonia' && !a.piece.pistas[1].notas.length, '1. pista vacía «Armonia» conservada, pista de tempo absorbida');
  ok(!a.piece.mapaTonalidad.length && b.piece.mapaTonalidad[0].fifths === 2, '1. diferencia esperada: tonalidad solo en XML (Re mayor)');
  ok(a.piece.pistas[0].notas[0].vel === 92 && b.piece.pistas[0].notas[0].vel === 90, '1. diferencia esperada: velocity 92 (MIDI) / 90 por defecto (XML)');
  ok(a.piece.pistas[0].nombre === 'Melodia' && b.piece.pistas[0].nombre === 'Melodía', '1. diferencia esperada: nombre de pista');
  const sp = C.noteSpelling(a.piece, a.piece.pistas[0], a.piece.pistas[0].notas[1]);
  ok(sp.paso === 'G' && sp.alter === 1 && sp.octava === 6, '1. MIDI sin tonalidad: 92 se deletrea Sol♯6');
  ok(b.piece.pistas[0].claves[0].octavaCambio === 1, '1. clave de Sol con 8va conservada');
  // 2. ida y vuelta MIDI
  const m2 = C.readMidi(C.writeMidi(a.piece, { ppq: 960 }), 'rt.mid');
  ok(JSON.stringify(m2.piece.pistas.map((t) => t.notas.map((n) => [n.tono, n.tick, n.dur, n.vel]))) === JSON.stringify(a.piece.pistas.map((t) => t.notas.map((n) => [n.tono, n.tick, n.dur, n.vel]))) && m2.piece.mapaTempo[0].bpm === 60, '2. MIDI → modelo → MIDI 960 conserva tono, inicio, duración, velocity y tempo');
  fs.writeFileSync(path.join(FX, 'rt_960.mid'), C.writeMidi(a.piece, { ppq: 960 }));
  // 3. ida y vuelta MusicXML
  const strip = (p) => p.pistas.map((t) => t.notas.map((n) => ({ id: n.id, tick: n.tick, dur: n.dur, tono: n.tono, voz: n.voz, pentagrama: n.pentagrama, d: C.noteSpelling(p, t, n) })));
  const x1 = C.readMusicXml(C.writeMusicXml(b.piece), 'rt.musicxml').piece;
  const x2 = C.readMusicXml(C.writeMusicXml(x1), 'rt2.musicxml').piece;
  ok(JSON.stringify(strip(x1)) === JSON.stringify(strip(x2)) && JSON.stringify(notesOf(x1)) === JSON.stringify(notesOf(b.piece)), '3. XML → modelo → XML → modelo: mismo modelo (con deletreo y voces)');
  // pieza compleja: tresillos, ligaduras entre compases, acordes, 2 voces, dos pentagramas, transpositor
  const P = C.newPiece('Compleja'); P.mapaTonalidad = [{ tick: 0, fifths: -3, modo: 'menor' }];
  const T = C.newTrack(P, 'Piano', { pentagramas: 2 }); P.pistas.push(T);
  const Q = C.PPQ; let k = 0; const add = (t, tick, dur, tono, voz = 1, pent = 1) => t.notas.push({ id: 'x' + (k++), tick, dur, tono, vel: 80, voz, pentagrama: pent });
  [0, 1, 2].forEach((i) => add(T, i * Q / 3, Q / 3, 72 + i)); add(T, Q, Q * 4, 75); add(T, Q, Q * 4, 79); add(T, 5 * Q, Q / 2, 68, 1); add(T, 5 * Q + Q / 2, Q * 1.5, 70, 1);
  add(T, 0, Q * 2, 48, 1, 2); add(T, 2 * Q, Q * 6, 43, 1, 2); add(T, 0, Q * 8, 60, 2, 1);
  const Tp = C.newTrack(P, 'Trompeta en Si♭', { transposicion: { semitonos: -2, octava: 0 }, instrumento: { tipo: 'gm', programa: 56 } }); P.pistas.push(Tp);
  add(Tp, 0, Q, 70); add(Tp, Q, Q * 3, 63); add(Tp, 4 * Q, Q * 2 / 3, 65); add(Tp, 4 * Q + Q * 2 / 3, Q * 2 / 3, 67); add(Tp, 4 * Q + Q * 4 / 3, Q * 2 / 3, 68);
  C.sortNotes(T); C.sortNotes(Tp);
  const cx = C.writeMusicXml(P); fs.writeFileSync(path.join(FX, 'compleja.musicxml'), cx);
  const c1 = C.readMusicXml(cx, 'c.musicxml').piece, c2 = C.readMusicXml(C.writeMusicXml(c1), 'c2.musicxml').piece;
  const sig = (p) => JSON.stringify(p.pistas.map((t) => t.notas.map((n) => [n.id, n.tick, n.dur, n.tono]).sort()));
  ok(sig(c1) === sig(P) && sig(c2) === sig(P), '3. pieza compleja (tresillos, ligaduras, acordes, 2 voces, 2 pentagramas, trompeta en Si♭): ida y vuelta exacta');
  ok(/<tied type="start"\/>/.test(cx) && /<time-modification><actual-notes>3/.test(cx) && /<transpose><diatonic>-1<\/diatonic><chromatic>-2/.test(cx) && /<staves>2/.test(cx), '3. el XML exportado trae ligaduras, tresillos, transposición y dos pentagramas');
  const spTp = C.noteSpelling(c1, c1.pistas[1], c1.pistas[1].notas[0]);
  ok(spTp.paso === 'C' && spTp.octava === 5, '3. trompeta en Si♭: Si♭4 (70) se escribe Do5');
  // D. .mxl
  const mxl = C.writeMxl(b.piece); fs.writeFileSync(path.join(FX, 'C1_destello.mxl'), mxl);
  const d = await C.importAny('C1_destello.mxl', mxl);
  ok(JSON.stringify(notesOf(d.piece)) === JSON.stringify(notesOf(b.piece)), 'D. .mxl importa idéntico al .musicxml');
  // .mxl comprimido (deflate)
  const { execSync } = require('child_process');
  fs.mkdirSync(path.join(FX, 'mxlz/META-INF'), { recursive: true });
  fs.writeFileSync(path.join(FX, 'mxlz/META-INF/container.xml'), '<?xml version="1.0"?><container><rootfiles><rootfile full-path="partitura.xml"/><rootfile full-path="otra.xml"/></rootfiles></container>');
  fs.copyFileSync(path.join(FX, 'C1_destello.musicxml'), path.join(FX, 'mxlz/partitura.xml'));
  try { fs.unlinkSync(path.join(FX, 'z.mxl')); } catch (e) { /* */ }
  execSync(`cd ${path.join(FX, 'mxlz')} && python3 -c "import zipfile; z=zipfile.ZipFile('../z.mxl','w',zipfile.ZIP_DEFLATED); z.write('META-INF/container.xml'); z.write('partitura.xml'); z.close()"`);
  const dz = await C.importAny('z.mxl', fs.readFileSync(path.join(FX, 'z.mxl')));
  ok(JSON.stringify(notesOf(dz.piece)) === JSON.stringify(notesOf(b.piece)), 'D. .mxl comprimido (deflate): idéntico, usa el primer rootfile');
  // E. DOCTYPE
  ok(b.report.importado.some((x) => /DOCTYPE/.test(x)), 'E. DOCTYPE ignorado (sin red: el lector no tiene código de red)');
  const evil = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY xxe SYSTEM "http://example.com/x">]><score-partwise><part-list><score-part id="P1"><part-name>&xxe;</part-name></score-part></part-list><part id="P1"><measure number="1"/></part></score-partwise>';
  const ev = C.readMusicXml(evil, 'e.xml');
  ok(ev.piece.pistas[0].nombre === '&xxe;' && ev.report.ignorado.some((x) => /entidad/.test(x)), 'E. entidad externa no se expande y se informa');
  // 5. informe ante archivos problemáticos
  const tryErr = async (nm, buf) => { try { await C.importAny(nm, buf); return null; } catch (e) { return e.message; } };
  const smpte = fs.readFileSync(path.join(FX, 'C1_destello.mid')); const sm = Buffer.from(smpte); sm[12] = 0xE7; sm[13] = 40;
  const e1 = await tryErr('smpte.mid', sm); ok(/SMPTE/.test(e1 || ''), '5. SMPTE rechazado: ' + e1);
  const e2 = await tryErr('tw.musicxml', Buffer.from('<score-timewise><measure number="1"/></score-timewise>')); ok(/timewise/.test(e2 || ''), '5. score-timewise rechazado: ' + e2);
  const e3 = await tryErr('roto.mxl', Buffer.from('PK\x03\x04basura')); ok(/dañado/.test(e3 || ''), '5. .mxl dañado: ' + e3);
  const f2 = Buffer.from(smpte); f2[9] = 2; const e4 = await tryErr('f2.mid', f2); ok(/formato 2/.test(e4 || ''), '5. formato 2 rechazado');
  // note-on sin note-off
  const unc = Buffer.from(smpte); const at = unc.indexOf(Buffer.from([0x80, 92, 0])); unc[at] = 0x90; unc[at + 2] = 0x00; // convierte el off en on vel 0 (válido)
  const r5 = C.readMidi(unc, 'u.mid'); ok(r5.piece.pistas[0].notas.length === 2, '5. note-on con velocity 0 cuenta como note-off');
  const unc2 = Buffer.from(smpte); const at2 = unc2.indexOf(Buffer.from([0x80, 92, 0])); unc2[at2 + 1] = 91; // el off apunta a otra nota → la 92 queda sin cerrar
  const r6 = C.readMidi(unc2, 'u2.mid'); ok(r6.report.avisos.some((x) => /no tenían final/.test(x)), '5. nota sin note-off: se cierra y se avisa');
  // 7. deshacer: propiedad con 200 secuencias
  let undoOk = true;
  for (let s = 0; s < 200; s++) {
    const r = C.rng(s + 1), p = C.clone(c1), h = new C.History(p), h0 = C.hash(p);
    const nOps = 5 + Math.floor(r() * 20);
    for (let i = 0; i < nOps; i++) {
      const t = p.pistas[Math.floor(r() * p.pistas.length)]; const op = Math.floor(r() * 9);
      const sel = t.notas.filter(() => r() < 0.5);
      if (op === 0) h.run(C.cmdNotes(t.id, { add: [{ id: C.newId(p), tick: Math.floor(r() * 9) * 5040, dur: 5040, tono: 40 + Math.floor(r() * 40), vel: 90, voz: 1, pentagrama: 1 }] }));
      else if (op === 1 && sel.length) h.run(C.cmdNotes(t.id, { del: sel }));
      else if (op === 2 && sel.length) h.run(C.cmdNotes(t.id, { mod: sel.map((n) => ({ before: n, after: { ...n, tick: n.tick + 2520, tono: n.tono + 1 } })) }));
      else if (op === 3) h.run(C.cmdSet((pp) => C.trackById(pp, t.id), 'nombre', t.nombre, 'N' + i));
      else if (op === 4) h.run(C.cmdSet((pp) => pp, 'mapaTempo', p.mapaTempo, [{ tick: 0, bpm: 60 + i }]));
      else if (op === 5 && sel.length) h.run(C.cmdNotes(t.id, { mod: C.quantize(sel, 5040, { fuerza: 0.7 }).map((a2, j) => ({ before: sel[j], after: a2 })) }));
      else if (op === 6) h.run(C.cmdAddTrack(C.newTrack(p, 'Nueva'), 0));
      else if (op === 7 && p.pistas.length > 1) h.run(C.cmdRemoveTrack(p, t.id));
      else if (op === 8 && sel.length) { h.begin('tx'); h.run(C.cmdNotes(t.id, { mod: C.transpose(sel, 12).map((a2, j) => ({ before: sel[j], after: a2 })) })); h.run(C.cmdSet((pp) => pp.meta, 'titulo', p.meta.titulo, 'T')); h.end(); }
    }
    const h1 = C.hash(p);
    while (h.undo()); if (C.hash(p) !== h0) undoOk = false;
    while (h.redo()); if (C.hash(p) !== h1) undoOk = false;
  }
  ok(undoOk, '7. deshacer: 200 secuencias aleatorias → deshacer todo = idéntico; rehacer todo = idéntico');
  // 8. guardado determinista
  const s1 = C.saveSoliPieza(c1), s2 = C.saveSoliPieza(C.loadSoliPieza(s1));
  ok(s1 === s2, '8. .soli-pieza → cargar → guardar: idéntico');
  fs.writeFileSync(path.join(FX, 'C1_destello.soli-pieza'), C.saveSoliPieza(b.piece));
  // 10. resoluciones
  let resOk = true;
  for (const ppq of [96, 480, 960, 1920, 384, 120, 240]) {
    const m = C.readMidi(C.writeMidi(a.piece, { ppq }), 'r.mid'); const back = C.writeMidi(m.piece, { ppq });
    if (JSON.stringify(notesOf(m.piece)) !== JSON.stringify(notesOf(a.piece))) resOk = false;
    if (Buffer.compare(Buffer.from(back), Buffer.from(C.writeMidi(a.piece, { ppq }))) !== 0) resOk = false;
  }
  ok(resOk, '10. MIDI de 96, 120, 240, 384, 480, 960 y 1920 PPQ: posiciones conservadas e ida y vuelta idéntica');
  // redondeo (resolución que no divide)
  const odd = C.readMidi(C.writeMidi(a.piece, { ppq: 1000 }), 'odd.mid');
  ok(JSON.stringify(notesOf(odd.piece)) === JSON.stringify(notesOf(a.piece)), '10. 1000 PPQ: se redondea al tick más cercano y vuelve al valor original');
  // 11. rendimiento: 100 000 notas
  const big = C.newPiece('Grande'); const bt = C.newTrack(big, 'x'); big.pistas.push(bt);
  for (let i = 0; i < 100000; i++) bt.notas.push({ id: 'b' + i, tick: i * 2520, dur: 2400, tono: 36 + (i % 48), vel: 64 + (i % 60), voz: 1, pentagrama: 1 });
  const bm = C.writeMidi(big); let t0 = Date.now(); const bi = C.readMidi(bm, 'big.mid'); const ms = Date.now() - t0;
  ok(bi.piece.pistas[0].notas.length === 100000, `11. importar MIDI de 100 000 notas: ${ms} ms (en la app corre en un Worker)`);
  // transformaciones
  const mel = [{ id: 'a', tick: 0, dur: 100, tono: 60, vel: 90 }, { id: 'b', tick: 100, dur: 100, tono: 64, vel: 90 }, { id: 'c', tick: 200, dur: 200, tono: 67, vel: 90 }];
  ok(JSON.stringify(C.invert(mel).map((n) => n.tono)) === '[60,56,53]' && JSON.stringify(C.retrograde(mel).map((n) => n.tick)) === '[300,200,0]' && C.scaleTime(mel, 2)[2].tick === 400, 'Variaciones: inversión, retrógrado, aumentación');
  ok(C.quantize([{ tick: 5200, dur: 100 }], 5040, { fuerza: 1 })[0].tick === 5040 && C.quantize([{ tick: 5200, dur: 100 }], 5040, { fuerza: 0.5 })[0].tick === 5120, 'Cuantizar con fuerza 100 % y 50 %');
  console.log(fails ? `\n${fails} FALLA(S)` : '\nTODO OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
