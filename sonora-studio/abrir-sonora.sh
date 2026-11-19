#!/bin/sh
# Sonora Studio: abre el programa (Mac / Linux). Deja la terminal abierta mientras lo usas.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no está instalado: Sonora se abre en modo «solo en esta PC»."
  echo "Para grabar, usar el celular, trabajar en equipo y separar con IA, instala Node.js desde https://nodejs.org"
  if command -v open >/dev/null 2>&1; then open index.html; else xdg-open index.html; fi
  exit 0
fi
if [ ! -d server/node_modules/@anthropic-ai/sdk ]; then
  echo "Instalando el asistente (solo la primera vez, necesita internet)..."
  npm install --prefix server --omit=dev --no-fund --no-audit >/dev/null 2>&1 || echo "No se pudo instalar ahora: Sonora abre igual y el asistente queda para la próxima vez."
fi
exec node server/server.js --open
