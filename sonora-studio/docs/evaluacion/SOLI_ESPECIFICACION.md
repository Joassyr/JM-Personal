---
documento: Soli · Especificación funcional y técnica para evaluación por IA
producto: Soli (antes Sonora Studio)
version_del_producto: 0.15.0
rama: claude/confident-lovelace-3j7k7g
commit_de_referencia: ver CODIGO_00_INDICE.txt
idioma_del_documento: español (la interfaz y los comentarios del código también están en español)
formato: Markdown (CommonMark + tablas GFM), con bloques JSON para esquemas
alcance: todas las funciones, la arquitectura, el modelo de datos, el servidor, las pruebas y las limitaciones conocidas
---

# Soli · Especificación funcional y técnica

## 0. Cómo usar este documento (instrucciones para el sistema de IA evaluador)

Este documento describe **qué hace** Soli y **por qué está construido así**. El código fuente completo está en los volúmenes `CODIGO_01…07`. Léelos en este orden: este documento → `CODIGO_00_INDICE.txt` → los volúmenes que necesites.

**Convenciones**

- **IDs estables.** Cada función tiene un ID (`F-ARR-03`). Cada limitación conocida tiene un ID (`L-…`). Cada decisión de diseño, `D-…`. Cita siempre estos IDs en tus hallazgos.
- **Citas al código.** Usa `ruta:línea` (por ejemplo `js/app.js:812`). Los volúmenes de código llevan números de línea (`0812│ código`); **los números no son parte del código**.
- **Estado de una función:** `HECHO` (implementado y probado), `HECHO·SIN PRUEBA` (implementado, sin prueba automática), `PARCIAL`, `NO HECHO`.
- **Fuentes de verdad.** Si este documento y el código se contradicen, **manda el código**; repórtalo como hallazgo `DOC-DESFASE`.
- **Lo que no se sabe** está marcado `[POR VERIFICAR]`. No lo des por cierto.

**Qué se espera de ti (contrato de salida)**

Devuelve **un objeto JSON** con la forma de la sección 12. Un hallazgo por problema u oportunidad, con severidad, evidencia (`ruta:línea`), por qué importa y **cómo realizarlo** (pasos concretos, archivos a tocar, criterio de aceptación). No resumas varias cosas en un hallazgo. Si propones cambiar algo que el propietario decidió (marcado `D-…`), dilo explícitamente como «contradice D-xx».

**Restricciones de diseño que no se negocian** (no las propongas como mejora sin marcarlo)

| ID | Restricción |
|---|---|
| R-01 | Funciona **sin internet** una vez instalado: fuentes, iconos, Verovio y sintetizadores van dentro. Sin CDN. |
| R-02 | Navegadores objetivo: **Chrome y Edge** (Web MIDI, grabación, Web Audio completo). Safari y Firefox no son objetivo. |
| R-03 | **Sin paso de compilación**: JavaScript plano en scripts globales (`window.*`), servidor Node.js **sin dependencias** (salvo el SDK de Claude, instalado aparte y opcional). |
| R-04 | **Las claves de API** (Anthropic, ElevenLabs, Freesound) viven **solo en el servidor** (`server/data/*.json`). El navegador nunca las recibe. |
| R-05 | Interfaz en **español**. |
| R-06 | **No cambiar los atajos de teclado** existentes. |
| R-07 | Los archivos de audio importados **nunca se modifican** (edición no destructiva). |
| R-08 | El audio **no puede depender del hilo de la interfaz**: los saltos, bucles y auto-starts se agendan por adelantado en el reloj de audio. |
| R-09 | Uso previsto: una iglesia (banda en vivo) y teatro (la obra «Se nos ha dado un niño», Navidad 2026). La **función en vivo no puede fallar**: se prefiere un fallo visible y recuperable a uno silencioso. |

---

## 1. Producto

### 1.1 Qué es
**Soli** es un estudio de sonido que corre en el navegador, con un servidor local opcional en Node.js. Cubre tres usos con una sola aplicación:

1. **Producción para teatro y cine:** score, soundtrack, ambientes, foley, walla, voz, diseño sonoro, mezcla y masterización (módulos del grupo *Estudio* y *Obra*).
2. **La función de teatro:** un motor de cues con GO, fundidos, bucles sin costura, zonas de altavoces y envío a la consola (*Obra → Función*).
3. **La banda en vivo:** reproducción de secuencias con setlist, click, guías, pads de tonalidad y saltos de sección en cola (*Escenario → Live*).

Desde la 0.14 incluye **Partitura** (piano roll al estilo FL Studio y partitura al estilo MuseScore/Sibelius).

### 1.2 Usuarios
| Rol | Descripción | Qué necesita |
|---|---|---|
| Propietario/Administrador (Joás) | Compositor y director técnico. Crea cuentas, claves y proyecto. | Velocidad, fiabilidad, resultados claros. Prefiere respuestas breves. |
| Productor | Edita todo el proyecto. | Mezcla, máster, producción. |
| Músico | Edita solo sus pistas. | Grabar, subir audio, ver su parte. |
| Operador de función | Dispara cues durante la obra. | Solo la vista Función; nada que pueda romper el show. |
| Oyente | Solo escucha. | — |

### 1.3 Despliegue y modos
| Modo | Cómo | Capacidades |
|---|---|---|
| **Equipo (servidor)** | `ABRIR SOLI.bat` / `Abrir Soli.command` / `abrir-soli.sh` arrancan `server/server.js` y abren el navegador. | Cuentas y roles, sincronización en tiempo real (WebSocket), chat, presencia, escucha conjunta, copias en el servidor, control remoto desde el celular, OSC, separación con IA, asistente Claude, sonido con IA, Freesound. |
| **Solo en esta PC** | Si no hay Node.js, el mismo lanzador abre `index.html`. | Producir sin colaboración; autoguardado en IndexedDB del navegador. |
| **Instalado (PWA)** | Chrome/Edge ofrecen «Instalar Soli». | Ventana e icono propios; `sw.js` guarda el programa (caché `soli-v16`). |

Los datos del servidor están en `server/data/` (usuarios, `project.json`, audio, copias, claves). Hay que respaldarla.

---

## 2. Arquitectura

### 2.1 Vista de conjunto
```
┌──────────────────────────────── NAVEGADOR (Chrome/Edge) ────────────────────────────────┐
│ index.html  →  scripts globales (sin módulos ES, sin bundler)                           │
│                                                                                          │
│  js/store.js  js/icons.js  js/tooltip.js  js/ui.js       ← utilidades (SN.* / SoliUI)    │
│  js/engine.js  (AudioContext único, canales, buses, máster, WAV)                         │
│  js/app.js     (estado S, Arreglo, Mezcla, Editor, Máster, historial, biblioteca)       │
│  js/clipfx.js js/plugins.js js/dsp.js(Worker) js/loudness.js js/recorder.js              │
│  js/production.js js/script-import.js js/sfxgen.js js/soundai.js js/realsound.js         │
│  js/stems.js js/instrument.js js/sampler.js js/extplug.js js/convert.js js/kits.js       │
│  js/pads.js js/keypads.js js/midi.js js/live.js js/launcher.js js/cueengine.js           │
│  js/score-core.js js/score-synth.js js/partitura.js js/pianoroll.js js/scoreview.js      │
│        └─ js/score-worker.js (Worker: importa/exporta/renderiza; carga Verovio WASM)     │
│  js/collab.js (sesión, permisos, sincronización, autoguardado, copias)  js/layout.js     │
│  js/assistant.js js/remote.js                                                            │
│                                                                                          │
│  CSS:  tokens.css → style.css → header.css → polish.css  (el último gana)                │
└───────────────┬──────────────────────────────────────────────────────────────────────────┘
                │ HTTP /api/*  (JSON, cookie sonora_token)      WebSocket /ws (parches, presencia, chat, transporte)
┌───────────────▼────────────────────────── server/server.js (Node, sin dependencias) ─────┐
│ estáticos · cuentas/roles · project.json + parches por clave · audio por hash · copias   │
│ OSC (UDP) · /api/console/send · /api/separate (Demucs / audio-separator, procesos hijos) │
│ server/assistant.js (Claude) · soundai.js (ElevenLabs) · freesound.js                    │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Decisiones de arquitectura (D-xx)
| ID | Decisión | Motivo |
|---|---|---|
| D-01 | **Un solo `AudioContext`** (`engine.js`). Cada pista → canal → bus de categoría (Score, Soundtrack, Ambiente, Foley, Walla, Voz, SFX) → máster. | Un reloj para todo; sin deriva entre módulos. |
| D-02 | **Estado global `S`** en `app.js`; el resto de módulos cuelga de `window.Sonora` (`SN`). Historial por **instantáneas JSON** del proyecto (`commit()`, máx. 150). | Simplicidad. Límite: copiar proyectos enormes. Por eso Partitura **no** lo usa (D-05). |
| D-03 | **Sincronización por claves** (`SYNC_KEYS = master, buses, production, live, pads, sampler, funcion, partitura`) más un mapa de pistas. El servidor valida permisos por clave y revierte lo no permitido. | Trabajo en equipo en tiempo real con control de acceso. |
| D-04 | El audio **no viaja en el parche**: se sube por hash (`/api/audio/<hash>`) y cada cliente lo decodifica. «Escucha conjunta» sincroniza el *Play*, no transmite sonido. | Latencia y ancho de banda. |
| D-05 | **Partitura tiene modelo propio** (`score-core.js`): ticks enteros a **20160 por negra** (mínimo común múltiplo de 960 y 10080), historial por **comandos** con transacciones, sin DOM, corre en página, Worker y Node. | Un MIDI de 100 000 notas no admite instantáneas; las pruebas corren en Node. |
| D-06 | **Notas enteras** en el modelo de Partitura; las ligaduras de compás se regeneran al exportar o dibujar. | Edición simple; fidelidad de MusicXML mediante `decompose`. |
| D-07 | **Planificador con adelanto** (Live: sección completa; Partitura: 2,5 s; Función: auto-starts agendados). Un Worker despierta al planificador cada 20 ms. | R-08. Probado congelando la página 1,5–5 s. |
| D-08 | **Edición no destructiva:** capas de efectos por clip (`clipfx.js`) y versiones en el Editor. Lo que suena se calcula al reproducir/exportar. | R-07. |
| D-09 | **Instrumentos de Partitura sintetizados** con nodos nativos de Web Audio (GM), más SoundFont `.sf2` del usuario. Ningún SoundFont incluido. | Los nodos nativos corren en el hilo de audio; no se pudo verificar la licencia de un SoundFont pequeño y bueno. |
| D-10 | **Verovio 6.4.1 (LGPL-3.0)** dibuja la partitura en un Worker, local. | Conserva el `id` de cada nota (`data-id`); sin internet. |
| D-11 | **Plugins VST/AU imposibles en navegador.** Alternativas: API de plugins JS; puente MIDI+audio a Kontakt/Komplete Kontrol (cable virtual); lectura directa de SFZ/SF2/Decent Sampler. | Límite del navegador. |
| D-12 | **Interfaz:** un solo acento (`--accent`, verde azulado `#19b89a`), superficies planas, tokens `--soli-*`, movimiento solo como respuesta (100–180 ms, ease-out fuerte), sin animar acciones de teclado. Los colores de categoría de sonido son **datos**, no decoración. | Herramienta de trabajo: familiaridad antes que sorpresa. Ver `docs/ui/pulido.md`. |
| D-13 | **Nombres técnicos antiguos se conservan** (`SONORA_*`, `sonora_token`, base de datos IndexedDB, `/sonora/*` en OSC) tras el cambio de nombre a Soli. | No perder trabajo ni ajustes de usuarios. |
| D-14 | Los proyectos son `.soli` (los `.sonora` antiguos se abren). Las piezas son `.soli-pieza` (JSON canónico, determinista). | Compatibilidad. |

### 2.3 Capas CSS y tokens
`tokens.css` define `--soli-*` (superficies, bordes, texto, acento, semánticos, dimensiones, fuentes). `style.css` (137 KB) define el sistema anterior (`--bg`, `--panel`, `--line`, `--accent`…) y el estilo de todos los módulos. `header.css` es la barra superior. `polish.css` (0.15) unifica: el tema «Estudio» de `layout.js` asigna a `--bg…` los valores de `--soli-*`, y `--accent`/`--on-accent` los fija `layout.js` según el color elegido (⚙ → Color de acento). `body[data-view=score]` oculta biblioteca, efectos y separadores.

### 2.4 Ciclo de vida
1. `index.html` carga scripts en orden; `collab.js` decide modo (equipo/local) y muestra acceso o «Continuar».
2. Pantalla de inicio (`#splash`): el primer clic enciende el audio (política de autoplay de Chrome). Si falla algo, muestra el motivo con «Reintentar» y «Entrar de nuevo».
3. `Sonora.init` construye el estado, canales y biblioteca; cada módulo registra `SN.Views.<id> = { render, onKey?, modKeys? }`.
4. `commit()` guarda una instantánea (deshacer) y dispara autoguardado y parche al servidor.
5. Al cerrar o refrescar, `beforeunload` guarda lo pendiente; «Atrás» no sale de la app.

---

## 3. Funciones transversales

### 3.1 Barra superior (fila 1 y fila 2) — `css/header.css`, `js/layout.js`, `js/icons.js`, `js/tooltip.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-BAR-01 | Logo y nombre del proyecto con estado de guardado | «Sincronizado», «Guardando…», «Guardado hh:mm» solo con datos reales. | HECHO |
| F-BAR-02 | Transporte | Dos grupos: Inicio · Stop · Play · Rec · ▾ (ajustes de grabación) y Bucle · Metrónomo. Stop queda marcado parado; Play muestra pausa; al grabar se enrojece el display. | HECHO |
| F-BAR-03 | Display unificado | POSICIÓN (compás.tiempo.tick), TIEMPO, BPM (editable) y COMPÁS (selector). Ancho fijo; nunca se oculta. | HECHO |
| F-BAR-04 | Acciones | Deshacer, Rehacer, MIDI, Plugins, Remoto, Ajustes (⚙), Ayuda, Exportar WAV. | HECHO |
| F-BAR-05 | Navegación por grupos | Estudio (Arreglo, Mezcla, Editor, Máster, Partitura, Instrumento, Separar) · Obra (Producción, Diseño, Función) · Escenario (Live). Una sola marca para la vista activa; el número de la vista va en el tooltip. | HECHO |
| F-BAR-06 | Acciones de proyecto y equipo | ✦ Asistente · Nuevo · Abrir · ··· (Copias de seguridad, etc.) · estado de conexión · Escucha conjunta · Chat · Usuarios · conectados (sin incluirte) · tu cuenta. | HECHO |
| F-BAR-07 | Responsive | Ancho decreciente: se ocultan etiquetas de grupo → nombre del proyecto → MIDI/Plugins/Remoto/Ayuda pasan a «···» → Exportar solo icono → se oculta TIEMPO → la navegación se desplaza con borde desvanecido y la vista activa se centra sola. Paso «tight» para que quepan 11 módulos a 1280 px. | HECHO |
| F-BAR-08 | Teclado y accesibilidad | Tab recorre en orden visual con foco visible hacia dentro (2 px, acento). Todo botón solo-icono tiene `aria-label`. Tooltips propios a 400 ms con el atajo. | HECHO |
| F-BAR-09 | Atajos globales (`app.js:onKey`) | Espacio = Play/Pausa (o GO en Función); **1–9** cambian de vista (1 Arreglo, 2 Mezcla, 3 Editor, 4 Máster, 5 Producción, 6 Diseño, 7 Función, 8 Live, 9 Partitura); Ctrl+Z / Ctrl+Mayús+Z / Ctrl+Y deshacer-rehacer; Ctrl+D duplica clip; Supr/Retroceso borra clip; Inicio = ir al principio; R graba; L bucle; M metrónomo; S dividir en el cursor; E editar clip; +/− zoom; ? ayuda; Esc cierra ayuda y deselecciona; Alt+↑/↓ mueven la pista (Arreglo, Mezcla). Una vista puede reclamar teclas con `Views[v].onKey` (y `modKeys:true` para las combinadas con Ctrl). Las teclas se ignoran dentro de campos de texto. | HECHO |

### 3.2 Proyectos, guardado y copias — `js/collab.js`, `js/store.js`, `server/server.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-PRJ-01 | Nuevo proyecto | Vacío (una pista por categoría), en blanco o con la plantilla de la obra. Guarda copia antes. En equipo lo crea el administrador y todos pasan al nuevo (`POST /api/project/new`). | HECHO |
| F-PRJ-02 | Abrir / guardar `.soli` | Archivo con el estado y el audio; abre también `.sonora`. | HECHO |
| F-PRJ-03 | Autoguardado | Local: IndexedDB (`store.js`), «Continuar» al volver. Equipo: parches al servidor en <0,5 s. | HECHO |
| F-PRJ-04 | Copias automáticas | Cada 10 min si hubo cambios y siempre antes de crear/restaurar. Servidor: `server/data/backups` (últimas 48). Local: últimas 15. Se recuperan en ⋯ → Copias de seguridad. | HECHO |
| F-PRJ-05 | No perder trabajo | `beforeunload` pregunta y guarda; «Atrás» no sale; empezar otro proyecto encima de uno guardado pregunta y deja copia. | HECHO |
| F-PRJ-06 | Versión de ensayo | Guardar la lista de cues con nombre entre las copias. | HECHO |

### 3.3 Colaboración, cuentas y permisos — `js/collab.js`, `server/server.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-COL-01 | Cuentas | Primera cuenta = administrador (`POST /api/setup`). Contraseñas con sal + hash. Cookie `sonora_token`. | HECHO |
| F-COL-02 | Roles | admin, productor, musico, operador, oyente (tabla `ROLE_DEFAULTS` en el apéndice A3). | HECHO |
| F-COL-03 | Permisos por persona | `arrange, allTracks, createTracks, mix, master, production, show, upload`. Cada uno se activa por persona. El servidor valida y **revierte** el cambio no permitido en la pantalla del infractor. | HECHO |
| F-COL-04 | Sincronización | Parches por pista y por clave en <0,5 s. | HECHO |
| F-COL-05 | Presencia, chat y Escucha conjunta | Quién está en qué pista; chat del equipo; Play sincronizado entre quienes lo activen. | HECHO |
| F-COL-06 | Cambio de contraseña | `POST /api/me/password`. | HECHO |

