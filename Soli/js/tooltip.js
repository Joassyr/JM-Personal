'use strict';
/* =========================================================================
 * SOLI — Tooltip mínimo (sustituye al «title» nativo en la barra superior)
 *  - Lee el atributo title ya existente («Reproducir / Pausa (Espacio)»):
 *    el texto va a la izquierda y lo que va entre paréntesis es el atajo.
 *    No inventa atajos: solo muestra los que ya declara cada botón.
 *  - Aparece a los 400 ms, se pone en el borde si no cabe y también sale
 *    con el foco del teclado.
 *  - A los botones que solo tienen icono les pone aria-label.
 * ========================================================================= */
const SoliTips = (() => {
  const SEL = '.topbar, .viewbar';
  let tip = null, timer = null, cur = null;
  const split = (t) => { const m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(t); return m ? { text: m[1], key: m[2] } : { text: t, key: '' }; };
  function adopt(e) {
    if (!e || e.dataset.tip != null) return;
    const t = e.getAttribute('title'); if (!t) return;
    e.dataset.tip = t; e.removeAttribute('title');
    if (!e.hasAttribute('aria-label') && !(e.textContent || '').trim()) e.setAttribute('aria-label', split(t).text);
  }
  /** Convierte los title de un contenedor (y sus hijos) en tooltips propios. */
  function scan(root = document) { root.querySelectorAll(SEL.split(',').map((s) => s.trim() + ' [title]').join(',')).forEach(adopt); root.querySelectorAll('.topbar button:not([aria-label]), .viewbar button:not([aria-label])').forEach((b) => { if (!(b.textContent || '').trim() && b.dataset.tip) b.setAttribute('aria-label', split(b.dataset.tip).text); }); }
  function ensure() { if (!tip) { tip = document.createElement('div'); tip.className = 'soli-tip'; tip.setAttribute('role', 'tooltip'); document.body.append(tip); } return tip; }
  function show(e) {
    adopt(e); const t = e.dataset.tip; if (!t) return;
    const { text, key } = split(t), el = ensure();
    el.textContent = text; if (key) { const k = document.createElement('kbd'); k.textContent = key; el.append(k); }
    el.classList.add('on'); el.style.left = '0px'; el.style.top = '0px';
    const r = e.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
    el.style.top = (r.bottom + 6 + h > innerHeight ? r.top - h - 6 : r.bottom + 6) + 'px';
  }
  function hide() { clearTimeout(timer); timer = null; cur = null; tip?.classList.remove('on'); }
  const target = (n) => n.closest?.('[data-tip], .topbar [title], .viewbar [title]');
  document.addEventListener('pointerover', (ev) => { const e = target(ev.target); if (e === cur) return; hide(); if (!e) return; cur = e; timer = setTimeout(() => show(e), 400); });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('focusin', (ev) => { const e = target(ev.target); if (e && ev.target.matches?.(':focus-visible')) { cur = e; clearTimeout(timer); timer = setTimeout(() => show(e), 400); } });
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hide(); }, true);
  window.addEventListener('blur', hide);
  return { scan, adopt, hide };
})();
window.SoliTips = SoliTips;
