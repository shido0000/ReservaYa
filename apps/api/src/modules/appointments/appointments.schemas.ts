import { z } from 'zod'

const isoDate = z.string().datetime({ offset: true })

export const createAppointmentSchema = z
  .object({
    clientId: z.string().min(1).optional(),
    client: z
      .object({
        name: z.string().min(1).max(80),
        phone: z.string().min(6).max(24),
      })
      .optional(),
    employeeId: z.string().min(1),
    serviceId: z.string().min(1),
    startAt: isoDate,
    durationMin: z.number().int().min(5).max(480).optional(),
    notes: z.string().max(2000).optional(),
    clientMutationId: z.string().min(6).max(64),
  })
  .refine((d) => Boolean(d.clientId || d.client), {
    message: 'Se requiere clientId o client (name + phone)',
    path: ['clientId'],
  })

export const updateStatusSchema = z.object({
  status: z.enum(['PENDING', 'CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CANCELLED', 'CONFLICTED']),
  notes: z.string().max(2000).optional(),
})

export const rescheduleSchema = z.object({
  startAt: isoDate,
  employeeId: z.string().min(1).optional(),
  durationMin: z.number().int().min(5).max(480).optional(),
})

export const paymentSchema = z.object({
  amountCUP: z.number().min(0),
  method: z.enum(['CASH', 'TRANSFER']),
})

export const listAppointmentsQuerySchema = z.object({
  employeeId: z.string().min(1).optional(),
  clientId: z.string().min(1).optional(),
  status: z
    .enum(['PENDING', 'CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CANCELLED', 'CONFLICTED'])
    .optional(),
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>
export type RescheduleInput = z.infer<typeof rescheduleSchema>
export type PaymentInput = z.infer<typeof paymentSchema>
