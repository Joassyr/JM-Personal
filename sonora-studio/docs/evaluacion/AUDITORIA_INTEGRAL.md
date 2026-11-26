# Soli — Auditoría integral (Etapas 0 y 1)

Fecha: 2026-11-26 · Versión auditada: 0.15.1 (rama `claude/confident-lovelace-3j7k7g`) · Entorno: contenedor Linux, Chromium sin pantalla (Playwright), Node 22, servidor con `SONORA_DATA` temporal y servicios simulados.

**Cómo se verificó.** El código manda sobre la documentación. Cada hallazgo lleva su evidencia (`archivo:línea`, o la prueba con su resultado) y una etiqueta:
- **CONFIRMADO:** reproducido o leído en el código.
- **PROBABLE:** deducido del código, sin reproducir.
- **NO VERIFICABLE:** falta hardware, datos o información.

Las sondas usadas están en la carpeta de trabajo de la sesión (`aud/probe.js`). No se tocaron datos reales ni se envió nada a una consola física.

---

## 1. Veredicto

**Se puede usar hoy en una función en vivo, con condiciones.**

1. La función corre en **una sola computadora**, abierta por `http://localhost` (no por la IP de la red).
2. El servidor **no queda expuesto** a una red en la que haya personas ajenas: Wi-Fi del público o de invitados.
3. **OSC desactivado**, o activado solo en una red aislada.
4. **Nadie edita** desde otro equipo durante la función.
5. Antes de cada función: **✓ Check Show** en Live y revisión de los avisos en Función.

Motivo: el audio de Live y Función corre en el navegador con planificación anticipada, y toda la batería de pruebas pasa. Pero hay tres fallos que un tercero o un dato corrupto pueden provocar durante la función:
- **H-01:** cualquiera en la red tumba el servidor con una sola petición.
- **H-02:** un usuario con permiso de subir audio puede ejecutar código en el navegador del administrador.
- **H-03:** un parche con datos inválidos rompe Live en todos los clientes.

Las condiciones anteriores neutralizan esos tres riesgos hasta que se corrijan en la Etapa 2.

---

## 2. Hallazgos

Prioridades: P0 seguridad/pérdida de datos/fallo del show · P1 función principal rota o riesgo alto · P2 experiencia, rendimiento, brecha importante · P3 pulido y documentación. Esfuerzo: S (horas), M (1–2 días), L (más).

### P0

| ID | Módulo | Problema | Evidencia | Estado | Consecuencia | Solución | Esf. | Criterio de aceptación |
|---|---|---|---|---|---|---|---|---|
| H-01 | Servidor | **Una petición sin sesión con una URL o cookie mal codificada termina el proceso.** `decodeURIComponent` lanza `URIError` fuera de todo `try`. | Ruta: `server/server.js:239` (`serveStatic`). Cookie: `server.js:201` (`parseCookies`, llamado en `api()` antes del `try`, `server.js:343`, y en `upgrade`, `server.js:617`). Sonda: `GET /%E0%A4%A` → el servidor muere (`URIError: URI malformed at serveStatic`). `Cookie: sonora_token=%E0%A4%A` y el mismo valor en `/ws` → servidor caído (curl `000`). | CONFIRMADO | Cualquiera en la red (o un enlace mal escrito) detiene Soli: se pierden sincronización, control remoto, OSC y guardado en el servidor. **PROBABLE:** el audio que ya suena en el navegador sigue sonando; no se verificó. | Decodificar con `try/catch` en `serveStatic`, `parseCookies` y `tokenOf`; envolver los manejadores `request` y `upgrade` en `try/catch` (responder 400); registrar errores no capturados en `data/errors.log` sin salir. | S | Prueba Node nueva: los tres vectores responden 400 y `/api/status` sigue en 200. |
| H-02 | Servidor + cliente | **XSS almacenado por el tipo de contenido del audio.** `PUT /api/audio/<id>` guarda el `Content-Type` del cliente y `GET` lo devuelve tal cual, sin `X-Content-Type-Options`. El token de sesión además se guarda en `localStorage`. | Guardado: `server.js:484-486` (`type: req.headers['content-type']`). Devuelto: `server.js:477`. Token: `js/collab.js:233` (`localStorage.setItem('sonora_token', …)`). Sonda: un **músico** sube un «audio» `text/html` con `<script>`; al abrirlo, el navegador del **administrador** ejecutó el script y leyó el token (título de la página «XSS-OK token:…»). | CONFIRMADO | Escalada de un rol con permiso de subir (músico, productor) a administrador: puede cambiar usuarios, restaurar copias o borrar el proyecto. | Aceptar solo `audio/*` y `application/octet-stream`; servir con `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment` y `Content-Security-Policy: sandbox` en `/api/audio/*`. Aparte (requiere aprobación): dejar de guardar el token en `localStorage` y usar solo la cookie `HttpOnly`. | S (+M el token) | Repetir la sonda: el tipo servido es `audio/*` u `octet-stream` y el script no corre. |

### P1

