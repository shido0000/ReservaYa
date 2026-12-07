import { execSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { createRequire } from 'node:module'

export const E2E_DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5434/reservaya_e2e'

const rootDir = path.resolve(process.cwd())
const apiDir = path.join(rootDir, 'apps', 'api')
const dataDir = path.join(apiDir, '.pgdata-e2e')

// embedded-postgres es devDependency de apps/api; resolvemos desde ahí
const apiRequire = createRequire(path.join(apiDir, 'package.json'))
const embeddedModule = apiRequire('embedded-postgres') as
  | (new (options: Record<string, unknown>) => EmbeddedPg)
  | { default: new (options: Record<string, unknown>) => EmbeddedPg }
const EmbeddedPostgres =
  typeof embeddedModule === 'function' ? embeddedModule : embeddedModule.default

type EmbeddedPg = {
  initialise: () => Promise<void>
  start: () => Promise<void>
  createDatabase: (name: string) => Promise<void>
  stop: () => Promise<void>
}

/** ¿Hay algo escuchando en el puerto? */
function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

/** Elimina lock files de unix socket si el puerto quedó libre (postmortem previo). */
async function cleanStaleSocketLocks(port: number) {
  if (await portInUse(port)) return
  for (const file of [`/tmp/.s.PGSQL.${port}.lock`, `/tmp/.s.PGSQL.${port}`]) {
    try {
      fs.rmSync(file, { force: true })
    } catch {
      /* ignore */
    }
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  fs.rmSync(dataDir, { recursive: true, force: true })
  await cleanStaleSocketLocks(5434)

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 5434,
    persistent: false,
  })

  await pg.initialise()
  await pg.start()
  await pg.createDatabase('reservaya_e2e')

  const env = { ...process.env, DATABASE_URL: E2E_DATABASE_URL }
  execSync('pnpm exec prisma migrate deploy', { cwd: apiDir, env, stdio: 'inherit' })
  execSync('pnpm exec prisma db seed', { cwd: apiDir, env, stdio: 'inherit' })

  return async () => {
    await pg.stop()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
}
