#!/usr/bin/env node
'use strict';
/* =========================================================================
 * SOLI — Servidor de colaboración (sin dependencias)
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

const APP_VERSION = '0.15.2';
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
/* ---------------- registro de errores (H-08): data/errors.log, nunca detiene el servidor ---------------- */
function logError(where, e) {
  const line = `${new Date().toISOString()} [${where}] ${(e && (e.stack || e.message)) || e}\n`;
  try { const f = fileOf('errors.log'); if (fs.existsSync(f) && fs.statSync(f).size > 1e6) fs.renameSync(f, f + '.1'); fs.appendFileSync(f, line); } catch (err) { /* disco lleno o sin permiso */ }
  console.error('  Error (' + where + '): ' + ((e && e.message) || e));
}
process.on('uncaughtException', (e) => logError('no capturado', e));
process.on('unhandledRejection', (e) => logError('promesa', e));
const safeDecode = (s) => { try { return decodeURIComponent(s); } catch (e) { return null; } };
function saveSoon(name, getter, ms = 800) { clearTimeout(timers[name]); timers[name] = setTimeout(() => save(name, getter()), ms); }

let users = load('users.json', []);
let sessions = load('sessions.json', {});
let project = load('project.json', { version: 0, doc: { bpm: 100, sig: 4, tracks: {}, order: [], master: null, buses: null, production: null }, chat: [] });
let audioIndex = load('audio-index.json', {});
let settings = load('settings.json', { osc: { enabled: false, port: 9000 } });
let lastCtlState = null;

/* ---------------- separación con IA (opcional) ----------------
 *  Demucs (htdemucs / htdemucs_6s): voz, batería, bajo, guitarra, piano, otros.
 *  audio-separator (UVR) encadenado: voz → voz principal + coros; otros → vientos
 *  (+ cuerdas si se configura un modelo con SONORA_STRINGS_MODEL).
 *  Corre en segundo plano: POST /api/separate inicia el trabajo, GET /api/separate/<id> informa.
 */
const { spawn } = require('child_process');
const os = require('os');
/* La detección corre EN SEGUNDO PLANO, después de abrir: cargar la IA (torch) puede tardar
 * minutos en Windows y antes bloqueaba el arranque (la ventana quedaba negra y no abría). */
/* En Windows los comandos pasan por cmd.exe: se arma UNA línea con cada parte entre comillas.
 * Así funcionan las carpetas con espacios («Tec Eventum», «Plugins Claude Code») y Node no
 * muestra el aviso DEP0190. En Mac/Linux se usa spawn normal, sin shell. */
