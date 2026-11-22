# Partitura: auditoría, decisiones y resultados de las pruebas

Soli 0.14 · 22 nov 2026. Corresponde a la especificación «Soli · módulo PARTITURA», §12 (Fase 0) y §13 (pruebas). El informe se escribió después de construir las fases 1 a 3, así que incluye los resultados de las pruebas.

## 1. Lo que ya había en Soli

| Tema | Hallazgo |
|---|---|
| Stack | JavaScript sin compilación (scripts globales `window.*`) y servidor Node sin dependencias. |
| Motor de audio | Un solo `AudioContext` en `engine.js`. Cada pista pasa por su canal, luego por un bus de categoría (Score, Soundtrack…) y luego por el máster. |
| Piano roll | **No existía.** «Instrumento» graba tomas MIDI (`ins.takes`) y las exporta, sin editor. «Editor» trabaja con onda de audio. «Arreglo» trabaja con clips de audio. |
| Código MIDI | `instrument.js` tiene `takeToMidi`, solo para escribir. `midi.js` maneja la entrada Web MIDI. No había lector de MIDI. |
| Deshacer | Instantáneas JSON del proyecto completo (`commit()`), con un máximo de 150. |
| Proyecto | Documento JSON sincronizado por WebSocket con el servidor (`project.json`), más autoguardado en IndexedDB. |
| Tokens | `css/tokens.css` (`--soli-*`), del rediseño del Header. |

## 2. Decisiones tomadas

- **Modelo propio, separado de la vista** (`js/score-core.js`). No usa el DOM ni Web Audio, y corre igual en la página, en un Web Worker y en Node, donde se prueba.
- **Ticks enteros a 20160 por negra.** Los archivos de 960 y 10080 PPQ se convierten sin redondeo.
- **Deshacer propio por comandos.** Cada pieza tiene su historial, sin límite dentro de la sesión. No usa las instantáneas del proyecto, porque copiar 100 000 notas en cada cambio sería inviable. Un arrastre es una sola transacción.
- **Notas enteras en el modelo.** Las ligaduras de unión del MusicXML se unen al importar y se vuelven a generar al exportar o dibujar, donde las pide el compás.
- **Velocity por defecto: 90.** Las dinámicas (p, mf, f…) se convierten en velocity. El staccato acorta la nota solo al sonar; en el modelo queda su duración escrita.
- **Guardado.** `.soli-pieza` es JSON canónico y determinista. Las piezas viajan con el proyecto en `partitura` (servidor y autoguardado local), igual que Live y Función.

## 3. Dependencias y licencias

| Función | Elección | Licencia | Motivo |
|---|---|---|---|
| Leer/escribir MIDI | Código propio en `score-core.js` | — | Son unas 150 líneas. Evita una dependencia y se prueba en Node. |
| Descomprimir `.mxl` | `DecompressionStream('deflate-raw')` del navegador | — | Ya viene en Chrome/Edge y en Node. No hace falta `fflate`. |
| Leer XML | Lector propio, seguro | — | `DOMParser` no existe en los Web Workers. El lector ignora el DOCTYPE y no expande entidades externas. |
| Dibujar la partitura | **Verovio 6.4.1** (`vendor/verovio/`) | LGPL-3.0-only | Conserva el `id` de cada nota (comprobado: con `svgHtml5` lo pone en `data-id`). Dibuja clave 8va, armaduras y alteraciones. Corre en un Worker. Para uso propio no hay problema; si Soli se distribuye, hay que revisar las obligaciones de la LGPL. |
| Sintetizador | Instrumentos General MIDI sintetizados con nodos nativos de Web Audio, más un SoundFont (.sf2) del usuario con el lector que ya tenía Soli (`extplug.js`) | — | Los nodos nativos suenan en el hilo de audio. Las notas se programan con 2,5 s de adelanto, así que un bloqueo de la interfaz no corta el audio (prueba 12). No incluye `spessasynth_lib`. |
| SoundFont por defecto | **Ninguno incluido** | — | No se pudo verificar la licencia de uno bueno y pequeño para incluirlo en la carpeta. El usuario puede cargar el suyo (SF2) en Pieza → Sonido. |
| Pruebas | Playwright (ya en el entorno), Node y Python (`numpy`, `music21`) | — | Solo para pruebas; no se distribuyen. |

