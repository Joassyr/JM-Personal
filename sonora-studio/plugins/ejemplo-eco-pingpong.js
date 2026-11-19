/*
 * Plugin de ejemplo para Sonora Studio: «Eco ping‑pong»
 * Instálalo desde Plugins → «Instalar plugin (.js)».
 *
 * Un plugin llama a SonoraPlugins.register({...}) con:
 *   id, name, type ('effect' o 'instrument'), author, version, description
 *   params: lista de perillas { k, label, min, max, def, fmt? (opcional), log? }
 *   create(ctx): devuelve { input, output, set(k, v), dispose() }
 *     - input / output: nodos de Web Audio (AudioNode) por donde entra y sale el sonido
 *     - set(k, v): Sonora lo llama cuando mueves una perilla
 *     - dispose(): limpia osciladores u otros recursos (opcional)
 * La misma función create() se usa al exportar WAV (contexto offline), así que
 * no dependas de nada fuera de ctx.
 */
SonoraPlugins.register({
  id: 'ejemplo-eco-pingpong',
  name: 'Eco ping‑pong',
  type: 'effect',
  author: 'Ejemplo',
  version: '1.0',
  description: 'Eco que rebota entre izquierda y derecha.',
  params: [
    { k: 'time', label: 'Tiempo', min: 0.05, max: 1.5, def: 0.35, fmt: (v) => Math.round(v * 1000) + ' ms' },
    { k: 'feedback', label: 'Repeticiones', min: 0, max: 0.9, def: 0.45, fmt: (v) => Math.round(v * 100) + '%' },
    { k: 'mix', label: 'Mezcla', min: 0, max: 1, def: 0.35, fmt: (v) => Math.round(v * 100) + '%' },
  ],
  create(ctx) {
    const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    const dl = ctx.createDelay(2), dr = ctx.createDelay(2), fbL = ctx.createGain(), fbR = ctx.createGain(), merge = ctx.createChannelMerger(2);
    input.connect(dry); dry.connect(output);
    input.connect(dl); dl.connect(fbL); fbL.connect(dr); dr.connect(fbR); fbR.connect(dl);
    dl.connect(merge, 0, 0); dr.connect(merge, 0, 1); merge.connect(wet); wet.connect(output);
    return {
      input, output,
      set(k, v) {
        if (k === 'time') { dl.delayTime.value = v; dr.delayTime.value = v; }
        if (k === 'feedback') { fbL.gain.value = v; fbR.gain.value = v; }
        if (k === 'mix') wet.gain.value = v;
      },
    };
  },
});