const WIN = process.platform === 'win32';
const winQuote = (a) => (/^[\w.:\\/=+-]+$/.test(String(a)) ? String(a) : '"' + String(a).replace(/"/g, '\\"') + '"');
function spawnCmd(parts, opts = {}) {
  if (WIN) return spawn(parts.map(winQuote).join(' '), { ...opts, shell: true, windowsHide: true });
  return spawn(parts[0], parts.slice(1), opts);
}
function tryCmd(c) {
  return new Promise((resolve) => {
    let done = false; const fin = (ok) => { if (!done) { done = true; resolve(ok); } };
    try {
      const ch = spawnCmd([...c, '--help'], { stdio: 'ignore' });
      const t = setTimeout(() => { try { ch.kill(); } catch (e) { /* */ } fin(false); }, 120000);
      ch.on('error', () => { clearTimeout(t); fin(false); });
      ch.on('exit', (code) => { clearTimeout(t); fin(code === 0); });
    } catch (e) { fin(false); }
  });
}
async function detectCmd(envVar, candidates) {
  if (process.env[envVar]) return process.env[envVar].split(' ');
  for (const c of candidates) if (await tryCmd(c)) return c;
  return null;
}
let DEMUCS = process.env.SONORA_DEMUCS_CMD ? process.env.SONORA_DEMUCS_CMD.split(' ') : null;
let SEPARATOR = process.env.SONORA_SEPARATOR_CMD ? process.env.SONORA_SEPARATOR_CMD.split(' ') : null;
let aiChecking = true;
async function detectAI() {
  DEMUCS = await detectCmd('SONORA_DEMUCS_CMD', [['demucs'], ['python3', '-m', 'demucs'], ['python', '-m', 'demucs'], ['py', '-m', 'demucs']]);
  SEPARATOR = DEMUCS ? await detectCmd('SONORA_SEPARATOR_CMD', [['audio-separator'], ['python3', '-m', 'audio_separator.utils.cli'], ['python', '-m', 'audio_separator.utils.cli'], ['py', '-m', 'audio_separator.utils.cli']]) : null;
  aiChecking = false;
  console.log(`  Separación IA: ${DEMUCS ? 'Demucs listo (4 y 6 pistas)' + (SEPARATOR ? ' + audio-separator (coros y vientos)' : '') : 'no instalada (opcional: instalar-separacion-ia)'}`);
}
const SEP_MODELS = {
  karaoke: process.env.SONORA_KARAOKE_MODEL || 'UVR_MDXNET_KARA_2.onnx',
  winds: process.env.SONORA_WIND_MODEL || '17_HP-Wind_Inst-UVR.pth',
  strings: process.env.SONORA_STRINGS_MODEL || '',
};
const SEP_MODES = {
  4: { name: '4 pistas', stems: ['vocals', 'drums', 'bass', 'other'] },
  6: { name: '6 pistas', stems: ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'] },
  full: { name: 'Completa', stems: ['vocals', 'backing', 'drums', 'bass', 'guitar', 'piano', 'winds', 'strings', 'other'] },
};
const STEM_LABEL = { vocals: 'Voz principal', backing: 'Coros', drums: 'Batería', bass: 'Bajo', guitar: 'Guitarras', piano: 'Piano y teclados', winds: 'Vientos', strings: 'Cuerdas', other: 'Otros' };
function runTool(cmd, args, onLine) {
  return new Promise((resolve, reject) => {
    const ch = spawnCmd([...cmd, ...args]);
    let err = '';
    const feed = (d) => { const t = String(d); err += t; if (err.length > 8000) err = err.slice(-4000); onLine?.(t); };
    ch.stderr.on('data', feed); ch.stdout.on('data', feed);
    ch.on('error', reject);
    ch.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.split('\n').map((x) => x.trim()).filter(Boolean).slice(-2).join(' ') || 'código ' + code))));
  });
}
function findStem(dir, name) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, f.name);
    if (f.isDirectory()) { const r = findStem(full, name); if (r) return r; }
    else if (f.name.replace(/\.[^.]+$/, '') === name) return full;
  }
  return null;
}
/** audio-separator deja dos archivos «nombre_(Etiqueta)_modelo.wav»: uno es el instrumento buscado y el otro el resto. */
async function splitWith(model, input, outDir, onPct) {
  fs.mkdirSync(outDir, { recursive: true });
  await runTool(SEPARATOR, [input, '--model_filename', model, '--output_dir', outDir, '--output_format', 'WAV'], (t) => { const m = [...t.matchAll(/(\d{1,3})%\|/g)].pop(); if (m) onPct(+m[1] / 100); });
  const files = fs.readdirSync(outDir).filter((f) => /\.wav$/i.test(f)).map((f) => ({ f: path.join(outDir, f), label: (f.match(/_\(([^)]+)\)/) || [])[1] || '' }));
  if (files.length < 2) throw new Error('el modelo ' + model + ' no generó las dos pistas');
  const isRest = (l) => /^(no[ _]|instrumental|other|without|rest)/i.test(l);
  const rest = files.find((x) => isRest(x.label)) || files[1], target = files.find((x) => x !== rest);
  return { target: target.f, rest: rest.f };
}
const jobs = new Map();
let separating = false;
async function runSeparation(job, input, work, name, me) {
  const set = (p, msg) => { job.progress = Math.max(job.progress, Math.min(0.99, p)); if (msg) job.msg = msg; };
  const want = SEP_MODES[job.mode];
  const six = job.mode !== '4' && job.mode !== 4;
  const stages = 1 + (job.mode === 'full' && SEPARATOR ? 2 + (SEP_MODELS.strings ? 1 : 0) : 0);
  let stage = 0;
  const stageP = (x) => (stage + x) / stages;
  set(0.02, six ? 'Separando en 6 pistas (IA)…' : 'Separando en 4 pistas (IA)…');
  const outDir = path.join(work, 'out');
  await runTool(DEMUCS, ['-n', six ? process.env.SONORA_DEMUCS_MODEL_6 || 'htdemucs_6s' : process.env.SONORA_DEMUCS_MODEL || 'htdemucs', '-o', outDir, input], (t) => { const m = [...t.matchAll(/(\d{1,3})%\|/g)].pop(); if (m) set(stageP(+m[1] / 100) * 0.95); });
  const files = {};
  for (const st of six ? ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'] : ['vocals', 'drums', 'bass', 'other']) {
    const f = findStem(outDir, st); if (!f) throw new Error('Demucs no generó la pista ' + st); files[st] = f;
  }
  stage++;
  if (job.mode === 'full' && SEPARATOR) {
    set(stageP(0), 'Separando voz principal y coros…');
    const v = await splitWith(SEP_MODELS.karaoke, files.vocals, path.join(work, 'kara'), (x) => set(stageP(x) * 0.95));
    files.vocals = v.target; files.backing = v.rest; stage++;
    set(stageP(0), 'Separando los vientos…');
    const w = await splitWith(SEP_MODELS.winds, files.other, path.join(work, 'wind'), (x) => set(stageP(x) * 0.95));
    files.winds = w.target; files.other = w.rest; stage++;
    if (SEP_MODELS.strings) {
      set(stageP(0), 'Separando las cuerdas…');
      const s2 = await splitWith(SEP_MODELS.strings, files.other, path.join(work, 'str'), (x) => set(stageP(x) * 0.95));
      files.strings = s2.target; files.other = s2.rest; stage++;
    }
  }
  const stems = {}, names = {};
  for (const st of want.stems) {
    if (!files[st]) continue;
    const id = 'u-sep-' + crypto.randomBytes(6).toString('hex') + '-' + st;
    fs.copyFileSync(files[st], audioPath(id));
    audioIndex[id] = { name: `${name.replace(/\.[^.]+$/, '')} · ${STEM_LABEL[st]}`, cat: 'Stems', type: 'audio/wav', by: me.id, at: Date.now() };
    stems[st] = id; names[st] = STEM_LABEL[st];
  }
  saveSoon('audio-index.json', () => audioIndex, 200);
  const missing = job.mode === 'full' ? ['backing', 'winds'].filter((k) => !stems[k]) : [];
  Object.assign(job, { state: 'done', progress: 1, msg: 'Listo', stems, names, note: missing.length ? 'Para separar coros y vientos instala también audio-separator (ver instalar-separacion-ia).' : SEP_MODELS.strings ? '' : 'Las cuerdas (violines) quedan en «Otros»: no hay un modelo libre fiable para aislarlas.' });
}
setInterval(() => { const now = Date.now(); for (const [id, j] of jobs) if (j.state !== 'running' && now - j.at > 3600e3) jobs.delete(id); }, 600e3).unref();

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
function parseCookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => { const i = c.indexOf('='); return i < 0 ? [] : [c.slice(0, i).trim(), safeDecode(c.slice(i + 1).trim())]; }).filter((x) => x[0] && x[1] != null)); }
/* La sesión va en la cookie HttpOnly «sonora_token». La cabecera Bearer se sigue aceptando (pruebas, clientes antiguos);
 * el token en la URL solo en /ws (H-13). Se usa el primer candidato que corresponda a una sesión válida. */