| ID | Módulo | Problema | Evidencia | Estado | Consecuencia | Solución | Esf. | Criterio de aceptación |
|---|---|---|---|---|---|---|---|---|
| H-03 | Servidor + Live/Función | **Los parches no se validan por tipo.** Cualquier valor de una clave de `SYNC_KEYS` se guarda y se difunde. | `server.js:586-590` (`doc[k] = ops[k]` sin comprobar). Sonda: un parche `{ funcion: 'basura', live: 42 }` se guardó (`string`, `number`), y otro cliente abierto mostró `Cannot create property 'settings' on number '42'` ×4 al entrar en Live/Función. | CONFIRMADO | Un error de un cliente, o un usuario con permiso `show`/`arrange`, deja Live o Función inutilizables en **todos** los equipos, incluido el de la función. | En el servidor: forma mínima por clave (objeto, arreglo o `null`; tamaño máximo; rechazar lo demás con `reject`). En el cliente: normalizar al aplicar (`live`, `funcion`, `pads`, `partitura`), conservar el último estado válido y avisar de forma visible. | M | La sonda del parche inválido termina en `reject` y el otro cliente sigue sin errores. |
| H-04 | Servidor | **Sin límite de intentos de inicio de sesión.** Contraseñas desde 6 caracteres. | `server.js:357-363` (solo espera 400 ms tras cada fallo). Sonda: 30 intentos fallidos en paralelo en 1,4 s, todos `401`, sin bloqueo; el intento correcto siguiente entró (`200`). | CONFIRMADO | Con `HOST=0.0.0.0`, cualquiera en la red puede probar contraseñas sin freno. | Límite por IP y usuario (p. ej. 5 fallos/minuto → `429` con espera creciente) y registro de intentos. | S | Prueba: el intento 6 responde `429`; tras la espera, el login correcto funciona. |
| H-05 | Servidor | **La primera cuenta de administrador la crea quien llegue primero.** `/api/setup` está abierto mientras no hay usuarios y el servidor escucha en todas las interfaces. | `server.js:352-355`; `HOST` por defecto `0.0.0.0` (`server.js:20`). | CONFIRMADO (código) | En la primera apertura en una red compartida, otro equipo puede quedarse con el administrador. | Aceptar `/api/setup` solo desde `127.0.0.1`/`::1`, o con un código que el servidor imprime en la consola. | S | Prueba: `/api/setup` desde otra IP → `403`; desde localhost → `200`. |
| H-06 | Servidor (OSC) | **OSC por UDP sin autenticación, en todas las interfaces.** Si está activo, cualquier equipo de la red puede disparar `GO`, `PÁNICO`, saltos de Live y pads. | `server.js:655-657` (`bind(port)` sin dirección); mapa `server.js:638` (`/sonora/go`, `/sonora/panic`…). | CONFIRMADO (código) | Cue disparada por un tercero en plena función. | Lista de IP permitidas y dirección de escucha configurables en ⚙; aviso en la interfaz cuando OSC escucha en todas las interfaces. | S | Prueba con `test7`: un paquete desde una IP no permitida se ignora y queda registrado. |
| H-07 | Cliente | **Abrir Soli por `http://IP` desde otro equipo desactiva APIs clave sin avisarlo claramente.** | Sonda (`http://192.0.2.2`): `isSecureContext=false`; no hay `mediaDevices`/`getUserMedia`, `audioWorklet`, Web MIDI, service worker, `wakeLock`, `setSinkId`, portapapeles ni selector de carpetas. El código usa `ctx.audioWorklet.addModule` sin comprobar (`js/instrument.js:205`, `js/recorder.js:85`). | CONFIRMADO (APIs) · PROBABLE (que el fallo de grabación quede sin explicar) | Desde otro equipo no se puede grabar, usar MIDI, elegir la salida de audio, mantener la pantalla encendida en Escenario ni trabajar sin conexión. | Aviso visible al entrar si `!isSecureContext`, con lista de lo desactivado y cómo resolverlo (abrir por `localhost`, o HTTPS local). Comprobar `audioWorklet` antes de usarlo y explicar el motivo. | S | Sonda por IP: aparece el aviso y «Grabar» explica por qué no está disponible. |
| H-08 | Cliente + servidor | **No hay registro global de errores.** No existen `window.onerror`, `unhandledrejection` ni `process.on('uncaughtException')`. Por eso el fallo de arranque de la 0.14 (L-06) no dejó rastro. | `grep` sin resultados en `js/` y `server/`. Solo hay un manejo puntual en `js/collab.js:240-246` (`enterFailed`). | CONFIRMADO | Un fallo de arranque o de un módulo en la función queda sin diagnóstico. | Registro de arranque: errores y rechazos en `localStorage` (últimos 50) más el servidor (`data/errors.log`); la pantalla de inicio muestra «Copiar informe» si algo falló. | S | Un error forzado en un módulo aparece en el informe copiado. |

### P2

