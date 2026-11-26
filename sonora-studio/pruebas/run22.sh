#!/bin/bash
. "$(dirname "$0")/_comun.sh"; cd "$SD"
parar; pkill -f "$P/fake-freesound.js"; pkill -f "$P/fake-eleven.js $SD/el22"; sleep 0.6
T=$(date +%s); DATA=$(mktemp -d "$SD/srvdata.XXXX"); : > fs22-$T.log; : > el22-$T.log
(node "$P/fake-freesound.js" "$SD/fs22-$T.log" 8197 > /dev/null 2>&1 &); (node "$P/fake-eleven.js" "$SD/el22-$T.log" 8196 > /dev/null 2>&1 &)
(cd "$R" && PORT=8277 SONORA_DATA=$DATA SONORA_FREESOUND_URL=http://localhost:8197 SONORA_ELEVENLABS_URL=http://localhost:8196 nohup node "$S" > "$DATA.log" 2>&1 &)
sleep 1.5; mkdir -p h22
timeout 600 node "$P/test22.js" http://localhost:8277 h22 "$SD/fs22-$T.log" "$SD/el22-$T.log"
R2=$?; pkill -f "$P/fake-freesound.js"; exit $R2
