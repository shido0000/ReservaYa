import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../app'
import { prisma } from '../lib/prisma'
import {
  authHeader,
  createActivationCode,
  createBusinessContext,
  createBusinessSchedules,
  createEmployee,
  createService,
  nextWeekdayUtc,
  slotIso,
  tokenFor,
  type BusinessContext,
} from '../test/helpers'

/**
 * Auditoría de concurrencia: transacciones SERIALIZABLE + claims atómicos.
 */
describe('Concurrencia', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let token: string
  let employeeId: string
  let serviceId: string
  let date: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext({ plan: 'PRO' })
    token = tokenFor(app, ctx)
    employeeId = (await createEmployee(ctx.businessId)).id
    serviceId = (await createService(ctx.businessId)).id
    await createBusinessSchedules(ctx.businessId)
    date = nextWeekdayUtc(2)
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('10 citas simultáneas al mismo slot → exactamente 1 creada y 9 con 409', async () => {
    const startAt = slotIso(date, '10:00')
    const attempts = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        app.inject({
          method: 'POST',
          url: '/api/v1/appointments',
          headers: authHeader(token),
          payload: {
            employeeId,
            serviceId,
            startAt,
            client: { name: `Cliente ${i}`, phone: `+53 5000000${i}${i}` },
            clientMutationId: `conc-${startAt}-${i}-${Math.random().toString(36).slice(2, 8)}`,
          },
        }),
      ),
    )

    const created = attempts.filter((res) => res.statusCode === 201)
    const conflicts = attempts.filter((res) => res.statusCode === 409)
    expect(created).toHaveLength(1)
    expect(conflicts).toHaveLength(9)
    expect(conflicts.every((res) => res.json().error.code === 'SLOT_OCCUPIED')).toBe(true)

    const inDb = await prisma.appointment.count({
      where: { businessId: ctx.businessId, startAt: new Date(startAt), employeeId },
    })
    expect(inDb).toBe(1)
  })

  it('10 reservas públicas simultáneas al mismo slot → 1 creada, 9 SLOT_OCCUPIED', async () => {
    const token = await prisma.publicBookingToken.findUnique({ where: { businessId: ctx.businessId } })
    const startAt = slotIso(date, '15:00')
    const attempts = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        app.inject({
          method: 'POST',
          url: `/api/v1/public/${token?.slug}/book`,
          // IPs distintas para no chocar con el rate limit de la ruta (5/min)
          remoteAddress: `10.10.0.${i + 1}`,
          payload: {
            clientName: `Público ${i}`,
            clientPhone: `+53 5110000${i}${i}`,
            serviceId,
            employeeId,
            startAt,
            honeypot: '',
          },
        }),
      ),
    )
    const created = attempts.filter((res) => res.statusCode === 201)
    const conflicts = attempts.filter((res) => res.statusCode === 409)
    expect(created).toHaveLength(1)
    expect(conflicts).toHaveLength(9)
    expect(conflicts.every((res) => res.json().error.code === 'SLOT_OCCUPIED')).toBe(true)
  })

  it('activar el mismo código 2 veces en paralelo → solo 1 funciona', async () => {
    const code = await createActivationCode('PRO', 30)
    const results = await Promise.allSettled([
      app.inject({
        method: 'POST',
        url: '/api/v1/subscriptions/activate',
        headers: authHeader(token),
        payload: { code: code.code },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/subscriptions/activate',
        headers: authHeader(token),
        payload: { code: code.code },
      }),
    ])
    const responses = results.map((r) =>
      r.status === 'fulfilled' ? r.value.statusCode : 0,
    )
    const success = responses.filter((code_) => code_ === 200 || code_ === 201)
    const failed = responses.filter((code_) => code_ === 409 || code_ === 410)
    expect(success).toHaveLength(1)
    expect(failed).toHaveLength(1)

    const subscriptionCount = await prisma.subscription.count({
      where: { activationCodeId: code.id },
    })
    expect(subscriptionCount).toBe(1)
  })
})