| ID | Módulo | Problema | Evidencia | Estado | Solución | Esf. | Criterio de aceptación |
|---|---|---|---|---|---|---|---|
| H-09 | Servidor | **Subidas completas en memoria.** Límites: 700 MB (`/api/live/render`), 600 MB (`/api/separate`), 400 MB (`/api/audio`), 64 MB por trama WebSocket, y fragmentos de WebSocket sin tope total. | `server.js:226-233`, `418`, `460`, `484`, `528`, `539` | CONFIRMADO (código) | Escribir a disco por streaming; tope total de fragmentos; límites configurables. | M | Subir 1 GB no eleva la memoria del proceso más de ~50 MB. |
| H-10 | Servidor | **El `id` del audio lo elige el cliente y no se comprueba contra el contenido.** La especificación dice «por hash». El primero que sube un `id` gana. | `server.js:482-486`. Sonda: `PUT /api/audio/abc-not-a-hash` → `200`. | CONFIRMADO | Calcular el sha1 del cuerpo y exigir que coincida (o generar el `id` en el servidor). | S | Un `id` que no coincide con el contenido → `400`. |
| H-11 | Servidor | **`/api/lab/inventory` responde sin sesión** y lanza procesos (Python, FFmpeg). Revela sistema operativo, RAM y versiones; `?refresh=1` lo repite. | `server.js:346-350`. Sonda: `200` sin sesión. | CONFIRMADO | Exigir sesión de administrador; limitar `refresh`. | S | Sin sesión → `401`. |
| H-12 | Servidor | **El WebSocket acepta cualquier `Origin`.** Un sitio de otro puerto de la misma máquina cuenta como «mismo sitio» para la cookie `Lax`. | `server.js:614-620`. Sonda: `Origin: http://evil.example` → `101 Switching Protocols`. | CONFIRMADO | Aceptar solo el `Origin` propio (o ninguno, para `remote.html`/OSC). | S | `Origin` ajeno → `403`. |
| H-13 | Servidor | **El token también se acepta en la URL** (`?token=`) en todas las rutas, y el WebSocket lo usa. | `server.js:202-205` | CONFIRMADO | Limitarlo a `/ws` y `/remote`; para HTTP, usar cookie o cabecera. | S | `/api/project?token=…` → `401`. |
| H-14 | Separar | **Separación con IA sin cancelar ni tiempo máximo.** Un proceso colgado deja `separating=true`: todo nuevo intento responde `409` hasta reiniciar. Los trabajos viven solo en memoria. | `server.js:96-103` (sin temporizador), `453-466`. | CONFIRMADO (código) | `DELETE /api/separate/<id>` (mata el proceso), tiempo máximo configurable, estado «interrumpido» tras reiniciar. | M | `fake-demucs` colgado: se cancela desde la interfaz y la siguiente separación arranca. |
| H-15 | Arreglo | **Rendimiento con un proyecto grande** (32 pistas, 384 clips, 8 audios de 30 s): construir 2,4 s; redibujar 0,8 s; en 6 s de reproducción, 16 tareas largas (máx. 411 ms), peor cuadro 651 ms, 35 fps; 9 357 nodos DOM. | Sonda `perf` | CONFIRMADO (medición) · el efecto en el audio NO VERIFICABLE sin pantalla | Dibujar pistas/clips fuera de pantalla bajo demanda; formas de onda en `canvas` con caché; no redibujar todo en cada `renderAll`. | M | Mismo proyecto: redibujar < 100 ms y ninguna tarea > 100 ms al reproducir. |
| H-16 | Motor | **El Worker de 20 ms no protege si el hilo principal se bloquea:** sus mensajes se atienden en ese hilo. Con bloqueos de 300 ms hubo huecos de 356 ms. La protección real es el adelanto (Live: una sección; Partitura: 2,5 s; Función: auto-starts agendados). | Sonda `workerTicksWithBlockedMain`; `js/live.js:509` | CONFIRMADO | Documentarlo; garantizar en cada motor un adelanto mayor que el bloqueo máximo medido; vigilar en Check Show los retrasos del planificador. | S | Prueba: bloqueo de 1,5 s durante un salto sin corte (hoy cubierto por `test17`/`test18`). |
| H-17 | Partitura | **En `file://` Partitura no puede crear su Worker**, así que importar, exportar y dibujar la partitura no funcionan sin servidor. | `js/partitura.js:254` (`new Worker('js/score-worker.js')`). Sonda `file://`: «Script … cannot be accessed from origin 'null'». | CONFIRMADO | Crear el Worker desde un Blob, como `dsp.js:266`, o avisar que Partitura necesita abrir con el lanzador. | S | Abrir `index.html` directo: importar un `.mid` funciona o muestra el aviso. |
| H-18 | Arreglo (pedido del propietario) | **Exportar el Arreglo está incompleto.** Lo que existe hoy: la mezcla completa (barra, «Exportar WAV»); una pista (menú de la pista, `js/app.js:678-689`); «Stems por pista» y «Stems por categoría», que **solo están en Máster** (`index.html:281-282`) y salen como **descargas sueltas** (`app.js:423-440`), que el navegador puede bloquear. Formato fijo: 44,1 kHz / 24 bits (`app.js:395`). Lo que falta: ZIP, exportar una región o el bucle, elegir frecuencia/bits/dither, y un botón de exportar visible en cada pista. | Código citado | CONFIRMADO | Menú «Exportar…» en el Arreglo (ver §6, T2-11). | M | Ver T2-11. |
| H-19 | Pruebas | **Rutas fijas y batería incompleta.** `suite.sh` usa la carpeta de trabajo y `/home/user/…`; `test13` abre `file:///home/user/…`; `test-formant.js` necesita la ruta de `dsp.js` como argumento; `test25` y `test-formant` no están en `suite.sh`. | `pruebas/suite.sh:4`, `pruebas/test13.js:9` | CONFIRMADO | `path.resolve(__dirname, '..')` y `$(dirname "$0")`; incluir `test25`; carpeta temporal con `mktemp`. | S | `bash pruebas/suite.sh` corre desde cualquier carpeta clonada. |
| H-20 | UI / accesibilidad | **Controles sin nombre accesible y objetivos táctiles pequeños.** Sin nombre: 15 faders verticales en Mezcla (`input[range].vfader`) y 4 deslizadores en Instrumento. Menores de 20 px: 36 en Arreglo, 28 en Mezcla, 20 en Live. | Sonda `a11y` | CONFIRMADO (medición automática; sin lector de pantalla) | `aria-label` con nombre de pista y parámetro; objetivos ≥ 24 px en los controles de función. | S–M | La sonda devuelve 0 sin nombre; Live sin controles < 24 px. |
| H-21 | Arquitectura | **Tres motores de planificación y tres modelos de salida.** Live tiene sus buses y su planificador; Función tiene zonas y su planificador; Arreglo/Partitura usan los buses del motor. | `js/live.js:509`, `js/cueengine.js` (zonas), `js/app.js` (`scheduleClip`). | PROBABLE (coherencia; no causa fallos medidos) | Evaluar en la Etapa 3 un reloj/planificador común y un mapa de salidas común. | L | Proyectos existentes suenan igual (comparación de render). |

### P3

