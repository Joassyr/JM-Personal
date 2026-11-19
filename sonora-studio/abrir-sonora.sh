#!/bin/sh
# Sonora Studio: abre el programa (Mac / Linux). Deja la terminal abierta mientras lo usas.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no está instalado: Sonora se abre en modo «solo en esta PC»."
  echo "Para grabar, usar el celular, trabajar en equipo y separar con IA, instala Node.js desde https://nodejs.org"
  if command -v open >/dev/null 2>&1; then open index.html; else xdg-open index.html; fi
  exit 0
fi
exec node server/server.js --open
