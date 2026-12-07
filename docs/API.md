# API — ReservaYa v1.0.0

Base URL: `https://api.reservaya.app/api/v1`

- Formato de error: `{ "error": { "code": "...", "message": "...", "details"?: {...} } }`
- Autenticación: `Authorization: Bearer <accessToken>` (JWT HS256, 15 min)
- Todos los endpoints autenticados aíslan por `businessId` (del JWT)
- Los listados pagan: `?page=1&pageSize=20` (máx. 100) → `{ items, total, page, pageSize }`
- Búsqueda: `?q=`; validación de entrada con Zod en todos los endpoints

## Health (sin auth)

| Método | Path | Descripción |
| --- | --- | --- |
| GET | `/health` | Liveness → `{ status, db, version, uptime, timestamp }` |
| GET | `/health/ready` | Readiness → 200 `{status:"ready"}` o 503 si la DB no responde |

## Auth — `/auth`

| Método | Path | Auth | Body / Query | Response | Errores |
| --- | --- | --- | --- | --- | --- |
| POST | `/auth/register` | — (5/min) | `{ name, email, password, businessName, slug }` | `{ user, businesses[], accessToken, refreshToken }` | VALIDATION_ERROR, CONFLICT (email/slug) |
| POST | `/auth/login` | — (10/min) | `{ email, password }` | igual que register | UNAUTHORIZED |
| POST | `/auth/refresh` | — | `{ refreshToken }` (cookie o body) | `{ accessToken, refreshToken }` (rotación con detección de reuso) | TOKEN_EXPIRED, TOKEN_INVALID |
| POST | `/auth/logout` | — | `{ refreshToken }` | 204 | — |
| GET | `/auth/me` | Bearer | — | `{ user, businesses[] (con plan, role, onboardedAt) }` | UNAUTHORIZED |
| POST | `/auth/switch-business` | Bearer | `{ businessId }` | `{ accessToken, refreshToken, business }` | FORBIDDEN |

Ejemplos:

```bash
# Registro
curl -X POST https://api.reservaya.app/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Yunior","email":"yunior@barberia.cu","password":"Clave12345","businessName":"Barbería El Corte","slug":"el-corte"}'

# Login
curl -X POST https://api.reservaya.app/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"owner@demo.cu","password":"Demo123!"}'
```

## Empleados — `/employees` (roles OWNER/ADMIN para escribir; STAFF lee)

| Método | Path | Body | Notas |
| --- | --- | --- | --- |
| GET | `/employees` | — `?q=`,`?isActive=` | lista paginada |
| GET | `/employees/:id` | — | 404 si es de otro negocio |
| POST | `/employees` | `{ name, color, isActive }` | respeta límite del plan (FREE: 1) |
| PATCH | `/employees/:id` | parcial | con citas futuras → soft-delete (DELETE) |
| DELETE | `/employees/:id` | — | sin citas → delete; con citas → desactiva |

## Servicios — `/services` (mismo patrón; FREE: 3)

Body: `{ name, durationMin (5–480), priceCUP, priceUSD, isActive }`

## Horarios — `/schedules`

| Método | Path | Body |
| --- | --- | --- |
| GET | `/schedules?employeeId=` | — (sin `employeeId` = nivel negocio) |
| POST | `/schedules` | `{ employeeId?, dayOfWeek (0–6), openTime "HH:mm", closeTime, isActive }` |
| PATCH | `/schedules/:id` | parcial |
| DELETE | `/schedules/:id` | — |

## Bloqueos — `/blocks`

| Método | Path | Body |
| --- | --- | --- |
| GET | `/blocks?from&to&employeeId=` | — |
| POST | `/blocks` | `{ employeeId?, startAt, endAt, reason }` |
| PATCH | `/blocks/:id` | parcial |
| DELETE | `/blocks/:id` | — |

## Clientes — `/clients`

| Método | Path | Body / Query | Response | Errores |
| --- | --- | --- | --- | --- |
| GET | `/clients` | `?q=`, `?tag=`, paginación | `Paginated<Client>` | — |
| GET | `/clients/:id` | — | `{ client, lastAppointments, stats }` | NOT_FOUND |
| POST | `/clients` | `{ name, phone (+53 5xxxxxxx), email?, notes?, tags? }` | 201 Client (upsert por teléfono → 200) | VALIDATION_ERROR |
| PATCH | `/clients/:id` | parcial | Client | — |
| DELETE | `/clients/:id` | — | 204 | CONFLICT si tiene citas futuras activas |

## Citas — `/appointments`

