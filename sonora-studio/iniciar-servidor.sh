#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Necesitas instalar Node.js desde https://nodejs.org"; exit 1; }
node server/server.js
