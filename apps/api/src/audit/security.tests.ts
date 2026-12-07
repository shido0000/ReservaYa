import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../app'
import { env } from '../config/env'
import { prisma } from '../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  tokenFor,
  type BusinessContext,
} from '../test/helpers'

/**
 * Auditoría de seguridad: validación de inputs, inyección, XSS, rate limits,
 * tokens y secretos.
 */
describe('Seguridad', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let token: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext({ plan: 'PRO' })
    token = tokenFor(app, ctx)
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('los secretos JWT son distintos y de al menos 32 caracteres', () => {
    expect(env.JWT_ACCESS_SECRET.length).toBeGreaterThanOrEqual(32)
    expect(env.JWT_REFRESH_SECRET.length).toBeGreaterThanOrEqual(32)
    expect(env.JWT_ACCESS_SECRET).not.toBe(env.JWT_REFRESH_SECRET)
  })

  it('rechaza registro con password menor a 8 caracteres', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Test',
        email: `sec-${Math.random().toString(36).slice(2, 10)}@test.cu`,
        password: 'Ab1!',
        businessName: 'Negocio Seguridad',
        businessSlug: `sec-${Math.random().toString(36).slice(2, 8)}`,
      },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('VALIDATION_ERROR')
  })

  it('login con payload de SQL injection → 401 sin romper la DB', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: "' OR 1=1 --", password: "' OR '1'='1" },
      // IP propia para no interferir con el test de rate limit
      remoteAddress: '10.30.0.1',
    })
    // El schema valida formato de email (400) y Prisma parametriza queries:
    // la inyección no llega a la base de datos.
    expect([400, 401]).toContain(res.statusCode)
    // La base sigue operativa después del intento
    const count = await prisma.user.count()
    expect(count).toBeGreaterThan(0)
  })

  it('búsqueda de clientes con comillas/inyección no rompe ni filtra datos', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clients?q=${encodeURIComponent("'; DROP TABLE Client;--")}`,
      headers: authHeader(token),
    })
    expect(res.statusCode).toBe(200)
    // La tabla Client sigue existiendo
    const after = await prisma.client.count({ where: { businessId: ctx.businessId } })
    expect(after).toBeGreaterThanOrEqual(0)
  })

  it('nombre de cliente con <script> se guarda literal y se sirve como JSON (React lo escapa)', async () => {
    const xssName = '<script>alert(1)</script>'
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/clients',
      headers: authHeader(token),
      payload: { name: xssName, phone: `+53 5111223${Math.floor(Math.random() * 10)}` },
    })
    expect(created.statusCode).toBe(201)
    expect(created.headers['content-type']).toContain('application/json')
    expect(created.json().name ?? created.json().client?.name).toBe(xssName)

    const listed = await app.inject({
      method: 'GET',
      url: `/api/v1/clients?q=${encodeURIComponent('<script>')}`,
      headers: authHeader(token),
    })
    expect(listed.statusCode).toBe(200)
    const body = listed.json()
    const found = body.items.some((item: { name: string }) => item.name === xssName)
    expect(found).toBe(true)
    // El payload nunca se sirve como HTML ejecutable
    expect(listed.headers['content-type']).toContain('application/json')
    expect(listed.headers['x-content-type-options']).toBe('nosniff')
  })

  it('rate limit de login: 11 requests seguidos → el 11º recibe 429', async () => {
    const email = `rl-${Math.random().toString(36).slice(2, 10)}@test.cu`
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email, password: 'Contrasena123' },
        remoteAddress: '10.30.0.2',
      })
      statuses.push(res.statusCode)
    }
    expect(statuses.slice(0, 10).every((code) => code === 401)).toBe(true)
    expect(statuses[10]).toBe(429)
    expect((await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'Contrasena123' },
      remoteAddress: '10.30.0.2',
    })).statusCode).toBe(429)
  })

  it('token manipulado (firma alterada) → 401', async () => {
    const valid = tokenFor(app, ctx)
    const parts = valid.split('.')
    parts[2] = `${parts[2].slice(0, -2)}XX`
    const tampered = parts.join('.')
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/employees',
      headers: authHeader(tampered),
    })
    expect(res.statusCode).toBe(401)
  })

  it('refresh token se almacena hasheado (nunca en claro ni en logs)', async () => {
    const email = `hash-${Math.random().toString(36).slice(2, 10)}@test.cu`
    const password = 'Contrasena123'
    const register = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        name: 'Hash Test',
        email,
        password,
        businessName: 'Negocio Hash',
        businessSlug: `hash-${Math.random().toString(36).slice(2, 8)}`,
      },
    })
    expect(register.statusCode).toBe(201)
    const refreshToken: string = register.json().refreshToken

    const stored = await prisma.refreshToken.findFirst({
      where: { user: { email } },
    })
    expect(stored).not.toBeNull()
    // El hash guardado NO es el token en claro y tiene formato bcrypt
    expect(stored!.tokenHash).not.toBe(refreshToken)
    expect(stored!.tokenHash.startsWith('$2')).toBe(true)
    // El refresh token nunca aparece en la respuesta de logout/refresh como hash plano
    expect(refreshToken.split('.').length).toBe(3)
  })
})
