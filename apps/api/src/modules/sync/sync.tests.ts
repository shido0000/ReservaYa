import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { SyncPushResponse } from '@reservaya/shared'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/sync'

function iso(offsetMs: number) {
  return new Date(Date.now() + offsetMs).toISOString()
}

function mutationId(label: string) {
  return `mut-${label}-${Math.random().toString(36).slice(2, 12)}`
}

describe('Sync', () => {
  let app: FastifyInstance
  let a: BusinessContext
  let b: BusinessContext
  let tokenA: string
  let tokenB: string

  beforeAll(async () => {
    app = await buildApp()
    a = await createBusinessContext()
    b = await createBusinessContext()
    tokenA = tokenFor(app, a)
    tokenB = tokenFor(app, b)
  })

  afterAll(async () => {
    await app.close()
  })

  async function push(token: string, mutations: unknown[]) {
    return app.inject({
      method: 'POST',
      url: `${PREFIX}/push`,
      headers: authHeader(token),
      payload: { mutations },
    })
  }

  it('push create de employee aplica y registra en SyncQueue', async () => {
    const id = `emp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const response = await push(tokenA, [
      {
        clientMutationId: mutationId('create-emp'),
        entity: 'employee',
        operation: 'create',
        payload: { id, name: 'Barbero Sync', color: '#10B981', isActive: true },
        updatedAt: iso(-1000),
      },
    ])

    expect(response.statusCode).toBe(200)
    const body = response.json() as SyncPushResponse
    expect(body.applied).toHaveLength(1)
    expect(body.applied[0].serverId).toBe(id)
    expect(body.applied[0].status).toBe('applied')
    expect(body.conflicts).toHaveLength(0)

    const employee = await prisma.employee.findUnique({ where: { id } })
    expect(employee?.businessId).toBe(a.businessId)
    expect(employee?.name).toBe('Barbero Sync')

    const queued = await prisma.syncQueue.findFirst({
      where: { businessId: a.businessId, entity: 'employee' },
    })
    expect(queued).not.toBeNull()
  })

  it('push es idempotente por clientMutationId', async () => {
    const clientMutationId = mutationId('replay')
    const id = `svc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const mutation = {
      clientMutationId,
      entity: 'service',
      operation: 'create',
      payload: {
        id,
        name: 'Corte Sync',
        durationMin: 30,
        priceCUP: 500,
        priceUSD: 2,
        isActive: true,
      },
      updatedAt: iso(-1000),
    }

    const first = await push(tokenA, [mutation])
    expect(first.statusCode).toBe(200)
    const firstBody = first.json() as SyncPushResponse
    expect(firstBody.applied[0].status).toBe('applied')

    const second = await push(tokenA, [mutation])
    expect(second.statusCode).toBe(200)
    const secondBody = second.json() as SyncPushResponse
    expect(secondBody.applied[0].status).toBe('already_applied')
    expect(secondBody.applied[0].serverId).toBe(id)

    const count = await prisma.service.count({ where: { id } })
    expect(count).toBe(1)
  })

  it('push update respeta LWW: mutación más nueva gana y fija updatedAt', async () => {
    const id = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await push(tokenA, [
      {
        clientMutationId: mutationId('create-cli'),
        entity: 'client',
        operation: 'create',
        payload: { id, name: 'Cliente Original', phone: '+5350000001', tags: [] },
        updatedAt: iso(-5000),
      },
    ])

    const newerUpdatedAt = iso(-1000)
    const response = await push(tokenA, [
      {
        clientMutationId: mutationId('update-cli'),
        entity: 'client',
        operation: 'update',
        payload: { id, name: 'Cliente Editado' },
        updatedAt: newerUpdatedAt,
      },
    ])

    expect(response.statusCode).toBe(200)
    expect((response.json() as SyncPushResponse).conflicts).toHaveLength(0)

    const client = await prisma.client.findUnique({ where: { id } })
    expect(client?.name).toBe('Cliente Editado')
    expect(client?.updatedAt.toISOString()).toBe(newerUpdatedAt)
  })

  it('push update con updatedAt más vieja → conflicto stale_update y no aplica', async () => {
    const id = `emp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await push(tokenA, [
      {
        clientMutationId: mutationId('lww-create'),
        entity: 'employee',
        operation: 'create',
        payload: { id, name: 'Versión Servidor', color: '#3B82F6', isActive: true },
        updatedAt: iso(-2000),
      },
    ])

    const response = await push(tokenA, [
      {
        clientMutationId: mutationId('lww-stale'),
        entity: 'employee',
        operation: 'update',
        payload: { id, name: 'Versión Vieja' },
        updatedAt: iso(-8000),
      },
    ])

    expect(response.statusCode).toBe(200)
    const body = response.json() as SyncPushResponse
    expect(body.applied).toHaveLength(0)
    expect(body.conflicts).toHaveLength(1)
    expect(body.conflicts[0].reason).toBe('stale_update')
    expect((body.conflicts[0].serverState as Record<string, unknown>).name).toBe(
      'Versión Servidor',
    )

    const employee = await prisma.employee.findUnique({ where: { id } })
    expect(employee?.name).toBe('Versión Servidor')

    const conflictLog = await prisma.auditLog.findFirst({
      where: { businessId: a.businessId, action: 'SYNC_CONFLICT', entityId: id },
    })
    expect(conflictLog).not.toBeNull()
  })

  it('push delete es idempotente y borra el registro del propio business', async () => {
    const id = `svc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await push(tokenA, [
      {
        clientMutationId: mutationId('del-create'),
        entity: 'service',
        operation: 'create',
        payload: { id, name: 'Para Borrar', durationMin: 20, priceCUP: 300, priceUSD: 1 },
        updatedAt: iso(-2000),
      },
    ])

    const missing = await push(tokenA, [
      {
        clientMutationId: mutationId('del-missing'),
        entity: 'service',
        operation: 'delete',
        payload: { id: 'no-existe-123' },
        updatedAt: iso(-1000),
      },
    ])
    expect((missing.json() as SyncPushResponse).applied[0].status).toBe('applied')

    const deleted = await push(tokenA, [
      {
        clientMutationId: mutationId('del-real'),
        entity: 'service',
        operation: 'delete',
        payload: { id },
        updatedAt: iso(-1000),
      },
    ])
    expect((deleted.json() as SyncPushResponse).applied[0].status).toBe('applied')
    expect(await prisma.service.count({ where: { id } })).toBe(0)
  })

  it('push create con id de otro business → conflicto id_exists_in_other_business', async () => {
    const id = `emp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await push(tokenA, [
      {
        clientMutationId: mutationId('cross-a'),
        entity: 'employee',
        operation: 'create',
        payload: { id, name: 'De A', color: '#3B82F6', isActive: true },
        updatedAt: iso(-1000),
      },
    ])

    const response = await push(tokenB, [
      {
        clientMutationId: mutationId('cross-b'),
        entity: 'employee',
        operation: 'create',
        payload: { id, name: 'Intento de B', color: '#EF4444', isActive: true },
        updatedAt: iso(-500),
      },
    ])

    const body = response.json() as SyncPushResponse
    expect(body.applied).toHaveLength(0)
    expect(body.conflicts[0].reason).toBe('id_exists_in_other_business')
  })

  it('push appointment con referencias inválidas → conflicto invalid_reference', async () => {
    const id = `apt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const response = await push(tokenA, [
      {
        clientMutationId: mutationId('apt-bad-ref'),
        entity: 'appointment',
        operation: 'create',
        payload: {
          id,
          clientId: 'cliente-inexistente',
          employeeId: 'empleado-inexistente',
          serviceId: 'servicio-inexistente',
          startAt: iso(3_600_000),
          durationMin: 30,
          status: 'PENDING',
          priceCUP: 500,
          priceUSD: 2,
        },
        updatedAt: iso(-1000),
      },
    ])

    const body = response.json() as SyncPushResponse
    expect(body.applied).toHaveLength(0)
    expect(body.conflicts[0].reason).toBe('invalid_reference')
  })

  it('push block aplica sin LWW (no tiene updatedAt)', async () => {
    const id = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const response = await push(tokenA, [
      {
        clientMutationId: mutationId('blk-create'),
        entity: 'block',
        operation: 'create',
        payload: {
          id,
          employeeId: null,
          startAt: iso(7_200_000),
          endAt: iso(9_000_000),
          reason: 'Almuerzo',
        },
        updatedAt: iso(-1000),
      },
    ])

    const body = response.json() as SyncPushResponse
    expect(body.conflicts).toHaveLength(0)
    expect(body.applied[0].serverId).toBe(id)
    expect(await prisma.block.count({ where: { id } })).toBe(1)
  })

  it('pull devuelve solo registros del business con updatedAt > since', async () => {
    const id = `sch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await push(tokenA, [
      {
        clientMutationId: mutationId('sch-create'),
        entity: 'schedule',
        operation: 'create',
        payload: {
          id,
          employeeId: null,
          dayOfWeek: 1,
          openTime: '09:00',
          closeTime: '18:00',
          isActive: true,
        },
        updatedAt: iso(-1000),
      },
    ])

    const pastSince = encodeURIComponent(new Date(Date.now() - 86_400_000).toISOString())
    const all = await app.inject({
      method: 'GET',
      url: `${PREFIX}/pull?since=${pastSince}`,
      headers: authHeader(tokenA),
    })

    expect(all.statusCode).toBe(200)
    const allBody = all.json()
    expect(Array.isArray(allBody.changes.employees)).toBe(true)
    expect(allBody.changes.schedules.some((s: { id: string }) => s.id === id)).toBe(true)
    expect(typeof allBody.serverTime).toBe('string')

    const futureSince = encodeURIComponent(new Date(Date.now() + 3_600_000).toISOString())
    const none = await app.inject({
      method: 'GET',
      url: `${PREFIX}/pull?since=${futureSince}`,
      headers: authHeader(tokenA),
    })
    const noneBody = none.json()
    expect(noneBody.changes.schedules).toHaveLength(0)
    expect(noneBody.changes.employees).toHaveLength(0)
  })

  it('pull sin since devuelve la estructura completa de cambios', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/pull`,
      headers: authHeader(tokenB),
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.changes).toHaveProperty('employees')
    expect(body.changes).toHaveProperty('services')
    expect(body.changes).toHaveProperty('clients')
    expect(body.changes).toHaveProperty('appointments')
    expect(body.changes).toHaveProperty('blocks')
    expect(body.changes).toHaveProperty('schedules')
  })

  it('aislamiento: un business no ve los cambios de otro', async () => {
    const id = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await push(tokenA, [
      {
        clientMutationId: mutationId('iso-create'),
        entity: 'client',
        operation: 'create',
        payload: { id, name: 'Solo de A', phone: '+5350000002', tags: [] },
        updatedAt: iso(-1000),
      },
    ])

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/pull`,
      headers: authHeader(tokenB),
    })

    const body = response.json()
    expect(body.changes.clients.some((c: { id: string }) => c.id === id)).toBe(false)
    expect(
      body.changes.clients.every(
        (c: { businessId: string }) => c.businessId === b.businessId,
      ),
    ).toBe(true)
  })

  it('push con payload inválido → 400 VALIDATION_ERROR', async () => {
    const response = await push(tokenA, [
      {
        clientMutationId: mutationId('bad-payload'),
        entity: 'employee',
        operation: 'create',
        payload: { id: 'x', name: '' },
        updatedAt: iso(-1000),
      },
    ])

    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('VALIDATION_ERROR')
  })

  it('sync sin negocio activo en el token → 403', async () => {
    const user = await prisma.user.create({
      data: {
        email: `sync-nobiz-${Date.now()}@test.cu`,
        passwordHash: 'test-hash',
        name: 'Sin Negocio Sync',
      },
    })
    const bareToken = tokenFor(app, { userId: user.id, businessId: '', role: 'OWNER' })

    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}/pull`,
      headers: authHeader(bareToken),
    })

    expect(response.statusCode).toBe(403)
  })
})
