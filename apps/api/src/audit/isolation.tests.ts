import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../app'
import { prisma } from '../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createBusinessSchedules,
  createClient,
  createEmployee,
  createService,
  nextWeekdayUtc,
  slotIso,
  tokenFor,
  type BusinessContext,
} from '../test/helpers'

/**
 * Auditoría de aislamiento multi-tenant: un usuario autenticado del negocio A
 * NUNCA debe poder leer ni escribir recursos del negocio B (404 para no
 * filtrar la existencia, 403 cuando la ruta valida propiedad explícita).
 */
describe('Aislamiento multi-tenant', () => {
  let app: FastifyInstance
  let ctxA: BusinessContext
  let ctxB: BusinessContext
  let tokenA: string
  let employeeB: { id: string }
  let serviceB: { id: string }
  let clientB: { id: string }
  let appointmentB: { id: string }
  let blockB: { id: string }
  let scheduleB: { id: string }

  beforeAll(async () => {
    app = await buildApp()
    ctxA = await createBusinessContext({ plan: 'PRO' })
    ctxB = await createBusinessContext({ plan: 'PRO' })
    tokenA = tokenFor(app, ctxA)

    const employeeA = await createEmployee(ctxA.businessId)
    const serviceA = await createService(ctxA.businessId)
    await createBusinessSchedules(ctxA.businessId)

    employeeB = await createEmployee(ctxB.businessId)
    serviceB = await createService(ctxB.businessId)
    clientB = await createClient(ctxB.businessId)
    await createBusinessSchedules(ctxB.businessId)

    const block = await prisma.block.create({
      data: {
        businessId: ctxB.businessId,
        startAt: new Date('2030-01-01T12:00:00.000Z'),
        endAt: new Date('2030-01-01T13:00:00.000Z'),
        reason: 'Bloque B',
      },
    })
    blockB = { id: block.id }

    const schedule = await prisma.schedule.create({
      data: {
        businessId: ctxB.businessId,
        dayOfWeek: 1,
        openTime: '08:00',
        closeTime: '12:00',
      },
    })
    scheduleB = { id: schedule.id }

    const appointment = await prisma.appointment.create({
      data: {
        businessId: ctxB.businessId,
        clientId: clientB.id,
        employeeId: employeeB.id,
        serviceId: serviceB.id,
        startAt: new Date(slotIso(nextWeekdayUtc(1), '10:00')),
        durationMin: 30,
        status: 'PENDING',
        priceCUP: 500,
        priceUSD: 2,
        clientMutationId: `iso-${Math.random().toString(36).slice(2, 10)}`,
      },
    })
    appointmentB = { id: appointment.id }

    // El empleado A se usa en algún test de escritura cruzada
    void employeeA
    void serviceA
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('GET /employees/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/employees/${employeeB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('PATCH /employees/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/employees/${employeeB.id}`,
      headers: authHeader(tokenA),
      payload: { name: 'Hackeado' },
    })
    expect(res.statusCode).toBe(404)
  })

  it('DELETE /employees/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/api/v1/employees/${employeeB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /services/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/services/${serviceB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /clients/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/clients/${clientB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /appointments/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/appointments/${appointmentB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('PATCH /appointments/:id/status de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/appointments/${appointmentB.id}/status`,
      headers: authHeader(tokenA),
      payload: { status: 'CONFIRMED' },
    })
    expect(res.statusCode).toBe(404)
  })

  it('POST /appointments/:id/reschedule de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/appointments/${appointmentB.id}/reschedule`,
      headers: authHeader(tokenA),
      payload: { startAt: slotIso(nextWeekdayUtc(2), '11:00') },
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /blocks/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/blocks/${blockB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /schedules/:id de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/schedules/${scheduleB.id}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /qr?slug= de un negocio ajeno → 403', async () => {
    const businessB = await prisma.business.findUnique({ where: { id: ctxB.businessId } })
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/qr?slug=${businessB?.slug}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(403)
  })

  it('GET /availability con serviceId de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/availability?serviceId=${serviceB.id}&date=${nextWeekdayUtc(1)}`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(404)
  })

  it('POST /blocks con employeeId de otro negocio → 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/blocks',
      headers: authHeader(tokenA),
      payload: {
        employeeId: employeeB.id,
        startAt: '2031-01-01T10:00:00.000Z',
        endAt: '2031-01-01T11:00:00.000Z',
        reason: 'Inyección cross-business',
      },
    })
    expect(res.statusCode).toBe(404)
  })

  it('POST /appointments con clientId de otro negocio → 404', async () => {
    const employeeA = await createEmployee(ctxA.businessId)
    const serviceA = await createService(ctxA.businessId)
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments',
      headers: authHeader(tokenA),
      payload: {
        clientId: clientB.id,
        employeeId: employeeA.id,
        serviceId: serviceA.id,
        startAt: slotIso(nextWeekdayUtc(3), '10:00'),
        clientMutationId: `iso-apt-${Math.random().toString(36).slice(2, 10)}`,
      },
    })
    expect(res.statusCode).toBe(404)
  })

  it('GET /appointments (lista) no incluye citas de otro negocio', async () => {
    const date = nextWeekdayUtc(1)
    const from = `${date}T00:00:00.000Z`
    const to = `${date}T23:59:59.000Z`
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/appointments?from=${from}&to=${to}&pageSize=100`,
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    const ids: string[] = body.items.map((item: { id: string }) => item.id)
    expect(ids).not.toContain(appointmentB.id)
    expect(body.total).toBe(0)
  })

  it('GET /public-token devuelve solo el token del negocio del JWT', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/public-token',
      headers: authHeader(tokenA),
    })
    expect(res.statusCode).toBe(200)
    const tokenA2 = await prisma.publicBookingToken.findUnique({ where: { businessId: ctxA.businessId } })
    const tokenB2 = await prisma.publicBookingToken.findUnique({ where: { businessId: ctxB.businessId } })
    expect(res.json().slug).toBe(tokenA2?.slug)
    expect(res.json().slug).not.toBe(tokenB2?.slug)
  })

  it('GET /public/:slug de otro negocio expone solo datos públicos (sin teléfonos de clientes ni notas)', async () => {
    const tokenB2 = await prisma.publicBookingToken.findUnique({ where: { businessId: ctxB.businessId } })
    const res = await app.inject({ method: 'GET', url: `/api/v1/public/${tokenB2?.slug}` })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    // Sin datos sensibles de clientes
    expect(JSON.stringify(body)).not.toContain(clientB.id)
    // Solo servicios y empleados activos con campos públicos
    expect(body.services.every((s: Record<string, unknown>) => !('notes' in s))).toBe(true)
  })
})
