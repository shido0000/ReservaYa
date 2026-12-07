import crypto from 'node:crypto'
import type { Business } from '@prisma/client'
import { AppError } from '../../lib/errors'
import { withSerializableRetry } from '../../lib/db-retry'
import { prisma } from '../../lib/prisma'
import { invalidateAvailabilityCache, getSlots } from '../availability/availability.service'
import { assertSlotFree } from '../availability/slots'
import { Prisma } from '@prisma/client'
import type { BookInput } from './public.schemas'
import { createCore } from '../appointments/appointments.service'

const PHONE_WINDOW_MS = 60_000
const PHONE_MAX_REQUESTS = 3

const phoneHits = new Map<string, number[]>()

export function checkPhoneRateLimit(phone: string) {
  const now = Date.now()
  const hits = (phoneHits.get(phone) ?? []).filter((t) => now - t < PHONE_WINDOW_MS)
  if (hits.length >= PHONE_MAX_REQUESTS) {
    throw AppError.rateLimited('Demasiadas reservas desde este tel\u00e9fono. Reintenta en un minuto.')
  }
  hits.push(now)
  phoneHits.set(phone, hits)
  if (phoneHits.size > 1000) {
    for (const [key, times] of phoneHits) {
      if (times.every((t) => now - t >= PHONE_WINDOW_MS)) phoneHits.delete(key)
    }
  }
}

export async function resolveBusinessBySlug(slug: string): Promise<Business> {
  const token = await prisma.publicBookingToken.findUnique({
    where: { slug },
    include: { business: true },
  })
  if (!token || !token.isActive) {
    throw AppError.notFound('P\u00e1gina p\u00fablica no encontrada')
  }
  return token.business
}

export async function getPublicBusiness(slug: string) {
  const business = await resolveBusinessBySlug(slug)

  const [services, employees, schedules] = await Promise.all([
    prisma.service.findMany({
      where: { businessId: business.id, isActive: true },
      orderBy: { name: 'asc' },
    }),
    prisma.employee.findMany({
      where: { businessId: business.id, isActive: true },
      orderBy: { name: 'asc' },
    }),
    prisma.schedule.findMany({
      where: { businessId: business.id, isActive: true },
      orderBy: [{ dayOfWeek: 'asc' }, { openTime: 'asc' }],
    }),
  ])

  return {
    business: { name: business.name, slug: business.slug, currency: business.currency, timezone: business.timezone },
    services,
    employees,
    schedules,
  }
}

function generateCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  const bytes = crypto.randomBytes(6)
  for (const byte of bytes) {
    code += alphabet[byte % alphabet.length]
  }
  return code
}

async function generateUniqueCode(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode()
    const existing = await prisma.appointment.findUnique({ where: { code } })
    if (!existing) return code
  }
  throw AppError.internal('No se pudo generar un c\u00f3digo \u00fanico')
}

const RETRYABLE_SLOT_CODES = new Set(['SLOT_OCCUPIED', 'OUTSIDE_SCHEDULE', 'BLOCKED_TIME'])

export async function book(slug: string, input: BookInput) {
  const business = await resolveBusinessBySlug(slug)

  const appointment = await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
      const code = await generateUniqueCode()
      // Con "cualquiera disponible" probamos cada empleado activo hasta que
      // uno tenga el slot libre; si ninguno funciona, propagamos el error.
      const employeeIds = input.employeeId
        ? [input.employeeId]
        : (
            await tx.employee.findMany({
              where: { businessId: business.id, isActive: true },
              select: { id: true },
              orderBy: { createdAt: 'asc' },
            })
          ).map((employee) => employee.id)

      let created: Awaited<ReturnType<typeof createCore>> | null = null
      let lastError: unknown = null
      for (const employeeId of employeeIds) {
        try {
          created = await createCore(tx, business.id, {
            clientName: input.clientName,
            clientPhone: input.clientPhone,
            employeeId,
            serviceId: input.serviceId,
            startAt: new Date(input.startAt),
            notes: input.notes,
            clientMutationId: `public-${crypto.randomUUID()}`,
            requireActive: true,
          })
          break
        } catch (error) {
          if (error instanceof AppError && RETRYABLE_SLOT_CODES.has(error.code)) {
            lastError = error
            continue
          }
          throw error
        }
      }
      if (!created) {
        throw lastError ?? AppError.slotOccupied('El horario ya no está disponible')
      }
        return tx.appointment.update({
          where: { id: created.id },
          data: { code },
        })
      },
      { isolationLevel: 'Serializable' },
    ),
  )

  invalidateAvailabilityCache(business.id)

  return { appointmentId: appointment.id, code: appointment.code }
}

