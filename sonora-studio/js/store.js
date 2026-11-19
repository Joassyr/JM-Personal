'use strict';
/* =========================================================================
 * SONORA STUDIO — Almacén local (IndexedDB)
 *  Autoguardado del proyecto y de su audio en el navegador (modo local).
 * ========================================================================= */
const SonoraStore = (() => {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('sonora-studio', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', mode), s = t.objectStore('kv'), r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
  return {
    get: (k) => tx('readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => tx('readwrite', (s) => s.put(v, k)).catch((e) => console.warn('almacén', e)),
    del: (k) => tx('readwrite', (s) => s.delete(k)).catch(() => {}),
    keys: () => tx('readonly', (s) => s.getAllKeys()).catch(() => []),
  };
})();

window.SonoraStore = SonoraStore;
