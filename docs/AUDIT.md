# Informe de auditoría completa — ReservaYa (fase 9)

Alcance: auditoría de seguridad, multi-tenancy, idempotencia/sync, concurrencia,
UX y offline; más la suite E2E con Playwright. **No se añadió ninguna feature nueva.**

Estado final: **163/163 tests API · 52/52 tests web · 7/7 tests E2E** — todo verde.

---

## 1. Multi-tenancy (CRÍTICA)

Se revisó cada `*.service.ts` de `apps/api/src/modules/*` verificando:

1. Toda query filtra por `businessId` (directo o vía relación del JWT).
2. Ningún `findMany()` sin `where businessId`.
3. Ningún `findUnique({ where: { id } })` sin verificar el `businessId` después.
4. Ningún ID cross-business aceptado como input sin validación (los `employeeId`,
   `clientId`, `serviceId` recibidos se resuelven con `findFirst({ where: { id, businessId } })`
   → 404 si no pertenecen al negocio).
5. Los endpoints públicos (`/public/:slug`, `/public/:slug/appointment/:code`) solo
   exponen: nombre del negocio, servicios activos, empleados activos, disponibilidad
   y los datos mínimos de la cita propia (sin notas internas de clientes ni teléfonos
   de terceros; el teléfono se enmascara en listados públicos).

### Resultados por módulo

| Módulo | Filtro businessId | Riesgo antes | Acción |
| --- | --- | --- | --- |
| auth | n/a (no toca dominio) | — | Ninguna |
| subscriptions | Sí (`userId` del JWT) | Bajo | Ninguna |
| sync | Sí (`businessId` del JWT) | Bajo | Ninguna |
| employees | Sí en todas las queries | Bajo | Ninguna |
| services | Sí | Bajo | Ninguna |
| schedules | Sí (valida `employeeId` del negocio) | Bajo | Ninguna |
| blocks | Sí (valida `employeeId` del negocio) | Bajo | Ninguna |
| clients | Sí | Bajo | Ninguna |
| appointments | Sí + transacciones SERIALIZABLE | Bajo | Ninguna |
| availability | Sí (service/employee resueltos por negocio) | Bajo | Ninguna |
| public | Sí (resuelve `slug` → `businessId`) | Medio | `employeeId` ya no es obligatorio en `bookSchema` (ver BUG-09); `book()` resuelve "cualquiera disponible" dentro de la transacción |
| qr | Verifica membership del slug pedido | Bajo | Ninguna |
| reports | Sí (`businessId` del JWT) | Bajo | Ninguna |
| public-token | Sí (token del negocio del JWT) | Bajo | Ninguna |

### Tests de aislamiento añadidos (`apps/api/src/audit/isolation.tests.ts` — 21 tests)

Intentos de acceso cross-business con token del negocio A contra datos del negocio B,
esperando 404/403: GET/PATCH/DELETE employees, services, clients, appointments,
status, reschedule, blocks, schedules, QR con slug ajeno (403), availability con
serviceId ajeno, POST /blocks y /appointments con IDs ajenos, listado de citas sin
fugas, `/public-token` aislado, y `/public/:slug` exponiendo solo datos públicos.

**Correcciones aplicadas en esta fase:** ninguna necesaria a nivel de queries — el
aislamiento ya era correcto; se blindó con tests de regresión.

---

## 2. Idempotencia y sync

Verificado (`apps/api/src/audit/sync-idempotency.tests.ts` — 5 tests):

- `POST /appointments` es idempotente por `clientMutationId` → repite devuelve la cita existente.
- `POST /sync/push` no aplica dos veces la misma mutación: 3 envíos → 1 registro + 2 replays `already_applied`.
- `GET /sync/pull` filtra por `businessId` del token (no devuelve nada ajeno).
- Conflictos LWW (`stale_update`) quedan en `AuditLog` con código `SYNC_CONFLICT`.
- Push con IDs de otro negocio → conflicto sin filtrar datos.

---

## 3. Seguridad

Verificado (`apps/api/src/audit/security.tests.ts` — 9 tests) e inspección de código:

