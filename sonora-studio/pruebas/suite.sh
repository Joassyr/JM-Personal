#!/bin/bash
# Batería completa de pruebas de Soli (servidores simulados para IA, Demucs, ElevenLabs, Freesound).
# Funciona desde cualquier carpeta clonada. Carpeta de trabajo: $SOLI_PRUEBAS_TMP o /tmp/soli-pruebas.
# Requisitos: Node 20+ con Playwright (Chromium) y Python 3 con numpy (test24). Ver LEEME.md.
. "$(dirname "$0")/_comun.sh"
parar; pkill -f "$P/fake-eleven.js"; pkill -f "$P/fake-anthropic.js"
cd "$SD"; T=$(date +%s); mkdir -p r12; IP=$(hostname -I 2>/dev/null | awk '{print $1}')
for f in "$R"/js/*.js "$R"/server/*.js "$R"/sw.js; do node --check "$f" || echo "BAD $f"; done; echo SYNTAX DONE
: > el-$T.log; : > cl-$T.log
(node "$P/fake-eleven.js" "$SD/el-$T.log" 8198 > fe.out 2>&1 &); (node "$P/fake-anthropic.js" "$SD/cl-$T.log" 8199 > fa.out 2>&1 &)
srv() { (cd "$R" && env $2 PORT=$1 SONORA_DATA="$SD/z$1-$T" node "$S" > "$SD/z$1.log" 2>&1 &); }
srv 8201 "ANTHROPIC_BASE_URL=http://localhost:8199 SONORA_ELEVENLABS_URL=http://localhost:8198"
srv 8202 "ANTHROPIC_BASE_URL=http://localhost:8199"
for port in 8203 8204 8205 8206 8208 8209 8210 8211 8212 8213 8214 8215; do srv $port ""; done
sleep 2.5
run() { local t="$1"; shift; timeout 500 node "$P/$t" "$@" > "r12/$t.log" 2>&1; echo "$t exit $?  $(tail -1 "r12/$t.log")"; }
run test19.js http://localhost:8208/ "$SD/r12"
run test20.js http://localhost:8209 "$SD/r12"
run test21.js http://localhost:8210 "$SD/r12"
run test18.js http://localhost:8206/ "$SD/r12"
run test17.js http://localhost:8204/ "$SD/r12"
run test16.js http://localhost:8205/
run test15.js "$SD/r12" http://localhost:8201/ "$SD/el-$T.log" "$SD/cl-$T.log"
run test11.js "$SD/r12" http://localhost:8202/ "$SD/cl-$T.log"
run test12.js http://localhost:8203/
run test13.js "$SD/r12"
run test14.js "$SD/r12"
run test10.js "$SD/r12"
run test9.js "$SD/r12"
run test6.js "$SD/r12"
run test3.js "$SD/r12"
run test26.js http://localhost:8211/ "$SD/r12"
run test25.js http://localhost:8212 "$SD/r12"
run test27.js http://localhost:8213/ ${IP:+http://$IP:8213/}
run test28.js http://localhost:8214/
run test29.js http://localhost:8215/ "$SD/r12"
parar
(cd "$R" && PORT=8098 SONORA_DATA="$SD/y1-$T" SONORA_DEMUCS_CMD="node $P/fake-demucs.js" SONORA_SEPARATOR_CMD="node $P/fake-separator.js" node "$S" > "$SD/y1.log" 2>&1 &)
(cd "$R" && PORT=8099 SONORA_DATA="$SD/y2-$T" node "$S" > "$SD/y2.log" 2>&1 &); sleep 2
run test8.js "$SD/r12"
run test4.js "$SD/r12"
parar
(cd "$R" && PORT=8099 SONORA_DATA="$SD/y3-$T" SONORA_DEMUCS_CMD="node $P/fake-demucs.js" node "$S" > "$SD/y3.log" 2>&1 &); sleep 2
run test7.js "$SD/r12"
parar; pkill -f "$P/fake-eleven.js"; pkill -f "$P/fake-anthropic.js"
bash "$P/run22.sh" > r12/test22.js.log 2>&1; echo "test22.js exit $?  $(tail -1 r12/test22.js.log)"
bash "$P/run23.sh" > r12/test23.js.log 2>&1; echo "test23.js exit $?  $(tail -1 r12/test23.js.log)"
bash "$P/run24.sh" > r12/test24.js.log 2>&1; echo "test24.js exit $?  $(tail -1 r12/test24.js.log)"
node "$P/test_core.js" > r12/test_core.log 2>&1; echo "test_core exit $?  $(tail -1 r12/test_core.log)"
node "$P/test-formant.js" "$R/js/dsp.js" > r12/test-formant.log 2>&1; echo "test-formant exit $?  (medición, sin aserciones)"
echo FALLAS:; grep -h "✗" r12/*.log | head -20; echo SUITE DONE