| ID | Módulo | Problema | Evidencia | Estado | Solución |
|---|---|---|---|---|---|
| H-22 | Servidor | Cambiar la contraseña no cierra las demás sesiones. | `server.js:367-371` | CONFIRMADO | Invalidar las otras sesiones del usuario. |
| H-23 | Servidor | Cualquier usuario, incluido el rol oyente, puede difundir `ctlstate`. | `server.js:604` | CONFIRMADO | Exigir permiso `show`. |
| H-24 | Servidor | Los estáticos sirven sin sesión `pruebas/` y `docs/evaluacion/` (código completo y ZIP). No contienen secretos. | Sonda: `200` | CONFIRMADO | Excluirlos de los estáticos o exigir sesión. |
| H-25 | Documentación | `SOLI_ESPECIFICACION.md` F-MAS-06 dice que los stems llevan el máster aplicado; el código los renderiza **sin** el máster (`app.js:399`). | Código citado | CONFIRMADO (DOC-DESFASE) | Corregir el documento, o decidir si se ofrece «con máster». |
| H-26 | Documentación | `README.md` raíz: título repetido y «estaran» sin tilde. `CLAUDE.md`: marcador `<patrones>` en el comando de Repomix y restricciones numeradas 1–8, cuando la especificación usa R-01…R-09. | `README.md:1-3`, `CLAUDE.md:88` | CONFIRMADO | Corregir en la Etapa 2. |
| H-27 | Pruebas | L-24 (`test13`) **no se reproduce**: 0 fallos en 11 corridas (10 seguidas más la batería). | `t13/summary.txt` | NO VERIFICABLE (causa) | Ejecutarla 50 veces y guardar el registro del fallo; revisar la espera fija de 800 ms después de `!preparing` (`pruebas/test13.js:65`). |
| H-28 | Arranque | L-06 (la 0.14 «no inicia») **no se reproduce** en este entorno. Causa desconocida. | — | NO VERIFICABLE | Ver H-08 (registro de errores), y pedir al propietario el sistema operativo, el navegador y una captura de la consola. |
| H-29 | Documentación | Los paquetes para IA (`SOLI_repomix.xml`, `CODIGO_0x`, ZIP) son de la 0.15.0: **no incluyen la 0.15.1** (Separar). | Fechas de archivo | CONFIRMADO | Regenerarlos al cerrar la Etapa 2. |

### Sin problema (verificado)
- **Procesos hijos.** En Mac/Linux se usa `spawn` sin shell (`server.js:55-58`). En Windows sí hay shell, pero los únicos datos del usuario que llegan son el nombre saneado (`[\w.\- ]`, `server.js:457`) y números (`semis`, `tempo`, `server.js:417`). **No se encontró forma de inyectar comandos.**
- **Recorrido de rutas en los estáticos.** `/server/server.js`, `/..%2fserver/…` y `/%2e%2e/server/…` → `404` (`server.js:241-242`).
- **Escritura de JSON atómica** (archivo `.tmp` + `rename`) y permisos 0600 en las claves de API (`server.js:280-289`).

---

## 3. Brechas por módulo (A–F)

Estado: **EXISTE · PARCIAL · FALTA · NO VIABLE · NO VERIFICADO**. Recomendación: **hacer · aplazar · descartar**. Para las funciones marcadas EXISTE solo por la especificación se cita la prueba que las cubre; las que no tienen prueba ni se revisaron a fondo en el código van como NO VERIFICADO.

### A. Arreglo
| Función | Estado | Valor para la iglesia | Viabilidad | Esf. | Riesgo | Recom. |
|---|---|---|---|---|---|---|
| Pistas de audio: color, categoría, renombrar, duplicar, reordenar, M/S/armar | EXISTE (`test14`, `test23`) | — | — | — | — | — |
| Pistas MIDI en el Arreglo | PARCIAL (el MIDI vive en Partitura; Instrumento graba audio y notas) | Medio | Alta | M | Medio | aplazar |
| Grupos, carpetas, subgrupos | FALTA | Alto (obra con 30+ pistas) | Alta | M | Bajo | hacer (Etapa 5) |
| Selección múltiple de pistas | NO VERIFICADO | Medio | Alta | S | Bajo | revisar |
| Bloquear, ocultar, altura individual | NO VERIFICADO | Medio | Alta | S | Bajo | revisar |
| Regla, zoom H, rejilla, snap, bucle, cabezal | EXISTE (F-ARR-04) | — | — | — | — | — |
| Zoom vertical | NO VERIFICADO | Bajo | Alta | S | Bajo | revisar |
| Marcadores y *locators* | FALTA (`grep marker` en `app.js` = 0) | Alto (ensayos por escena) | Alta | S–M | Bajo | hacer |
| Clips: mover, bordes, dividir, duplicar, repetir, fades | EXISTE (F-ARR-03, `test10`) | — | — | — | — | — |
| Unir clips; crossfades | FALTA (`grep crossfade` = 0) | Medio | Alta | M | Medio | hacer (Etapa 5) |
| Automatización en pista (vol, pan, efectos) | FALTA (`grep autom` = 0) | Alto | Alta (curvas `AudioParam`) | L | Medio | hacer (Etapa 5, por partes) |
| Panel inferior según la selección | PARCIAL (pestañas Clip/Pista) | Medio | Alta | S | Bajo | aplazar |
| Warp / estirar sin cambiar el tono | FALTA; en tiempo real NO VIABLE con calidad; **viable offline** con el motor `pitchTempo` | Medio | Media | L | Medio | aplazar |
| Grabación en bucle, tomas, *comping*, consolidar | FALTA (`grep consolid` = 0) | Medio | Alta | L | Medio | aplazar |
| **Exportar pista por pista o el arreglo completo** (pedido) | PARCIAL (H-18) | **Alto** (lo pidió el propietario) | Alta | M | Bajo | **hacer** |

