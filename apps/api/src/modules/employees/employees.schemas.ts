import { z } from 'zod'
import { hexColorSchema } from '@reservaya/shared'

export const createEmployeeSchema = z.object({
  name: z.string().min(1).max(80),
  color: hexColorSchema.default('#3B82F6'),
  isActive: z.boolean().default(true),
})

export const updateEmployeeSchema = createEmployeeSchema.partial()

export const listEmployeesQuerySchema = z.object({
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
})

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>
