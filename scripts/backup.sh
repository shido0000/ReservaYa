#!/bin/sh
# Backup diario de Postgres: pg_dump comprimido + rotación de 30 días.
# Corre dentro del contenedor `dbbackup` (cron) o a mano:
#   docker compose -f docker-compose.prod.yml exec dbbackup backup.sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
FILE="$BACKUP_DIR/reservaya_$STAMP.sql.gz"

mkdir -p "$BACKUP_DIR"

echo "[backup] dumping to $FILE ..."
pg_dump -h db -U "${POSTGRES_USER:-reservaya}" -d "${POSTGRES_DB:-reservaya}" | gzip > "$FILE"

# Verificación básica: el archivo no puede estar vacío
if [ ! -s "$FILE" ]; then
  echo "[backup] ERROR: backup vacío, eliminando $FILE" >&2
  rm -f "$FILE"
  exit 1
fi

echo "[backup] OK ($(du -h "$FILE" | cut -f1))"

# Rotación: conservar los 30 más recientes
ls -1t "$BACKUP_DIR"/reservaya_*.sql.gz 2>/dev/null | tail -n +31 | while read -r old; do
  echo "[backup] rotando $old"
  rm -f "$old"
done
