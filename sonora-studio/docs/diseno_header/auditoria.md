# Auditoría del header · Fase 0

Solo lectura: no se cambió ningún archivo de código. Se añadieron `docs/Sonora_Header_rediseno.md` (copia de la especificación) y esta carpeta con capturas y mediciones (`_medidas.json`).
Versión auditada: Sonora Studio 0.10.0, rama `claude/confident-lovelace-3j7k7g`.

> **Aviso sobre las capturas.** El entorno donde las tomé no tiene internet, así que la fuente Inter (que la app pide a Google Fonts) no cargó y el texto sale en la fuente de respaldo. Las medidas de altura son fiables; los anchos de texto pueden variar unos píxeles en tu PC. Pásame tu captura original (`docs/diseno_header/antes_original.png`) para comparar.

---

## 1. Mapa de archivos

| Qué | Dónde |
|---|---|
| Marcado de las dos filas (logo, transporte, contador, BPM, compás, vistas) | `index.html` líneas 34–78 (`<header class="topbar">` y `<div class="viewbar">`) |
| Botones de la derecha de la fila 1 (MIDI, plugins, remoto, ajustes) | **Se crean con JS** en `js/layout.js` → `topButtons()` |
| Botón ✦ Asistente | **Se crea con JS** en `js/assistant.js` (última línea, se inserta antes de `#people`) |
| Racimo derecho de la fila 2 (Nuevo, Abrir, ···, punto, avatares, ⇄, chat, Equipo, yo) | **Se crea con JS** en `js/collab.js` → `renderPeople()` y `projectButtons()` |
| Lógica del transporte y contador | `js/app.js` (`updateTransportUI` l. 479, `updateTime` l. 859, `tick` l. 1481, `bind` l. 1500+, `setView` l. 458, `onKey` l. 1565) |
| Ajustes de grabación (el ▾) | `js/recorder.js` (`openSettings`, medidor `.rec-meter`) |
| Estilos | Un solo archivo, `css/style.css`: topbar l. 77–100, avatares/vistas l. 346–366, v3 l. 690–694, asistente l. 991–992 y 1221, `.proj-more` l. 1135, transporte grabando l. 896–902 |
| Variables CSS | `:root` de `css/style.css` l. 1–19 (`--accent`, `--accent2`, `--hot`, `--warn`…) y escala de espacio `--s1…--s8` l. 311 |
| Temas y acento elegible | `js/layout.js` (`THEMES`, `applyUI`) |

**Hallazgo importante:** la mitad de los controles del header **no existen en `index.html`**: los construyen tres archivos de JS. Rediseñar el marcado implica tocar `layout.js`, `assistant.js` y `collab.js` además del HTML y el CSS.

## 2. Árbol del header y módulo activo

```
header.topbar (flex, 58 px)
├─ .logo  (.logo-wave de 5 degradados + «SONORA» + <em>studio</em>)   [clic → «Acerca de»]
├─ .transport  [⏮ ■ ▶ ● ▾ ⟲ ♩]   (#t-home #t-stop #t-play #t-rec #t-rec-set #t-loop #t-metro)
├─ .lcd  (#lcd-bars + #lcd-time)
├─ .tempo  (#bpm input number · #sig select)
├─ .grow
└─ .top-actions  [↶ ↷ | 🎹 🔌 📱 ⚙ (JS) | ? | ⤓ Exportar WAV]
div.viewbar (flex, 40 px, overflow-x: auto)
├─ nav#views > 3 × .vgroup (<em>etiqueta</em> + botones data-view)
├─ #btn-assistant (✦, JS)
└─ #people (JS, se reconstruye entero)
```

El módulo activo lo marca `setView()` con `classList.toggle('active')` sobre `#views button` y `document.body.dataset.view`. **No hay `role="tab"` ni `aria-current`**: solo la clase `.active` (el `nav` tiene `aria-label="Vistas"`). La especificación pide "conservar la semántica actual"; hoy no existe, habría que añadirla.

## 3. Inventario de controles

