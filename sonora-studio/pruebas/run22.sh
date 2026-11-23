#!/bin/bash
SP=/tmp/claude-0/-home-user-JM-Personal/8eaa4b4d-f3d4-54c4-a3c4-d8b64d34040d/scratchpad; cd $SP
pkill -f "node server/server.js"; pkill -f fake-freesound.js; pkill -f "fake-eleven.js $SP/el22"; sleep 0.6
T=$(date +%s); DATA=$(mktemp -d "$SP/srvdata.XXXX"); : > fs22-$T.log; : > el22-$T.log
(node fake-freesound.js $SP/fs22-$T.log 8197 > /dev/null 2>&1 &); (node fake-eleven.js $SP/el22-$T.log 8196 > /dev/null 2>&1 &)
(cd /home/user/JM-Personal/sonora-studio && PORT=8277 SONORA_DATA=$DATA SONORA_FREESOUND_URL=http://localhost:8197 SONORA_ELEVENLABS_URL=http://localhost:8196 nohup node server/server.js > "$DATA.log" 2>&1 &)
sleep 1.5; mkdir -p h22
timeout 600 node test22.js http://localhost:8277 h22 $SP/fs22-$T.log $SP/el22-$T.log
R=$?; pkill -f fake-freesound.js; exit $R