### B. Separar (`js/stems.js`, `/api/separate`)
**Cómo funciona realmente** (`server.js:73-163`):
1. Al arrancar, el servidor busca `demucs` y `audio-separator` (o usa `SONORA_DEMUCS_CMD` y `SONORA_SEPARATOR_CMD`).
2. **4 pistas** = Demucs `htdemucs` (voz, batería, bajo, otros). **6 pistas** = `htdemucs_6s` (más guitarras y piano).
3. **Completa** = Demucs 6, luego audio-separator con `UVR_MDXNET_KARA_2.onnx` (voz principal / coros) y `17_HP-Wind_Inst-UVR.pth` (vientos). Cuerdas solo si se configura `SONORA_STRINGS_MODEL`.
4. Se procesa en la PC del servidor: CPU por defecto (`audio-separator[cpu]`); GPU solo si el usuario instala torch con CUDA.
5. El porcentaje sale de la barra de `tqdm`, así que es real.
6. Un solo trabajo a la vez. Sin cancelar (H-14). Los trabajos se pierden al reiniciar.

**Requisitos, tiempos y uso sin conexión:**
- **PROBABLE:** la primera separación descarga los pesos del modelo y necesita internet; `instalar-separacion-ia.sh` solo hace `pip install`.
- **NO VERIFICABLE aquí:** tiempos, memoria y CPU/GPU reales (solo se probó con `fake-demucs`).

| Función | Estado | Valor | Viab. | Esf. | Riesgo | Recom. |
|---|---|---|---|---|---|---|
| Estados de la IA: no instalada, revisando, disponible, procesando, error | EXISTE (`stems.js:262-268`, `test8`) | — | — | — | — | — |
| Diferencia entre IA real y «Rápida» (filtros en el navegador) | EXISTE (selector con descripción) | — | — | — | — | — |
| 2 pistas (voz / instrumental) | FALTA (se logra silenciando la voz y descargando «la mezcla con mis niveles») | Alto (pistas para cantar) | Alta (Demucs `--two-stems vocals`) | S | Bajo | hacer |
| Cancelar, reintentar, trabajos interrumpidos | FALTA / PARCIAL | Medio | Alta | M | Bajo | hacer (H-14) |
| Mezclador de stems (vol, pan, M, S) y vista previa | EXISTE (`test26`) | — | — | — | — | — |
| A Live / al Arreglo como grupo sincronizado | EXISTE (`stems.js` `toLive`, `toArrangement`) | — | — | — | — | — |
| BPM y tonalidad | EXISTE | — | — | — | — | — |
| Acordes, secciones, metrónomo y conteo en Separar | FALTA | Medio | Media (acordes) | M–L | Medio | aplazar |
| Tempo (BPM, ±1/±5) y tono independientes | EXISTE (0.15.1, `test26`) | — | — | — | — | — |
| Exportar una pista, todas (ZIP/sueltas), la mezcla sin voz o sin un instrumento | EXISTE (0.15.1, `test26`) | — | — | — | — | — |

### C. Máster y Mezcla
| Función | Estado | Valor | Viab. | Esf. | Riesgo | Recom. |
|---|---|---|---|---|---|---|
| Canales: fader, pan, medidor, M/S/armar | EXISTE (F-MEZ-01, `test14`) | — | — | — | — | — |
| Trim de entrada, inversión de fase, mono por canal | NO VERIFICADO (la inversión de fase existe en el Editor) | Medio | Alta | S | Bajo | revisar |
| Insertos reordenables con bypass | PARCIAL (6 insertos fijos; ⏻ en el máster) | Medio | Alta | M | Medio | aplazar |
| Envíos pre/post, auxiliares, VCA | FALTA (NO VERIFICADO a fondo) | Medio (monitores) | Alta | L | Medio | aplazar |
| Flujo `pista → canal → bus → máster` | EXISTE (`app.js:144`, `engine.js`) | — | — | — | — | — |
| Efectos que funcionan de verdad (señales de prueba) | PARCIAL (`test10` por clip; NO VERIFICADO uno por uno) | Alto | Alta | M | Bajo | hacer prueba (Etapa 7) |
| Cadena final y presets | EXISTE (F-MAS-01/03) | — | — | — | — | — |
| A/B con volumen igualado | FALTA | Medio | Alta | S | Bajo | aplazar |
| Medición: pico, RMS, LUFS integrado, pico real, rango | EXISTE (F-MAS-05, `test9`); **conformidad con BS.1770 NO VERIFICADA** contra archivos de referencia | Alto | Alta | S | Bajo | hacer prueba |
| LUFS momentáneo/corto, correlación, goniómetro | FALTA / PARCIAL | Bajo | Alta | M | Bajo | aplazar |
| Bounce: formato, frecuencia, bits, dither TPDF, normalizar | PARCIAL (fijo 44,1 kHz/24 bits; sin dither) | Medio | Alta | S–M | Bajo | hacer (con T2-11) |
| FLAC/OGG | NO VERIFICADO (no hay codificador offline incluido) | Bajo | Baja sin dependencias | — | — | descartar por ahora |

### D. Editor
| Función | Estado | Valor | Viab. | Esf. | Riesgo | Recom. |
|---|---|---|---|---|---|---|
| Cortar, silenciar, ganancia, normalizar (pico), invertir fase y audio (por separado), tono | EXISTE (F-EDI-01…05, `test3`, `test6`, `test10`) | — | — | — | — | — |
| Normalizar a LUFS | FALTA | Medio | Alta | S | Bajo | hacer (Etapa 5) |
| Zoom hasta la muestra; ajuste a cruce por cero | NO VERIFICADO / FALTA | Medio | Alta | S | Bajo | revisar |
| Fades con curva lineal, igual potencia y S | PARCIAL (fades rápidos) | Medio | Alta | S | Bajo | aplazar |
| Espectrograma (lineal/log) | PARCIAL («espectro inferior») | Medio | Alta | M | Bajo | aplazar |
| Reparación espectral; reducción de ruido con perfil; de-hum; de-esser | FALTA («denoise» = puerta de ruido) | Alto (voces grabadas en la iglesia) | Media | L | Medio | aplazar (de-hum y de-esser primero: S–M) |
| No destructivo, versiones, deshacer | EXISTE (F-ARR-10, F-EDI) | — | — | — | — | — |