### 3.4 Asistente con Claude — `js/assistant.js`, `server/assistant.js`
- Panel ✦ con consultas rápidas (qué falta para la función, receta de un sonido, ordenar un guion técnico adjunto con 📎, hoja de cues, plan de grabación, revisión de mezcla).
- Velocidad: Normal/Rápido/A fondo. «Incluir el proyecto» manda plan, pistas, efectos de clip y selección.
- Respuestas: Copiar / Descargar `.md`; historial por usuario en el navegador.
- Servidor: guarda la clave en `server/data/assistant.json`, solo el administrador la cambia; modelo Claude Opus 5.5 con reintento automático a un modelo de respaldo si se rechaza por seguridad. El SDK oficial se instala solo la primera vez con internet.
- Estado: **HECHO·SIN PRUEBA real contra la API** (las pruebas usan un servidor simulado `fake-anthropic.js`).

### 3.5 Control MIDI, celular y OSC — `js/midi.js`, `js/pads.js`, `js/remote.js`, `remote.html`, `server/server.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-MID-01 | Entrada Web MIDI | Teclas → Instrumento; pads → Pads; perillas → volúmenes. Preajuste AKAI MPK mini: pads canal 10 notas 36–51, perillas CC 70–77, sustain. | HECHO |
| F-MID-02 | Asignar y «Aprender» | Cualquier tecla/pad/perilla a cualquier función. Lo asignado **manda** sobre todo lo demás. Perillas absolutas o relativas. Más de 45 acciones de botón y 30 continuas (catálogo en el apéndice A7). | HECHO |
| F-MID-03 | Preajuste de fábrica | Pads A1–A8 efectos; B1–B8 GO, Fundir, Pánico, Play/pausa, Live ▶/■, Siguiente sección, Repetir, Parar pads; perillas K1–K8: máster, pista seleccionada, bus SFX, bus Ambiente, capas 1–2, volúmenes de Live. | HECHO |
| F-MID-04 | Celular | `remote.html` (página para el celular) controla GO, pads, secciones. Requiere el servidor. | HECHO |
| F-MID-05 | OSC entrante | Puerto UDP configurable (9000): `/sonora/go`, `/sonora/pad/1`, `/sonora/section/2`… (lista en el diálogo 📱). | HECHO |
| F-MID-06 | OSC saliente a la consola | `POST /api/console/send`; X32/M32 en el puerto 10023. Modo simulado solo registra. | HECHO·SIN PRUEBA con consola real |

### 3.6 Plugins y librerías de sonido — `js/plugins.js`, `js/extplug.js`, `js/sampler.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-PLG-01 | API de plugins JS | Efectos e instrumentos en Web Audio; 5 incluidos; instalar `.js` (ejemplo `plugins/ejemplo-eco-pingpong.js`). **Riesgo:** un plugin es código con acceso a la página. | HECHO |
| F-PLG-02 | Plugin externo (Kontakt, Komplete Kontrol, Spitfire/NKS) | Envía notas, sustain, pitch bend y rueda por MIDI a una aplicación externa; el audio vuelve por cable virtual (loopMIDI/IAC + VB-CABLE/BlackHole). «Medir latencia» y compensación al grabar. «Cómo conectarlo…» guía Windows/Mac. | HECHO·SIN PRUEBA con NI/Spitfire reales |
| F-PLG-03 | Librerías SFZ · SF2 · Decent Sampler | Zonas, capas de velocidad, round robin, lazos (también los del WAV), afinación, volumen, pan, ataque, relajación. Se guardan en el navegador (`EXT_KEY`). No abre `.nki` ni formatos cerrados. | HECHO |
| F-PLG-04 | Sampler «Mis sonidos» | Cromático (afina en todas las teclas; detecta la nota en el nombre: «Violin A4.wav»; multimuestra por cercanía) o Kit (un sonido por tecla desde C1). Ataque, relajación, volumen, bucle. Se guarda con el proyecto y se sincroniza (`sampler`). | HECHO |

### 3.7 Personalización — `js/layout.js`
Temas (Estudio, Escenario negro, Medianoche, Pizarra), color de acento (`#19b89a` por defecto; migración automática desde el violeta de la 0.14), zoom de interfaz (0,9/1/1,1/1,25), mostrar/ocultar biblioteca y panel de efectos, vistas visibles en la barra, rejilla de paneles movibles/redimensionables/plegables (Live) por usuario (`sonora_ui_<id>` en `localStorage`). «Restablecer todo». Hoy el color de categoría de pista usa colores fijos (no sigue el tema).

### 3.8 Donaciones y ediciones — `config.js`
`support.url`, `support.reminder` y `SonoraEdition.has()` existen pero están apagados. Ninguna función depende de un pago.

---
## 4. Módulos del grupo Estudio

### 4.1 Arreglo (`arrange`, tecla 1) — `js/app.js`, `js/clipfx.js`, `js/engine.js`
**Propósito.** Línea de tiempo multipista de clips de audio. Cada pista tiene una **categoría** (SC Score, ST Soundtrack, AMB Ambiente, FOL Foley, WAL Walla, VOZ, SFX) que la envía al bus de esa categoría.

| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-ARR-01 | Pistas | Crear (＋ Pista), renombrar (clic en el nombre), duplicar, eliminar con confirmación, activar/silenciar (botón numerado), Solo (S), armar para grabar (●), categoría (selector «SC/ST/AMB…»), volumen en dB, minivolumen y medidor. Las cabeceras están **a la derecha** (decisión de la 0.8). El nombre lleva un cuadrito con el color de la pista. | HECHO |
| F-ARR-02 | **Reordenar pistas** (0.14) | Arrastrar la cabecera o su asa ⋮⋮ (una línea marca el destino); Alt+↑/↓ con la pista seleccionada; menú ⋯: Subir, Bajar, Mover al inicio, Mover al final. Se deshace con Ctrl+Z y se sincroniza (`order`). | HECHO |
| F-ARR-03 | Clips | Arrastrar desde la biblioteca o soltar archivos; mover; **recortar** arrastrando los bordes; **fundidos** arrastrando las esquinas superiores; **dividir** en el cursor (S); **duplicar** (Ctrl+D, botón o Alt+arrastrar); **loop** (casilla «Repetir» + arrastrar el borde derecho); borrar (Supr); abrir en Editor (E o doble clic). | HECHO |
| F-ARR-04 | Línea de tiempo | Regla en compases, rejilla (Libre, 1/16, 1/8, 1/4, Compás), zoom (control o +/−), **región de bucle** (L), cabezal, saltar a un punto con clic. | HECHO |
| F-ARR-05 | Capas de efectos por clip | Pestaña **Clip** del panel inferior: volumen del clip (−40…+12 dB), fade in/out, loop, y «＋ Agregar efecto…»: Reverb de sala, Reverb catedral, Eco, Ecualizador, Filtro, Teléfono/radio, Distorsión, Chorus, Trémolo, Auto-pan y plugins instalados. Cada capa: **◉** activar/desactivar, **◀ ▶** orden, **✕** quitar. **No toca el audio**: se aplica al reproducir/exportar y solo afecta a ese clip (probado). | HECHO |
| F-ARR-06 | Efectos de pista | Pestaña **Pista**: EQ 3 bandas, Filtro, Saturación, Compresor, Delay sincronizado, Reverb, Chorus, etc.; se aplican después de los del clip. | HECHO |
| F-ARR-07 | Panel de efectos desplazable | El panel inferior es de scroll horizontal (la última tarjeta queda cortada hasta desplazar). | HECHO · mejora posible: indicador de desborde |
| F-ARR-08 | Biblioteca | Panel izquierdo: búsqueda, Importar (audio), 📁 Carpeta (cada subcarpeta = categoría), «Tempo» (ajusta loops al BPM), loops y FX generados, texturas, percusión, importados, grabaciones. Vista previa con ▶. Arrastrar a pista o ranura. | HECHO |
| F-ARR-09 | Estado vacío | Sin clips: tarjeta «El arreglo está vacío» con «Importar audio». | HECHO |
| F-ARR-10 | Edición no destructiva | Los originales no se modifican; las ediciones del Editor crean versiones. | HECHO |
| F-ARR-11 | **Exportar desde el Arreglo** (0.15.2) | «⤓ Exportar…» en la barra del Arreglo: **arreglo completo** (con máster), **todas las pistas por separado** (un ZIP o archivos sueltos), **solo una pista**, **por categoría**; rango **todo** o **solo la región del bucle**; **44,1/48 kHz**, **16 bits con dither TPDF, 24 bits o 32 flotante**. Botón ⤓ en cada pista (exporta solo esa con el último formato). Las pistas salen sin el máster. Recuerda las últimas opciones (`localStorage` `soli_arrexport`). `js/arrexport.js`. | HECHO (`test29`) |

**Datos.** Pista: `{id, createdBy, name, color, role, volDb, pan, mute, solo, fx, plugins[], clips[], slots[]}`. Clip: `{id, bufferId, name, start(beats), offset, duration, gainDb, fadeIn, fadeOut, …extra (loop, fxLayers…)}`. Los buffers de audio viven en `S.buffers` (no en el JSON) y se suben al servidor por hash.
**Límites.** `[POR VERIFICAR]` rendimiento con >100 pistas o clips muy largos; waveform se calcula con `computePeaks`.

### 4.2 Mezcla (`mixer`, tecla 2)
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-MEZ-01 | Canales de pista | Nombre, 6 insertos (EQ, Filtro, Saturación, Compresor, Delay, Reverb) con acceso a su tarjeta, pan (perilla), fader vertical con medidor y dB, M/S/● . | HECHO |
| F-MEZ-02 | Buses por categoría | SC, ST, AMB, FOL, WAL, VOZ, SFX: fader, medidor, mute. | HECHO |
| F-MEZ-03 | Máster | Tira «MÁSTER» (abre la vista Máster). | HECHO |

### 4.3 Editor de diseño sonoro (`editor`, tecla 3)
Edita por muestras un clip seleccionado (doble clic en el Arreglo). Cada operación **crea una versión** (barra **Versiones**: Original, Tono +2, Normalizado…; un clic vuelve a cualquiera; «↺ Volver al original»).

| ID | Operaciones (`data-op`) |
|---|---|
| F-EDI-01 | Rápidas: `crop` Recortar, `cut` Eliminar, `silence` Silenciar, `normalize` Normalizar, `fadeIn`, `fadeOut` |
| F-EDI-02 | Ganancia: `gainUp` +3 dB, `gainDown` −3 dB, `mono`, `phase` invertir fase, `dc` quitar DC |
| F-EDI-03 | Tono: `pt:±1/±2/±12` (conserva la duración, *phase vocoder* con enganche de fase, formantes opcionales), `pitchDown12`/`pitchUp12` (cinta) |
| F-EDI-04 | Voz: `vozNarrador`, `vozCelestial`, `vozTinieblas`, `vozFuera`, `denoise` (puerta de ruido) |
| F-EDI-05 | Efectos: `reverse`, `reverb` (imprimir), `reverseReverb`, `stutter` ×4, `lofi`, `loopify` (loop sin costura) |
| F-EDI-06 | Selección por arrastre en la onda, «Seleccionar todo», «Escuchar selección», espectro inferior. |
| F-EDI-07 | Estado vacío: «Ningún clip seleccionado» con botón «Ir al Arreglo». |
Estado: HECHO. Pruebas: `test3`, `test6`, `test10` (tono/formantes), `test-formant`.

### 4.4 Máster (`master`, tecla 4) — `js/app.js`, `js/engine.js`, `js/loudness.js`
Disposición tipo canal de mezcla (0.8).
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-MAS-01 | Inserts A–E | EQ máster (3 bandas), Saturación, Compresor de bus, Imagen estéreo, Limitador. Clic abre su ventana; **⏻** puentea sin perder ajustes (la exportación también lo respeta). | HECHO |
| F-MAS-02 | I/O y fader | Entrada «Mezcla», salida «Out 1–2»; fader vertical con medidores L/R; doble clic = 0 dB; Pico, RMS, Pico máx. | HECHO |
| F-MAS-03 | Presets | Plano, Cine, Tráiler, Streaming, Cálido, Ambiental (`PRESETS`). | HECHO |
| F-MAS-04 | Analizador de espectro | Sobre el bus máster. | HECHO |
| F-MAS-05 | **Loudness (LUFS)** | «Medir loudness»: LUFS integrado (EBU R128), pico real y rango; objetivos: streaming −14, voz −16, sala −18, cine −23; «Ajustar salida» corrige la ganancia. Orden de señal: ganancia → limitador → techo (ninguna muestra supera el techo; corregido en 0.5). | HECHO |
| F-MAS-06 | Exportar | Mezcla máster (WAV) con la cadena del máster; **stems por pista** y **stems por categoría** salen **sin** el máster (pasan por su canal y su bus). «Exportar WAV» en la barra. Desde 0.15.2 también desde el Arreglo (F-ARR-11). | HECHO |

### 4.5 Partitura (`score`, tecla 9) — `js/score-core.js`, `js/score-synth.js`, `js/partitura.js`, `js/pianoroll.js`, `js/scoreview.js`, `js/score-worker.js`, `vendor/verovio/`
**Propósito.** Crear y editar música al detalle (piano roll) e **importar/exportar MIDI y MusicXML**, con vista de partitura. Tres vistas de la misma música: **Piano roll**, **Partitura**, **Dividida**.

#### 4.5.1 Modelo y formatos
- **Tiempo:** enteros, **PPQ = 20160** (D-05).
- **Pieza (`.soli-pieza`, JSON canónico):**
```json
{ "formato":"soli-pieza","version":1,"ppq":20160,"seq":0,
  "meta":{"titulo":"","compositor":"","motivo":"","variante":"","notas":"","usadoEn":""},
  "mapaTempo":[{"tick":0,"bpm":120}], "mapaCompas":[{"tick":0,"num":4,"den":4}], "mapaTonalidad":[], "marcadores":[],
  "pistas":[{"id":"p1","nombre":"Pista 1","color":"#8b6cff","mute":false,"solo":false,"bloqueada":false,
    "instrumento":{"tipo":"gm","programa":0,"banco":0},"canal":0,"volumen":100,"pan":0,
    "transposicion":{"semitonos":0,"octava":0},"pentagramas":1,"claves":[],
    "notas":[],"eventosCC":[],"pitchBend":[],"presion":[],"cambiosPrograma":[]}] }
```
  `seq` cambia en cada edición y **no entra en el hash** (`SoliScore.hash`).
- **Comandos** (`cmdNotes`, `cmdSet`, `cmdAddTrack`, `cmdRemoveTrack`, `cmdMoveTrack`, `composite`) con **historial** sin límite en la sesión; un arrastre = una transacción.
- **Algoritmos:** quantize (fuerza, ventana, swing), humanize, legato, staccato, transpose, invert, retrograde, scaleTime, resolveOverlaps, changeMode (mayor↔menor).
- **MIDI SMF** formatos 0/1 (rechaza SMPTE y formato 2); resoluciones probadas: 96, 120, 240, 384, 480, 960, 1000, 1920 PPQ.
- **MusicXML 4.0 partwise:** ligaduras, tresillos, acordes, voces, 2 pentagramas, instrumentos transpositores, cambio de octava de clave, dinámicas→velocity. Lector XML **propio** (sin `DOMParser`, que no existe en Workers; ignora DOCTYPE y entidades externas). `.mxl` con ZIP propio + `DecompressionStream('deflate-raw')`. Rechaza `score-timewise`.
- **`decompose`:** parte duraciones en figuras legibles (lista `CANDS`), completando hasta el siguiente pulso antes de usar figuras mayores.

