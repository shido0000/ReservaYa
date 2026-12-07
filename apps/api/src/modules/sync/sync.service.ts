import { Prisma } from '@prisma/client'
import type {
  SyncConflictReason,
  SyncEntity,
  SyncMutationInput,
  SyncOperation,
  SyncPullResponse,
  SyncPushResponse,
} from '@reservaya/shared'
import {
  appointmentPayloadSchema,
  appointmentUpdateSchema,
  blockPayloadSchema,
  blockUpdateSchema,
  clientPayloadSchema,
  clientUpdateSchema,
  employeePayloadSchema,
  employeeUpdateSchema,
  schedulePayloadSchema,
  scheduleUpdateSchema,
  servicePayloadSchema,
  serviceUpdateSchema,
  syncIdSchema,
} from '@reservaya/shared'
import { z } from 'zod'
import { AppError, zodToDetails } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import { invalidateAvailabilityCache } from '../availability/availability.service'

type Payload = Record<string, unknown>

interface AnyDelegate {
  findUnique(args: { where: { id: string } }): Promise<Payload | null>
  create(args: { data: Payload }): Promise<Payload>
  update(args: { where: { id: string }; data: Payload }): Promise<Payload>
  delete(args: { where: { id: string } }): Promise<unknown>
}

const PAYLOAD_SCHEMAS: Record<SyncEntity, Record<SyncOperation, z.ZodTypeAny>> = {
  employee: {
    create: employeePayloadSchema,
    update: employeeUpdateSchema,
    delete: z.object({ id: syncIdSchema }),
  },
  service: {
    create: servicePayloadSchema,
    update: serviceUpdateSchema,
    delete: z.object({ id: syncIdSchema }),
  },
  client: {
    create: clientPayloadSchema,
    update: clientUpdateSchema,
    delete: z.object({ id: syncIdSchema }),
  },
  appointment: {
    create: appointmentPayloadSchema,
    update: appointmentUpdateSchema,
    delete: z.object({ id: syncIdSchema }),
  },
  block: {
    create: blockPayloadSchema,
    update: blockUpdateSchema,
    delete: z.object({ id: syncIdSchema }),
  },
  schedule: {
    create: schedulePayloadSchema,
    update: scheduleUpdateSchema,
    delete: z.object({ id: syncIdSchema }),
  },
}

const ENTITIES_WITH_UPDATED_AT = new Set<SyncEntity>([
  'employee',
  'service',
  'client',
  'appointment',
  'schedule',
])

const DATE_FIELDS = new Set(['startAt', 'endAt'])

export function parseMutationPayload(
  entity: SyncEntity,
  operation: SyncOperation,
  payload: unknown,
): Payload {
  const schema = PAYLOAD_SCHEMAS[entity][operation]
  const result = schema.safeParse(payload)
  if (!result.success) {
    throw AppError.validation(
      `Payload inv\u00e1lido para ${operation} de ${entity}`,
      zodToDetails(result.error),
    )
  }
  return result.data as Payload
}

function getDelegate(tx: Prisma.TransactionClient, entity: SyncEntity): AnyDelegate {
  const table = {
    employee: tx.employee,
    service: tx.service,
    client: tx.client,
    appointment: tx.appointment,
    block: tx.block,
    schedule: tx.schedule,
  }[entity]
  return table as unknown as AnyDelegate
}

function toStorageData(
  payload: Payload,
  clientMutationId: string,
  entity: SyncEntity,
): Payload {
  const data: Payload = {}
  for (const [key, value] of Object.entries(payload)) {
    data[key] = DATE_FIELDS.has(key) && typeof value === 'string' ? new Date(value) : value
  }
  if (entity === 'appointment') {
    data.clientMutationId = clientMutationId
  }
  return data
}

function serializeRecord(record: Payload | null): Payload | null {
  if (!record) return null
  const result: Payload = {}
  for (const [key, value] of Object.entries(record)) {
    result[key] = value instanceof Date ? value.toISOString() : value
  }
  return result
}

function mapPrismaError(error: unknown): SyncConflictReason | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return 'duplicate'
    if (error.code === 'P2003') return 'invalid_reference'
  }
  return null
}

type MutationOutcome =
  | { kind: 'applied'; serverId: string; status: 'applied' | 'already_applied' }
  | {
      kind: 'conflict'
      clientMutationId: string
      reason: SyncConflictReason
      serverState: Payload | null
    }

