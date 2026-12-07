# ReservaYa

Agenda SaaS **multi-tenant** para barberías, salones, consultorios y talleres en Cuba. Cada negocio gestiona sus servicios, profesionales y citas desde una PWA instalable, con soporte offline (IndexedDB vía Dexie) y sincronización contra la API.

> **v1.0.0** — Producto completo: API multi-tenant, PWA backoffice offline-first, reserva pública con QR, onboarding guiado, landing de venta, suite E2E y deploy con Docker + HTTPS + backups. Ver [CHANGELOG.md](CHANGELOG.md) y `docs/`.

## Arquitectura (resumen)

```text
PWA (React+Dexie) ──► Caddy (HTTPS) ─► API Fastify ─► Prisma ─► Postgres 16 ◄── backup diario
landing (estática) ┘──────────────┘        └─► sync offline (push idempotente / pull incremental)
```

Diagrama completo, modelo de datos y decisiones técnicas: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
Referencia de endpoints: [docs/API.md](docs/API.md).

## Stack

| Capa | Tecnología |
| --- | --- |
| API | Fastify 4 + Prisma 5 + Zod |
| Web | React 18 + Vite 5 + Tailwind CSS 3 + TanStack Query + Zustand + Dexie (PWA) |
| Landing | React 18 + Vite (estática, en `apps/landing`) |
| Compartido | `@reservaya/shared` (tipos y validadores Zod) |
| Base de datos | PostgreSQL 16 |
| Infra | Docker + nginx + Caddy (proxy opcional) |

## Requisitos

- **Node.js 20** (`.nvmrc` incluido: `nvm use`)
- **pnpm 8+** (activado con `corepack enable`)
- **Docker** con el plugin `docker compose` (para la opción de contenedores)

## Cómo correr en local

```bash
# 1. Clonar e instalar dependencias
git clone <repo-url> reservaya && cd reservaya
nvm use
corepack enable
pnpm install

# 2. Configurar variables de entorno de la API
cp apps/api/.env.example apps/api/.env
# Edita DATABASE_URL, JWT_ACCESS_SECRET y JWT_REFRESH_SECRET

# 3. Levantar solo PostgreSQL con Docker (opcional pero recomendado)
docker compose up -d db

# 4. Configurar variables de entorno de la web
cp apps/web/.env.example apps/web/.env

# 5. Arrancar en desarrollo (API en :3000, Web en :5173)
pnpm dev
```

Comandos individuales por workspace:

```bash
pnpm --filter @reservaya/api dev       # API en modo watch
pnpm --filter @reservaya/web dev       # Vite dev server
pnpm --filter @reservaya/shared dev    # tsc --watch del paquete compartido
```

> Nota: los scripts de Prisma (`prisma:generate`, `prisma:migrate`, `prisma:seed`) están definidos pero requieren el schema, que se crea en la fase 2.

## Cómo correr con Docker

```bash
# 1. Variables de entorno para compose
cp .env.example .env
# Edita JWT_ACCESS_SECRET y JWT_REFRESH_SECRET (obligatorios)

# 2. Levantar db + api + web
docker compose up --build -d

# 3. (Opcional) Levantar también el reverse proxy Caddy en :8080
docker compose --profile proxy up -d caddy
```

- API: `http://localhost:3000`
- Web: `http://localhost:80` (nginx)
- Con Caddy activo: `http://localhost:8080` (web en `/`, API proxied bajo `/api/*`)

## Auth

Módulo de autenticación completo en `apps/api/src/modules/auth/`. Tokens JWT HS256: **access** (15 min, claims `sub`, `bid`, `role`) y **refresh** (30 días, claims `sub`, `jti`), con secretos separados (`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`).

### Flujo de tokens (rotación con detección de reuso)

1. `register` / `login` devuelven un par access + refresh. El refresh se guarda en DB hasheado (bcrypt cost 10, sobre la **firma** del JWT — bcrypt trunca a 72 bytes y un JWT entero excede ese límite).
2. `refresh` verifica firma y expiración, busca el token por hash en DB y aplica **rotación**: revoca el actual y emite un par nuevo.
3. Si llega un token **ya revocado** (reuso), se asume robo de la familia: se revocan **todos** los refresh tokens activos del usuario y se responde 401. El usuario debe volver a hacer login.
4. `logout` revoca el refresh token indicado (o todos los del usuario si no se envía) y responde 204.
5. `switch-business` emite un par nuevo con el `bid` y `role` de la membresía elegida.

### Endpoints

| Método | Ruta | Auth | Rate limit | Descripción |
| --- | --- | --- | --- | --- |
| POST | `/api/v1/auth/register` | — | 5/min por IP | Crea usuario + negocio (plan FREE) + membership OWNER + token público |
| POST | `/api/v1/auth/login` | — | 10/min por IP | Devuelve tokens y la lista de businesses del usuario |
| POST | `/api/v1/auth/refresh` | — | — | Rota el refresh token |
| POST | `/api/v1/auth/logout` | Bearer | — | Revoca refresh token(s), responde 204 |
| GET | `/api/v1/auth/me` | Bearer | — | Usuario + businesses con `planExpiresAt` |
| POST | `/api/v1/auth/switch-business` | Bearer | — | Cambia el negocio activo (`bid` del access token) |

Errores estandarizados: `{ "error": { "code": "...", "message": "...", "details": ... } }` con códigos `VALIDATION_ERROR` (400), `UNAUTHORIZED` / `TOKEN_EXPIRED` / `TOKEN_INVALID` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `INTERNAL` (500).

### Ejemplos con curl

```bash
API=http://localhost:3000/api/v1/auth

# Registrar (crea negocio + membership OWNER + token público)
curl -X POST $API/register -H 'Content-Type: application/json' -d '{
  "email": "dueno@barberia.cu",
  "password": "Clave123",
  "name": "Dueño Barbería",
  "phone": "+53 55551234",
  "businessName": "Barbería Central",
  "businessSlug": "barberia-central"
}'

# Login
curl -X POST $API/login -H 'Content-Type: application/json' -d '{
  "email": "dueno@barberia.cu",
  "password": "Clave123"
}'

# Refresh (rotación: el anterior queda revocado)
curl -X POST $API/refresh -H 'Content-Type: application/json' -d '{
  "refreshToken": "<refreshToken>"
}'

# Logout (revoca ese refresh token; sin body revoca todos)
curl -X POST $API/logout -H "Authorization: Bearer <accessToken>" \
  -H 'Content-Type: application/json' -d '{ "refreshToken": "<refreshToken>" }'

# Perfil + businesses
curl $API/me -H "Authorization: Bearer <accessToken>"

# Cambiar de negocio activo
curl -X POST $API/switch-business -H "Authorization: Bearer <accessToken>" \
  -H 'Content-Type: application/json' -d '{ "businessId": "<businessId>" }'
```

### Tests

`pnpm --filter @reservaya/api test` levanta automáticamente un PostgreSQL embebido (`embedded-postgres`, puerto 5433), aplica las migraciones y corre los 44 tests de integración (auth, multi-tenancy, suscripciones y sync) con `app.inject`.

## Multi-tenancy y sincronización

### Aislamiento por negocio

Todo el dominio (employees, services, clients, appointments, blocks, schedules) está scopeado por `businessId`. El token de acceso lleva el claim `bid` (negocio activo); `switch-business` lo cambia emitiendo nuevos tokens. Los plugins viven en `apps/api/src/plugins/`:

