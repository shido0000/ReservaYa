import { Prisma } from '@prisma/client'
import type { Appointment, AppointmentStatus } from '@prisma/client'
import { AppError } from '../../lib/errors'
import { withSerializableRetry } from '../../lib/db-retry'
import type { Paginated } from '../../lib/pagination'
import { paginated } from '../../lib/pagination'
import { prisma } from '../../lib/prisma'
import { assertSlotFree } from '../availability/slots'
import { invalidateAvailabilityCache } from '../availability/availability.service'
import type {
  CreateAppointmentInput,
  PaymentInput,
  RescheduleInput,
  UpdateStatusInput,
} from './appointments.schemas'

export const STATUS_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['ATTENDED', 'NO_SHOW', 'CANCELLED'],
  ATTENDED: [],
  NO_SHOW: [],
  CANCELLED: [],
  CONFLICTED: ['CONFIRMED', 'CANCELLED'],
}

export interface CoreCreateInput {
  clientName?: string
  clientPhone?: string
  clientId?: string
  employeeId: string
  serviceId: string
  startAt: Date
  durationMin?: number
  notes?: string
  clientMutationId: string
  requireActive?: boolean
}

export async function get(businessId: string, id: string) {
  const appointment = await prisma.appointment.findFirst({
    where: { id, businessId },
    include: { client: true, employee: true, service: true },
  })
  if (!appointment) throw AppError.notFound('Cita no encontrada')
  return appointment
}

export async function list(
  businessId: string,
  options: {
    from: Date
    to: Date
    employeeId?: string
    clientId?: string
    status?: AppointmentStatus
    skip: number
    take: number
    page: number
    pageSize: number
  },
): Promise<Paginated<unknown>> {
  const where: Prisma.AppointmentWhereInput = {
    businessId,
    startAt: { gte: options.from, lt: options.to },
    ...(options.employeeId ? { employeeId: options.employeeId } : {}),
    ...(options.clientId ? { clientId: options.clientId } : {}),
    ...(options.status ? { status: options.status } : {}),
  }

  const [items, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { client: true, employee: true, service: true },
      orderBy: { startAt: 'asc' },
      skip: options.skip,
      take: options.take,
    }),
    prisma.appointment.count({ where }),
  ])

  return paginated(items, total, options.page, options.pageSize)
}

