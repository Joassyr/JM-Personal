'use strict';
/* SOLI — Partitura · Worker: importa archivos (MIDI, MusicXML, MXL) y dibuja la
 * partitura con Verovio sin bloquear la interfaz ni el audio. */
importScripts('score-core.js');
let vrv = null, vrvReady = null;
function loadVerovio() {
  if (vrvReady) return vrvReady;
  vrvReady = new Promise((res, rej) => {
    try {
      importScripts('../vendor/verovio/verovio-toolkit-wasm.js');
      const go = () => { try { vrv = new self.verovio.toolkit(); res(vrv); } catch (e) { rej(e); } };
      if (self.verovio.module.calledRun) go(); else self.verovio.module.onRuntimeInitialized = go;
    } catch (e) { rej(e); }
  });
  return vrvReady;
}
self.onmessage = async (ev) => {
  const m = ev.data, reply = (o) => self.postMessage({ id: m.id, ...o });
  try {
    if (m.type === 'import') {
      const r = await SoliScore.importAny(m.name, new Uint8Array(m.buf), m.opts || {});
      reply({ ok: true, piece: r.piece, report: r.report });
    } else if (m.type === 'export') {
      const p = m.piece; let data, mime;
      if (m.fmt === 'mid') { data = SoliScore.writeMidi(p, { ppq: m.ppq || 960 }); mime = 'audio/midi'; }
      else if (m.fmt === 'musicxml') { data = new TextEncoder().encode(SoliScore.writeMusicXml(p, m.opts || {})); mime = 'application/vnd.recordare.musicxml+xml'; }
      else if (m.fmt === 'mxl') { data = SoliScore.writeMxl(p, m.opts || {}); mime = 'application/vnd.recordare.musicxml'; }
      reply({ ok: true, data, mime });
    } else if (m.type === 'render') {
      const tk = await loadVerovio();
      tk.setOptions(Object.assign({ scale: 40, breaks: 'none', adjustPageHeight: true, pageWidth: 2100, pageHeight: 2970, svgViewBox: true, svgHtml5: true, footer: 'none', header: 'none', mnumInterval: 1 }, m.options || {}));
      const xml = m.xml || SoliScore.writeMusicXml(m.piece, m.xmlOpts || {});
      const ok = tk.loadData(xml);
      if (!ok) throw new Error('Verovio no pudo leer la partitura');
      const n = tk.getPageCount(), pages = [];
      for (let i = 1; i <= n; i++) pages.push(tk.renderToSVG(i));
      reply({ ok: true, pages });
    } else if (m.type === 'warm') { await loadVerovio(); reply({ ok: true }); }
  } catch (e) { reply({ ok: false, error: e.message || String(e), importError: e.name === 'ImportError' }); }
};