- `auth.plugin.ts` — valida el JWT, carga la membership `(userId, businessId)` e inyecta `request.user = { id, businessId, role, membershipId }`.
- `tenant.plugin.ts` — tres decoradores:
  - `app.requireRole('OWNER', 'ADMIN')` — compara `request.user.role`.
  - `app.requirePlan('PRO')` — resuelve el plan efectivo del negocio y bloquea con 403 si no coincide.
  - `app.enforceLimit(businessId, resource)` — cuenta registros del negocio y lanza `403 PLAN_LIMIT_REACHED` al llegar al límite del plan.
- `audit.plugin.ts` — hook `onResponse` que persiste en `AuditLog` todo 2xx de POST/PATCH/PUT/DELETE (sanitiza `password`/`refreshToken`; una ruta con `config: { audit: 'skip' }` se omite, como las de auth que ya auditan explícitamente).

### Límites por plan

Definidos en `apps/api/src/config/limits.ts`:

| Recurso | FREE | PRO | ENTERPRISE |
|---|---|---|---|
| employees | 1 | 20 | ilimitado |
| services | 3 | 50 | ilimitado |
| appointmentsPerMonth | 30 | 10000 | ilimitado |
| clients | 30 | 10000 | ilimitado |

`getEffectivePlan(plan, planExpiresAt)` degrada a FREE cuando `planExpiresAt` ya pasó. En las respuestas, `Infinity` (ENTERPRISE) se serializa como `null`.

### Suscripciones

```bash
API=http://localhost:3000/api/v1/subscriptions
TOKEN=<accessToken con bid>

# Plan, límites y usage del negocio activo
curl $API/me -H "Authorization: Bearer $TOKEN"

# Activar un código (OWNER o ADMIN)
curl -X POST $API/activate -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{ "code": "PRO-XXXX-2026" }'
```

`activate` corre en una transacción: reclama el código de forma atómica (`updateMany` con `usedAt: null`; si otro proceso lo reclamó primero → 409), crea la `Subscription`, actualiza `Business.plan` + `planExpiresAt` y escribe `AuditLog ACTIVATE_PLAN`. Los códigos no tienen fecha de caducidad propia (decisión de diseño: solo existe el estado `usedAt`); si se necesita expiración de códigos, añadir una columna `expiresAt` y verificarla en la misma transacción.

### Flujo de sincronización (push/pull)

Diseñado para clientes offline-first (Dexie). Los IDs los genera el cliente (`cuid`/`uuid`) y el servidor los respeta: `serverId = payload.id`.

```text
        CLIENTE (Dexie)                              SERVIDOR
        ┌─────────────┐                       ┌─────────────────────┐
   1.   │ outbox local │ ── POST /sync/push ─▶│ para cada mutación:  │
        │ (mutations)  │                      │  1. ¿clientMutationId│
        └─────────────┘                       │     ya en SyncQueue? │
                                              │     → already_applied│
                                              │  2. valida payload   │
                                              │  3. LWW: si el registro│
                                              │     del servidor tiene│
                                              │     updatedAt > mut.  │
                                              │     → conflicto       │
                                              │     (stale_update +   │
                                              │      serverState +    │
                                              │      AuditLog)        │
                                              │  4. si no: aplica +   │
                                              │     inserta SyncQueue │
                                              │     (misma transacción)│
        ┌─────────────┐                       └──────────┬──────────┘
   2.   │ acks/conflictos ◀────────────────────────────┘
        │ { applied: [...], conflicts: [...] }        (purga outbox)
        └─────────────┘
   3.   GET /sync/pull?since=<último serverTime>  ──▶  cambios del negocio
        │                                             con updatedAt > since
        │ ◀── { changes: { employees, services,       (bloques por createdAt,
        │              clients, appointments,          que no tiene updatedAt)
        │              blocks, schedules }, serverTime }
        │  (guardar serverTime como cursor)
```

Semántica de conflictos (LWW estricto, por mutación y en su propia transacción):

| Situación | Resultado |
|---|---|
| Servidor `updatedAt > mutación.updatedAt` | `conflicts[]` con `reason: 'stale_update'` y `serverState`; se audita `SYNC_CONFLICT`; NO aplica |
| `create` con id de otro negocio | `reason: 'id_exists_in_other_business'` |
| `update` de registro inexistente en el negocio | `reason: 'not_found'` |
| Violación de unique (P2002) | `reason: 'duplicate'` |
| Violación de FK (P2003) | `reason: 'invalid_reference'` |
| `delete` de registro inexistente | se marca `applied` (idempotente) |
| `clientMutationId` ya aplicado | `applied` con `status: 'already_applied'` |

Particularidad: `Block` no tiene columna `updatedAt`, así que sus mutaciones siempre aplican (última escritura gana sin comparación) y el `pull` los filtra por `createdAt > since`.

Ejemplo de push:

```bash
curl -X POST http://localhost:3000/api/v1/sync/push \
  -H "Authorization: Bearer <accessToken>" \
  -H 'Content-Type: application/json' \
  -d '{
    "mutations": [{
      "clientMutationId": "mut-01HXXXXXXX",
      "entity": "client",
      "operation": "create",
      "payload": { "id": "cli-local-001", "name": "Yanet", "phone": "+5350000001", "tags": [] },
      "updatedAt": "2026-01-15T10:00:00.000Z"
    }]
  }'
```

### Cómo añadir una nueva entidad al sync

1. **`packages/shared`** — añade la interfaz en `src/types/index.ts`, los schemas `xxxPayloadSchema` / `xxxUpdateSchema` en `src/validators/entities.ts` (el payload SIEMPRE exige `id`), y la lista en `src/types/sync.ts` (`SyncEntity` + `SyncPullChanges`). Rebuild con `pnpm --filter @reservaya/shared build`.
2. **`apps/api/src/modules/sync/sync.service.ts`**:
   - `PAYLOAD_SCHEMAS`: mapea la entidad a sus tres schemas (`create`/`update`/`delete`).
   - `getDelegate`: añade el delegate de Prisma (`tx.miEntidad`).
   - `toStorageData`: convierte campos `Date` si aplica y añade `clientMutationId` solo para `appointment` (tiene unique compuesto).
   - Si la entidad NO tiene `updatedAt`, exclúyela de `ENTITIES_WITH_UPDATED_AT` y ajusta el filtro de `pull` (`cursorFilter(..., false)` → filtra por `createdAt`).
3. **`GET /pull`** — añade el `findMany` correspondiente y la clave en `changes`.
4. **Tests** — caso de create/update/delete en `sync.tests.ts` siguiendo el patrón existente.

## Endpoints del dominio

Todos los endpoints bajo `/api/v1/*` (salvo `/api/v1/public/*` y `/api/v1/auth/*`) requieren `Authorization: Bearer <accessToken>` y operan siempre sobre el `businessId` incluido en el token: toda query y toda escritura filtra por ese negocio (aislamiento multi-tenant). La validación de entrada es Zod y los errores usan el formato estándar `{ error: { code, message, details? } }`.

### Convenciones

- **Paginación**: `?page=1&pageSize=20` (máximo 100) → respuesta `{ items, total, page, pageSize }`.
- **Búsqueda**: `?q=texto` (clients busca por nombre o teléfono; services y employees por nombre).
- **Filtros por fecha**: `?from=ISO&to=ISO`. En `appointments` ambos son obligatorios, con un rango máximo de 90 días.

### Tabla de endpoints

