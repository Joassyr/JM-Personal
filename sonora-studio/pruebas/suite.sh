#!/bin/bash
# Batería completa de pruebas de Soli (servidores simulados para IA, Demucs, ElevenLabs)
pkill -f "sonora-studio/server/server.js"; pkill -f "node server/server.js"; sleep 0.5
SD=/tmp/claude-0/-home-user-JM-Personal/8eaa4b4d-f3d4-54c4-a3c4-d8b64d34040d/scratchpad; cd $SD; S=/home/user/JM-Personal/sonora-studio/server/server.js; T=$(date +%s); mkdir -p r12
for f in /home/user/JM-Personal/sonora-studio/js/*.js /home/user/JM-Personal/sonora-studio/server/*.js /home/user/JM-Personal/sonora-studio/sw.js; do node --check $f || echo BAD $f; done; echo SYNTAX DONE
: > el-$T.log; : > cl-$T.log
(node fake-eleven.js $SD/el-$T.log 8198 > fe.out 2>&1 &); (node fake-anthropic.js $SD/cl-$T.log 8199 > fa.out 2>&1 &)
srv() { (cd /home/user/JM-Personal/sonora-studio && env $2 PORT=$1 SONORA_DATA=$SD/z$1-$T node $S > $SD/z$1.log 2>&1 &); }
srv 8201 "ANTHROPIC_BASE_URL=http://localhost:8199 SONORA_ELEVENLABS_URL=http://localhost:8198"
srv 8202 "ANTHROPIC_BASE_URL=http://localhost:8199"
srv 8203 ""; srv 8204 ""; srv 8205 ""; srv 8206 ""; srv 8208 ""; srv 8209 ""; srv 8210 ""; srv 8211 ""
sleep 2.5
run() { timeout 500 node "$@" > r12/$1.log 2>&1; echo "$1 exit $?  $(tail -1 r12/$1.log)"; }
run test19.js http://localhost:8208/ $SD/r12
run test20.js http://localhost:8209 $SD/r12
run test21.js http://localhost:8210 $SD/r12
run test18.js http://localhost:8206/ $SD/r12
run test17.js http://localhost:8204/ $SD/r12
run test16.js http://localhost:8205/
run test15.js $SD/r12 http://localhost:8201/ $SD/el-$T.log $SD/cl-$T.log
run test11.js $SD/r12 http://localhost:8202/ $SD/cl-$T.log
run test12.js http://localhost:8203/
run test13.js $SD/r12
run test14.js $SD/r12
run test10.js $SD/r12
run test9.js $SD/r12
run test6.js $SD/r12
run test3.js $SD/r12
run test26.js http://localhost:8211/ $SD/r12
pkill -f "sonora-studio/server/server.js"; pkill -f "node server/server.js"; sleep 0.5
(PORT=8098 SONORA_DATA=$SD/y1-$T SONORA_DEMUCS_CMD="node $SD/fake-demucs.js" SONORA_SEPARATOR_CMD="node $SD/fake-separator.js" node $S > y1.log 2>&1 &)
(PORT=8099 SONORA_DATA=$SD/y2-$T node $S > y2.log 2>&1 &); sleep 2
run test8.js $SD/r12
run test4.js $SD/r12
pkill -f "sonora-studio/server/server.js"; sleep 0.5
(PORT=8099 SONORA_DATA=$SD/y3-$T SONORA_DEMUCS_CMD="node $SD/fake-demucs.js" node $S > y3.log 2>&1 &); sleep 2
run test7.js $SD/r12
pkill -f "sonora-studio/server/server.js"; pkill -f fake-eleven.js; pkill -f fake-anthropic.js
bash run22.sh > r12/test22.js.log 2>&1; echo "test22.js exit $?  $(tail -1 r12/test22.js.log)"
bash run23.sh > r12/test23.js.log 2>&1; echo "test23.js exit $?  $(tail -1 r12/test23.js.log)"
bash run24.sh > r12/test24.js.log 2>&1; echo "test24.js exit $?  $(tail -1 r12/test24.js.log)"
node test_core.js > r12/test_core.log 2>&1; echo "test_core exit $?  $(tail -1 r12/test_core.log)"
echo FALLAS:; grep -h "✗" r12/*.log | head -20; echo SUITE DONE
