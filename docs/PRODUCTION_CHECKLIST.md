# Checklist de producción — ReservaYa v1.0.0

Marca cada ítem antes de abrir al público. Los ítems sin marcar tienen la
justificación y el plan correspondiente.

## Calidad

- [x] Todos los tests pasan: **169 API + 52 web + 7 E2E** (`pnpm test` y `pnpm e2e` verdes).
- [x] Auditoría multi-tenancy sin issues críticos (21 tests de aislamiento, ver `docs/AUDIT.md`).
- [x] Auditoría de seguridad: bcrypt ≥10, refresh hasheado, secretos ≥32 distintos, rate limits, Helmet CSP/HSTS, CORS, Zod, sin SQL raw ni secretos en código.
- [x] Concurrencia verificada: 10 citas simultáneas → 1 + 9×409; código de activación sin doble gasto.

## Infraestructura

- [ ] HTTPS configurado — *pendiente de ejecutar el primer deploy en el VPS (Caddy lo emite solo; ver `docs/DEPLOY.md` §3–4).*
- [ ] Backups automáticos verificados (restore probado) — *el cron `dbbackup` está configurado; probar `restore.sh` tras el primer deploy.*
- [x] Health checks implementados (`/health` con db/versión/uptime + `/health/ready` con verificación de DB).
- [x] Logs estructurados (pino JSON; rotación vía Docker `json-file` con límites).
- [x] Rate limits configurados (auth 5–10/min, públicos agresivos, sync limitado).
- [ ] Secrets rotados y fuera de código — *generar `JWT_*_SECRET` con `openssl rand -hex 32` en `.env.prod` del VPS en el primer deploy (zod los valida al arrancar).*
- [x] CI/CD documentado (`.github/workflows/test.yml` + `deploy.yml`).

## Producto

- [ ] Landing publicada — *código listo en `apps/landing` (build verde) y servicio `landing` en `docker-compose.prod.yml`; queda apuntar `reservaya.app` al VPS.*
- [ ] QR de demo funciona — *endpoint `/qr` probado por tests; verificar el PNG escaneando tras el deploy.*
- [ ] Onboarding funciona en cuenta nueva — *implementado y cubierto por E2E (registro → wizard → saltar); probar manualmente en producción con la primera cuenta real.*
- [ ] PWA instalable en Android e iOS — *manifest + service worker generados (vite-plugin-pwa); verificar instalación en físicos (iOS requiere "Añadir a inicio").*
- [ ] Modo offline probado en móvil real — *7 pruebas manuales documentadas en README; el E2E offline ya pasa; falta la prueba en físico.*
- [x] Base de datos con índices correctos (índices por `businessId`, `startAt`, `phone`, `slug` únicos definidos en el schema Prisma; verificado en migraciones).

## Dominio y contenido

- [ ] Dominio y DNS configurados — *A records de `reservaya.app`, `app.`, `api.` a la IP del VPS (`docs/DEPLOY.md` §2).*
- [ ] Monitoring básico (uptime) — *configurar UptimeRobot/BetterStack contra `https://api.reservaya.app/health` tras el deploy.*
- [x] Términos y privacidad publicados — *páginas incluidas en la landing (`/terminos`, `/privacidad`); editar teléfono de soporte de WhatsApp antes de lanzar.*
- [ ] Editar placeholders de la landing (número de WhatsApp, testimonios reales, `og-cover.png`).

## Cómo marcar los pendientes

1. Aprovisionar VPS + DNS → `docs/DEPLOY.md` §1–2.
2. Primer deploy → §4; con ello se marcan HTTPS, secrets y QR.
3. Probar restore → §5; marcar backups verificados.
4. Pruebas en físicos (PWA/offline/QR) + configurar uptime monitor.
5. Reemplazar placeholders de la landing.