export async function getByCode(slug: string, code: string) {
  const business = await resolveBusinessBySlug(slug)

  const appointment = await prisma.appointment.findFirst({
    where: { code, businessId: business.id },
    include: { service: true, employee: true, client: true },
  })
  if (!appointment) throw AppError.notFound('Cita no encontrada')

  return toPublicAppointment(appointment)
}

export async function getPublicAvailability(
  slug: string,
  query: { serviceId: string; employeeId?: string; date: string },
) {
  const business = await resolveBusinessBySlug(slug)
  return getSlots({
    businessId: business.id,
    employeeId: query.employeeId,
    serviceId: query.serviceId,
    date: query.date,
  })
}

const ACTIVE_PUBLIC_STATUSES = ['PENDING', 'CONFIRMED']

export async function getBusinessToken(businessId: string) {
  const token = await prisma.publicBookingToken.findUnique({
    where: { businessId },
    include: { business: { select: { slug: true, name: true } } },
  })
  if (!token) throw AppError.notFound('No hay token de reserva p\u00fablica para este negocio')
  return {
    slug: token.slug,
    isActive: token.isActive,
    businessName: token.business.name,
  }
}

export async function setPublicTokenActive(businessId: string, isActive: boolean) {
  const token = await prisma.publicBookingToken.update({
    where: { businessId },
    data: { isActive },
  })
  return { slug: token.slug, isActive: token.isActive }
}

async function findPublicAppointment(businessId: string, code: string) {
  const appointment = await prisma.appointment.findFirst({
    where: { code, businessId },
    include: { service: true, employee: true, client: true },
  })
  if (!appointment) throw AppError.notFound('Cita no encontrada')
  return appointment
}

function assertPublicAppointmentMutable(appointment: { status: string; startAt: Date }) {
  if (!ACTIVE_PUBLIC_STATUSES.includes(appointment.status)) {
    throw AppError.conflict(`La cita en estado ${appointment.status} ya no se puede modificar`)
  }
  if (appointment.startAt.getTime() <= Date.now()) {
    throw AppError.conflict('La cita ya pas\u00f3, no se puede modificar')
  }
}

function toPublicAppointment(appointment: {
  code: string | null
  status: string
  startAt: Date
  durationMin: number
  serviceId: string
  employeeId: string
  service: { name: string }
  employee: { name: string }
  client: { name: string; phone: string }
}) {
  const phone = appointment.client.phone
  const maskedPhone = `${phone.slice(0, 4)}${'*'.repeat(Math.max(phone.length - 6, 0))}${phone.slice(-2)}`
  return {
    code: appointment.code,
    status: appointment.status,
    startAt: appointment.startAt,
    durationMin: appointment.durationMin,
    serviceId: appointment.serviceId,
    employeeId: appointment.employeeId,
    service: { name: appointment.service.name },
    employee: { name: appointment.employee.name },
    clientName: appointment.client.name,
    clientPhoneMasked: maskedPhone,
  }
}

export async function rescheduleByCode(
  slug: string,
  code: string,
  input: { startAt: string; employeeId?: string },
) {
  const business = await resolveBusinessBySlug(slug)
  const appointment = await findPublicAppointment(business.id, code)
  assertPublicAppointmentMutable(appointment)

  const employeeId = input.employeeId ?? appointment.employeeId
  if (input.employeeId && input.employeeId !== appointment.employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: input.employeeId, businessId: business.id, isActive: true },
    })
    if (!employee) throw AppError.notFound('Empleado no disponible')
  }

  const startAt = new Date(input.startAt)
  const durationMin = appointment.durationMin

  await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      await assertSlotFree(tx, {
        businessId: business.id,
        employeeId,
        startAt,
        durationMin,
        excludeAppointmentId: appointment.id,
      })
      invalidateAvailabilityCache(business.id)
      return tx.appointment.update({
        where: { id: appointment.id },
        data: { startAt, employeeId },
      })
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  )

  const updated = await findPublicAppointment(business.id, code)
  return toPublicAppointment(updated)
}

export async function cancelByCode(slug: string, code: string) {
  const business = await resolveBusinessBySlug(slug)
  const appointment = await findPublicAppointment(business.id, code)
  assertPublicAppointmentMutable(appointment)

  const updated = await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: 'CANCELLED' },
    include: { service: true, employee: true, client: true },
  })
  invalidateAvailabilityCache(business.id)

  return toPublicAppointment(updated)
}
