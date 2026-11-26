#!/bin/bash
. "$(dirname "$0")/_comun.sh"; cd "$SD"
parar
DATA=$(mktemp -d "$SD/srvdata.XXXX")
(cd "$R" && PORT=8278 SONORA_DATA=$DATA nohup node "$S" > "$DATA.log" 2>&1 &)
sleep 1.5; mkdir -p h23
timeout 600 node "$P/test23.js" http://localhost:8278 h23
R2=$?; parar; exit $R2
