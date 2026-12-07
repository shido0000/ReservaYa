import { Prisma } from '@prisma/client'
import { AppError } from '../../lib/errors'
import type { Paginated } from '../../lib/pagination'
import { paginated } from '../../lib/pagination'
import { prisma } from '../../lib/prisma'
import type { CreateServiceInput, UpdateServiceInput } from './services.schemas'

export async function list(
  businessId: string,
  options: { q?: string; skip: number; take: number; page: number; pageSize: number },
): Promise<Paginated<unknown>> {
  const where: Prisma.ServiceWhereInput = {
    businessId,
    ...(options.q ? { name: { contains: options.q, mode: 'insensitive' as const } } : {}),
  }

  const [items, total] = await Promise.all([
    prisma.service.findMany({
      where,
      skip: options.skip,
      take: options.take,
      orderBy: { name: 'asc' },
    }),
    prisma.service.count({ where }),
  ])

  return paginated(items, total, options.page, options.pageSize)
}

export async function get(businessId: string, id: string) {
  const service = await prisma.service.findFirst({ where: { id, businessId } })
  if (!service) throw AppError.notFound('Servicio no encontrado')
  return service
}

export async function create(businessId: string, input: CreateServiceInput) {
  return prisma.service.create({ data: { ...input, businessId } })
}

export async function update(businessId: string, id: string, input: UpdateServiceInput) {
  await get(businessId, id)
  return prisma.service.update({ where: { id }, data: input })
}

export async function remove(businessId: string, id: string) {
  const service = await get(businessId, id)

  const appointments = await prisma.appointment.count({ where: { serviceId: id } })

  if (appointments > 0) {
    return prisma.service.update({
      where: { id },
      data: { isActive: false },
    })
  }

  await prisma.service.delete({ where: { id } })
  return { ...service, isActive: false, deleted: true }
}
