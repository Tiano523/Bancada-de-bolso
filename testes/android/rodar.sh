#!/usr/bin/env bash
# Servidor real com PostgreSQL atrás de HTTPS e o aplicativo instalado no emulador. A IA fica desligada: não há chave aqui.
set -uo pipefail
mkdir -p saida-teste
trap 'kill $(jobs -p) 2>/dev/null' EXIT
CODIGO_ACESSO=convite-de-teste AGENDADOR=desligado PASTA_DADOS=/tmp/dados node --import tsx servidor/index.ts > saida-teste/servidor.log 2>&1 &
node -e "const h=require('http'),f=require('fs');require('https').createServer({key:f.readFileSync('/tmp/tls/srv.key'),cert:f.readFileSync('/tmp/tls/srv.pem')},(q,r)=>q.pipe(h.request({port:8787,path:q.url,method:q.method,headers:q.headers},s=>{r.writeHead(s.statusCode,s.headers);s.pipe(r)}).on('error',()=>{r.writeHead(502);r.end()}))).listen(8443)" &
for i in $(seq 40); do curl -sf localhost:8787/api/saude && break; sleep 1; done
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
npm i --no-save playwright-core@1.56 >/dev/null
node testes/android/percurso.mjs 2>&1 | tee saida-teste/percurso.log
r=${PIPESTATUS[0]}
adb logcat -d | grep -iE "faropc|capacitor|chromium" | tail -300 > saida-teste/logcat.txt
exit $r
