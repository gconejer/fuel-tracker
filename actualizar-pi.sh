#!/bin/sh
# Sube la versión actual de Fuel Tracker a la Raspberry Pi y reinicia el contenedor.
# Los datos (~/fuel-tracker/data) no se tocan. No sobrescribe el docker-compose.yml de la Pi (contraseña).
set -e
cd "$(dirname "$0")"
PI="g@192.168.1.100"
PORT=8097

echo "1/3 Copiando a la Pi…"
ssh "$PI" 'mkdir -p fuel-tracker/public fuel-tracker/data'
scp -q pi-docker/server.py pi-docker/Dockerfile pi-docker/.dockerignore "$PI:fuel-tracker/"
scp -q fuel-tracker.html app.js look.js styles.css sw.js manifest.json "$PI:fuel-tracker/public/"
ssh "$PI" 'test -f fuel-tracker/docker-compose.yml' || {
  echo "   No hay docker-compose.yml en la Pi: copio la plantilla. Pon la contraseña en ~/fuel-tracker/docker-compose.yml"
  scp -q pi-docker/docker-compose.yml "$PI:fuel-tracker/"
}

echo "2/3 Reconstruyendo y reiniciando el contenedor…"
ssh "$PI" 'cd fuel-tracker && docker compose up -d --build --quiet-pull 2>&1 | tail -n 3'

echo "3/3 Comprobando…"
sleep 3
if curl -fsS -o /dev/null "http://192.168.1.100:$PORT/healthz"; then
  echo "Listo: Fuel Tracker responde en http://192.168.1.100:$PORT"
else
  echo "Fuel Tracker no responde todavía. Mira el registro con: ssh $PI 'docker logs --tail 30 fuel-tracker'"
  exit 1
fi
