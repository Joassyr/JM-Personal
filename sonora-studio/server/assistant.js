'use strict';
/* =========================================================================
 * SONORA STUDIO — Asistente (Claude)
 *  Consultas y generaciones con el contexto del proyecto, desde la propia app.
 *  La clave de la API vive SOLO en el servidor (server/data/assistant.json o la
 *  variable ANTHROPIC_API_KEY); el navegador nunca la recibe.
 *  Usa el SDK oficial (@anthropic-ai/sdk). Si no está instalado, el resto de
 *  Sonora funciona igual y el asistente explica cómo activarlo.
 * ========================================================================= */
const fs = require('fs');
const path = require('path');

const MODEL = 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

let SDK = null, sdkError = null;
try { SDK = require('@anthropic-ai/sdk'); } catch (e) { sdkError = e.message; }

const SYSTEM = `Eres el asistente de Sonora Studio, un estudio de sonido que corre en el navegador. Lo usa un productor musical y diseñador sonoro de una iglesia para sus producciones; ahora prepara la obra de teatro navideña del proyecto que verás en el contexto. Respondes en español, con frases claras y directas, como un colega con experiencia en sonido para teatro, producción musical y mezcla.

Qué hace el usuario con Sonora:
1. Graba voces e instrumentos.
2. Edita pistas y sonidos (recortes, fundidos, volumen por clip, efectos en capas no destructivas).
3. Arma secuencias de pistas.
4. Toca las secuencias en vivo durante la función.
5. Hace diseño sonoro.
6. Organiza la producción a partir de su guion técnico: qué tiene, qué le falta y qué sigue.

Mapa de la app, para que tus indicaciones sean concretas:
- Estudio: Arreglo (línea de tiempo; al hacer clic en un clip, la pestaña «Clip» del panel inferior tiene volumen del clip, fade in/out, loop y capas de efectos: Reverb de sala, Reverb catedral, Eco, Ecualizador, Filtro, Teléfono/radio, Distorsión, Chorus, Trémolo, Auto-pan y plugins; cada capa se apaga con ◉ o se quita sin tocar el audio; la pestaña «Pista» tiene los efectos de toda la pista), Sesión (lanzar escenas y clips), Mezcla (niveles, buses Score/ST/AMB/FOL/WAL/VOZ/SFX), Editor (cambios que crean audio nuevo: recortar, cambiar tono sin deformar, procesar voces; quedan en «Versiones» y se pueden revertir), Máster (limitador, techo, medición LUFS).
- Obra: Producción (el plan del guion técnico: escenas, motivos, cues, assets con estado pendiente/revisión/listo, pendientes), Diseño (generadores de ambientes, foley, walla y efectos), Función (lista de cues con GO para el operador).
- Escenario: Live (setlist, secuencias, guía y pads; se controla con MIDI, p. ej. un AKAI MPK mini, o desde el celular).
- Separación de stems con IA, grabación con cuenta atrás y monitoreo, sampler «Mis sonidos» para cargar sonidos propios.

Cómo trabajar:
- Usa el contexto del proyecto que recibes (plan de producción, pistas, selección actual). Cita los códigos tal como aparecen (ESC, ST-, AMB-, FX-, VOZ-, MOT-), para que el usuario los encuentre.
- Si algo no está en el contexto, dilo y pregunta o propone; no lo inventes ni lo presentes como un hecho.
- El guion y el guion técnico son de la obra: no cambies textos, escenas ni decisiones artísticas sin una razón técnica clara, y cuando propongas un cambio, márcalo como sugerencia y explica por qué.
- Cuando des pasos dentro de Sonora, nombra la vista y el control exactos del mapa de arriba.
- Para recetas de sonido, da valores concretos (dB, ms, Hz, % de mezcla) y el orden de las capas.
- Si el usuario pega un guion técnico, ordénalo en tablas por escena: cues (código, disparador, efecto, ejecución), assets por categoría (Score, ST, AMB, FOL, WAL, VOZ, SFX) y pendientes.
- Sé breve en lo simple y completo en lo complejo. Usa listas y tablas en Markdown cuando ayuden a leer.`;

