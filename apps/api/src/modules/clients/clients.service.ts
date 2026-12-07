import { Prisma } from '@prisma/client'
import { AppError } from '../../lib/errors'
import type { Paginated } from '../../lib/pagination'
import { paginated } from '../../lib/pagination'
import { prisma } from '../../lib/prisma'
import type { CreateClientInput, UpdateClientInput } from './clients.schemas'

const ACTIVE_FUTURE_STATUSES = ['PENDING', 'CONFIRMED'] as const

export async function list(
  businessId: string,
  options: { q?: string; skip: number; take: number; page: number; pageSize: number },
): Promise<Paginated<unknown>> {
  const where: Prisma.ClientWhereInput = {
    businessId,
    ...(options.q
      ? {
          OR: [
            { name: { contains: options.q, mode: 'insensitive' as const } },
            { phone: { contains: options.q } },
          ],
        }
      : {}),
  }

  const [items, total] = await Promise.all([
    prisma.client.findMany({
      where,
      skip: options.skip,
      take: options.take,
      orderBy: { name: 'asc' },
    }),
    prisma.client.count({ where }),
  ])

  return paginated(items, total, options.page, options.pageSize)
}

export async function get(businessId: string, id: string) {
  const client = await prisma.client.findFirst({ where: { id, businessId } })
  if (!client) throw AppError.notFound('Cliente no encontrado')
  return client
}

export async function getWithHistory(businessId: string, id: string) {
  const client = await get(businessId, id)

  const [lastAppointments, total, completed, noShows, revenueAgg] = await Promise.all([
    prisma.appointment.findMany({
      where: { clientId: id, businessId },
      orderBy: { startAt: 'desc' },
      take: 10,
      include: { employee: true, service: true },
    }),
    prisma.appointment.count({ where: { clientId: id, businessId } }),
    prisma.appointment.count({
      where: { clientId: id, businessId, status: 'ATTENDED' },
    }),
    prisma.appointment.count({
      where: { clientId: id, businessId, status: 'NO_SHOW' },
    }),
    prisma.appointment.aggregate({
      where: { clientId: id, businessId, status: 'ATTENDED' },
      _sum: { paidCUP: true },
    }),
  ])

  return {
    client,
    lastAppointments,
    stats: {
      totalAppointments: total,
      completed,
      noShows,
      totalRevenueCUP: revenueAgg._sum.paidCUP ?? 0,
    },
  }
}

export async function findByPhone(businessId: string, phone: string) {
  return prisma.client.findUnique({
    where: { businessId_phone: { businessId, phone } },
  })
}

export async function upsertByPhone(
  businessId: string,
  input: CreateClientInput,
): Promise<{ client: unknown; created: boolean }> {
  const existing = await prisma.client.findUnique({
    where: { businessId_phone: { businessId, phone: input.phone } },
  })

  if (existing) {
    const client = await prisma.client.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        email: input.email ?? existing.email,
        notes: input.notes ?? existing.notes,
        tags: input.tags,
      },
    })
    return { client, created: false }
  }

  const client = await prisma.client.create({ data: { ...input, businessId } })
  return { client, created: true }
}

export async function update(businessId: string, id: string, input: UpdateClientInput) {
  await get(businessId, id)
  return prisma.client.update({ where: { id }, data: input })
}

export async function remove(businessId: string, id: string) {
  await get(businessId, id)

  const now = new Date()
  const activeFuture = await prisma.appointment.count({
    where: {
      clientId: id,
      businessId,
      startAt: { gt: now },
      status: { in: [...ACTIVE_FUTURE_STATUSES] },
    },
  })

  if (activeFuture > 0) {
    throw AppError.conflict(
      'El cliente tiene citas activas futuras; cancela o reasigna antes de eliminarlo',
    )
  }

  await prisma.client.delete({ where: { id } })
  return { id, deleted: true }
}
