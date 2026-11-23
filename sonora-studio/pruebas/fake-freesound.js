// Freesound simulado: /apiv2/search/text, /apiv2/sounds/:id y la vista previa MP3
const http = require('http'), fs = require('fs'), path = require('path');
const [LOG, PORT] = process.argv.slice(2);
const MP3 = path.join(__dirname, 'mp3in/Escena1/tono44.mp3');
const log = (x) => fs.appendFileSync(LOG, JSON.stringify(x) + '\n');
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  log({ path: u.pathname, q: u.searchParams.get('query'), filter: u.searchParams.get('filter'), token: u.searchParams.get('token') });
  if (u.searchParams.get('token') !== 'fs-test-key-1234567890abcdef' && !u.pathname.startsWith('/prev')) { res.writeHead(401); return res.end('{"detail":"Invalid token"}'); }
  if (u.pathname === '/apiv2/search/text/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ count: 2, results: [
      { id: 101, name: 'Footsteps on stone floor.wav', username: 'foley_ana', license: 'http://creativecommons.org/publicdomain/zero/1.0/', duration: 3.0, tags: ['footsteps', 'stone'], avg_rating: 4.5, num_downloads: 900, previews: {} },
      { id: 102, name: 'Steps stone hall', username: 'pedro_rec', license: 'https://creativecommons.org/licenses/by/4.0/', duration: 3.0, tags: ['steps'], avg_rating: 4.1, num_downloads: 400, previews: {} },
    ] }));
  }
  const m = u.pathname.match(/^\/apiv2\/sounds\/(\d+)\/$/);
  if (m) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ name: m[1] === '101' ? 'Footsteps on stone floor.wav' : 'Steps stone hall', username: m[1] === '101' ? 'foley_ana' : 'pedro_rec', license: m[1] === '101' ? 'http://creativecommons.org/publicdomain/zero/1.0/' : 'https://creativecommons.org/licenses/by/4.0/', previews: { 'preview-hq-mp3': `http://localhost:${PORT}/prev/${m[1]}.mp3` } })); }
  if (u.pathname.startsWith('/prev/')) { res.writeHead(200, { 'Content-Type': 'audio/mpeg' }); return res.end(fs.readFileSync(MP3)); }
  res.writeHead(404); res.end();
}).listen(+PORT);