| Control | Icono hoy | Archivo | Manejador | Qué hace realmente | Estados |
|---|---|---|---|---|---|
| Inicio | ⏮ (texto) | app.js l. 1503 | `#t-home.onclick` | `seek(0)` y vuelve el scroll al inicio | — |
| Stop | ■ | app.js l. 1502 | `#t-stop.onclick = stop` | Detiene; doble pulsación vuelve al inicio | — |
| Play | ▶ / ❚❚ | app.js l. 480 | `updateTransportUI` | Reproduce/pausa. **El icono se cambia con `textContent`** | `.on` = reproduciendo |
| Rec | ● | app.js / recorder.js | `toggleRecord` (tecla R) | Graba en la pista armada | `.on` (con animación de pulso), `.count` (cuenta previa, ámbar) |
| **▾ junto a Rec** | ▾ + minimedidor | recorder.js l. 230 | `#t-rec-set` → `openSettings` | **Abre «Ajustes de grabación»**: entrada, nivel, cuenta previa, latencia. Su barra pequeña es el medidor de entrada (`.rec-meter`), por eso no es un simple chevron | — |
| Loop | ⟲ (carácter) | app.js l. 1505 | alterna `S.loop.on` (tecla L) | Bucle de reproducción. **Hoy se parece a deshacer** | `.on` |
| Metrónomo | ♩ (carácter) | app.js l. 1506 | alterna `S.metronome` (tecla M) | Click de metrónomo | `.on` |
| BPM | input number | app.js l. 1507 | `onchange` | Cambia el tempo (40–240) | — |
| Compás | select 4/4, 3/4, 6/8 | app.js l. 1513 | `onchange` | Cambia `S.sig` y repinta | — |
| Deshacer / Rehacer | ↶ ↷ (caracteres) | app.js | `undo` / `redo` | Ctrl+Z / Ctrl+Shift+Z | — |
| **🎹** | emoji | layout.js | `SonoraMIDI.openSettings` | **No es un teclado virtual**: abre «MIDI y controladores» (id `midi-dot`, parpadea al recibir MIDI) | — |
| 🔌 | emoji | layout.js | `SonoraPluginUI.openManager` | Gestor de plugins | — |
| 📱 | emoji | layout.js | `SonoraRemote.openModal` | Control remoto: celular y OSC | — |
| ⚙ | carácter | layout.js | `openCustomize` | **Personalizar la interfaz**: tema, color de acento, tamaño, paneles, vistas visibles | — |
| ? | texto | index.html | `#btn-help` | Ventana de atajos | — |
| Exportar WAV | ⤓ + texto | app.js | `#btn-export` | Exporta la mezcla | Relleno violeta con degradado y sombra |
| 8 módulos | texto (+ número 1–8) | index.html / app.js | `setView` | Cambian de vista (teclas 1–8) | `.active` |
| **✦ Asistente** | carácter + texto | assistant.js | `toggle` | **Asistente de Claude** (consultas y generaciones). Su texto se oculta bajo 1640 px | `.on` |
| + Nuevo | ＋ (carácter ancho) | collab.js | `openNewProject` | Proyecto nuevo (el actual pasa a copias de seguridad). Solo admin si hay servidor | — |
| Abrir | ⤒ | collab.js | `openFile` | Abre un `.sonora` | — |
| ··· | select | collab.js | `onchange` | «Guardar en archivo (.sonora)» y «Copias de seguridad…» | — |
| **Punto verde** | círculo CSS | collab.js `setSync` | — | **Estado de sincronización** con el equipo: verde ok, ámbar guardando, rojo sin conexión. Solo con servidor | 3 estados |
| **Avatar 1 (sin botón)** | iniciales | collab.js l. 321 | — | **Lista de usuarios conectados** (hasta 5), con el color de cada uno | — |
| ⇄ | carácter | collab.js | alterna `C.follow` | **Escucha conjunta**: cuando alguien da Play, los que la tengan activa reproducen igual | `.on` (muestra «⇄ Juntos») |
| 💬 | emoji | collab.js | `toggleChat` | Chat del equipo, con insignia de no leídos | — |
| 👥 Equipo | emoji + texto | collab.js | `openAdmin` | Usuarios y permisos. **Solo administrador** | — |
| **Avatar 2 (botón)** | iniciales | collab.js | `openMe` | **Tu cuenta** (nombre, rol, cerrar sesión) | — |

