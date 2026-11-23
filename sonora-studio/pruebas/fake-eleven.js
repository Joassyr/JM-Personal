// ElevenLabs falso: /v1/sound-generation devuelve un WAV corto (tono) y registra el pedido
const http = require('http'); const fs = require('fs');
const LOG = process.argv[2], PORT = +process.argv[3] || 8198;
function wav(sec, hz) {
  const sr = 44100, n = Math.round(sec * sr), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * hz * i / sr)), 44 + i * 2);
  return b;
}
http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    fs.appendFileSync(LOG, JSON.stringify({ m: req.method, url: req.url, key: (req.headers['xi-api-key'] || '').slice(-4), body: body ? JSON.parse(body) : null }) + '\n');
    if (/bad/.test(req.headers['xi-api-key'] || '')) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ detail: { status: 'invalid_api_key', message: 'Invalid API key' } })); }
    if (req.method === 'POST' && req.url.startsWith('/v1/sound-generation')) {
      const j = JSON.parse(body); res.writeHead(200, { 'content-type': 'audio/wav' });
      return res.end(wav(j.duration_seconds || 1.5, 300 + Math.random() * 400));
    }
    res.writeHead(404); res.end('{}');
  });
}).listen(PORT, () => console.log('fake eleven up'));
