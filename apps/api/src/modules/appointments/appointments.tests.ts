import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createBusinessSchedules,
  createClient,
  createEmployee,
  createService,
  nextWeekdayUtc,
  rangeForDate,
  slotIso,
  tokenFor,
  upgradeToPro,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/appointments'
const DATE = nextWeekdayUtc(1)

describe('Appointments', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let other: BusinessContext
  let headers: Record<string, string>
  let employeeId: string
  let serviceId: string
  let clientId: string

  function createPayload(overrides: Record<string, unknown> = {}) {
    return {
      clientId,
      employeeId,
      serviceId,
      startAt: slotIso(DATE, '10:00'),
      clientMutationId: `apt-${Math.random().toString(36).slice(2, 12)}`,
      ...overrides,
    }
  }

  async function createAppointment(startAt: string, status = 'PENDING') {
    return prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        clientId,
        employeeId,
        serviceId,
        startAt: new Date(startAt),
        durationMin: 30,
        status: status as never,
        clientMutationId: `direct-${Math.random().toString(36).slice(2, 12)}`,
      },
    })
  }

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    other = await createBusinessContext()
    await upgradeToPro(ctx.businessId)
    await createBusinessSchedules(ctx.businessId)
    await createBusinessSchedules(other.businessId)
    headers = authHeader(tokenFor(app, ctx))

    employeeId = (await createEmployee(ctx.businessId, 'Barbero Citas')).id
    serviceId = (await createService(ctx.businessId, { name: 'Corte Citas' })).id
    clientId = (await createClient(ctx.businessId, { phone: '+5358880010' })).id
  })

  afterAll(async () => {
    await app.close()
  })

  it('POST crea cita OK con clientId → 201', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: createPayload({ startAt: slotIso(DATE, '09:00') }),
    })

    expect(response.statusCode).toBe(201)
    const body = response.json()
    expect(body.status).toBe('PENDING')
    expect(body.priceCUP).toBe(500)
    expect(body.client.id).toBe(clientId)
    expect(body.employee.id).toBe(employeeId)
    expect(body.service.id).toBe(serviceId)
  })

  it('POST con client nuevo {name, phone} crea el cliente y usa durationMin del servicio', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        client: { name: 'Nuevo Cliente', phone: '+5358880011' },
        employeeId,
        serviceId,
        startAt: slotIso(DATE, '11:00'),
        clientMutationId: `apt-new-${Math.random().toString(36).slice(2, 12)}`,
      },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().durationMin).toBe(30)
    expect(response.json().client.phone).toBe('+5358880011')
  })

  it('POST con solapamiento → 409 SLOT_OCCUPIED', async () => {
    await createAppointment(slotIso(DATE, '10:00'))

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: createPayload({ startAt: slotIso(DATE, '10:15') }),
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('SLOT_OCCUPIED')
  })

  it('POST fuera de horario → 400 OUTSIDE_SCHEDULE', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: createPayload({ startAt: slotIso(DATE, '20:00') }),
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('OUTSIDE_SCHEDULE')
  })

  it('POST en horario bloqueado → 400 BLOCKED_TIME', async () => {
    await prisma.block.create({
      data: {
        businessId: ctx.businessId,
        employeeId,
        startAt: new Date(slotIso(DATE, '12:00')),
        endAt: new Date(slotIso(DATE, '13:00')),
        reason: 'Almuerzo',
      },
    })

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: createPayload({ startAt: slotIso(DATE, '12:30') }),
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('BLOCKED_TIME')
  })

  it('POST respeta enforceLimit FREE (30/mes)', async () => {
    const free = await createBusinessContext()
    await createBusinessSchedules(free.businessId)
    const freeHeaders = authHeader(tokenFor(app, free))
    const freeEmployee = await createEmployee(free.businessId, 'Emp Free')
    const freeService = await createService(free.businessId, { name: 'S Free' })
    const freeClient = await createClient(free.businessId, { phone: '+5358880012' })

    const now = new Date()
    const monthPrefix = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`

    let lastStatus = 0
    for (let day = 1; day <= 31; day++) {
      const startAt = `${monthPrefix}-${String(day).padStart(2, '0')}T09:00:00.000Z`
      const response = await app.inject({
        method: 'POST',
        url: PREFIX,
        headers: freeHeaders,
        payload: {
          clientId: freeClient.id,
          employeeId: freeEmployee.id,
          serviceId: freeService.id,
          startAt,
          clientMutationId: `free-${day}-${Math.random().toString(36).slice(2, 8)}`,
        },
      })
      lastStatus = response.statusCode
      if (lastStatus !== 201) break
    }

    expect(lastStatus).toBe(403)
  })

  it('transiciones válidas: PENDING → CONFIRMED → ATTENDED', async () => {
    const appointment = await createAppointment(slotIso(DATE, '14:00'))

    const confirm = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${appointment.id}/status`,
      headers,
      payload: { status: 'CONFIRMED' },
    })
    expect(confirm.statusCode).toBe(200)
    expect(confirm.json().status).toBe('CONFIRMED')

    const attend = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${appointment.id}/status`,
      headers,
      payload: { status: 'ATTENDED' },
    })
    expect(attend.statusCode).toBe(200)
    expect(attend.json().status).toBe('ATTENDED')
  })

  it('transición inválida: ATTENDED → PENDING → 409', async () => {
    const appointment = await createAppointment(slotIso(DATE, '14:30'), 'ATTENDED')

    const response = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${appointment.id}/status`,
      headers,
      payload: { status: 'PENDING' },
    })

    expect(response.statusCode).toBe(409)
  })

  it('reschedule OK mueve la cita excluyéndose a sí misma', async () => {
    const appointment = await createAppointment(slotIso(DATE, '15:00'))

    const response = await app.inject({
      method: 'POST',
      url: `${PREFIX}/${appointment.id}/reschedule`,
      headers,
      payload: { startAt: slotIso(DATE, '16:00') },
    })

    expect(response.statusCode).toBe(200)
    expect(new Date(response.json().startAt).toISOString()).toBe(slotIso(DATE, '16:00'))
  })

  it('reschedule a slot ocupado → 409 SLOT_OCCUPIED', async () => {
    const appointment = await createAppointment(slotIso(DATE, '17:00'))
    await createAppointment(slotIso(DATE, '09:30'))

    const response = await app.inject({
      method: 'POST',
      url: `${PREFIX}/${appointment.id}/reschedule`,
      headers,
      payload: { startAt: slotIso(DATE, '09:30') },
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('SLOT_OCCUPIED')
  })

  it('payment solo en ATTENDED', async () => {
    const pending = await createAppointment(slotIso(DATE, '17:30'))

    const rejected = await app.inject({
      method: 'POST',
      url: `${PREFIX}/${pending.id}/payment`,
      headers,
      payload: { amountCUP: 500, method: 'CASH' },
    })
    expect(rejected.statusCode).toBe(409)

    await prisma.appointment.update({
      where: { id: pending.id },
      data: { status: 'ATTENDED' },
    })

    const ok = await app.inject({
      method: 'POST',
      url: `${PREFIX}/${pending.id}/payment`,
      headers,
      payload: { amountCUP: 700, method: 'TRANSFER' },
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().paidCUP).toBe(700)
    expect(ok.json().paymentMethod).toBe('TRANSFER')
  })

  it('DELETE solo citas PENDING', async () => {
    const pending = await createAppointment(slotIso(DATE, '13:30'))
    const del = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${pending.id}`,
      headers,
    })
    expect(del.statusCode).toBe(200)

    const confirmed = await createAppointment(slotIso(DATE, '13:35'), 'CONFIRMED')
    const rejected = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${confirmed.id}`,
      headers,
    })
    expect(rejected.statusCode).toBe(409)
  })

  it('GET lista con filtros y rango máximo 90 días', async () => {
    const { from, to } = rangeForDate(DATE)
    const list = await app.inject({
      method: 'GET',
      url: `${PREFIX}?from=${from}&to=${to}&status=PENDING&page=1&pageSize=5`,
      headers,
    })
    expect(list.statusCode).toBe(200)
    const body = list.json()
    expect(body.page).toBe(1)
    expect(body.items.every((a: { status: string }) => a.status === 'PENDING')).toBe(true)

    const tooWide = await app.inject({
      method: 'GET',
      url: `${PREFIX}?from=2026-01-01T00:00:00.000Z&to=2026-12-31T00:00:00.000Z`,
      headers,
    })
    expect(tooWide.statusCode).toBe(400)
  })

  it('aislamiento: la cita de otro business no es visible ni ocupa slot', async () => {
    const otherHeaders = authHeader(tokenFor(app, other))
    const otherEmployee = await createEmployee(other.businessId, 'Emp Otro')
    const otherService = await createService(other.businessId, { name: 'S Otro' })
    const otherClient = await createClient(other.businessId, { phone: '+5358880013' })

    const created = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers: otherHeaders,
      payload: {
        clientId: otherClient.id,
        employeeId: otherEmployee.id,
        serviceId: otherService.id,
        startAt: slotIso(DATE, '10:00'),
        clientMutationId: `other-${Math.random().toString(36).slice(2, 12)}`,
      },
    })
    expect(created.statusCode).toBe(201)
    const foreignId = created.json().id

    const foreign = await app.inject({
      method: 'GET',
      url: `${PREFIX}/${foreignId}`,
      headers,
    })
    expect(foreign.statusCode).toBe(404)

    const cross = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: createPayload({
        startAt: slotIso(DATE, '10:00'),
        employeeId: (await createEmployee(ctx.businessId, 'Emp Mismo Slot')).id,
        clientMutationId: `cross-${Math.random().toString(36).slice(2, 12)}`,
      }),
    })
    expect(cross.statusCode).toBe(201)
  })

  it('POST con employeeId de otro business → 404', async () => {
    const foreignEmployee = await createEmployee(other.businessId, 'Emp Extranjero')

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: createPayload({ employeeId: foreignEmployee.id }),
    })

    expect(response.statusCode).toBe(404)
  })
})
