import { z } from 'zod'

const isoDate = z.string().datetime({ offset: true })

export const bookSchema = z.object({
  clientName: z.string().min(1).max(80),
  clientPhone: z.string().min(6).max(24),
  serviceId: z.string().min(1),
  // Opcional: "cualquiera disponible" (el backend elige un empleado libre)
  employeeId: z.string().min(1).optional(),
  startAt: isoDate,
  notes: z.string().max(500).optional(),
  honeypot: z.string().max(200).optional(),
})

export const publicAvailabilityQuerySchema = z.object({
  serviceId: z.string().min(1),
  employeeId: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date debe ser YYYY-MM-DD'),
})

export type BookInput = z.infer<typeof bookSchema>

export const reschedulePublicSchema = z.object({
  startAt: isoDate,
  employeeId: z.string().min(1).optional(),
})

export const publicTokenUpdateSchema = z.object({
  isActive: z.boolean(),
})

export type ReschedulePublicInput = z.infer<typeof reschedulePublicSchema>
