'use strict';
/* =========================================================================
 * SONORA STUDIO — Sonidos con IA (ElevenLabs, efectos de sonido por texto)
 *  Describe el sonido («pasos sobre grava, lejos, de noche») y la IA lo crea.
 *  La clave vive SOLO en el servidor (server/data/soundai.json o la variable
 *  ELEVENLABS_API_KEY); el navegador nunca la recibe. Solo el administrador
 *  la configura. API: POST /v1/sound-generation (hasta 30 s por sonido).
 * ========================================================================= */
const fs = require('fs');
const path = require('path');

const BASE = (process.env.SONORA_ELEVENLABS_URL || 'https://api.elevenlabs.io').replace(/\/$/, '');
const MODEL = 'eleven_text_to_sound_v3';
const FALLBACK_MODEL = 'eleven_text_to_sound_v2';

function create({ DATA, readJson, send, saveFile, can }) {
  const cfgFile = path.join(DATA, 'soundai.json');
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch (e) { cfg = {}; }
  const keyOf = () => process.env.ELEVENLABS_API_KEY || cfg.apiKey || '';
  const status = () => { const k = keyOf(); return { configured: !!k, source: process.env.ELEVENLABS_API_KEY ? 'env' : cfg.apiKey ? 'file' : null, hint: k ? '…' + k.slice(-4) : '', provider: 'ElevenLabs', maxSeconds: 30 }; };

  // errores de la API en palabras claras
  async function explain(r) {
    let detail = '';
    try { const j = await r.json(); detail = j?.detail?.message || j?.detail?.status || (Array.isArray(j?.detail) ? j.detail.map((d) => d.msg).join('; ') : JSON.stringify(j?.detail || j)); } catch (e) { /* */ }
    if (r.status === 401) return 'La clave de ElevenLabs no es válida (o le falta el permiso de efectos de sonido).';
    if (r.status === 402 || /quota|credit/i.test(detail)) return 'La cuenta de ElevenLabs no tiene créditos suficientes.';
    if (r.status === 429) return 'ElevenLabs está ocupado o se alcanzó el límite de tu plan. Espera un momento.';
    if (r.status === 422) return 'Pedido no válido: ' + detail;
    return `Error de ElevenLabs (${r.status}): ${detail || r.statusText}`;
  }
  async function generate(body) {
    const text = String(body.text || '').trim().slice(0, 1000);
    if (!text) return { error: 'Describe el sonido' };
    const req = { text, loop: !!body.loop, prompt_influence: Math.max(0, Math.min(1, +body.influence || 0.3)), model_id: MODEL };
    const d = +body.duration; if (d) req.duration_seconds = Math.max(0.5, Math.min(30, d));
    const call = (payload) => fetch(`${BASE}/v1/sound-generation?output_format=mp3_44100_128`, { method: 'POST', headers: { 'xi-api-key': keyOf(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    let r = await call(req);
    if (r.status === 422 && req.loop) r = await call({ ...req, model_id: FALLBACK_MODEL }); // por si el bucle solo existe en el modelo anterior
    if (!r.ok) return { error: await explain(r) };
    return { audio: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || 'audio/mpeg' };
  }

  async function handle(p, m, req, res, me) {
    if (!p.startsWith('/api/soundai')) return false;
    if (p === '/api/soundai' && m === 'GET') { send(res, 200, status()); return true; }
    if (p === '/api/soundai/key' && m === 'POST') {
      if (me.role !== 'admin') { send(res, 403, { error: 'Solo el administrador configura la IA de sonido' }); return true; }
      const key = String((await readJson(req)).key || '').trim();
      if (key && !/^[\w-]{20,}$/.test(key)) { send(res, 400, { error: 'Eso no parece una clave de ElevenLabs' }); return true; }
      if (key) cfg.apiKey = key; else delete cfg.apiKey;
      saveFile(cfgFile, cfg); send(res, 200, status()); return true;
    }
    if (p === '/api/soundai/generate' && m === 'POST') {
      if (me.role !== 'admin' && !can(me, 'production') && !can(me, 'upload')) { send(res, 403, { error: 'Sin permiso para crear sonidos' }); return true; }
      if (!keyOf()) { send(res, 400, { error: me.role === 'admin' ? 'Falta la clave de ElevenLabs: pégala en ⚙ de «Sonido con IA».' : 'El administrador aún no activó la IA de sonido.' }); return true; }
      let out;
      try { out = await generate(await readJson(req)); } catch (e) { out = { error: 'No hay conexión con ElevenLabs (¿internet?): ' + e.message }; }
      if (out.error) { send(res, 400, { error: out.error }); return true; }
      res.writeHead(200, { 'Content-Type': out.type, 'Cache-Control': 'no-store' }); res.end(out.audio); return true;
    }
    send(res, 404, { error: 'No encontrado' }); return true;
  }
  return { handle, status };
}
module.exports = { create };