| Control | Estado |
| --- | --- |
| bcrypt cost ≥ 10 para passwords | ✅ cost 10 |
| Refresh tokens nunca en claro: bcrypt del **signature** (tokenKey) | ✅ + test verifica hash |
| JWT_ACCESS_SECRET ≠ JWT_REFRESH_SECRET, ambos ≥ 32 chars | ✅ validado con zod en `config/env.ts` + test |
| Rate limits: register 5/min, login 10/min, públicos agresivos, sync limitado | ✅ + test 11 peticiones → 429 |
| Helmet con CSP y HSTS | ✅ `app.ts` |
| CORS restringido a `CORS_ORIGIN` | ✅ |
| Zod en todos los endpoints (body, query, params) | ✅ |
| Sin secretos en código | ✅ (solo `.env`, no versionado) |
| Sin SQL raw | ✅ (Prisma con queries parametrizadas) |
| Sin `console.log` en producción | ✅ (0 ocurrencias en `src/` no-test) |
| Errores con formato `{ error: { code, message, details? } }` | ✅ |

Tests: password < 8 rechazado · SQL injection en login y `?q=` no rompe ni filtra ·
XSS (`<script>` en nombre) se guarda literal y React lo escapa al renderizar ·
token manipulado (firma alterada) → 401 · rate limit login → 429.

---

## 4. Concurrencia

`apps/api/src/audit/concurrency.tests.ts` (3 tests):

- **10 citas simultáneas al mismo slot** → exactamente 1 creada, 9 con 409 `SLOT_OCCUPIED`
  (transacciones SERIALIZABLE + reintentos acotados).
- **10 reservas públicas simultáneas** → 1 creada, 9 `SLOT_OCCUPIED`.
- **Activación del mismo código 2 veces en paralelo** → solo 1 funciona
  (claim atómico con `updateMany({ usedAt: null })`).

---

## 5. Tests E2E (Playwright — 7 tests, todos verdes)

| Spec | Cobre |
| --- | --- |
| `e2e/register-login.spec.ts` (2) | Registro → dashboard → logout → login → dashboard |
| `e2e/create-appointment.spec.ts` (1) | Login → empleado → servicio → cliente → cita → confirmar → atender |
| `e2e/public-booking.spec.ts` (2) | `/r/barberia-demo` → reserva completa → código → consultar cita |
| `e2e/offline-sync.spec.ts` (1) | Crear cita offline → encolada → reconectar → visible sin duplicar |
| `e2e/multi-tenancy.spec.ts` (1) | 2 negocios vía API → bloqueo cross-business verificado por UI/API |

Infraestructura: `playwright.config.ts` arranca API compilada (puerto 3000, health
`/health` sin rate limit para el poll) + Postgres embebido (5434, seed automático en
`globalSetup`) + Vite dev (5173). Ver sección "Tests E2E" del README para requisitos
de navegadores en entornos sin privilegios.

---

## 6. UX

- **Loading**: skeletons en tablas, agenda, fichas y dashboard; `placeholderData` para
  evitar parpadeos en paginación.
- **Error**: mensajes concretos en modales (SLOT_OCCUPIED → refresca slots;
  OUTSIDE_SCHEDULE/BLOCKED_TIME → texto propio; rate limit → "espera un momento").
- **Empty states** con acción ("Nuevo empleado", "Nueva cita", etc.).
- **Responsive**: layout mobile-first; agenda semana/mes colapsan; sidebar colapsable.
- **A11y**: labels en todos los inputs (`getByLabel` funciona en todos los E2E),
  roles aria en modales, focus visible, contraste AA en badges.
- **Botones ≥ 44px** en móvil (clases `min-h-11`).

Correcciones UX de esta fase: mensajes de error del wizard público distinguen
slot ocupado vs. rate limit; la agenda muestra siempre las citas locales pendientes
aunque `navigator.onLine` no refleje la red real.

---

## 7. Offline

- La app arranca sin red tras la primera carga (PWA + caché Dexie del pull).
- Mutaciones offline → `syncQueue` (Dexie) con `clientMutationId`; write-through
  inmediato en la tabla local correspondiente (empleados/servicios/clientes/citas).
- Al reconectar: `flush()` → `/sync/push` idempotente → `pull()` incremental
  (**el pull incremental nunca borra el caché**; solo el pull completo reemplaza).
- Conflictos visibles vía `ConflictsPanel` (banner CONFLICTED).
- Indicador claro: "Offline · N pendientes" / "N pendientes".

**Bugs offline corregidos en esta fase:** BUG-10, BUG-11 y BUG-12 (ver abajo).

### Tests manuales documentados

Ver "Pruebas manuales de offline" en el README (7 escenarios paso a paso).
