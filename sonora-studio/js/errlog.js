/* =========================================================================
 * SOLI — Registro de errores (H-08)
 * Se carga antes que todo lo demás. Guarda en este navegador los últimos 50
 * errores (de código, promesas y archivos que no cargaron) para poder
 * diagnosticar un arranque fallido. «Copiar informe» arma un texto para enviar.
 * No guarda contraseñas, tokens ni contenido del proyecto.
 * ========================================================================= */
(() => {
  const KEY = 'soli_errlog', MAX = 50;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const Log = { count: 0, boot: [] };
  Log.add = (kind, msg, where) => {
    const item = { at: new Date().toISOString(), kind, msg: String(msg || '').slice(0, 400), where: where ? String(where).slice(0, 600) : undefined, v: window.SonoraEdition?.version || '' };
    const list = read(); list.push(item); while (list.length > MAX) list.shift();
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* almacenamiento lleno o bloqueado */ }
    Log.count++; if (document.getElementById('splash')) Log.boot.push(item);
    try { window.dispatchEvent(new CustomEvent('soli-error', { detail: item })); } catch (e) { /* */ }
  };
  Log.list = read;
  Log.clear = () => { try { localStorage.removeItem(KEY); } catch (e) { /* */ } Log.count = 0; Log.boot = []; };
  Log.report = () => {
    const ctx = window.Sonora?.ctx;
    const lines = [
      `Informe de Soli ${window.SonoraEdition?.version || ''} · ${new Date().toISOString()}`,
      `Navegador: ${navigator.userAgent}`,
      `Dirección: ${location.protocol}//${location.host}${location.pathname} · contexto seguro: ${window.isSecureContext ? 'sí' : 'no'}`,
      `Audio: ${ctx ? ctx.state + ' · ' + ctx.sampleRate + ' Hz · salidas ' + ctx.destination.maxChannelCount : 'sin iniciar'} · service worker: ${navigator.serviceWorker?.controller ? 'activo' : 'no'}`,
      `Pantalla: ${innerWidth}×${innerHeight} @${devicePixelRatio}`,
      '', 'Errores (más reciente al final):',
      ...read().map((e) => `${e.at} [${e.kind}] ${e.msg}${e.where ? ' — ' + e.where.split('\n').slice(0, 3).join(' | ') : ''}`),
    ];
    return lines.join('\n');
  };
  Log.copy = async () => {
    const t = Log.report();
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      // sin portapapeles (contexto inseguro): se descarga como archivo de texto
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = 'soli-informe-de-errores.txt'; document.body.append(a); a.click(); a.remove();
      return false;
    }
  };
  addEventListener('error', (e) => {
    const t = e.target;
    if (t && t !== window && (t.src || t.href)) Log.add('archivo', 'No cargó: ' + (t.src || t.href));
    else Log.add('error', e.message, e.error?.stack || (e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : ''));
  }, true);
  addEventListener('unhandledrejection', (e) => Log.add('promesa', e.reason?.message || e.reason, e.reason?.stack));
  // en la pantalla de inicio, cualquier error queda a la vista con «Copiar informe» (nunca un arranque mudo)
  function splashNote() {
    const card = document.querySelector('#splash .splash-card'); if (!card) return;
    let box = card.querySelector('.splash-errors');
    if (!box) {
      box = document.createElement('div'); box.className = 'splash-errors'; box.setAttribute('role', 'alert');
      const txt = document.createElement('span'), btn = document.createElement('button');
      btn.className = 'btn small'; btn.type = 'button'; btn.textContent = 'Copiar informe';
      btn.onclick = async () => { const ok = await Log.copy(); btn.textContent = ok ? '✓ Copiado' : '✓ Descargado'; };
      box.append(txt, btn); card.append(box);
    }
    box.firstChild.textContent = `⚠ ${Log.boot.length} error${Log.boot.length === 1 ? '' : 'es'} al abrir. Si Soli no arranca, envía el informe.`;
  }
  addEventListener('soli-error', () => { if (Log.boot.length && document.querySelector('#splash')) splashNote(); });
  window.SonoraLog = Log;
})();