#### 4.5.2 Funciones
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-PAR-01 | Importar | `.mid .midi .musicxml .xml .mxl .soli-pieza` (≤20 MB), botón o arrastrar. Informe: importado / aproximado / ignorado / avisos (guardable). Reemplaza la pieza en blanco inicial. | HECHO |
| F-PAR-02 | Piano roll | Herramientas Lápiz P, Pincel B, Seleccionar E, Borrar D, Cortar C, Unir J. Ratón: derecho borra; Mayús+arrastrar copia; Alt sin cuadrícula; Ctrl+arrastrar selecciona; rueda desplaza; Ctrl+rueda zoom H; Alt+rueda zoom V. Canvas con iteración binaria de notas visibles y mapa de píxeles para notas finas (100 000 notas ≈ 5 ms/cuadro). | HECHO |
| F-PAR-03 | Cuadrícula | Libre, 1 compás…1/64; normal, con puntillo, tresillo, quintillo, septillo; respeta cambios de compás. | HECHO |
| F-PAR-04 | Edición | Cuantizar (Q; Ctrl+Q rápido) con vista previa; Humanizar, Legato, Staccato, Superposiciones; **Variaciones**: transponer ±1, ±octava, ×2, ×½, inversión, retrógrado, mayor/menor. Teclas: ↑/↓ transponen (Mayús=octava), ←/→ por cuadrícula (Mayús=tick), Ctrl+C/X/V/D/A. | HECHO |
| F-PAR-05 | Carriles | Velocity (+ «Escalar %»), CC1, CC7, CC10, CC11, CC64, pitch bend, presión (+ «Reducir puntos»), **Tempo** (Mayús+arrastrar = rampa). | HECHO |
| F-PAR-06 | Regla | Clic = ir; arrastrar = bucle; botón derecho = marcador, tempo, compás, tonalidad. | HECHO |
| F-PAR-07 | Vista | Fantasmas (otras pistas; doble clic para ir a su pista), color por pista/velocity/voz, resaltar y **bloquear a una escala**, inspector numérico (inicio, duración, tono, velocity, voz, pentagrama), deletreo ♯/♭/auto. | HECHO |
| F-PAR-08 | Grabar y paso a paso | ● / R desde teclado MIDI con cuenta atrás, metrónomo, cuantizar al grabar (opcional); paso a paso con MIDI, teclado en pantalla o A W S E D F T G Y H U J K. Hooks `SoliPT.midiNote/midiCC` en `midi.js`. | HECHO·latencia con el teclado del usuario **no medida** (L-05) |
| F-PAR-09 | Partitura | Verovio en Worker → SVG: claves (también 8va), armaduras, alteraciones, ligaduras, tresillos, voces, 2 pentagramas, transpositores. Panorama o páginas, tamaño, transposición solo de la vista, sonido real o escrito. Clic en nota ↔ selección en piano roll (mismo `id`). Resalta lo que suena y sigue el cabezal. Exporta SVG; PDF con «Imprimir». | HECHO |
| F-PAR-10 | Entrada de notas (N) | Estilo MuseScore: A–G, 1–7 duración (5 = negra), «.» puntillo, 0 silencio, Mayús+letra acorde, «+» ligadura, ↑/↓ semitono (Ctrl octava), Alt+1–4 voz. | HECHO |
| F-PAR-11 | Sonido | GM sintetizado (percusión canal 10), SoundFont `.sf2` del usuario (reusa `SonoraExt.parseSf2`), salida por bus Score o pista del Arreglo con sus efectos. Planificador con 2,5 s de adelanto: el audio sobrevive 2 s de interfaz bloqueada. | HECHO |
| F-PAR-12 | Exportar | MIDI (formato 1, 960 PPQ por defecto), MusicXML 4.0, `.mxl`, `.soli-pieza`. | HECHO |
| F-PAR-13 | Congelar a audio | WAV 48 kHz / 24 bits (`OfflineAudioContext`), completo o un archivo por pista; queda en la biblioteca (categoría «Partitura») y opcionalmente en una pista del Arreglo. Medido: nota 1 a 0,04 ms; 60/90 BPM y con cambio de tempo ±0,04 ms. | HECHO |
| F-PAR-14 | Guardado | Las piezas viajan en `partitura` (servidor y autoguardado) y se recuperan sin sonar solas. Cada pieza lleva motivo, variante y «usado en» (p. ej. C1 ↔ SFX-02-01). | HECHO |
| F-PAR-15 | Barra de herramientas del piano roll | Fila 1: herramienta · cuadrícula · vista (color, fantasmas, ajustar). Fila 2: edición (Cuantizar…Superposiciones) · Variaciones · Escala. | HECHO (0.15) |
| F-PAR-16 | Estado vacío | «Esta pieza no tiene notas» con «Importar archivo» y «Entrada de notas (N)». | HECHO |

**Límites conocidos (ver §10b):** sin VST/AU; sin maquetación profesional de páginas ni partes extraídas; dinámicas, letra, reguladores y ligaduras de expresión se **informan como ignorados** al importar y no se editan; repeticiones y casillas 1.ª/2.ª se reproducen sin repetir; no abre `.mscz` ni `.sib` (el intercambio con MuseScore/Sibelius es por MusicXML).
**Pruebas:** `test_core` (núcleo), `test23` (UI/Verovio/piano roll), `test24` (audio, UI bloqueada, notas colgadas, autoguardado, rendimiento), `test22`. Con `music21` se contrastó el MIDI original y el exportado.

### 4.6 Instrumento (`instrument`) — `js/instrument.js`, `js/sampler.js`, `js/kits.js`, `js/pads.js`, `js/extplug.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-INS-01 | Sonidos sintetizados | Pad cálido y otros (9 base), con filtro, resonancia, ataque, caída, sostén, relajación, volumen. | HECHO |
| F-INS-02 | **Metales** (0.12) | Trompeta, trompeta con sordina, fliscorno, trombón, corno, tuba, sección. Brillo según la fuerza; ataque con «labio» y soplo; vibrato tardío; rueda CC1 añade vibrato. Registro real (teclas fuera de registro apagadas, aviso). **Nota escrita vs que suena** («Suena Si♭4 · se escribe Do5»). | HECHO |
| F-INS-03 | Arpegiador | Modos (ascendente…), velocidad (1/8…), octavas, duración, swing, Latch; sincronizado al BPM. | HECHO |
| F-INS-04 | Entrada | Teclado en pantalla, teclado del computador (A W S E D F T G Y H U J K; Z/X cambian octava) o MIDI. Todo pasa por la pista destino (efectos y bus). | HECHO |
| F-INS-05 | Grabar en la pista | «● Grabar en la pista» graba **audio y notas**; cada toma se exporta a MIDI (como suena o **transportada** para el intérprete). | HECHO |
| F-INS-06 | Mis sonidos / Plugin externo / SFZ-SF2-DS | Ver F-PLG-02…04. | HECHO |
| F-INS-07 | **16 pads** (2 bancos de 8) | Respuesta a la fuerza. «Cargar kit…» (Batería, Percusión orquestal, Efectos de obra) en banco A, B o los 16; «y en las teclas» (C1 = primer pad); 4 capas con volumen; Asignar; MIDI. Los sonidos de Diseño se mandan con «→ Pad…». Cargar kit se deshace. | HECHO |

### 4.7 Separar (`stems`, grupo Estudio) — `js/stems.js`, `js/dsp.js`, `js/convert.js`, `server/server.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-SEP-01 | Entrada | mp3, wav, m4a, flac, ogg, mp4 (usa el audio del video); arrastrar o elegir. Muestra BPM, tonalidad y duración detectados. | HECHO |
| F-SEP-02 | Separación | **Rápida** (en el navegador: voz, batería, bajo, otros), **IA 4 pistas**, **IA 6 pistas** (+ guitarras, piano), **IA Completa** (voz principal, coros, batería, bajo, guitarras, piano, vientos, otros) con Demucs y audio-separator en la PC del servidor (`POST /api/separate`, barra de progreso). Se instala con `instalar-separacion-ia`. Variables: `SONORA_*_MODEL`. | HECHO·la IA real **no se probó en esta sesión** (se usan `fake-demucs`/`fake-separator`) |
| F-SEP-03 | Mezclador de práctica | Una fila por instrumento con onda, M, S, volumen, pan; clic en la onda salta. Barra fija: reproducir, línea de tiempo, **Tono −/+**, **Tempo en BPM** (campo editable con BPM entero, botones −5 −1 +1 +5, límites 0,5×–1,5× del original; el BPM original detectado se puede corregir con «orig. N»; sin BPM detectado, pasos de 1 % y 5 %), **Voz natural** (formantes) y **Original**. Al separar con tono/tempo cambiado, las pistas nuevas salen ya ajustadas (0.15.1). | HECHO (`pruebas/test26.js`) |
| F-SEP-04 | Exportar… | **Todas las pistas** en un ZIP (una sola descarga) o como archivos sueltos; **solo una pista** (menú «Solo una pista» o botón ⤓ en cada fila); mezcla con tus niveles; → Live, → Arreglo, biblioteca. Los nombres llevan tono y BPM (`Canción - Voz 110bpm.wav`). | HECHO (`pruebas/test26.js`) |
| F-SEP-05 | **Convertir MP3 → WAV** | Archivo, varios o carpetas (con subcarpetas); conserva la frecuencia original (o 44,1/48 kHz); 16 bit con dither, 24 bit o 32 flotante; guarda en carpeta «WAV» junto al original, en carpeta elegida, ZIP o descarga; local, sin subir nada; archivos dañados se marcan y se sigue; opcional M4A, AAC, OGG, OPUS, FLAC, AIFF. Termina con «✓ Listo: N archivos…». | HECHO |
| F-SEP-06 | Límites | Violines y cuerdas quedan en «Otros» (sin modelo libre fiable; `SONORA_STRINGS_MODEL`). Coros mejor si hay armonía o pan. Método rápido solo con voz centrada. | L-07 |

---
## 5. Módulos del grupo Obra

### 5.1 Producción (`production`, tecla 5) — `js/production.js`, `js/obra-template.js`, `js/script-import.js`
**Propósito.** Plan de producción de la obra **«Se nos ha dado un niño» (Obra navideña 2026)**, transcrito del *guion técnico musical v3*: 78 sonidos (leitmotivs, AMB-01…11, ST-00…20, TR-01…03, VOZ, y las cues FX que llevan pista).
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-PRO-01 | Tablero | Progreso global («0 de 78 sonidos listos»), tarjetas por categoría (Score·Leitmotivs 0/4, Ambientaciones 0/11, Soundtracks 0/21, Cortinillas 0/3, Voces y narración 0/2, Efectos 0/37), búsqueda por código/nombre/escena, filtro por estado. Cada sonido: estado (pendiente → listo), responsable, audio vinculado, receta ✦, arrastrar un sonido de la biblioteca, «⇐ Clip», «→ Arreglo». | HECHO |
| F-PRO-02 | Pestañas | Tablero · Escenas (mapa) · Lista de cues · Leitmotivs (y su evolución) · Decisiones pendientes · Guía para empezar. | HECHO |
| F-PRO-03 | **Importar guion técnico** | Lee `.docx`, `.txt`, `.md` y arma escenas, catálogos y cues (`script-import.js`). | HECHO·sin pruebas con el guion real original `[POR VERIFICAR]` |
| F-PRO-04 | Recetas ✦ | Sugerencias de generador, capas y valores, a partir de la descripción de cada sonido. Son **sugerencias**, no parte del guion. | HECHO |
| F-PRO-05 | Banner de inicio | Tres pasos (elige un sonido, pulsa ✦ Diseñar o Generar, márcalo Listo) con «Entendido» y «Ver la guía completa». | HECHO |
| F-PRO-06 | «Listo» y vinculación | Lo que está **Listo y vinculado** suena en la vista Función. | HECHO |
**Material pendiente del propietario:** el guion técnico JSON de la Escena I (`Escena_I_guion_tecnico.json`), modelo de consola y número de canales de la interfaz (ver L-20 y P-03 en §10b).

### 5.2 Diseño (`design`, tecla 6) — `js/production.js`, `js/sfxgen.js`, `js/soundai.js`, `js/realsound.js`, `server/soundai.js`, `server/freesound.js`
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-DIS-01 | Generadores procedurales | 28 generadores sin internet: ambientes (viento, noche/grillos, fogata, lluvia, sala de piedra con los 3 estados de AMB-01, templo, interior cálido, animales de establo), walla (multitud, susurros, risas procesadas), foley (pasos, golpes en la puerta, herramientas y madera, pergaminos y libros, agua y tela), celestial (aparición, desaparición, destello), latidos, rugidos, espadas, choque con corte seco… con capas y perillas. | HECHO |
| F-DIS-02 | **Más real** | Por sonido: **Grabación real (Freesound.org)** (búsqueda armada desde el sonido y sus perillas; escuchar; «Usar»; el crédito nombre/autor/licencia se guarda en el plan para el programa de mano) · **Con IA (ElevenLabs)** · **Sintético** (plegado). Clave de Freesound solo en el servidor (`server/data/freesound.json`). | HECHO·APIs reales **no probadas** (servidores simulados `fake-freesound`, `fake-eleven`) |
| F-DIS-03 | ✦ **Sonido con IA** | Describe el sonido; ElevenLabs lo crea (1–3 tomas, hasta 30 s, bucle, Libre↔Literal). «✦ Mejorar con Claude» convierte la descripción en prompt en inglés (requiere asistente). ≈40 créditos/s. Clave en `server/data/soundai.json`. | HECHO·ídem |
| F-DIS-04 | Narración | Teleprompter con el texto de Isaías; grabar tomas; procesos de voz (narrador, celestial, tinieblas, fuera de escena); voz de referencia del sistema. | HECHO |
| F-DIS-05 | Destinos | «Asignar a la obra», «Guardar en biblioteca», «→ Arreglo», «→ Pad…». | HECHO |

### 5.3 Función (`show`, tecla 7) — `js/cueengine.js` (motor de cues), `js/launcher.js` (lanzador por capas), `js/pads.js`
**Propósito.** Reproductor de cues para teatro y presentaciones, basado en la especificación «Soli · Cue Engine para teatro» (inspirada en Show Cue Systems). **Live** es para la banda; **Función** es para la obra.

