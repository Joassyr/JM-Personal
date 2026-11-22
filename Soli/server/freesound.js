'use strict';
/* =========================================================================
 * SOLI — Sonidos reales (Freesound.org)
 *  Más de 600 000 grabaciones reales con licencias Creative Commons. Soli
 *  busca, escucha y descarga la versión de calidad (MP3 HQ) de cada sonido.
 *  La clave vive SOLO en el servidor (server/data/freesound.json o la
 *  variable FREESOUND_API_KEY); el navegador nunca la recibe.
 *  Clave gratuita: https://freesound.org/apiv2/apply
 * ========================================================================= */
const fs = require('fs');
const path = require('path');

const BASE = (process.env.SONORA_FREESOUND_URL || 'https://freesound.org').replace(/\/$/, '');
const FIELDS = 'id,name,username,license,duration,previews,tags,avg_rating,num_downloads,description';
const LICENSE = (url) => (/zero|publicdomain/i.test(url) ? 'CC0' : /by-nc/i.test(url) ? 'CC BY-NC' : /sampling/i.test(url) ? 'Sampling+' : /by/i.test(url) ? 'CC BY' : 'Otra');

function create({ DATA, readJson, send, saveFile, can }) {
  const cfgFile = path.join(DATA, 'freesound.json');
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch (e) { cfg = {}; }
  const keyOf = () => process.env.FREESOUND_API_KEY || cfg.apiKey || '';
  const status = () => { const k = keyOf(); return { configured: !!k, source: process.env.FREESOUND_API_KEY ? 'env' : cfg.apiKey ? 'file' : null, hint: k ? '…' + k.slice(-4) : '', provider: 'Freesound' }; };
  const api = (p) => fetch(`${BASE}/apiv2${p}${p.includes('?') ? '&' : '?'}token=${encodeURIComponent(keyOf())}`);
  const explain = (r) => (r.status === 401 ? 'La clave de Freesound no es válida.' : r.status === 429 ? 'Freesound limita las búsquedas por minuto. Espera un momento.' : `Freesound respondió ${r.status}`);

  async function search(q, { min = 0, max = 60, free = true, page = 1 } = {}) {
    const filt = [`duration:[${Math.max(0, +min || 0)} TO ${Math.max(1, +max || 60)}]`];
    if (free) filt.push('license:("Creative Commons 0" OR "Attribution")');
    const r = await api(`/search/text/?query=${encodeURIComponent(q)}&filter=${encodeURIComponent(filt.join(' '))}&fields=${FIELDS}&page_size=15&page=${+page || 1}&sort=score`);
    if (!r.ok) return { error: explain(r) };
    const j = await r.json();
    return { count: j.count || 0, results: (j.results || []).map((x) => ({ id: x.id, name: x.name, user: x.username, license: LICENSE(x.license || ''), licenseUrl: x.license, duration: x.duration, tags: (x.tags || []).slice(0, 6), rating: x.avg_rating, downloads: x.num_downloads, url: `https://freesound.org/s/${x.id}/` })) };
  }
  async function preview(id) {
    const r = await api(`/sounds/${+id}/?fields=previews,name,username,license`);
    if (!r.ok) return { error: explain(r) };
    const j = await r.json(), url = j.previews?.['preview-hq-mp3'] || j.previews?.['preview-lq-mp3'];
    if (!url) return { error: 'Ese sonido no tiene vista previa' };
    const a = await fetch(url.startsWith('http') ? url : BASE + url);
    if (!a.ok) return { error: 'No se pudo descargar el audio (' + a.status + ')' };
    return { audio: Buffer.from(await a.arrayBuffer()), credit: `«${j.name}» por ${j.username} (freesound.org/s/${+id}) · ${LICENSE(j.license || '')}` };
  }

  async function handle(p, m, req, res, me, url) {
    if (!p.startsWith('/api/freesound')) return false;
    if (p === '/api/freesound' && m === 'GET') { send(res, 200, status()); return true; }
    if (p === '/api/freesound/key' && m === 'POST') {
      if (me.role !== 'admin') { send(res, 403, { error: 'Solo el administrador configura Freesound' }); return true; }
      const key = String((await readJson(req)).key || '').trim();
      if (key && !/^[\w-]{20,}$/.test(key)) { send(res, 400, { error: 'Eso no parece una clave de Freesound' }); return true; }
      if (key) cfg.apiKey = key; else delete cfg.apiKey;
      saveFile(cfgFile, cfg); send(res, 200, status()); return true;
    }
    if (me.role !== 'admin' && !can(me, 'production') && !can(me, 'upload')) { send(res, 403, { error: 'Sin permiso para buscar sonidos' }); return true; }
    if (!keyOf()) { send(res, 400, { error: me.role === 'admin' ? 'Falta la clave de Freesound: pégala en Diseño → «Sonido real».' : 'El administrador aún no activó Freesound.' }); return true; }
    try {
      if (p === '/api/freesound/search' && m === 'GET') {
        const q = String(url.searchParams.get('q') || '').trim().slice(0, 200); if (!q) { send(res, 400, { error: 'Escribe qué buscar' }); return true; }
        const out = await search(q, { min: url.searchParams.get('min'), max: url.searchParams.get('max'), free: url.searchParams.get('free') !== '0', page: url.searchParams.get('page') });
        send(res, out.error ? 400 : 200, out); return true;
      }
      const mm = p.match(/^\/api\/freesound\/sound\/(\d+)$/);
      if (mm && m === 'GET') {
        const out = await preview(mm[1]);
        if (out.error) { send(res, 400, out); return true; }
        res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Credit': encodeURIComponent(out.credit) }); res.end(out.audio); return true;
      }
    } catch (e) { send(res, 502, { error: 'No hay conexión con Freesound (¿internet?): ' + e.message }); return true; }
    send(res, 404, { error: 'No encontrado' }); return true;
  }
  return { handle, status };
}
module.exports = { create };