| Método | Path | Auth | Roles mínimos | Notas |
|---|---|---|---|---|
| GET | `/api/v1/employees` | ✅ | cualquiera | paginado, `?isActive=true\|false`, `?q=` |
| GET | `/api/v1/employees/:id` | ✅ | cualquiera | |
| POST | `/api/v1/employees` | ✅ | OWNER/ADMIN | `enforceLimit` (FREE 1, PRO 20) |
| PATCH | `/api/v1/employees/:id` | ✅ | OWNER/ADMIN | `color` debe ser hex `#RRGGBB` |
| DELETE | `/api/v1/employees/:id` | ✅ | OWNER/ADMIN | soft delete si tiene citas, hard delete si no |
| GET | `/api/v1/services` | ✅ | cualquiera | paginado, `?q=` |
| GET | `/api/v1/services/:id` | ✅ | cualquiera | |
| POST | `/api/v1/services` | ✅ | OWNER/ADMIN | `enforceLimit` (FREE 3, PRO 50) |
| PATCH | `/api/v1/services/:id` | ✅ | OWNER/ADMIN | `durationMin` entre 5 y 480 |
| DELETE | `/api/v1/services/:id` | ✅ | OWNER/ADMIN | soft delete si tiene citas |
| GET | `/api/v1/schedules?employeeId=` | ✅ | cualquiera | sin `employeeId` devuelve los del negocio (`employeeId: null`) |
| GET | `/api/v1/schedules/:id` | ✅ | cualquiera | |
| POST | `/api/v1/schedules` | ✅ | OWNER/ADMIN | rechaza solapamiento mismo `employeeId`+`dayOfWeek` |
| PATCH | `/api/v1/schedules/:id` | ✅ | OWNER/ADMIN | valida solapamiento excluyéndose a sí mismo |
| DELETE | `/api/v1/schedules/:id` | ✅ | OWNER/ADMIN | |
| GET | `/api/v1/blocks` | ✅ | cualquiera | `?from&to&employeeId` |
| GET | `/api/v1/blocks/:id` | ✅ | cualquiera | |
| POST | `/api/v1/blocks` | ✅ | OWNER/ADMIN | `employeeId?` — sin empleado bloquea a todo el negocio |
| PATCH | `/api/v1/blocks/:id` | ✅ | OWNER/ADMIN | valida `startAt < endAt` y solapamientos |
| DELETE | `/api/v1/blocks/:id` | ✅ | OWNER/ADMIN | |
| GET | `/api/v1/clients` | ✅ | cualquiera | paginado, `?q=` sobre nombre/teléfono |
| GET | `/api/v1/clients/:id` | ✅ | cualquiera | últimas 10 citas + stats (total, atendidas, no-shows, ingresos CUP) |
| POST | `/api/v1/clients` | ✅ | OWNER/ADMIN/STAFF | upsert por `(businessId, phone)`: 201 crea, 200 actualiza |
| PATCH | `/api/v1/clients/:id` | ✅ | OWNER/ADMIN/STAFF | no permite cambiar el teléfono |
| DELETE | `/api/v1/clients/:id` | ✅ | OWNER/ADMIN/STAFF | 409 si tiene citas futuras activas |
| GET | `/api/v1/appointments` | ✅ | cualquiera | `?from&to` obligatorios (≤ 90 días), `?employeeId&clientId&status&page&pageSize` |
| GET | `/api/v1/appointments/:id` | ✅ | cualquiera | incluye client, employee y service |
| POST | `/api/v1/appointments` | ✅ | OWNER/ADMIN/STAFF | transacción SERIALIZABLE, valida horario/bloques/solapamiento |
| PATCH | `/api/v1/appointments/:id/status` | ✅ | OWNER/ADMIN/STAFF | valida transiciones de estado |
| POST | `/api/v1/appointments/:id/reschedule` | ✅ | OWNER/ADMIN/STAFF | revalida el slot excluyendo la propia cita |
| POST | `/api/v1/appointments/:id/payment` | ✅ | OWNER/ADMIN/STAFF | solo si `status = ATTENDED` |
| DELETE | `/api/v1/appointments/:id` | ✅ | OWNER/ADMIN/STAFF | solo si `status = PENDING` (hard delete) |
| GET | `/api/v1/availability` | ✅ | cualquiera | `?employeeId?&serviceId&date=YYYY-MM-DD` |
| GET | `/api/v1/public/:slug` | ❌ | — | 30 req/min por IP |
| GET | `/api/v1/public/:slug/availability` | ❌ | — | 30 req/min por IP |
| POST | `/api/v1/public/:slug/book` | ❌ | — | 5 req/min por IP + 3 req/min por teléfono |
| GET | `/api/v1/public/:slug/appointment/:code` | ❌ | — | 10 req/min, teléfono enmascarado |
| POST | `/api/v1/public/:slug/appointment/:code/reschedule` | ❌ | — | 5 req/min por IP; solo PENDING/CONFIRMED y cita futura |
| POST | `/api/v1/public/:slug/appointment/:code/cancel` | ❌ | — | 5 req/min por IP; solo PENDING/CONFIRMED y cita futura |
| GET | `/api/v1/public-token` | ✅ | OWNER/ADMIN/STAFF | estado del token de reserva pública del negocio activo |
| PATCH | `/api/v1/public-token` | ✅ | OWNER/ADMIN | `{ isActive }` activa/desactiva la página pública |
| GET | `/api/v1/qr?slug=` | ✅ | cualquiera | PNG 512px → `${PUBLIC_WEB_URL}/r/${slug}` |

`enforceLimit` aplica además a `clients` (FREE 30, PRO 10000) y a las citas creadas en el mes en curso (FREE 30, PRO 10000); ENTERPRISE es ilimitado (ver tabla completa en «Límites por plan»).

### Ejemplos con curl

```bash
# Empleados
curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/api/v1/employees?page=1&pageSize=20"
curl -X POST http://localhost:3000/api/v1/employees \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "name": "Carlos", "color": "#3B82F6" }'
curl -X DELETE http://localhost:3000/api/v1/employees/<id> -H "Authorization: Bearer $TOKEN"

# Servicios
curl -X POST http://localhost:3000/api/v1/services \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "name": "Corte", "durationMin": 30, "priceCUP": 500, "priceUSD": 3 }'

# Horarios (lunes = 1; sin employeeId configura el horario del negocio)
curl -X POST http://localhost:3000/api/v1/schedules \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "dayOfWeek": 1, "openTime": "09:00", "closeTime": "18:00" }'

# Bloqueos (employeeId null = bloquea a todo el negocio)
curl -X POST http://localhost:3000/api/v1/blocks \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "startAt": "2026-12-10T12:00:00Z", "endAt": "2026-12-10T13:00:00Z", "reason": "Almuerzo" }'

# Clientes (upsert por teléfono: 201 crea, 200 actualiza)
curl -X POST http://localhost:3000/api/v1/clients \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "name": "Yanet", "phone": "+5351234567" }'
curl "http://localhost:3000/api/v1/clients/<id>" -H "Authorization: Bearer $TOKEN"  # historial + stats

# Citas
curl -X POST http://localhost:3000/api/v1/appointments \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "clientId": "<id>", "employeeId": "<id>", "serviceId": "<id>",
        "startAt": "2026-12-10T10:00:00Z", "clientMutationId": "mut-1" }'
# también admite { "client": { "name": "...", "phone": "..." } } para crear el cliente al vuelo

curl -X PATCH http://localhost:3000/api/v1/appointments/<id>/status \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "status": "CONFIRMED" }'
curl -X POST http://localhost:3000/api/v1/appointments/<id>/reschedule \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "startAt": "2026-12-10T11:00:00Z" }'
curl -X POST http://localhost:3000/api/v1/appointments/<id>/payment \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "amountCUP": 500, "method": "CASH" }'

# Disponibilidad (15 min)
curl -H "Authorization: Bearer $TOKEN" \
  "http://localhost:3000/api/v1/availability?employeeId=<id>&serviceId=<id>&date=2026-12-10"

# Público (sin token)
curl http://localhost:3000/api/v1/public/barberia-demo
curl "http://localhost:3000/api/v1/public/barberia-demo/availability?serviceId=<id>&date=2026-12-10"
curl -X POST http://localhost:3000/api/v1/public/barberia-demo/book \
  -H "Content-Type: application/json" \
  -d '{ "clientName": "Visitante", "clientPhone": "+5350000000",
        "serviceId": "<id>", "employeeId": "<id>", "startAt": "2026-12-10T10:00:00Z", "honeypot": "" }'
# → { appointmentId, code } — el código de 6 caracteres permite consultar sin cuenta:
curl http://localhost:3000/api/v1/public/barberia-demo/appointment/<code>

# QR (descarga un PNG para imprimir en el local)
curl -H "Authorization: Bearer $TOKEN" -o qr.png \
  "http://localhost:3000/api/v1/qr?slug=barberia-demo"
```

