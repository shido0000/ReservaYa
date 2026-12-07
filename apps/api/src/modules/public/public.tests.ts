import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  createBusinessContext,
  createBusinessSchedules,
  createEmployee,
  createService,
  nextWeekdayUtc,
  slotIso,
  type BusinessContext,
} from '../../test/helpers'

const DATE = nextWeekdayUtc(5)

function bookPayload(overrides: Record<string, unknown> = {}) {
  return {
    clientName: 'Cliente Público',
    clientPhone: `+5360${Math.floor(Math.random() * 10_000_000).toString().padStart(7, '0')}`,
    serviceId: '',
    employeeId: '',
    startAt: slotIso(DATE, '10:00'),
    ...overrides,
  }
}

describe('Public', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let slug: string
  let employeeId: string
  let serviceId: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    await createBusinessSchedules(ctx.businessId)
    slug = (await prisma.publicBookingToken.findFirst({
      where: { businessId: ctx.businessId },
    }))!.slug
    employeeId = (await createEmployee(ctx.businessId, 'Barbero Público')).id
    serviceId = (await createService(ctx.businessId, { name: 'Corte Público' })).id
  })

  afterAll(async () => {
    await app.close()
  })

  it('GET /:slug devuelve business, servicios, empleados y horarios sin auth', async () => {
    const response = await app.inject({ method: 'GET', url: `/api/v1/public/${slug}` })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.business.name).toBe('Negocio Test')
    expect(body.services.some((s: { id: string }) => s.id === serviceId)).toBe(true)
    expect(body.employees.some((e: { id: string }) => e.id === employeeId)).toBe(true)
    expect(body.schedules.length).toBe(7)
  })

  it('GET /:slug con slug desconocido → 404', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/public/no-existe' })
    expect(response.statusCode).toBe(404)
  })

  it('GET /:slug/availability devuelve slots sin auth', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/public/${slug}/availability?serviceId=${serviceId}&employeeId=${employeeId}&date=${DATE}`,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().slots.length).toBeGreaterThan(0)
    expect(response.json().slots[0].startAt).toBe(`${DATE}T09:00:00.000Z`)
  })

  it('POST /:slug/book reserva y devuelve code de 6 caracteres', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId }),
    })

    expect(response.statusCode).toBe(201)
    const body = response.json()
    expect(body.code).toMatch(/^[A-Z2-9]{6}$/)

    const appointment = await prisma.appointment.findUnique({ where: { code: body.code } })
    expect(appointment?.status).toBe('PENDING')
    expect(appointment?.businessId).toBe(ctx.businessId)
  })

  it('POST con honeypot lleno devuelve 200 falso sin crear cita', async () => {
    const before = await prisma.appointment.count({ where: { businessId: ctx.businessId } })

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId, honeypot: 'soy-un-bot' }),
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ ok: true })
    expect(await prisma.appointment.count({ where: { businessId: ctx.businessId } })).toBe(before)
  })

  it('POST duplicado en el mismo slot → 409 SLOT_OCCUPIED', async () => {
    const payload = bookPayload({
      serviceId,
      employeeId,
      startAt: slotIso(DATE, '11:00'),
    })

    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload,
    })
    expect(first.statusCode).toBe(201)

    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: { ...payload, clientPhone: `+5361${Math.floor(Math.random() * 1_000_000).toString().padStart(7, '0')}` },
    })
    expect(second.statusCode).toBe(409)
    expect(second.json().error.code).toBe('SLOT_OCCUPIED')
  })

  it('rate limit por teléfono: 4ª reserva en 1 minuto → 429', async () => {
    const phoneApp = await buildApp()
    const phone = '+53629990001'

    for (const time of ['12:00', '13:00', '14:00']) {
      const ok = await phoneApp.inject({
        method: 'POST',
        url: `/api/v1/public/${slug}/book`,
        payload: bookPayload({ serviceId, employeeId, clientPhone: phone, startAt: slotIso(DATE, time) }),
      })
      expect(ok.statusCode).toBe(201)
    }

    const fourth = await phoneApp.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId, clientPhone: phone, startAt: slotIso(DATE, '15:00') }),
    })
    expect(fourth.statusCode).toBe(429)
    expect(fourth.json().error.code).toBe('RATE_LIMITED')

    await phoneApp.close()
  })

  it('rate limit por IP: la 6ª petición → 429', async () => {
    const ipApp = await buildApp()

    let last = 0
    for (let i = 0; i < 6; i++) {
      const response = await ipApp.inject({
        method: 'POST',
        url: `/api/v1/public/${slug}/book`,
        payload: { clientPhone: '+5363000000' },
      })
      last = response.statusCode
    }

    expect(last).toBe(429)
    await ipApp.close()
  })

  it('GET /:slug/appointment/:code devuelve datos con teléfono enmascarado', async () => {
    const booked = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId, startAt: slotIso(DATE, '16:00') }),
    })
    const { code } = booked.json()

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/public/${slug}/appointment/${code}`,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.code).toBe(code)
    expect(body.status).toBe('PENDING')
    expect(body.service.name).toBe('Corte Público')
    expect(body.clientPhoneMasked).toContain('****')
    expect(body.clientPhoneMasked).not.toBe('+53601234567')
  })

  it('GET con code inexistente → 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/public/${slug}/appointment/XXXXXX`,
    })
    expect(response.statusCode).toBe(404)
  })
})
