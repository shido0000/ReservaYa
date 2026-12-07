import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'

export const TEST_DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5433/reservaya_test'

const dataDir = path.join(process.cwd(), '.pgdata')

export default async function globalSetup(): Promise<() => Promise<void>> {
  fs.rmSync(dataDir, { recursive: true, force: true })

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port: 5433,
    persistent: false,
  })

  await pg.initialise()
  await pg.start()
  await pg.createDatabase('reservaya_test')

  execSync('pnpm exec prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    cwd: process.cwd(),
    stdio: 'inherit',
  })

  return async () => {
    await pg.stop()
  }
}
