'use strict';
/* =========================================================================
 * SONORA STUDIO — Loudness (LUFS) en el Máster
 *  Medición integrada según ITU-R BS.1770 / EBU R128: filtro de ponderación K,
 *  bloques de 400 ms con 75 % de solape, compuerta absoluta (−70 LUFS) y
 *  relativa (−10 LU). Se mide sobre la mezcla final renderizada (con el máster).
 *  Pico: pico real aproximado con sobremuestreo ×4.
 * ========================================================================= */
const SonoraLoudness = (() => {
  /** Ponderación K (BS.1770): estante agudo +4 dB y paso alto, con coeficientes calculados para la
   *  frecuencia de muestreo del audio (fórmulas RBJ, como pyloudnorm). */
  function biquads(fs) {
    let A = Math.pow(10, 4 / 40), w0 = 2 * Math.PI * 1500 / fs, al = Math.sin(w0) / (2 * Math.SQRT1_2), cw = Math.cos(w0);
    const hs = [A * ((A + 1) + (A - 1) * cw + 2 * Math.sqrt(A) * al), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - 2 * Math.sqrt(A) * al),
      (A + 1) - (A - 1) * cw + 2 * Math.sqrt(A) * al, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - 2 * Math.sqrt(A) * al];
    w0 = 2 * Math.PI * 38 / fs; al = Math.sin(w0) / (2 * 0.5); cw = Math.cos(w0); A = 1;
    const hp = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + al, -2 * cw, 1 - al];
    return [hs, hp].map(([b0, b1, b2, a0, a1, a2]) => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]);
  }
  async function kWeighted(buf) {
    const fs = biquads(buf.sampleRate), outs = [];
    for (let c = 0; c < buf.numberOfChannels; c++) {
      let x = buf.getChannelData(c);
      for (const [b0, b1, b2, a1, a2] of fs) {
        const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; }
        x = y;
      }
      outs.push(x);
    }
    return { sampleRate: buf.sampleRate, length: buf.length, numberOfChannels: outs.length, getChannelData: (c) => outs[c] };
  }
  function integrated(kbuf) {
    const sr = kbuf.sampleRate, blk = Math.round(0.4 * sr), hop = Math.round(0.1 * sr), chs = [];
    for (let c = 0; c < kbuf.numberOfChannels; c++) chs.push(kbuf.getChannelData(c));
    const z = [];
    for (let s = 0; s + blk <= kbuf.length; s += hop) {
      let sum = 0;
      for (const d of chs) { let e = 0; for (let i = s; i < s + blk; i++) e += d[i] * d[i]; sum += e / blk; } // canales L/R con peso 1
      z.push(sum);
    }
    const L = (ms) => -0.691 + 10 * Math.log10(ms + 1e-12);
    const abs = z.filter((v) => L(v) > -70);
    if (!abs.length) return { lufs: -Infinity, lra: 0 };
    const relGate = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
    const gated = abs.filter((v) => L(v) > relGate);
    const lufs = L(gated.reduce((a, b) => a + b, 0) / gated.length);
    // rango de loudness (LRA) simplificado: percentiles 10–95 de los bloques
    const st = gated.map(L).sort((a, b) => a - b), q = (p) => st[Math.min(st.length - 1, Math.floor(p * st.length))];
    return { lufs, lra: st.length > 2 ? q(0.95) - q(0.1) : 0 };
  }
  function truePeak(buf) {
    let p = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 1; i < d.length - 2; i++) {
        const y0 = d[i - 1], y1 = d[i], y2 = d[i + 1], y3 = d[i + 2];
        if (Math.abs(y1) > p) p = Math.abs(y1);
        if (Math.abs(y1) < p * 0.5 && Math.abs(y2) < p * 0.5) continue; // atajo: solo cerca de los picos
        for (const t of [0.25, 0.5, 0.75]) { const v = y1 + 0.5 * t * (y2 - y0 + t * (2 * y0 - 5 * y1 + 4 * y2 - y3 + t * (3 * (y1 - y2) + y3 - y0))); if (Math.abs(v) > p) p = Math.abs(v); }
      }
    }
    return 20 * Math.log10(p + 1e-12);
  }
  async function measure(buf) { const k = await kWeighted(buf); return { ...integrated(k), peak: truePeak(buf), duration: buf.duration }; }

  /* ---------------- interfaz en el Máster ---------------- */
  const TARGETS = [
    ['-14', 'Streaming y redes (−14 LUFS)', -14, -1],
    ['-16', 'Voz, podcast, narración (−16 LUFS)', -16, -1],
    ['-18', 'Sala de teatro / función en vivo (−18 LUFS)', -18, -1],
    ['-23', 'Cine y TV (−23 LUFS)', -23, -2],
  ];
  const st = { target: '-14', last: null, busy: false };
  function render() {
    const SN = window.Sonora, box = document.querySelector('#loudness'); if (!box || !SN) return;
    const { el } = SN;
    box.innerHTML = '';
    const sel = el('select', { title: 'Nivel de loudness objetivo según dónde se va a escuchar' }, TARGETS.map(([v, n]) => el('option', { value: v, selected: st.target === v }, n)));
    sel.onchange = () => { st.target = sel.value; render(); };
    const T = TARGETS.find((x) => x[0] === st.target), r = st.last;
    const diff = r && isFinite(r.lufs) ? T[2] - r.lufs : null;
    const verdict = !r ? null : !isFinite(r.lufs) ? 'Sin señal' : Math.abs(diff) <= 1 ? '✓ En el objetivo' : diff > 0 ? `Baja: le faltan ${diff.toFixed(1)} LU` : `Alta: sobran ${(-diff).toFixed(1)} LU`;
    box.append(
      el('label', { class: 'field inline' }, el('span', {}, 'Objetivo'), sel),
      el('button', { class: 'btn', disabled: st.busy, onclick: run }, st.busy ? 'Midiendo…' : '◎ Medir loudness'),
      r ? el('div', { class: 'lufs-read' },
        el('div', {}, el('span', {}, 'Integrado'), el('b', { class: 'mono' }, isFinite(r.lufs) ? r.lufs.toFixed(1) + ' LUFS' : '−∞')),
        el('div', {}, el('span', {}, 'Pico real'), el('b', { class: 'mono' + (r.peak > T[3] ? ' warn' : '') }, r.peak.toFixed(1) + ' dBTP')),
        el('div', {}, el('span', {}, 'Rango'), el('b', { class: 'mono' }, r.lra.toFixed(1) + ' LU')),
        el('div', { class: 'verdict' + (verdict?.startsWith('✓') ? ' ok' : '') }, verdict),
        diff != null && Math.abs(diff) > 1 ? el('button', { class: 'btn small primary', title: 'Ajusta la ganancia de salida del máster; el limitador cuida el pico', onclick: () => { SN.commit(); SN.S.master.outDb = Math.max(-24, Math.min(12, SN.S.master.outDb + diff)); SN.master.apply(SN.S.master); SN.renderAll(); toast('Salida ajustada; vuelve a medir para confirmar'); } }, `Ajustar salida ${diff > 0 ? '+' : ''}${diff.toFixed(1)} dB`) : null) : el('span', { class: 'dim' }, 'Mide la mezcla completa con el máster aplicado.'));
  }
  const toast = (m) => window.Sonora?.toast(m);
  async function run() {
    const SN = window.Sonora; if (!SN) return;
    st.busy = true; render();
    try {
      const buf = await SN.renderOffline();
      if (buf) { st.last = await measure(buf); toast(`Loudness: ${isFinite(st.last.lufs) ? st.last.lufs.toFixed(1) : '−∞'} LUFS`); }
    } catch (e) { toast('No se pudo medir: ' + e.message); }
    st.busy = false; render();
  }
  return { measure, render, run, state: st, TARGETS };
})();
window.SonoraLoudness = SonoraLoudness;
SonoraLoudness.render();