### Reglas de negocio

**Transiciones de estado de citas:**

```
PENDING    → CONFIRMED, CANCELLED
CONFIRMED  → ATTENDED, NO_SHOW, CANCELLED
CONFLICTED → CONFIRMED, CANCELLED
ATTENDED / NO_SHOW / CANCELLED  (estados finales, sin salida)
```

Un intento de transición inválida responde `400 VALIDATION_ERROR` con las transiciones permitidas en `details`.

**Solapamiento y ocupación de slots:**

- Los intervalos son **semiabiertos** `[startAt, startAt + durationMin)`: una cita 10:00–10:30 NO choca con otra que empiece a las 10:30, pero sí con una de 10:15.
- Dos citas chocan si `a.startAt < b.end && b.startAt < a.end` y el estado de `a` no es `CANCELLED` ni `NO_SHOW`.
- Los `Block` se aplican por empleado (`employeeId` con valor) o a todo el negocio (`employeeId: null`) con la misma semántica.
- La creación de citas corre en una transacción con nivel `SERIALIZABLE`: dos peticiones concurrentes por el mismo slot no pueden ganar ambas; la perdedora recibe `409 SLOT_OCCUPIED` (o `400 OUTSIDE_SCHEDULE` / `400 BLOCKED_TIME` según la causa).

**Borrados:**

| Entidad | Regla |
|---|---|
| employees | soft delete (`isActive: false`) si tiene citas o membership; hard delete si no |
| services | soft delete (`isActive: false`) si tiene citas; hard delete si no |
| clients | rechazado con `409` si tiene citas futuras en estado `PENDING`/`CONFIRMED` |
| appointments | solo si `status = PENDING`; hard delete |
| schedules / blocks | hard delete directo |

**Límites por plan** (ver tabla completa en «Multi-tenancy y sincronización»): `employees` FREE 1 / PRO 20, `services` FREE 3 / PRO 50, `clients` FREE 30 / PRO 10000, citas por mes calendario FREE 30 / PRO 10000. Al exceder: `403 PLAN_LIMIT_REACHED`.

### Cómo se calculan los slots

`GET /availability` (y su versión pública) genera la grilla así:

1. Se interpreta `date=YYYY-MM-DD` como medianoche **UTC** y `dayOfWeek = getUTCDay()` de esa fecha. **Decisión: todo el cálculo es UTC** — los horarios (`HH:MM`) se comparan como strings y el frontend es responsable de mostrarlos/interpretarlos en la zona del negocio (`America/Havana`). Evita desfases de DST y mantiene coherente la API offline-first.
2. Se obtiene la ventana del día: primero un `Schedule` propio del empleado (`employeeId`), y si no tiene, el del negocio (`employeeId: null`). Si no hay horario activo para ese día → sin slots.
3. Se generan candidatos cada **15 minutos** desde `openTime` hasta `closeTime - durationMin` (el slot debe caber completo en la ventana).
4. Cada slot se marca `available: false` si choca (intervalo semiabierto) con:
   - una cita del empleado con estado distinto de `CANCELLED`/`NO_SHOW`, o
   - un block del empleado o global del negocio.
5. Si no se pasa `employeeId`, se calcula la **unión** entre todos los empleados activos: un slot es `available` si al menos un empleado está libre en él.
6. La respuesta incluye **todos** los candidatos con su flag `available` (no solo los libres), para que el frontend pueda pintar el día completo.

Cache: los resultados se memoizan 60 segundos por `(businessId, employeeId, serviceId, date)` **más una huella de los datos** (máximo `updatedAt` de citas/schedules y límites de blocks), de modo que cualquier escritura (vía API, sync o directamente) produce una clave distinta. Además `invalidateAvailabilityCache(businessId)` limpia la cache tras cada escritura de citas, blocks o schedules.

### Notas de diseño de la fase 5

- **`SERIALIZABLE` en la creación de citas**: los checks de horario/bloque/solapamiento y el `INSERT` ocurren en la misma transacción con aislamiento serializable; la unicidad `(businessId, clientMutationId)` da idempotencia (reenviar la misma mutación devuelve la cita original como `409 CONFLICT`).
- **Upsert de clientes por teléfono**: el teléfono es el identificador natural de un cliente en el mostrador; `POST /clients` y la reserva pública buscan por `(businessId, phone)` (índice único) y actualizan en lugar de duplicar.
- **Honeypot**: si `POST /public/:slug/book` recibe `honeypot` con contenido (campo invisible en el formulario), responde `200 { ok: true }` sin tocar la base de datos — el bot cree que ganó.
- **Rate limits públicos**: además del límite por IP de `@fastify/rate-limit`, `book` lleva un límite por teléfono (3/min, ventana en memoria): un atacante que rote IPs sigue limitado por número.
- **Código corto de cita**: 6 caracteres del alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sin caracteres ambiguos), con reintento si colisiona; permite consultar/cancelar la cita sin cuenta.
- **QR**: `GET /qr?slug=` genera un PNG con `qrcode` apuntando a `${PUBLIC_WEB_URL}/r/${slug}`; imprimir ese QR en el local lleva al cliente a la página de reserva pública.

## Base de datos

El schema vive en `apps/api/prisma/schema.prisma` y el seed en `apps/api/prisma/seed.ts`. Todos los comandos se ejecutan desde `apps/api` (o con `pnpm --filter @reservaya/api <script>`) y requieren `DATABASE_URL` (defínela en `apps/api/.env`).

```bash
# Dentro de apps/api:
cp .env.example .env

# 1. Generar el cliente Prisma desde el schema
pnpm prisma:generate

# 2. Crear y aplicar la migración inicial en desarrollo
#    (genera prisma/migrations/<timestamp>_init/migration.sql y la aplica a la BD)
docker compose up -d db          # desde la raíz, para tener PostgreSQL
pnpm prisma:migrate              # prisma migrate dev

# 3. Correr el seed (datos demo: barberia-demo con usuarios, empleados,
#    servicios, clientes, citas y códigos de activación)
pnpm prisma:seed                 # prisma db seed → tsx prisma/seed.ts

# 4. Aplicar migraciones pendientes en producción (sin seed, sin reset)
pnpm exec prisma migrate deploy

# 5. Explorar la base de datos con interfaz gráfica
pnpm exec prisma studio

# 6. Resetear la base de datos (¡DESTRUYE los datos!): drop + migra + seed
pnpm exec prisma migrate reset
```

