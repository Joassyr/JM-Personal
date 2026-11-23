# Pruebas de Soli

Estas pruebas se escribieron durante el desarrollo (0.3 → 0.15) y vivían fuera del repositorio. Aquí están para que se puedan ejecutar y evaluar. **No hay integración continua.**

## Requisitos
- Node.js 20+ con **Playwright** (`npm i playwright` y `npx playwright install chromium`).
- Python 3 con `numpy` y `music21` (solo `onsets.py`, `m21.py` y las pruebas de audio de Partitura).

## Cómo se usan
- Cada `testNN.js` abre Soli en Chromium contra un servidor levantado aparte (`PORT=… SONORA_DATA=<carpeta vacía> node ../server/server.js`) y se le pasa la URL como argumento: `node test25.js http://localhost:8300 <carpeta de salida>`.
- `suite.sh` levanta los servidores simulados (`fake-*.js`) y todos los servidores necesarios y corre la batería completa. `run22.sh`, `run23.sh`, `run24.sh` hacen lo mismo para una prueba.
- `test_core.js` prueba `js/score-core.js` en Node, sin navegador.

## Advertencia: rutas absolutas
Varias pruebas y `suite.sh` tienen la ruta `/home/user/JM-Personal/sonora-studio` y una carpeta de trabajo temporal escritas en el código (`grep -l "JM-Personal\|scratchpad\|claude-0" *`). **Hay que ajustarlas** a tu carpeta antes de ejecutarlas. Mejora pendiente: usar `path.resolve(__dirname, '..')` y variables de entorno.

## Qué cubre cada una
Ver §10 de `docs/evaluacion/SOLI_ESPECIFICACION.md`.

## `fx/`
Archivos de prueba de Partitura (MIDI, MusicXML, MXL, `.soli-pieza`).
