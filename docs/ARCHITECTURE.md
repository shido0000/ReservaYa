# Arquitectura — ReservaYa v1.0.0

## Diagrama de alto nivel

```text
                        ┌──────────────────────────── VPS (Docker) ───────────────────────────┐
Cliente móvil (PWA) ────►│ Caddy :443 (HTTPS automático)                                      │
Cliente web (PWA)   ────►│   ├─ app.reservaya.app  → web (nginx, React+Vite build, PWA)       │
QR escaneado        ────►│   ├─ reservaya.app      → landing (nginx, estático)                 │
                         │   └─ api.reservaya.app  → api (Fastify + pino)                     │
                         │                              │  Prisma                             │
                         │                              ▼                                     │
                         │                         Postgres 16  ◄── dbbackup (cron, pg_dump)  │
                         │                                                        → /backups  │
                         └─────────────────────────────────────────────────────────────────────┘

Monorepo pnpm:
apps/api        @reservaya/api      Fastify 4 + Prisma 5 + zod (CJS, nodenext)
apps/web        @reservaya/web      React 18 + Vite 5 + TanStack Query + Zustand + Dexie (PWA)
apps/landing    @reservaya/landing  React estático de venta (Vite, sin backend)
packages/shared @reservaya/shared   Tipos + validadores zod compartidos
```

## Modelo de datos (ER textual)

```text
User 1───* Membership *───1 Business 1───* Employee 1───* Schedule (employeeId null = nivel negocio)
  │                          │                 │
  │                          ├───* Service     ├───* Block
  │                          ├───* Schedule    │
  │                          ├───* Client      │
  │                          ├───* Appointment *───1 Client, 1 Employee, 1 Service
  │                          ├───* PublicBookingToken (slug único)
  │                          ├───* Subscription (plan, expiresAt)
  │                          ├───* ActivationCode (código, plan, usedAt)
  │                          ├───* SyncQueue (idempotencia push)
  │                          └───* AuditLog ( quién, qué, cuándo, ip)
  └───* RefreshToken (family, hash del signature JWT)
```

Enums: `Plan (FREE|PRO|ENTERPRISE)`, `Role (OWNER|ADMIN|STAFF)`,
`AppointmentStatus (PENDING|CONFIRMED|ATTENDED|NO_SHOW|CANCELLED|CONFLICTED)`.

Límites por plan (`config/limits.ts`): FREE {1 empleado, 3 servicios, 30 citas/mes, 30 clientes},
PRO {20, 50, 10 000, 10 000}, ENTERPRISE {null = ilimitado}.

## Flujo de auth

```text
register/login ──► access JWT (sub, bid, role; 15m, HS256, JWT_ACCESS_SECRET)
                └─► refresh JWT (sub, jti; 30d, JWT_REFRESH_SECRET)

refresh:
  1. Verifica firma con el secreto de refresh.
  2. Busca el token por bcrypt(signature) — en DB NUNCA se guarda el JWT completo.
  3. Rotación: emite par nuevo, revoca el viejo.
  4. Reuso (token ya revocado) → revoca TODA la family y fuerza re-login.

fastify.authenticate: verifica access JWT y carga Membership (userId+businessId)
→ request.user = { userId, businessId, role }. Plugins: requireRole, requirePlan, enforceLimit.
```

## Flujo de sync (offline-first)

```text
APP (Dexie/IndexedDB)                         API
─────────────────────                         ───
runOrQueue(): ¿red OK? ── sí ──► apiCall ──► 200
        │ no (o error NETWORK)
        ▼
  queueMutation(entity, op, payload, clientMutationId) ──► syncQueue (Dexie)
  + write-through local (appointments/clients/... en Dexie)

al reconectar:
  flush() ──► POST /sync/push (lote)          ──► por mutación:
              clientMutationId único (businessId, clientMutationId)
              ya aplicado → replay { status: 'already_applied' } (idempotencia)
              stale (updatedAt < DB) → SYNC_CONFLICT (AuditLog) + estado CONFLICTED
  pull()  ──► GET /sync/pull?since=...        ──► changes por entidad
              sin since → pull completo (reemplaza caché del negocio)
              con since → incremental (solo bulkPut, NUNCA borra)
  → invalida queries TanStack
```

La agenda mezcla siempre las citas locales pendientes (`local-*`) con las del servidor,
deduplicando por `clientMutationId`, para que lo creado offline se vea al instante.

## Flujo de reserva pública

```text
Cliente escanea QR ──► https://app.../r/<slug>
  GET /public/:slug          → negocio + servicios + empleados activos (datos mínimos)
  GET /public/:slug/availability?date&serviceId  → slots (pasos de 15 min)
  POST /public/:slug/book    → honeypot (campo 'website' oculto) → tx SERIALIZABLE:
        resuelve empleado (elegido o "cualquiera" probando candidatos activos)
        valida slot (horario + bloqueos + solapes) → crea Appointment con code (6 chars)
        → respuesta con código; el wizard ofrece .ics, wa.me y link de consulta
  POST /public/:slug/appointment/:code/reschedule|cancel
        → solo PENDING/CONFIRMED y cita futura; rate limit por IP
```

## Decisiones técnicas y por qué

| Decisión | Por qué |
| --- | --- |
| **Fastify 4 + Prisma 5 (CJS/nodenext)** | Rendimiento y ecosistema estable; nodenext evita ambigüedades de módulos en el server. |
| **JWT con 2 secretos + bcrypt(signature)** | Access corto limita el daño de un robo; guardar solo el hash de la firma impide usar un token filtrado de los logs/DB. |
| **Rotación + detección de reuso por family** | Estándar OAuth2; un refresh filtrado se detecta y revoca la cadena completa. |
| **SERIALIZABLE + reintentos en citas** | Única forma robusta de garantizar "1 cita por slot" bajo concurrencia (10 → 1 + 9×409, probado). |
| **Idempotencia por `clientMutationId`** | El cliente offline reintenta sin miedo: SyncQueue único(businessId, clientMutationId) + POST /appointments idempotente. |
| **Dexie (IndexedDB) + TanStack Query** | Dexie da caché relacional con live queries; TanStack Query gestiona estado de red/servidor; `networkMode: 'always'` deja que runOrQueue decida. |
| **LWW + estado CONFLICTED** | En un negocio pequeño el conflicto real es raro; marcar en vez de perder datos y mostrar banner al dueño. |
| **Pull incremental sin deletes** | Sin tombstones en el protocolo, borrar en incremental destruiría registros no cambiados (bug corregido en auditoría); el pull completo sí reemplaza. |
| **PWA (vite-plugin-pwa)** | Instalable en Android/iOS y arranca sin red tras la primera carga: requisito central en Cuba (apagones, datos móviles caros). |
| **Caddy en vez de nginx+certbot** | HTTPS automático con 10 líneas de config; un proceso menos que vigilar. |
| **Postgres embebido en tests** | Tests de integración reales (incluidos SERIALIZABLE y concurrencia) sin Docker en CI ni sandbox. |
| **Monorepo pnpm + shared** | Tipos y validadores zod compartidos entre API y web evitan divergencia de contratos. |
