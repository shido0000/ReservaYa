import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createClient,
  createEmployee,
  createService,
  nextWeekdayUtc,
  slotIso,
  tokenFor,
  upgradeToPro,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/clients'
const DATE = nextWeekdayUtc(2)

describe('Clients', () => {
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

  it('POST crea cliente nuevo → 201', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Yanet', phone: '+5351110001', tags: ['vip'] },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().name).toBe('Yanet')
  })

  it('POST con teléfono existente hace upsert → 200', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Yanet Pérez', phone: '+5351110001', tags: [] },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().name).toBe('Yanet Pérez')
    expect(await prisma.client.count({ where: { phone: '+5351110001' } })).toBe(1)
  })

  it('GET lista con búsqueda ?q por nombre y teléfono', async () => {
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Dayana', phone: '+5352220002' },
    })

    const byName = await app.inject({ method: 'GET', url: `${PREFIX}?q=dayana`, headers })
    expect(byName.json().items.some((c: { name: string }) => c.name === 'Dayana')).toBe(true)

    const byPhone = await app.inject({ method: 'GET', url: `${PREFIX}?q=5352220002`, headers })
    expect(byPhone.json().items.some((c: { name: string }) => c.name === 'Dayana')).toBe(true)
  })

  it('GET :id devuelve historial y stats', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Clients')
    const service = await createService(ctx.businessId, { name: 'Corte Clients' })
    const client = await createClient(ctx.businessId, { name: 'Yusimí', phone: '+5353330003' })

    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        clientId: client.id,
        employeeId: employee.id,
        serviceId: service.id,
        startAt: new Date(slotIso(DATE, '10:00')),
        durationMin: 30,
        status: 'ATTENDED',
        paidCUP: 500,
        clientMutationId: `hist-1-${Math.random().toString(36).slice(2, 8)}`,
      },
    })
    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        clientId: client.id,
        employeeId: employee.id,
        serviceId: service.id,
        startAt: new Date(slotIso(DATE, '11:00')),
        durationMin: 30,
        status: 'NO_SHOW',
        clientMutationId: `hist-2-${Math.random().toString(36).slice(2, 8)}`,
      },
    })

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/${client.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.lastAppointments).toHaveLength(2)
    expect(body.stats.totalAppointments).toBe(2)
    expect(body.stats.completed).toBe(1)
    expect(body.stats.noShows).toBe(1)
    expect(body.stats.totalRevenueCUP).toBe(500)
  })

  it('GET :id de otro business → 404 (aislamiento)', async () => {
    const foreign = await createClient(other.businessId, { phone: '+5354440004' })

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/${foreign.id}`,
      headers,
    })

    expect(response.statusCode).toBe(404)
  })

  it('DELETE falla si tiene citas activas futuras → 409', async () => {
    const client = await createClient(ctx.businessId, { name: 'Con Citas', phone: '+5355550005' })
    const employee = await createEmployee(ctx.businessId, 'Emp Del')
    const service = await createService(ctx.businessId, { name: 'S Del' })
    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        clientId: client.id,
        employeeId: employee.id,
        serviceId: service.id,
        startAt: new Date(slotIso(DATE, '15:00')),
        durationMin: 30,
        status: 'CONFIRMED',
        clientMutationId: `del-1-${Math.random().toString(36).slice(2, 8)}`,
      },
    })

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${client.id}`,
      headers,
    })

    expect(response.statusCode).toBe(409)
  })

  it('DELETE sin citas futuras activas funciona', async () => {
    const client = await createClient(ctx.businessId, { name: 'Sin Citas', phone: '+5356660006' })

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${client.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().deleted).toBe(true)
  })

  it('límite FREE: no permite el cliente #31', async () => {
    const free = await createBusinessContext()
    const freeHeaders = authHeader(tokenFor(app, free))

    for (let i = 0; i < 30; i++) {
      const created = await app.inject({
        method: 'POST',
        url: PREFIX,
        headers: freeHeaders,
        payload: { name: `Cliente ${i}`, phone: `+53710000${String(i).padStart(2, '0')}` },
      })
      expect(created.statusCode).toBe(201)
    }

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers: freeHeaders,
      payload: { name: 'Extra', phone: '+5371999999' },
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().error.code).toBe('PLAN_LIMIT_REACHED')
  })

  it('upsert con teléfono de otro negocio crea cliente propio (aislamiento)', async () => {
    await createClient(other.businessId, { name: 'De Otro', phone: '+5357770007' })

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Local', phone: '+5357770007' },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().businessId).toBe(ctx.businessId)
  })
})
