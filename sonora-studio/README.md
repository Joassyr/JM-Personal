# Sonora Studio — Soundtrack DAW

Estación de trabajo de audio digital (DAW) en el navegador para **crear, editar, corregir, mezclar, masterizar y producir bandas sonoras**. Combina el flujo de edición de audio estilo Pro Tools con la interpretación en vivo estilo Ableton Live.

No necesita instalación ni dependencias: abre `index.html` en Chrome, Edge, Firefox o Safari actualizados.

```bash
# opcional: servir por HTTP (necesario para grabar con micrófono en algunos navegadores)
cd sonora-studio && python3 -m http.server 8080
# → http://localhost:8080
```

## Vistas

| Tecla | Vista | Para qué sirve |
|---|---|---|
| 1 | **Arreglo** | Línea de tiempo multipista: mover, recortar, dividir, duplicar clips; fundidos; bucle; rejilla y zoom |
| 2 | **Sesión** | Matriz de clips en bucle por pista y escenas, lanzamiento cuantizado, captura de la escena al arreglo |
| 3 | **Mezclador** | Tiras de canal con fader, panorama, medidores, mute/solo/grabación y estado de inserts |
| 4 | **Editor** | Diseño sonoro por muestras sobre el clip seleccionado (ver abajo) |
| 5 | **Máster** | Cadena de masterización, presets, analizador de espectro, medidores de pico/RMS y exportación |

El **panel inferior de dispositivos** muestra la cadena de efectos de la pista seleccionada: EQ de 3 bandas (con curva), filtro (paso bajo/alto/banda/notch), saturación, compresor, delay sincronizado al tempo, reverb, volumen y panorama.

## Editor de diseño sonoro

Selecciona una zona de la onda (o nada, para afectar al clip entero) y aplica:

- **Edición:** recortar a la selección, eliminar la selección, silenciar, stutter ×4
- **Dinámica:** normalizar, ±3 dB, fade in/out (curva de potencia constante)
- **Diseño sonoro:** invertir, cambio de tono ±1 / ±12 semitonos, Lo‑Fi (bitcrush), imprimir reverb, reverb invertida (*swell*)
- **Corrección:** quitar DC, puerta de ruido, sumar a mono, invertir fase

Todas las operaciones son no destructivas para el original (se crea un buffer nuevo) y se pueden deshacer con `Ctrl+Z`.

## Máster

EQ → Saturación → Compresor de bus → Imagen estéreo (M/S) → Limitador → Salida. Incluye presets: Plano, Cinemático, Tráiler, Streaming, Cálido/Vintage y Ambiental. Se exporta la **mezcla máster en WAV** (44,1 kHz, 16 bits, con dither) o los **stems por pista**.

## Biblioteca

Incluye sonidos sintetizados al momento, pensados para cine y tráiler: percusión (kick, snare, taiko…), FX cinemáticos (impacto, riser, downlifter, whoosh, braaam, sub drop), texturas (pad, drone, campanas) y loops al tempo (beats, taikos, bajo, arpegio, ostinato). **↻ Al tempo** los regenera al BPM actual. Puedes importar tus propios WAV/MP3/OGG/FLAC arrastrándolos a la biblioteca, a una pista o a un slot de sesión.

## Atajos

`Espacio` reproducir/pausa · `R` grabar · `L` bucle · `M` metrónomo · `S` dividir · `E` editar clip · `Ctrl+D` duplicar · `Supr` borrar · `Ctrl+Z` / `Ctrl+Shift+Z` deshacer/rehacer · `+`/`−` o `Ctrl+rueda` zoom · `?` ayuda.

## Estructura

```
sonora-studio/
├── index.html      # interfaz
├── css/style.css   # tema visual
└── js/
    ├── engine.js   # motor de audio: canales, máster, síntesis de la biblioteca, WAV
    └── app.js      # estado, transporte, vistas, edición, historial, exportación
```

## Próximos pasos sugeridos

Guardar/abrir proyectos, pistas MIDI con instrumentos virtuales y piano roll, automatización de parámetros, time‑stretch sin cambio de tono, soporte de plugins (WAM) y una versión de escritorio (Electron/Tauri) con acceso a interfaces de audio de baja latencia.
