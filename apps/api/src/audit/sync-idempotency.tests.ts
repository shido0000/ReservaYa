import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../app'
import { prisma } from '../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  createBusinessSchedules,
  createClient,
  tokenFor,
  type BusinessContext,
} from '../test/helpers'

/**
 * Auditoría de idempotencia y sincronización:
 * - POST /sync/push no aplica dos veces la misma mutación (clientMutationId)
 * - POST /appointments es idempotente por clientMutationId (replay devuelve la cita)
 * - GET /sync/pull filtra por businessId
 * - Los conflictos LWW (stale_update) se registran en AuditLog
 */
describe('Idempotencia y sync', () => {
  let app: FastifyInstance
  let ctxA: BusinessContext
  let ctxB: BusinessContext
  let tokenA: string
  let tokenB: string
  const mutationId = `sync-${Math.random().toString(36).slice(2, 12)}`

  beforeAll(async () => {
    app = await buildApp()
    ctxA = await createBusinessContext({ plan: 'PRO' })
    ctxB = await createBusinessContext({ plan: 'PRO' })
    await createBusinessSchedules(ctxA.businessId)
    tokenA = tokenFor(app, ctxA)
    tokenB = tokenFor(app, ctxB)
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('misma mutación enviada 3 veces → 1 registro y 2 replays already_applied', async () => {
    const payload = {
      mutations: [
        {
          entity: 'client',
          operation: 'create',
          clientMutationId: mutationId,
          updatedAt: new Date().toISOString(),
          payload: {
            id: `cl-sync-${Math.random().toString(36).slice(2, 10)}`,
            name: 'Cliente Sync',
            phone: '+53 55500011',
          },
        },
      ],
    }

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: authHeader(tokenA),
      payload,
    })
    expect(first.statusCode).toBe(200)
    expect(first.json().applied[0].status).toBe('applied')

    for (let i = 0; i < 2; i++) {
      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/sync/push',
        headers: authHeader(tokenA),
        payload,
      })
      expect(replay.statusCode).toBe(200)
      expect(replay.json().applied[0].status).toBe('already_applied')
    }

    // 1 solo registro en SyncQueue y 1 solo cliente
    const queueRows = await prisma.syncQueue.count({
      where: { businessId: ctxA.businessId, clientMutationId: mutationId },
    })
    expect(queueRows).toBe(1)
    const clients = await prisma.client.findMany({
      where: { businessId: ctxA.businessId, phone: '+53 55500011' },
    })
    expect(clients).toHaveLength(1)
  })

  it('POST /appointments con clientMutationId repetido → devuelve la cita existente (idempotente)', async () => {
    const clientA = await createClient(ctxA.businessId)
    const employee = await prisma.employee.create({
      data: { businessId: ctxA.businessId, name: 'Emp Idem', color: '#3B82F6', isActive: true },
    })
    const service = await prisma.service.create({
      data: {
        businessId: ctxA.businessId,
        name: 'Serv Idem',
        durationMin: 30,
        priceCUP: 500,
        priceUSD: 2,
        isActive: true,
      },
    })
    const body = {
      clientId: clientA.id,
      employeeId: employee.id,
      serviceId: service.id,
      startAt: '2032-03-01T10:00:00.000Z',
      clientMutationId: 'idem-appointment-1',
    }

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments',
      headers: authHeader(tokenA),
      payload: body,
    })
    expect(first.statusCode).toBe(201)

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/appointments',
      headers: authHeader(tokenA),
      payload: body,
    })
    expect(replay.statusCode).toBe(201)
    expect(replay.json().id).toBe(first.json().id)

    const count = await prisma.appointment.count({
      where: { businessId: ctxA.businessId, clientMutationId: 'idem-appointment-1' },
    })
    expect(count).toBe(1)
  })

  it('GET /sync/pull solo devuelve datos del negocio del token', async () => {
    await createClient(ctxB.businessId, { name: 'Cliente B', phone: `+53 5770000${Math.floor(Math.random() * 10)}` })

    const pullA = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/pull',
      headers: authHeader(tokenA),
    })
    expect(pullA.statusCode).toBe(200)
    const changesA = pullA.json().changes
    const clientNamesA: string[] = changesA.clients.map((c: { name: string }) => c.name)
    expect(clientNamesA).toContain('Cliente Sync')
    expect(clientNamesA).not.toContain('Cliente B')

    const pullB = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/pull',
      headers: authHeader(tokenB),
    })
    const changesB = pullB.json().changes
    const clientNamesB: string[] = changesB.clients.map((c: { name: string }) => c.name)
    expect(clientNamesB).toContain('Cliente B')
    expect(clientNamesB).not.toContain('Cliente Sync')
  })

  it('conflicto LWW (stale_update) → registrado en AuditLog con SYNC_CONFLICT', async () => {
    const client = await prisma.client.findFirst({
      where: { businessId: ctxA.businessId, phone: '+53 55500011' },
    })
    expect(client).not.toBeNull()

    // Mutación con updatedAt anterior a la del servidor → stale_update
    const staleUpdatedAt = new Date(Date.now() - 60_000).toISOString()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: authHeader(tokenA),
      payload: {
        mutations: [
          {
            entity: 'client',
            operation: 'update',
            clientMutationId: `lww-${Math.random().toString(36).slice(2, 10)}`,
            updatedAt: staleUpdatedAt,
            payload: {
              id: client!.id,
              name: 'Nombre Viejo',
            },
          },
        ],
      },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().conflicts[0].reason).toBe('stale_update')

    const audit = await prisma.auditLog.findFirst({
      where: { businessId: ctxA.businessId, action: 'SYNC_CONFLICT', entityId: client!.id },
      orderBy: { createdAt: 'desc' },
    })
    expect(audit).not.toBeNull()
    expect((audit!.payload as { reason?: string }).reason).toBe('stale_update')
  })

  it('push de mutación con id de otro negocio → conflicto sin filtrar datos', async () => {
    const clientB = await createClient(ctxB.businessId, {
      name: 'Cliente Secreto B',
      phone: `+53 5880000${Math.floor(Math.random() * 10)}`,
    })
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: authHeader(tokenA),
      payload: {
        mutations: [
          {
            entity: 'client',
            operation: 'update',
            clientMutationId: `cross-${Math.random().toString(36).slice(2, 10)}`,
            updatedAt: new Date().toISOString(),
            payload: { id: clientB.id, name: 'Hackeado' },
          },
        ],
      },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.conflicts[0].reason).toBe('id_exists_in_other_business')
    expect(body.conflicts[0].serverState).toBeNull()
    // El nombre de B no se filtró
    expect(JSON.stringify(body)).not.toContain('Cliente Secreto B')
  })
})
