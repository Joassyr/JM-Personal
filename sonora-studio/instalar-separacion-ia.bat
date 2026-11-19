@echo off
chcp 65001 >nul
title Sonora Studio - instalar la separacion con IA
echo.
echo   Instala los modelos de IA para separar canciones en pistas
echo   (voz, coros, bateria, bajo, guitarras, piano, vientos y otros).
echo   Se hace UNA sola vez. Necesita internet y unos 3 GB de espacio.
echo.
where python >nul 2>nul
if errorlevel 1 (
  echo   Falta Python. Instalalo desde https://www.python.org/downloads/
  echo   IMPORTANTE: en el instalador marca "Add python.exe to PATH".
  echo   Despues vuelve a abrir este archivo.
  start "" https://www.python.org/downloads/
  pause
  exit /b
)
echo   1/3 Instalando Demucs (voz, bateria, bajo, guitarras, piano)...
python -m pip install -U demucs soundfile
if errorlevel 1 goto error
echo.
echo   2/3 Instalando audio-separator (coros y vientos)...
python -m pip install -U "audio-separator[cpu]"
if errorlevel 1 echo   (No se pudo instalar audio-separator: tendras 4 y 6 pistas, sin coros ni vientos.)
echo.
echo   3/3 FFmpeg (lo usan los modelos para leer y escribir audio)...
where ffmpeg >nul 2>nul || winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
echo.
echo   Listo. Cierra Sonora si estaba abierto y vuelve a abrirlo con "ABRIR SONORA".
echo   La primera separacion descarga los modelos (varios cientos de MB) y tarda mas.
pause
exit /b
:error
echo.
echo   Algo fallo durante la instalacion. Revisa el mensaje de arriba
echo   (lo mas comun: falta internet o Python no esta en el PATH).
pause
