@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Necesitas instalar Node.js desde https://nodejs.org & pause & exit /b)
start "" http://localhost:8080
node server\server.js
pause