function tokenCandidates(req, url, allowQuery) {
  const out = [], h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) out.push(h.slice(7));
  const c = parseCookies(req).sonora_token; if (c) out.push(c);
  if (allowQuery) { const q = url?.searchParams.get('token'); if (q) out.push(q); }
  return out;
}
const validSession = (tok) => { const s = tok && Object.prototype.hasOwnProperty.call(sessions, tok) && sessions[tok]; return s && s.exp >= Date.now() ? s : null; };
function tokenOf(req, url, allowQuery = false) { return tokenCandidates(req, url, allowQuery).find(validSession) || null; }
function userOf(req, url, allowQuery = false) {
  const s = validSession(tokenOf(req, url, allowQuery));
  return s ? users.find((u) => u.id === s.uid) || null : null;
}
function newSession(u) {
  const tok = crypto.randomBytes(24).toString('hex');
  sessions[tok] = { uid: u.id, exp: Date.now() + 30 * 864e5 };
  for (const [k, v] of Object.entries(sessions)) if (v.exp < Date.now()) delete sessions[k];
  save('sessions.json', sessions);
  return tok;
}

/* ---------------- intentos de acceso (H-04) ----------------
 *  5 fallos seguidos con el mismo usuario desde la misma IP, o 20 desde la misma IP → espera creciente (30 s … 15 min). */
const attempts = new Map();
const clientIp = (req) => String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
const isLocal = (req) => ['127.0.0.1', '::1'].includes(clientIp(req));
function loginBlocked(ip, who) {
  const now = Date.now();
  for (const k of [ip + '|' + who, ip + '|*']) { const a = attempts.get(k); if (a && a.until > now) return a.until - now; }
  return 0;
}
function loginFailed(ip, who) {
  const now = Date.now();
  for (const [k, max] of [[ip + '|' + who, 5], [ip + '|*', 20]]) {
    const a = attempts.get(k) || { n: 0, strikes: 0, until: 0, at: now };
    if (now - a.at > 15 * 60e3) { a.n = 0; a.strikes = 0; }
    a.n++; a.at = now;
    if (a.n >= max) { a.strikes++; a.n = 0; a.until = now + Math.min(15 * 60e3, 30e3 * 2 ** (a.strikes - 1)); logError('acceso', `bloqueo temporal para ${k.replace(/\|.*/, '')} tras ${max} fallos`); }
    attempts.set(k, a);
  }
  if (attempts.size > 5000) for (const [k, a] of attempts) if (a.until < now && now - a.at > 15 * 60e3) attempts.delete(k);
}
function loginOk(ip, who) { attempts.delete(ip + '|' + who); }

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
async function readJson(req, limit) { const b = await readBody(req, limit); try { return JSON.parse(b.toString('utf8') || '{}'); } catch (e) { return {}; } }
/* Tipos que se guardan y se sirven para /api/audio: solo audio (H-02: nunca HTML ni scripts). */
const ALLOWED_AUDIO = /^(audio\/[a-z0-9.+-]+|application\/octet-stream)$/;
const audioType = (t) => (ALLOWED_AUDIO.test(String(t || '').toLowerCase()) ? t : 'application/octet-stream');
const safeId = (id) => /^[A-Za-z0-9_.@:-]{3,120}$/.test(id);
const audioPath = (id) => path.join(AUDIO, crypto.createHash('sha1').update(id).digest('hex') + '.bin');

function serveStatic(req, res, url) {
  let p = safeDecode(url.pathname);
  if (p == null) return send(res, 400, 'Dirección no válida');
  if (p === '/') p = '/index.html';
  const full = path.normalize(path.join(ROOT, p));
  const hidden = ['server', 'pruebas', path.join('docs', 'evaluacion')].some((d) => full.startsWith(path.join(ROOT, d) + path.sep));
  if (!full.startsWith(ROOT + path.sep) || hidden) return send(res, 404, 'No encontrado');
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'No encontrado');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(full).pipe(res);
  });
}

/* ---------------- copias de seguridad del proyecto ----------------
 *  Cada 10 minutos (si hubo cambios) y antes de crear o restaurar un proyecto.
 *  Se guardan en data/backups y se conservan las últimas 48. */
const BACKUPS = path.join(DATA, 'backups');
fs.mkdirSync(BACKUPS, { recursive: true });
let backupVersion = project.version;
function backupNow(why) {
  const at = new Date(), name = 'project-' + at.toISOString().replace(/[:.]/g, '-') + '.json';
  fs.writeFileSync(path.join(BACKUPS, name), JSON.stringify({ at: at.getTime(), why, version: project.version, doc: project.doc }));
  backupVersion = project.version;
  const all = fs.readdirSync(BACKUPS).filter((f) => f.endsWith('.json')).sort();
  all.slice(0, Math.max(0, all.length - 48)).forEach((f) => { try { fs.unlinkSync(path.join(BACKUPS, f)); } catch (e) { /* */ } });
  return name;
}
setInterval(() => { if (project.version !== backupVersion) { try { backupNow('Copia automática'); } catch (e) { console.warn('copia', e.message); } } }, 10 * 60 * 1000);
function listBackups() {
  return fs.readdirSync(BACKUPS).filter((f) => f.endsWith('.json')).sort().reverse().map((name) => {
    try { const b = JSON.parse(fs.readFileSync(path.join(BACKUPS, name), 'utf8')); const tr = Object.values(b.doc?.tracks || {}); return { name, at: b.at, why: b.why, version: b.version, title: b.doc?.production?.title || 'Proyecto', tracks: tr.length, clips: tr.reduce((n, t) => n + (t.clips || []).length, 0) }; } catch (e) { return null; }
  }).filter(Boolean);
}
function replaceProject(doc, by, why) {
  if (project.doc && (Object.keys(project.doc.tracks || {}).length || project.doc.production)) backupNow('Antes de: ' + why);
  project.doc = { bpm: doc.bpm || 100, sig: doc.sig || 4, tracks: doc.tracks || {}, order: doc.order || [], master: doc.master || null, buses: doc.buses || null, production: doc.production || null, live: doc.live || null, pads: doc.pads || null, sampler: doc.sampler || null, funcion: doc.funcion || null, partitura: doc.partitura || null };
  project.version++; save('project.json', project);
  broadcast({ t: 'reload', name: by.name, why });
}

/* ---------------- asistente (Claude) ---------------- */
const assistant = require('./assistant').create({
  DATA, readJson, send,
  saveFile: (file, obj) => { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(tmp, file); },
});

