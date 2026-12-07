import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import {
  authHeader,
  createBusinessContext,
  createEmployee,
  nextWeekdayUtc,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/blocks'
const DATE = nextWeekdayUtc(3)

describe('Blocks', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let headers: Record<string, string>

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    headers = authHeader(tokenFor(app, ctx))
  })

  afterAll(async () => {
    await app.close()
  })

  it('POST crea bloque y devuelve 201', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        employeeId: null,
        startAt: `${DATE}T12:00:00.000Z`,
        endAt: `${DATE}T13:00:00.000Z`,
        reason: 'Almuerzo',
      },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().reason).toBe('Almuerzo')
  })

  it('POST con startAt >= endAt → 400', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        startAt: `${DATE}T15:00:00.000Z`,
        endAt: `${DATE}T14:00:00.000Z`,
        reason: 'Inválido',
      },
    })

    expect(response.statusCode).toBe(400)
  })

  it('POST con solapamiento para el mismo employee → 409', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Bloques')
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        employeeId: employee.id,
        startAt: `${DATE}T08:00:00.000Z`,
        endAt: `${DATE}T09:00:00.000Z`,
        reason: 'Capacitación',
      },
    })

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        employeeId: employee.id,
        startAt: `${DATE}T08:30:00.000Z`,
        endAt: `${DATE}T09:30:00.000Z`,
        reason: 'Se solapa',
      },
    })

    expect(response.statusCode).toBe(409)
  })

  it('GET filtra por from/to y employeeId', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Filtro Bloques')
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        employeeId: employee.id,
        startAt: `${DATE}T16:00:00.000Z`,
        endAt: `${DATE}T17:00:00.000Z`,
        reason: 'Personal',
      },
    })

    const filtered = await app.inject({
      method: 'GET',
      url: `${PREFIX}?employeeId=${employee.id}&from=${DATE}T00:00:00.000Z&to=${DATE}T23:59:59.000Z`,
      headers,
    })
    expect(filtered.statusCode).toBe(200)
    expect(filtered.json()).toHaveLength(1)
  })

  it('DELETE elimina el bloque', async () => {
    const created = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: {
        startAt: `${DATE}T18:00:00.000Z`,
        endAt: `${DATE}T19:00:00.000Z`,
        reason: 'Temporal',
      },
    })
    const id = created.json().id

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().deleted).toBe(true)
  })
})