### E. Live — crítico
| Función | Estado | Valor | Viab. | Esf. | Riesgo | Recom. |
|---|---|---|---|---|---|---|
| Reproducción multipista, setlist, secciones con loop, arreglos con nombre | EXISTE (`test17`) | — | — | — | — | — |
| Cuantización de saltos: fin de sección, compás, tiempo («inmediato» pasa a «tiempo») | EXISTE (`live.js:58`, `live.js:180-181`) | — | — | — | — | — |
| Transiciones y crossfade, pads por tonalidad, tono y tempo pre-renderizados | EXISTE (`test13`, `test17`) | — | — | — | — | — |
| Click y guía separados de la PA (salidas 3/4) | PARCIAL (B1: dividido en estéreo); **`maxChannelCount` con el hardware real NO VERIFICABLE** | Alto | Depende del hardware | — | Alto | medir con el banco de pruebas en la PC de la función |
| Elegir salida, MIDI learn, cues MIDI, control remoto | EXISTE (solo en contexto seguro, H-07) | — | — | — | — | — |
| Escenario, Stage Lock, PÁNICO, confirmar antes de cerrar | EXISTE (`collab.js:561-565`, `test17`) | — | — | — | — | — |
| Memoria de un setlist real precargado | NO VERIFICADO (Check Show la mide; falta un setlist real) | Alto | — | — | — | medir con el propietario |

### F. Función — crítico
| Función | Estado | Valor | Viab. | Esf. | Riesgo | Recom. |
|---|---|---|---|---|---|---|
| Cues: crear, editar, duplicar, reordenar, renumerar (con prefijo e incremento) | EXISTE (`cueengine.js:927`, `test18`) | — | — | — | — | — |
| Números intermedios libres (1.5) | NO VERIFICADO | Medio | Alta | S | Bajo | revisar |
| Tipos: audio, fade/nivel, stop, nota, OSC/MIDI, acción, ir a, invocar, crossfade | EXISTE (F-FUN-02) | — | — | — | — | — |
| GO, en espera, pausa, STOP ALL, Fade All, PÁNICO | EXISTE (F-FUN-07, `test18`) | — | — | — | — | — |
| PÁNICO con fade configurable | PARCIAL (la sub-cue de pánico acepta `fade`, `cueengine.js:395`; el atajo es corte de 8 ms) | Medio | Alta | S | Bajo | aplazar |
| Pre-wait y post-wait con esos nombres | PARCIAL (auto-start con retardo y `rel` cubren el caso) | Medio | Alta | S | Bajo | aplazar |
| Barra espaciadora = GO | EXISTE (F-FUN-07) | — | — | — | — | — |
| Modo función, cues exclusivas o con confirmación, protección de doble GO, registro CSV | EXISTE (F-FUN-08, F-FUN-11) | — | — | — | — | — |
| Recuperar tras recarga sin disparar audio | NO VERIFICADO en Función (sí en Partitura) | **Alto** | Alta | S | Alto | probar en la Etapa 2 |
| Libreto y lista de cues en vista dividida | FALTA (NO VERIFICADO) | Alto (operador de la obra) | Alta | M | Bajo | hacer (Etapa 5) |
| «Verificar show» en Función | PARCIAL (avisos F-FUN-10; el Check Show completo está en Live) | Alto | Alta | S–M | Bajo | hacer |
| OSC «conectado» | Correcto: el envío por UDP no confirma (`server.js:683-689`); NO VERIFICADO que la interfaz no diga «conectado» | — | — | — | — | revisar |

---

## 4. Fortalezas que hay que conservar
- **Audio planificado por adelantado** en el reloj de audio: Live agenda una sección, Partitura 2,5 s, Función los auto-starts (`test17`, `test18`, `test24`).
- **Edición no destructiva** (capas por clip y versiones). Los originales nunca se tocan.
- **Batería de pruebas amplia y en verde**, con servicios simulados; el núcleo de Partitura se prueba en Node puro.
- **Contraseñas con scrypt** y `timingSafeEqual`; estáticos protegidos contra recorrido de rutas; JSON atómico; claves de API solo en el servidor y con permisos 0600.
- **Sin dependencias ni CDN:** funciona sin conexión.
- **Protección contra pérdida de trabajo:** `beforeunload`, `pagehide`, guardado al ocultar la pestaña, «Atrás» atrapado, copias de seguridad.
- **Live pensado para el escenario:** Check Show, Stage Lock, PÁNICO de dos pulsaciones y registro.

---

## 5. Pruebas, línea base y cobertura

### Resultados reales (2026-11-26)
| Prueba | Resultado |
|---|---|
| `bash pruebas/suite.sh` (copiada a una carpeta temporal por las rutas fijas): sintaxis de todos los JS, `test3`, `test4`, `test6`–`test24`, `test26`, `test_core` | **Todas con código 0.** `test4` registra en consola un `404` esperado (recurso del músico). |
| `test25` (aparte, no está en la batería) | `TODO OK` |
| `test-formant.js js/dsp.js` (medición, sin aserciones) | Formantes conservados (801 Hz frente a 1602 Hz sin formantes) |
| `test13` repetida 10 veces | 10/10 OK (L-24 no reproducido) |
| `test.js`, `test2.js` | No ejecutadas: no tienen lanzador ni comentario de alcance |

