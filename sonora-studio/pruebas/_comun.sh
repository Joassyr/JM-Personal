# Variables comunes de las pruebas (se carga con «. _comun.sh»).
#   R  = carpeta de Soli (la que tiene index.html), calculada desde la ubicación de este script
#   P  = carpeta de las pruebas
#   SD = carpeta de trabajo temporal (o la que indiques en SOLI_PRUEBAS_TMP)
P="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
R="$(cd "$P/.." && pwd)"
SD="${SOLI_PRUEBAS_TMP:-${TMPDIR:-/tmp}/soli-pruebas}"; mkdir -p "$SD"
S="$R/server/server.js"
# detener solo los servidores de prueba lanzados desde esta copia (nunca otro Soli abierto)
parar() { pkill -f "node $S" 2>/dev/null; sleep 0.5; }
