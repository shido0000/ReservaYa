import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import type { CreateScheduleInput, UpdateScheduleInput } from './schedules.schemas'

function whereFor(businessId: string, employeeId: string | null, dayOfWeek: number) {
  return {
    businessId,
    dayOfWeek,
    employeeId: employeeId ?? null,
  }
}

async function assertNoOverlap(
  businessId: string,
  employeeId: string | null,
  dayOfWeek: number,
  openTime: string,
  closeTime: string,
  excludeId?: string,
) {
  const existing = await prisma.schedule.findMany({
    where: {
      ...whereFor(businessId, employeeId, dayOfWeek),
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  })

  const overlaps = existing.some(
    (s) => s.openTime < closeTime && openTime < s.closeTime,
  )
  if (overlaps) {
    throw AppError.conflict(
      'Ya existe un horario que se solapa para ese empleado y d\u00eda de la semana',
    )
  }
}

export async function list(businessId: string, employeeId?: string) {
  return prisma.schedule.findMany({
    where: {
      businessId,
      ...(employeeId ? { employeeId } : {}),
    },
    orderBy: [{ dayOfWeek: 'asc' }, { openTime: 'asc' }],
  })
}

export async function get(businessId: string, id: string) {
  const schedule = await prisma.schedule.findFirst({ where: { id, businessId } })
  if (!schedule) throw AppError.notFound('Horario no encontrado')
  return schedule
}

export async function create(businessId: string, input: CreateScheduleInput) {
  const employeeId = input.employeeId ?? null

  if (employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, businessId },
    })
    if (!employee) throw AppError.notFound('Empleado no encontrado')
  }

  await assertNoOverlap(
    businessId,
    employeeId,
    input.dayOfWeek,
    input.openTime,
    input.closeTime,
  )

  return prisma.schedule.create({
    data: { ...input, employeeId, businessId },
  })
}

export async function update(businessId: string, id: string, input: UpdateScheduleInput) {
  const schedule = await get(businessId, id)
  const merged = { ...schedule, ...input }

  if (merged.employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: merged.employeeId, businessId },
    })
    if (!employee) throw AppError.notFound('Empleado no encontrado')
  }

  if (merged.openTime >= merged.closeTime) {
    throw AppError.validation('openTime debe ser anterior a closeTime')
  }

  await assertNoOverlap(
    businessId,
    merged.employeeId ?? null,
    merged.dayOfWeek,
    merged.openTime,
    merged.closeTime,
    id,
  )

  return prisma.schedule.update({ where: { id }, data: input })
}

export async function remove(businessId: string, id: string) {
  await get(businessId, id)
  await prisma.schedule.delete({ where: { id } })
  return { id, deleted: true }
}
