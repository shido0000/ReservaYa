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
  slotIso,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/availability'
const DATE = nextWeekdayUtc(4)

describe('Availability', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let headers: Record<string, string>
  let employeeId: string
  let serviceId: string
  let clientId: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    await createBusinessSchedules(ctx.businessId)
    headers = authHeader(tokenFor(app, ctx))

    employeeId = (await createEmployee(ctx.businessId, 'Barbero Slots')).id
    serviceId = (await createService(ctx.businessId, { name: 'Corte Slots' })).id
    clientId = (await createClient(ctx.businessId, { phone: '+5359990020' })).id
  })

  afterAll(async () => {
    await app.close()
  })

  it('genera slots de 15 min dentro del horario', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}?employeeId=${employeeId}&serviceId=${serviceId}&date=${DATE}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.date).toBe(DATE)
    expect(body.slots.length).toBeGreaterThan(0)

    const first = body.slots[0]
    expect(first.startAt).toBe(`${DATE}T09:00:00.000Z`)
    expect(first.available).toBe(true)

    const last = body.slots[body.slots.length - 1]
    expect(last.startAt).toBe(`${DATE}T17:30:00.000Z`)

    const times = body.slots.map((s: { startAt: string }) => s.startAt)
    expect(times).not.toContain(`${DATE}T17:45:00.000Z`)
  })

  it('excluye slots ocupados por citas', async () => {
    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        clientId,
        employeeId,
        serviceId,
        startAt: new Date(slotIso(DATE, '10:00')),
        durationMin: 30,
        clientMutationId: `avail-1-${Math.random().toString(36).slice(2, 8)}`,
      },
    })

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}?employeeId=${employeeId}&serviceId=${serviceId}&date=${DATE}`,
      headers,
    })

    const byTime = new Map(
      response.json().slots.map((s: { startAt: string; available: boolean }) => [s.startAt, s.available]),
    )
    expect(byTime.get(`${DATE}T10:00:00.000Z`)).toBe(false)
    expect(byTime.get(`${DATE}T10:15:00.000Z`)).toBe(false)
    expect(byTime.get(`${DATE}T10:30:00.000Z`)).toBe(true)
  })

  it('excluye slots que caen en blocks', async () => {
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
      method: 'GET',
      url: `${PREFIX}?employeeId=${employeeId}&serviceId=${serviceId}&date=${DATE}`,
      headers,
    })

    const byTime = new Map(
      response.json().slots.map((s: { startAt: string; available: boolean }) => [s.startAt, s.available]),
    )
    expect(byTime.get(`${DATE}T12:00:00.000Z`)).toBe(false)
    expect(byTime.get(`${DATE}T12:45:00.000Z`)).toBe(false)
    expect(byTime.get(`${DATE}T13:00:00.000Z`)).toBe(true)
  })

  it('sin horario para el día → slots vacíos', async () => {
    const lonely = await createBusinessContext()
    await createBusinessSchedules(lonely.businessId, '10:00', '11:00')
    const employee = await createEmployee(lonely.businessId, 'Emp Solo')
    const service = await createService(lonely.businessId, { name: 'S Solo' })

    const [y, m, d] = DATE.split('-').map(Number) as [number, number, number]
    const date = new Date(Date.UTC(y, m - 1, d))
    date.setUTCDate(date.getUTCDate() + 1)
    const nextDay = date.toISOString().slice(0, 10)

    await prisma.schedule.deleteMany({
      where: { businessId: lonely.businessId, dayOfWeek: date.getUTCDay() },
    })

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/availability?employeeId=${employee.id}&serviceId=${service.id}&date=${nextDay}`,
      headers: authHeader(tokenFor(app, lonely)),
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().slots).toHaveLength(0)
  })
})