**Los dos avatares «J»:** el primero es la lista de conectados (y **te incluye a ti**); el segundo es tu cuenta. Por eso ves la misma inicial dos veces. El aro violeta no es el acento de la app: es **el color propio que el servidor asigna a ese usuario** (`--uc`). Propuesta: la lista de conectados debería mostrar solo a *los demás* y mantener el botón «yo» aparte. No lo ejecuto.

## 4. Módulos y grupos en el código vs. la captura

Coinciden exactamente: **Estudio** (Arreglo, Mezcla, Editor, Máster, Instrumento, Separar), **Obra** (Producción, Diseño, Función), **Escenario** (Live). Diferencias menores:
- Los botones llevan una insignia numérica 1–8 (atajo de teclado); Instrumento y Separar no la tienen. La especificación no la menciona; hoy se oculta bajo 1650 px.
- `layout.js` oculta por defecto una vista `session` que ya no existe (resto de versiones anteriores). Inofensivo.
- El usuario puede ocultar vistas desde ⚙ → «Vistas en la barra» (atributo `hidden` en los botones).

## 5. Inventario de color

| Elemento | Color hoy | De dónde sale |
|---|---|---|
| Acento de interfaz | violeta `#8b6cff` | `--accent`. **Lo puede cambiar el usuario** (⚙ → Color de acento, 7 opciones) |
| Exportar WAV | violeta con **degradado y sombra** | `.btn.primary` (l. 41) |
| Contorno ✦ | violeta claro `rgba(167,139,250,.55)` | `.ai-btn` (l. 991) |
| Contador | verde azulado `#00d9b0` + sombra interior | `--accent2`, `.lcd` / `.lcd-main` |
| Punto verde de sync | `--live` (= `#00d9b0`) con halo | `.sync-dot.ok` |
| Pestaña activa Estudio | subrayado `--accent` (violeta) | `.viewbar .views button.active` |
| **Pestaña activa Obra** | **dorado `#fbbf24`** | `.vgroup.obra button.active` (l. 355) |
| Pestaña activa Escenario | verde azulado | `.vgroup.stage button.active` (l. 691) |
| Loop/Click encendidos | violeta translúcido | `.tbtn.toggle.on` |
| Play encendido | verde azulado sólido | `.tbtn.play.on` |
| Rec | rojo `#c45` / `--hot`, **pulso animado** | `.tbtn.rec` |
| Logo | 5 degradados: verde azulado, violeta, rosa | `.logo-wave`; **se comparte con la pantalla de inicio** |
| Avatares | color propio de cada usuario | `--uc` |

La pestaña activa tiene **tres colores de marca distintos según el grupo** (violeta, dorado, verde azulado), no solo el dorado que se veía en la captura.

**Usos fuera del header** (recuento aproximado por texto en `style.css` y `js/*.js`):
- Violeta literal: **43** en el CSS y **19** en JS, además de **71** usos de `var(--accent)`.
- Dorado/ámbar (`#fbbf24`, `#f59e0b`, `--warn`…): **46** en el CSS.
- Verde azulado (`--accent2`, `--live`, `#00d9b0`): **33** en el CSS.

Conclusión: el violeta es el acento de **toda** la app, no solo del header. Aplicar los tokens solo al header dejará dos paletas conviviendo, como ya prevé la especificación.

## 6. Iconos y fuentes

- **Iconos:** no hay librería ni SVG. Todo son **caracteres Unicode y emojis del sistema**: ⏮ ■ ▶ ❚❚ ● ▾ ⟲ ♩ ↶ ↷ ⤓ ⤒ ⋯ ＋ ✦ ⇄ ⚙ ? y los emojis 🎹 🔌 📱 💬 👥. Los emojis se dibujan a color con la fuente del sistema, así que cambian de aspecto en Windows, Mac y Linux. Solo `icon.svg` (icono de la app) existe como SVG. **Hace falta decidir el conjunto** (§3.5 de la especificación); no instalo nada sin tu aprobación.
- **Fuentes:** `index.html` líneas 7–8 piden **Inter** (400–700) y **JetBrains Mono** (500) a **Google Fonts**. No están empaquetadas. El service worker solo guarda archivos del mismo origen, así que **sin internet la app cae a la fuente del sistema**. Esto contradice la regla 7 de la especificación (todo funciona sin internet) y ya afecta hoy a la app en el teatro.
- **Números tabulares:** Inter los soporta y `body` ya tiene `font-variant-numeric: tabular-nums`. El contador usa JetBrains Mono (monoespaciada). `slashed-zero` no está aplicado.