Credenciales del seed: `owner@demo.cu` / `Demo123!` sobre el business `barberia-demo`.

## Frontend

`apps/web` es una SPA React 18 + Vite con PWA (offline-ready), Tailwind y modo oscuro. Incluye el backoffice completo (agenda, empleados, servicios, clientes, horarios, bloqueos, reportes) y la página pública de reservas `/r/:slug` con QR descargable.

```
apps/web/src/
├── main.tsx                # StrictMode + QueryClientProvider
├── App.tsx                 # Router, guards de sesión, ThemeSync, ToastHost
├── lib/
│   ├── api.ts              # Axios: Bearer automático + refresh de access token + ApiError
│   ├── queryClient.ts      # TanStack Query (retry 1, staleTime 30s, errores → toast)
│   ├── dexie.ts            # IndexedDB "reservaya": employees, services, clients,
│   │                       # appointments, blocks, schedules, syncQueue, syncState
│   ├── sync.ts             # Cola offline: queueMutation / flush / pull / startSyncLoop
│   ├── date.ts             # Helpers date-fns (todo el cálculo de días es UTC)
│   └── format.ts           # Moneda CUP/USD, duraciones, teléfonos
├── stores/
│   ├── auth.store.ts       # Zustand + persist (localStorage: reservaya-auth)
│   └── ui.store.ts         # Sidebar, tema, toasts (localStorage: reservaya-ui)
├── components/
│   ├── ui/                 # Button, Input, Select, Textarea, Modal, Toast, Table,
│   │                       # Pagination, EmptyState, Skeleton, ConfirmDialog, Badge,
│   │                       # Card, Tabs, Tooltip
│   └── layout/             # AppShell, Sidebar, Header, BusinessSwitcher, PlanBadge,
│                           # OnlineIndicator, UserMenu
├── pages/
│   ├── auth/               # Login, Register (wizard 2 pasos)
│   ├── agenda/             # AgendaPage (Día/Semana/Mes), AgendaDayView (timeline +
│   │                       # drag&drop), AppointmentModal, AppointmentDetail,
│   │                       # RescheduleDialog, ConflictsPanel
│   ├── employees/          # EmployeesPage + EmployeeModal (límite FREE con tooltip)
│   ├── services/           # ServicesPage + ServiceModal (límite FREE=3)
│   ├── clients/            # ClientsPage (búsqueda debounced), ClientDetailPage (stats),
│   │                       # ClientModal (+53 5xxxxxxx), StatusBadge
│   ├── settings/           # SchedulesPage (tabla 7 días), BlocksPage (filtros + modal)
│   ├── reports/            # ReportsPage (stats, gráfico CSS, export CSV)
│   ├── DashboardPage.tsx, SettingsPage.tsx, BillingPage.tsx, NotFoundPage.tsx
└── hooks/                  # useAuth, useOnlineStatus, useDebounce, useToast,
                            # useInstallPrompt, useEmployees, useServices, useClients,
                            # useAppointments, useAvailability, useSchedules, useBlocks,
                            # useSync, useSubscription
```

### Cómo correr

```bash
pnpm --filter @reservaya/web dev        # http://localhost:5173
pnpm --filter @reservaya/web test       # vitest (17 tests)
pnpm --filter @reservaya/web build      # tsc + vite build (genera PWA en dist/)
```

Configura `VITE_API_URL` en `apps/web/.env` (por defecto `http://localhost:3000`). Con la API corriendo (`pnpm --filter @reservaya/api dev`), `/login` y `/register` funcionan contra la API real; al iniciar sesión entras al Dashboard con el AppShell completo.

### Rutas

| Ruta | Acceso | Estado |
|---|---|---|
| `/login`, `/register` | públicas (redirigen a `/` si hay sesión) | ✅ |
| `/` (Dashboard), `/billing`, `/settings` (+ `/settings/schedules`, `/settings/blocks`), `/reports` | requieren sesión | ✅ |
| `/agenda`, `/employees`, `/services`, `/clients`, `/clients/:id` | requieren sesión | ✅ (fase 7, backoffice) |
| `/r/:slug`, `/r/:slug/appointment/:code` | públicas | ✅ (fase 8, reserva pública) |
| `/qr` | requiere sesión | ✅ (fase 8, QR descargable) |
| `*` | 404 | ✅ |

### Manejo de auth en el frontend

1. **Login/registro** guardan `{ user, businesses, activeBusinessId, accessToken, refreshToken }` en el store Zustand, persistido en `localStorage` con clave `reservaya-auth`.
2. **Cada petición** lleva `Authorization: Bearer <accessToken>` vía interceptor de Axios.
3. Si la API responde `401 TOKEN_EXPIRED`, el interceptor llama `POST /auth/refresh` **una sola vez** (las peticiones concurrentes comparten la misma promesa de refresh), actualiza los tokens y reintenta la petición original. Si el refresh falla → logout y redirect a `/login`.
4. Todos los errores de la API se normalizan en `ApiError { code, message, details }` a partir del formato `{ error: { code, message } }` del backend.
5. `switchBusiness` actualiza el negocio activo y pide tokens nuevos con el `bid` cambiado (`POST /auth/switch-business`).

### Manejo de sync offline

- **Escrituras**: `queueMutation(entity, operation, payload)` guarda la mutación en la tabla `syncQueue` de IndexedDB con un `clientMutationId` (idempotencia garantizada por la API).
- **Flush**: cada 30 s (si hay conexión y pendientes) o al recuperar conexión (`online`), envía lotes de 50 mutaciones a `POST /sync/push`; las `applied` se eliminan de la cola y las rechazadas reintentan con backoff exponencial (1 s → 5 min máx).
- **Pull**: `GET /sync/pull?since=lastPulledAt` trae los cambios del negocio activo y reemplaza las tablas de Dexie; el cursor queda en `syncState`.
- El `AppShell` arranca el loop de sync al montarse con sesión activa; `OnlineIndicator` refleja online/offline en el header.

### PWA

- `vite-plugin-pwa` con manifest (íconos 192/512 en `/public/icons`, `display: standalone`, `theme_color` slate).
- Service worker (Workbox): precache del shell, **network-first** para `/api/*` con timeout de 5 s y fallback a caché, **cache-first** para imágenes.
- `useInstallPrompt` captura `beforeinstallprompt` para ofrecer instalación.

### Tema claro/oscuro

Toggle en el menú de usuario; se persiste en `reservaya-ui` y se aplica la clase `dark` en `<html>` (Tailwind `darkMode: 'class'`).

### Tests

