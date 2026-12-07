# Changelog

## 1.0.0 — 2026-12-07

Primera versión completa de ReservaYa: agenda SaaS multi-tenant offline-first para
barberías, salones, consultorios y talleres en Cuba.

### API
- Auth completa: registro, login, refresh con rotación + detección de reuso (family),
  logout, `/auth/me`, cambio de negocio. Access 15 m / refresh 30 d con secretos
  independientes; refresh almacenado como bcrypt de la firma del JWT.
- Multi-tenancy: aislamiento por `businessId` en todas las queries (auditado con 21
  tests de aislamiento), roles OWNER/ADMIN/STAFF, límites por plan con
  `enforceLimit`, audit log automático de mutaciones.
- Dominio completo: empleados, servicios, horarios, bloqueos, clientes (upsert por
  teléfono), citas (transacciones SERIALIZABLE, mapa de transiciones de estado,
  repago solo en ATTENDED), disponibilidad en pasos de 15 min.
- Sync offline: `POST /sync/push` idempotente por `clientMutationId` con LWW y
  conflictos en AuditLog; `GET /sync/pull?since=` completo/incremental.
- Reserva pública: `/r/:slug` con honeypot, códigos de 6 caracteres, consulta,
  reprogramación y cancelación por código (solo citas futuras PENDING/CONFIRMED),
  QR PNG, toggle del token público, reportes CSV.
- Onboarding: `onboardedAt` en Business + `PATCH/GET /business/onboarded`.
- Ops: `GET /health` (status, db, versión, uptime), `GET /health/ready`, logs pino.
- Seguridad: bcrypt cost 10, Helmet (CSP/HSTS), CORS restringido, Zod en todos los
  endpoints, rate limits (auth 5–10/min, públicos agresivos), sin SQL raw.
- 169 tests de integración (incluye concurrencia: 10 citas simultáneas → 1 + 9×409).

### Web (PWA)
- Backoffice: agenda día/semana/mes con drag & drop, empleados, servicios, clientes
  con ficha y estadísticas, horarios, bloqueos, reportes con gráfico y CSV.
- Offline-first: cola Dexie + write-through, flush/pull al reconectar, indicador
  "N pendientes", conflictos visibles, funciona sin red tras la primera carga.
- Reserva pública `/r/:slug` (wizard, .ics, WhatsApp), consulta de cita, QR
  descargable, página pública configurable en Ajustes.
- Onboarding de 5 pasos (bienvenida → horario → empleado → servicios → QR) con
  opción "Saltar" y relanzo desde Ajustes.
- 52 tests unitarios.

### Landing
- `apps/landing`: página de venta estática (hero, problemas, funciones, precios
  CUP/USD, cómo funciona, testimonios, FAQ, footer, botón WhatsApp, SEO + hook de
  analytics, páginas de Términos y Privacidad).

### Infraestructura
- `docker-compose.prod.yml`: Postgres 16 + API + web + landing + Caddy (HTTPS
  automático) + cron de backups diarios con rotación de 30 días.
- `scripts/deploy.sh`, `scripts/backup.sh`, `scripts/restore.sh`.
- CI: `.github/workflows/test.yml` (build + lint + tests + E2E) y
  `deploy.yml` (deploy por SSH en push a main).
- Suite E2E Playwright: 7 tests (registro/login, flujo completo de cita, reserva
  pública, offline sync, aislamiento multi-tenant).
- Documentación: README, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DEPLOY.md`,
  `docs/AUDIT.md`, `docs/KNOWN_ISSUES.md`, `docs/PRODUCTION_CHECKLIST.md`.

### Fases previas (0.x)
- Fase 1: monorepo y tooling · Fase 2: schema Prisma + seed demo ·
  Fase 3: auth · Fase 4: multi-tenancy + sync · Fase 5: endpoints de dominio ·
  Fase 6: base del frontend · Fase 7: backoffice · Fase 8: reserva pública ·
  Fase 9: auditoría completa + E2E.
