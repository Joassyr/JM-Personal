# Pruebas de Soli

Estas pruebas se escribieron durante el desarrollo (0.3 → 0.15.2) y vivían fuera del repositorio. Aquí están para que se puedan ejecutar y evaluar. **No hay integración continua.**

## Requisitos
- Node.js 20+ con **Playwright** (`npm i playwright` y `npx playwright install chromium`).
- Python 3 con `numpy` y `music21` (solo `onsets.py`, `m21.py` y las pruebas de audio de Partitura).

## Cómo se usan
- **Batería completa:** `bash pruebas/suite.sh` desde cualquier carpeta. Levanta los servidores simulados (`fake-*.js`) y un servidor de Soli por prueba, cada uno con datos vacíos. Resultados en `$SOLI_PRUEBAS_TMP/r12/` (por defecto `/tmp/soli-pruebas/r12/`).
- **Una prueba:** levanta un servidor con datos vacíos (`PORT=8300 SONORA_DATA=$(mktemp -d) node server/server.js`) y pásale la URL: `node pruebas/test27.js http://localhost:8300/`. Las de `file://` (`test3`, `test6`, `test9`, `test10`, `test12`–`test14`) no necesitan servidor.
- `run22.sh`, `run23.sh`, `run24.sh` levantan lo necesario para esas pruebas. `_comun.sh` define las rutas (desde la ubicación del script) y solo detiene servidores de esta copia.
- `test_core.js` prueba `js/score-core.js` en Node, sin navegador. `test-formant.js js/dsp.js` es una medición (sin aserciones).
- `test27` necesita una segunda dirección no local (la IP del equipo) para probar el aviso de contexto inseguro y `/api/setup` desde otra IP; `suite.sh` la toma de `hostname -I`.

## Qué cubre cada una
Ver §10 de `docs/evaluacion/SOLI_ESPECIFICACION.md`.

## `fx/`
Archivos de prueba de Partitura (MIDI, MusicXML, MXL, `.soli-pieza`).

## `mp3in/` y `libs/`
Archivos sintéticos (tonos de frecuencia conocida, un MP3 dañado a propósito) para `test21` (MP3 → WAV) y `test22` (librerías SFZ, Decent Sampler y SF2). `libs/` se genera con `python3 fx-mklibs.py libs`.
