import { z } from 'zod'
import { timeSchema } from '@reservaya/shared'

export const createScheduleSchema = z
  .object({
    employeeId: z.string().min(1).nullable().optional(),
    dayOfWeek: z.number().int().min(0).max(6),
    openTime: timeSchema,
    closeTime: timeSchema,
    isActive: z.boolean().default(true),
  })
  .refine((s) => s.openTime < s.closeTime, {
    message: 'openTime debe ser anterior a closeTime',
    path: ['closeTime'],
  })

export const updateScheduleSchema = z
  .object({
    employeeId: z.string().min(1).nullable(),
    dayOfWeek: z.number().int().min(0).max(6),
    openTime: timeSchema,
    closeTime: timeSchema,
    isActive: z.boolean(),
  })
  .partial()

export const listSchedulesQuerySchema = z.object({
  employeeId: z.string().min(1).optional(),
})

export type CreateScheduleInput = z.infer<typeof createScheduleSchema>
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>
