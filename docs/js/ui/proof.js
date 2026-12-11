// Hoja de evidencia: una misión se cierra con una prueba (nota, foto/captura o dato).
// Es tu bitácora de transformación: inspiración para ti y testimonio para otros.
import { PROOFS } from '../data/config.js';
import { field, h } from '../lib/dom.js';
import { saveImage } from '../lib/images.js';
import { icon } from '../lib/icons.js';
import { openSheet } from './sheet.js';

/**
 * kind: 'nota' | 'foto' | 'dato'. onDone(prueba|null) → null = completar sin prueba.
 * La prueba es { kind, text?, value?, unit?, imageKey? }.
 */
export function openProofSheet({ title, kind = 'nota', unit = '', allowSkip = true, onDone }) {
  let decided = false;
  openSheet({
    title: 'Tu prueba', kicker: title,
    onClose: () => { if (!decided) decided = true; },
    render(body, api) {
      const text = h('textarea', { class: 'input', rows: 3, maxlength: 400, placeholder: kind === 'nota' ? 'Una frase: qué hiciste, qué aprendiste…' : 'Nota (opcional)' });
      const value = h('input', { class: 'input input--lg num', type: 'number', inputmode: 'decimal', step: 'any', placeholder: '0' });
      const unitIn = h('input', { class: 'input', value: unit, maxlength: 14, placeholder: 'Unidad (km, pág., USD…)' });
      let file = null;
      const preview = h('div', { class: 'proof__preview', hidden: true });
      const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => {
        file = e.target.files[0] || null;
        if (!file) return;
        preview.hidden = false;
        preview.replaceChildren(h('img', { src: URL.createObjectURL(file), alt: 'Vista previa de tu evidencia' }));
      } });
      const err = h('p', { class: 'error', role: 'alert', hidden: true });
      const done = (data) => { decided = true; api.close(); onDone(data); };

      body.append(h('form', { class: 'form', onsubmit: async (e) => {
        e.preventDefault();
        err.hidden = true;
        const data = { kind };
        if (text.value.trim()) data.text = text.value.trim();
        if (kind === 'dato') {
          if (value.value === '') { err.textContent = 'Escribe el número.'; err.hidden = false; return; }
          data.value = Number(value.value); data.unit = unitIn.value.trim();
        }
        if (kind === 'foto') {
          if (!file) { err.textContent = 'Elige una foto o captura de pantalla.'; err.hidden = false; return; }
          try { data.imageKey = await saveImage(file); } catch { err.textContent = 'No pude guardar la imagen. Prueba con otra.'; err.hidden = false; return; }
        }
        if (kind === 'nota' && !data.text) { err.textContent = 'Escribe una frase.'; err.hidden = false; return; }
        done(data);
      } },
      h('p', { class: 'lead' }, PROOFS[kind].prompt),
      kind === 'foto' ? h('div', { class: 'form' }, preview, pick,
        h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => pick.click() }, icon('camera', 18), 'Elegir foto o captura')) : null,
      kind === 'dato' ? h('div', { class: 'form' }, field('Dato', value), field('Unidad', unitIn)) : null,
      field(kind === 'nota' ? 'Tu nota' : 'Nota', text),
      err,
      h('div', { class: 'row row--between' },
        allowSkip ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => done(null) }, 'Sin prueba') : h('span'),
        h('button', { class: 'btn btn--primary', type: 'submit' }, icon('check', 16), 'Completar misión'))));
      (kind === 'dato' ? value : text).focus?.();
    },
  });
}
