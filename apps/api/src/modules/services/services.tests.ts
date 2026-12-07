import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createEmployee,
  createService,
  tokenFor,
  upgradeToPro,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/services'

describe('Services', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let other: BusinessContext
  let headers: Record<string, string>

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    other = await createBusinessContext()
    await upgradeToPro(ctx.businessId)
    headers = authHeader(tokenFor(app, ctx))
  })

  afterAll(async () => {
    await app.close()
  })

  it('POST crea servicio y devuelve 201', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Corte', durationMin: 30, priceCUP: 500 },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().durationMin).toBe(30)
  })

  it('POST con durationMin fuera de rango → 400', async () => {
    const tooLow = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Corto', durationMin: 3 },
    })
    expect(tooLow.statusCode).toBe(400)

    const tooHigh = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Largo', durationMin: 600 },
    })
    expect(tooHigh.statusCode).toBe(400)
  })

  it('GET lista con búsqueda ?q', async () => {
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Barba Premium', durationMin: 20 },
    })

    const found = await app.inject({ method: 'GET', url: `${PREFIX}?q=barba`, headers })
    expect(found.statusCode).toBe(200)
    expect(found.json().items.some((s: { name: string }) => s.name === 'Barba Premium')).toBe(true)

    const none = await app.inject({ method: 'GET', url: `${PREFIX}?q=zzz`, headers })
    expect(none.json().items).toHaveLength(0)
  })

  it('GET :id de otro business → 404 (aislamiento)', async () => {
    const foreign = await createService(other.businessId)

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/${foreign.id}`,
      headers,
    })

    expect(response.statusCode).toBe(404)
  })

  it('PATCH actualiza precio y duración', async () => {
    const service = await createService(ctx.businessId)

    const response = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${service.id}`,
      headers,
      payload: { priceCUP: 800, durationMin: 45 },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().priceCUP).toBe(800)
    expect(response.json().durationMin).toBe(45)
  })

  it('DELETE sin citas hace hard delete', async () => {
    const service = await createService(ctx.businessId)

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${service.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    expect(await prisma.service.count({ where: { id: service.id } })).toBe(0)
  })

  it('DELETE con citas hace soft delete', async () => {
    const service = await createService(ctx.businessId, { name: 'Con Citas' })
    const employee = await createEmployee(ctx.businessId, 'Emp Svc')
    const client = await prisma.client.create({
      data: { businessId: ctx.businessId, name: 'C', phone: '+5355550002', tags: [] },
    })
    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        employeeId: employee.id,
        serviceId: service.id,
        clientId: client.id,
        startAt: new Date(Date.now() + 86_400_000),
        durationMin: 30,
        clientMutationId: `svc-del-${Math.random().toString(36).slice(2, 12)}`,
      },
    })

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${service.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    const after = await prisma.service.findUnique({ where: { id: service.id } })
    expect(after?.isActive).toBe(false)
  })

  it('límite FREE: no permite el servicio #4', async () => {
    const free = await createBusinessContext()
    const freeHeaders = authHeader(tokenFor(app, free))

    for (let i = 0; i < 3; i++) {
      const created = await app.inject({
        method: 'POST',
        url: PREFIX,
        headers: freeHeaders,
        payload: { name: `Servicio ${i}`, durationMin: 30 },
      })
      expect(created.statusCode).toBe(201)
    }

    const fourth = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers: freeHeaders,
      payload: { name: 'Cuarto', durationMin: 30 },
    })

    expect(fourth.statusCode).toBe(403)
    expect(fourth.json().error.code).toBe('PLAN_LIMIT_REACHED')
  })
})

