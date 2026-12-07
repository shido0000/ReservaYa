import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import { authHeader, createBusinessContext, tokenFor } from '../../test/helpers'

describe('Business onboarding + health', () => {
  let app: FastifyInstance
  let ctx: { businessId: string }
  let headers: Record<string, string>

  beforeAll(async () => {
    app = await buildApp()
    const full = await createBusinessContext()
    ctx = { businessId: full.businessId }
    headers = authHeader(tokenFor(app, full))
  })

  afterAll(async () => {
    await app.close()
  })

  it('GET /health incluye status, db, version y uptime', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.status).toBe('ok')
    expect(body.db).toBe('ok')
    expect(typeof body.version).toBe('string')
    expect(typeof body.uptime).toBe('number')
  })

  it('GET /health/ready responde 200 con base de datos conectada', async () => {
    const res = await app.inject({ method: 'GET', url: '/health/ready' })
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('ready')
  })

  it('PATCH /business/onboarded marca onboardedAt y es idempotente', async () => {
    const first = await app.inject({
      method: 'PATCH',
      url: '/api/v1/business/onboarded',
      headers,
    })
    expect(first.statusCode).toBe(200)
    const firstAt = first.json().onboardedAt
    expect(firstAt).toBeTruthy()

    const second = await app.inject({
      method: 'PATCH',
      url: '/api/v1/business/onboarded',
      headers,
    })
    expect(second.statusCode).toBe(200)
    // Idempotente: conserva el primer valor
    expect(second.json().onboardedAt).toBe(firstAt)

    const db = await prisma.business.findUnique({ where: { id: ctx.businessId } })
    expect(db?.onboardedAt?.toISOString()).toBe(firstAt)
  })

  it('GET /business/onboarded devuelve el estado actual', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/business/onboarded',
      headers,
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().onboardedAt).toBeTruthy()
  })

  it('PATCH /business/onboarded sin token \u2192 401', async () => {
    const res = await app.inject({ method: 'PATCH', url: '/api/v1/business/onboarded' })
    expect(res.statusCode).toBe(401)
  })

  it('PATCH /business/onboarded con rol STAFF \u2192 403', async () => {
    const full = await createBusinessContext()
    // Membership STAFF sobre el mismo negocio del OWNER
    const employeeUser = await prisma.user.create({
      data: { email: `emp-${Date.now()}@test.cu`, passwordHash: 'test-hash', name: 'Emp' },
    })
    await prisma.membership.create({
      data: { userId: employeeUser.id, businessId: full.businessId, role: 'STAFF' },
    })
    const employeeCtx = { userId: employeeUser.id, businessId: full.businessId, role: 'STAFF' as const }
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/business/onboarded',
      headers: authHeader(tokenFor(app, employeeCtx)),
    })
    expect(res.statusCode).toBe(403)
  })
})