**Modelo de cue** (normalizado por `cueFrom`):
```json
{ "id":"FX-01","code":"FX-01","effect":"descripción","scene":"I","page":"","trigger":"disparo","when":"",
  "enabled":true,"exclusive":false,"confirm":false,"exec":"Pista|Vivo|Mixto",
  "act":{"type":"manual|auto|hotkey|callable|marker", "...":"ref/point/delay (auto) · key/mode/bank (hotkey) · params[{name,def}] (callable) · ref/marker (marker)"},
  "subs":[ {"type":"audio","file":"","startAt":0,"endAt":0,"fadeIn":0,"fadeOut":0,"curve":"lin|log",
            "loop":{"on":false,"start":0,"end":0,"count":0},"outs":[{"zone":"frente","db":0,"pan":0}],
            "lowDb":null,"rel":0,"after":"cue|prev","src":"own"},
           {"type":"sfr","action":"stop|fade_out_stop|release_loop|hibernate|fade_out_hibernate|resume|panic","target":{"kind":"cue|prev|allPrev|all|except|role","codes":[]}},
           {"type":"level","target":{},"db":0,"pan":null,"dur":0,"curve":"lin|log","rel":0},
           {"type":"xfade","out":"","in":"","dur":3,"rel":0},
           {"type":"goto","cue":"","play":false,"rel":0},
           {"type":"call","cue":"","args":["","","",""],"rel":0},
           {"type":"send","proto":"osc|midi","msg":"","params":[],"rel":0},
           {"type":"action","...":"acción de Soli (p. ej. Live)"},
           {"type":"note","kind":"note|memo","text":""} ],
  "bank":"","loc":"","recipe":null,"asset":null,"bufferId":null,"levelDb":0,"fadeIn":0,"fadeOut":0,"loop":false,"auto":false,
  "notes":"","status":"pendiente","owner":"","_v":2 }
```
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-FUN-01 | Lista de cues | Tabla con columnas elegibles (CUE, ESC., DISPARO·DESCRIPCIÓN, ACTIVACIÓN, ZONAS, DUR.), buscar (Ctrl+F), «+ Cue», importar, imprimir, copiar/pegar, arrastrar para reordenar, edición en grupo, **renumerar** (actualiza referencias), deshacer. | HECHO |
| F-FUN-02 | Sub-cues | audio · control de otras cues (stop, fade-out y stop, soltar bucle, hibernar, reanudar, **PÁNICO**) · nivel · crossfade · ir a · invocar · envío a la consola (OSC/MIDI) · acción de Soli · nota/memo. | HECHO |
| F-FUN-03 | Activación | Manual (GO); auto-start (tras el inicio, tras el final o X s antes del final de otra cue, con retardo); tecla rápida (disparo, alternar, mientras se mantiene); invocable (hasta 4 parámetros, `$nombre`); marcador de otra cue. | HECHO |
| F-FUN-04 | Audio de cue | Inicio/fin, fades lineal o log, **bucle sin costura** (vueltas o infinito) y **soltar bucle**, nivel y pan **por zona**, nivel bajo diálogo, envolvente, inicio relativo o «al terminar el audio anterior» (stinger + cama con un GO). Los archivos no se modifican. | HECHO |
| F-FUN-05 | Zonas | Frente, sub, laterales, atrás, arriba. En estéreo se mezclan en 1‑2; con interfaz de más canales (o X32 por USB) cada zona sale por sus canales (mapa editable). Máster con mute y dim; medidores peak y RMS por zona. | HECHO·**salida multicanal real sin probar** `[POR VERIFICAR]` (L-03) |
| F-FUN-06 | Estados | en espera, agendada, sonando, fundiendo, en pausa, hibernando, terminada, omitida, deshabilitada, error — con color e icono. | HECHO |
| F-FUN-07 | Operar | Espacio = GO; Enter = Go selected; S = Omitir; Esc = **STOP ALL** (rampa 8 ms); Mayús+Esc = Fade All (1 s); Ctrl+U = pausa/reanudar todo; Ctrl+Espacio = GO sobre exclusiva; ↑↓ Inicio Fin mueven la espera; Num +/−/* y Mayús+Num − = máster ±2 dB / 0 dB / mute; Alt+1…8 = banco de teclas. | HECHO |
| F-FUN-08 | Modos y protecciones | **Modo función** (bloquea edición) / **ensayo** (permite). Cues **exclusivas** (bloquean GO) y con **confirmación** (dos GO). Cues **en vivo** como alerta con botón de respaldo. Protección contra doble GO. | HECHO |
| F-FUN-09 | Teclas (Quick Hits) | Panel con volumen, repetir y parar; avisa de teclas repetidas o que chocan con atajos. | HECHO |
| F-FUN-10 | Avisos | Archivo faltante, pico > −1 dBFS, dispositivo desconectado, audio detenido, pérdida de foco del teclado (barra roja). Banner «N cue(s) sin audio todavía». | HECHO |
| F-FUN-18 | **Recuperación tras recargar** (0.15.2) | La cue **en espera** se guarda en el proyecto (`showCfg.standby`); al recargar o volver a abrir queda en espera la misma y **no se dispara nada solo** (aviso «Función recuperada… No se disparó nada» y entrada en el registro). Los audios enlazados por nombre se fijan por id (`sub.bufferId`) para que se guarden y se descarguen. | HECHO (`test28`) |
| F-FUN-11 | Registro | Todo lo ocurrido, exportable a **CSV**; tiempos de la función, de la escena y lo que resta a la cue. | HECHO |
| F-FUN-12 | Consola | Modo **simulado** (solo registra) u OSC real (`/api/console`, `/api/console/send`). GO, STOP ALL, Fade All, etc. asignables a AKAI y celular. | HECHO·consola real sin probar |
| F-FUN-13 | Importar | Guion técnico JSON (campos `id, descripcion, escena, pagina, disparo, activacion, subcues…`) o CSV (separador `,` o `;`). Enlaza archivos por nombre con los sonidos del plan o la biblioteca. Modo reemplazar o añadir/actualizar por código. | HECHO |
| F-FUN-14 | Versión de ensayo | Guardar la lista con nombre entre las copias. | HECHO |
| F-FUN-15 | **Lanzador por capas** (pestaña «Lanzador», antigua Sesión) | Una capa por pista (Score, Soundtrack, Ambientes, Foley, Walla, Voz, SFX) × columnas por escena. Clic dispara/para con fundido; ▶ de columna dispara todas; por capa: volumen, M, ✕; clic derecho: volumen, fade in/out, bucle; «Más… → Llenar con los sonidos del plan». Fundir todo (Esc) y PÁNICO (Mayús+Esc) también lo detienen. | HECHO |
| F-FUN-16 | Pestañas del inspector | Inspector · Teclas · Salidas · Registro; ayuda de atajos visible. | HECHO |
| F-FUN-17 | Layout (0.15) | Botones de control en cuadrícula adaptable; ya no se salen del panel. | HECHO |
**Pruebas de aceptación (de la especificación), pasan en el navegador:** 12 sonidos a la vez con fades sin clics ni bloqueos; con la interfaz congelada 5 s un auto-start de +4 s sonó a <1 ms; 100 auto-starts con error <1 ms; bucle exacto a la muestra; Escena I (fade-in 8 s, BOOM que corta la crecida, eco, crossfade 6 s, stinger + cama); tras PÁNICO silencio real (<−90 dBFS); omitir dos cues no rompe el siguiente auto-start. (`test18`, `test19–21`.)

---

## 6. Escenario: Live (`live`, tecla 8) — `js/live.js`, `js/keypads.js`, `js/pads.js`, `lab/live-bench.html`
**Propósito.** Reproductor de secuencias para la banda (estilo Playback/Ableton), con un solo reloj de audio.

**Modelo.** `S.live = { songs[], current, settings, guideVoices }`. Canción: `{id, name, bpm, sig, key, tracks[{id,name,bufferId,bus,vol,mute,solo,pan,afinable}], sections[{id,name,bar,notes,infinite}], arrangement{name,order,semis,tempoDelta}, arrangements[], transition{type,secs}, pad{mode}, midi[], automations[], notes, master, renders{}, _v:2}`. Buses: Click, Guía, Pad, Música, Voces, FX, Ambiente, Aux (80 % por defecto; zona sala o monitor).
| ID | Función | Comportamiento | Estado |
|---|---|---|---|
| F-LIV-01 | Motor | Reloj de audio único; un Worker despierta al planificador cada 20 ms; cada salto, loop o cambio de sección se **agenda una sección antes**; crossfades de 8 ms sin clic. Probado congelando la página 1,5 s durante un salto. | HECHO |
| F-LIV-02 | Setlist y canciones | Agregar canciones desde Separar o el Arreglo; BPM; secciones («+ Marcar aquí» o por compás); mapa con notas y loop infinito por sección; **Arreglo** (orden con repeticiones, ‹ › −) y **arreglos con nombre**. | HECHO |
| F-LIV-03 | Saltos | Clic en sección = EN COLA (parpadea); Return confirma, Esc cancela; cae al final de la sección, próximo compás o próximo tiempo. L = repetir una vez (contador); I = loop infinito; F = fade; Pausa guarda posición; Stop vuelve al inicio y cancela la cola. | HECHO |
| F-LIV-04 | Teclas | Espacio play/pausa; Return/Esc; ←/→ mover salto; Mayús+←/→ canción anterior/siguiente; 1–9 selecciona canción (no interrumpe); Mayús+número crossfade a esa canción (2 s para cancelar); P pad on/off. | HECHO |
| F-LIV-05 | Tono y tempo | −6…+6 semitonos y ±20 BPM (decimales). **⚙ Preparar** pre-renderiza sin tocar originales: **Rubber Band** si existe (Python `pedalboard` o FFmpeg con `rubberband`), si no el motor de Soli. Sin preparar, la canción no arranca. Batería/percusión no se transponen (casilla ♯). | HECHO·Rubber Band real **no probado** |
| F-LIV-06 | Click y guía | Click del motor (madera, digital, cencerro, aro; subdivisiones; acento; cuenta); si la canción trae click grabado suena uno de los dos. **Guía dinámica:** cada sección anuncia la siguiente con un clip un compás antes (voz grabada de 1,5 s o clip elegido); si no cabe, no suena y la música no espera; sin grabar, dos tonos de aviso. | HECHO |
| F-LIV-07 | Salida | **Salida dividida** (guía a un lado, secuencia mono al otro) = ruta B1 por defecto; rutas A (canales discretos) y B2 (dos interfaces) dependen del banco de pruebas. Ventana 🎧 de salida/click/guía. | PARCIAL (A y B2 sin medir en hardware) |
| F-LIV-08 | Transiciones | Al terminar: parar, activar siguiente, mantener, **AutoLink**, **Sobreponer**, **Crossfade** (potencia constante). | HECHO |
| F-LIV-09 | Pads de tonalidad (`keypads.js`) | 12 tonalidades; tocar otra cruza en fundido, la misma apaga. **Timbres renderizados estilo adoración** (capas desafinadas que respiran, coro, shimmer de octavas, reverb de catedral, bucle de 20 s sin costura): Adoración (cálido), Shimmer, Aire, Cuerdas suaves, Profundo, Órgano suave, Teclas ambiente; raíz+quinta+octava (sin tercera). Volumen, fundido 0,2–10 s, tono, octava. «Seguir la tonalidad de la canción»; «Mi sonido» (se afina a las 12). Asignables al AKAI. Se preparan en segundo plano al abrir Live. | HECHO·oído real del propietario **pendiente** |
| F-LIV-10 | Pads por canción | manual, con la canción, solo intro, solo final o mantener entre canciones. | HECHO |
| F-LIV-11 | Automatizaciones | Por compás, instantáneas o graduales (N compases), sobre volumen o silencio de cada bus; al saltar, la mezcla queda en el estado correcto. | HECHO |
| F-LIV-12 | Cues MIDI de salida | Nota, CC o programa en 8 buses con nombre (Letras, Luces 1 y 2…), con puerto, canal y compensación; se disparan en cada repetición, una vez, al entrar o al salir. | HECHO·sin hardware real |
| F-LIV-13 | **Modo Escenario** | Pantalla grande y oscura: metrónomo visual, secciones grandes, tiempo de canción y setlist, siguiente canción, notas del operador y acciones rápidas (silenciar click, bajar música, fade, detener todo); mantiene la pantalla encendida. | HECHO |
| F-LIV-14 | **Stage Lock** | Mientras suena no se edita ni reordena; se desbloquea con confirmación; **PÁNICO** nunca se bloquea. | HECHO |
| F-LIV-15 | **PÁNICO** (dos pulsaciones) | Corta Live, Función y pads a la vez. | HECHO |
| F-LIV-16 | **✓ Check Show** y **⤓ Registro** | Verifica archivos faltantes, stems de distinta duración, tono/tempo sin preparar, memoria, salida y MIDI. El registro guarda todo lo ocurrido. | HECHO |
| F-LIV-17 | Función ↔ Live | Una cue de Función puede tocar una canción de Live, saltar de sección, loop, fade o stop. | HECHO |
| F-LIV-18 | Pestañas | Edición · Escenario · Mapeo MIDI. Paneles movibles/plegables (⠿, ▯▭▬, ▾). | HECHO |
| F-LIV-19 | **Banco de pruebas Fase 0** (`lab/live-bench.html`) | T1 canales, T2 loop de 8 compases a 66 BPM (desvío 0 muestras), T3 memoria (24/48 stems de 5 min), T4 segundo plano, T5 MIDI, T6 dos salidas, T7 inventario (Node, Python, Rubber Band). «Copiar informe» da un JSON con la ruta recomendada A / B1 / B2. | HECHO·**sin informe real del equipo del propietario** (L-03) |

---

## 7. Servidor — `server/server.js` (737 líneas), `server/assistant.js`, `server/soundai.js`, `server/freesound.js`
- **Qué hace:** sirve estáticos con tipos MIME y caché; cuentas y sesiones; documento de proyecto (`project.json`) con parches por clave y por pista; audio por hash (`/api/audio/<hash>`); copias; WebSocket `/ws` (mensajes `patch`, `presence`, `chat`, `transport`, `control`, `ctlstate`, `cue`); OSC UDP entrante y saliente; consola; separación (procesos hijos Demucs/audio-separator con progreso); render Rubber Band (`/api/live/render`, `/api/live/render-info`); laboratorio (`/api/lab/inventory`).
- **Persistencia:** `server/data/` → `users.json`, `sessions.json`, `settings.json`, `project.json`, audio, `backups/`, `assistant.json`, `soundai.json`, `freesound.json`.
- **Seguridad (descripción, no auditada por terceros):** contraseñas con sal + hash; cookie `sonora_token`; validación de permisos **en el servidor** por clave y pista; claves de API solo en el servidor; el administrador es el único que cambia claves, consola y ajustes. Riesgos que los evaluadores deben revisar: ver L-10 y §10.
- **Variables de entorno, rutas y roles:** apéndice A3.

---
## 8. Modelo de datos

### 8.1 Documento de proyecto (sincronizado y guardado)
`docNow()` en `js/collab.js` arma el documento; `project.json` del servidor lo guarda con una versión. Las claves sincronizadas son `SYNC_KEYS`.
```json
{ "bpm":100, "sig":4,
  "tracks": { "<id>": { "id":"","createdBy":"","name":"","color":"#8b6cff","role":"score|soundtrack|amb|foley|walla|voz|sfx",
                        "volDb":0,"pan":0,"mute":false,"solo":false,"fx":{},"plugins":[],"clips":[],"slots":[] } },
  "order": ["<id>", "..."],
  "master": {}, "buses": {}, "production": {}, "live": {}, "pads": {}, "sampler": {}, "funcion": {}, "partitura": {} }
```
- `production`: plan de la obra (escenas, catálogos, cues con estado, responsable, receta, activo vinculado, créditos de Freesound).
- `funcion`: configuración y lista de cues del motor (`cues[]`, zonas con canales, consola, banco de teclas).
- `live`: ver §6. `pads`: 16 pads `{label, action, arg, color, mode, role, vol, layer, choke, fade}`. `sampler`: modo, sonidos, ataque, relajación, bucle.
- `partitura`: piezas (formato de §4.5.1).
- El audio (`S.buffers`) **no** va en el documento: se sube a `/api/audio/<hash>`.
- Copias: `server/data/backups/*.json` (equipo) o IndexedDB (local).

### 8.2 Almacenamiento local
IndexedDB (`store.js`: autoguardado, librerías SFZ/SF2 de `extplug.js`); `localStorage`: `sonora_token`, `sonora_ui_<userId>` (personalización y rejilla de paneles), `sonora_launches`, `sonora_intro_off`, historial del asistente, ajustes de grabación y de plugins (apéndice A5).

---

## 9. Requisitos no funcionales (estado medido y no medido)

| ID | Requisito | Estado |
|---|---|---|
| NF-01 | **Exactitud de tiempo del audio** | Medida en Python: Partitura congelada ±0,04 ms a 60/90 BPM y con cambio de tempo; auto-starts de Función <1 ms; bucles exactos a la muestra. |
| NF-02 | **Resistencia a bloqueos de la interfaz** | Probada: 5 s bloqueada (Función), 1,5 s en un salto (Live), 2 s (Partitura): sin huecos. |
| NF-03 | **Sin notas colgadas** | Probado en Partitura (borrar, saltar, parar, cambiar de pieza). |
| NF-04 | **Rendimiento de Partitura** | 100 000 notas importan en 0,3–0,5 s (Worker), pausas de UI hasta ~0,15 s; 50 000 notas en pantalla ≈ 5 ms/cuadro (Chromium sin GPU). |
| NF-05 | **Rendimiento general** | `[POR VERIFICAR]`: proyectos con muchas pistas/clips largos; memoria con 24–48 stems de 5 min (el banco T3 lo mide en el equipo del usuario, sin informe). |
| NF-06 | **Sin internet** | Probado: ninguna petición externa al importar MusicXML con DOCTYPE; fuentes, iconos y Verovio locales. Las funciones de IA y Freesound necesitan internet por definición. |
| NF-07 | **Accesibilidad** | Foco visible en todos los controles, `aria-label` en botones solo-icono, tooltips con atajos, contraste de texto secundario ≥4,5:1 (comprobado en tokens y elementos nuevos), `prefers-reduced-motion` respetado. **No auditado con lector de pantalla**; los canvas (piano roll, ondas, medidores) son opacos para tecnologías de asistencia `[POR VERIFICAR]`. |
| NF-08 | **Responsive** | Barra superior verificada a 1920, 1600, 1536, 1366, 1280 y 1100 px. Los módulos están pensados para ≥1100 px de ancho; `remote.html` es la versión para celular. |
| NF-09 | **Seguridad** | Ver L-10. |
| NF-10 | **Compatibilidad** | Chrome/Edge actuales; Windows (objetivo principal), macOS, Linux. **Solo se probó en Linux (Chromium con Playwright).** |
| NF-11 | **Escalabilidad del servidor** | Pensado para ~3 usuarios en una red local. `[POR VERIFICAR]` con más. |
| NF-12 | **Instalación** | Doble clic; Node.js LTS recomendado; sin Node funciona en modo local. |

---

## 10. Pruebas

Las pruebas **no formaban parte del repositorio** hasta esta entrega: vivían en una carpeta de trabajo. Ahora están en `pruebas/` (y en el volumen `CODIGO_07_PRUEBAS.txt`). Usan **Playwright (Chromium)**, **Node** y **Python** (`numpy`, `music21`). Desde 0.15.2 calculan sus rutas solas (`pruebas/_comun.sh`). Varias tienen rutas absolutas del entorno de trabajo `[ajustar al usar]`. **No hay integración continua.**

| Archivo | Cubre |
|---|---|
| `test4.js` | Colaboración: administrador + músico en dos navegadores contra el servidor real. |
| `test7.js` | Servidor: control remoto, OSC UDP, ajustes, Demucs simulado, medios. |
| `test.js`, `test2.js`, `test3.js`, `test6.js` | Pruebas tempranas del Estudio en el navegador (sin comentario de cabecera; revisar el código para su alcance exacto). |
| `test8.js` | v0.4: MIDI general, pads con capas, grabación, versiones, tono con formantes, separación completa. |
| `test9.js` | v0.5: sin Visual, pantalla limpia, Live tipo Playback, LUFS, sampler. |
| `test10.js` | v0.6: capas de efectos por clip no destructivas, volumen de clip, bucle. |
| `test11.js` | v0.7: arranque con sesión recordada, efectos aislados, asistente (simulado). |
| `test12.js` | v0.8: no perder trabajo, proyecto nuevo, copias. |
| `test13.js` | v0.8: pads de tonalidad en Live; lanzador y cues en Función. |
| `test14.js` | v0.8: cabeceras del Arreglo y Máster. |
| `test15.js` | v0.8: Sonido con IA (simulado) y mejora con Claude (simulado). |
| `test16.js` | Fase 0: el banco de pruebas corre. |
| `test17.js` | Live v2: aceptación sin hardware. |
| `test18.js` | Función: aceptación del Cue Engine. |
| `test19.js`, `test20.js` | Barra superior: fila 1 y fila 2, responsive, accesibilidad, capturas. |
| `test21.js` | v0.12: metales, kits en pads, MP3→WAV. |
| `test22.js` | v0.13: plugins externos, SFZ/SF2/DS, «Listo». |
| `test23.js` | v0.14: Arreglo movible, Partitura (piano roll, partitura, importar/exportar, congelar). |
| `test24.js` | v0.14: audio exacto, UI bloqueada, notas colgadas, entrada, paso a paso, grabación MIDI, autoguardado, rendimiento. |
| `test25.js` | v0.15: acento único y migración, estados vacíos, pulsación, foco, movimiento reducido, sin recortes. |
| `test26.js` | 0.15.1: Separar, descargar todas (ZIP/sueltas) o una; tempo en BPM ±1/±5. |
| `test27.js` | 0.15.2: seguridad y fiabilidad del servidor (H-01…H-08, H-11…H-13, H-22), sesión solo en cookie, parches validados, OSC con IP permitidas, registro de errores, aviso de contexto inseguro. |
| `test28.js` | 0.15.2: Función al recargar o volver a abrir (nada suena solo; la cue en espera se conserva; los audios cargan). |
| `test29.js` | 0.15.2: exportar desde el Arreglo (completo, todas, una, por categoría, bucle, frecuencias y bits). |
| `test_core.js` | Núcleo de Partitura en Node: equivalencia MIDI/XML, ida y vuelta, informes de error, 200 secuencias de deshacer, resoluciones, mapas de tempo. |
| `test-formant.js`, `onsets.py`, `m21.py` | Medición de formantes; detección de inicios por diferencia de señales (A−B, A−L); contraste con `music21`. |
| `fake-*.js` | Servidores simulados: Anthropic, ElevenLabs, Freesound, Demucs, audio-separator. |
| `suite.sh`, `run22.sh`, `run23.sh`, `run24.sh` | Lanzadores: levantan servidores en puertos propios y corren las pruebas. |

**Resultado de la última corrida completa (0.15):** todas pasan salvo una de la batería que falló una vez y pasó al repetirla (`test13`, afinación de los pads de Live) — **posible prueba inestable, no investigada**. `test19` falló por un cambio de foco mío y se corrigió. **Huecos de cobertura:** hardware real (ver L-02), Windows/macOS, el guion real de la obra, los 19 leitmotivs y archivos reales de MuseScore/Sibelius, regresión visual automática, pruebas de carga, seguridad.

---

## 10b. Limitaciones conocidas y lo que no está hecho (L-xx)

| ID | Limitación | Detalle |
|---|---|---|
| L-01 | **Solo probado en Linux/Chromium** | Nada en Windows ni macOS, donde estará el uso real. |
| L-02 | **Hardware real sin probar** | AKAI MPK mini, interfaz multicanal, consola X32/M32 (OSC), Rubber Band, plugins de Native Instruments/Spitfire, Demucs/audio-separator reales, APIs reales de Claude, ElevenLabs y Freesound (solo servidores simulados). |
| L-03 | **Fase 0 de Live sin informe del equipo del propietario** | Las rutas A (canales discretos) y B2 (dos interfaces) quedan sin decidir; por defecto B1. |
| L-04 | **Los 19 leitmotivs y archivos reales de MuseScore/Sibelius** | Pruebas 4 y 9 de la especificación de Partitura **no hechas** (faltan los archivos). |
| L-05 | **Latencia de grabación MIDI** | No medida con el teclado del propietario. |
| L-06 | **Fallo de arranque reportado en la 0.14** | No se pudo reproducir (ZIP limpio, actualización sobre datos 0.13, `file://`). **Causa desconocida.** Desde 0.15.2 cualquier error al abrir queda en la pantalla de inicio con «Copiar informe» (`js/errlog.js`), y el servidor los guarda en `data/errors.log`: si vuelve a pasar, el informe dirá la causa. |
| L-07 | **Separación** | Violines/cuerdas dentro de «Otros»; coros dependen de armonía/pan; método rápido solo con voz centrada. |
| L-08 | **Partitura** | Sin VST/AU; sin maquetación profesional ni partes extraídas; dinámicas, letra, cifrado, reguladores y ligaduras de expresión se ignoran al importar; repeticiones y casillas se reproducen sin repetir; no abre `.mscz`/`.sib`. |
| L-09 | **Sin SoundFont incluido** | El GM sintetizado es funcional pero limitado; mejor calidad requiere que el usuario cargue un `.sf2`. |
| L-10 | **Seguridad** | Revisada en `AUDITORIA_INTEGRAL.md` (Etapas 0–2). Corregido en 0.15.2: caída del servidor con URL/cookie mal codificada (H-01), XSS por el tipo del audio (H-02; además el token ya no se guarda en el navegador), parches sin validar (H-03), sin límite de intentos (H-04), primera cuenta desde cualquier IP (H-05), OSC sin filtro (H-06, lista de IP), Origin de `/ws` (H-12), token en la URL (H-13), inventario sin sesión (H-11), estáticos de pruebas y paquete (H-24), cambio de contraseña (H-22), `ctlstate` (H-23). **Pendiente:** cookie sin `Secure` (HTTP local), subidas grandes en memoria (H-09), id de audio sin verificar contra el contenido (H-10), sin HTTPS local. |
| L-11 | **Licencias** | Verovio es LGPL-3.0: revisar obligaciones si Soli se distribuye. Fuentes (Inter, JetBrains Mono) y iconos (Lucide) con licencia local en `icons/LICENSE-Lucide.txt`. Las librerías de terceros del usuario son responsabilidad del usuario. |
| L-12 | **Mantenibilidad** | `css/style.css` (1 509 líneas) con capas superpuestas (`polish.css` sobrescribe); `js/app.js` (105 KB) y `js/cueengine.js` (107 KB) monolíticos; scripts globales sin módulos ni tipos; sin linter ni CI; colores fijos en JS (`#8b6cff` y otros). |
| L-13 | **Deshacer del Arreglo** | Instantáneas JSON completas (máx. 150): coste de memoria con proyectos grandes. |
| L-14 | **Idioma** | Solo español, cadenas incrustadas en el código (sin catálogo de traducción). |
| L-15 | **Pruebas fuera del repositorio hasta ahora** | Ver §10. Rutas absolutas; dependen de Playwright/Python. |
| L-16 | **Accesibilidad** | Ver NF-07. |
| L-17 | **Solo Chrome/Edge** | Decisión R-02. |
| L-18 | **Criterio 13 del rediseño del header** | Requiere `antes_original.png` (captura de la barra original), que el propietario no entregó. |
| L-19 | **Colores de categoría** | Fijos; el cambio de acento/tema no los afecta (intencional). |
| L-20 | **Material de la obra pendiente** | `Escena_I_guion_tecnico.json`, modelo de consola, número de canales de la interfaz. |
| L-21 | **Pantallas pequeñas** | Diseño para ≥1100 px; en 1280 px la fila superior de Partitura pasa a dos líneas. |
| L-22 | **Carga y escala** | Sin pruebas de carga del servidor ni de proyectos grandes (salvo Partitura). |
| L-23 | **Mezcla multiusuario del audio en vivo** | La «Escucha conjunta» sincroniza el Play, no el audio; la latencia entre equipos no se compensa. |
| L-24 | **Pruebas sensibles al entorno** | `test13` falló una vez sin cambio relacionado; **no se reproduce** (0 fallos en 11 corridas, 2026-11-26). |

### Decisiones abiertas del propietario (P-xx)
| ID | Pregunta |
|---|---|
| P-01 | ¿Soli se distribuirá a terceros (licencia, Verovio, fuentes)? |
| P-02 | ¿Incluir un SoundFont por defecto (qué licencia)? |
| P-03 | Modelo de la consola y canales de la interfaz (define F-FUN-05 y F-LIV-07). |
| P-04 | ¿Soporte móvil/tablet más allá de `remote.html`? |
| P-05 | ¿Internacionalización? |
| P-06 | Unificación del tema: **aplicada en 0.15** a la app completa (se interpretó la petición de interfaz limpia como aprobación). |

---

## 10c. Historial de versiones (qué agregó cada una)
| Versión | Contenido |
|---|---|
| 0.3 | Separar (rápida), Instrumento + arpegiador, plugins JS, importar guion técnico, Live básico, pads, MIDI, remoto/OSC, interfaz personalizable, autoguardado. |
| 0.4 | Abrir con doble clic, MIDI general (45+ acciones), separación completa con IA, grabación de calidad, tono sin deformar, edición no destructiva, pads con capas. |
| 0.5 | Visual quitado, pantalla limpia, listas desplegables, Live tipo Playback, LUFS, techo del máster, sampler «Mis sonidos», importar carpeta. |
| 0.6 | Capas de efectos por clip. |
| 0.7 | Asistente con Claude; efectos aislados por clip/pista/máster. |
| 0.8 | No perder trabajo, copias, nuevo proyecto, Función = lanzador + cues (Sesión integrada), Live con pads de tonalidad, Separar tipo práctica, Máster tipo canal, Arreglo tipo DAW de clips, Sonido con IA. |
| 0.9 | Live v2 (motor, escenario, Stage Lock, Check Show) y banco de pruebas Fase 0; Función ↔ Live y consola OSC. |
| 0.10 | Función: motor de cues para teatro. |
| 0.11 | Renombre a Soli; barra superior fila 1; fuentes e iconos locales; tooltips propios. |
| 0.12 | Metales y percusión con el AKAI; kits; MP3→WAV; barra superior fases 3–4. |
| 0.13 | Plugins NI/Spitfire (puente), SFZ/SF2/Decent Sampler, «Listo», pads de adoración, Diseño «más real». |
| 0.14 | Partitura (piano roll + partitura + MIDI/MusicXML), pistas movibles en el Arreglo. |
| 0.15 | Interfaz unificada: un acento, superficies planas, estados de pulsación y foco, estados vacíos, ordenamiento de Partitura/Función/Arreglo. |

---

## 11. Mapa de archivos → responsabilidad
Ver apéndice A1 (generado desde el código, con tamaño, líneas y primer comentario de cada archivo) y A2 (funciones por archivo). Resumen:

| Grupo | Archivos |
|---|---|
| Entrada | `index.html`, `remote.html`, `config.js`, `manifest.webmanifest`, `sw.js`, lanzadores |
| Núcleo de audio y estado | `js/engine.js`, `js/app.js`, `js/dsp.js`, `js/clipfx.js`, `js/plugins.js`, `js/loudness.js`, `js/recorder.js` |
| Colaboración y persistencia | `js/collab.js`, `js/store.js`, `server/server.js` |
| Estudio (vistas) | `js/app.js` (Arreglo, Mezcla, Editor, Máster), `js/stems.js`, `js/instrument.js`, `js/sampler.js`, `js/kits.js`, `js/convert.js` |
| Partitura | `js/score-core.js`, `js/score-synth.js`, `js/score-worker.js`, `js/partitura.js`, `js/pianoroll.js`, `js/scoreview.js`, `vendor/verovio/` |
| Obra | `js/production.js`, `js/obra-template.js`, `js/script-import.js`, `js/sfxgen.js`, `js/soundai.js`, `js/realsound.js`, `js/cueengine.js`, `js/launcher.js` |
| Escenario | `js/live.js`, `js/keypads.js`, `js/pads.js`, `lab/live-bench.html` |
| Control | `js/midi.js`, `js/remote.js`, `js/extplug.js` |
| Interfaz | `css/*.css`, `js/layout.js`, `js/icons.js`, `js/tooltip.js`, `js/ui.js`, `js/assistant.js` |
| Servidor | `server/server.js`, `server/assistant.js`, `server/soundai.js`, `server/freesound.js` |

---

## 12. Contrato de evaluación (formato de salida que deben devolver los sistemas de IA)

Cada evaluador devuelve **un solo objeto JSON válido** (sin texto fuera del JSON):

```json
{
  "evaluador": "nombre-o-rol (p. ej. seguridad, audio, UX, arquitectura, pruebas, accesibilidad, rendimiento, producto)",
  "alcance_revisado": ["rutas o módulos efectivamente leídos"],
  "no_revisado": ["lo que no pudo revisar y por qué"],
  "resumen": "máx. 150 palabras",
  "hallazgos": [
    {
      "id": "H-001",
      "titulo": "frase corta",
      "tipo": "error | riesgo | deuda-tecnica | mejora | funcion-faltante | desfase-doc | prueba-faltante",
      "categoria": "arquitectura | audio-tiempo-real | rendimiento | seguridad | privacidad | ux | accesibilidad | diseno-visual | colaboracion | persistencia | pruebas | mantenibilidad | documentacion | compatibilidad | producto",
      "severidad": "critica | alta | media | baja",
      "esfuerzo": "S (<½ día) | M (1–3 días) | L (1–2 semanas) | XL (>2 semanas)",
      "impacto_en_uso_real": "qué le pasa al músico, al operador de función o al administrador",
      "referencias_funciones": ["F-ARR-03", "L-10"],
      "evidencia": [{"ruta": "js/app.js", "lineas": "812-840", "cita_breve": "…"}],
      "confianza": "alta | media | baja (si no lo verificaste en el código, di baja)",
      "contradice_decision": ["D-xx"],
      "como_realizarlo": {
        "pasos": ["paso concreto 1", "paso 2"],
        "archivos_a_tocar": ["js/app.js", "css/polish.css"],
        "cambio_propuesto": "descripción o diff mínimo",
        "criterio_de_aceptacion": ["prueba observable y medible"],
        "prueba_sugerida": "cómo probarlo (qué archivo de pruebas ampliar o crear)",
        "riesgos_del_cambio": ["…"],
        "dependencias": ["H-00x"]
      }
    }
  ],
  "oportunidades_de_producto": [{"titulo":"","por_que":"","referencias_funciones":[],"esfuerzo":"S|M|L|XL"}],
  "orden_sugerido": ["H-003", "H-001"],
  "preguntas_al_propietario": ["…"]
}
```

**Reglas para los evaluadores**
1. Un problema = un hallazgo. Sin duplicados entre categorías: elige la principal.
2. Toda afirmación sobre el código lleva `ruta:línea`. Sin evidencia, `confianza: baja`.
3. Respeta las restricciones R-01…R-09 salvo que expliques por qué cambiarlas y marques `contradice_decision`.
4. Prioriza lo que afecta la **función en vivo** (R-09), la **pérdida de datos** y la **seguridad** antes que el estilo.
5. «Cómo realizarlo» debe poder ejecutarlo otra IA sin preguntar: archivos, cambios, criterio de aceptación y prueba.
6. No inventes funciones del producto que no estén en este documento; si crees que falta una, repórtala como `funcion-faltante`.

**Consolidación.** Un agente integrador recibirá todos los JSON, agrupará hallazgos por `categoria`, fusionará duplicados (por `evidencia` y `referencias_funciones`), resolverá contradicciones y producirá un plan en olas: *(1) riesgos críticos y de datos, (2) fiabilidad en vivo, (3) pruebas y CI, (4) mantenibilidad, (5) funciones nuevas*.

---

## Glosario
| Término | Significado |
|---|---|
| Cue | Elemento de la lista de la función (efecto, música, acción) que se dispara con GO. |
| Sub-cue | Acción dentro de una cue (audio, control, nivel, etc.). |
| Stem | Pista de audio separada (voz, batería…) de una canción. |
| Bus | Grupo de pistas con fader común (por categoría o de Live). |
| Walla | Murmullo de multitud de fondo. |
| Foley | Sonidos de acción hechos o recreados (pasos, puertas). |
| Leitmotiv | Tema musical asociado a un personaje o idea. |
| Tick / PPQ | Unidad entera de tiempo de Partitura / ticks por negra (20160). |
| NKS | Formato de instrumentos de Native Instruments compatible con Komplete Kontrol. |
| GM | General MIDI (128 programas estándar). |
| OSC | Open Sound Control, protocolo UDP para consolas y apps de control. |
| LUFS | Unidad de loudness (EBU R128). |
| Stage Lock | Bloqueo de edición mientras suena Live. |
| PÁNICO | Corte inmediato de todo el audio de Live, Función y pads. |

---

# APÉNDICES (generados automáticamente desde el código; ante contradicción con el texto, manda el código)

## A1. Archivos del repositorio

| Ruta | Bytes | Líneas | Descripción (primer comentario del archivo) |
|---|---:|---:|---|
| `ABRIR SOLI.bat` | 1519 | 39 |  |
| `Abrir Soli.command` | 78 | 4 |  |
| `README.md` | 59997 | 706 |  |
| `abrir-soli.sh` | 798 | 15 |  |
| `config.js` | 467 | 10 | Configuración de Soli. support.url:      enlace de donación (vacío  sin botón de donar). support.reminder: true muestra un recordatorio amable cada «every» aperturas. Nunca bloquea funciones: Soli siempre funciona completo. edition:          etiqueta de la edi |
| `css/header.css` | 18283 | 174 | SOLI — Barra superior, fila 1 (Fase 2 del rediseño) Planos, sin degradados, sin sombras decorativas, radios de 0/2/4 px, un solo acento. Usa solo los tokens --soli-* de tokens.css. |
| `css/polish.css` | 9287 | 139 | SOLI 0.15 — Capa de pulido: un solo sistema visual en toda la app. Se carga la última. Reglas: · Un solo acento (var(--accent), por defecto el verde azulado de la barra). · Movimiento solo para responder a una acción: 100–200 ms, curva ease-out fuerte, nunca e |
| `css/style.css` | 137759 | 1509 |  |
| `css/tokens.css` | 2513 | 50 | SOLI — Tokens de diseño y fuentes locales (funcionan sin internet) Desde la 0.15 los usa toda la app: css/polish.css y el tema «Estudio» de js/layout.js los aplican a las variables de style.css. |
| `icon.svg` | 424 | 11 |  |
| `index.html` | 19934 | 367 |  |
| `instalar-separacion-ia.bat` | 1480 | 38 |  |
| `instalar-separacion-ia.sh` | 775 | 13 |  |
| `js/app.js` | 105581 | 1733 |  |
| `js/assistant.js` | 17170 | 226 |  |
| `js/clipfx.js` | 12030 | 131 |  |
| `js/collab.js` | 43550 | 593 |  |
| `js/convert.js` | 16047 | 197 |  |
| `js/cueengine.js` | 107236 | 1331 |  |
| `js/dsp.js` | 19327 | 306 |  |
| `js/engine.js` | 23567 | 422 |  |
| `js/extplug.js` | 36136 | 436 |  |
| `js/icons.js` | 6285 | 64 |  |
| `js/instrument.js` | 33550 | 366 |  |
| `js/keypads.js` | 22521 | 254 |  |
| `js/kits.js` | 16484 | 158 |  |
| `js/launcher.js` | 13911 | 183 |  |
| `js/layout.js` | 19744 | 240 |  |
| `js/live.js` | 96930 | 1086 |  |
| `js/loudness.js` | 6938 | 108 |  |
| `js/midi.js` | 14318 | 197 |  |
| `js/obra-template.js` | 27065 | 184 |  |
| `js/pads.js` | 22497 | 240 |  |
| `js/partitura.js` | 50092 | 551 |  |
| `js/pianoroll.js` | 46551 | 560 |  |
| `js/plugins.js` | 14330 | 190 |  |
| `js/production.js` | 52421 | 623 |  |
| `js/realsound.js` | 12444 | 132 |  |
| `js/recorder.js` | 15715 | 233 |  |
| `js/remote.js` | 6287 | 76 |  |
| `js/sampler.js` | 7878 | 104 |  |
| `js/score-core.js` | 72102 | 862 |  |
| `js/score-synth.js` | 22398 | 291 |  |
| `js/score-worker.js` | 2293 | 41 |  |
| `js/scoreview.js` | 12581 | 152 |  |
| `js/script-import.js` | 19593 | 219 |  |
| `js/sfxgen.js` | 44702 | 608 |  |
| `js/soundai.js` | 12758 | 137 |  |
| `js/stems.js` | 24025 | 337 |  |
| `js/store.js` | 1183 | 19 |  |
| `js/tooltip.js` | 3262 | 44 |  |
| `js/ui.js` | 4011 | 62 |  |
| `lab/live-bench.html` | 21908 | 207 |  |
| `manifest.webmanifest` | 375 | 13 |  |
| `plugins/ejemplo-eco-pingpong.js` | 2054 | 43 | * Plugin de ejemplo para Soli: «Eco ping‑pong» Instálalo desde Plugins → «Instalar plugin (.js)». * Un plugin llama a SonoraPlugins.register({...}) con: id, name, type ('effect' o 'instrument'), author, version, description params: lista de perillas { k, label |
| `remote.html` | 10762 | 120 |  |
| `server/.gitignore` | 6 | 2 |  |
| `server/assistant.js` | 9458 | 134 |  |
| `server/freesound.js` | 5440 | 74 |  |
| `server/package-lock.json` | 3382 | 95 |  |
| `server/package.json` | 286 | 10 |  |
| `server/server.js` | 50937 | 738 |  |
| `server/soundai.js` | 4664 | 68 |  |
| `sw.js` | 1990 | 15 | Soli — service worker: permite instalar la app y abrirla sin conexión (solo la interfaz; el proyecto del equipo necesita el servidor). |

## A2. Funciones por archivo JavaScript (declaraciones de primer y segundo nivel)

### `config.js`
- **Expone:** `window.SONORA_CONFIG`
- **Funciones (0):** 

### `js/app.js`
- **Expone:** `window.Sonora`
- **Funciones (155):** `el(tag,attrs={},...kids)`, `buildBus(c,dest)`, `computePeaks(buf)`, `addBuffer(name,buffer,cat='Importados',hidden=fals)`, `drawWave(cv,b,offset,dur,color,h0=0,h1=cv.height)`, `createTrack(name,opts={})`, `attachChannel(t)`, `findClip(id)`, `effGain(t)`, `makeClip(bufferId,start,extra={})`, `snapshot()`, `serializeTrack(t)`, `commit()`, `restore(snap)`, `undo()`, `redo()`, `curBeat()`, `scheduleClip(c,dest,clip,buffer,ctxStart,fromSec,spbv)`, `startClips()`, `stopClips()`, `play()`, `pause()`, `stop()`, `restartPlayback()`, `seek(beat)`, `click(t,accent)`, `nextQuantTime()`, `launchSlot(t,i)`, `stopSessionTrack(t,when)`, `stopAllSession(when)`, `launchScene(i)`, `captureScene()`, `toggleRecord()`, `stopRecording(at)`, `importFiles(files,cat=null)`, `arrangementEndSec()`, `renderOffline(onlyTrack,onlyRole)`, `download(blob,name)`, `exportMix()`, `exportStems()`, `exportRoleStems()`, `preview(bufferId)`, `toast(msg)`, `setView(v)`, `renderAll()`, `updateTransportUI()`, `selectTrack(id,fromClip=false)`, `selectClip(id)`, `knob({label,min,max,value,def=value,log=false)`, `renderLibrary()`, `arrBeats()`, `placeClip(t,bufferId,beat)`, `handleDrop(e,t,laneEl)`, `trackHeader(t)`, `moveTrack(t,to)`, `beginTrackDrag(ev,t,head)`, `trackMenu(t)`, `duplicateTrack(t)`, `deleteTrack(t)`, `drawClipCanvas(cv,c,color)`, `refreshClipNode(node,c)`, `clipNode(t,c)`, `beginClipDrag(ev,t,c,mode,node)`, `renderArrange()`, `resizeRuler()`, `drawRuler()`, `rulerPointer(e)`, `renderLoopRegion()`, `updatePlayhead()`, `updateTime()`, `splitAtCursor()`, `duplicateClip()`, `deleteClip()`, `renderSession()`, `updateSessionStates()`, `insertsSummary(fx)`, `renderMixer()`, `drawEqCurve(cv,fx)`, `renderDevices()`, `openEditor(clipId)`, `edSizeCanvas(cv)`, `renderEditor()`, `drawEditor(cursor)`, `edPointer(e)`, `edPreview()`, `edStop()`, `newBuf(nch,len,sr)`, `sliceBuf(buf,s0,s1)`, `concatBufs(list,nch,sr)`, `forRange(buf,a,z,fn)`, `renderThrough(buf,build,extra=0,rate=1)`, `ensureVersions(c)`, `useVersion(c,i)`, `renderVersions()`, `edApply(op)`, `effectiveMaster(p)`, `renderMaster()`, `levels(an)`, `drawMeter(cv,v)`, `drawSpectrum(cv,an,fill)`, `updateMeters()`, `tick()`, `bind()`, `setZoom(v,anchorX)`, `onKey(e)`, `loadLibrary(onProgress)`, `regenLibrary()`, `buildDemo(ids)`, `resumeAudio()`, `start()`, `loadLibraryAt(bpm)`, `$(s,r=document)`, `$$(s,r=document)`, `clamp(v,a,b)`, `gainToDb(g)`, `DPR()`, `fmtDb(v)`, `fmtHz(v)`, `fmtPct(v)`, `fmtSec(s)`, `accentRgba(a=1,k=1)`, `nid(p)`, `roleOf(id)`, `applyBus(id)`, `applyBuses()`, `spb()`, `snapBeat(b)`, `defaultFx()`, `canEdit(t)`, `ch(t)`, `getTrack(id)`, `selTrack()`, `selClip()`, `applyTrack(t)`, `applyAll()`, `toN(v)`, `fromN(n)`, `draw()`, `btn(cls,label,key,title)`, `mv(e)`, `up()`, `onMove(e)`, `onUp()`, `beatAt(cx)`, `mv(ev)`, `inside(c)`, `mk(type,f,gain,q)`, `set(k)`, `K(label,k,min,max,o={})`, `card(title,on,...kids)`, `tAt(cx)`, `meterNorm(db)`, `addT()`, `sl(t,i,name)`, `on()`

### `js/assistant.js`
- **Expone:** `window.SonoraAssistant`
- **Funciones (19):** `strip(o)`, `context()`, `md(src)`, `loadHist()`, `saveHist()`, `refreshStatus()`, `toggle()`, `render()`, `msgNode(m,i)`, `composer()`, `keyForm(modalMode,into)`, `ask(text)`, `C()`, `histKey()`, `bufName(id)`, `esc(s)`, `inline(s)`, `save(clear)`, `paint()`

### `js/clipfx.js`
- **Expone:** `window.SonoraClipFX`
- **Funciones (11):** `chainFor(ctx,clip)`, `liveSet(clip,x,k,v)`, `panel(box,t,c)`, `pct(v)`, `hz(v)`, `db(v)`, `active(clip)`, `restructure()`, `card(title,on,...kids)`, `redraw()`, `K(label,value,def,min,max,fmt,onInput,log)`

### `js/collab.js`
- **Expone:** `window.SonoraCollab`
- **Funciones (55):** `retryMissing(id)`, `ensureBuffer(id)`, `referencedBuffers(doc)`, `ensureAll(doc)`, `applyTracks(map,order)`, `applyOps(ops,fromName)`, `scheduleRender()`, `diff()`, `snapshotLast()`, `connect()`, `fetchProject()`, `loadRemoteProject()`, `publishInitial()`, `progress(t)`, `showAuth(setup)`, `enterFailed(e)`, `enter()`, `enterInner()`, `boot()`, `offlineMode()`, `setSync(s)`, `flashSync(who)`, `renderPeople()`, `toggleChat()`, `renderChat()`, `modal(title,body,wide)`, `openMe()`, `openAdmin()`, `b64(buf)`, `saveFile()`, `openFile(f)`, `applyDoc(doc)`, `liveBuffers(doc)`, `autosave()`, `setSaved(t)`, `loadLocal(rec)`, `projectButtons()`, `openNewProject()`, `newProject(kind,title)`, `pushLocalBackup(rec,why)`, `openBackups()`, `flushNow()`, `api(path,opts={})`, `isAdmin()`, `perm(p)`, `initials(n)`, `pr(async()`, `ic(n)`, `sep()`, `render(d)`, `docNow()`, `EMPTY_PLAN(title)`, `fmt(t)`, `appOpen()`, `trapBack()`

### `js/convert.js`
- **Expone:** `window.SonoraConvert`
- **Funciones (21):** `sourceRate(bytes,name)`, `decode(file,rateOpt)`, `wav(buf,bits)`, `crc32(u)`, `zipper()`, `walk(dir,prefix='',out=[])`, `fromDrop(dt)`, `open()`, `run()`, `SonoraConvert(()`, `ws(o,s)`, `CRC(()`, `le(n,b)`, `readEntry(en,prefix)`, `opt(label,choices,def)`, `fillDest()`, `want(p)`, `setFiles(files,src,dir=null)`, `refresh()`, `pickDir()`, `row(i)`

### `js/cueengine.js`
- **Expone:** `window.SonoraCues`
- **Funciones (136):** `cfg()`, `zonesFromLoc(loc='')`, `newAudioSub(o={})`, `newSub(type)`, `migrate()`, `chList(spec)`, `build()`, `route()`, `applyMix()`, `meters()`, `log(code,text,how='',err=false)`, `assetBuf(code,variant=0)`, `fileBuf(name)`, `subBuf(c,sub)`, `plan(sub,b)`, `totalE(i)`, `stopSrc(s,t)`, `mkSrc(i)`, `schedule(i,when,e)`, `ramp(param,to,at,dur,curve,from)`, `hold(param,at,value)`, `setLevel(i,to,at,dur,curve='lin')`, `fadeShape(i)`, `envShape(i)`, `setEnd(i,t)`, `cueEnd(F)`, `checkF(F)`, `later(at,fn)`, `startAudio(c,sub,at,F,opts={})`, `fireCue(c,when,how='GO',chain=null,opts={})`, `alive(at,exceptCode)`, `targets(c,t={},at)`, `doSub(c,sub,at,F,chain)`, `stopInst(i,at=ctx.currentTime,fade=0,curve='lin')`, `release(i,at=ctx.currentTime)`, `hibernate(i,at=ctx.currentTime,fade=0)`, `resumeInst(i,at=ctx.currentTime)`, `killInst(i)`, `sweep()`, `midiAccess()`, `sendOut(sub,code,params)`, `nextManual(from)`, `exclusivePlaying()`, `markScene(c)`, `fire(c,how='manual',opts)`, `go(e={})`, `goSelected()`, `skip()`, `repeatLast()`, `cancelPending()`, `stopAll(how='StopAll')`, `fadeAll(secs)`, `pauseAll()`, `resumeAll()`, `setDialog(on)`, `setMaster(fn)`, `keyName(e)`, `conflicts()`, `hotkeyDown(c)`, `stopCue(c,fade=0)`, `pointOf(v='')`, `actFrom(a)`, `targetFrom(o)`, `subFrom(x)`, `cueFrom(x,k)`, `parseCsv(text)`, `importShow(data,mode='merge')`, `pickImport()`, `check()`, `stateOf(c,k)`, `actBadge(c)`, `cueDur(c)`, `render()`, `toggleLock()`, `leftCol()`, `midCol()`, `paintList()`, `paintBulk()`, `rightCol()`, `paintSide()`, `rename(c,code)`, `renumber(sel)`, `copySel()`, `paste()`, `addCue()`, `field(label,input,hint)`, `inp(obj,key,opts={})`, `chk(obj,key,label,after)`, `sel(obj,key,opts,after)`, `inspector()`, `targetField(s)`, `subCard(c,s,k)`, `shortcuts()`, `hitsPanel()`, `outPanel()`, `logPanel()`, `exportLog()`, `saveVersion()`, `printList()`, `refresh(scroll)`, `paintStandby()`, `paintActive()`, `paintTimers()`, `paintWarn()`, `refreshMaster()`, `tickMeters()`, `typing(e)`, `snap(t)`, `num(v,d=0)`, `clamp(v,a,b)`, `fmt(s)`, `clock(ms)`, `P()`, `cues()`, `can(perm)`, `byCode(code)`, `isLiveExec(c)`, `link(n,fromMono,fromCh,dest,input,gain)`, `st(code)`, `baseName(n)`, `firstB(pl)`, `loopStopE(pl,passes)`, `pn(v,params)`, `isManual(c)`, `hotkeyCues()`, `g(...ks)`, `zonesOf(c)`, `locked()`, `editable()`, `each(fn)`, `cueOpts(blank='—elegir—')`, `move(d)`, `relF()`, `esc(s)`, `pct(v)`, `take()`

### `js/dsp.js`
- **Expone:** `window.SonoraDSP`
- **Funciones (21):** `workerMain()`, `getFFT(n)`, `pitchTempo(id,{channels,semitones=0,tempo=1,sr=4410)`, `corr(a,b)`, `keyFromChroma(ch)`, `bpmFromFlux(flux,fps)`, `median(arr,n,tmp)`, `separate(id,{L,R,sr,stems=true})`, `getWorker()`, `run(task,args,transfer=[],onProgress)`, `toBuffer(channels,sr)`, `pitchTempo(buf,semitones,tempo=1,onProgress,opts={})`, `stereo(buf)`, `separate(buf,onProgress)`, `analyze(buf,onProgress)`, `SonoraDSP(()`, `hann(n)`, `wrap(p)`, `progress(id,p,msg)`, `chans(buf)`, `transposeKey(key,st)`

### `js/engine.js`
- **Expone:** `window.Engine`
- **Funciones (18):** `setP(c,param,v)`, `noiseBuffer(c,seconds)`, `noiseSrc(c)`, `makeImpulse(c,seconds=3,decay=2.6)`, `driveCurve(amount)`, `normalize(buf,target=0.89)`, `buildChannel(c,dest,impulse)`, `ceilingCurve(ceil,n=8192)`, `buildMaster(c,dest)`, `render(seconds,fn,sr)`, `generateLibrary(bpm,onProgress)`, `encodeWav(buf,bits=16)`, `Engine(()`, `isOffline(c)`, `dbToGain(db)`, `mtof(m)`, `add(name,cat,secs,fn,loop=false)`, `ws(o,s)`

### `js/extplug.js`
- **Expone:** `window.SonoraExt`
- **Funciones (41):** `inputDevices()`, `bridgePanel(api)`, `openGuide()`, `noteNum(v)`, `wavLoop(ab)`, `parseSfz(text)`, `parseDs(text)`, `parseSf2(ab)`, `build(pi)`, `decodeFile(blob)`, `loadLib(rec,preset,onProgress)`, `storeLib(name,kind,main,files)`, `removeLib(id)`, `libraryPanel()`, `choose(title,opts)`, `SonoraExt(()`, `noteES(m)`, `ext(()`, `saveExt()`, `midiAccess()`, `outputs(acc)`, `ctxToPerf(t)`, `draw()`, `step(n,t,d)`, `dbToGain(db)`, `opcodes(s)`, `vol(v)`, `att(n,k,...up)`, `id(o)`, `walk(o,end)`, `str(o,n)`, `rec(cid,size,fn)`, `gen(o)`, `zonesOf(bags,gens,from,to,term)`, `sampleBuffer(z)`, `libsIndex()`, `readRec(id)`, `loadRec(rec,preset)`, `fromFiles(list)`, `pickBtn(label,input)`, `handle(input)`

### `js/icons.js`
- **Expone:** `window.SoliIcons`
- **Funciones (4):** `svg(name,o={})`, `mark(size=20)`, `hydrate(root=document)`, `SoliIcons(()`

### `js/instrument.js`
- **Expone:** `window.SonoraInstrument`
- **Funciones (40):** `setMod(v)`, `setBend(v)`, `route()`, `voice(m,vel,t)`, `playNote(m,vel,t=ctx.currentTime)`, `checkRange(m)`, `arpSequence()`, `stepDur()`, `noteOn(n,vel=ins.vel)`, `noteOff(n)`, `setSustain(on)`, `allOff()`, `ensureWorklet()`, `toggleRec()`, `stopRec()`, `takeToMidi(tk,transpose=0)`, `downloadTake(tk,transpose)`, `brassCard()`, `keyState(n,down)`, `flashKey(n,t,d)`, `keyboard()`, `render()`, `setPreset(id)`, `stepPreset(d)`, `usePlugin(id)`, `shiftOctave(d)`, `toggleArp()`, `mtof(m)`, `noteName(m)`, `noteES(m)`, `breathNoise()`, `P()`, `osc(type,freq,det=0)`, `str(x)`, `beatOf(t)`, `$$k()`, `base()`, `K(label,k,min,max,o={})`, `sel(label,val,opts,onch)`, `presetIds()`

### `js/keypads.js`
- **Expone:** `window.SonoraKeyPads`
- **Funciones (26):** `keyOf(txt)`, `hallIR(c,rt)`, `renderPad(P,root)`, `padBuffer(sound,anchor,octave)`, `prepare(first)`, `nearest(key)`, `route()`, `buildVoice(key)`, `applyLevels(v=K.voice)`, `release(v,secs)`, `play(key,{toggle=true}={})`, `stop()`, `refreshVoice()`, `panel()`, `render()`, `SR()`, `hz(m)`, `chorus(src)`, `soundId(id)`, `cfg()`, `noise()`, `toneMul()`, `toneHz()`, `start()`, `range(label,key,min,max,step,fmt,onset)`, `setMine()`

### `js/kits.js`
- **Expone:** `window.SonoraKits`
- **Funciones (20):** `noise(c,dur)`, `bq(c,type,f,q=0.7,g=0)`, `env(c,dest,t,a,peak,dec,shape='exp')`, `noiseHit(c,dest,t,{type='bandpass',f=3000,q=1,a=0)`, `tone(c,dest,t,{f,f1=f,type='sine',a=0.001,v=0)`, `metal(c,dest,t,{base=300,ratios=[1,1.483,1.932)`, `room(c,dest,wet=0.18,secs=1.2)`, `drum(c,dest,t,{f,drop=0.85,dec=1,v=0.9,noiseV)`, `normalize(buf,peak=0.84)`, `renderOne([name,secs,fn])`, `build(kitId,onProgress)`, `load(kitId,bank='AB',keys=false)`, `toPad(i,bufferId,label,role='sfx')`, `bar(redraw)`, `SonoraKits(()`, `SR()`, `rnd(a,b)`, `mtof(m)`, `chain(...n)`, `gen(id,over={})`

### `js/launcher.js`
- **Expone:** `window.SonoraLauncher`
- **Funciones (20):** `loopOf(t,slot)`, `trigger(t,i)`, `release(p,secs)`, `stopLayer(t,secs)`, `triggerColumn(i)`, `stopAll(secs=2)`, `panic()`, `log(text)`, `fillFromPlan()`, `addColumn()`, `cellNode(t,i)`, `layerHead(t)`, `inspector()`, `panel()`, `render()`, `paint()`, `F()`, `colName(i)`, `canEdit()`, `num(label,k,min,max,step,unit)`

### `js/layout.js`
- **Expone:** `window.SonoraEdition`, `window.SonoraLayout`
- **Funciones (29):** `load()`, `save()`, `onAccent(hex)`, `applyUI()`, `panelGrid(view,panels)`, `splitters()`, `openCustomize()`, `openAbout(reminder)`, `topButtons()`, `overflowMenu(anchor)`, `navSetup()`, `paintIdent()`, `setSaveState(state,text)`, `init()`, `SonoraEdition(()`, `SonoraLayout(()`, `uid()`, `KEY()`, `rerender()`, `drag(node,fn)`, `draw()`, `add(attrs,icon)`, `sep(before)`, `outside(e)`, `close(focus)`, `over()`, `fit()`, `edges()`, `sync()`

### `js/live.js`
- **Expone:** `window.SonoraLive`
- **Funciones (133):** `smartBus(name)`, `migrate(s)`, `trackBuffer(s,t)`, `secEnd(s,sec)`, `order(s)`, `routeOutputs()`, `applyBusFaders()`, `makeDeck(s)`, `deckIn(d,bus)`, `startSources(d,s,when,pos,fadeIn=true)`, `gateOut(list,at)`, `ungate(list)`, `kill(list,at=0)`, `passOf(s,oi)`, `decideNext(s)`, `plan()`, `cancelPending()`, `dropPending()`, `replan()`, `commit()`, `scheduleTail(s,B)`, `play(from)`, `pause()`, `stop()`, `toggle()`, `hardStopDecks()`, `clearClicks()`, `arm(oi)`, `queueSection(oi,quant)`, `confirm()`, `cancelQueue()`, `liveLoop()`, `toggleInfinite()`, `stepSection(dir)`, `songEnded(s,B)`, `nextPlayable(s)`, `startDeck(s,at,secs,kind)`, `liveCrossfade(target)`, `cancelCrossfade()`, `checkOverlap(s)`, `fadeToggle()`, `clickNode(t,accent,sub)`, `scheduleClicks(s,until)`, `guideBufferFor(sec)`, `scheduleGuide(s,sec,B,room)`, `stateAt(s,bar)`, `applyAutomationState(s,pos,at)`, `scheduleAutomations(s,pass,B,contiguous)`, `midiOuts(interactive)`, `sendMidiAt(cue,t)`, `scheduleMidi(s,until)`, `startPadWithSong(s)`, `padForSection(s,oi)`, `padAtEnd(s)`, `padToggle()`, `tick()`, `panicNow()`, `panicButton()`, `serverRender()`, `renderTrack(s,t,onP)`, `prepare(s)`, `prepareAll()`, `addSong({name,bpm=100,sig=4,key='',tracks=[],sec)`, `addFromFiles(files)`, `addFromArrangement()`, `checkStems(s)`, `addSectionHere(name)`, `nextSong(dir=1)`, `unlock()`, `recordGuide(name,btn)`, `playGuideVoice(name)`, `memMB(s)`, `checkShow()`, `modal(title,body,wide)`, `songState(s)`, `panelSetlist()`, `addSongMenu()`, `openOutput()`, `outSummary()`, `keySelect(s)`, `transportBar(s)`, `metronome()`, `sectionsBar(s,bigMode)`, `panelSong()`, `arrangementMenu(s)`, `editNotes(s)`, `drawTimeline(cv,s)`, `editSections(s)`, `busStrip()`, `panelTracks()`, `refreshGains()`, `panelPads()`, `panelMidiAuto()`, `openMidiBuses()`, `panelOutput()`, `testOutputs()`, `stageView()`, `render()`, `remoteState()`, `colorFor(name)`, `isControl(t)`, `guessTunable(t)`, `L()`, `song()`, `songById(id)`, `effBpm(s)`, `tempoRatio(s)`, `spBeat(s)`, `spBar(s)`, `needsRender(s,t)`, `renderKey(s,t)`, `songReady(s)`, `trackAudible(s,t)`, `songLen(s)`, `sorted(s)`, `secStart(s,sec)`, `log(ev,extra)`, `position()`, `autoTargets()`, `dbg(db)`, `pts(s)`, `targetOf(x)`, `KP()`, `songKey(s)`, `playingSong()`, `locked()`, `fmt(x)`, `songDur(s)`, `big(cls,label,sub,on,fn,title)`, `draw()`, `tog(k,label,hint)`, `lvl(k,label)`, `sel(k,label,opts,numeric)`

### `js/loudness.js`
- **Expone:** `window.SonoraLoudness`
- **Funciones (10):** `biquads(fs)`, `kWeighted(buf)`, `integrated(kbuf)`, `truePeak(buf)`, `measure(buf)`, `render()`, `run()`, `SonoraLoudness(()`, `L(ms)`, `toast(m)`

### `js/midi.js`
- **Expone:** `window.SonoraMIDI`
- **Funciones (19):** `init(interactive)`, `bind()`, `targetName(m)`, `handle(data)`, `learnPad(index,done)`, `learnMap(target,arg,done)`, `renderDot()`, `pulseDot()`, `renderLearn()`, `targetSelect(value,withControls=true)`, `argSelect(target,value,onch)`, `renderModal()`, `openSettings()`, `A()`, `P()`, `noteName(n)`, `srcName(m)`, `findMap(kind,ch,num)`, `learnCC(target,done)`

### `js/obra-template.js`
- **Expone:** `window.ObraTemplate`
- **Funciones (4):** `create()`, `ObraTemplate(()`, `A(code,cat,name,scenes,desc,format='',reci)`, `C(code,scene,trigger,effect,bank,exec,loc,)`

### `js/pads.js`
- **Expone:** `window.SonoraPads`, `window.SonoraActions`
- **Funciones (32):** `run(id,arg,value=1,isOff=false)`, `setControl(id,v)`, `getControl(id)`, `defaults()`, `pads()`, `playSample(i,vel)`, `stopPad(i,fade)`, `stopAllPads(fade)`, `stopLayer(L)`, `setLayerVol(L,v)`, `trigger(i,vel=1,isOff=false)`, `flash(i)`, `light(i,on)`, `panel()`, `editor(i,redraw)`, `SonoraActions(()`, `define(id,a)`, `defineControl(id,c)`, `lib()`, `tUI()`, `selT()`, `stepTrack(d)`, `flip(k)`, `volOf(v)`, `redrawMix()`, `setTrackVol(t,v)`, `I()`, `P(label,action,arg,color,o={})`, `lib(n)`, `layerVol(L)`, `draw()`, `save()`

### `js/partitura.js`
- **Expone:** `window.SoliPT`
- **Funciones (53):** `barsCache()`, `changed(why)`, `persist()`, `setSave(t)`, `loadFromState()`, `starterPiece()`, `outNode()`, `play(from=PT.pos)`, `stop(toStart=false)`, `tick()`, `liveOn(m,vel)`, `liveOff(m)`, `stepInsert(m,vel=96)`, `startRecording()`, `finishRecording()`, `modal(title,body,actions)`, `importFiles(files)`, `fitLoop()`, `reportModal(rep)`, `exportAs(fmt)`, `exportDialog()`, `freeze(opts)`, `freezeDialog()`, `ib(label,title,onclick,cls='')`, `renderTop()`, `instSelect(t)`, `renderTrackList()`, `pieceProps()`, `renderInspector()`, `layoutMain()`, `render()`, `onKey(e)`, `clamp(v,a,b)`, `piece()`, `H()`, `track()`, `segs()`, `close()`, `field(label,input,hint)`, `vals()`, `apply()`, `pv()`, `undoPv()`, `list(t,xs,cls)`, `safeName(s)`, `b(fmt,t,d2)`, `go(tracks,label)`, `set(t,k,v,label)`, `setP(key,v,label)`, `setM(k,v)`, `num(label,val,fn,attrs={})`, `mod(label,f)`, `durName(t)`

### `js/pianoroll.js`
- **Funciones (63):** `sel(opts,val,on,attrs={})`, `buildTools()`, `setTool(id)`, `variation(v)`, `fit(cv,w,h)`, `size()`, `centerOn()`, `visible(t,t0,t1,fn)`, `noteColor(t,n,selected)`, `draw()`, `drawKeys(m0,m1)`, `drawRuler(bs,t0,t1)`, `lanePoints()`, `drawLane()`, `hit(x,y)`, `ghostHit(x,y)`, `guardLocked()`, `bindGrid()`, `track(e,onMove,onUp,cv=R.grid)`, `pan(e)`, `autoScroll(p)`, `rectSelect(e,add)`, `dragNotes(e,h,copy,free0)`, `drawNote(e,free)`, `brush(e,free)`, `eraseDrag(e)`, `cutAt(n,at)`, `joinFrom(n)`, `bindRuler()`, `rulerMenu(e)`, `bindKeys()`, `bindLane()`, `buildLaneHead()`, `velDrag(e,p0,line)`, `laneTarget()`, `laneDrag(e,p0,line,erase)`, `reducePoints()`, `clamp(v,a,b)`, `DPR()`, `isBlack(m)`, `tx(t)`, `xt(x)`, `ty(m)`, `yt(y)`, `scalePcs()`, `toScale(m)`, `cv()`, `grp(...c)`, `b(l,tip,fn)`, `sOrAll()`, `laneRange()`, `laneVal(y)`, `laneY(v)`, `pos(e,cv)`, `mv(ev)`, `up(ev)`, `live()`, `put(tk)`, `at(p)`, `H()`, `off(ev)`, `applyAt(xa,xb,va,vb)`, `setRange(ta,tb,va,vb)`

### `js/plugins.js`
- **Expone:** `window.SonoraPluginUI`, `window.SonoraPlugins`
- **Funciones (16):** `register(p)`, `runUser(code,name)`, `installUser(code,name)`, `uninstallUser(name)`, `build(c,t)`, `openManager()`, `SonoraPlugins(()`, `get(id)`, `list(type)`, `onRegister(f)`, `defaults(p)`, `lfo(c,hz,depth,target)`, `pct(v)`, `userList()`, `sigOf(t)`, `render()`

### `js/production.js`
- **Expone:** `window.SonoraProduction`
- **Funciones (57):** `cueRole(c)`, `cueBuffer(c)`, `renderRecipeItem(r)`, `mixLayers(bufs)`, `quickGenerate(item,kind)`, `linkBuffer(item,bufferId)`, `toArrangement(item,role)`, `selectedClipToItem(item)`, `statusSelect(item)`, `ownerSelect(item)`, `playBuf(b,btn)`, `audioRow(item,kind)`, `boardItems()`, `progressBar(done,total)`, `renderProduction()`, `renderBoard(body,items)`, `renderList()`, `itemCard({kind,item,cat})`, `codeChips(text)`, `renderScenes(body)`, `renderCueSheet(body)`, `renderMotifs(body)`, `renderPending(body)`, `renderGuide(body)`, `targetOptions()`, `openDesign(item,kind,special)`, `genDef()`, `drawPreview(cv,b)`, `renderDesign()`, `resultId(name)`, `assignResult(name)`, `padSelect(g)`, `saveResult(g)`, `resultToArrangement(g)`, `renderNarration(main)`, `renderTakes()`, `fire(c)`, `go()`, `silenceAll()`, `sendConsole(text,code)`, `openConsole()`, `buildObra()`, `can(perm)`, `P()`, `asset(code)`, `cue(code)`, `isLive(c)`, `fmtDur(s)`, `itemBuffer(it)`, `statusOf(id)`, `describe(b)`, `doGen(layer)`, `useResult(b,info)`, `playResult()`, `stopResult()`, `paintActions()`, `proc(op,label)`

### `js/realsound.js`
- **Expone:** `window.SonoraReal`
- **Funciones (13):** `refresh()`, `get(p)`, `fetchSound(id)`, `keyForm(box,rerender)`, `panel(h)`, `credits()`, `SonoraReal(()`, `C()`, `pick(arr,i)`, `lvl(v,a,b,c)`, `queryOf(gen,p)`, `stop()`, `draw()`

### `js/recorder.js`
- **Expone:** `window.SonoraRecorder`
- **Funciones (21):** `openInput()`, `closeInput()`, `routeInput()`, `routeMonitor()`, `listDevices()`, `autoLatency()`, `ensureWorklet()`, `click(t,accent)`, `toggle()`, `stop(at)`, `discard()`, `finish(stopAt)`, `level()`, `drawMeters()`, `renderModal()`, `openSettings()`, `saveCfg()`, `armedTrack()`, `latency()`, `begin()`, `sel(val,opts,f)`

### `js/remote.js`
- **Expone:** `window.SonoraRemote`
- **Funciones (6):** `execute(m)`, `state()`, `setReceiver(on)`, `openModal()`, `C()`, `saveOsc()`

### `js/sampler.js`
- **Expone:** `window.SonoraSampler`
- **Funciones (7):** `noteFromName(name)`, `addZone(bufferId)`, `panel()`, `noteName(n)`, `cfg()`, `sel(val,opts,f)`, `knob(label,k,min,max,fmt,log)`

### `js/score-core.js`
- **Funciones (99):** `keyAlters(fifths)`, `spell(tono,fifths)`, `mk(paso,alter,tono)`, `enharmonic(d,prefer)`, `newId(p,pre='n')`, `newTrack(p,nombre,extra={})`, `newPiece(titulo='Piezanueva')`, `endTick(p)`, `tempoSegs(p)`, `tickToSec(segs,t)`, `secToTick(segs,sec)`, `bars(p,until)`, `barAt(p,tick)`, `noteSpelling(p,t,n)`, `cmdNotes(trackId,{add=[],del=[],mod=[]},label='Ed)`, `cmdSet(target,key,before,after,label='Cambiar')`, `cmdAddTrack(track,index,label='Añadirpista')`, `cmdRemoveTrack(p0,id,label='Eliminarpista')`, `cmdMoveTrack(from,to,label='Moverpista')`, `rng(seed)`, `quantize(notes,grid,{fuerza=1,ventana=1,modo='ini)`, `humanize(notes,{ticks=PPQ/32,vel=8,seed=7}={})`, `legato(notes)`, `invert(notes)`, `retrograde(notes)`, `scaleTime(notes,f)`, `resolveOverlaps(notes)`, `changeMode(notes,tonicPc,to)`, `newReport(nombre)`, `summarize(p,rep)`, `reportText(rep)`, `readMidi(buf,nombre='archivo.mid',opts={})`, `writeMidi(p,{ppq=960}={})`, `parseXml(src,rep)`, `readMusicXml(text,nombre='archivo.musicxml',opts={})`, `decompose(pos,L)`, `voicesOf(notes)`, `writeMusicXml(p,opts={})`, `diatonicOf(semis)`, `drumDisplay(t)`, `zipStore(files)`, `unzip(u8)`, `readMxl(buf,nombre='archivo.mxl',opts={})`, `writeMxl(p,opts={})`, `canonical(p)`, `loadSoliPieza(text)`, `importAny(name,buf,opts={})`, `clone(x)`, `clamp(v,a,b)`, `gcd(a,b)`, `pitchOf(d)`, `score(x)`, `nameES(d)`, `toneName(t,fifths)`, `fifthsShift(semis)`, `trackById(p,id)`, `byTick(a,b)`, `sortNotes(t)`, `bpmAt(p,t)`, `sigAt(p,t)`, `keyAt(p,t)`, `barLen(s)`, `trTotal(t)`, `put(p,v)`, `composite(cmds,label)`, `q(t)`, `staccato(notes,pct=0.5)`, `transpose(notes,semis)`, `bump(rep,k,n=1)`, `fmtBpm(b)`, `keyName(f,modo)`, `sec(t,l)`, `str4(o)`, `conv(t)`, `dec(d)`, `dedupe(arr)`, `u32(v)`, `vlq(v)`, `enc(s)`, `chunk(evs)`, `meta(t,ty,data,o=0)`, `ent(s)`, `kid(x,nm)`, `kids(x,nm)`, `txt(x,nm)`, `num(x,nm,d)`, `ign(k)`, `xmlEsc(s)`, `bin(p0,len)`, `tup(p0,len,n,m)`, `snapTo(t)`, `D(ticks)`, `CRC(()`, `crc32(u8)`, `le16(v)`, `read(name)`, `pick(o,ks)`, `saveSoliPieza(p)`, `hash(p)`

### `js/score-synth.js`
- **Expone:** `window.SoliSynth`
- **Funciones (26):** `noise(c)`, `patchOf(prog)`, `env(g,t,peak,a,d,s,end,r)`, `osc(c,type,f,t,stopAt,dest,detune=0)`, `note(c,dest,patch,m,vel,t,dur)`, `drum(c,dest,m,vel,t)`, `loadSoundFont(libId)`, `sfZones(o,bank,prog)`, `sfNote(c,dest,zones,m,vel,t,dur,oneShot)`, `trackChain(c,dest,t)`, `prepare(piece)`, `voiceFor(piece,t,sfs)`, `render(piece,{sampleRate=48000,tracks=null,tail)`, `Player(ctx,getDest)`, `chainFor(t)`, `click(at,accent)`, `scheduleRange(s0,s1)`, `pump()`, `preview(ctx,dest,piece,t,m,vel=100,dur=0.35)`, `mtof(m)`, `clamp(v,a,b)`, `nz(type,freq,q,a,decay,amp)`, `tone(f0,f1,decay,amp,type='sine')`, `playDur(n,d)`, `velOf(n)`, `C()`

### `js/score-worker.js`
- **Funciones (1):** `loadVerovio()`

### `js/scoreview.js`
- **Funciones (5):** `buildBar()`, `scrollInto(g)`, `exportSvg()`, `printScore()`, `clamp(v,a,b)`

### `js/script-import.js`
- **Expone:** `window.SonoraScriptImport`
- **Funciones (14):** `unzipEntry(buf,wanted)`, `docxBlocks(xml)`, `textBlocks(text)`, `col(header,...names)`, `build(blocks,fileName)`, `parseFile(file)`, `openDialog(file)`, `apply(P,makeTracks)`, `pick()`, `SonoraScriptImport(()`, `norm(s)`, `pText(p)`, `walk(node)`, `guess(text)`

### `js/sfxgen.js`
- **Expone:** `window.SonoraFX`
- **Funciones (28):** `off(dur,ch=2)`, `noise(c,dur)`, `bq(c,type,f,q=1,gain=0)`, `gain(c,v=1)`, `pan(c,v)`, `via(node,dest)`, `chain(...nodes)`, `direct(dur,fn)`, `addReverb(c,input,dest,mix,secs=3,decay=2.6)`, `reverbBuf(buf,mix,secs=3,decay=2.6,tail=true)`, `reverse(buf)`, `makeSeamless(buf,xf=1.5)`, `pitchShift(buf,ratio,grainMs=60)`, `mixInto(dst,src,at=0,g=1)`, `voice(c,dest,t0,dur,o)`, `step(c,dest,t,s,v,p)`, `metalHit(c,dest,t,v=1,base=1200,p=0)`, `knock(c,dest,t,v,f=170)`, `shimmer(c,dest,t0,dur,bright,rise=true)`, `chainFx(buf,build,tail=0)`, `SonoraFX(()`, `SR()`, `rnd(a,b)`, `pick(arr)`, `fin(b,peak=0.89)`, `P(k,label,min,max,def,extra={})`, `DUR(def=20,max=60)`, `PCT(v)`

### `js/soundai.js`
- **Expone:** `window.SonoraSoundAI`
- **Funciones (9):** `play(buf,role)`, `refresh()`, `improve(text)`, `generateOne(o)`, `keyForm(box,rerender)`, `render(main,h)`, `C()`, `stopPlay()`, `save(clear)`

### `js/stems.js`
- **Expone:** `window.SonoraStems`
- **Funciones (29):** `serverInfo()`, `loadFile(f)`, `separate()`, `separateAI()`, `setStems(stems)`, `applyPitch()`, `gainFor(id)`, `play()`, `stop(keep)`, `refreshGains()`, `mixdown()`, `downloadAll()`, `addToLibrary()`, `toArrangement()`, `toLive()`, `drawWave(cv,b,color)`, `updateBusy()`, `nudge(kind,d)`, `exportMenu()`, `seekFrom(e,node)`, `paintPos()`, `render()`, `explainer()`, `present()`, `fmt(s)`, `dur()`, `pos()`, `suffix()`, `dropZone(small)`

### `js/store.js`
- **Expone:** `window.SonoraStore`
- **Funciones (3):** `SonoraStore(()`, `db()`, `tx(mode,fn)`

### `js/tooltip.js`
- **Expone:** `window.SoliTips`
- **Funciones (8):** `adopt(e)`, `scan(root=document)`, `ensure()`, `show(e)`, `hide()`, `SoliTips(()`, `split(t)`, `target(n)`

### `js/ui.js`
- **Expone:** `window.SoliUI`
- **Funciones (7):** `run(btn,fn,o={})`, `finish(modal,{title='Listo',detail='',again=nul)`, `SoliUI(()`, `toast(m)`, `lbl(b)`, `restore()`, `bind(btn,fn,o)`

### `plugins/ejemplo-eco-pingpong.js`
- **Funciones (0):** 

### `server/assistant.js`
- **Funciones (9):** `create({DATA,readJson,send,saveFile})`, `status()`, `explain(e)`, `chat(req,res,me)`, `handle(p,m,req,res,me)`, `keyOf()`, `source()`, `clientFor(key)`, `out(o)`

### `server/freesound.js`
- **Funciones (9):** `create({DATA,readJson,send,saveFile,can})`, `search(q,{min=0,max=60,free=true,page=1}={})`, `preview(id)`, `handle(p,m,req,res,me,url)`, `LICENSE(url)`, `keyOf()`, `status()`, `api(p)`, `explain(r)`

### `server/server.js`
- **Funciones (61):** `load(name,def)`, `save(name,obj)`, `saveSoon(name,getter,ms=800)`, `spawnCmd(parts,opts={})`, `tryCmd(c)`, `detectCmd(envVar,candidates)`, `detectAI()`, `runTool(cmd,args,onLine)`, `findStem(dir,name)`, `splitWith(model,input,outDir,onPct)`, `runSeparation(job,input,work,name,me)`, `publicUser(u,full=false)`, `hashPassword(pw,salt=crypto.randomBytes(16)`, `checkPassword(u,pw)`, `makeUser({username,name,password,role='musico'})`, `parseCookies(req)`, `tokenOf(req,url)`, `userOf(req,url)`, `newSession(u)`, `send(res,code,body,headers={})`, `readBody(req,limit=1e6)`, `readJson(req,limit)`, `serveStatic(req,res,url)`, `backupNow(why)`, `listBackups()`, `replaceProject(doc,by,why)`, `runOut(cmd,args,ms=20000)`, `inventory()`, `renderEngine()`, `liveRender(buf,semis,tempo)`, `api(req,res,url)`, `wsAccept(req,socket,user)`, `frame(payload,opcode)`, `parseFrames(c)`, `onlineList()`, `ownsTrack(u,t)`, `trackChangeAllowed(u,old,next)`, `onMessage(c,msg)`, `oscString(buf,off)`, `parseOsc(buf,out=[])`, `oscToControl({addr,args})`, `startOsc()`, `encodeOsc(addr,args,tags)`, `parseOscLine(line)`, `consoleSend(lines)`, `openBrowser(u)`, `fileOf(n)`, `winQuote(a)`, `feed(d)`, `isRest(l)`, `set(p,msg)`, `stageP(x)`, `can(u,p)`, `safeId(id)`, `audioPath(id)`, `bye()`, `broadcast(obj,except)`, `broadcastPresence()`, `broadcastUsers()`, `pushMe(u)`, `oscPad(b)`

### `server/soundai.js`
- **Funciones (7):** `create({DATA,readJson,send,saveFile,can})`, `explain(r)`, `generate(body)`, `handle(p,m,req,res,me)`, `keyOf()`, `status()`, `call(payload)`

### `sw.js`
- **Funciones (0):** 

## A3. API HTTP y WebSocket del servidor

| Método | Ruta | Línea |
|---|---|---:|
| GET | `/` | 240 |
| GET | `/api/lab/inventory` | 346 |
| GET | `/api/status` | 351 |
| POST | `/api/setup` | 352 |
| POST | `/api/login` | 357 |
| POST | `/api/logout` | 365 |
| GET | `/api/me` | 366 |
| POST | `/api/me/password` | 367 |
| GET | `/api/users` | 373 |
| POST | `/api/users` | 374 |
| GET | `/api/console` | 403 |
| POST | `/api/console` | 404 |
| POST | `/api/console/send` | 410 |
| GET | `/api/live/render-info` | 415 |
| POST | `/api/live/render` | 416 |
| GET | `/api/backups` | 421 |
| POST | `/api/backups` | 425 |
| POST | `/api/backups/restore` | 430 |
| POST | `/api/project/new` | 438 |
| GET | `/api/settings` | 445 |
| POST | `/api/settings` | 446 |
| POST | `/api/separate` | 452 |
| GET | `/api/project` | 471 |

Tipos de mensaje WebSocket (`msg.t`) que el servidor maneja: `patch`, `presence`, `chat`, `transport`, `control`, `ctlstate`, `cue`

Variables de entorno: `ANTHROPIC_API_KEY`, `SONORA_FREESOUND_URL`, `FREESOUND_API_KEY`, `PORT`, `HOST`, `SONORA_DATA`, `SONORA_DEMUCS_CMD`, `SONORA_SEPARATOR_CMD`, `SONORA_KARAOKE_MODEL`, `SONORA_WIND_MODEL`, `SONORA_STRINGS_MODEL`, `SONORA_DEMUCS_MODEL_6`, `SONORA_DEMUCS_MODEL`, `SONORA_ELEVENLABS_URL`, `ELEVENLABS_API_KEY`

Roles y permisos por defecto (`ROLE_DEFAULTS`):
```js
const ROLE_DEFAULTS = {
  admin: Object.fromEntries(PERMS.map((p) => [p, true])),
  productor: { arrange: true, allTracks: true, createTracks: true, mix: true, master: true, production: true, show: true, upload: true },
  musico: { arrange: true, allTracks: false, createTracks: true, mix: true, master: false, production: true, show: false, upload: true },
  operador: { arrange: false, allTracks: false, createTracks: false, mix: false, master: false, production: false, show: true, upload: false },
  oyente: { arrange: false, allTracks: false, createTracks: false, mix: false, master: false, production: false, show: false, upload: false },
};
```

Permisos: `const PERMS = ['arrange', 'allTracks', 'createTracks', 'mix', 'master', 'production', 'show', 'upload']`

## A4. Documento sincronizado

`SYNC_KEYS = ['master', 'buses', 'production', 'live', 'pads', 'sampler', 'funcion', 'partitura']`

## A5. Claves de almacenamiento local

- `histKey(` (js/assistant.js)
- `'sonora_token'` (js/collab.js)
- `EXT_KEY` (js/extplug.js)
- `'sonora_launches'` (js/layout.js)
- `KEY(` (js/layout.js)
- `KEY` (js/plugins.js)
- `'sonora_intro_off'` (js/production.js)
- `KEY` (js/recorder.js)
- `KEY` (js/remote.js)
- `'sonora_token'` (remote.html)

## A6. Controles declarados en index.html

| id | Elemento | Texto / título |
|---|---|---|
| `btn-start` | button | Abrir la obra «Se nos ha dado un niño» |
| `btn-demo` | button | Proyecto de demostración |
| `t-home` | button | Al inicio (Inicio) |
| `t-stop` | button | Detener (doble = volver al inicio) |
| `t-play` | button | Reproducir / Pausa (Espacio) |
| `t-rec` | button | Grabar en pista armada (R) |
| `t-rec-set` | button | Grabación: entrada, nivel, cuenta previa, latencia |
| `t-loop` | button | Bucle (L) |
| `t-metro` | button | Metrónomo (M) |
| `bpm` | input |  |
| `sig` | select |  |
| `btn-undo` | button | Deshacer (Ctrl+Z) |
| `btn-redo` | button | Rehacer (Ctrl+Shift+Z) |
| `btn-help` | button | Atajos (?) |
| `btn-export` | button | Exportar la mezcla a WAV |
| `lib-search` | input |  |
| `file-input` | input |  |
| `folder-input` | input |  |
| `btn-regen` | button | Regenerar los loops de la biblioteca al tempo actual |
| `btn-add-track` | button | ＋ Pista |
| `snap` | select |  |
| `zoom` | input |  |
| `btn-split` | button | Dividir en el cursor (S) |
| `btn-dup` | button | Duplicar (Ctrl+D) |
| `btn-del` | button | Borrar (Supr) |
| `btn-edit` | button | Abrir en editor (E) |
| `ruler` | canvas |  |
| `arr-import` | button | Importar audio |
| `btn-add-track2` | button | ＋ Pista |
| `btn-stop-all` | button | ■ Detener todos los clips |
| `quant` | select |  |
| `btn-capture` | button | Pasa lo que suena en sesión al arreglo, en la posición del cursor |
| `ed-play` | button | ▶ Escuchar selección |
| `ed-stop` | button | ■ |
| `ed-selall` | button | Seleccionar todo |
| `ed-formants` | input | Conservar formantes (voces) |
| `ed-canvas` | canvas |  |
| `ed-goarr` | button | Ir al Arreglo |
| `ed-spectrum` | canvas |  |
| `master-preset` | select |  |
| `pt-fader` | input | Volumen de salida del máster (doble clic: 0 dB) |
| `master-meter` | canvas |  |
| `master-spectrum` | canvas |  |
| `btn-export2` | button | ⤓ Exportar mezcla máster (WAV) |
| `btn-stems` | button | ⤓ Stems por pista |
| `btn-stems-role` | button | ⤓ Stems por categoría |
| `help-close` | button | Cerrar |

Vistas (módulos) de la barra: `arrange`, `mixer`, `editor`, `master`, `score`, `instrument`, `stems`, `production`, `design`, `show`, `live`

## A7. Acciones asignables (A.define) y controles continuos (A.defineControl)

| Tipo | id | Nombre | Grupo | Archivo |
|---|---|---|---|---|
| botón | `cue-go` | GO (siguiente cue) | Función | js/cueengine.js |
| botón | `cue-stopall` | STOP ALL (todo al instante) | Función | js/cueengine.js |
| botón | `cue-fade` | Fade All | Función | js/cueengine.js |
| botón | `cue-pause` | Pausa / reanudar todo | Función | js/cueengine.js |
| botón | `cue-skip` | Omitir la cue en espera | Función | js/cueengine.js |
| botón | `cue-selected` | Go selected | Función | js/cueengine.js |
| botón | `cue-repeat` | Repetir la última cue | Función | js/cueengine.js |
| botón | `cue-dialog` | Bajo diálogo (alternar) | Función | js/cueengine.js |
| botón | `cue-panic` | Pánico (cortar todo) | Función | js/cueengine.js |
| botón | `cue-fire` | Disparar cue… | Función | js/cueengine.js |
| botón | `keypad-key` | Pad de tonalidad: tocar… | Pads de tonalidad | js/keypads.js |
| botón | `keypad-song` | Pad de tonalidad: la de la canción | Pads de tonalidad | js/keypads.js |
| botón | `keypad-stop` | Pad de tonalidad: apagar | Pads de tonalidad | js/keypads.js |
| botón | `keypad-sound` | Pad de tonalidad: siguiente timbre | Pads de tonalidad | js/keypads.js |
| botón | `launch-column` | Función: disparar columna… | Función | js/launcher.js |
| botón | `launch-layer-stop` | Función: parar capa… | Función | js/launcher.js |
| botón | `launch-stop-all` | Función: fundir todas las capas | Función | js/launcher.js |
| botón | `live-toggle` | Live: play / pausa | Live | js/live.js |
| botón | `live-stop` | Live: stop (al inicio) | Live | js/live.js |
| botón | `live-fade` | Live: fade in/out | Live | js/live.js |
| botón | `live-loop` | Live: loop (una vez más) | Live | js/live.js |
| botón | `live-repeat` | Live: loop infinito | Live | js/live.js |
| botón | `live-confirm` | Live: confirmar salto | Live | js/live.js |
| botón | `live-cancel` | Live: cancelar salto | Live | js/live.js |
| botón | `live-pad` | Live: pad on/off | Live | js/live.js |
| botón | `live-panic` | Live: PÁNICO (todo) | Live | js/live.js |
| botón | `live-section` | Live: ir a sección… | Live | js/live.js |
| botón | `live-next-section` | Live: siguiente sección | Live | js/live.js |
| botón | `live-prev-section` | Live: sección anterior | Live | js/live.js |
| botón | `live-next-song` | Live: siguiente canción | Live | js/live.js |
| botón | `live-prev-song` | Live: canción anterior | Live | js/live.js |
| botón | `live-play-song` | Live: tocar canción… | Live | js/live.js |
| continuo | `live-seq` | Live · zona sala | Live | js/live.js |
| continuo | `live-guide` | Live · zona monitor | Live | js/live.js |
| continuo | `live-master` | Live · master de la canción | Live | js/live.js |
| botón | `none` | — Sin asignar — |  | js/pads.js |
| botón | `sample` | Reproducir sonido | Sonido | js/pads.js |
| botón | `cue-go` | GO (siguiente cue) | Función | js/pads.js |
| botón | `cue-fade` | Fundir todo (3 s) | Función | js/pads.js |
| botón | `cue-panic` | Pánico (cortar todo) | Función | js/pads.js |
| botón | `cue-fire` | Disparar cue… | Función | js/pads.js |
| botón | `transport` | Play / pausa del arreglo | Estudio | js/pads.js |
| botón | `scene` | Lanzar escena de Sesión | Estudio | js/pads.js |
| botón | `bus-mute` | Silenciar categoría | Mezcla | js/pads.js |
| botón | `tap` | Tap tempo | Estudio | js/pads.js |
| botón | `play` | Reproducir | Transporte | js/pads.js |
| botón | `stop` | Detener (2.ª vez: al inicio) | Transporte | js/pads.js |
| botón | `record` | Grabar on/off | Transporte | js/pads.js |
| botón | `loop` | Bucle on/off | Transporte | js/pads.js |
| botón | `metronome` | Metrónomo on/off | Transporte | js/pads.js |
| botón | `bar-back` | Un compás atrás | Transporte | js/pads.js |
| botón | `bar-fwd` | Un compás adelante | Transporte | js/pads.js |
| botón | `home` | Ir al inicio | Transporte | js/pads.js |
| botón | `undo` | Deshacer | Transporte | js/pads.js |
| botón | `redo` | Rehacer | Transporte | js/pads.js |
| botón | `track-next` | Pista siguiente | Pistas | js/pads.js |
| botón | `track-prev` | Pista anterior | Pistas | js/pads.js |
| botón | `track-mute` | Mute de la pista | Pistas | js/pads.js |
| botón | `track-solo` | Solo de la pista | Pistas | js/pads.js |
| botón | `track-arm` | Armar la pista para grabar | Pistas | js/pads.js |
| continuo | `track-vol` | Pista seleccionada · volumen | Pistas | js/pads.js |
| continuo | `track-pan` | Pista seleccionada · paneo | Pistas | js/pads.js |
| botón | `inst-next` | Sonido siguiente | Instrumento | js/pads.js |
| botón | `inst-prev` | Sonido anterior | Instrumento | js/pads.js |
| botón | `inst-preset` | Elegir sonido… | Instrumento | js/pads.js |
| botón | `arp-toggle` | Arpegiador on/off | Instrumento | js/pads.js |
| botón | `oct-up` | Octava + | Instrumento | js/pads.js |
| botón | `oct-down` | Octava − | Instrumento | js/pads.js |
| botón | `inst-sustain` | Sustain (mientras se mantiene) | Instrumento | js/pads.js |
| botón | `inst-rec` | Grabar el instrumento on/off | Instrumento | js/pads.js |
| botón | `view` | Ir a la vista… | Vistas | js/pads.js |
| continuo | `master` | Volumen máster | Mezcla | js/pads.js |
| continuo | `instrument-cutoff` | Instrumento · filtro | Instrumento | js/pads.js |
| continuo | `instrument-volume` | Instrumento · volumen | Instrumento | js/pads.js |
| botón | `pads-stop` | Parar todos los pads | Pads | js/pads.js |
| botón | `pad-layer-stop` | Parar una capa de pads | Pads | js/pads.js |
| botón | `pad-trigger` | Tocar un pad | Pads | js/pads.js |

## A8. Atajos de teclado detectados en el código

- `js/app.js`: `Enter`
- `js/cueengine.js`: `audio` `sfr` `level` `xfade` `goto` `call` `send` `action` `cue` `prev` `allPrev` `except` `role` `note` `Escape`
- `js/partitura.js`: `Escape`
- `js/pianoroll.js`: `Escape`
- `js/stems.js`: ` `
