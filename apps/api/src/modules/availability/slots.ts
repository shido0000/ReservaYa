import type { Prisma } from '@prisma/client'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'

export interface WorkingWindow {
  openTime: string
  closeTime: string
}

export function minutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24
  const m = totalMinutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function hhmm(date: Date): string {
  return minutesToHHMM(date.getUTCHours() * 60 + date.getUTCMinutes())
}

export async function getWorkingWindow(
  businessId: string,
  employeeId: string | null,
  dayOfWeek: number,
): Promise<WorkingWindow | null> {
  if (employeeId) {
    const own = await prisma.schedule.findFirst({
      where: { businessId, employeeId, dayOfWeek, isActive: true },
      orderBy: { openTime: 'asc' },
    })
    if (own) return { openTime: own.openTime, closeTime: own.closeTime }
  }

  const business = await prisma.schedule.findFirst({
    where: { businessId, employeeId: null, dayOfWeek, isActive: true },
    orderBy: { openTime: 'asc' },
  })
  return business ? { openTime: business.openTime, closeTime: business.closeTime } : null
}

export interface SlotCheckInput {
  businessId: string
  employeeId: string
  startAt: Date
  durationMin: number
  excludeAppointmentId?: string
}

export async function assertSlotFree(
  client: Prisma.TransactionClient | typeof prisma,
  input: SlotCheckInput,
): Promise<void> {
  const endAt = new Date(input.startAt.getTime() + input.durationMin * 60_000)
  const dayOfWeek = input.startAt.getUTCDay()

  const window = await getWorkingWindow(input.businessId, input.employeeId, dayOfWeek)
  if (!window) {
    throw AppError.outsideSchedule(
      'No hay horario configurado para ese d\u00eda de la semana',
    )
  }

  const startHM = hhmm(input.startAt)
  const endHM = hhmm(endAt)
  if (startHM < window.openTime || endHM > window.closeTime || endHM <= startHM) {
    throw AppError.outsideSchedule(
      `La cita debe estar entre ${window.openTime} y ${window.closeTime}`,
    )
  }

  const blocks = await client.block.findMany({
    where: {
      businessId: input.businessId,
      OR: [{ employeeId: input.employeeId }, { employeeId: null }],
    },
  })
  const blocked = blocks.some((b) => b.startAt < endAt && input.startAt < b.endAt)
  if (blocked) {
    throw AppError.blockedTime()
  }

  const overlapping = await client.appointment.findMany({
    where: {
      businessId: input.businessId,
      employeeId: input.employeeId,
      status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      ...(input.excludeAppointmentId ? { id: { not: input.excludeAppointmentId } } : {}),
    },
  })
  const conflict = overlapping.some((a) => {
    const aEnd = new Date(a.startAt.getTime() + a.durationMin * 60_000)
    return a.startAt < endAt && input.startAt < aEnd
  })
  if (conflict) {
    throw AppError.slotOccupied()
  }
}
