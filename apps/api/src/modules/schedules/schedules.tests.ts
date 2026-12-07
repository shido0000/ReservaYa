import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import {
  authHeader,
  createBusinessContext,
  createEmployee,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/schedules'

describe('Schedules', () => {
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

  it('POST crea horario a nivel negocio (employeeId null)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { dayOfWeek: 1, openTime: '09:00', closeTime: '18:00' },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().employeeId).toBeNull()
  })

  it('POST con openTime >= closeTime → 400', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { dayOfWeek: 2, openTime: '18:00', closeTime: '09:00' },
    })

    expect(response.statusCode).toBe(400)
  })

  it('POST con solapamiento para el mismo employee+día → 409', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Horario')
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { employeeId: employee.id, dayOfWeek: 3, openTime: '09:00', closeTime: '13:00' },
    })

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { employeeId: employee.id, dayOfWeek: 3, openTime: '12:00', closeTime: '17:00' },
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('CONFLICT')
  })

  it('POST sin solapamiento (día distinto) → 201', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Horario 2')

    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { employeeId: employee.id, dayOfWeek: 3, openTime: '09:00', closeTime: '13:00' },
    })
    expect(response.statusCode).toBe(201)
  })

  it('GET lista con filtro ?employeeId', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Filtro')
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { employeeId: employee.id, dayOfWeek: 4, openTime: '10:00', closeTime: '16:00' },
    })

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}?employeeId=${employee.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    const items = response.json()
    expect(items.length).toBe(1)
    expect(items[0].employeeId).toBe(employee.id)
  })

  it('PATCH actualiza rango y valida solapamiento excluyéndose a sí mismo', async () => {
    const employee = await createEmployee(ctx.businessId, 'Emp Patch')
    const created = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { employeeId: employee.id, dayOfWeek: 5, openTime: '08:00', closeTime: '12:00' },
    })
    const id = created.json().id

    const same = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${id}`,
      headers,
      payload: { openTime: '08:30' },
    })
    expect(same.statusCode).toBe(200)
    expect(same.json().openTime).toBe('08:30')

    const other = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { employeeId: employee.id, dayOfWeek: 5, openTime: '14:00', closeTime: '18:00' },
    })
    const otherId = other.json().id

    const conflict = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${otherId}`,
      headers,
      payload: { openTime: '11:00' },
    })
    expect(conflict.statusCode).toBe(409)
  })

  it('DELETE elimina el horario', async () => {
    const created = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { dayOfWeek: 6, openTime: '09:00', closeTime: '14:00' },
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