```
src/components/ui/__tests__/Button.test.tsx     # render, onClick, loading
src/components/ui/__tests__/Input.test.tsx      # label, helper, error + aria-invalid
src/components/ui/__tests__/Modal.test.tsx      # open/close, Escape, backdrop
src/stores/__tests__/auth.store.test.ts         # setAuth, logout, switchBusiness
src/pages/__tests__/LoginPage.test.tsx          # validación, envío, error 401
src/pages/__tests__/RegisterPage.test.tsx       # wizard 2 pasos, contraseña débil
src/components/layout/__tests__/AppShell.test.tsx # sidebar + header
src/pages/__tests__/EmployeesPage.test.tsx      # lista, límite FREE, crear, editar
src/pages/__tests__/ServicesPage.test.tsx       # lista, límite FREE=3, crear
src/pages/__tests__/ClientsPage.test.tsx        # búsqueda debounced, ficha con stats
src/pages/__tests__/AgendaDayView.test.tsx      # render de citas, click en slot/cita
src/pages/__tests__/AppointmentModal.test.tsx   # validación, POST, SLOT_OCCUPIED
src/pages/__tests__/ConflictsPanel.test.tsx     # banner de conflictos, cancelar
src/pages/__tests__/ReportsPage.test.tsx        # stats, gráfico, export CSV
src/pages/__tests__/PublicBookingPage.test.tsx  # wizard 4 pasos, honeypot, SLOT_OCCUPIED, 404
src/pages/__tests__/PublicAppointmentPage.test.tsx # consulta, reprogramar, cancelar, 404
src/pages/__tests__/QRPage.test.tsx             # QR blob, descarga PNG
```

## Backoffice

Las pantallas del backoffice (fase 7) cubren el ciclo completo de la agenda. Todas usan TanStack Query con `businessId` en el `queryKey` y se comunican con los endpoints de la fase 5.

### Mapa de pantallas

| Ruta | Pantalla | Funciones clave |
|---|---|---|
| `/agenda` | Agenda | Tabs Día/Semana/Mes, filtro por empleado, navegación anterior/siguiente, botón "Nueva cita" |
| `/employees` | Empleados | CRUD con color, límite FREE=1 (botón deshabilitado + tooltip de upgrade) |
| `/services` | Servicios | CRUD con duración/precios, límite FREE=3 |
| `/clients` | Clientes | Búsqueda debounced (300 ms), paginación, upsert por teléfono |
| `/clients/:id` | Ficha del cliente | Stats (total, atendidas, no-shows, ingresos) + últimas 10 citas |
| `/settings/schedules` | Horarios | Tabla de 7 días con toggle activo/apertura/cierre, por negocio o por empleado |
| `/settings/blocks` | Bloqueos | Lista con filtro por empleado y rango de fechas, modal de creación |
| `/reports` | Reportes | Rango de fechas, 4 tarjetas de stats, gráfico de barras CSS (sin librerías), ingresos por empleado, servicios más solicitados, tasa de no-shows, export CSV |

### Agenda (vista Día)

- **Timeline 08:00–20:00 UTC** con una columna por empleado activo (o la del empleado filtrado); cada cita es un bloque con el color del empleado, altura proporcional a su duración.
- **Click en slot vacío** → abre `AppointmentModal` con fecha/hora/empleado prellenados (snap a intervalos de 30 min).
- **Drag & drop** de una cita a otra hora/columna → `POST /appointments/:id/reschedule`; los hooks aplican **optimistic update** con snapshot y rollback automático si falla, y se notifica con toast.
- **Click en una cita** → `AppointmentDetail`: Confirmar / Atender / No asistió / Cancelar según el mapa de transiciones del backend, **Cobrar solo en ATTENDED** (monto + CASH/TRANSFER), Eliminar (solo PENDING), y accesos directos `wa.me` (recordatorio con plantilla) y `tel:`.
- `RescheduleDialog` usa `GET /availability` (slots de 15 min con flag `available`) y mapea errores `SLOT_OCCUPIED` / `OUTSIDE_SCHEDULE` / `BLOCKED_TIME` a mensajes concretos.
- `ConflictsPanel`: si hay citas `CONFLICTED`, muestra un banner con contador y una lista con "Resolver" (reprogramar) o "Cancelar cita".

### AppointmentModal (creación)

1. Cliente: buscador por nombre/teléfono (con debounce) o alta inline "Nuevo cliente" con validación `+53 5xxxxxxx`.
2. Servicio y empleado (solo activos); la fecha activa la consulta de `GET /availability` y los slots ocupados aparecen deshabilitados/tachados.
3. Errores de negocio mapeados: `SLOT_OCCUPIED`, `OUTSIDE_SCHEDULE`, `BLOCKED_TIME`, `PLAN_LIMIT_REACHED`.

### Reportes y CSV

- Las stats se calculan en cliente a partir de `GET /appointments?from&to` (ingresos = `paidCUP ?? priceCUP` de las ATTENDED).
- "Exportar CSV" descarga `GET /api/v1/reports/appointments.csv?from&to` (con `employeeId` opcional) como blob con `Content-Disposition: attachment`; el CSV incluye BOM UTF-8 para Excel.

### Sync offline en el backoffice

- **Lecturas**: cada hook mantiene dos fuentes — TanStack Query contra la API (online) y `useLiveQuery` sobre Dexie (offline); `navigator.onLine` decide cuál se muestra. La agenda en offline junta citas + clientes + empleados + servicios de Dexie.
- **Escrituras**: `runOrQueue()` (lib/offline.ts) intenta la llamada a la API; si hay red caída o error `NETWORK`, encola la mutación en `syncQueue` (Dexie) con `clientMutationId` y escribe en la tabla local correspondiente. Al reconectar, `flush()` envía lotes a `/sync/push` (idempotente por `clientMutationId`), `pull()` baja los cambios del servidor y se invalidan las queries.
- `OnlineIndicator` muestra "Offline · N pendientes" u "N pendientes" mientras se sincroniza.
- Los cambios de estado de citas aplican optimistic updates con rollback; el resto de mutaciones invalida `['appointments']`, `['availability']` y `['subscription']` según corresponda.

### Flujo manual verificado por tests

crear empleado → crear servicio → crear cliente → crear cita (modal con slots) → reprogramar (drag&drop o diálogo) → confirmar → atender → cobrar. Cada paso está cubierto por tests automatizados de la página o del hook; la verificación con navegador y la prueba de offline E2E requieren entorno gráfico y quedan para ejecución manual.

## Reserva pública (fase 8)

Cada negocio tiene un **token de reserva pública** (`PublicBookingToken`) con un `slug` único. La página `reservaya.app/r/<slug>` permite a cualquier cliente reservar sin cuenta y sin llamar, desde el móvil.

### Pantallas

| Pantalla | Ruta | Descripción |
|---|---|---|
| `PublicLayout` | — | Layout sin auth: header con nombre/teléfono/link "Reservar", footer "Powered by ReservaYa", mobile-first (max-w-lg) |
| `PublicBookingPage` | `/r/:slug` | Wizard de 4 pasos para reservar |
| `PublicAppointmentPage` | `/r/:slug/appointment/:code` | Consulta/reprogramación/cancelación con el código |
| `QRPage` | `/qr` (requiere sesión) | QR grande descargable + copiar enlace + compartir |

### Flujo de reserva (`/r/:slug`)

1. **Servicio** — tarjetas con nombre, duración y precio.
2. **Profesional** — opcional; "Cualquiera disponible" es la primera opción (el backend asigna el empleado).
3. **Fecha y hora** — picker de los próximos 30 días + slots de `GET /public/:slug/availability` agrupados en 🌅 Mañana / 🌇 Tarde. Los slots ocupados **no se muestran**.
4. **Datos** — nombre + teléfono (validación `+53 5XXXXXXX`) y **honeypot** (campo oculto `website` por CSS).
5. **Éxito** — código de 6 caracteres en grande, resumen de la cita y tres acciones: "Añadir al calendario" (`.ics` generado por `lib/ics.ts`, RFC 5545), "Consultar mi cita" (link a `/r/:slug/appointment/:code`) y "Recordar por WhatsApp" (`wa.me` con resumen precargado).