export async function createCore(
  tx: Prisma.TransactionClient,
  businessId: string,
  input: CoreCreateInput,
): Promise<Appointment> {
  const service = await tx.service.findFirst({ where: { id: input.serviceId, businessId } })
  if (!service) throw AppError.notFound('Servicio no encontrado')
  if (input.requireActive && !service.isActive) {
    throw AppError.notFound('Servicio no disponible')
  }

  const employee = await tx.employee.findFirst({
    where: { id: input.employeeId, businessId },
  })
  if (!employee) throw AppError.notFound('Empleado no encontrado')
  if (input.requireActive && !employee.isActive) {
    throw AppError.notFound('Empleado no disponible')
  }

  const durationMin = input.durationMin ?? service.durationMin
  const startAt = input.startAt

  let clientId = input.clientId ?? null
  if (clientId) {
    const client = await tx.client.findFirst({ where: { id: clientId, businessId } })
    if (!client) throw AppError.notFound('Cliente no encontrado')
  } else {
    if (!input.clientName || !input.clientPhone) {
      throw AppError.validation('Se requiere clientId o client (name + phone)')
    }
    const existing = await tx.client.findUnique({
      where: { businessId_phone: { businessId, phone: input.clientPhone } },
    })
    if (existing) {
      clientId = existing.id
    } else {
      const created = await tx.client.create({
        data: { businessId, name: input.clientName, phone: input.clientPhone },
      })
      clientId = created.id
    }
  }

  await assertSlotFree(tx, {
    businessId,
    employeeId: input.employeeId,
    startAt,
    durationMin,
  })

  try {
    return await tx.appointment.create({
      data: {
        businessId,
        clientId,
        employeeId: input.employeeId,
        serviceId: input.serviceId,
        startAt,
        durationMin,
        status: 'PENDING',
        notes: input.notes,
        priceCUP: service.priceCUP,
        priceUSD: service.priceUSD,
        clientMutationId: input.clientMutationId,
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw AppError.conflict('Ya existe una cita con ese clientMutationId')
    }
    throw error
  }
}

export async function create(businessId: string, input: CreateAppointmentInput) {
  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        // Idempotencia: si este clientMutationId ya se procesó, devolver la cita
        // existente sin reintentar la creación (evita 409 SLOT_OCCUPIED en replays).
        const replayed = await tx.appointment.findFirst({
          where: { businessId, clientMutationId: input.clientMutationId },
          include: { client: true, employee: true, service: true },
        })
        if (replayed) return replayed

        try {
          const appointment = await createCore(tx, businessId, {
            clientId: input.clientId,
            clientName: input.client?.name,
            clientPhone: input.client?.phone,
            employeeId: input.employeeId,
            serviceId: input.serviceId,
            startAt: new Date(input.startAt),
            durationMin: input.durationMin,
            notes: input.notes,
            clientMutationId: input.clientMutationId,
          })
          invalidateAvailabilityCache(businessId)
          return tx.appointment.findUnique({
            where: { id: appointment.id },
            include: { client: true, employee: true, service: true },
          })
        } catch (error) {
          // Idempotencia: si el clientMutationId ya fue procesado, devolver la cita
          // existente en vez de un 409 (el cliente offline puede reintentar).
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
          ) {
            const existing = await tx.appointment.findFirst({
              where: { businessId, clientMutationId: input.clientMutationId },
              include: { client: true, employee: true, service: true },
            })
            if (existing) return existing
            throw AppError.conflict('Ya existe una cita con ese clientMutationId')
          }
          throw error
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  )
}

export async function updateStatus(
  businessId: string,
  id: string,
  input: UpdateStatusInput,
) {
  const appointment = await prisma.appointment.findFirst({ where: { id, businessId } })
  if (!appointment) throw AppError.notFound('Cita no encontrada')

  const allowed = STATUS_TRANSITIONS[appointment.status]
  if (!allowed.includes(input.status)) {
    throw AppError.conflict(
      `Transici\u00f3n inv\u00e1lida: ${appointment.status} \u2192 ${input.status}. Permitidas: ${
        allowed.length ? allowed.join(', ') : 'ninguna (estado final)'
      }`,
    )
  }

  invalidateAvailabilityCache(businessId)
  return prisma.appointment.update({
    where: { id },
    data: { status: input.status, ...(input.notes !== undefined ? { notes: input.notes } : {}) },
    include: { client: true, employee: true, service: true },
  })
}

export async function reschedule(
  businessId: string,
  id: string,
  input: RescheduleInput,
) {
  const appointment = await prisma.appointment.findFirst({ where: { id, businessId } })
  if (!appointment) throw AppError.notFound('Cita no encontrada')

  if (['ATTENDED', 'NO_SHOW', 'CANCELLED'].includes(appointment.status)) {
    throw AppError.conflict(
      `No se puede reprogramar una cita en estado ${appointment.status}`,
    )
  }

  const employeeId = input.employeeId ?? appointment.employeeId
  const durationMin = input.durationMin ?? appointment.durationMin

  if (input.employeeId && input.employeeId !== appointment.employeeId) {
    const employee = await prisma.employee.findFirst({
      where: { id: input.employeeId, businessId },
    })
    if (!employee) throw AppError.notFound('Empleado no encontrado')
  }

  const startAt = new Date(input.startAt)

  await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        await assertSlotFree(tx, {
          businessId,
          employeeId,
          startAt,
          durationMin,
          excludeAppointmentId: id,
        })
        invalidateAvailabilityCache(businessId)
        return tx.appointment.update({
          where: { id },
          data: {
            startAt,
            employeeId,
            durationMin,
            status: appointment.status === 'CONFLICTED' ? 'PENDING' : appointment.status,
          },
        })
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    ),
  )

  return prisma.appointment.findUnique({
    where: { id },
    include: { client: true, employee: true, service: true },
  })
}

export async function payment(businessId: string, id: string, input: PaymentInput) {
  const appointment = await prisma.appointment.findFirst({ where: { id, businessId } })
  if (!appointment) throw AppError.notFound('Cita no encontrada')

  if (appointment.status !== 'ATTENDED') {
    throw AppError.conflict(
      `Solo se puede registrar pago en citas ATTENDED (estado actual: ${appointment.status})`,
    )
  }

  return prisma.appointment.update({
    where: { id },
    data: { paidCUP: input.amountCUP, paymentMethod: input.method },
    include: { client: true, employee: true, service: true },
  })
}

export async function remove(businessId: string, id: string) {
  const appointment = await prisma.appointment.findFirst({ where: { id, businessId } })
  if (!appointment) throw AppError.notFound('Cita no encontrada')

  if (appointment.status !== 'PENDING') {
    throw AppError.conflict(
      `Solo se pueden eliminar citas PENDING (estado actual: ${appointment.status})`,
    )
  }

  await prisma.appointment.delete({ where: { id } })
  invalidateAvailabilityCache(businessId)
  return { id, deleted: true }
}
