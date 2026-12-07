import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import type { CreateBlockInput, UpdateBlockInput } from './blocks.schemas'

async function assertNoOverlap(
  businessId: string,
  employeeId: string | null,
  startAt: Date,
  endAt: Date,
  excludeId?: string,
) {
  const existing = await prisma.block.findMany({
    where: {
      businessId,
      employeeId: employeeId ?? null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  })

  const overlaps = existing.some(
    (b) => b.startAt < endAt && startAt < b.endAt,
  )
  if (overlaps) {
    throw AppError.conflict('Ya existe un bloque que se solapa en ese rango')
  }
}

export async function list(
  businessId: string,
  query: { employeeId?: string; from?: Date; to?: Date },
) {
  return prisma.block.findMany({
    where: {
      businessId,
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
      ...(query.from || query.to
        ? {
            startAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lte: query.to } : {}),
            },
          }
        : {}),
    },
    orderBy: { startAt: 'asc' },
  })
}

export async function get(businessId: string, id: string) {
  const block = await prisma.block.findFirst({ where: { id, businessId } })
  if (!block) throw AppError.notFound('Bloque no encontrado')
  return block
}

export async function create(businessId: string, input: CreateBlockInput) {
  const employeeId = input.employeeId ?? null

  if (employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, businessId },
    })
    if (!employee) throw AppError.notFound('Empleado no encontrado')
  }

  const startAt = new Date(input.startAt)
  const endAt = new Date(input.endAt)
  await assertNoOverlap(businessId, employeeId, startAt, endAt)

  return prisma.block.create({
    data: { employeeId, startAt, endAt, reason: input.reason, businessId },
  })
}

export async function update(businessId: string, id: string, input: UpdateBlockInput) {
  const block = await get(businessId, id)
  const merged = {
    employeeId: 'employeeId' in input ? input.employeeId ?? null : block.employeeId,
    startAt: input.startAt ? new Date(input.startAt) : block.startAt,
    endAt: input.endAt ? new Date(input.endAt) : block.endAt,
    reason: input.reason ?? block.reason,
  }

  if (merged.employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: merged.employeeId, businessId },
    })
    if (!employee) throw AppError.notFound('Empleado no encontrado')
  }

  await assertNoOverlap(
    businessId,
    merged.employeeId ?? null,
    merged.startAt,
    merged.endAt,
    id,
  )

  return prisma.block.update({
    where: { id },
    data: {
      employeeId: merged.employeeId,
      startAt: merged.startAt,
      endAt: merged.endAt,
      reason: merged.reason,
    },
  })
}

export async function remove(businessId: string, id: string) {
  await get(businessId, id)
  await prisma.block.delete({ where: { id } })
  return { id, deleted: true }
}