## 7. Adaptación a distintos anchos (medido)

Hoy se adapta con `@media` sobre el **viewport** (1650, 1380, 1100 y 900 px), no con container queries.

| Ancho | Alto filas | Compás visible | Contador | Etiquetas de grupo | ✦ con texto | Fila 2: ¿se corta? | Solapes |
|---|---|---|---|---|---|---|---|
| 1920 | 58 + 40 | sí | 150 | sí | sí | no | 0 |
| 1600 | 58 + 40 | sí | 150 | sí | no | no | 0 |
| 1536 | 58 + 40 | sí | 150 | sí | no | no | 0 |
| 1366 | 58 + 40 | **no** | 120 | sí | no | **sí** (contenido 1421 px en 1366) | 0 |
| 1280 | 58 + 40 | **no** | 120 | sí | no | **sí** (1421 en 1280) | 0 |
| 1100 | 58 + 40 | **no** | 120 | no | no | **sí** (1247 en 1100) | 0 |

- **Compás desaparece desde 1380 px.** La especificación dice que Compás y BPM nunca se ocultan.
- **En 1366, 1280 y 1100 el racimo derecho de la fila 2 se sale del borde**: la fila tiene `overflow-x: auto`, así que se desplaza, pero a simple vista chat, Equipo y tu avatar quedan cortados. El ancho de 1366 es muy común en portátiles.
- La fila 1 nunca desborda; no hubo solapes de controles en ningún ancho.
- **Alturas reales: 58 + 40 = 98 px**, no 52 + 36 = 88 como supone la especificación ("igual que hoy"). El margen lateral actual es de 12 px, no 16.
- **Zoom de interfaz:** ⚙ → «Tamaño de la interfaz» (0,9 a 1,25) aplica `body.style.zoom`. Eso **no** dispara los `@media` como lo haría la escala del 125 % de Windows, así que el caso «1536 = 1920 al 125 %» solo se puede probar con la escala del sistema, no con ese ajuste. En mis capturas de 1536 emulé solo el ancho.

## 8. Nombre del proyecto y estado de guardado

- **Nombre:** existe, en `S.production.title` (lo usan el nombre del archivo `.sonora` y las copias de seguridad). **Hoy no se muestra en el header.**
- **Estado de guardado:** existe en dos formas y ninguna está en el header de forma unificada:
  - Sin servidor: el texto `#autosave-note` («Autoguardado» / «Guardado HH:MM») que aparece en la fila 2.
  - Con servidor: el punto `#sync-dot` (ok / guardando / sin conexión).
- **No existe «Sin guardar»**: el guardado es automático cada 3 s. El estado más parecido es «guardando…». Por la regla 5, no inventaré un dato que no existe: el bloque de identidad podría mostrar el nombre y el estado real de sincronización.

## 9. Contador y rendimiento

- `tick()` corre con `requestAnimationFrame` **siempre**, incluso parado, y en cada fotograma llama a `updateTime()`, que escribe `textContent` de `#lcd-bars` y `#lcd-time` (2 escrituras por fotograma, aunque el texto no cambie).
- Medido con un `MutationObserver` durante 2 s de reproducción: **240 mutaciones en el contador** y solo **4 en el resto del header** (cambios de clase y de icono de Play). Es decir, **el contador ya está aislado**; no se reconstruye el header.
- **Ancho:** el `.lcd` tiene `min-width: 150px`; con `1.1.1`, `99.4.4` y `999.4.4` mide **150 px en los tres casos**. Ya cumple el criterio de ancho fijo. (El `min-width` es del contenedor, no de cada celda, porque hoy no hay celdas.)
- Oportunidad sin riesgo: escribir solo cuando el texto cambia. Es un cambio de lógica; lo propongo, no lo hago.
- `#people` **sí** se reconstruye completo (`innerHTML = ''`) cada vez que cambia el chat, la sincronización o los usuarios; no depende de la reproducción.
- **Conflicto con la regla 3:** el icono de Play se cambia con `textContent` (▶ ↔ ❚❚) en `updateTransportUI`. Para poner SVG hay que cambiar esa línea (por ejemplo, alternar una clase y dibujar el icono con CSS). Es una edición mínima en `app.js`; necesito tu permiso.

