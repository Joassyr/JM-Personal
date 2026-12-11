// Ajustes, respaldo (exportar/importar JSON), onboarding y espacio reservado para Google Workspace.
import { CURRENCIES } from '../data/config.js';
import { field, h } from '../lib/dom.js';
import { todayKey } from '../lib/date.js';
import { store, emptyState } from '../store.js';
import { confirmSheet, openSheet } from './sheet.js';

export function openSettings() {
  openSheet({
    title: 'Ajustes', kicker: 'Rumbo', wide: true,
    render(body, api) {
      const s = store.get();
      const name = h('input', { class: 'input', value: s.settings.name, maxlength: 30, placeholder: 'Tu nombre' });
      const cur = h('select', { class: 'input' }, CURRENCIES.map((c) => h('option', { value: c, selected: c === s.settings.currency }, c)));
      const gate = h('input', { type: 'checkbox', checked: s.settings.gate });
      const importErr = h('p', { class: 'error', role: 'alert', hidden: true });
      const shortcut = h('input', { class: 'input', value: s.settings.shortcut || '', maxlength: 40, placeholder: 'Nombre de tu Atajo, ej.: Enfoque Rumbo' });
      const file = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          const data = JSON.parse(await f.text());
          if (!Array.isArray(data.goals) || !data.finance) throw new Error('formato');
          if (await confirmSheet({ title: 'Importar respaldo', message: 'Esto reemplaza tus datos actuales.', confirmLabel: 'Importar', danger: true })) { store.replace(data); api.close(); }
        } catch { importErr.textContent = 'El archivo no es un respaldo válido de Rumbo.'; importErr.hidden = false; }
      } });

      body.append(h('form', { class: 'form', onsubmit: (e) => {
        e.preventDefault();
        store.update((st) => { st.settings.name = name.value.trim(); st.settings.currency = cur.value; st.settings.gate = gate.checked; st.settings.shortcut = shortcut.value.trim(); });
        api.close();
      } },
      field('Tu nombre', name), field('Moneda', cur),
      field('Atajo de iPhone para tu Enfoque', shortcut, 'Lo ejecuta el botón de Enfoque. Créalo en la app Atajos (Ajustar Concentración).'),
      h('label', { class: 'switch' }, gate, h('span', { class: 'switch__ui' }), h('span', null, 'Compuerta: redes “ganadas” solo al cumplir los hábitos del día')),
      h('div', { class: 'block' },
        h('p', { class: 'eyebrow' }, 'Tus datos'),
        h('p', { class: 'muted' }, 'Todo vive en este dispositivo (las fotos también). Haz respaldo de vez en cuando; las fotos no entran en el respaldo.'),
        h('div', { class: 'row row--wrap' },
          h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => {
            const blob = new Blob([JSON.stringify(store.get(), null, 2)], { type: 'application/json' });
            const a = h('a', { href: URL.createObjectURL(blob), download: `rumbo-respaldo-${todayKey()}.json` });
            a.click(); URL.revokeObjectURL(a.href);
          } }, 'Exportar respaldo'),
          h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => file.click() }, 'Importar'), file, importErr,
          h('button', { class: 'btn btn--danger-ghost', type: 'button', onclick: async () => {
            if (await confirmSheet({ title: 'Borrar todo', message: 'Se eliminarán sueños, hábitos, evidencias y finanzas de este dispositivo.', confirmLabel: 'Borrar todo', danger: true })) { store.replace({ ...emptyState(), settings: { ...emptyState().settings, onboarded: true } }); api.close(); }
          } }, 'Borrar todo'))),
      h('div', { class: 'block' },
        h('p', { class: 'eyebrow' }, 'Google Workspace'),
        h('p', { class: 'muted' }, 'Próximamente: respaldo en Drive, hábitos en Calendar y movimientos en Sheets.'),
        h('button', { class: 'btn btn--ghost', type: 'button', disabled: true }, 'Conectar Google')),
      h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'submit' }, 'Guardar'))));
    },
  });
}

export function maybeOnboard() {
  if (store.get().settings.onboarded) return;
  openSheet({
    title: 'Bienvenido a Rumbo', kicker: 'Empieza con lo poco', wide: true,
    onClose: () => store.update((s) => { s.settings.onboarded = true; }),
    render(body, api) {
      const name = h('input', { class: 'input input--lg', placeholder: '¿Cómo te llamas?', maxlength: 30 });
      body.append(h('div', { class: 'form' },
        h('p', { class: 'lead' }, 'Rumbo te ayuda a convertir lo que más importa —tu fe, tu carácter, tu patrimonio y tus sueños— en un sistema diario pequeño.'),
        h('ul', { class: 'principles' },
          h('li', null, h('b', null, 'Pocos pasos. '), 'Máximo 2 metas por área; los sueños, un camino de niveles.'),
          h('li', null, h('b', null, 'Pocas misiones. '), 'Comienzas con 3 al día y se desbloquean más con constancia.'),
          h('li', null, h('b', null, 'Todo con prueba. '), 'Cada misión deja evidencia: tu historia de transformación.')),
        field('Tu nombre', name),
        h('div', { class: 'row row--end' }, h('button', { class: 'btn btn--primary', type: 'button', onclick: () => {
          store.update((s) => { s.settings.name = name.value.trim(); });
          api.close();
        } }, 'Comenzar'))));
    },
  });
}
