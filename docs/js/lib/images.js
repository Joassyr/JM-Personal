// Fotos de evidencia: se comprimen y se guardan en IndexedDB (no en localStorage, que es chico).
const DB = 'rumbo-images';
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('img');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction('img', mode);
    const out = fn(t.objectStore('img'));
    t.oncomplete = () => res(out.result);
    t.onerror = () => rej(t.error);
  });
};

/** Reduce a ~1024px JPEG para que 365 días de evidencia no llenen el teléfono. */
export async function compress(file, max = 1024, quality = 0.62) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
}

export async function saveImage(file) {
  const blob = await compress(file);
  const key = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  await tx('readwrite', (s) => s.put(blob, key));
  return key;
}
export const getImage = (key) => tx('readonly', (s) => s.get(key));
export const deleteImage = (key) => tx('readwrite', (s) => s.delete(key));
