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
for /f "delims=" %%v in ('node -v') do set NODEV=%%v
echo.
echo   Sonora Studio  (Node.js %NODEV%)
echo   Abriendo en tu navegador... si no se abre solo, entra a http://localhost:8080
echo   Para cerrar el programa, cierra esta ventana.
echo.
if not exist "server\node_modules\@anthropic-ai\sdk" (
  echo   Instalando el asistente ^(solo la primera vez, necesita internet^)...
  call npm install --prefix server --omit=dev --no-fund --no-audit >nul 2>nul
  if errorlevel 1 echo   No se pudo instalar ahora: Sonora abre igual y el asistente queda para la proxima vez.
  echo.
)
node server\server.js --open
if errorlevel 1 (
  echo.
  echo   ------------------------------------------------------------
  echo   Sonora no pudo arrancar. El mensaje de arriba dice por que.
  echo   - Si dice que el puerto 8080 esta en uso: cierra la otra ventana
  echo     negra de Sonora ^(o reinicia la PC^) y vuelve a abrir este archivo.
  echo   - Si no lo entiendes, tomale una foto y compartela.
  echo   ------------------------------------------------------------
)
pause
