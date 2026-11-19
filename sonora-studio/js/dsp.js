'use strict';
/* =========================================================================
 * SONORA STUDIO — DSP pesado en un Web Worker
 *  - pitchTempo: cambio de tono y/o tempo independientes (phase vocoder con
 *    enganche de fase por picos y coherencia estéreo)
 *  - separate:   separación en 4 stems (voz, batería, bajo, otros) mediante
 *    HPSS (Fitzgerald) + extracción de centro estéreo, en streaming
 *  - analyze:    tempo (BPM) y tonalidad (perfiles de Krumhansl)
 * El worker se crea desde un Blob, así funciona también abriendo index.html.
 * ========================================================================= */
const SonoraDSP = (() => {
  function workerMain() {
    /* ---------------- FFT radix-2 ---------------- */
    const ffts = {};
    function getFFT(n) {
      if (ffts[n]) return ffts[n];
      const lv = Math.log2(n) | 0, cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
      for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
      for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < lv; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
      const f = (re, im, inverse) => {
        for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
        const sg = inverse ? -1 : 1;
        for (let size = 2; size <= n; size <<= 1) {
          const half = size >> 1, step = n / size;
          for (let i = 0; i < n; i += size) {
            for (let j = i, k = 0; j < i + half; j++, k += step) {
              const c = cos[k], s = sin[k] * sg, xr = re[j + half], xi = im[j + half];
              const tr = xr * c + xi * s, ti = xi * c - xr * s;
              re[j + half] = re[j] - tr; im[j + half] = im[j] - ti; re[j] += tr; im[j] += ti;
            }
          }
        }
        if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
      };
      return (ffts[n] = f);
    }
    const hann = (n) => { const w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); return w; };
    const wrap = (p) => p - 2 * Math.PI * Math.round(p / (2 * Math.PI));
    let lastPost = 0;
    const progress = (id, p, msg) => { const t = Date.now(); if (t - lastPost > 120 || p >= 1) { lastPost = t; postMessage({ id, progress: p, msg }); } };

    /* ---------------- cambio de tono / tempo ---------------- */
    function pitchTempo(id, { channels, semitones = 0, tempo = 1, sr = 44100, formants = false }) {
      const r = Math.pow(2, semitones / 12), alpha = r / tempo;
      const len = channels[0].length;
      if (Math.abs(alpha - 1) < 1e-4 && Math.abs(r - 1) < 1e-4) return channels.map((c) => c.slice());
      const N = 4096, Hs = 1024, Ha = Hs / alpha, B = N / 2 + 1, w = hann(N), fft = getFFT(N);
      const outLen = Math.ceil(len * alpha) + N;
      const nch = channels.length;
      const outs = channels.map(() => new Float32Array(outLen)), wsum = new Float32Array(outLen);
      const re = [], im = [], mag = [], ph = [], prevPh = [], synth = [];
      for (let c = 0; c < nch; c++) { re.push(new Float64Array(N)); im.push(new Float64Array(N)); mag.push(new Float64Array(B)); ph.push(new Float64Array(B)); prevPh.push(new Float64Array(B)); synth.push(new Float64Array(B)); }
      const inst = new Float64Array(B), peakOf = new Int32Array(B), mono = new Float64Array(B);
      const frames = Math.ceil(len / Ha) + 2;
      let prevPa = 0;
      // transitorios: reinicio de fase en los golpes (evita que la batería suene «lavada»)
      const prevLog = new Float64Array(B); let fluxMean = 0;
      // formantes: envolvente espectral por cepstrum; se conserva al transponer (la voz no suena a ardilla ni a monstruo)
      const keepF = formants && Math.abs(r - 1) > 1e-4, lift = Math.max(20, Math.round(sr / 1000));
      const cr = keepF ? new Float64Array(N) : null, ci = keepF ? new Float64Array(N) : null, fgain = keepF ? new Float64Array(B) : null;
      for (let m = 0; m < frames; m++) {
        const pa = Math.round(m * Ha), ps = m * Hs;
        for (let c = 0; c < nch; c++) {
          const x = channels[c], R = re[c], I = im[c];
          for (let i = 0; i < N; i++) { const s = pa + i - N / 2; R[i] = s >= 0 && s < len ? x[s] * w[i] : 0; I[i] = 0; }
          fft(R, I, false);
          for (let k = 0; k < B; k++) { mag[c][k] = Math.hypot(R[k], I[k]); ph[c][k] = Math.atan2(I[k], R[k]); }
        }
        // picos sobre la magnitud combinada
        for (let k = 0; k < B; k++) { let s = 0; for (let c = 0; c < nch; c++) s += mag[c][k]; mono[k] = s; }
        let flux = 0;
        for (let k = 0; k < B; k++) { const lg = Math.log(1 + 1000 * mono[k]); flux += Math.max(0, lg - prevLog[k]); prevLog[k] = lg; }
        const transient = m > 2 && fluxMean > 1e-6 && flux > 3 * fluxMean && flux > B * 0.02;
        fluxMean = m < 2 ? flux : fluxMean * 0.9 + flux * 0.1;
        if (keepF) {
          for (let k = 0; k < B; k++) { cr[k] = Math.log(mono[k] + 1e-9); ci[k] = 0; }
          for (let k = 1; k < N / 2; k++) { cr[N - k] = cr[k]; ci[N - k] = 0; }
          fft(cr, ci, true);
          for (let n = lift; n <= N - lift; n++) { cr[n] = 0; ci[n] = 0; }
          fft(cr, ci, false);
          for (let k = 0; k < B; k++) {
            const src = k * r, i0 = Math.floor(src);
            const le = i0 >= B - 1 ? cr[B - 1] : cr[i0] + (cr[i0 + 1] - cr[i0]) * (src - i0);
            fgain[k] = Math.exp(Math.max(-3, Math.min(3, le - cr[k])));
          }
          for (let c = 0; c < nch; c++) for (let k = 0; k < B; k++) mag[c][k] *= fgain[k];
        }
        const dt = pa - prevPa;
        if (m === 0 || dt <= 0 || transient) {
          for (let c = 0; c < nch; c++) synth[c].set(ph[c]);
        } else {
          const ref = 0; // canal de referencia: el primero; los demás conservan la diferencia de fase entre canales
          for (let k = 0; k < B; k++) { const om = 2 * Math.PI * k / N; inst[k] = om + wrap(ph[ref][k] - prevPh[ref][k] - om * dt) / dt; }
          const peaks = [];
          for (let k = 2; k < B - 2; k++) if (mono[k] > mono[k - 1] && mono[k] >= mono[k + 1] && mono[k] > mono[k - 2] && mono[k] >= mono[k + 2]) peaks.push(k);
          if (!peaks.length) peaks.push(1);
          let pi = 0;
          for (let k = 0; k < B; k++) { while (pi < peaks.length - 1 && Math.abs(peaks[pi + 1] - k) <= Math.abs(peaks[pi] - k)) pi++; peakOf[k] = peaks[pi]; }
          const s0 = synth[ref], newRef = new Float64Array(B);
          for (const p of peaks) newRef[p] = s0[p] + inst[p] * Hs;
          for (let k = 0; k < B; k++) { const p = peakOf[k]; if (p !== k) newRef[k] = newRef[p] + (ph[ref][k] - ph[ref][p]); }
          for (let c = nch - 1; c >= 0; c--) {
            if (c === ref) continue;
            for (let k = 0; k < B; k++) synth[c][k] = newRef[k] + (ph[c][k] - ph[ref][k]);
          }
          synth[ref].set(newRef);
        }
        for (let c = 0; c < nch; c++) {
          const R = re[c], I = im[c];
          for (let k = 0; k < B; k++) { R[k] = mag[c][k] * Math.cos(synth[c][k]); I[k] = mag[c][k] * Math.sin(synth[c][k]); }
          for (let k = 1; k < N / 2; k++) { R[N - k] = R[k]; I[N - k] = -I[k]; }
          fft(R, I, true);
          const o = outs[c];
          for (let i = 0; i < N; i++) { const s = ps + i; if (s < outLen) { o[s] += R[i] * w[i]; if (c === 0) wsum[s] += w[i] * w[i]; } }
          prevPh[c].set(ph[c]);
        }
        prevPa = pa;
        if (m % 64 === 0) progress(id, (m / frames) * 0.9, 'Procesando');
      }
      const stretched = Math.ceil(len * alpha);
      for (let c = 0; c < nch; c++) { const o = outs[c]; for (let i = 0; i < outLen; i++) o[i] = wsum[i] > 1e-3 ? o[i] / wsum[i] : 0; }
      // remuestreo (Hermite cúbico) para devolver el tono
      const finalLen = Math.max(1, Math.round(len / tempo));
      const res = outs.map((o) => {
        if (Math.abs(r - 1) < 1e-6) return o.slice(N / 2, N / 2 + finalLen);
        const out = new Float32Array(finalLen);
        for (let n = 0; n < finalLen; n++) {
          const x = N / 2 + n * r, i = Math.floor(x), t = x - i;
          const y0 = o[i - 1] || 0, y1 = o[i] || 0, y2 = o[i + 1] || 0, y3 = o[i + 2] || 0;
          const c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
          out[n] = ((c3 * t + c2) * t + c1) * t + y1;
        }
        return out;
      });
      void stretched;
      progress(id, 1, 'Listo');
      return res;
    }

    /* ---------------- análisis + separación en streaming ---------------- */
    const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    const MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    const NOTES = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
    function corr(a, b) { const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12; let n = 0, da = 0, db = 0; for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db || 1); }
    function keyFromChroma(ch) {
      let best = { score: -2 };
      for (let t = 0; t < 12; t++) {
        const rot = (p) => p.map((_, i) => p[(i - t + 12) % 12]);
        const sM = corr(ch, rot(MAJ)), sm = corr(ch, rot(MIN));
        if (sM > best.score) best = { score: sM, tonic: t, mode: 'mayor' };
        if (sm > best.score) best = { score: sm, tonic: t, mode: 'menor' };
      }
      return { ...best, name: `${NOTES[best.tonic]} ${best.mode}` };
    }
    function bpmFromFlux(flux, fps) {
      const n = flux.length; if (n < fps * 4) return null;
      let mean = 0; for (const v of flux) mean += v; mean /= n;
      const f = flux.map((v) => Math.max(0, v - mean));
      const lagMin = Math.floor(fps * 60 / 200), lagMax = Math.ceil(fps * 60 / 60);
      const ac = new Float64Array(lagMax + 2);
      for (let L = lagMin; L <= lagMax + 1; L++) { let s = 0; for (let i = 0; i + L < n; i++) s += f[i] * f[i + L]; ac[L] = s / (n - L); }
      let bestL = lagMin, bestS = -1;
      for (let L = lagMin + 1; L <= lagMax; L++) {
        const bpm = 60 * fps / L, wgt = Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2);
        const s = (ac[L] + 0.5 * (ac[2 * L] || 0)) * wgt;
        if (s > bestS && ac[L] >= ac[L - 1] && ac[L] >= ac[L + 1]) { bestS = s; bestL = L; }
      }
      const a = ac[bestL - 1], b = ac[bestL], c = ac[bestL + 1], d = a - 2 * b + c;
      const off = d !== 0 ? 0.5 * (a - c) / d : 0;
      let bpm = 60 * fps / (bestL + off);
      while (bpm > 165) bpm /= 2; while (bpm < 68) bpm *= 2; // evita el error de octava (doble o mitad)
      return Math.round(bpm * 10) / 10;
    }
    function median(arr, n, tmp) { // selección rápida sobre una copia
      for (let i = 0; i < n; i++) tmp[i] = arr[i];
      let lo = 0, hi = n - 1; const k = n >> 1;
      while (lo < hi) {
        const piv = tmp[(lo + hi) >> 1]; let i = lo, j = hi;
        while (i <= j) { while (tmp[i] < piv) i++; while (tmp[j] > piv) j--; if (i <= j) { const t = tmp[i]; tmp[i] = tmp[j]; tmp[j] = t; i++; j--; } }
        if (k <= j) hi = j; else if (k >= i) lo = i; else break;
      }
      return tmp[k];
    }
    function separate(id, { L, R, sr, stems = true }) {
      const len = L.length, N = 4096, hop = 1024, B = N / 2 + 1, W = 17, HW = 8, w = hann(N), fft = getFFT(N);
      const F = Math.ceil(len / hop) + 1;
      const ringZr = [], ringZi = [], ringM = [], ringC = [];
      for (let i = 0; i < W; i++) { ringZr.push(new Float64Array(N)); ringZi.push(new Float64Array(N)); ringM.push(new Float32Array(B)); ringC.push(new Float32Array(B)); }
      const out = stems ? { vocals: [new Float32Array(len), new Float32Array(len)], drums: [new Float32Array(len), new Float32Array(len)], bass: [new Float32Array(len), new Float32Array(len)], other: [new Float32Array(len), new Float32Array(len)] } : null;
      const wsum = stems ? new Float32Array(len + N) : null;
      const binHz = sr / N, band = new Float32Array(B), lb = new Float32Array(B);
      for (let k = 0; k < B; k++) {
        const f = k * binHz;
        band[k] = Math.min(1, Math.max(0, (f - 150) / 120)) * Math.min(1, Math.max(0, (10000 - f) / 4000));
        lb[k] = f < 110 ? 1 : f > 260 ? 0 : 1 - (f - 110) / 150;
      }
      const chroma = new Float64Array(12), flux = [], prevLog = new Float32Array(B);
      const tmp = new Float32Array(Math.max(W, 33)), col = new Float32Array(W), Hm = new Float32Array(B), Pm = new Float32Array(B);
      const Yr = new Float64Array(N), Yi = new Float64Array(N);
      const pcOf = new Int16Array(B).fill(-1);
      for (let k = 1; k < B; k++) { const f = k * binHz; if (f >= 65 && f <= 2100) pcOf[k] = ((Math.round(12 * Math.log2(f / 440) + 69) % 12) + 12) % 12; }
      const stemsList = stems ? ['vocals', 'drums', 'bass', 'other'] : [];
      const masks = { vocals: new Float32Array(B), drums: new Float32Array(B), bass: new Float32Array(B), other: new Float32Array(B) };
      for (let f = 0; f < F + HW; f++) {
        if (f < F) {
          const s0 = f * hop - N / 2, Zr = ringZr[f % W], Zi = ringZi[f % W], M = ringM[f % W], Cc = ringC[f % W];
          for (let i = 0; i < N; i++) { const s = s0 + i; const ok = s >= 0 && s < len; Zr[i] = ok ? L[s] * w[i] : 0; Zi[i] = ok ? R[s] * w[i] : 0; }
          fft(Zr, Zi, false);
          let fl = 0;
          for (let k = 0; k < B; k++) {
            const m = (N - k) % N;
            const lr = (Zr[k] + Zr[m]) / 2, li = (Zi[k] - Zi[m]) / 2, rr = (Zi[k] + Zi[m]) / 2, ri = (Zr[m] - Zr[k]) / 2;
            const pl = lr * lr + li * li, pr = rr * rr + ri * ri;
            const mono = Math.hypot(lr + rr, li + ri) / 2;
            M[k] = mono;
            Cc[k] = Math.max(0, 2 * (lr * rr + li * ri)) / (pl + pr + 1e-12);
            const lg = Math.log(1 + 100 * mono); fl += Math.max(0, lg - prevLog[k]); prevLog[k] = lg;
            if (pcOf[k] >= 0) chroma[pcOf[k]] += mono * mono;
          }
          flux.push(fl);
        }
        const g = f - HW;
        if (stems && g >= 0 && g < F) {
          const Mg = ringM[g % W], Cg = ringC[g % W], Zr = ringZr[g % W], Zi = ringZi[g % W];
          for (let k = 0; k < B; k++) { let n = 0; for (let d = -HW; d <= HW; d++) { const h = g + d; if (h >= 0 && h < F && h > f - W) col[n++] = ringM[h % W][k]; } Hm[k] = median(col, n, tmp); }
          for (let k = 0; k < B; k++) { let n = 0; for (let d = -HW; d <= HW; d++) { const j = k + d; if (j >= 0 && j < B) col[n++] = Mg[j]; } Pm[k] = median(col, n, tmp); }
          for (let k = 0; k < B; k++) {
            const h2 = Hm[k] * Hm[k], p2 = Pm[k] * Pm[k], mh = h2 / (h2 + p2 + 1e-12), c4 = Cg[k] ** 4, v = c4 * band[k];
            masks.drums[k] = 1 - mh; masks.bass[k] = mh * lb[k]; masks.vocals[k] = mh * (1 - lb[k]) * v; masks.other[k] = mh * (1 - lb[k]) * (1 - v);
          }
          const s0 = g * hop - N / 2;
          for (const st of stemsList) {
            const mk = masks[st];
            for (let k = 0; k < N; k++) { const kk = k <= N / 2 ? k : N - k; Yr[k] = Zr[k] * mk[kk]; Yi[k] = Zi[k] * mk[kk]; }
            fft(Yr, Yi, true);
            const [oL, oR] = out[st];
            for (let i = 0; i < N; i++) { const s = s0 + i; if (s >= 0 && s < len) { oL[s] += Yr[i] * w[i]; oR[s] += Yi[i] * w[i]; } }
          }
          for (let i = 0; i < N; i++) { const s = s0 + i; if (s >= 0 && s < len) wsum[s] += w[i] * w[i]; }
        }
        if (f % 32 === 0) progress(id, Math.min(0.97, f / (F + HW)), stems ? 'Separando pistas' : 'Analizando');
      }
      if (stems) for (const st of stemsList) for (const o of out[st]) for (let i = 0; i < len; i++) o[i] = wsum[i] > 1e-6 ? o[i] / wsum[i] : 0;
      const analysis = { bpm: bpmFromFlux(flux, sr / hop), key: keyFromChroma([...chroma]) };
      progress(id, 1, 'Listo');
      return { stems: out, analysis };
    }

    onmessage = (e) => {
      const { id, task, args } = e.data;
      try {
        if (task === 'pitchTempo') { const r = pitchTempo(id, args); postMessage({ id, result: r }, r.map((x) => x.buffer)); }
        else if (task === 'separate' || task === 'analyze') {
          const r = separate(id, { ...args, stems: task === 'separate' });
          const tr = r.stems ? Object.values(r.stems).flat().map((x) => x.buffer) : [];
          postMessage({ id, result: r }, tr);
        }
      } catch (err) { postMessage({ id, error: err.message || String(err) }); }
    };
  }

  let worker = null, seq = 0;
  const pending = new Map();
  function getWorker() {
    if (worker) return worker;
    const url = URL.createObjectURL(new Blob([`(${workerMain.toString()})()`], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = (e) => {
      const { id, progress, msg, result, error } = e.data, p = pending.get(id); if (!p) return;
      if (progress != null && p.onProgress) p.onProgress(progress, msg);
      if (result !== undefined) { pending.delete(id); p.resolve(result); }
      if (error) { pending.delete(id); p.reject(new Error(error)); }
    };
    return worker;
  }
  function run(task, args, transfer = [], onProgress) {
    return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject, onProgress }); getWorker().postMessage({ id, task, args }, transfer); });
  }
  const chans = (buf) => { const a = []; for (let c = 0; c < buf.numberOfChannels; c++) a.push(buf.getChannelData(c).slice()); return a; };
  function toBuffer(channels, sr) { const b = Engine.ctx.createBuffer(channels.length, channels[0].length, sr); channels.forEach((d, c) => b.copyToChannel(d, c)); return b; }

  /** Cambia tono (semitonos) y/o tempo (factor) sin deformar. opts.formants: conserva el timbre de la voz. */
  async function pitchTempo(buf, semitones, tempo = 1, onProgress, opts = {}) {
    const ch = chans(buf);
    const r = await run('pitchTempo', { channels: ch, semitones, tempo, sr: buf.sampleRate, formants: !!opts.formants }, ch.map((x) => x.buffer), onProgress);
    return toBuffer(r, buf.sampleRate);
  }
  function stereo(buf) { const L = buf.getChannelData(0).slice(); const R = (buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)).slice(); return { L, R }; }
  /** Separa en 4 stems y analiza tempo y tonalidad. */
  async function separate(buf, onProgress) {
    const { L, R } = stereo(buf);
    const r = await run('separate', { L, R, sr: buf.sampleRate }, [L.buffer, R.buffer], onProgress);
    const stems = {}; for (const [k, v] of Object.entries(r.stems)) stems[k] = toBuffer(v, buf.sampleRate);
    return { stems, analysis: r.analysis, mono: buf.numberOfChannels < 2 };
  }
  async function analyze(buf, onProgress) {
    const { L, R } = stereo(buf);
    return (await run('analyze', { L, R, sr: buf.sampleRate }, [L.buffer, R.buffer], onProgress)).analysis;
  }
  const NOTES = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
  const transposeKey = (key, st) => (key ? `${NOTES[(((key.tonic + st) % 12) + 12) % 12]} ${key.mode}` : '—');
  return { pitchTempo, separate, analyze, transposeKey, NOTES };
})();

window.SonoraDSP = SonoraDSP;
