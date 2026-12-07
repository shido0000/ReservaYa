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

const PREFIX = '/api/v1/reports'
const DATE = nextWeekdayUtc(2)

describe('Reports CSV', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let headers: Record<string, string>

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    await createBusinessSchedules(ctx.businessId)
    headers = authHeader(tokenFor(app, ctx))

    const employeeId = (await createEmployee(ctx.businessId, 'Barbero CSV')).id
    const serviceId = (await createService(ctx.businessId, { name: 'Corte CSV' })).id
    const clientId = (await createClient(ctx.businessId, { phone: '+5357770010' })).id
    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        clientId,
        employeeId,
        serviceId,
        startAt: new Date(slotIso(DATE, '10:00')),
        durationMin: 30,
        status: 'ATTENDED',
        paidCUP: 500,
        clientMutationId: `csv-${Math.random().toString(36).slice(2, 10)}`,
      },
    })
  })

  afterAll(async () => {
    await app.close()
  })

  it('devuelve un CSV con headers y filas', async () => {
    const from = `${slotIso(DATE, '00:00')}`
    const to = `${slotIso(DATE, '23:59')}`
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/appointments.csv?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toContain('text/csv')
    expect(response.headers['content-disposition']).toContain('attachment')
    const body = response.body
    expect(body.charCodeAt(0)).toBe(0xfeff)
    expect(body).toContain('fecha,hora,cliente,telefono,empleado,servicio,duracion,estado,precio')
    expect(body).toContain('Corte CSV')
    expect(body).toContain('ATTENDED')
    expect(body).toContain('500')
  })

  it('sin token \u2192 401', async () => {
    const response = await app.inject({ method: 'GET', url: `${PREFIX}/appointments.csv?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z` })
    expect(response.statusCode).toBe(401)
  })

  it('rango inv\u00e1lido \u2192 400', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/appointments.csv?from=2026-01-02T00:00:00Z&to=2026-01-01T00:00:00Z`,
      headers,
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('VALIDATION_ERROR')
  })
})
