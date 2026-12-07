# Deploy de producción — ReservaYa

Guía completa para llevar ReservaYa a producción en un VPS con Docker.

## 1. Requisitos del VPS

| Recurso | Mínimo recomendado |
| --- | --- |
| CPU | 2 vCPU |
| RAM | 4 GB |
| Disco | 40 GB SSD |
| SO | Ubuntu 22.04/24.04 o Debian 12 |
| Software | Docker Engine 24+ y Docker Compose v2 |
| Red | Puertos 80 y 443 abiertos |

Con 2 vCPU / 4 GB corren cómodos: Postgres, API, web, landing, Caddy y el cron de backups.

### Proveedores sugeridos

| Proveedor | Plan aproximado | Costo/mes |
| --- | --- | --- |
| **Hetzner** (recomendado) | CX22 (2 vCPU, 4 GB, 40 GB) | ~€4 |
| **Contabo** | Cloud VPS 2 (2 vCPU, 8 GB) | ~€5 |
| **DigitalOcean** | Basic 2 vCPU / 4 GB | $24 |

Hetzner da la mejor relación precio/rendimiento para Cuba (precio muy bajo, uptime sólido).

## 2. DNS

En tu proveedor de dominio, apunta los registros A a la IP del VPS:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| A | `reservaya.app` | IP.del.vps |
| A | `app.reservaya.app` | IP.del.vps |
| A | `api.reservaya.app` | IP.del.vps |

Deja propagar (5 min – 24 h) antes del primer deploy: Caddy necesita resolver los
dominios para emitir los certificados.

## 3. Certificados HTTPS

No hay que hacer nada: **Caddy los emite y renueva solos** (Let's Encrypt/ACME) al
arrancar con los dominios en `docker/Caddyfile.prod`. Requisitos: puertos 80/443
abiertos y DNS propagado. Los certificados se guardan en el volumen `caddy_data`.

## 4. Primer deploy

En el VPS (conectado por SSH):

```bash
git clone https://github.com/shido0000/ReservaYa.git /opt/reservaya
cd /opt/reservaya

# Configurar entorno
cp .env.prod.example .env.prod
nano .env.prod            # completa secretos, clave de DB y dominios
mkdir -p /backups

# Arrancar
./scripts/deploy.sh
```

`scripts/deploy.sh` hace: `git pull` → build de imágenes → `prisma migrate deploy`
(sin seed en producción) → `up -d` → healthcheck contra `/health`.

Verifica (en el VPS o desde cualquier navegador):

```text
https://api.reservaya.app/health
→ {"status":"ok","db":"ok","version":"1.0.0","uptime":12,"timestamp":"..."}

https://api.reservaya.app/health/ready
→ {"status":"ready"}
```

## 5. Backups y restores

### Automáticos (ya configurados)

El servicio `dbbackup` corre `scripts/backup.sh` a diario a las 03:00 UTC
(cron interno del contenedor): `pg_dump | gzip` → `/backups/reservaya_YYYYMMDD_HHMMSS.sql.gz`,
verifica que el archivo no esté vacío y **rota manteniendo los 30 últimos**.

```bash
ls -lh /backups/                 # verificar backups
# Backup manual:
docker compose -f docker-compose.prod.yml --env-file .env.prod exec dbbackup backup.sh
```

> Recomendado: copiar `/backups` a un storage externo (rclone a Backblaze B2, S3,
> o simplemente `scp` a otra máquina) con un cron en el host.

### Restore

```bash
./scripts/restore.sh /backups/reservaya_20261207_030000.sql.gz
```

El script pide confirmación, corta conexiones activas, recrea el esquema y restaura.
Si el backup es de una versión anterior del schema, después corre:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api npx prisma migrate deploy
docker compose -f docker-compose.prod.yml --env-file .env.prod restart api
```

**Prueba el restore una vez antes de necesitarlo** (ver `docs/PRODUCTION_CHECKLIST.md`).

## 6. Rollback

```bash
cd /opt/reservaya
git log --oneline -10            # encuentra el commit bueno
git checkout <commit-bueno>
./scripts/deploy.sh              # recompila y relanza esa versión
```

Si el problema es solo la API (sin cambios de base de datos):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --no-deps --build api
```

Si una migración rompió datos: restaura el backup más reciente (03:00 UTC) y vuelve
a desplegar el commit anterior.

## 7. Monitoreo

```bash
# Estado de servicios
docker compose -f docker-compose.prod.yml --env-file .env.prod ps

# Health checks (configúralos también en un monitor externo: UptimeRobot, BetterStack)
#   https://api.reservaya.app/health        → liveness + db + versión + uptime
#   https://api.reservaya.app/health/ready  → readiness (503 si la DB no responde)

# Logs (pino, JSON estructurado)
docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f api
docker compose -f docker-compose.prod.yml --env-file .env.prod logs --since 1h api | grep '"level":50'
```

Rotación de logs: la API registra JSON con pino (niveles pino estándar); Docker rota
los archivos de log del contenedor. En `/etc/docker/daemon.json`:

```json
{"log-driver": "json-file", "log-opts": {"max-size": "10m", "max-file": "3"}}
```

## 8. Deploy continuo (simple)

- **Opción A — manual:** en cada release, conectarte al VPS y correr `./scripts/deploy.sh`.
- **Opción B — automática:** `.github/workflows/deploy.yml` (incluido) corre
  `scripts/deploy.sh` en el VPS en cada push a `main`. Secrets requeridos en el repo:
  `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`.

`test.yml` corre build + lint + tests (169 API + 52 web) y E2E en cada PR.

## 9. Costos estimados mensuales

| Concepto | Costo |
| --- | --- |
| VPS Hetzner CX22 | ~€4–5 |
| Dominio .app | ~$12/año (≈$1/mes) |
| Backups (Backblaze B2, ~5 GB) | ~$0.03 |
| **Total** | **~€5–6/mes** |

Con ese costo sirve decenas de negocios: Postgres y la API van sobrados con 2 vCPU.