function create({ DATA, readJson, send, saveFile }) {
  const cfgFile = path.join(DATA, 'assistant.json');
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch (e) { cfg = {}; }
  const keyOf = () => process.env.ANTHROPIC_API_KEY || cfg.apiKey || '';
  const source = () => (process.env.ANTHROPIC_API_KEY ? 'env' : cfg.apiKey ? 'file' : null);
  const clientFor = (key) => new SDK.Anthropic({ apiKey: key, maxRetries: 2 });

  function status() {
    const k = keyOf();
    return { sdk: !!SDK, configured: !!(SDK && k), source: source(), hint: k ? '…' + k.slice(-4) : '', model: MODEL };
  }

  // Mensaje de error claro según el tipo de fallo (clases tipadas del SDK)
  function explain(e) {
    if (!SDK) return 'Falta instalar el asistente.';
    if (e instanceof SDK.AuthenticationError) return 'La clave de la API no es válida. El administrador puede cambiarla en el asistente (⚙).';
    if (e instanceof SDK.PermissionDeniedError) return 'Esta clave no tiene permiso para usar el modelo.';
    if (e instanceof SDK.RateLimitError) return 'Se alcanzó el límite de uso de la API. Espera un minuto e intenta de nuevo.';
    if (e instanceof SDK.BadRequestError) return /credit|balance/i.test(e.message) ? 'La cuenta de la API no tiene saldo. Agrega créditos en platform.claude.com.' : 'Solicitud rechazada: ' + e.message;
    if (e instanceof SDK.APIConnectionError) return 'No hay conexión a internet (o el servidor de Claude no responde).';
    if (e instanceof SDK.APIError) return `Error de la API (${e.status || '?'}): ${e.message}`;
    return 'Error: ' + (e?.message || e);
  }

  async function chat(req, res, me) {
    const b = await readJson(req, 4e6);
    const msgs = (Array.isArray(b.messages) ? b.messages : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .slice(-30)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 400000) }));
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return send(res, 400, { error: 'Escribe una pregunta' });
    const context = typeof b.context === 'string' ? b.context.slice(0, 600000) : '';
    const effort = ['low', 'medium', 'high'].includes(b.effort) ? b.effort : 'medium';

    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    const out = (o) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
    const system = [{ type: 'text', text: SYSTEM }];
    system.push({ type: 'text', text: `Usuario: ${me.name} (${me.role}).\n\n` + (context ? 'Contexto del proyecto (JSON exportado desde Sonora):\n' + context : 'El usuario no compartió el contexto del proyecto en esta consulta.') });

    const stream = clientFor(keyOf()).beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      output_config: { effort },
      cache_control: { type: 'ephemeral' },
      system,
      messages: msgs,
    });
    res.on('close', () => { if (!res.writableFinished) stream.abort(); });
    stream.on('text', (d) => out({ t: 'text', d }));
    try {
      const fin = await stream.finalMessage();
      if (fin.stop_reason === 'refusal') out({ t: 'notice', d: 'Claude no pudo responder esta consulta. Prueba a reformularla.' });
      else if (fin.stop_reason === 'max_tokens') out({ t: 'notice', d: 'La respuesta se cortó por largo. Pide «continúa» para seguir.' });
      out({ t: 'done', stop: fin.stop_reason, usage: { in: fin.usage?.input_tokens, out: fin.usage?.output_tokens, cached: fin.usage?.cache_read_input_tokens } });
    } catch (e) {
      if (!(e instanceof SDK.APIUserAbortError)) out({ t: 'error', d: explain(e) });
    }
    res.end();
  }

  // Devuelve true si atendió la ruta
  async function handle(p, m, req, res, me) {
    if (!p.startsWith('/api/assistant')) return false;
    if (p === '/api/assistant' && m === 'GET') { send(res, 200, status()); return true; }
    if (p === '/api/assistant/key' && m === 'POST') {
      if (me.role !== 'admin') { send(res, 403, { error: 'Solo el administrador configura el asistente' }); return true; }
      if (!SDK) { send(res, 400, { error: 'Falta instalar el asistente (ver README)' }); return true; }
      const b = await readJson(req);
      const key = String(b.key || '').trim();
      if (!key) { delete cfg.apiKey; saveFile(cfgFile, cfg); send(res, 200, status()); return true; }
      if (!/^sk-ant-[\w-]{20,}$/.test(key)) { send(res, 400, { error: 'Eso no parece una clave de la API de Claude (empieza con sk-ant-)' }); return true; }
      try { await clientFor(key).models.retrieve(MODEL); } catch (e) { send(res, 400, { error: explain(e) }); return true; }
      cfg.apiKey = key; saveFile(cfgFile, cfg);
      send(res, 200, status()); return true;
    }
    if (p === '/api/assistant/chat' && m === 'POST') {
      if (!SDK) { send(res, 400, { error: 'Falta instalar el asistente: cierra Sonora y vuelve a abrir «ABRIR SONORA» con internet (lo instala solo).' }); return true; }
      if (!keyOf()) { send(res, 400, { error: me.role === 'admin' ? 'Falta la clave de la API: pégala en ⚙ del asistente.' : 'El administrador aún no configuró el asistente.' }); return true; }
      await chat(req, res, me); return true;
    }
    send(res, 404, { error: 'No encontrado' }); return true;
  }
  return { handle, status, sdkError: () => sdkError };
}

module.exports = { create, MODEL };
