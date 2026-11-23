// Servidor falso de la API de Claude para probar el asistente sin gastar ni necesitar clave
const http = require('http'); const fs = require('fs');
const LOG = process.argv[2];
const ev = (res, type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    const key = req.headers['x-api-key'] || (req.headers.authorization || '').replace(/^Bearer /, '');
    fs.appendFileSync(LOG, JSON.stringify({ m: req.method, url: req.url, beta: req.headers['anthropic-beta'], key: key?.slice(-6), body: b ? JSON.parse(b) : null }) + '\n');
    if (/bad/.test(key || '')) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); }
    if (req.method === 'GET' && req.url.startsWith('/v1/models/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'model', id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5', created_at: '2026-01-01T00:00:00Z' })); }
    if (req.method === 'POST' && req.url.startsWith('/v1/messages')) {
      const body = JSON.parse(b); const last = body.messages[body.messages.length - 1].content;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      ev(res, 'message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage: { input_tokens: 100, output_tokens: 0, cache_read_input_tokens: 0 } } });
      ev(res, 'content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      const ctxOk = JSON.stringify(body.system).includes('planDeProduccion');
      const parts = ['## Pendientes\n\n', `Recibí: «${String(last).slice(0, 40)}». `, ctxOk ? 'Veo tu plan de producción.\n\n' : 'Sin contexto.\n\n', '| Escena | Cue |\n|---|---|\n| IV | FX-13 |\n\n', '- **FX-13** pendiente\n- FX-14'];
      let i = 0; const t = setInterval(() => {
        if (i < parts.length) { ev(res, 'content_block_delta', { index: 0, delta: { type: 'text_delta', text: parts[i++] } }); return; }
        clearInterval(t);
        ev(res, 'content_block_stop', { index: 0 });
        ev(res, 'message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 40 } });
        ev(res, 'message_stop', {}); res.end();
      }, 60);
      return;
    }
    res.writeHead(404); res.end('{}');
  });
}).listen(+process.argv[3] || 8199, () => console.log('fake api up'));