const freesound = require('./freesound').create({
  DATA, readJson, send, can: (u, k) => can(u, k),
  saveFile: (file, obj) => { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(tmp, file); },
});
const soundai = require('./soundai').create({
  DATA, readJson, send, can: (u, k) => can(u, k),
  saveFile: (file, obj) => { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(tmp, file); },
});

/* ---------------- Fase 0 de Live: inventario del equipo (T7) ----------------
 *  Versiones de Node y Python y qué motor de tono/tempo de calidad (Rubber Band)
 *  está disponible. Corre en segundo plano y se guarda en memoria. */
let labInventory = null, labRunning = null;
function runOut(cmd, args, ms = 20000) {
  return new Promise((resolve) => {
    let out = '', done = false; const fin = (ok) => { if (!done) { done = true; resolve(ok ? out.trim() : null); } };
    try {
      const ch = spawnCmd([cmd, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
      ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { out += d; });
      const t = setTimeout(() => { try { ch.kill(); } catch (e) { /* */ } fin(false); }, ms);
      ch.on('error', () => { clearTimeout(t); fin(false); }); ch.on('exit', (c) => { clearTimeout(t); fin(c === 0); });
    } catch (e) { fin(false); }
  });
}
async function inventory() {
  const inv = { node: process.version, os: `${os.type()} ${os.release()} (${process.platform} ${process.arch})`, cpus: os.cpus().length, ramGB: +(os.totalmem() / 1073741824).toFixed(1), python: null, pythonCmd: null, pedalboard: null, pyrubberband: null, rubberbandCli: null, ffmpeg: null, ffmpegRubberband: false, recommendation: null };
  for (const c of (WIN ? ['python', 'py', 'python3'] : ['python3', 'python'])) { const v = await runOut(c, ['--version']); if (v) { inv.python = v.replace(/^Python\s*/i, ''); inv.pythonCmd = c; break; } }
  if (inv.pythonCmd) {
    inv.pedalboard = await runOut(inv.pythonCmd, ['-c', 'import pedalboard;print(pedalboard.__version__)']);
    inv.pyrubberband = await runOut(inv.pythonCmd, ['-c', 'import pyrubberband;print("ok")']);
  }
  inv.rubberbandCli = (await runOut('rubberband', ['--version']))?.split('\n')[0] || null;
  const ff = await runOut('ffmpeg', ['-hide_banner', '-version']); inv.ffmpeg = ff ? ff.split('\n')[0] : null;
  if (ff) inv.ffmpegRubberband = /rubberband/.test((await runOut('ffmpeg', ['-hide_banner', '-filters'])) || '');
  inv.recommendation = inv.pedalboard ? 'pedalboard (Rubber Band incluido)' : inv.pyrubberband && inv.rubberbandCli ? 'pyrubberband + binario rubberband' : inv.ffmpegRubberband ? 'ffmpeg con filtro rubberband' : 'Ninguno instalado: Soli usa su motor propio en el navegador. Para Rubber Band: pip install pedalboard';
  return inv;
}

/* ---------------- Live: pre-render de tono/tempo con Rubber Band (si está) ---------------- */
const PB_SCRIPT = 'import sys\nfrom pedalboard import time_stretch\nfrom pedalboard.io import AudioFile\ni,o,st,tp=sys.argv[1:5]\nwith AudioFile(i) as f:\n  a=f.read(f.frames); sr=f.samplerate\ny=time_stretch(a, sr, stretch_factor=float(tp), pitch_shift_in_semitones=float(st), high_quality=True)\nwith AudioFile(o, "w", sr, y.shape[0], bit_depth=24) as f:\n  f.write(y)\n';
async function renderEngine() {
  if (!labInventory) { labRunning = labRunning || inventory().then((r) => { labInventory = r; labRunning = null; }); await labRunning; }
  if (labInventory.pedalboard) return { engine: 'pedalboard', label: 'Rubber Band (pedalboard)' };
  if (labInventory.ffmpegRubberband) return { engine: 'ffmpeg', label: 'Rubber Band (ffmpeg)' };
  return { engine: null, label: 'motor del navegador' };
}
async function liveRender(buf, semis, tempo) {
  const eng = await renderEngine(); if (!eng.engine) throw new Error('No hay Rubber Band en esta PC');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sonora-render-')), inp = path.join(work, 'in.wav'), out = path.join(work, 'out.wav');
  try {
    fs.writeFileSync(inp, buf);
    let ok;
    if (eng.engine === 'pedalboard') { const sc = path.join(work, 'r.py'); fs.writeFileSync(sc, PB_SCRIPT); ok = await runOut(labInventory.pythonCmd, [sc, inp, out, String(semis), String(tempo)], 600000); }
    else ok = await runOut('ffmpeg', ['-hide_banner', '-y', '-i', inp, '-af', `rubberband=pitch=${Math.pow(2, semis / 12).toFixed(6)}:tempo=${(+tempo).toFixed(6)}:pitchq=quality:transients=crisp`, '-c:a', 'pcm_s24le', out], 600000);
    if (ok === null || !fs.existsSync(out)) throw new Error('El render falló');
    return fs.readFileSync(out);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

/* ---------------- API ---------------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method, me = userOf(req, url);
  try {
    if (p === '/api/lab/inventory') {
      if (!me) return send(res, 401, { error: 'Inicia sesión' });
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador' });
      if (url.searchParams.get('refresh') && !labRunning) labInventory = null;
      if (!labInventory) { labRunning = labRunning || inventory().then((r) => { labInventory = r; labRunning = null; }); await labRunning; }
      return send(res, 200, labInventory);
    }
    if (p === '/api/status') return send(res, 200, { ok: true, app: APP_VERSION, setupNeeded: users.length === 0, version: project.version, demucs: !!DEMUCS, separator: !!SEPARATOR, aiChecking, sepModes: DEMUCS ? (SEPARATOR ? ['4', '6', 'full'] : ['4', '6']) : [], osc: settings.osc });
    if (p === '/api/setup' && m === 'POST') {
      if (users.length) return send(res, 403, { error: 'Ya hay un administrador' });
      if (!isLocal(req)) return send(res, 403, { error: `Crea la cuenta de administrador desde la PC del servidor: abre http://localhost:${PORT}` });
      const b = await readJson(req); const u = makeUser({ ...b, role: 'admin' }); const tok = newSession(u);
      return send(res, 200, { token: tok, me: publicUser(u, true) }, { 'Set-Cookie': `sonora_token=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    }
    if (p === '/api/login' && m === 'POST') {
      const b = await readJson(req);
      const who = String(b.username || '').toLowerCase().slice(0, 64), ip = clientIp(req);
      const wait = loginBlocked(ip, who);
      if (wait) return send(res, 429, { error: `Demasiados intentos. Espera ${Math.ceil(wait / 1000)} s y vuelve a intentar.` }, { 'Retry-After': String(Math.ceil(wait / 1000)) });
      const u = users.find((x) => x.username.toLowerCase() === who);
      if (!u || !checkPassword(u, String(b.password || ''))) { loginFailed(ip, who); await new Promise((r) => setTimeout(r, 400)); return send(res, 401, { error: 'Usuario o contraseña incorrectos' }); }
      loginOk(ip, who);
      const tok = newSession(u);
      return send(res, 200, { token: tok, me: publicUser(u, true) }, { 'Set-Cookie': `sonora_token=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    }
    if (!me) return send(res, 401, { error: 'Inicia sesión' });
    if (p === '/api/logout' && m === 'POST') { delete sessions[tokenOf(req, url)]; save('sessions.json', sessions); return send(res, 200, { ok: true }, { 'Set-Cookie': 'sonora_token=; Path=/; Max-Age=0' }); }
    // renueva la cookie HttpOnly (también migra a quien llegaba con el token guardado por la 0.15.1 o anteriores)
    if (p === '/api/me') return send(res, 200, { me: publicUser(me, true) }, { 'Set-Cookie': `sonora_token=${tokenOf(req, url)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` });
    if (p === '/api/me/password' && m === 'POST') {
      const b = await readJson(req);
      if (!checkPassword(me, String(b.current || ''))) return send(res, 400, { error: 'La contraseña actual no es correcta' });
      if (!b.password || b.password.length < 6) return send(res, 400, { error: 'Mínimo 6 caracteres' });
      Object.assign(me, hashPassword(b.password)); save('users.json', users);
      const keep = tokenOf(req, url); for (const [k, v] of Object.entries(sessions)) if (v.uid === me.id && k !== keep) delete sessions[k];
      save('sessions.json', sessions); return send(res, 200, { ok: true });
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
    if (await assistant.handle(p, m, req, res, me)) return;
    if (await soundai.handle(p, m, req, res, me)) return;
    if (await freesound.handle(p, m, req, res, me, url)) return;
    if (p === '/api/console' && m === 'GET') return send(res, 200, settings.console || { host: '', port: 10023, model: 'x32' });
    if (p === '/api/console' && m === 'POST') {
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador configura la consola' });
      const b = await readJson(req);
      settings.console = { host: String(b.host || '').trim().slice(0, 64), port: Math.min(65535, Math.max(1, +b.port || 10023)), model: String(b.model || 'x32').slice(0, 20) };
      save('settings.json', settings); return send(res, 200, settings.console);
    }
    if (p === '/api/console/send' && m === 'POST') {
      if (me.role !== 'admin' && !can(me, 'show') && !can(me, 'production')) return send(res, 403, { error: 'Sin permiso para operar la función' });
      const b = await readJson(req);
      try { return send(res, 200, { sent: consoleSend((Array.isArray(b.lines) ? b.lines : String(b.lines || '').split('\n')).slice(0, 64)) }); } catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/live/render-info' && m === 'GET') return send(res, 200, await renderEngine());
    if (p === '/api/live/render' && m === 'POST') {
      const semis = Math.max(-12, Math.min(12, +url.searchParams.get('semis') || 0)), tempo = Math.max(0.5, Math.min(2, +url.searchParams.get('tempo') || 1));
      try { const outBuf = await liveRender(await readBody(req, 700 * 1024 * 1024), semis, tempo); res.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' }); return res.end(outBuf); }
      catch (e) { return send(res, 400, { error: e.message }); }
    }
    if (p === '/api/backups' && m === 'GET') {
      if (me.role !== 'admin' && !can(me, 'production')) return send(res, 403, { error: 'Sin permiso' });
      return send(res, 200, { backups: listBackups() });
    }
    if (p === '/api/backups' && m === 'POST') {
      if (me.role !== 'admin' && !can(me, 'production') && !can(me, 'show')) return send(res, 403, { error: 'Sin permiso' });
      const { why } = await readJson(req);
      return send(res, 200, { ok: true, name: backupNow(String(why || 'Versión guardada').slice(0, 120)) });
    }
    if (p === '/api/backups/restore' && m === 'POST') {
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador restaura copias' });
      const { name } = await readJson(req);
      if (!/^project-[\w-]+\.json$/.test(name || '')) return send(res, 400, { error: 'Copia no válida' });
      let b; try { b = JSON.parse(fs.readFileSync(path.join(BACKUPS, name), 'utf8')); } catch (e) { return send(res, 404, { error: 'No existe esa copia' }); }
      replaceProject(b.doc, me, 'restauró una copia de seguridad');
      return send(res, 200, { ok: true });
    }
    if (p === '/api/project/new' && m === 'POST') {
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador crea proyectos' });
      const { doc } = await readJson(req, 50e6);
      if (!doc || typeof doc !== 'object') return send(res, 400, { error: 'Proyecto no válido' });
      replaceProject(doc, me, 'creó un proyecto nuevo');
      return send(res, 200, { ok: true });
    }
    if (p === '/api/settings' && m === 'GET') return send(res, 200, settings);
    if (p === '/api/settings' && m === 'POST') {
      if (me.role !== 'admin') return send(res, 403, { error: 'Solo el administrador cambia estos ajustes' });
      const b = await readJson(req);
      if (b.osc) {
        const allow = (Array.isArray(b.osc.allow) ? b.osc.allow : String(b.osc.allow || '').split(/[\s,;]+/)).map((x) => String(x).trim()).filter((x) => /^[0-9a-f:.]{2,45}$/i.test(x)).slice(0, 32);
        settings.osc = { enabled: !!b.osc.enabled, port: Math.min(65535, Math.max(1024, +b.osc.port || 9000)), allow };
        startOsc();
      }
      save('settings.json', settings); return send(res, 200, settings);
    }
    if (p === '/api/separate' && m === 'POST') {
      if (!DEMUCS) return send(res, 400, { error: aiChecking ? 'Soli todavía está revisando si la IA está instalada; espera unos segundos e intenta de nuevo' : 'La separación con IA no está instalada en el servidor (ver instalar-separacion-ia)' });
      if (!can(me, 'upload')) return send(res, 403, { error: 'Sin permiso para subir audio' });
      if (separating) return send(res, 409, { error: 'Ya hay una separación en curso; espera a que termine' });
      const mode = SEP_MODES[url.searchParams.get('mode')] ? url.searchParams.get('mode') : '4';
      const name = (url.searchParams.get('name') || 'cancion').replace(/[^\w.\- ]+/g, '_').slice(0, 80) || 'cancion';
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sonora-sep-'));
      const input = path.join(work, name.replace(/\.[^.]+$/, '') + '.wav');
      try { fs.writeFileSync(input, await readBody(req, 600 * 1024 * 1024)); } catch (e) { fs.rmSync(work, { recursive: true, force: true }); throw e; }
      const id = crypto.randomBytes(8).toString('hex');
      const job = { id, mode, state: 'running', progress: 0, msg: 'Preparando…', at: Date.now(), by: me.id };
      jobs.set(id, job); separating = true;
      runSeparation(job, input, work, name, me)
        .catch((e) => Object.assign(job, { state: 'error', error: 'La IA falló: ' + e.message }))
        .finally(() => { separating = false; job.at = Date.now(); fs.rmSync(work, { recursive: true, force: true }); });
      return send(res, 202, { job: id });
    }
    const sj = p.match(/^\/api\/separate\/([a-f0-9]+)$/);
    if (sj && m === 'GET') { const j = jobs.get(sj[1]); if (!j) return send(res, 404, { error: 'Trabajo no encontrado' }); const { by, ...pub } = j; void by; return send(res, 200, pub); }
    if (p === '/api/project' && m === 'GET') return send(res, 200, { version: project.version, doc: project.doc, chat: project.chat.slice(-60) });
    const am = p.match(/^\/api\/audio\/(.+)$/);
    if (am) {
      const id = safeDecode(am[1]); if (!id || !safeId(id)) return send(res, 400, { error: 'id no válido' });
      if (m === 'GET') {
        const f = audioPath(id); if (!fs.existsSync(f)) return send(res, 404, { error: 'No existe' });
        const meta = audioIndex[id] || {};
        res.writeHead(200, { 'Content-Type': audioType(meta.type), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'attachment', 'X-Soli-Name': encodeURIComponent(meta.name || id), 'X-Soli-Cat': encodeURIComponent(meta.cat || 'Equipo'), 'Cache-Control': 'private, max-age=31536000, immutable' });
        return fs.createReadStream(f).pipe(res);
      }
      if (m === 'PUT') {
        if (!can(me, 'upload')) return send(res, 403, { error: 'Sin permiso para subir audio' });
        if (audioIndex[id]) return send(res, 200, { ok: true, exists: true });
        const ct = String(req.headers['content-type'] || 'audio/wav').split(';')[0].trim().toLowerCase();
        if (!ALLOWED_AUDIO.test(ct)) return send(res, 415, { error: 'Solo se aceptan archivos de audio' });
        const body = await readBody(req, 400 * 1024 * 1024);
        fs.writeFileSync(audioPath(id), body);
        audioIndex[id] = { name: url.searchParams.get('name') || id, cat: url.searchParams.get('cat') || 'Equipo', type: ct, by: me.id, at: Date.now(), size: body.length };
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
  if (lastCtlState) c.send({ t: 'ctlstate', state: lastCtlState });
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

/* ---------------- validación de cambios ----------------
 *  H-03: cada clave sincronizada tiene una forma mínima. Lo que no la cumple se rechaza («reject»)
 *  y no llega a los demás equipos: un dato dañado no puede romper Live ni Función en la función. */
const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const SHAPES = { master: 'obj', buses: 'obj', production: 'obj', live: 'obj', pads: 'obj', sampler: 'obj', funcion: 'obj', partitura: 'obj', bpm: 'bpm', sig: 'sig' };
function validValue(k, v) {
  const sh = SHAPES[k];
  if (sh === 'obj') return v === null || isPlainObj(v);
  if (sh === 'bpm') return typeof v === 'number' && Number.isFinite(v) && v >= 20 && v <= 999;
  if (sh === 'sig') return Number.isInteger(v) && v >= 1 && v <= 32;
  return false;
}
const validTrack = (t) => t === null || (isPlainObj(t) && (t.clips === undefined || Array.isArray(t.clips)) && (t.name === undefined || typeof t.name === 'string'));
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
        if (validTrack(next) && trackChangeAllowed(u, old, next)) {
          if (next) { next.id = id; next.createdBy = old?.createdBy || next.createdBy || u.id; doc.tracks[id] = next; if (!doc.order.includes(id)) doc.order.push(id); }
          else { delete doc.tracks[id]; doc.order = doc.order.filter((x) => x !== id); }
          (ok.tracks = ok.tracks || {})[id] = next;
        } else (rej.tracks = rej.tracks || {})[id] = old;
      }
    }
    if (ops.order && Array.isArray(ops.order)) { if (can(u, 'arrange') && can(u, 'allTracks')) { doc.order = ops.order.filter((id) => doc.tracks[id]); for (const id of Object.keys(doc.tracks)) if (!doc.order.includes(id)) doc.order.push(id); ok.order = doc.order; } else rej.order = doc.order; }
    const simple = { master: 'master', buses: 'mix', production: 'production', bpm: 'master', sig: 'master', live: 'show', pads: 'show', sampler: 'arrange', funcion: 'show', partitura: 'arrange' };
    for (const [k, perm] of Object.entries(simple)) {
      if (!(k in ops)) continue;
      if (can(u, perm) && validValue(k, ops[k])) { doc[k] = ops[k]; ok[k] = ops[k]; } else rej[k] = doc[k];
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
  if (msg.t === 'control') { if (can(u, 'show')) broadcast({ t: 'control', from: u.name, pad: msg.pad, release: !!msg.release, action: msg.action, arg: msg.arg, control: msg.control, value: msg.value }, c); return; }
  if (msg.t === 'ctlstate' && can(u, 'show')) { lastCtlState = msg.state; broadcast({ t: 'ctlstate', state: msg.state }, c); return; }
  if (msg.t === 'cue' && can(u, 'show')) { broadcast({ t: 'cue', from: u.id, name: u.name, code: String(msg.code).slice(0, 20) }, c); }
}

/* ---------------- servidor ---------------- */
const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return api(req, res, url).catch((e) => { logError('api', e); if (!res.headersSent) send(res, 500, { error: 'Error interno' }); });
    return serveStatic(req, res, url);
  } catch (e) { logError('petición', e); if (!res.headersSent) send(res, 400, 'Petición no válida'); }
});
/** El WebSocket solo se acepta desde la propia página (mismo host) o sin Origin (herramientas). */
function originOk(req) {
  const o = req.headers.origin; if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}
