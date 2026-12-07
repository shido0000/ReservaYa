import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import { getWorkingWindow, minutesToHHMM } from './slots'

export interface AvailabilitySlot {
  startAt: string
  available: boolean
}

export interface AvailabilityResult {
  date: string
  employeeId: string | null
  serviceId: string
  slots: AvailabilitySlot[]
}

const SLOT_STEP_MIN = 15
const CACHE_TTL_MS = 60_000

interface CacheEntry {
  expiresAt: number
  result: AvailabilityResult
}

const cache = new Map<string, CacheEntry>()

function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d))
}

function addMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000)
}

async function dataFingerprint(businessId: string): Promise<string> {
  const [appointments, blocks, schedules] = await Promise.all([
    prisma.appointment.aggregate({ where: { businessId }, _max: { updatedAt: true } }),
    prisma.block.aggregate({
      where: { businessId },
      _max: { startAt: true, endAt: true },
      _count: { _all: true },
    }),
    prisma.schedule.aggregate({ where: { businessId }, _max: { updatedAt: true } }),
  ])
  return [
    appointments._max.updatedAt,
    schedules._max.updatedAt,
  ]
    .map((d) => (d ? d.getTime().toString(36) : '0'))
    .concat(
      [
        blocks._max.startAt,
        blocks._max.endAt,
      ]
        .map((d) => (d ? d.getTime().toString(36) : '0'))
        .concat(String(blocks._count._all)),
    )
    .join('-')
}

export async function getSlots(options: {
  businessId: string
  employeeId?: string
  serviceId: string
  date: string
}): Promise<AvailabilityResult> {
  const fingerprint = await dataFingerprint(options.businessId)
  const cacheKey = `${options.businessId}:${options.employeeId ?? 'any'}:${options.serviceId}:${options.date}:${fingerprint}`
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result
  }

  const service = await prisma.service.findFirst({
    where: { id: options.serviceId, businessId: options.businessId },
  })
  if (!service) throw AppError.notFound('Servicio no encontrado')

  let employeeIds: string[] = []
  if (options.employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: options.employeeId, businessId: options.businessId },
    })
    if (!employee) throw AppError.notFound('Empleado no encontrado')
    employeeIds = [employee.id]
  } else {
    const active = await prisma.employee.findMany({
      where: { businessId: options.businessId, isActive: true },
      select: { id: true },
    })
    employeeIds = active.map((e) => e.id)
  }

  const dayStart = parseDate(options.date)
  const dayOfWeek = dayStart.getUTCDay()
  const durationMin = service.durationMin

  const busyByEmployee = new Map<string, { start: Date; end: Date }[]>()

  for (const employeeId of employeeIds) {
    const busy: { start: Date; end: Date }[] = []

    const appointments = await prisma.appointment.findMany({
      where: {
        businessId: options.businessId,
        employeeId,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        startAt: { gte: dayStart, lt: addMinutes(dayStart, 24 * 60) },
      },
    })
    for (const a of appointments) {
      busy.push({ start: a.startAt, end: new Date(a.startAt.getTime() + a.durationMin * 60_000) })
    }

    const blocks = await prisma.block.findMany({
      where: {
        businessId: options.businessId,
        OR: [{ employeeId }, { employeeId: null }],
        startAt: { lt: addMinutes(dayStart, 24 * 60) },
        endAt: { gt: dayStart },
      },
    })
    for (const b of blocks) {
      busy.push({ start: b.startAt, end: b.endAt })
    }

    busyByEmployee.set(employeeId, busy)
  }

  const windows = new Map<string, { openTime: string; closeTime: string } | null>()
  for (const employeeId of employeeIds) {
    windows.set(
      employeeId,
      await getWorkingWindow(options.businessId, employeeId, dayOfWeek),
    )
  }

  const windowsList = [...windows.values()].filter(
    (w): w is { openTime: string; closeTime: string } => w !== null,
  )
  const earliestOpen = windowsList.length
    ? Math.min(...windowsList.map((w) => minutesOf(w.openTime)))
    : 0
  const latestClose = windowsList.length
    ? Math.max(...windowsList.map((w) => minutesOf(w.closeTime)))
    : 0

  const slots: AvailabilitySlot[] = []

  if (windowsList.length > 0) {
    for (let m = earliestOpen; m + durationMin <= latestClose; m += SLOT_STEP_MIN) {
      const slotStart = addMinutes(dayStart, m)
      const slotEnd = addMinutes(slotStart, durationMin)
      const startHM = minutesToHHMM(m)
      const endHM = minutesToHHMM(m + durationMin)

      const fitsWindow = employeeIds.some((employeeId) => {
        const window = windows.get(employeeId)
        return window !== null && window !== undefined &&
          startHM >= window.openTime && endHM <= window.closeTime
      })
      if (!fitsWindow) continue

      const freeInSome = employeeIds.some((employeeId) => {
        const window = windows.get(employeeId)
        if (!window) return false
        if (startHM < window.openTime || endHM > window.closeTime) return false
        const busy = busyByEmployee.get(employeeId) ?? []
        return !busy.some((b) => b.start < slotEnd && slotStart < b.end)
      })

      slots.push({ startAt: slotStart.toISOString(), available: freeInSome })
    }
  }

  const result: AvailabilityResult = {
    date: options.date,
    employeeId: options.employeeId ?? null,
    serviceId: options.serviceId,
    slots,
  }

  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result })
  if (cache.size > 500) {
    const now = Date.now()
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(key)
    }
  }

  return result
}

function minutesOf(hhmm_: string): number {
  return Number(hhmm_.slice(0, 2)) * 60 + Number(hhmm_.slice(3, 5))
}

export function invalidateAvailabilityCache(businessId: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(`${businessId}:`)) cache.delete(key)
  }
}
