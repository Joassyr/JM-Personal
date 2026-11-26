// Fase 0: el banco de pruebas corre y da resultados (versión corta de cada prueba)
const { chromium } = require('playwright');
const [URL] = process.argv.slice(2);
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log(c ? '  ✓' : '  ✗', n, x !== undefined ? JSON.stringify(x) : ''); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const p = await b.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  // el inventario del servidor (T7) exige sesión de administrador (0.15.2): se crea o se inicia la cuenta antes
  const setup = await p.request.post(URL + 'api/setup', { data: { username: 'admin', password: 'secreto123', name: 'Admin' } });
  if (!setup.ok()) await p.request.post(URL + 'api/login', { data: { username: 'admin', password: 'secreto123' } });
  await p.goto(URL + 'lab/live-bench.html'); await p.click('#start'); await p.waitForTimeout(800);
  ok('activa el audio', /Audio activo/.test(await p.textContent('#startMsg')));
  // T2 corto: 6 s de loop (≈ 0 vueltas completas a 66 BPM con 8 compases = 29 s) → usamos 62 s? acortamos el loop no; usamos 65 s es mucho. Probamos con 31 s
  await p.evaluate(() => { const s = document.querySelector('#t2dur'); s.append(new Option('31 s', 31)); s.value = 31; });
  await p.evaluate(() => { const s = document.querySelector('#t4dur'); s.append(new Option('9 s', 9)); s.value = 9; });
  const t2 = p.evaluate(() => SonoraBench.t2()), t4 = p.evaluate(() => SonoraBench.t4());
  await p.evaluate(() => SonoraBench.t1());
  await p.evaluate(() => SonoraBench.t7());
  await Promise.all([t2, t4]);
  const R = await p.evaluate(() => SonoraBench.R);
  ok('T1 expone los canales y pide confirmar dónde suena', R.T1 && R.T1.datos.maxChannelCount >= 1, R.T1?.detalle);
  ok('T2 loop sin deriva (0 muestras)', R.T2?.estado === 'pasa' && R.T2.datos.desvioMax === 0, R.T2?.detalle);
  ok('T4 cuenta saltos agendados (worker y página)', R.T4 && R.T4.datos.worker.ok > 0, R.T4?.detalle);
  ok('T7 inventario con Node y Python del servidor', R.T7 && R.T7.datos.servidor?.node && 'python' in R.T7.datos.servidor, { nav: R.T7?.datos.navegador?.slice(0, 40), srv: R.T7?.datos.servidor });
  const json = JSON.parse(await p.textContent('#json'));
  ok('informe JSON con ruta recomendada', json.sonora === 'live-bench-1' && json.rutaRecomendada && Object.keys(json.resultados).length >= 4, { ruta: json.rutaRecomendada });
  console.log(errs.join('\n') || 'NO ERRORS'); console.log(fails ? 'FALLAS: ' + fails : 'TODO OK');
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
