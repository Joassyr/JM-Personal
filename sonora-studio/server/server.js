#!/usr/bin/env node
'use strict';
/* =========================================================================
 * SONORA STUDIO — Servidor de colaboración (sin dependencias)
 *  - Sirve la aplicación web
 *  - Usuarios, roles y permisos (contraseñas con scrypt)
 *  - Proyecto compartido + archivos de audio
 *  - Sincronización en tiempo real por WebSocket (implementación propia RFC 6455)
 *
 *  Uso:  node server/server.js            (puerto 8080)
 *        PORT=3000 node server/server.js
 * ========================================================================= */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.resolve(__dirname, '..');
const DATA = path.resolve(process.env.SONORA_DATA || path.join(__dirname, 'data'));
const AUDIO = path.join(DATA, 'audio');
fs.mkdirSync(AUDIO, { recursive: true });

/* ---------------- persistencia ---------------- */
const fileOf = (n) => path.join(DATA, n);
function load(name, def) { try { return JSON.parse(fs.readFileSync(fileOf(name), 'utf8')); } catch (e) { return def; } }
function save(name, obj) { const tmp = fileOf(name + '.tmp'); fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, fileOf(name)); }
const timers = {};
function saveSoon(name, getter, ms = 800) { clearTimeout(timers[name]); timers[name] = setTimeout(() => save(name, getter()), ms); }

let users = load('users.json', []);
let sessions = load('sessions.json', {});
let project = load('project.json', { version: 0, doc: { bpm: 100, sig: 4, tracks: {}, order: [], master: null, buses: null, production: null }, chat: [] });
let audioIndex = load('audio-index.json', {});

/* ---------------- roles y permisos ---------------- */
const PERMS = ['arrange', 'allTracks', 'createTracks', 'mix', 'master', 'production', 'show', 'upload'];
const ROLE_DEFAULTS = {
  admin: Object.fromEntries(PERMS.map((p) => [p, true])),
  productor: { arrange: true, allTracks: true, createTracks: true, mix: true, master: true, production: true, show: true, upload: true },
  musico: { arrange: true, allTracks: false, createTracks: true, mix: true, master: false, production: true, show: false, upload: true },
  operador: { arrange: false, allTracks: false, createTracks: false, mix: false, master: false, production: false, show: true, upload: false },
  oyente: { arrange: false, allTracks: false, createTracks: false, mix: false, master: false, production: false, show: false, upload: false },
};
const COLORS = ['#a78bfa', '#34d399', '#f472b6', '#fbbf24', '#60a5fa', '#fb923c', '#22d3ee', '#f87171'];
const can = (u, p) => u && (u.role === 'admin' || !!u.perms?.[p]);
function publicUser(u, full = false) {
  const base = { id: u.id, name: u.name, role: u.role, color: u.color };
  return full ? { ...base, username: u.username, perms: u.perms, tracks: u.tracks || [], createdAt: u.createdAt } : base;
}
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(u, pw) {
  const h = crypto.scryptSync(pw, u.salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'));
}
function makeUser({ username, name, password, role = 'musico' }) {
  if (!/^[a-z0-9._-]{2,32}$/i.test(username || '')) throw new Error('Usuario: 2–32 letras, números, punto, guion o guion bajo');
  if (!password || password.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres');
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) throw new Error('Ese usuario ya existe');
  if (!ROLE_DEFAULTS[role]) throw new Error('Rol no válido');
  const { salt, hash } = hashPassword(password);
  const u = { id: 'u' + crypto.randomBytes(6).toString('hex'), username, name: (name || username).slice(0, 40), role, perms: { ...ROLE_DEFAULTS[role] }, tracks: [], color: COLORS[users.length % COLORS.length], salt, hash, createdAt: Date.now() };
  users.push(u); save('users.json', users);
  return u;
}

/* ---------------- sesiones ---------------- */
function parseCookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((x) => x[0])); }
function tokenOf(req, url) {
  const h = req.headers.authorization; if (h?.startsWith('Bearer ')) return h.slice(7);
  return url?.searchParams.get('token') || parseCookies(req).sonora_token || null;
}
function userOf(req, url) {
  const tok = tokenOf(req, url); const s = tok && sessions[tok];
  if (!s || s.exp < Date.now()) return null;
  return users.find((u) => u.id === s.uid) || null;
}
function newSession(u) {
  const tok = crypto.randomBytes(24).toString('hex');
  sessions[tok] = { uid: u.id, exp: Date.now() + 30 * 864e5 };
  for (const [k, v] of Object.entries(sessions)) if (v.exp < Date.now()) delete sessions[k];
  save('sessions.json', sessions);
  return tok;
}

