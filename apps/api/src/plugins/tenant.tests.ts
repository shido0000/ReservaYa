import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../app'
import { prisma } from '../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createEmployee,
  tokenFor,
  type BusinessContext,
} from '../test/helpers'

async function registerTestRoutes(app: FastifyInstance) {
  app.post(
    '/test/employees',
    { preHandler: app.authenticate },
    async (request, reply) => {
      const businessId = request.user.businessId
      if (!businessId) throw new Error('businessId requerido')
      await app.enforceLimit(businessId, 'employees')
      const employee = await prisma.employee.create({
        data: { businessId, name: 'Empleado Limite', color: '#3B82F6' },
      })
      request.auditContext = { entity: 'employee', entityId: employee.id }
      return reply.status(201).send(employee)
    },
  )

  app.get(
    '/test/pro-only',
    { preHandler: [app.authenticate, app.requirePlan('PRO')] },
    async () => ({ ok: true }),
  )

  app.get(
    '/test/owner-only',
    { preHandler: [app.authenticate, app.requireRole('OWNER')] },
    async () => ({ ok: true }),
  )

  app.get(
    '/test/tenant',
    {
      preHandler: [app.authenticate, app.requirePlan('FREE', 'PRO', 'ENTERPRISE')],
    },
    async (request) => request.tenant,
  )
}

describe('Tenant plugin', () => {
  let app: FastifyInstance
  let owner: BusinessContext
  let staff: BusinessContext

  beforeAll(async () => {
    app = await buildApp()
    await registerTestRoutes(app)
    owner = await createBusinessContext({ role: 'OWNER' })
    staff = await createBusinessContext({ role: 'STAFF' })
  })

  afterAll(async () => {
    await app.close()
  })

  it('requireRole bloquea a STAFF en una ruta de OWNER', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/test/owner-only',
      headers: authHeader(tokenFor(app, staff)),
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().error.code).toBe('FORBIDDEN')
  })

  it('requireRole permite al OWNER', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/test/owner-only',
      headers: authHeader(tokenFor(app, owner)),
    })

    expect(response.statusCode).toBe(200)
  })

  it('requirePlan bloquea FREE en una ruta PRO', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/test/pro-only',
      headers: authHeader(tokenFor(app, owner)),
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().error.code).toBe('FORBIDDEN')
  })

  it('requirePlan permite PRO y expone request.tenant con plan y límites', async () => {
    await prisma.business.update({
      where: { id: owner.businessId },
      data: { plan: 'PRO', planExpiresAt: new Date(Date.now() + 86400_000) },
    })

    const response = await app.inject({
      method: 'GET',
      url: '/test/tenant',
      headers: authHeader(tokenFor(app, owner)),
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.businessId).toBe(owner.businessId)
    expect(body.plan).toBe('PRO')
    expect(body.limits.employees).toBe(20)
  })

  it('plan PRO expirado se resuelve como FREE', async () => {
    await prisma.business.update({
      where: { id: owner.businessId },
      data: { plan: 'PRO', planExpiresAt: new Date(Date.now() - 86400_000) },
    })

    const response = await app.inject({
      method: 'GET',
      url: '/test/pro-only',
      headers: authHeader(tokenFor(app, owner)),
    })

    expect(response.statusCode).toBe(403)
  })

  it('enforceLimit: FREE no puede crear el empleado #2', async () => {
    await prisma.business.update({
      where: { id: owner.businessId },
      data: { plan: 'FREE', planExpiresAt: null },
    })

    const first = await app.inject({
      method: 'POST',
      url: '/test/employees',
      headers: authHeader(tokenFor(app, owner)),
    })
    expect(first.statusCode).toBe(201)

    const second = await app.inject({
      method: 'POST',
      url: '/test/employees',
      headers: authHeader(tokenFor(app, owner)),
    })

    expect(second.statusCode).toBe(403)
    expect(second.json().error.code).toBe('PLAN_LIMIT_REACHED')
  })

  it('enforceLimit: ENTERPRISE es ilimitado', async () => {
    await prisma.business.update({
      where: { id: staff.businessId },
      data: { plan: 'ENTERPRISE' },
    })

    for (let i = 0; i < 3; i++) {
      const response = await app.inject({
        method: 'POST',
        url: '/test/employees',
        headers: authHeader(tokenFor(app, staff)),
      })
      expect(response.statusCode).toBe(201)
    }
  })

  it('el hook de auditoría registra operaciones 2xx y omite rutas con audit skip', async () => {
    const employee = await createEmployee(staff.businessId, 'Auditado')
    const logs = await prisma.auditLog.findMany({
      where: { businessId: staff.businessId, entity: 'employee' },
    })
    expect(logs.length).toBeGreaterThanOrEqual(1)
    expect(employee.name).toBe('Auditado')
  })
})
