#!/bin/bash
SP=/tmp/claude-0/-home-user-JM-Personal/8eaa4b4d-f3d4-54c4-a3c4-d8b64d34040d/scratchpad; cd $SP
pkill -f "node server/server.js"; sleep 0.5
DATA=$(mktemp -d "$SP/srvdata.XXXX")
(cd /home/user/JM-Personal/sonora-studio && PORT=8278 SONORA_DATA=$DATA nohup node server/server.js > "$DATA.log" 2>&1 &)
sleep 1.5; mkdir -p h24
timeout 600 node test24.js http://localhost:8278 h24
R=$?; pkill -f "node server/server.js"; exit $R