server.on('upgrade', (req, socket) => {
  try {
    socket.on('error', () => {});
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws' || (req.headers.upgrade || '').toLowerCase() !== 'websocket') return socket.destroy();
    if (!originOk(req)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
    const u = userOf(req, url, true);
    if (!u) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
    wsAccept(req, socket, u);
  } catch (e) { logError('websocket', e); try { socket.destroy(); } catch (err) { /* */ } }
});
/* ---------------- puente OSC (UDP) ---------------- */
const dgram = require('dgram');
let oscSock = null; const oscRefused = new Set();
function oscString(buf, off) { let end = off; while (end < buf.length && buf[end] !== 0) end++; return [buf.toString('utf8', off, end), (end + 4) & ~3]; }
function parseOsc(buf, out = []) {
  let [addr, off] = oscString(buf, 0);
  if (addr === '#bundle') { off = 16; while (off + 4 <= buf.length) { const n = buf.readInt32BE(off); off += 4; parseOsc(buf.subarray(off, off + n), out); off += n; } return out; }
  let tags = ''; if (off < buf.length && buf[off] === 44) { [tags, off] = oscString(buf, off); tags = tags.slice(1); }
  const args = [];
  for (const t of tags) {
    if (t === 'i') { args.push(buf.readInt32BE(off)); off += 4; } else if (t === 'f') { args.push(buf.readFloatBE(off)); off += 4; }
    else if (t === 's') { let v; [v, off] = oscString(buf, off); args.push(v); } else if (t === 'T') args.push(1); else if (t === 'F') args.push(0);
    else if (t === 'd') { args.push(buf.readDoubleBE(off)); off += 8; } else if (t === 'h') { off += 8; args.push(0); }
  }
  out.push({ addr, args });
  return out;
}
const OSC_MAP = { '/sonora/go': 'cue-go', '/sonora/fade': 'cue-fade', '/sonora/panic': 'cue-panic', '/sonora/live/play': 'live-toggle', '/sonora/live/next': 'live-next-section', '/sonora/live/prev': 'live-prev-section', '/sonora/live/repeat': 'live-repeat', '/sonora/live/song/next': 'live-next-song', '/sonora/live/song/prev': 'live-prev-song', '/sonora/tap': 'tap' };
function oscToControl({ addr, args }) {
  const v = args.length ? +args[0] : 1, a = addr.toLowerCase();
  let m;
  if ((m = a.match(/^\/sonora\/pad\/(\d+)$/))) return { pad: +m[1] - 1, value: v > 0 ? Math.min(1, v) : 0, release: v <= 0 };
  if ((m = a.match(/^\/sonora\/fader\/(.+)$/))) return { control: addr.slice('/sonora/fader/'.length), value: Math.max(0, Math.min(1, v)) };
  if (v <= 0) return null; // los botones de TouchOSC envían 0 al soltar
  if ((m = a.match(/^\/sonora\/section\/(\d+)$/))) return { action: 'live-section', arg: +m[1] - 1 };
  if ((m = a.match(/^\/sonora\/cue\/(.+)$/))) return { action: 'cue-fire', arg: addr.split('/').pop().toUpperCase() };
  if ((m = a.match(/^\/sonora\/action\/([\w:-]+)$/))) return { action: addr.split('/').pop(), arg: typeof args[0] === 'string' ? args[0] : args[1] };
  if (OSC_MAP[a]) return { action: OSC_MAP[a] };
  return null;
}
function startOsc() {
  if (oscSock) { try { oscSock.close(); } catch (e) { /* */ } oscSock = null; }
  if (!settings.osc?.enabled) return;
  oscSock = dgram.createSocket('udp4');
  oscSock.on('message', (buf, rinfo) => {
    const from = String(rinfo?.address || '').replace(/^::ffff:/, ''), allow = settings.osc.allow || [];
    if (allow.length && !allow.includes(from)) { if (!oscRefused.has(from)) { oscRefused.add(from); logError('osc', `mensaje ignorado de ${from} (no está en la lista de IP permitidas)`); } return; }
    try { for (const msg of parseOsc(buf)) { const ctl = oscToControl(msg); if (ctl) broadcast({ t: 'control', from: 'OSC', ...ctl }); } } catch (e) { /* paquete inválido */ } });
  oscSock.on('error', (e) => { console.log('  OSC: ' + e.message); });
  oscSock.bind(settings.osc.port, () => console.log(`  OSC:        escuchando en UDP ${settings.osc.port}`));
}
startOsc();

/* ---------------- Envío OSC a la consola (Control Send compartido por Función y Live) ----------------
 *  Una línea por mensaje: «/ch/01/mix/on 0» o con tipos explícitos «/ch/01/mix/fader ,f 0.75».
 *  Los números enteros van como i, los decimales como f y el resto como texto. */
const oscPad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
function encodeOsc(addr, args, tags) {
  const parts = [oscPad(Buffer.from(addr))];
  const ts = tags || args.map((a) => (typeof a === 'number' ? (Number.isInteger(a) ? 'i' : 'f') : 's')).join('');
  parts.push(oscPad(Buffer.from(',' + ts)));
  args.forEach((a, i) => { const t = ts[i]; if (t === 'i') { const b = Buffer.alloc(4); b.writeInt32BE(Math.round(+a)); parts.push(b); } else if (t === 'f') { const b = Buffer.alloc(4); b.writeFloatBE(+a); parts.push(b); } else parts.push(oscPad(Buffer.from(String(a)))); });
  return Buffer.concat(parts);
}
function parseOscLine(line) {
  const tok = line.trim().match(/"[^"]*"|\S+/g) || [];
  const addr = tok.shift(); if (!addr || addr[0] !== '/') return null;
  let tags = null; if (tok[0] && tok[0][0] === ',') tags = tok.shift().slice(1);
  const args = tok.map((t, i) => { if (t[0] === '"') return t.slice(1, -1); const ty = tags?.[i]; if (ty === 's') return t; if (ty === 'i' || ty === 'f' || /^-?\d+(\.\d+)?$/.test(t)) return ty === 'i' ? parseInt(t, 10) : ty === 'f' ? parseFloat(t) : (t.includes('.') ? parseFloat(t) : parseInt(t, 10)); return t; });
  if (tags && tags.length !== args.length) tags = null;
  // con tipos implícitos, un decimal entero («0.0») debe seguir siendo float
  if (!tags) tags = tok.map((t, i) => (typeof args[i] === 'number' ? (t.includes('.') ? 'f' : 'i') : 's')).join('');
  return { addr, args, tags };
}
let sendSock = null;
function consoleSend(lines) {
  const c = settings.console || {}; if (!c.host) throw new Error('Falta la IP de la consola');
  if (!sendSock) { sendSock = dgram.createSocket('udp4'); sendSock.on('error', () => {}); }
  const msgs = lines.map(parseOscLine).filter(Boolean);
  msgs.forEach((m) => sendSock.send(encodeOsc(m.addr, m.args, m.tags), +c.port || 10023, c.host));
  return msgs.length;
}
module.exports = { parseOsc, oscToControl, encodeOsc, parseOscLine };

/* --open: abre el navegador (lo usan los lanzadores de doble clic) */
const OPEN = process.argv.includes('--open');
function openBrowser(u) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', u]] : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]];
  try { const c = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsVerbatimArguments: true }); c.on('error', () => console.log('  Abre en el navegador: ' + u)); c.unref(); } catch (e) { console.log('  Abre en el navegador: ' + u); }
}
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    // ¿quién ocupa el puerto? Si es una versión ANTERIOR de Soli (otra carpeta), avisar en vez de abrirla
    http.get({ host: '127.0.0.1', port: PORT, path: '/api/status', timeout: 2500 }, (r) => {
      let b = ''; r.on('data', (d) => { b += d; });
      r.on('end', () => {
        let st = null; try { st = JSON.parse(b); } catch (err) { /* no es Soli */ }
        if (st && st.app === APP_VERSION) {
          console.log(`\n  Soli ya está abierto en este equipo (puerto ${PORT}).`);
          if (OPEN) { openBrowser(`http://localhost:${PORT}`); console.log('  Abriendo la ventana del navegador…'); }
          return setTimeout(() => process.exit(0), 1500);
        }
        console.log(st ? `\n  Hay OTRA versión de Soli abierta (${st.app || 'anterior'}) en el puerto ${PORT}.` : `\n  Otro programa está usando el puerto ${PORT}.`);
        console.log(st ? '  Cierra su ventana negra (o reinicia la PC) y vuelve a abrir «ABRIR SOLI».' : '  Ciérralo o reinicia la PC y vuelve a abrir «ABRIR SOLI».');
        process.exit(1);
      });
    }).on('error', () => { console.log(`\n  El puerto ${PORT} está ocupado. Reinicia la PC y vuelve a abrir «ABRIR SOLI».`); process.exit(1); });
    return;
  }
  throw e;
});
server.listen(PORT, HOST, () => {
  if (OPEN) openBrowser(`http://localhost:${PORT}`);
  setTimeout(() => detectAI().catch(() => { aiChecking = false; }), 300);
  const nets = require('os').networkInterfaces();
  const ips = Object.values(nets).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
  console.log(`\n  Soli ${APP_VERSION} · servidor de colaboración`);
  console.log(`  Local:      http://localhost:${PORT}`);
  ips.forEach((ip) => console.log(`  En la red:  http://${ip}:${PORT}`));
  console.log(`  Datos en:   ${DATA}`);
  console.log(`  Celular:    http://<IP de la red>:${PORT}/remote.html`);
  console.log('  Separación IA: revisando en segundo plano…');
  const as = assistant.status();
  console.log(`  Asistente:  ${!as.sdk ? 'falta instalar (ABRIR SOLI lo instala con internet)' : as.configured ? 'listo' : 'instalado; falta la clave (el administrador la pega en ✦ Asistente)'}`);
  console.log(`  Sonido real: ${freesound.status().configured ? 'Freesound listo' : 'sin clave (opcional: el administrador la pega en Diseño → Sonido real)'}`);
  console.log(`  Sonido IA:  ${soundai.status().configured ? 'ElevenLabs listo' : 'sin clave (opcional: el administrador la pega en Diseño → Sonido con IA)'}`);
  if (!users.length) console.log(`\n  Primera vez: abre la dirección y crea la cuenta de administrador.`);
  console.log('');
});
process.on('SIGINT', () => { save('project.json', project); save('audio-index.json', audioIndex); process.exit(0); });
