import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createBusinessSchedules,
  createEmployee,
  createService,
  nextWeekdayUtc,
  slotIso,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const DATE = nextWeekdayUtc(5)

function bookPayload(overrides: Record<string, unknown> = {}) {
  return {
    clientName: 'Cliente Gestión',
    clientPhone: `+5361${Math.floor(Math.random() * 10_000_000).toString().padStart(7, '0')}`,
    serviceId: '',
    employeeId: '',
    startAt: slotIso(DATE, '10:00'),
    ...overrides,
  }
}

describe('Public manage (fase 8: reschedule, cancel, public-token)', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let slug: string
  let employeeId: string
  let serviceId: string
  let codeA: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    await createBusinessSchedules(ctx.businessId)
    slug = (
      await prisma.publicBookingToken.findFirst({ where: { businessId: ctx.businessId } })
    )!.slug
    employeeId = (await createEmployee(ctx.businessId, 'Barbero Gestión')).id
    serviceId = (await createService(ctx.businessId, { name: 'Corte Gestión' })).id

    const a = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId, startAt: slotIso(DATE, '10:00') }),
    })
    expect(a.statusCode).toBe(201)
    codeA = a.json().code

    const b = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId, startAt: slotIso(DATE, '11:00') }),
    })
    expect(b.statusCode).toBe(201)
  })

  afterAll(async () => {
    await app.close()
  })

  it('POST /:slug/appointment/:code/reschedule mueve la cita a otro slot libre', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${codeA}/reschedule`,
      payload: { startAt: slotIso(DATE, '15:00') },
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.startAt).toBe(slotIso(DATE, '15:00'))
    expect(body.code).toBe(codeA)
    expect(body.status).toBe('PENDING')
    expect(body.employee.name).toBe('Barbero Gestión')
    expect(body.clientPhoneMasked).toContain('*')
  })

  it('POST reschedule a slot ocupado → 409 SLOT_OCCUPIED', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${codeA}/reschedule`,
      payload: { startAt: slotIso(DATE, '11:00') },
    })
    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('SLOT_OCCUPIED')
  })

  it('POST reschedule con empleado inexistente → 404', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${codeA}/reschedule`,
      payload: { startAt: slotIso(DATE, '16:00'), employeeId: 'no-existe' },
    })
    expect(response.statusCode).toBe(404)
  })

  it('POST reschedule con payload inválido → 400', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${codeA}/reschedule`,
      payload: { startAt: 'no-es-fecha' },
    })
    expect(response.statusCode).toBe(400)
  })

  it('POST reschedule de cita cancelada → 409', async () => {
    await prisma.appointment.update({
      where: { code: codeA },
      data: { status: 'CANCELLED' },
    })
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${codeA}/reschedule`,
      payload: { startAt: slotIso(DATE, '16:00') },
    })
    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('CONFLICT')
  })

  it('POST cancel de cita cancelada → 409', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${codeA}/cancel`,
    })
    expect(response.statusCode).toBe(409)
  })

  it('POST cancel de cita PENDING → 200 con estado CANCELLED', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/book`,
      payload: bookPayload({ serviceId, employeeId, startAt: slotIso(DATE, '17:00') }),
    })
    expect(created.statusCode).toBe(201)
    const code = created.json().code

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/public/${slug}/appointment/${code}/cancel`,
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().status).toBe('CANCELLED')

    const appointment = await prisma.appointment.findUnique({ where: { code } })
    expect(appointment?.status).toBe('CANCELLED')
  })

  it('GET /public-token sin auth → 401', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/public-token' })
    expect(response.statusCode).toBe(401)
  })

  it('GET /public-token devuelve slug, isActive y nombre del negocio', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/public-token',
      headers: authHeader(tokenFor(app, ctx)),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      slug,
      isActive: true,
      businessName: 'Negocio Test',
    })
  })

  it('PATCH /public-token { isActive: false } desactiva la página pública', async () => {
    const token = tokenFor(app, ctx)
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/public-token',
      headers: authHeader(token),
      payload: { isActive: false },
    })
    expect(patch.statusCode).toBe(200)
    expect(patch.json()).toEqual({ slug, isActive: false })

    const publicPage = await app.inject({ method: 'GET', url: `/api/v1/public/${slug}` })
    expect(publicPage.statusCode).toBe(404)

    const get = await app.inject({
      method: 'GET',
      url: '/api/v1/public-token',
      headers: authHeader(token),
    })
    expect(get.json().isActive).toBe(false)
  })

  it('PATCH /public-token { isActive: true } reactiva la página pública', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/public-token',
      headers: authHeader(tokenFor(app, ctx)),
      payload: { isActive: true },
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().isActive).toBe(true)

    const publicPage = await app.inject({ method: 'GET', url: `/api/v1/public/${slug}` })
    expect(publicPage.statusCode).toBe(200)
  })

  it('PATCH /public-token con STAFF → 403', async () => {
    const staffCtx = await createBusinessContext({ role: 'STAFF' })
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/public-token',
      headers: authHeader(tokenFor(app, staffCtx)),
      payload: { isActive: false },
    })
    expect(response.statusCode).toBe(403)
  })

  it('PATCH /public-token con payload inválido → 400', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/public-token',
      headers: authHeader(tokenFor(app, ctx)),
      payload: { isActive: 'sí' },
    })
    expect(response.statusCode).toBe(400)
  })
})
