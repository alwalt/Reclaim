#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
test "$(id -u)" = 0
test -s deployment.json
bundle="$PWD"
ip -4 -o addr show | awk '{print $4}' | cut -d/ -f1 | grep -Fx '@@ADDRESS@@' >/dev/null
if [ -e /etc/reclaim/server.crt ] || [ -e /etc/reclaim/server.key ]; then
    test -s /etc/reclaim/server.key
    openssl x509 -in /etc/reclaim/server.crt -noout -checkend 0 >/dev/null || echo 'Review certificate expiry' >&2
    if ! openssl x509 -in /etc/reclaim/server.crt -noout -checkip '@@ADDRESS@@' | grep -Fq 'does match'; then
        echo 'The current IP is missing from the HTTPS certificate. Use a matching DNS name or run install.sh --repair-network ip --renew-certificate.' >&2
    fi
    python3 -I -c 'import ssl; ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain("/etc/reclaim/server.crt","/etc/reclaim/server.key")'
fi
id -u reclaim >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin reclaim
install -d -m 700 -o reclaim -g reclaim @@DATA_DIR@@
install -d -m 755 -o root -g root /opt/reclaim
install -d -m 750 -o root -g reclaim /etc/reclaim
install -d -m 755 -o reclaim -g reclaim /var/lib/reclaim-network
install -m 644 listener_repair.py easylist.py network.py system_status.py serve.py first_run.py integrations.py dashboard.py dashboard.html preferences.py readwise_sync.py runtime.py deployment.json Reclaim.user.js preview.html browser.py app.py daily.py weather.py weather_public.py /opt/reclaim/
install -m 644 reclaim-*.path reclaim-readwise.service reclaim-readwise.timer reclaim-display.service reclaim-display.timer reclaim-daily.service reclaim-daily.timer reclaim-weather.service reclaim-weather.timer reclaim-weather-public.service /etc/systemd/system/
install -m 644 reclaim.service /etc/systemd/system/reclaim.service
umask 077
cd /etc/reclaim
for key in reader admin; do
    if [ ! -f "$key.key" ]; then openssl rand -hex 32 > "$key.key"; fi
done
if [ ! -e server.key ] && [ ! -e server.crt ]; then
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 365 \
        -subj "/CN=@@HOSTNAME@@" -addext "subjectAltName=IP:@@ADDRESS@@,DNS:@@HOSTNAME@@" \
        -addext "basicConstraints=critical,CA:FALSE" -addext 'extendedKeyUsage=serverAuth' \
        -keyout server.key -out server.crt
fi
chown root:reclaim server.key server.crt admin.key reader.key
chmod 640 server.key server.crt admin.key reader.key
install -d -m 700 -o reclaim -g reclaim @@DATA_DIR@@/.integrations
if [ -s readwise.key ]; then
    test ! -e readwise.key.pre-v09
    test ! -e @@DATA_DIR@@/.integrations/readwise.key
    install -m 600 -o reclaim -g reclaim readwise.key @@DATA_DIR@@/.integrations/readwise.key
    cmp readwise.key @@DATA_DIR@@/.integrations/readwise.key
    mv readwise.key readwise.key.pre-v09
fi
if [ @@HTTP_PORT@@ != 0 ]; then
    install -m 644 "$bundle/reclaim-http.service" /etc/systemd/system/
elif [ -f /etc/systemd/system/reclaim-http.service ]; then
    systemctl disable --now reclaim-http.service
fi
if [[ $# == 1 ]]; then
    runuser -u reclaim -- /usr/bin/python3 -I /opt/reclaim/listener_repair.py "$1"
fi
read -r dashboard_port display_port dashboard_host < <(/usr/bin/python3 -B -c 'import sys; sys.path.insert(0, "/opt/reclaim"); import network; n=network.read(); print(n["port"],n["display_port"],n["hostname"] or "@@ADDRESS@@")')
systemctl daemon-reload
systemctl enable reclaim.service
systemctl restart reclaim.service
# Wait until API startup has created the SQLite schema before starting readers.
for attempt in {1..30}; do
    if python3 -c 'import socket,sys; socket.create_connection(("@@ADDRESS@@", int(sys.argv[1])), 1).close()' "$dashboard_port" 2>/dev/null; then break; fi
    if [ "$attempt" = 30 ]; then echo "API did not start" >&2; exit 1; fi
    sleep 1
done
systemctl enable --now reclaim-{weather,readwise,daily,display}.path reclaim-{weather,readwise,daily,display}.timer
systemctl start reclaim-daily.service || echo 'Check daily sources in the journal' >&2
systemctl start reclaim-weather.service || echo 'Check weather sources in the journal' >&2
systemctl start reclaim-display.service
systemctl enable reclaim-weather-public.service
systemctl restart reclaim-weather-public.service

echo "Dashboard https://$dashboard_host:$dashboard_port/"
openssl x509 -in /etc/reclaim/server.crt -noout -fingerprint -sha256
if [ @@HTTP_PORT@@ != 0 ]; then
    systemctl enable reclaim-http.service
    systemctl restart reclaim-http.service
    echo "Unencrypted dashboard http://@@ADDRESS@@:@@HTTP_PORT@@/ (admin networks only)"
fi
if [ @@SETUP_CODE@@ = 1 ]; then
    if [ -t 1 ]; then
        cd /opt/reclaim
        runuser -u reclaim -- /usr/bin/python3 -B /opt/reclaim/first_run.py
    fi
    echo "For a fresh setup code before first sign-in, run this on the server"
    echo "sudo -u reclaim /usr/bin/python3 -B /opt/reclaim/first_run.py"
else
    echo "No setup code required. On a new installation, create the administrator account immediately."
fi
