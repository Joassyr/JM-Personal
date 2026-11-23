# Soli — guía técnica para Claude Code

Soli (antes «Sonora Studio») es un **DAW en el navegador** más un **servidor Node.js sin dependencias**, hecho para una iglesia: teatro (**Obra / Función**) y banda en vivo (**Live**). Todo el código está en `sonora-studio/`. Interfaz en **español**.

La especificación completa (133 funciones con ID, 24 limitaciones, decisiones, modelo de datos) está en `sonora-studio/docs/evaluacion/SOLI_ESPECIFICACION.md`. **Si ese documento y el código se contradicen, manda el código.**

## Stack

| Capa | Tecnología |
|---|---|
| Cliente | JavaScript plano en **scripts globales** (`window.Sonora` / `SN`). Sin módulos ES, sin bundler, sin paso de compilación. |
| Audio | **Web Audio API**, un solo `AudioContext` (`js/engine.js`). Workers para DSP (`js/dsp.js`) y partitura (`js/score-worker.js`). |
| Partitura | Modelo propio (`js/score-core.js`) + **Verovio 6.4.1** (LGPL, WASM, en Worker, local). |
| Servidor | `server/server.js`: HTTP + WebSocket (`/ws`) escritos a mano con módulos de Node. Única dependencia opcional: `@anthropic-ai/sdk` (asistente). |
| Navegadores objetivo | Chrome y Edge (Web MIDI, grabación). Safari/Firefox no son objetivo. |
| Offline | Funciona sin internet: fuentes, iconos y Verovio van dentro. Sin CDN. |

## Cómo se ejecuta

```bash
cd sonora-studio
node server/server.js --open            # PORT=8080, HOST=0.0.0.0 por defecto
PORT=8300 SONORA_DATA=/tmp/vacia node server/server.js   # datos aislados (pruebas)
```

Sin Node, `index.html` también abre «solo en esta PC». Lanzadores: `abrir-soli.sh`, `Abrir Soli.command`, `ABRIR SOLI.bat`.
Variables útiles: `SONORA_DATA` (carpeta de datos), `SONORA_DEMUCS_CMD`, `SONORA_SEPARATOR_CMD` (separación con IA, procesos hijos).

## Flujo del audio

```
pista → canal (volumen/pan/efectos de clip no destructivos) → bus de categoría
  (Score · Soundtrack · Ambiente · Foley · Walla · Voz · SFX) → máster → salida
```

- Los efectos y versiones **no tocan el archivo importado**: se calculan al reproducir o exportar (`js/clipfx.js`).
- Live, Partitura y Función **agendan por adelantado** en el reloj de audio (un Worker despierta al planificador cada 20 ms). Nada de audio depende del hilo de la interfaz.
- El audio **no viaja en los parches de sincronización**: se sube por hash (`/api/audio/<sha1>`) y cada cliente lo decodifica.

## Mapa del cliente (orden de carga en `index.html`)

1. **Base:** `config.js`, `store.js`, `icons.js`, `tooltip.js`, `ui.js`, `engine.js`, `sfxgen.js`, `dsp.js`, `obra-template.js`
2. **Núcleo del Estudio:** `app.js` (estado global `S`, Arreglo, Mezcla, Editor, Máster, historial por instantáneas), `recorder.js`, `loudness.js`, `plugins.js`, `clipfx.js`
3. **Obra:** `production.js`, `script-import.js`, `stems.js`, `cueengine.js` (Función)
4. **Instrumentos y control:** `instrument.js`, `sampler.js`, `extplug.js`, `pads.js`, `kits.js`, `convert.js`, `launcher.js`, `live.js`, `keypads.js`, `midi.js`, `remote.js`
5. **Partitura:** `score-core.js`, `score-synth.js`, `partitura.js`, `pianoroll.js`, `scoreview.js` (+ `score-worker.js`)
6. **IA y equipo:** `assistant.js`, `soundai.js`, `realsound.js`, `layout.js` (tema, acento), `collab.js` (sesión, permisos, sincronización, autoguardado)

Cada vista se registra como `SN.Views.<id> = { render, onKey?, modKeys? }`. CSS en este orden (el último gana): `tokens.css` → `style.css` → `header.css` → `polish.css`.

## Servidor

