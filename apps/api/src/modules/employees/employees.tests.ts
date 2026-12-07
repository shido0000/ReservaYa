import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createEmployee,
  tokenFor,
  upgradeToPro,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/employees'

describe('Employees', () => {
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

  it('POST crea empleado y devuelve 201', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Carlos', color: '#3B82F6' },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json().name).toBe('Carlos')
    expect(response.json().businessId).toBe(ctx.businessId)
  })

  it('POST con color inválido → 400', async () => {
    const response = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Malo', color: 'azul' },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('VALIDATION_ERROR')
  })

  it('GET lista paginado con filtro isActive', async () => {
    await app.inject({
      method: 'POST',
      url: PREFIX,
      headers,
      payload: { name: 'Ana', color: '#10B981', isActive: false },
    })

    const all = await app.inject({ method: 'GET', url: `${PREFIX}?page=1&pageSize=1`, headers })
    expect(all.statusCode).toBe(200)
    const body = all.json()
    expect(body.pageSize).toBe(1)
    expect(body.items).toHaveLength(1)
    expect(body.total).toBeGreaterThanOrEqual(2)

    const active = await app.inject({ method: 'GET', url: `${PREFIX}?isActive=true`, headers })
    expect(active.json().items.every((e: { isActive: boolean }) => e.isActive)).toBe(true)
  })

  it('GET :id de otro business → 404 (aislamiento)', async () => {
    const foreign = await createEmployee(other.businessId, 'De Otro Negocio')

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/${foreign.id}`,
      headers,
    })

    expect(response.statusCode).toBe(404)
  })

  it('PATCH actualiza nombre y color', async () => {
    const employee = await createEmployee(ctx.businessId)

    const response = await app.inject({
      method: 'PATCH',
      url: `${PREFIX}/${employee.id}`,
      headers,
      payload: { name: 'Editado', color: '#F59E0B' },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().name).toBe('Editado')
    expect(response.json().color).toBe('#F59E0B')
  })

  it('DELETE sin citas hace hard delete', async () => {
    const employee = await createEmployee(ctx.businessId)

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${employee.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().deleted).toBe(true)
    expect(await prisma.employee.count({ where: { id: employee.id } })).toBe(0)
  })

  it('DELETE con citas hace soft delete (isActive=false)', async () => {
    const employee = await createEmployee(ctx.businessId, 'Con Citas')
    const service = await prisma.service.create({
      data: { businessId: ctx.businessId, name: 'S', durationMin: 30 },
    })
    const client = await prisma.client.create({
      data: { businessId: ctx.businessId, name: 'C', phone: '+5355550001', tags: [] },
    })
    await prisma.appointment.create({
      data: {
        businessId: ctx.businessId,
        employeeId: employee.id,
        serviceId: service.id,
        clientId: client.id,
        startAt: new Date(Date.now() + 86_400_000),
        durationMin: 30,
        clientMutationId: `soft-del-${Math.random().toString(36).slice(2, 12)}`,
      },
    })

    const response = await app.inject({
      method: 'DELETE',
      url: `${PREFIX}/${employee.id}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    const after = await prisma.employee.findUnique({ where: { id: employee.id } })
    expect(after?.isActive).toBe(false)
  })

  it('límite FREE: no permite el empleado #2', async () => {
    const free = await createBusinessContext()
    const freeHeaders = authHeader(tokenFor(app, free))

    const first = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers: freeHeaders,
      payload: { name: 'Primero' },
    })
    expect(first.statusCode).toBe(201)

    const second = await app.inject({
      method: 'POST',
      url: PREFIX,
      headers: freeHeaders,
      payload: { name: 'Segundo' },
    })

    expect(second.statusCode).toBe(403)
    expect(second.json().error.code).toBe('PLAN_LIMIT_REACHED')
  })

  it('sin token → 401', async () => {
    const response = await app.inject({ method: 'GET', url: PREFIX })
    expect(response.statusCode).toBe(401)
  })
})
