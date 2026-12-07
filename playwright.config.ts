import { defineConfig } from '@playwright/test'
import os from 'node:os'
import path from 'node:path'

/**
 * E2E con Playwright. Corre contra servidores reales:
 * - API: `node apps/api/dist/server.js` sobre Postgres embebido (puerto 5434),
 *   con migraciones + seed (owner@demo.cu / Demo123!, barberia-demo).
 * - Web: `vite dev` en 5173 con VITE_API_URL apuntando a la API.
 *
 * Alternativa Docker: `docker compose up` y exportar E2E_EXTERNAL=1 para
 * reutilizar servidores ya levantados (reuseExistingServer).
 */

// En el sandbox no hay sudo para `playwright install-deps`: las librerías de
// sistema de Chromium se extraen manualmente a ~/.chrome-libs (ver README,
// sección E2E). Si el directorio existe, lo inyectamos en el entorno del
// navegador; en una máquina normal con deps instaladas no tiene efecto.
const chromeLibs = path.join(os.homedir(), '.chrome-libs')
const libDir = path.join(chromeLibs, 'usr/lib/x86_64-linux-gnu')
const lib64Dir = path.join(chromeLibs, 'lib/x86_64-linux-gnu')
const browserEnv = {
  ...process.env,
  LD_LIBRARY_PATH: [libDir, lib64Dir, process.env.LD_LIBRARY_PATH]
    .filter(Boolean)
    .join(':'),
  FONTCONFIG_FILE: path.join(chromeLibs, 'fonts.conf'),
}
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    locale: 'es-CU',
    launchOptions: { env: browserEnv },
  },
  webServer: process.env.E2E_EXTERNAL
    ? []
    : [
        {
          command:
            'pnpm --filter @reservaya/api build && node apps/api/dist/server.js',
          // /health no tiene rate limit: el poll del webServer nunca debe
          // agotar el límite de /public/* (30/min)
          url: 'http://localhost:3000/health',
          reuseExistingServer: false,
          timeout: 180_000,
          env: {
            NODE_ENV: 'development',
            PORT: '3000',
            DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5434/reservaya_e2e',
            JWT_ACCESS_SECRET: 'e2e-access-secret-0123456789abcdef0123456789abcdef',
            JWT_REFRESH_SECRET: 'e2e-refresh-secret-0123456789abcdef0123456789abcdef',
            JWT_ACCESS_EXPIRES: '15m',
            JWT_REFRESH_EXPIRES: '30d',
            CORS_ORIGIN: 'http://localhost:5173',
            PUBLIC_WEB_URL: 'http://localhost:5173',
            LOG_LEVEL: 'warn',
          },
        },
        {
          command: 'pnpm --filter @reservaya/web dev -- --port 5173 --strictPort',
          url: 'http://localhost:5173',
          reuseExistingServer: false,
          timeout: 180_000,
          env: { VITE_API_URL: 'http://localhost:3000' },
        },
      ],
})