/* ---------------- utilidades HTTP ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wav': 'audio/wav' };
function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('Demasiado grande')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) { const b = await readBody(req); try { return JSON.parse(b.toString('utf8') || '{}'); } catch (e) { return {}; } }
const safeId = (id) => /^[A-Za-z0-9_.@:-]{3,120}$/.test(id);
const audioPath = (id) => path.join(AUDIO, crypto.createHash('sha1').update(id).digest('hex') + '.bin');

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const full = path.normalize(path.join(ROOT, p));
  if (!full.startsWith(ROOT + path.sep) || full.startsWith(path.join(ROOT, 'server') + path.sep)) return send(res, 404, 'No encontrado');
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'No encontrado');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(full).pipe(res);
  });
}

/* ---------------- API ---------------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method, me = userOf(req, url);
  try {
    if (p === '/api/status') return send(res, 200, { ok: true, setupNeeded: users.length === 0, version: project.version });
    if (p === '/api/setup' && m === 'POST') {
      if (users.length) return send(res, 403, { error: 'Ya hay un administrador' });
      const b = await readJson(req); const u = makeUser({ ...b, role: 'admin' }); const tok = newSession(u);
      return send(res, 200, { token: tok, me: publicUser(u, true) }, { 'Set-Cookie': `sonora_token=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    }
    if (p === '/api/login' && m === 'POST') {
      const b = await readJson(req);
      const u = users.find((x) => x.username.toLowerCase() === String(b.username || '').toLowerCase());
      if (!u || !checkPassword(u, String(b.password || ''))) { await new Promise((r) => setTimeout(r, 400)); return send(res, 401, { error: 'Usuario o contraseña incorrectos' }); }
      const tok = newSession(u);
      return send(res, 200, { token: tok, me: publicUser(u, true) }, { 'Set-Cookie': `sonora_token=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    }
    if (!me) return send(res, 401, { error: 'Inicia sesión' });
    if (p === '/api/logout' && m === 'POST') { delete sessions[tokenOf(req, url)]; save('sessions.json', sessions); return send(res, 200, { ok: true }, { 'Set-Cookie': 'sonora_token=; Path=/; Max-Age=0' }); }
    if (p === '/api/me') return send(res, 200, { me: publicUser(me, true) });
    if (p === '/api/me/password' && m === 'POST') {
      const b = await readJson(req);
      if (!checkPassword(me, String(b.current || ''))) return send(res, 400, { error: 'La contraseña actual no es correcta' });
      if (!b.password || b.password.length < 6) return send(res, 400, { error: 'Mínimo 6 caracteres' });
      Object.assign(me, hashPassword(b.password)); save('users.json', users); return send(res, 200, { ok: true });
    }
    if (p === '/api/users' && m === 'GET') return send(res, 200, { users: users.map((u) => publicUser(u, me.role === 'admin')), roles: Object.keys(ROLE_DEFAULTS), perms: PERMS, defaults: ROLE_DEFAULTS });
    if (p === '/api/users' && m === 'POST') {
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador puede crear usuarios' });
      const u = makeUser(await readJson(req)); broadcastUsers(); return send(res, 200, { user: publicUser(u, true) });
    }
    const um = p.match(/^\/api\/users\/([\w-]+)$/);
    if (um) {
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador gestiona usuarios' });
      const u = users.find((x) => x.id === um[1]); if (!u) return send(res, 404, { error: 'No existe' });
      if (m === 'PATCH') {
        const b = await readJson(req);
        if (b.role && ROLE_DEFAULTS[b.role]) { if (u.role === 'admin' && b.role !== 'admin' && users.filter((x) => x.role === 'admin').length === 1) return send(res, 400, { error: 'Debe quedar al menos un administrador' }); u.role = b.role; if (!b.perms) u.perms = { ...ROLE_DEFAULTS[b.role] }; }
        if (b.perms) u.perms = Object.fromEntries(PERMS.map((k) => [k, !!b.perms[k]]));
        if (Array.isArray(b.tracks)) u.tracks = b.tracks.filter((x) => typeof x === 'string').slice(0, 200);
        if (b.name) u.name = String(b.name).slice(0, 40);
        if (b.password) { if (b.password.length < 6) return send(res, 400, { error: 'Mínimo 6 caracteres' }); Object.assign(u, hashPassword(b.password)); }
        save('users.json', users); broadcastUsers(); pushMe(u);
        return send(res, 200, { user: publicUser(u, true) });
      }
      if (m === 'DELETE') {
        if (u.id === me.id) return send(res, 400, { error: 'No puedes eliminarte a ti mismo' });
        users = users.filter((x) => x !== u); for (const [k, v] of Object.entries(sessions)) if (v.uid === u.id) delete sessions[k];
        save('users.json', users); save('sessions.json', sessions); broadcastUsers();
        for (const c of clients) if (c.user.id === u.id) c.close();
        return send(res, 200, { ok: true });
      }
    }
    if (p === '/api/project' && m === 'GET') return send(res, 200, { version: project.version, doc: project.doc, chat: project.chat.slice(-60) });
    const am = p.match(/^\/api\/audio\/(.+)$/);
    if (am) {
      const id = decodeURIComponent(am[1]); if (!safeId(id)) return send(res, 400, { error: 'id no válido' });
      if (m === 'GET') {
        const f = audioPath(id); if (!fs.existsSync(f)) return send(res, 404, { error: 'No existe' });
        const meta = audioIndex[id] || {};
        res.writeHead(200, { 'Content-Type': meta.type || 'audio/wav', 'X-Sonora-Name': encodeURIComponent(meta.name || id), 'X-Sonora-Cat': encodeURIComponent(meta.cat || 'Equipo'), 'Cache-Control': 'private, max-age=31536000, immutable' });
        return fs.createReadStream(f).pipe(res);
      }
      if (m === 'PUT') {
        if (!can(me, 'upload')) return send(res, 403, { error: 'Sin permiso para subir audio' });
        if (audioIndex[id]) return send(res, 200, { ok: true, exists: true });
        const body = await readBody(req, 400 * 1024 * 1024);
        fs.writeFileSync(audioPath(id), body);
        audioIndex[id] = { name: url.searchParams.get('name') || id, cat: url.searchParams.get('cat') || 'Equipo', type: req.headers['content-type'] || 'audio/wav', by: me.id, at: Date.now(), size: body.length };
        saveSoon('audio-index.json', () => audioIndex, 200);
        broadcast({ t: 'audio', id }); // avisa a quien estuviera esperando este audio
        return send(res, 200, { ok: true });
      }
      if (m === 'HEAD') { res.writeHead(audioIndex[id] ? 200 : 404); return res.end(); }
    }
    return send(res, 404, { error: 'Ruta no encontrada' });
  } catch (e) { return send(res, 400, { error: e.message }); }
}

/* ---------------- WebSocket (RFC 6455, mínimo) ---------------- */
const clients = new Set();
function wsAccept(req, socket, user) {
  const key = req.headers['sec-websocket-key'];
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));
  socket.setNoDelay(true);
  const c = { socket, user, buf: Buffer.alloc(0), frag: [], presence: {}, alive: true };
  c.send = (obj) => { if (!socket.destroyed) socket.write(frame(Buffer.from(JSON.stringify(obj)), 1)); };
  c.close = () => { try { socket.write(frame(Buffer.alloc(0), 8)); } catch (e) { /* */ } socket.destroy(); };
  socket.on('data', (d) => { c.buf = Buffer.concat([c.buf, d]); parseFrames(c); });
  const bye = () => { if (clients.delete(c)) broadcastPresence(); };
  socket.on('close', bye); socket.on('error', bye);
  clients.add(c);
  c.send({ t: 'hello', me: publicUser(user, true), users: users.map((u) => publicUser(u)), version: project.version, online: onlineList() });
  broadcastPresence();
}
function frame(payload, opcode) {
  const n = payload.length; let head;
  if (n < 126) head = Buffer.from([0x80 | opcode, n]);
  else if (n < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, payload]);
}
function parseFrames(c) {
  for (;;) {
    const b = c.buf; if (b.length < 2) return;
    const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80; let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > 64 * 1024 * 1024) return c.close();
    const need = off + (masked ? 4 : 0) + len; if (b.length < need) return;
    let payload = b.subarray(off + (masked ? 4 : 0), need);
    if (masked) { const mask = b.subarray(off, off + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]; }
    c.buf = b.subarray(need);
    if (op === 8) return c.close();
    if (op === 9) { c.socket.write(frame(payload, 10)); continue; }
    if (op === 10) { c.alive = true; continue; }
    if (op === 0 || op === 1) {
      c.frag.push(payload);
      if (fin) { const msg = Buffer.concat(c.frag).toString('utf8'); c.frag = []; try { onMessage(c, JSON.parse(msg)); } catch (e) { /* mensaje inválido */ } }
    }
  }
}
setInterval(() => { for (const c of clients) { if (!c.alive) { c.close(); continue; } c.alive = false; try { c.socket.write(frame(Buffer.alloc(0), 9)); } catch (e) { /* */ } } }, 30000);

