import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createActivationCode,
  createBusinessContext,
  createEmployee,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/subscriptions'

describe('Subscriptions', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let token: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    token = tokenFor(app, ctx)
  })

  afterAll(async () => {
    await app.close()
  })

  it('GET /me devuelve plan FREE con límites y usage en cero', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/me`,
      headers: authHeader(token),
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.plan).toBe('FREE')
    expect(body.limits).toEqual({
      employees: 1,
      services: 3,
      appointmentsPerMonth: 30,
      clients: 30,
    })
    expect(body.usage).toEqual({
      employees: 0,
      services: 0,
      appointmentsThisMonth: 0,
      clients: 0,
    })
  })

  it('GET /me refleja el usage real de registros', async () => {
    await createEmployee(ctx.businessId)

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/me`,
      headers: authHeader(token),
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().usage.employees).toBe(1)
  })

  it('POST /activate con código válido crea Subscription, actualiza plan y audita', async () => {
    const code = await createActivationCode('PRO', 30)

    const response = await app.inject({
      method: 'POST',
      url: `${PREFIX}/activate`,
      headers: authHeader(token),
      payload: { code: code.code },
    })

    expect(response.statusCode).toBe(201)
    const body = response.json()
    expect(body.plan).toBe('PRO')
    expect(new Date(body.planExpiresAt).getTime()).toBeGreaterThan(Date.now())

    const business = await prisma.business.findUnique({ where: { id: ctx.businessId } })
    expect(business?.plan).toBe('PRO')
    expect(business?.planExpiresAt).not.toBeNull()

    const subscription = await prisma.subscription.findFirst({
      where: { businessId: ctx.businessId },
    })
    expect(subscription?.plan).toBe('PRO')
    expect(subscription?.activationCodeId).toBe(code.id)

    const audit = await prisma.auditLog.findFirst({
      where: { businessId: ctx.businessId, action: 'ACTIVATE_PLAN' },
    })
    expect(audit).not.toBeNull()
  })

  it('POST /activate tras activar muestra los límites del plan PRO', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/me`,
      headers: authHeader(token),
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.plan).toBe('PRO')
    expect(body.limits.employees).toBe(20)
    expect(body.limits.appointmentsPerMonth).toBe(10000)
  })

  it('POST /activate con código ya usado → 409', async () => {
    const code = await createActivationCode('PRO', 30)
    await prisma.activationCode.update({
      where: { id: code.id },
      data: { usedAt: new Date() },
    })

    const response = await app.inject({
      method: 'POST',
      url: `${PREFIX}/activate`,
      headers: authHeader(token),
      payload: { code: code.code },
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('CONFLICT')
  })

  it('POST /activate con código inexistente → 404', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `${PREFIX}/activate`,
      headers: authHeader(token),
      payload: { code: 'PRO-NOPE-0000' },
    })

    expect(response.statusCode).toBe(404)
    expect(response.json().error.code).toBe('NOT_FOUND')
  })

  it('POST /activate con STAFF → 403', async () => {
    const staffCtx = await createBusinessContext({ role: 'STAFF' })
    const staffToken = tokenFor(app, staffCtx)
    const code = await createActivationCode('PRO', 30)

    const response = await app.inject({
      method: 'POST',
      url: `${PREFIX}/activate`,
      headers: authHeader(staffToken),
      payload: { code: code.code },
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().error.code).toBe('FORBIDDEN')
  })

  it('GET /me sin negocio activo en el token → 403', async () => {
    const user = await prisma.user.create({
      data: {
        email: `no-biz-${Date.now()}-${Math.random().toString(36).slice(2)}@test.cu`,
        passwordHash: 'test-hash',
        name: 'Sin Negocio',
      },
    })
    const bareToken = tokenFor(app, {
      userId: user.id,
      businessId: '',
      role: 'OWNER',
    })

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/me`,
      headers: authHeader(bareToken),
    })

    expect(response.statusCode).toBe(403)
  })

  it('plan expirado se trata como FREE en /me', async () => {
    const expiredCtx = await createBusinessContext({
      plan: 'PRO',
      planExpiresAt: new Date(Date.now() - 86400_000),
    })
    const expiredToken = tokenFor(app, expiredCtx)

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/me`,
      headers: authHeader(expiredToken),
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.plan).toBe('FREE')
    expect(body.limits.employees).toBe(1)
  })
})