### Línea base de rendimiento (Chromium sin pantalla, contenedor)
| Medida | Valor |
|---|---|
| Del inicio de sesión a la app lista | 2,4–3,4 s (del clic en «Abrir» a lista: 1,5–2,0 s) |
| Memoria JS al entrar | 38 MB |
| Proyecto de 32 pistas / 384 clips | construir 2 391 ms · redibujar 799 ms · instantánea de deshacer 2 ms · 9 357 nodos DOM · 38 MB |
| Reproducción de 6 s con ese proyecto | 35 fps · peor cuadro 651 ms · 16 tareas largas (máx. 411 ms) |
| Worker de 20 ms con el hilo principal bloqueado 300 ms | 147 avisos en 3 s · hueco máximo 356 ms (H-16) |

### Cobertura que falta
- Exportaciones del Arreglo.
- Recuperación de Función tras recarga.
- Validación de parches.
- Caídas del servidor.
- Contexto inseguro.
- `file://` en Partitura.
- Conformidad de LUFS con archivos de referencia.
- Efectos uno por uno con señales de prueba.
- Disco lleno.
- Archivo de proyecto dañado.
- Pérdida de red a mitad de un parche.
- Desconexión de audio/MIDI.
- Suspensión del equipo.

### Plataformas
| Probado | No probado |
|---|---|
| Linux (contenedor), Chromium sin pantalla, localhost, `file://`, acceso por IP (contexto inseguro) | Windows y macOS (donde se usará); Chrome/Edge con pantalla; interfaz multicanal; AKAI; consola X32/M32; Demucs/audio-separator reales; Rubber Band; APIs reales de Claude, ElevenLabs y Freesound; lector de pantalla; latencia real de grabación |

---

## 6. Plan por etapas

### Etapa 2 propuesta (estabilidad: P0 y P1). Una tarea por cambio, cada una con su prueba.
| Tarea | Hallazgo | Archivos | Depende de | Riesgo | Prueba |
|---|---|---|---|---|---|
| T2-01 | H-01 | `server/server.js` | — | Bajo | Node: 3 vectores → 400, servidor vivo |
| T2-02 | H-02 (tipos, `nosniff`, `sandbox`) | `server/server.js` | — | Bajo | Sonda XSS: no ejecuta |
| T2-03 | H-02 (token fuera de `localStorage`) — **requiere tu aprobación aparte** (cambia cómo se mantiene la sesión) | `js/collab.js`, `server/server.js`, `remote.html` | T2-02 | Medio | `test4`, `test11`, `test12` |
| T2-04 | H-03 | `server/server.js`, `js/collab.js`, `js/live.js`, `js/cueengine.js` | — | Medio | Sonda de parche inválido; `test4`, `test17`, `test18` |
| T2-05 | H-04, H-05 | `server/server.js`, `js/collab.js` | — | Bajo | Node: `429` y `/api/setup` solo local |
| T2-06 | H-06 | `server/server.js`, ajustes OSC en la interfaz | — | Bajo | `test7` ampliada |
| T2-07 | H-07 | `js/collab.js` o `js/layout.js`, `js/recorder.js`, `js/instrument.js` | — | Bajo | Sonda por IP |
| T2-08 | H-08 (L-06) | `js/layout.js` (registro), `server/server.js` | — | Bajo | Error forzado aparece en «Copiar informe» |
| T2-09 | Función: recargar sin disparar audio (verificar y, si falla, corregir) | `js/cueengine.js` | — | Medio | Prueba nueva: recarga con cues sonando |
| T2-10 | H-19, H-26 | `pruebas/*`, `README.md`, `CLAUDE.md` | — | Bajo | `suite.sh` desde otra carpeta |
| T2-11 | **H-18: tu pedido del Arreglo.** Menú «Exportar…» en el Arreglo con: arreglo completo (con máster); todas las pistas (un ZIP o sueltas); solo la pista seleccionada; por categoría; solo la región del bucle. Opciones: 44,1/48 kHz; 16 bits con dither TPDF, 24 o 32 flotante. Un botón ⤓ en cada pista. Reutiliza `renderOffline` y el ZIP de `convert.js`. | `js/app.js`, `index.html`, `css/polish.css` | — | Bajo | Prueba nueva: ZIP válido, una WAV por pista, la suma de stems coincide con la mezcla sin máster (−60 dB de diferencia) |

### Etapas siguientes (resumen)
- **3 · Arquitectura:** H-21 (planificador y salidas comunes) solo si bloquea algo aprobado; Worker de Partitura desde un Blob (H-17).
- **4 · UI/UX:** H-20, aviso de contexto inseguro coherente en todas las vistas, densidad del Arreglo.
- **5 · Funciones**, una por una con tu aprobación: marcadores, carpetas/grupos, automatización, crossfades, 2 pistas en Separar, vista dividida libreto/cues, Verificar show en Función, normalizar a LUFS.
- **6 · Rendimiento:** H-15 contra esta línea base.
- **7 · Validación** en la PC real de la función: banco de pruebas de Live, salidas, MIDI, consola.

---

## 7. No verificado y qué necesito de ti
1. **PC de la función:** sistema operativo y versión, navegador, interfaz de audio y número de salidas. Ideal: el «Copiar informe» del banco de pruebas de Live (`lab/live-bench.html`).
2. **Consola** (modelo) y si la red de la función es aislada o compartida.
3. **¿Se trabajará en equipo por la red durante la función, o solo en una PC?** Define la urgencia de H-03 a H-07.
4. **El fallo de la 0.14:** qué veías (pantalla negra, error, ventana que se cierra) y, si se repite, una captura de la consola del navegador (F12).
5. **Archivos reales:** una canción para Separar con la IA instalada (tiempos y memoria), un setlist real de Live (memoria) y el guion técnico de la Escena I.
6. **Aprobación de T2-03** (sacar el token de `localStorage`): cambia cómo se recuerda la sesión.

