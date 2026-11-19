#!/bin/sh
# Sonora Studio: instala la separación con IA (una sola vez). Mac / Linux.
cd "$(dirname "$0")"
PY=$(command -v python3 || command -v python)
[ -z "$PY" ] && { echo "Falta Python 3: instálalo desde https://www.python.org/downloads/"; exit 1; }
echo "1/3 Demucs (voz, batería, bajo, guitarras, piano)…"
"$PY" -m pip install -U demucs soundfile || exit 1
echo "2/3 audio-separator (coros y vientos)…"
"$PY" -m pip install -U "audio-separator[cpu]" || echo "(Sin audio-separator: tendrás 4 y 6 pistas, sin coros ni vientos.)"
echo "3/3 FFmpeg…"
command -v ffmpeg >/dev/null || { command -v brew >/dev/null && brew install ffmpeg || echo "Instala FFmpeg con tu gestor de paquetes (brew install ffmpeg / sudo apt install ffmpeg)."; }
echo "Listo. Vuelve a abrir Sonora."
