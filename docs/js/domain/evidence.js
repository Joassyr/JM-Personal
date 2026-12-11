// Evidencia: la prueba de que cumpliste (nota, foto/captura o dato). Es tu bitácora de transformación.
import { uid } from '../lib/date.js';
import { deleteImage } from '../lib/images.js';
import { store } from '../store.js';

export function addEvidence(e) {
  const id = uid();
  store.update((s) => { s.evidence.push({ id, createdAt: Date.now(), ...e }); });
  return id;
}

export function removeEvidenceFor(match) {
  const keys = [];
  store.update((s) => {
    s.evidence = s.evidence.filter((e) => {
      const hit = Object.entries(match).every(([k, v]) => e[k] === v);
      if (hit && e.imageKey) keys.push(e.imageKey);
      return !hit;
    });
  });
  keys.forEach((k) => deleteImage(k).catch(() => {}));
}

export const evidenceFor = (s, match) =>
  s.evidence.find((e) => Object.entries(match).every(([k, v]) => e[k] === v));