| Método | Path | Body / Query | Reglas | Errores |
| --- | --- | --- | --- | --- |
| GET | `/appointments` | `from`, `to` (ISO, requeridos), `employeeId?`, `clientId?`, `status?` | — | VALIDATION_ERROR |
| GET | `/appointments/:id` | — | — | NOT_FOUND |
| POST | `/appointments` | `{ clientId \| client{name,phone}, employeeId?, serviceId, startAt, durationMin?, notes?, clientMutationId }` | tx SERIALIZABLE; slot libre según horario/bloqueos; idempotente por `clientMutationId` | SLOT_OCCUPIED (409), OUTSIDE_SCHEDULE, BLOCKED_TIME, PLAN_LIMIT_REACHED |
| PATCH | `/appointments/:id/status` | `{ status, notes? }` | mapa de transiciones: PENDING→CONFIRMED/CANCELLED, CONFIRMED→ATTENDED/NO_SHOW/CANCELLED, CONFLICTED→CONFIRMED/CANCELLED | CONFLICT (transición inválida) |
| POST | `/appointments/:id/reschedule` | `{ startAt, employeeId?, durationMin? }` | valida slot | SLOT_OCCUPIED… |
| POST | `/appointments/:id/payment` | `{ amountCUP, method: CASH\|TRANSFER }` | solo ATTENDED | CONFLICT |
| DELETE | `/appointments/:id` | — | solo PENDING | CONFLICT |

## Disponibilidad — `/availability`

`GET /availability?date=YYYY-MM-DD&serviceId=...&employeeId=...` →
`{ date, employeeId, serviceId, slots: [{ startAt, available }] }` (pasos de 15 min, UTC).

## Sync — `/sync` (para el cliente offline)

| Método | Path | Body / Query | Notas |
| --- | --- | --- | --- |
| POST | `/sync/push` | `{ mutations: [{ entity, operation, payload, clientMutationId }] }` | idempotente por `clientMutationId`; LWW por `updatedAt`; conflictos → AuditLog `SYNC_CONFLICT` |
| GET | `/sync/pull?since=` | — | sin `since` = pull completo; filtrado por businessId |

## Suscripciones — `/subscriptions`

| Método | Path | Descripción |
| --- | --- | --- |
| GET | `/subscriptions/me` | `{ plan, planExpiresAt, limits, usage }` (null = ilimitado) |
| POST | `/subscriptions/activate` | `{ code }` — claim atómico; códigos `PRO-XXXX-2026` / `ENTERPRISE-...` |

## Negocio — `/business`

| Método | Path | Auth | Descripción |
| --- | --- | --- | --- |
| PATCH | `/business/onboarded` | Bearer, OWNER/ADMIN | marca onboarding completado (idempotente) → `{ onboardedAt }` |
| GET | `/business/onboarded` | Bearer | estado → `{ onboardedAt: string \| null }` |

## Público (sin auth, rate limit agresivo por IP) — `/public`

| Método | Path | Descripción |
| --- | --- | --- |
| GET | `/public/:slug` | datos públicos del negocio (servicios/empleados activos; sin teléfonos de clientes ni notas) |
| GET | `/public/:slug/availability?date&serviceId&employeeId?` | slots disponibles |
| POST | `/public/:slug/book` | `{ serviceId, employeeId?, startAt, name, phone, website? (honeypot) }` → crea cita con código de 6 chars |
| GET | `/public/:slug/appointment/:code` | consulta por código (datos mínimos) |
| POST | `/public/:slug/appointment/:code/reschedule` | `{ startAt, employeeId? }` — solo PENDING/CONFIRMED y futura |
| POST | `/public/:slug/appointment/:code/cancel` | — idem |

## Otros

| Método | Path | Auth | Descripción |
| --- | --- | --- | --- |
| GET | `/qr?slug=` | Bearer | PNG del QR de la página pública (verifica membership) |
| GET | `/reports/appointments.csv?from&to&employeeId?` | Bearer | CSV (headers: fecha, hora, cliente, teléfono, empleado, servicio, duración, estado, precio) |
| GET | `/public-token` | Bearer | token público del negocio |
| PATCH | `/public-token` | Bearer, OWNER/ADMIN | `{ isActive }` — activa/desactiva la reserva pública |

## Códigos de error

| Code | HTTP | Cuándo |
| --- | --- | --- |
| VALIDATION_ERROR | 400 | Zod rechaza la entrada |
| OUTSIDE_SCHEDULE | 400 | el slot está fuera del horario |
| BLOCKED_TIME | 400 | el slot está bloqueado |
| UNAUTHORIZED | 401 | sin token |
| TOKEN_EXPIRED / TOKEN_INVALID | 401 | access/refresh inválido o reusado |
| FORBIDDEN | 403 | rol insuficiente / sin membresía |
| PLAN_LIMIT_REACHED | 403 | límite del plan (empleados, servicios, citas, clientes) |
| NOT_FOUND | 404 | recurso inexistente o de otro negocio |
| CONFLICT | 409 | transición inválida, teléfono duplicado, delete con dependencias |
| SLOT_OCCUPIED | 409 | slot tomado (transacción SERIALIZABLE) |
| RATE_LIMITED | 429 | excede el límite por IP |
| INTERNAL | 500 | error no controlado |
| NOT_READY | 503 | `/health/ready` con DB caída |
