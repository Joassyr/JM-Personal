// Etapa 2 (0.15.2): el servidor no se cae, audio sin XSS, sesión solo en cookie, parches validados,
// límite de intentos, primera cuenta solo local, OSC con IP permitidas, Origin en /ws, registro de errores y aviso de contexto inseguro.
// Uso: node test27.js http://localhost:PUERTO/ [http://IP-NO-LOCAL:PUERTO/]
const { chromium } = require('playwright');
const http = require('http'), net = require('net'), crypto = require('crypto'), dgram = require('dgram');
const [BASE, IPBASE] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
const req = (method, p, { body, headers = {}, base = BASE } = {}) => new Promise((res) => { const r = http.request(new URL(p, base), { method, headers }, (s) => { let d = ''; s.on('data', (c) => d += c); s.on('end', () => res({ status: s.statusCode, headers: s.headers, body: d })); }); r.on('error', (e) => res({ status: 0, err: e.message })); if (body) r.write(body); r.end(); });
const rawWs = (headers) => new Promise((res) => { const s = net.connect(new URL(BASE).port, '127.0.0.1', () => s.write(`GET /ws HTTP/1.1\r\nHost: localhost:${new URL(BASE).port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n${headers}\r\n`)); s.once('data', (d) => { res(String(d).split('\r\n')[0]); s.destroy(); }); s.on('error', (e) => res('error ' + e.message)); setTimeout(() => res('timeout'), 3000); });
const alive = async () => (await req('GET', '/api/status')).status === 200;
(async () => {
  console.log('— T2-05 · Primera cuenta solo desde la PC del servidor');
  if (IPBASE) { const r = await req('POST', '/api/setup', { base: IPBASE, body: JSON.stringify({ username: 'intruso', password: 'intruso123' }) }); ok('crear el administrador desde otra IP → 403', r.status === 403, r.status); }
  const setup = await req('POST', '/api/setup', { body: JSON.stringify({ username: 'admin', password: 'secreto123', name: 'Admin' }) });
  ok('crear el administrador desde localhost → 200', setup.status === 200, setup.status);
  const cookieOf = (r) => (r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).find((c) => c.startsWith('sonora_token='));
  const adminCookie = cookieOf(setup), adminTok = adminCookie?.split('=')[1];
  ok('la sesión llega en una cookie HttpOnly', /HttpOnly/.test((setup.headers['set-cookie'] || []).join()), setup.headers['set-cookie']);

  console.log('— T2-01 · El servidor no se cae');
  for (const [name, p, h] of [['ruta mal codificada', '/%E0%A4%A', {}], ['cookie mal codificada', '/api/status', { Cookie: 'sonora_token=%E0%A4%A' }], ['id de audio mal codificado', '/api/audio/%E0%A4%A', { Cookie: adminCookie }]]) {
    const r = await req('GET', p, { headers: h }); ok(`${name}: responde (${r.status}) y el servidor sigue vivo`, r.status >= 200 && r.status < 500 && await alive(), r.status);
  }
  const w = await rawWs('Cookie: sonora_token=%E0%A4%A\r\n'); ok('WebSocket con cookie mal codificada: 401 y el servidor sigue vivo', /401/.test(w) && await alive(), w);

  console.log('— T2-02 · Audio sin XSS');
  await req('POST', '/api/users', { headers: { Cookie: adminCookie }, body: JSON.stringify({ name: 'Músico', username: 'musico1', password: 'musico123', role: 'musico' }) });
  const ml = await req('POST', '/api/login', { body: JSON.stringify({ username: 'musico1', password: 'musico123' }) }); const mCookie = cookieOf(ml);
  const bad = await req('PUT', '/api/audio/t27-html', { headers: { Cookie: mCookie, 'Content-Type': 'text/html' }, body: '<script>document.title="XSS"</script>' });
  ok('subir un «audio» text/html → 415', bad.status === 415, bad.status);
  const good = await req('PUT', '/api/audio/t27-ok?name=x', { headers: { Cookie: mCookie, 'Content-Type': 'audio/wav' }, body: 'RIFF' });
  const got = await req('GET', '/api/audio/t27-ok', { headers: { Cookie: adminCookie } });
  ok('el audio se sirve con nosniff, sandbox y como adjunto', good.status === 200 && got.headers['x-content-type-options'] === 'nosniff' && /sandbox/.test(got.headers['content-security-policy']) && /attachment/.test(got.headers['content-disposition']) && /^audio\//.test(got.headers['content-type']), { t: got.headers['content-type'] });

  console.log('— T2-03 · Token fuera del almacenamiento del navegador');
  ok('el token en la URL ya no sirve fuera de /ws', (await req('GET', '/api/project?token=' + adminTok)).status === 401);
  ok('la cookie sí sirve', (await req('GET', '/api/project', { headers: { Cookie: adminCookie } })).status === 200);
  ok('/ws con Origin ajeno → 403', /403/.test(await rawWs(`Cookie: ${adminCookie}\r\nOrigin: http://evil.example\r\n`)));
  ok('/ws con el Origin propio → 101', /101/.test(await rawWs(`Cookie: ${adminCookie}\r\nOrigin: ${BASE.replace(/\/$/, '')}\r\n`)));
  ok('inventario del servidor sin sesión → 401', (await req('GET', '/api/lab/inventory')).status === 401);
  ok('carpetas de pruebas y del paquete de evaluación no se sirven', (await req('GET', '/pruebas/suite.sh')).status === 404 && (await req('GET', '/docs/evaluacion/SOLI_ESPECIFICACION.md')).status === 404);

  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // migración: un token guardado por la 0.15.1 se usa una vez y se borra
  await p.goto(BASE); await p.evaluate((t) => localStorage.setItem('sonora_token', t), adminTok); await ctx.clearCookies();
  await p.reload(); await p.waitForFunction(() => document.querySelector('#btn-start')?.offsetParent && !document.querySelector('#btn-start').disabled || !document.querySelector('#splash'), null, { timeout: 60000 });
  const mig = await p.evaluate(() => ({ stored: localStorage.getItem('sonora_token'), auth: !document.querySelector('#auth-form') }));
  ok('migración: entra con el token antiguo y lo borra del navegador', mig.stored === null && mig.auth, mig);
  if (await p.$('#splash')) { await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(800);
  const st = await p.evaluate(() => ({ ls: Object.keys(localStorage).filter((k) => /token/i.test(k)), tok: SonoraCollab.token(), online: SonoraCollab.online(), cookieVisible: /sonora_token/.test(document.cookie) }));
  ok('sin token en localStorage ni en JS; la cookie no es legible por scripts; conectado', !st.ls.length && !st.tok && st.online && !st.cookieVisible, st);
  // tras recargar, la sesión sigue (cookie)
  await p.reload(); await p.waitForFunction(() => !document.querySelector('#auth-form') && (document.querySelector('#btn-start')?.offsetParent || !document.querySelector('#splash')), null, { timeout: 60000 });
  ok('al recargar, la sesión se recuerda sin pedir contraseña', !(await p.$('#auth-form')));
  if (await p.$('#splash')) { await p.waitForFunction(() => !document.querySelector('#btn-start').disabled, null, { timeout: 60000 }); await p.click('#btn-start'); await p.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  await p.waitForTimeout(1000);

  console.log('— T2-04 · Parches con forma inválida');
  await p.evaluate(() => new Promise((r) => { SonoraCollab.send({ t: 'patch', ops: { funcion: 'basura', live: 42, bpm: 'rápido', tracks: { 'tr-bad': 7 } } }); setTimeout(r, 700); }));
  const doc = JSON.parse((await req('GET', '/api/project', { headers: { Cookie: adminCookie } })).body).doc;
  ok('el servidor rechaza valores con forma inválida', typeof doc.funcion !== 'string' && typeof doc.live !== 'number' && typeof doc.bpm === 'number' && !doc.tracks['tr-bad'], { funcion: typeof doc.funcion, live: typeof doc.live, bpm: doc.bpm });
  const q = await ctx.newPage(); const qerr = []; q.on('pageerror', (e) => qerr.push(e.message));
  await q.goto(BASE); await q.waitForFunction(() => !document.querySelector('#splash') || (document.querySelector('#btn-start')?.offsetParent && !document.querySelector('#btn-start').disabled), null, { timeout: 60000 });
  if (await q.$('#splash')) { await q.click('#btn-start'); await q.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  // un proyecto dañado que ya estuviera guardado: el cliente lo ignora con aviso y Live/Función abren
  const cl = await q.evaluate(() => { const d = SonoraCollab.cleanDoc({ live: 5, funcion: { cues: [] }, bpm: 'x', tracks: { a: 3, b: { name: 'ok', clips: [] } } }, 'prueba'); return { keys: Object.keys(d).sort(), tracks: Object.keys(d.tracks), toast: [...document.querySelectorAll('.toast, #toast, .toasts > *')].map((t) => t.textContent).join(' | ') }; });
  ok('el cliente descarta lo dañado de un proyecto, conserva lo válido y lo avisa', cl.keys.join() === 'funcion,tracks' && cl.tracks.join() === 'b' && /datos dañados/.test(cl.toast), cl);
  for (const v of ['show', 'live']) { await q.click(`#views button[data-view=${v}]`); await q.waitForTimeout(500); }
  ok('otro equipo abre Live y Función sin errores', qerr.length === 0, qerr.slice(0, 3));
  await q.close();

  console.log('— Borrar una pista desde otro equipo');
  const q2 = await ctx.newPage(); const q2err = []; q2.on('pageerror', (e) => q2err.push(e.message));
  await q2.goto(BASE); await q2.waitForFunction(() => !document.querySelector('#splash') || (document.querySelector('#btn-start')?.offsetParent && !document.querySelector('#btn-start').disabled), null, { timeout: 60000 });
  if (await q2.$('#splash')) { await q2.click('#btn-start'); await q2.waitForSelector('#splash', { state: 'detached', timeout: 60000 }); }
  const tid = await p.evaluate(() => { const t = Sonora.createTrack('Para borrar'); Sonora.renderAll(); return t.id; });
  await q2.waitForFunction((id) => !!Sonora.getTrack(id), tid, { timeout: 10000 });
  await p.evaluate((id) => { Sonora.S.tracks = Sonora.S.tracks.filter((t) => t.id !== id); Sonora.renderAll(); }, tid);
  await q2.waitForFunction((id) => !Sonora.getTrack(id), tid, { timeout: 10000 }).catch(() => {});
  ok('la pista borrada en un equipo desaparece en el otro, sin errores', !(await q2.evaluate((id) => !!Sonora.getTrack(id), tid)) && q2err.length === 0, q2err.slice(0, 2));
  await q2.close();

  console.log('— T2-05 · Límite de intentos');
  const tries = []; for (let i = 0; i < 7; i++) tries.push((await req('POST', '/api/login', { body: JSON.stringify({ username: 'musico1', password: 'mala' + i }) })).status);
  ok('tras 5 fallos seguidos: 429 con espera', tries.slice(0, 5).every((s) => s === 401) && tries[5] === 429 && tries[6] === 429, tries);
  const blocked = await req('POST', '/api/login', { body: JSON.stringify({ username: 'musico1', password: 'musico123' }) });
  ok('mientras dura la espera, ni la contraseña correcta entra (y lo dice)', blocked.status === 429 && /Espera \d+ s/.test(blocked.body), blocked.body);
  const other = await req('POST', '/api/login', { body: JSON.stringify({ username: 'admin', password: 'secreto123' }) });
  ok('otro usuario de la misma IP no queda bloqueado', other.status === 200, other.status);

  console.log('— T2-06 · OSC solo desde IP permitidas');
  const port = 9000 + Math.floor(Math.random() * 500);
  await req('POST', '/api/settings', { headers: { Cookie: adminCookie }, body: JSON.stringify({ osc: { enabled: true, port, allow: '10.9.9.9' } }) });
  const sset = JSON.parse((await req('GET', '/api/settings', { headers: { Cookie: adminCookie } })).body);
  ok('la lista de IP permitidas se guarda', sset.osc.allow.join() === '10.9.9.9', sset.osc);
  await p.evaluate(() => { window.__ctl = []; const o = SonoraRemote.execute; SonoraRemote.execute = (m) => { window.__ctl.push(m); }; window.__restore = () => { SonoraRemote.execute = o; }; });
  const oscMsg = (addr) => { const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]); return Buffer.concat([pad(Buffer.from(addr)), pad(Buffer.from(','))]); };
  const u = dgram.createSocket('udp4'); await new Promise((r) => u.send(oscMsg('/sonora/go'), port, '127.0.0.1', r)); await p.waitForTimeout(500);
  ok('un GO por OSC desde una IP no permitida se ignora', (await p.evaluate(() => window.__ctl.length)) === 0);
  await req('POST', '/api/settings', { headers: { Cookie: adminCookie }, body: JSON.stringify({ osc: { enabled: true, port, allow: '127.0.0.1' } }) });
  await new Promise((r) => setTimeout(r, 300)); await new Promise((r) => u.send(oscMsg('/sonora/go'), port, '127.0.0.1', r)); await p.waitForTimeout(500);
  ok('desde una IP permitida sí llega', (await p.evaluate(() => window.__ctl.filter((m) => m.action === 'cue-go').length)) === 1);
  u.close(); await req('POST', '/api/settings', { headers: { Cookie: adminCookie }, body: JSON.stringify({ osc: { enabled: false, port: 9000 } }) }); await p.evaluate(() => window.__restore());

  console.log('— T2-08 · Registro de errores');
  await p.evaluate(() => { setTimeout(() => { throw new Error('error de prueba T2-08'); }, 0); Promise.reject(new Error('promesa de prueba T2-08')); });
  await p.waitForTimeout(300);
  const rep = await p.evaluate(() => SonoraLog.report());
  ok('el informe incluye versión, navegador y los errores de prueba (sin token)', /Informe de Soli 0\.15\.2/.test(rep) && /error de prueba T2-08/.test(rep) && /promesa de prueba T2-08/.test(rep) && !rep.includes(adminTok), rep.split('\n').slice(0, 2));
  const ab = await p.evaluate(() => { SonoraLayout.openAbout(); const b = [...document.querySelectorAll('.modal .btn')].find((x) => /informe/i.test(x.textContent)); document.querySelector('.modal')?.remove(); return !!b; });
  ok('«Acerca de» tiene «Copiar informe de errores»', ab);
  // splash con un error de arranque
  const ctx2 = await b.newContext(); const s2 = await ctx2.newPage(); await s2.addInitScript(() => { window.addEventListener('DOMContentLoaded', () => setTimeout(() => { throw new Error('fallo simulado al abrir'); }, 0)); });
  await s2.goto(BASE); await s2.waitForTimeout(1500);
  ok('un error al abrir se ve en la pantalla de inicio con «Copiar informe»', await s2.evaluate(() => /error/.test(document.querySelector('.splash-errors')?.textContent || '') && !!document.querySelector('.splash-errors button')));
  await ctx2.close();

  console.log('— T2-07 · Aviso de contexto inseguro');
  if (IPBASE) {
    const r = await ctx.newPage(); await r.goto(IPBASE); await r.waitForTimeout(1500);
    const bar = await r.evaluate(() => ({ secure: isSecureContext, text: document.querySelector('.insecure-bar')?.textContent || '' }));
    ok('por http://IP aparece el aviso con qué se desactiva y cómo abrir por localhost', !bar.secure && /micrófono/.test(bar.text) && /localhost/.test(bar.text), bar);
    await r.close();
  }
  ok('por localhost no hay aviso', !(await p.$('.insecure-bar')));

  console.log('— H-22 · Cambiar la contraseña cierra las otras sesiones');
  const s1 = cookieOf(await req('POST', '/api/login', { body: JSON.stringify({ username: 'admin', password: 'secreto123' }) }));
  const s2c = cookieOf(await req('POST', '/api/login', { body: JSON.stringify({ username: 'admin', password: 'secreto123' }) }));
  await req('POST', '/api/me/password', { headers: { Cookie: s1 }, body: JSON.stringify({ current: 'secreto123', password: 'secreto123' }) });
  ok('la sesión que cambió sigue; la otra se cierra', (await req('GET', '/api/me', { headers: { Cookie: s1 } })).status === 200 && (await req('GET', '/api/me', { headers: { Cookie: s2c } })).status === 401);

  ok('sin errores de página', errs.filter((e) => !/T2-08/.test(e)).length === 0, errs);
  console.log(fails ? `FALLAS: ${fails}` : 'TODO OK'); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