*Capturas descriptivas:* la pantalla de éxito muestra el código en una caja azul con letter-spacing; los slots son botones grandes en grilla de 3 columnas; el honeypot es invisible para humanos (`div.hidden`).

### Consulta, reprogramación y cancelación (`/r/:slug/appointment/:code`)

- Muestra cliente, servicio, profesional, fecha, hora, código y estado (badge de color).
- **Reprogramar**: panel inline con picker + slots (usa `serviceId`/`employeeId` de la cita); confirma con `POST /public/:slug/appointment/:code/reschedule { startAt, employeeId? }`.
- **Cancelar cita**: confirmación inline ("¿Seguro?...") y luego `POST .../cancel`.
- Reglas (también en backend): solo estados `PENDING`/`CONFIRMED` y cita futura; si no, 409 `CONFLICT`. `SLOT_OCCUPIED` refresca los slots y mantiene la selección para reintentar.

### Honeypot (doble capa)

- **Frontend**: si el campo oculto `website` llega con contenido, la página muestra un éxito genérico sin código y **no llama a la API**.
- **Backend**: el POST `/book` también valida `honeypot`; si llega lleno responde `200 { ok: true }` sin crear la cita.

### Cómo desactivar la reserva pública

- **Desde la app**: Ajustes → pestaña *Negocio* → tarjeta "Página pública" → desmarcar "Reservas en línea activadas" (hace `PATCH /api/v1/public-token { isActive: false }`, solo OWNER/ADMIN).
- **Por API**:

```bash
curl -X PATCH http://localhost:3000/api/v1/public-token \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"isActive": false}'
```

Con `isActive: false`, `GET /public/:slug` responde **404** y la página muestra "Esta página de reservas no está disponible".

### Cómo compartir el QR

- Ajustes → *Negocio* → "Ver código QR →" (o directamente `/qr`).
- "Descargar PNG": descarga `qr-<slug>.png` (512px) desde `GET /api/v1/qr?slug=`.
- "Copiar enlace público": copia `<origen>/r/<slug>` al portapapeles.
- "Compartir": usa `navigator.share` (Web Share API) en móvil; si no está disponible cae a copiar al portapapeles.
- Imprime el QR y pégalo en el local: el cliente escanea, elige servicio/hora y reserva sin llamar.

## Tests E2E (Playwright — fase 9)

```bash
pnpm e2e                     # toda la suite (7 tests)
npx playwright test e2e/offline-sync.spec.ts   # un spec concreto
npx playwright test --ui     # modo interactivo
```

`playwright.config.ts` levanta todo automáticamente:

1. **Postgres embebido** en el puerto 5434 (directorio `.pgdata-e2e`), con
   `prisma migrate deploy` + `prisma db seed` en `globalSetup` (usuario
   `owner@demo.cu` / `Demo123!`, negocio `barberia-demo` con token público).
2. **API** compilada (`apps/api/dist/server.js`) en el puerto 3000; el health-check
   usa `GET /health` (sin rate limit, añadido para no agotar el límite del poll).
3. **Web** con `vite dev` en el puerto 5173 apuntando a esa API.

Specs:

| Spec | Qué cubre |
| --- | --- |
| `register-login.spec.ts` | Registro → dashboard → logout → login |
| `create-appointment.spec.ts` | Empleado → servicio → cliente → cita → confirmar → atender |
| `public-booking.spec.ts` | Reserva pública completa en `/r/barberia-demo` + consulta por código |
| `offline-sync.spec.ts` | Cita offline → cola Dexie → reconexión → sin duplicados |
| `multi-tenancy.spec.ts` | Aislamiento cross-business verificado de punta a punta |

> **Nota de entorno sin sudo:** si Chromium no arranca por librerías de sistema
> (`libglib-2.0.so.0: cannot open shared object file`), instala las deps del SO con
> `npx playwright install-deps chromium`, o extrae los `.deb` manualmente a un
> directorio y expórtalos vía `LD_LIBRARY_PATH` + `FONTCONFIG_FILE` (ver
> `launchOptions.env` en `playwright.config.ts` para un ejemplo funcional).

## Pruebas manuales de offline

Con la app cargada una vez (PWA instalada o pestaña abierta), en DevTools → Network → **Offline**:

1. **Lecturas**: recargar `/agenda` → la agenda pinta las citas desde Dexie (pull previo). ✅ esperado: agenda navegable sin red.
2. **Crear cita offline** → modal guarda, la cita aparece al instante y `OnlineIndicator` pasa a "Offline · 1 pendientes".
3. **Crear cliente offline** → visible en la lista al instante (write-through Dexie).
4. **Volver online** → el indicador se vacía ("0 pendientes" o desaparece); la cita creada offline aparece en la agenda con su estado real del servidor y **sin duplicados** (idempotencia por `clientMutationId`).
5. **Conflictos**: editar la misma cita desde dos pestañas offline → al reconectar, la más antigua genera conflicto LWW y el `ConflictsPanel` de la agenda muestra el banner "En conflicto".
6. **Recarga fría offline**: cerrar pestaña, abrir de nuevo sin red → la app arranca desde el service worker y muestra el último pull.
7. **Indicador**: apagar/red XP → el punto pasa de verde a rojo con texto "Offline".

## Checklist de producción

- [ ] `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` de ≥ 32 caracteres, **distintos** y generados aleatoriamente (zod lo valida al arrancar).
- [ ] `DATABASE_URL` apuntando a un Postgres gestionado con backups.
- [ ] `CORS_ORIGIN` con el dominio real del frontend (nunca `*` con credenciales).
- [ ] `pnpm -r build` + `prisma migrate deploy` en el pipeline de despliegue (sin `reset`, sin seed).
- [ ] Servir la web sobre HTTPS (HSTS ya viene de Helmet; el PWA requiere contexto seguro).
- [ ] Rate limits revisados según tráfico real (`app.ts`: auth 5–10/min, públicos agresivos).
- [ ] Health-check del balanceador apuntando a `GET /health`.
- [ ] Logs estructurados sin secretos (los refresh tokens se guardan hasheados y no se loguean).
- [ ] Copia de seguridad + plan de restauración probado del volumen de Postgres.
- [ ] Códigos de activación generados desde un proceso interno, no expuestos en la API.

## Deploy a producción

Guía completa en [docs/DEPLOY.md](docs/DEPLOY.md) (VPS, DNS, certificados, rollback, costos).

```bash
# En el VPS, tras clonar el repo y crear .env.prod desde .env.prod.example:
./scripts/deploy.sh    # git pull → build → prisma migrate deploy → up → healthcheck
```

- `docker-compose.prod.yml`: Postgres 16 (volumen persistente) + API (healthcheck
  `/health/ready`) + web y landing (nginx con caching) + **Caddy con HTTPS automático**
  (`reservaya.app` → landing, `app.reservaya.app` → PWA, `api.reservaya.app` → API).
- CI/CD: `.github/workflows/test.yml` (build + lint + tests + E2E en cada PR) y
  `deploy.yml` (push a `main` → deploy por SSH).

## Backup y restore

