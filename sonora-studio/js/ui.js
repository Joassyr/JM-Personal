'use strict';
/* =========================================================================
 * SOLI — Estados de las acciones: trabajando → ✓ listo
 *  SoliUI.run(botón, tarea, { busy, done })  el botón muestra que trabaja
 *    (girando, deshabilitado), luego «✓ Listo…» un momento, y vuelve a su
 *    texto. Si falla, muestra el error y lo cuenta en un aviso.
 *  SoliUI.finish(modal, { title, detail, again })  convierte el pie de una
 *    ventana en el cierre: «✓ título», detalle y un botón «Listo» que cierra
 *    (más, si aplica, una acción secundaria como «Convertir otros»).
 * ========================================================================= */
const SoliUI = (() => {
  const toast = (m) => window.Sonora?.toast?.(m);
  const lbl = (b) => b.querySelector(':scope > .lbl') || b;
  /** Ejecuta una tarea con estados visibles en el botón. Devuelve su resultado (o undefined si falló). */
  async function run(btn, fn, o = {}) {
    if (!btn) return fn();
    if (btn.dataset.busy) return undefined;
    const target = lbl(btn), html = target.innerHTML, wasDisabled = btn.disabled, iconOnly = !(target.textContent || '').trim();
    btn.dataset.busy = '1'; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.classList.add('is-busy'); btn.classList.remove('is-done', 'is-error');
    if (o.busy && !iconOnly) target.textContent = o.busy;
    const restore = () => { if (!btn.isConnected) return; target.innerHTML = html; btn.classList.remove('is-done', 'is-error'); btn.disabled = wasDisabled; };
    try {
      const r = await fn((p) => { if (o.busy && !iconOnly && p != null) target.textContent = `${o.busy} ${Math.round(p * 100)}%`; });
      const text = typeof o.done === 'function' ? o.done(r) : o.done || 'Listo';
      btn.classList.remove('is-busy'); btn.classList.add('is-done'); btn.removeAttribute('aria-busy'); delete btn.dataset.busy;
      if (!iconOnly) target.textContent = '✓ ' + String(text).replace(/^✓\s*/, '');
      if (o.toast !== false) toast('✓ ' + (o.toast || String(text).replace(/^✓\s*/, '')));
      setTimeout(restore, o.hold ?? 2200);
      o.after?.(r);
      return r;
    } catch (e) {
      btn.classList.remove('is-busy'); btn.classList.add('is-error'); btn.removeAttribute('aria-busy'); delete btn.dataset.busy;
      if (!iconOnly) target.textContent = o.fail || 'No se pudo';
      toast((o.fail || 'No se pudo') + ': ' + (e?.message || e));
      setTimeout(restore, 3000);
      if (o.rethrow) throw e;
      return undefined;
    }
  }
  /** Pone una ventana en su estado final: ✓ título, detalle, «Listo» (cierra) y opcionalmente otra acción. */
  function finish(modal, { title = 'Listo', detail = '', again = null, onClose = null, ok = true } = {}) {
    if (!modal) return;
    const card = modal.querySelector('.modal-card') || modal, foot = card.querySelector('.modal-actions');
    card.querySelector('.done-banner')?.remove();
    const banner = document.createElement('div'); banner.className = 'done-banner' + (ok ? '' : ' warn'); banner.setAttribute('role', 'status');
    banner.innerHTML = `<b>${ok ? '✓' : '!'} </b>`; banner.firstChild.append(title);
    if (detail) { const p = document.createElement('p'); p.textContent = detail; banner.append(p); }
    (foot || card).before(banner);
    if (foot) {
      foot.innerHTML = '';
      if (again) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = again[0]; b.onclick = () => { banner.remove(); again[1](); }; foot.append(b); }
      const d = document.createElement('button'); d.className = 'btn primary'; d.textContent = 'Listo';
      d.onclick = () => { modal.remove(); onClose?.(); }; foot.append(d); d.focus();
    }
    banner.scrollIntoView?.({ block: 'nearest' });
  }
  /** Botón que ejecuta una tarea con estados (atajo para onclick). */
  const bind = (btn, fn, o) => { btn.onclick = () => run(btn, fn, o); return btn; };
  return { run, finish, bind };
})();
window.SoliUI = SoliUI;
