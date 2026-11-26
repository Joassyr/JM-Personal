'use strict';
/* =========================================================================
 * SOLI — Control remoto (equipo receptor)
 *  El celular (remote.html) y las apps OSC (TouchOSC, etc.) envían órdenes
 *  al servidor; el equipo marcado como «receptor» las ejecuta y publica su
 *  estado (cue en espera, secciones de Live, pads).
 * ========================================================================= */
(() => {
  const SN = window.Sonora;
  const { S, el, toast } = SN;
  const KEY = 'sonora_remote_receiver';
  const R = { receiver: (() => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } })(), last: '' };
  const C = () => window.SonoraCollab;

  function execute(m) {
    if (!R.receiver) return;
    if (m.pad != null) { SonoraPads.trigger(+m.pad, m.value ?? 1, !!m.release); return; }
    if (m.control) { SonoraActions.setControl(m.control, +m.value); return; }
    if (m.action) { if (m.release) return; SonoraActions.run(m.action, m.arg); }
  }
  function state() {
    const p = S.production, sh = window.SonoraProduction?.show;
    const sb = p && sh ? p.cues[sh.standby] : null;
    return {
      cue: sb ? { code: sb.code, trigger: sb.trigger, effect: sb.effect, live: /^Vivo/.test(sb.exec) && !/respaldo/.test(sb.exec), silence: sb.action === 'silence' || !!sb.subs?.some((s) => s.type === 'sfr' && s.action === 'panic'), next: p.cues[sh.standby + 1]?.code || null } : null,
      live: window.SonoraLive?.remoteState() || null,
      pads: SonoraPads.pads().pads.map((x) => ({ label: x.label, color: x.color })),
      controls: SonoraActions.listControls().map((c) => ({ id: c.id, name: c.name })),
      at: Date.now(),
    };
  }
  setInterval(() => {
    if (!R.receiver || !C()?.online?.()) return;
    const s = state(), j = JSON.stringify({ ...s, at: 0 });
    if (j === R.last && Date.now() - (R.sentAt || 0) < 5000) return;
    R.last = j; R.sentAt = Date.now();
    C().send({ t: 'ctlstate', state: s });
  }, 400);

  function setReceiver(on) { R.receiver = on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* */ } R.last = ''; }
  async function openModal() {
    const online = C()?.online?.();
    const m = el('div', { class: 'modal' }), body = el('div', { class: 'remote-box' });
    m.append(el('div', { class: 'modal-card wide' }, el('header', { class: 'modal-head' }, el('h2', {}, 'Control remoto (celular y OSC)'), el('button', { class: 'icon-btn', onclick: () => m.remove() }, '✕')), body));
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.append(m);
    if (!online) { body.append(el('p', {}, 'El control remoto necesita el servidor de Soli: ábrelo con «ABRIR SOLI» (doble clic) y entra por su dirección. Así el celular y la PC se encuentran en la misma red.')); return; }
    const url = `${location.origin}/remote.html`;
    const chk = el('input', { type: 'checkbox', checked: R.receiver }); chk.onchange = () => { setReceiver(chk.checked); toast(chk.checked ? 'Este equipo ejecutará las órdenes del control remoto' : 'Este equipo ya no recibe el control remoto'); };
    let settings = {}; try { settings = await C().api('/api/settings'); } catch (e) { /* sin permiso */ }
    const admin = C().me()?.role === 'admin';
    const oscOn = el('input', { type: 'checkbox', checked: !!settings.osc?.enabled, disabled: !admin });
    const oscPort = el('input', { type: 'number', min: 1024, max: 65535, value: settings.osc?.port || 9000, disabled: !admin, style: 'width:100px' });
    const oscAllow = el('input', { type: 'text', value: (settings.osc?.allow || []).join(', '), disabled: !admin, placeholder: 'Ej.: 192.168.1.40, 192.168.1.41', style: 'width:260px', 'aria-label': 'IP permitidas para OSC' });
    const oscWarn = el('p', { class: 'hint warn-osc' });
    const paintWarn = () => { oscWarn.textContent = oscOn.checked && !oscAllow.value.trim() ? '⚠ Cualquier equipo de la red puede enviar GO, PÁNICO y saltos. Escribe las IP de tus controles para aceptar solo esas.' : ''; };
    const saveOsc = async () => { try { const r = await C().api('/api/settings', { method: 'POST', body: JSON.stringify({ osc: { enabled: oscOn.checked, port: +oscPort.value, allow: oscAllow.value } }) }); oscAllow.value = (r.osc.allow || []).join(', '); paintWarn(); toast(r.osc.enabled ? `OSC escuchando en el puerto ${r.osc.port}${r.osc.allow?.length ? ' · solo ' + r.osc.allow.length + ' IP' : ' · desde cualquier IP'}` : 'OSC desactivado'); } catch (e) { toast(e.message); } };
    oscOn.onchange = saveOsc; oscPort.onchange = saveOsc; oscAllow.onchange = saveOsc; paintWarn();
    body.append(
      el('label', { class: 'check big' }, chk, el('div', {}, el('b', {}, 'Este equipo recibe el control remoto'), el('p', { class: 'hint' }, 'Actívalo solo en la PC que reproduce la función (la que está conectada a la consola y a la pantalla). Los demás equipos ignoran las órdenes.'))),
      el('h4', { class: 'mini' }, '1 · Desde el celular (sin instalar nada)'),
      el('p', {}, 'Abre esta dirección en el navegador del celular (misma red Wi‑Fi) y entra con tu usuario. Tendrás GO, secciones de Live, los 16 pads y faders.'),
      el('div', { class: 'url-box' }, el('code', {}, url), el('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(url).then(() => toast('✓ Dirección copiada')) }, 'Copiar')),
      el('p', { class: 'hint' }, 'Consejo: en el celular usa «Agregar a pantalla de inicio» para abrirlo como una app. Crea un usuario con rol «Operador de función» para quien maneje el control.'),
      el('h4', { class: 'mini' }, '2 · Con una app OSC (TouchOSC, OSC/PILOT, Open Stage Control)'),
      el('div', { class: 'row-form' }, el('label', { class: 'check' }, oscOn, 'Recibir OSC por UDP en el puerto'), oscPort, !admin ? el('span', { class: 'hint' }, 'Solo el administrador lo cambia') : null),
      el('div', { class: 'row-form' }, el('span', {}, 'Solo desde estas IP'), oscAllow, el('span', { class: 'hint' }, 'vacío = cualquiera')),
      oscWarn,
      el('p', {}, `En la app OSC pon como destino la IP de la PC del servidor (${location.hostname}) y el puerto indicado. Direcciones:`),
      el('table', { class: 'ptable osc' }, el('tbody', {}, [
        ['/sonora/go', 'GO de la Función'], ['/sonora/fade', 'Fundir todo'], ['/sonora/panic', 'Pánico'],
        ['/sonora/pad/1 … /sonora/pad/16', 'Pads (1 = pulsar, 0 = soltar)'], ['/sonora/section/1 …', 'Live: ir a sección'], ['/sonora/live/play', 'Live: play / stop'],
        ['/sonora/live/next · /sonora/live/prev', 'Live: sección siguiente / anterior'], ['/sonora/live/song/next', 'Live: siguiente canción'], ['/sonora/live/repeat', 'Live: repetir sección'],
        
        ['/sonora/fader/master f', 'Volumen máster (0–1)'], ['/sonora/fader/bus:amb f', 'Bus de ambientes (también bus:sfx, bus:voz…)'],
        ['/sonora/action/<id> [arg]', 'Cualquier acción de los pads'],
      ].map(([a, d]) => el('tr', {}, el('td', { class: 'mono' }, a), el('td', {}, d))))));
  }
  window.SonoraRemote = { execute, state, setReceiver, openModal, isReceiver: () => R.receiver };
})();
