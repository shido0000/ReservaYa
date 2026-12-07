import { z } from 'zod'

export const availabilityQuerySchema = z.object({
  employeeId: z.string().min(1).optional(),
  serviceId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date debe ser YYYY-MM-DD'),
})

export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>