async function applyMutation(
  tx: Prisma.TransactionClient,
  businessId: string,
  mutation: SyncMutationInput,
  parsedPayload: Payload,
): Promise<MutationOutcome> {
  const delegate = getDelegate(tx, mutation.entity)
  const id = parsedPayload.id as string
  const hasUpdatedAt = ENTITIES_WITH_UPDATED_AT.has(mutation.entity)
  const mutationUpdatedAt = new Date(mutation.updatedAt)
  const data = toStorageData(parsedPayload, mutation.clientMutationId, mutation.entity)
  delete data.id

  if (mutation.operation === 'delete') {
    const existing = await delegate.findUnique({ where: { id } })
    if (!existing) {
      return { kind: 'applied', serverId: id, status: 'applied' }
    }
    if (existing.businessId !== businessId) {
      return {
        kind: 'conflict',
        clientMutationId: mutation.clientMutationId,
        reason: 'id_exists_in_other_business',
        serverState: null,
      }
    }
    await delegate.delete({ where: { id } })
    return { kind: 'applied', serverId: id, status: 'applied' }
  }

  const existing = await delegate.findUnique({ where: { id } })

  if (existing && existing.businessId !== businessId) {
    return {
      kind: 'conflict',
      clientMutationId: mutation.clientMutationId,
      reason: 'id_exists_in_other_business',
      serverState: null,
    }
  }

  if (hasUpdatedAt && existing) {
    const serverUpdatedAt = existing.updatedAt instanceof Date ? existing.updatedAt : null
    if (serverUpdatedAt && serverUpdatedAt.getTime() > mutationUpdatedAt.getTime()) {
      await tx.auditLog.create({
        data: {
          businessId,
          action: 'SYNC_CONFLICT',
          entity: mutation.entity,
          entityId: id,
          payload: {
            clientMutationId: mutation.clientMutationId,
            operation: mutation.operation,
            reason: 'stale_update',
            serverUpdatedAt: serverUpdatedAt.toISOString(),
            mutationUpdatedAt: mutationUpdatedAt.toISOString(),
          } as never,
        },
      })
      return {
        kind: 'conflict',
        clientMutationId: mutation.clientMutationId,
        reason: 'stale_update',
        serverState: serializeRecord(existing),
      }
    }
  }

  try {
    if (existing) {
      const updateData = hasUpdatedAt ? { ...data, updatedAt: mutationUpdatedAt } : { ...data }
      await delegate.update({ where: { id }, data: updateData })
    } else {
      const createData = hasUpdatedAt
        ? { ...data, id, businessId, updatedAt: mutationUpdatedAt }
        : { ...data, id, businessId }
      await delegate.create({ data: createData })
    }
  } catch (error) {
    const reason = mapPrismaError(error)
    if (reason) {
      return {
        kind: 'conflict',
        clientMutationId: mutation.clientMutationId,
        reason,
        serverState: null,
      }
    }
    throw error
  }

  return { kind: 'applied', serverId: id, status: 'applied' }
}

export async function push(
  businessId: string,
  mutations: SyncMutationInput[],
): Promise<SyncPushResponse> {
  const applied: SyncPushResponse['applied'] = []
  const conflicts: SyncPushResponse['conflicts'] = []

  for (const mutation of mutations) {
    const parsedPayload = parseMutationPayload(
      mutation.entity,
      mutation.operation,
      mutation.payload,
    )

    const replay = await prisma.syncQueue.findUnique({
      where: {
        businessId_clientMutationId: {
          businessId,
          clientMutationId: mutation.clientMutationId,
        },
      },
    })

    if (replay) {
      const replayPayload = replay.payload as Payload | null
      applied.push({
        clientMutationId: mutation.clientMutationId,
        serverId: typeof replayPayload?.id === 'string' ? replayPayload.id : null,
        status: 'already_applied',
      })
      continue
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const result = await applyMutation(tx, businessId, mutation, parsedPayload)
      if (result.kind === 'applied' && (mutation.entity === 'appointment' || mutation.entity === 'block' || mutation.entity === 'schedule')) {
        invalidateAvailabilityCache(businessId)
      }
      if (result.kind === 'applied') {
        await tx.syncQueue.create({
          data: {
            businessId,
            clientMutationId: mutation.clientMutationId,
            entity: mutation.entity,
            operation: mutation.operation,
            payload: mutation.payload as Prisma.InputJsonValue,
            appliedAt: new Date(),
          },
        })
      }
      return result
    })

    if (outcome.kind === 'applied') {
      applied.push({
        clientMutationId: mutation.clientMutationId,
        serverId: outcome.serverId,
        status: outcome.status,
      })
    } else {
      conflicts.push({
        clientMutationId: outcome.clientMutationId,
        reason: outcome.reason,
        serverState: outcome.serverState,
      })
    }
  }

  return { applied, conflicts }
}

function cursorFilter(
  businessId: string,
  cursor: Date | null,
  hasUpdatedAt: boolean,
): { businessId: string; AND?: Payload[] } {
  if (!cursor) return { businessId }
  const comparison = hasUpdatedAt
    ? { OR: [{ updatedAt: { gt: cursor } }, { createdAt: { gt: cursor } }] }
    : { createdAt: { gt: cursor } }
  return { businessId, AND: [comparison] }
}

export async function pull(businessId: string, since?: string): Promise<SyncPullResponse> {
  const cursor = since ? new Date(since) : null

  const [employees, services, clients, appointments, blocks, schedules] = await Promise.all([
    prisma.employee.findMany({ where: cursorFilter(businessId, cursor, true) }),
    prisma.service.findMany({ where: cursorFilter(businessId, cursor, true) }),
    prisma.client.findMany({ where: cursorFilter(businessId, cursor, true) }),
    prisma.appointment.findMany({ where: cursorFilter(businessId, cursor, true) }),
    prisma.block.findMany({ where: cursorFilter(businessId, cursor, false) }),
    prisma.schedule.findMany({ where: cursorFilter(businessId, cursor, true) }),
  ])

  const changes = JSON.parse(
    JSON.stringify({ employees, services, clients, appointments, blocks, schedules }),
  ) as SyncPullResponse['changes']

  return {
    changes,
    serverTime: new Date().toISOString(),
  }
}
