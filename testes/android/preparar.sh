#!/usr/bin/env bash
# Cria uma autoridade certificadora descartável e faz só o APK de teste confiar nela. Nada disto entra no APK de entrega.
set -euo pipefail
mkdir -p /tmp/tls && cd /tmp/tls
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -keyout ca.key -out ca.pem -subj "/CN=FaroPC teste" -addext "basicConstraints=critical,CA:TRUE"
openssl req -newkey rsa:2048 -nodes -keyout srv.key -out srv.csr -subj "/CN=10.0.2.2"
openssl x509 -req -in srv.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 2 -out srv.pem -extfile <(printf 'subjectAltName=IP:10.0.2.2\nextendedKeyUsage=serverAuth')
cd - >/dev/null
D=android/app/src/debug; mkdir -p $D/res/raw $D/res/xml
cp /tmp/tls/ca.pem $D/res/raw/ca_teste.pem
echo '<?xml version="1.0" encoding="utf-8"?><network-security-config><debug-overrides><trust-anchors><certificates src="@raw/ca_teste"/><certificates src="system"/></trust-anchors></debug-overrides></network-security-config>' > $D/res/xml/rede_teste.xml
echo '<?xml version="1.0" encoding="utf-8"?><manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:networkSecurityConfig="@xml/rede_teste"/></manifest>' > $D/AndroidManifest.xml
