# Issues conocidos — ReservaYa (fase 9)

Ningún test queda en rojo. Esta lista documenta limitaciones conocidas con su
severidad y plan, más los bugs detectados y corregidos durante la auditoría.

## Bugs encontrados y corregidos

| # | Severidad | Descripción | Corrección |
| --- | --- | --- | --- |
| BUG-07 | Alta | `POST /auth/register` devolvía `business` (singular) pero el frontend espera el contrato de login `businesses[]` → "No se pudo crear la cuenta" con cuenta creada | `auth.service.ts` devuelve `businesses: [...]`; tests actualizados |
| BUG-08 | Grave | `useAppointments` pedía `pageSize: 500` pero la API limita a 100 → la agenda nunca cargaba las citas online | `pageSize: 100` en el hook |
| BUG-09 | Grave | `bookSchema` exigía `employeeId` pero el wizard público permite "Cualquiera disponible" → 400 "Datos inválidos" | `employeeId` opcional; `book()` resuelve un empleado activo dentro de la tx SERIALIZABLE probando candidatos (SLOT_OCCUPIED/OUTSIDE_SCHEDULE/BLOCKED_TIME → siguiente) |
| BUG-10 | Grave | Tipos de respuesta incorrectos en hooks (`POST /clients` → `{client, created}`, `POST /employees` → `{items}`) rompían el write-through offline | Hooks alineados al contrato real (respuesta directa del objeto) |
| BUG-11 | Grave | El **pull incremental borraba todo el caché Dexie**: `replaceBusinessRecords` hacía delete-all + bulkPut, y los pulls incrementales suelen traer cambios vacíos | Flag `{ full }`: solo el pull completo (sin `since`) borra y reinserta; el incremental solo aplica cambios |
| BUG-12 | Crítico (offline) | TanStack Query pausa las mutaciones cuando `navigator.onLine === false` (`networkMode: 'online'` por defecto) → `mutateAsync` nunca resolvía y `runOrQueue` no encolaba | `defaultOptions.mutations.networkMode = 'always'` en `queryClient.ts` |
| (extra) | Medio | Entidades creadas online nunca llegaban a Dexie → lecturas offline mostraban nombres genéricos | Write-through `upsertLocalRecord` tras create/update en clientes, empleados y servicios |
| (extra) | Medio | Agenda offline no mostraba la cita recién creada cuando `navigator.onLine` no refleja la red real (p. ej. emulación de tests) | `useAppointments` mezcla siempre las citas locales pendientes (`local-*`) deduplicando por `clientMutationId` |

## Infraestructura de E2E (entorno sandbox, sin sudo)

| Issue | Severidad | Estado / plan |
| --- | --- | --- |
| Chromium sin librerías de sistema (Debian 13 sin sudo, sin fuentes) | Baja (solo CI local) | Resuelto: `playwright.config.ts` inyecta `LD_LIBRARY_PATH` y `FONTCONFIG_FILE` desde `~/.chrome-libs` (63 .deb extraídos con `dpkg-deb -x`). En entornos normales basta `npx playwright install --with-deps chromium`. Plan: documentar bootstrap en README |
| Postgres embebido deja socket lock huérfano (`/tmp/.s.PGSQL.5434.lock`) tras ejecuciones abortadas | Baja | `globalSetup` limpia locks obsoletos si el puerto está libre |
| Poll del webServer contra `/public/:slug` agotaba su rate limit (30/min) → timeout 180s | Baja | Endpoint `GET /health` sin rate limit como health-check de Playwright |

## Limitaciones conocidas (abiertas)

| # | Severidad | Issue | Justificación y plan |
| --- | --- | --- | --- |
| KI-01 | Baja | `navigator.onLine` puede quedarse en `true` tras `context.setOffline(true)` en algunas ejecuciones (flakiness de la emulación de Chromium) | Mitigado: la agenda ya no depende de `navigator.onLine` para mostrar las citas locales pendientes. Plan: probar `route abort` a nivel de red en vez de emulación |
| KI-02 | Baja | El pull incremental no comunica **borrados** del servidor (no hay tumbstones en `/sync/pull`) | Un registro borrado en otro dispositivo puede persistir en caché hasta el próximo pull completo (login/arranque). Plan fase futura: añadir `deletedIds` al payload de changes |
| KI-03 | Baja | `clientMutationId` de la cola se genera en `queueMutation` y el payload puede llevar otro → potencial duplicado si algo envía el id de cola como `clientMutationId` | Hoy `flush()` envía el `payload` como body (el id del payload gana) y los tests de idempotencia lo cubren. Plan: unificar pasando `payload.clientMutationId` como id de cola en `runOrQueue` |
| KI-04 | Info | Verificación visual manual (responsive 375/768/1440, contraste real, impresión del QR) requiere entorno gráfico | Cubierto por: tests unitarios de componentes + E2E; checklist manual en README |