## 10. Capturas «antes»

`docs/diseno_header/fase0_1920.png`, `fase0_1600.png`, `fase0_1536.png`, `fase0_1366.png`, `fase0_1280.png`, `fase0_1100.png` (recorte de los 110 px superiores, a doble resolución). Mediciones completas en `_medidas.json`.

## 11. Riesgos y mitigaciones

| # | Riesgo | Mitigación propuesta |
|---|---|---|
| 1 | El header lo construyen 3 archivos JS además del HTML; es fácil dejar controles sin restilizar | Cambiar solo clases y marcado de esos tres puntos, sin tocar manejadores; comprobar con el inventario de la §3 |
| 2 | **Acento elegible por el usuario** (⚙): la especificación fija un único acento verde azulado | Decidir si el acento del header sigue a `--accent` o se queda fijo; propongo usar `--sonora-accent` fijo en el header y retirar la elección de acento solo cuando se unifique el tema |
| 3 | **Temas** (Estudio, Escenario negro, Medianoche, Pizarra) cambian `--bg`, `--panel`… y los tokens nuevos no los seguirían | Definir los tokens del header en función de las variables del tema, o fijarlos y avisar de que el header ignora el tema |
| 4 | `.logo-wave` se comparte con la pantalla de inicio | Acotar el logo monocromo a `.topbar .logo-wave` |
| 5 | `Play` cambia de icono con `textContent` | Pedir permiso para una edición mínima en `app.js` (alternar clase) |
| 6 | Fuentes en Google Fonts: sin internet el header cambia de aspecto y de anchos | Empaquetar Inter y JetBrains Mono en el proyecto (archivos locales) y cachearlos en el service worker |
| 7 | Emojis y caracteres como iconos | Reemplazarlos por SVG de un solo conjunto, previa aprobación |
| 8 | Compás oculto bajo 1380 px y racimo derecho cortado en 1366 | Reordenar el responsive según §5 de la especificación; el 1366 es el caso a vigilar |
| 9 | Un `min-width` en `ch` para cada celda puede variar entre Inter y la fuente de respaldo | Usar la fuente monoespaciada local para posición y tiempo |
| 10 | `.viewbar` tiene `overflow-x: auto` y el racimo derecho queda dentro del desplazamiento | Separar la navegación (con scroll) del racimo derecho (fijo) |
| 11 | El tooltip nativo `title` ya existe en casi todos los botones (no es cierto que falten); pero no hay `aria-label` y varios botones no tienen tooltip (`✦` sí, `BPM`/`Compás` no, Exportar no) | Componente de tooltip propio más `aria-label` en los botones solo-icono, leyendo los atajos del mapa existente |
| 12 | Animaciones existentes en el header (pulso de Rec, `transition` de 100 ms) y degradados/sombras en `.topbar`, `.lcd`, Exportar, `.logo-wave` | Se retiran en la Fase 2; son estilos, no lógica |

## Decisiones que necesito de ti antes de la Fase 1

1. **Rama.** La especificación pide crear `diseno-header`. En esta sesión solo puedo subir a `claude/confident-lovelace-3j7k7g`; seguiré en esa rama salvo que me indiques otra cosa.
2. **Iconos.** No hay conjunto. ¿Apruebas Lucide (local, importando solo los iconos usados)?
3. **Acento y temas** (riesgos 2 y 3): ¿el header usa el verde azulado fijo y se ignora el acento que el usuario elige en ⚙, o prefieres que siga el acento elegido?
4. **Play con SVG** (riesgo 5): ¿autorizas la edición mínima en `app.js`?
5. **Fuentes.** ¿Empaqueto Inter y JetBrains Mono en el proyecto para que funcione sin internet?
6. **Avatares.** ¿Quito de la lista de conectados al usuario actual (ya tiene su botón)?
7. Tu captura original en `docs/diseno_header/antes_original.png`.
