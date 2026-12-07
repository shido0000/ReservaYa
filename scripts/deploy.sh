#!/bin/sh
# Deploy de producción: pull → build → migrate → up → healthcheck.
# Uso en el VPS: ./scripts/deploy.sh
set -eu

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.prod"

echo "[deploy] 1/5 git pull"
git pull --ff-only

echo "[deploy] 2/5 build de imágenes"
$COMPOSE build

echo "[deploy] 3/5 aplicando migraciones (prisma migrate deploy)"
$COMPOSE up -d db
sleep 5
$COMPOSE run --rm api npx prisma migrate deploy

echo "[deploy] 4/5 levantando servicios"
$COMPOSE up -d

echo "[deploy] 5/5 healthcheck"
i=1
while [ $i -le 30 ]; do
  if curl -fsS "http://127.0.0.1:80/health" -H "Host: ${API_DOMAIN:-api.reservaya.app}" >/dev/null 2>&1; then
    echo "[deploy] API healthy ✔"
    $COMPOSE ps
    echo "[deploy] Listo."
    exit 0
  fi
  echo "[deploy] esperando API... ($i/30)"
  i=$((i + 1))
  sleep 5
done

echo "[deploy] ERROR: la API no respondió a /health tras 150s" >&2
echo "[deploy] Logs: $COMPOSE logs -f api" >&2
exit 1