## 4. Resultados de las pruebas de aceptación (§13)

| # | Prueba | Resultado |
|---|---|---|
| 1 | Equivalencia MIDI/XML | ✓ 2 notas: 93/92, inicios 0/20160, duraciones 20160/60480, 60 BPM, 4/4. Las únicas diferencias son tonalidad, velocity (92/90) y nombre de pista. |
| 2 | Ida y vuelta MIDI | ✓ Conserva tono, inicio, duración, velocity y tempo. `music21` lee el original y el exportado y obtiene lo mismo. |
| 3 | Ida y vuelta MusicXML | ✓ Modelo idéntico, también con una pieza de tresillos, ligaduras entre compases, acordes, dos voces, dos pentagramas y trompeta en Si♭. |
| 4 | Los 19 leitmotivs | — Requiere la carpeta `Leitmotivs`. No probado. |
| 5 | Informe con archivos dañados | ✓ SMPTE, formato 2, `score-timewise`, `.mxl` dañado, nota sin note-off y pista vacía dan cada uno su mensaje. La aplicación no se rompe. |
| 6 | Exactitud del audio (Python) | ✓ Nota 1 en 0,04 ms; nota 2 en 1,000 s ±0,04 ms; final en 4,000 s ±0,04 ms. También ✓ a 90 BPM y con un cambio de tempo a mitad. |
| 7 | Deshacer (propiedad) | ✓ 200 secuencias aleatorias: deshacer todo y rehacer todo dejan el mismo hash. |
| 8 | Guardado | ✓ `.soli-pieza` → cargar → guardar da un archivo idéntico. Tras recargar la página, las piezas vuelven idénticas y nada suena solo. |
| 9 | Archivos reales de MuseScore/Sibelius | — Requiere los archivos. No probado. |
| 10 | Resoluciones | ✓ 96, 120, 240, 384, 480, 960, 1000 y 1920 PPQ. |
| 11 | Rendimiento | ✓ Importar 100 000 notas: ~0,3–0,5 s en el Worker, con pausas de la interfaz de hasta ~0,15 s al recibir el resultado. Piano roll con 50 000 notas en pantalla: ~5 ms por cuadro en Chromium sin GPU. |
| 12 | Audio independiente de la interfaz | ✓ Con el hilo principal bloqueado 2 s, ningún bloque de audio en silencio. |
| 13 | Sin notas colgadas | ✓ Borrar una nota que suena la calla. Al saltar, parar o cambiar de pieza no queda ninguna voz. |
| 14 | Sin internet | ✓ Ninguna petición fuera de Soli al importar un XML con DOCTYPE. Verovio va incluido en Soli. |
| 15 | Fidelidad de la partitura | ✓ Clave de Sol con 8va, armadura de Re mayor y Sol♯ con alteración. El clic en una nota selecciona la misma en el piano roll (mismo id). |
| 16 | Diseño | ✓ Usa los tokens `--soli-*`: oscuro, plano, un acento, foco visible y números tabulares. La partitura se dibuja sobre papel claro para que se lea. |

## 5. Sin hacer o sin verificar

- Las pruebas 4 y 9 necesitan los archivos de Joao.
- Las repeticiones y casillas de 1.ª/2.ª vez se informan como ignoradas: se reproducen sin repetir.
- Las ligaduras de expresión, la letra, el cifrado y los reguladores se informan como ignorados y no se editan (N3 de la especificación).
- La latencia de grabación con el teclado de Joao no se midió.
- No hay que verificar `fflate` ni `midi-file`: no se usan.