`server/server.js` (estáticos, cuentas y roles con scrypt, `project.json` + parches por clave, audio por hash, copias, OSC por UDP, `/api/console/send`, `/api/separate`), `assistant.js` (Claude), `soundai.js` (ElevenLabs), `freesound.js`. Los estáticos **no sirven `server/`**. Datos en `server/data/` (no se sube a git; contiene claves de API).

Documento sincronizado: `SYNC_KEYS = master, buses, production, live, pads, sampler, funcion, partitura` más un mapa de pistas. El servidor valida permisos por clave y revierte lo no permitido.

## Restricciones que no se rompen (R-xx)

1. **Sin internet obligatoria** ni CDN. 2. **Sin paso de compilación**; servidor sin dependencias (el SDK de Claude es opcional). 3. **Las claves de API viven solo en el servidor**; el navegador nunca las recibe. 4. UI en **español**. 5. **No cambiar los atajos de teclado** existentes. 6. Los archivos de audio importados **nunca se modifican**. 7. El audio no depende del hilo de la UI. 8. **La función en vivo no puede fallar**: se prefiere un fallo visible y recuperable a uno silencioso.

## Convenciones y trampas conocidas

- **Nombres técnicos antiguos se conservan** (`SONORA_*`, cookie `sonora_token`, IndexedDB, claves `sonora_ui_<id>`, `/sonora/*` en OSC). No renombrar: se perdería el trabajo de los usuarios. Proyectos `.soli` (los `.sonora` viejos se abren); piezas `.soli-pieza`.
- **Partitura tiene modelo propio:** ticks enteros a **20160 por negra**, historial por **comandos** (no instantáneas), sin DOM. `score-core.js` corre en página, Worker y Node.
- **UI (v0.15):** un solo acento (`--accent`, `#19b89a`; `--on-accent` se calcula por luminancia), superficies planas sin degradados, movimiento solo como respuesta (100–180 ms, `--ease-out`). Los colores de categoría de sonido son **datos**, no decoración. Criterios en `docs/ui/pulido.md`.
- **Especificidad CSS:** `:is()` toma la especificidad de su argumento más alto (`a[href]` = 0,1,1). Si una regla de la barra superior no gana, reafirmarla con `html body :is(...)`.
- **Migración de ajustes** (`layout.js load()`): leer `stored.v6` *antes* de mezclar con DEFAULT, o la migración del acento nunca corre.
- Al subir de versión: `layout.js` (versión), `server/server.js` (`APP_VERSION`) y `sw.js` (nombre de caché, p. ej. `soli-v16`; añadir archivos nuevos a su lista).

## Pruebas

Están en `sonora-studio/pruebas/` (Playwright + Chromium; `test_core.js` corre en Node puro). **No hay CI.** Varias pruebas y `suite.sh` tienen rutas absolutas (`/home/user/JM-Personal/sonora-studio`): ajustarlas antes de ejecutar. Ver `pruebas/LEEME.md`.

```bash
node pruebas/test_core.js                                   # núcleo de Partitura, sin navegador
node pruebas/test25.js http://localhost:8300 /tmp/salida    # UI (servidor aparte con SONORA_DATA vacío)
bash pruebas/suite.sh                                       # batería completa (levanta servidores simulados)
```

`test13` (pad de Live, tono) falla de forma intermitente (L-24).

## Qué NO está hecho (resumen; detalle en §10b de la especificación)

Solo probado en Linux (Windows/macOS sin probar); hardware real sin probar; APIs de terceros sin probar con claves reales; fallo de arranque de la 0.14 reportado por el usuario sin causa conocida (L-06); sin auditoría con lector de pantalla; latencia de grabación sin medir con el teclado del usuario; sin CI. VST/AU son imposibles en el navegador (puente MIDI+audio a Kontakt, lectura de SFZ/SF2/Decent Sampler como alternativa).

## Paquetes para IA

- `docs/evaluacion/SOLI_repomix.xml`: todo el repositorio en un solo archivo (Repomix, formato XML), sin `node_modules`, `vendor`, fuentes, iconos, imágenes ni audio. Regenerar: `npx repomix --style xml --output docs/evaluacion/SOLI_repomix.xml --ignore "<patrones>"` (ver `docs/evaluacion/EMPAQUETAR.md`).
- `docs/evaluacion/SOLI_paquete_evaluacion.zip`: especificación + 7 volúmenes de código con números de línea y `sha256`.