```bash
# Backup diario automático a las 03:00 UTC (servicio `dbbackup`), con rotación de 30 días:
ls -lh /backups/                     # reservaya_YYYYMMDD_HHMMSS.sql.gz

# Backup manual:
docker compose -f docker-compose.prod.yml --env-file .env.prod exec dbbackup backup.sh

# Restore:
./scripts/restore.sh /backups/reservaya_20261207_030000.sql.gz
```

## Onboarding

Los negocios nuevos entran a un asistente de 5 pasos en el primer login
(bienvenida → horarios → primer empleado o "Trabajo solo" → 3 servicios
precargados → QR para compartir). Se puede **saltar** en cualquier paso y
**relanzar** desde Ajustes → Negocio → "Repetir onboarding". Backend: campo
`onboardedAt` en Business + `PATCH/GET /business/onboarded`.

## Landing de venta

`apps/landing` — página estática (Vite + React, build ≤ 60 KB gzip) con hero,
problemas que resuelve, funciones, precios en CUP/USD, cómo funciona,
testimonios, FAQ, footer, botón flotante de WhatsApp, SEO (og tags + favicon),
páginas de Términos y Privacidad, y hook comentado para Plausible/Umami.
Correr en local: `pnpm --filter @reservaya/landing dev` (puerto 5174).

## Contribuir

1. Crea una rama desde `main` (`feat/mi-feature`).
2. Haz tus cambios; los tests y el linter corren en cada PR (`.github/workflows/test.yml`).
3. Antes de push: `pnpm -r build && pnpm -r lint && pnpm test` (y `pnpm e2e` si tocas UI).
4. Convenciones: commits en español o inglés conciso, errores de API con el formato
   `{ error: { code, message, details? } }`, contratos compartidos van en `packages/shared`.
5. Toda query nueva debe filtrar por `businessId` — añade un test de aislamiento si
   tocas un módulo de dominio (ver `docs/AUDIT.md`).

## Estructura de carpetas

```
reservaya/
├── apps/
│   ├── api/                 # @reservaya/api — Fastify + Prisma
│   │   ├── prisma/
│   │   │   ├── migrations/  # Migraciones SQL (init incluida)
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts      # Datos demo (pnpm prisma:seed)
│   │   ├── src/
│   │   │   ├── config/env.ts  # Validación de variables con Zod
│   │   │   ├── lib/         # prisma (singleton), jwt, errors, hash
│   │   │   ├── modules/auth/  # routes, service, schemas, tests
│   │   │   ├── plugins/     # auth.plugin (req.user vía JWT)
│   │   │   ├── types/       # augmentations de Fastify
│   │   │   ├── app.ts       # buildApp factory + error handler global
│   │   │   └── server.ts    # Bootstrap del servidor
│   │   ├── .env.example
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── web/                 # @reservaya/web — React + Vite + PWA
│       ├── public/
│       ├── src/
│       │   ├── App.tsx      # Placeholder mínimo
│       │   ├── main.tsx     # Montaje de React
│       │   ├── index.css    # Directivas de Tailwind
│       │   ├── test/        # Setup de Vitest + Testing Library
│       │   └── vite-env.d.ts
│       ├── index.html
│       ├── vite.config.ts   # Vite + PWA + Vitest
│       ├── tailwind.config.js
│       ├── postcss.config.js
│       ├── .env.example
│       ├── package.json
│       └── tsconfig.json
├── packages/
│   └── shared/              # @reservaya/shared — compartido API ↔ Web
│       ├── src/
│       │   ├── index.ts     # Barrel de exportación
│       │   ├── types/       # Tipos (vacío por ahora)
│       │   └── validators/  # Schemas Zod (vacío por ahora)
│       ├── package.json
│       └── tsconfig.json
├── docker/
│   ├── api.Dockerfile       # Multi-stage: builder pnpm → runner node:20-alpine
│   ├── web.Dockerfile       # Multi-stage: builder pnpm → runner nginx:alpine
│   └── Caddyfile            # Reverse proxy /api → api:3000, resto → web:80
├── .dockerignore
├── .editorconfig
├── .env.example             # Variables para docker compose
├── .eslintrc.json
├── .gitignore
├── .nvmrc
├── .prettierrc
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## Scripts disponibles

### Raíz

| Script | Descripción |
| --- | --- |
| `pnpm dev` | Desarrollo en paralelo de todos los workspaces |
| `pnpm build` | Build de todos los workspaces (orden topológico) |
| `pnpm test` | Tests de todos los workspaces (API + web) |
| `pnpm e2e` | Suite E2E con Playwright (arranca API + Postgres embebido + web solos) |
| `pnpm lint` | ESLint en todos los workspaces |
| `pnpm format` | Formatea con Prettier |

### `@reservaya/api`

| Script | Descripción |
| --- | --- |
| `dev` | `tsx watch` en `src/index.ts` |
| `build` | Compila TypeScript a `dist/` |
| `start` | Ejecuta `dist/index.js` |
| `test` / `test:watch` | Vitest (con cobertura vía `@vitest/coverage-v8`) |
| `prisma:generate` | Genera el cliente Prisma |
| `prisma:migrate` | Ejecuta migraciones en desarrollo |
| `prisma:seed` | Ejecuta el seed |
| `lint` | ESLint sobre `src/**/*.ts` |

### `@reservaya/web`

| Script | Descripción |
| --- | --- |
| `dev` | Vite dev server en `:5173` |
| `build` | Type-check (`tsc`) + `vite build` con PWA |
| `preview` | Sirve el build de producción |
| `test` | Vitest + jsdom + Testing Library |
| `lint` | ESLint sobre `src/**/*.{ts,tsx}` |

## Roadmap

1. **Fase 1 ✔** — Estructura del monorepo, tooling y Docker
2. **Fase 2 ✔** — Schema de Prisma, migración inicial y seed
3. **Fase 3 ✔** — Autenticación (JWT access/refresh), módulo auth y tests
4. **Fase 4 ✔** — Multi-tenancy, suscripciones mock y sincronización push/pull
5. **Fase 5 ✔** — Endpoints del dominio completo (employees, services, schedules, blocks, clients, appointments, availability, público de reservas, QR) con 114 tests
6. **Fase 6 ✔** — Base del frontend: router, auth (Zustand + persist), API wrapper con refresh, Dexie offline, cola de sync, PWA, tema claro/oscuro, componentes UI y layout
7. **Fase 7 ✔** — Backoffice completo: agenda (Día/Semana/Mes con drag&drop), empleados, servicios, clientes, horarios, bloqueos, reportes con CSV, sync offline con optimistic updates, endpoint `GET /reports/appointments.csv` (117 tests API + 38 web)
8. **Fase 8 ✔** — Reserva pública: `/r/:slug` (wizard 4 pasos con honeypot y códigos de 6 caracteres), consulta/reprogramación/cancelación por código, QR descargable con copiar/compartir, toggle público en Ajustes, generador `.ics`, 4 endpoints nuevos con rate limit (130 tests API + 52 web)
9. **Fase 9 ✔** — Auditoría completa (multi-tenancy, idempotencia, seguridad, concurrencia, UX, offline) + suite E2E Playwright: 163 tests API, 52 web y 7 E2E en verde; informe en `docs/AUDIT.md` e issues conocidos en `docs/KNOWN_ISSUES.md`
10. **Fase 10 ✔** — Cierre v1.0.0: deploy (docker-compose.prod + Caddy HTTPS + backups diarios), landing de venta, onboarding de 5 pasos con `onboardedAt`, docs completos (ARCHITECTURE, API, DEPLOY, checklist) y CHANGELOG (169 tests API + 52 web + 7 E2E)
