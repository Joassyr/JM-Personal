@echo off
chcp 65001 >nul
title Sonora Studio - deja esta ventana abierta mientras usas el programa
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js no esta instalado: Sonora se abre en modo "solo en esta PC".
  echo   Para grabar, usar el celular, trabajar en equipo y separar con IA,
  echo   instala Node.js ^(version LTS^) desde https://nodejs.org y vuelve a abrir este archivo.
  echo.
  start "" "%~dp0index.html"
  timeout /t 8 >nul
  exit /b
)
echo.
echo   Abriendo Sonora Studio en tu navegador...
echo   Para cerrar el programa, cierra esta ventana.
echo.
node server\server.js --open
pause
