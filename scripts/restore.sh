#!/bin/sh
# Restaura un backup: ./restore.sh /backups/reservaya_YYYYMMDD_HHMMSS.sql.gz
# ATENCIÓN: borra el esquema actual y lo reemplaza por el backup.
set -eu

FILE="${1:?Uso: restore.sh <ruta del backup .sql.gz>}"
HOST="${DB_HOST:-db}"
USER="${POSTGRES_USER:-reservaya}"
DB="${POSTGRES_DB:-reservaya}"

[ -f "$FILE" ] || { echo "No existe $FILE" >&2; exit 1; }

echo "[restore] ATENCIÓN: se va a reemplazar la base '$DB' por $FILE"
echo "[restore] Presiona Ctrl+C para cancelar, Enter para continuar..."
read -r dummy

echo "[restore] terminando conexiones activas..."
psql -h "$HOST" -U "$USER" -d postgres -c \
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$DB' AND pid <> pg_backend_pid();"

echo "[restore] recreando esquema..."
psql -h "$HOST" -U "$USER" -d "$DB" -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'

echo "[restore] restaurando..."
gunzip -c "$FILE" | psql -h "$HOST" -U "$USER" -d "$DB"

echo "[restore] OK. Recuerda correr migraciones si el backup es antiguo:"
echo "  docker compose -f docker-compose.prod.yml exec api npx prisma migrate deploy"