function onlineList() {
  const seen = new Map();
  for (const c of clients) seen.set(c.user.id, { ...publicUser(c.user), ...c.presence });
  return [...seen.values()];
}
const broadcast = (obj, except) => { for (const c of clients) if (c !== except) c.send(obj); };
const broadcastPresence = () => broadcast({ t: 'presence', online: onlineList() });
const broadcastUsers = () => broadcast({ t: 'users', users: users.map((u) => publicUser(u)) });
const pushMe = (u) => { for (const c of clients) if (c.user.id === u.id) { c.user = u; c.send({ t: 'me', me: publicUser(u, true) }); } };

/* ---------------- validación de cambios ---------------- */
const MIX_KEYS = ['volDb', 'pan', 'mute', 'solo', 'fx'];
function ownsTrack(u, t) { return can(u, 'allTracks') || (u.tracks || []).includes(t.id) || t.createdBy === u.id; }
function trackChangeAllowed(u, old, next) {
  if (u.role === 'admin') return true;
  if (!old) return can(u, 'createTracks');
  if (!ownsTrack(u, old)) return false;
  if (!next) return can(u, 'createTracks');
  const keys = new Set([...Object.keys(old), ...Object.keys(next)]);
  for (const k of keys) {
    if (k === 'createdBy') continue;
    if (JSON.stringify(old[k]) === JSON.stringify(next[k])) continue;
    if (MIX_KEYS.includes(k)) { if (!can(u, 'mix')) return false; } else if (!can(u, 'arrange')) return false;
  }
  return true;
}
function onMessage(c, msg) {
  const u = c.user, doc = project.doc;
  if (msg.t === 'patch' && msg.ops) {
    const ops = msg.ops, ok = {}, rej = {};
    if (ops.tracks) {
      for (const [id, next] of Object.entries(ops.tracks)) {
        if (!/^[\w-]{2,80}$/.test(id)) continue;
        const old = doc.tracks[id] || null;
        if (trackChangeAllowed(u, old, next)) {
          if (next) { next.id = id; next.createdBy = old?.createdBy || next.createdBy || u.id; doc.tracks[id] = next; if (!doc.order.includes(id)) doc.order.push(id); }
          else { delete doc.tracks[id]; doc.order = doc.order.filter((x) => x !== id); }
          (ok.tracks = ok.tracks || {})[id] = next;
        } else (rej.tracks = rej.tracks || {})[id] = old;
      }
    }
    if (ops.order && Array.isArray(ops.order)) { if (can(u, 'arrange') && can(u, 'allTracks')) { doc.order = ops.order.filter((id) => doc.tracks[id]); for (const id of Object.keys(doc.tracks)) if (!doc.order.includes(id)) doc.order.push(id); ok.order = doc.order; } else rej.order = doc.order; }
    const simple = { master: 'master', buses: 'mix', production: 'production', bpm: 'master', sig: 'master' };
    for (const [k, perm] of Object.entries(simple)) {
      if (!(k in ops)) continue;
      if (can(u, perm)) { doc[k] = ops[k]; ok[k] = ops[k]; } else rej[k] = doc[k];
    }
    if (Object.keys(ok).length) { project.version++; broadcast({ t: 'patch', from: u.id, ops: ok, version: project.version }, c); saveSoon('project.json', () => project); }
    if (Object.keys(rej).length) c.send({ t: 'reject', ops: rej, version: project.version });
    c.send({ t: 'ack', version: project.version });
    return;
  }
  if (msg.t === 'presence') { c.presence = { view: String(msg.view || '').slice(0, 20), track: String(msg.track || '').slice(0, 80) }; broadcastPresence(); return; }
  if (msg.t === 'chat' && typeof msg.text === 'string' && msg.text.trim()) {
    const m = { from: u.id, name: u.name, color: u.color, text: msg.text.slice(0, 2000), at: Date.now() };
    project.chat.push(m); if (project.chat.length > 300) project.chat.shift();
    broadcast({ t: 'chat', msg: m }); saveSoon('project.json', () => project); return;
  }
  if (msg.t === 'transport') { broadcast({ t: 'transport', from: u.id, name: u.name, action: msg.action, beat: +msg.beat || 0, bpm: +msg.bpm || 0 }, c); return; }
  if (msg.t === 'cue' && can(u, 'show')) { broadcast({ t: 'cue', from: u.id, name: u.name, code: String(msg.code).slice(0, 20) }, c); }
}

/* ---------------- servidor ---------------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  return serveStatic(req, res, url);
});
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws' || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return socket.destroy();
  const u = userOf(req, url);
  if (!u) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
  wsAccept(req, socket, u);
});
server.listen(PORT, HOST, () => {
  const nets = require('os').networkInterfaces();
  const ips = Object.values(nets).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
  console.log(`\n  Sonora Studio · servidor de colaboración`);
  console.log(`  Local:      http://localhost:${PORT}`);
  ips.forEach((ip) => console.log(`  En la red:  http://${ip}:${PORT}`));
  console.log(`  Datos en:   ${DATA}`);
  if (!users.length) console.log(`\n  Primera vez: abre la dirección y crea la cuenta de administrador.`);
  console.log('');
});
process.on('SIGINT', () => { save('project.json', project); save('audio-index.json', audioIndex); process.exit(0); });