**No alcancé a revisar a fondo:**
- Diseño, Producción, Instrumento y el asistente: solo los cubren las pruebas existentes.
- Cada efecto con señales de prueba.
- Disco lleno, archivo dañado y suspensión del equipo.
- Contraste en sala oscura fuera de la barra superior (`test19`, `test20` y `test25` lo midieron solo en la barra superior y en los estados del acento).

---

## 8. Etapa 2 — resultado (0.15.2, 2026-11-26)

Aprobada por el propietario («sube, apruebo todo»), incluida T2-03. Cada corrección tiene su prueba automática.

| Tarea | Hallazgos | Qué cambió | Prueba | Estado |
|---|---|---|---|---|
| T2-01 | H-01 | Decodificación segura en rutas, cookies e id de audio; los manejadores HTTP y WebSocket nunca dejan pasar una excepción; `process.on('uncaughtException' / 'unhandledRejection')` registra sin cerrar el servidor. | `test27` (3 vectores → 400/401, servidor vivo) | CERRADO |
| T2-02 | H-02 | `/api/audio` solo acepta `audio/*` u `octet-stream` (`415` si no); se sirve con `nosniff`, `Content-Security-Policy: sandbox` y como adjunto; un tipo antiguo no permitido se sirve como `octet-stream`. | `test27` | CERRADO |
| T2-03 | H-02, H-13 | La sesión vive **solo** en la cookie `HttpOnly`: el navegador ya no guarda el token (migración automática una vez desde la 0.15.1); `?token=` solo en `/ws`; `remote.html` también usa la cookie. | `test27` (migración, recarga, `document.cookie` sin token) | CERRADO |
| T2-04 | H-03 | Servidor: forma mínima por clave (`SHAPES`) y por pista; lo inválido se rechaza. Cliente: `cleanDoc` ignora lo dañado con aviso y conserva lo anterior. | `test27` | CERRADO |
| T2-05 | H-04, H-05, H-22 | 5 fallos seguidos (usuario + IP) o 20 (IP) → `429` con espera de 30 s a 15 min; `/api/setup` solo desde localhost; cambiar la contraseña cierra las otras sesiones. | `test27` | CERRADO |
| T2-06 | H-06, H-23 | OSC con lista de IP permitidas (⚙ Control remoto) y aviso si queda abierto a cualquiera; `ctlstate` exige permiso `show`. | `test27` (GO desde IP no permitida se ignora; desde la permitida llega) | CERRADO |
| T2-07 | H-07 | Aviso al entrar por `http://IP` con lo que se desactiva y cómo abrir por localhost; grabación explica el motivo si no hay `AudioWorklet`. | `test27` (por IP) | CERRADO |
| T2-08 | H-08, L-06 | `js/errlog.js` (se carga primero): errores, promesas y archivos que no cargaron; aviso en la pantalla de inicio con «Copiar informe»; también en ⚙ Acerca de y en «No se pudo abrir». Servidor: `data/errors.log`. L-06 sigue sin causa conocida, pero ahora quedará registrada. | `test27` | CERRADO (L-06 abierto hasta que se repita) |
| T2-09 | nuevo | Función: al recargar o volver a abrir no suena nada solo (ya era así) y **ahora se conserva la cue en espera** (antes volvía a la primera: riesgo de repetir la cue 1). **Corregido además:** los audios de sub-cues enlazados por nombre no se descargaban al recargar en modo equipo («archivo faltante»); ahora se fijan por id y se descargan. | `test28` | CERRADO |
| T2-10 | H-19, H-26 | Pruebas con rutas calculadas (`_comun.sh`, `__dirname`), `suite.sh` desde cualquier carpeta e incluye `test25`–`test29` y `test-formant`; archivos de prueba que faltaban en el repositorio (`mp3in/`, `libs/`); `README.md` raíz y `CLAUDE.md` corregidos (R-01…R-09, comando de Repomix). | `suite.sh` desde `/tmp` | CERRADO |
| T2-11 | H-18 | Exportar desde el Arreglo: completo, todas (ZIP o sueltas), una (⤓ por pista), por categoría, región del bucle; 44,1/48 kHz; 16 (dither TPDF) / 24 / 32 flotante. `js/arrexport.js`. | `test29` | CERRADO |
| extra | H-11, H-12, H-24 | Inventario del servidor solo para el administrador; `/ws` exige el mismo `Origin`; no se sirven `pruebas/` ni `docs/evaluacion/`. | `test27` | CERRADO |
| extra | nuevo | Al borrar una pista en un equipo, los demás fallaban al aplicar el cambio (pista `null` en `referencedBuffers`) y no se redibujaban. | `test27` | CERRADO |

**Siguen abiertos:** H-09 (subidas en memoria), H-10 (id de audio sin verificar contra el contenido), H-14 (cancelar separación), H-15 (rendimiento del Arreglo grande), H-16 (documentar adelanto mínimo), H-17 (Partitura en `file://`), H-20 (accesibilidad), H-21 (motores duplicados), H-25 (documento corregido; decisión «stems con máster» pendiente), H-27/L-24, H-28/L-06. H-29 cerrado: paquetes regenerados con la 0.15.2 (incluyen `AUDITORIA_INTEGRAL.md`).

**Veredicto tras la Etapa 2:** con condiciones, más suaves:
- La PC de la función abre por `http://localhost`.
- Si se usa OSC, la lista de IP permitidas debe estar completa.
- Antes de cada función: ✓ Check Show.

Ya no hace falta aislar el servidor de la red por H-01, H-02 ni H-03. Sigue recomendado no dejarlo expuesto a redes de invitados (cookie sin `Secure`, HTTP sin cifrar).
