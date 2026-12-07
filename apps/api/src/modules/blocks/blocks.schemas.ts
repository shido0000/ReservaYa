import { z } from 'zod'

const isoDate = z.string().datetime({ offset: true })

export const createBlockSchema = z
  .object({
    employeeId: z.string().min(1).nullable().optional(),
    startAt: isoDate,
    endAt: isoDate,
    reason: z.string().min(1).max(200),
  })
  .refine((b) => new Date(b.startAt) < new Date(b.endAt), {
    message: 'startAt debe ser anterior a endAt',
    path: ['endAt'],
  })

export const updateBlockSchema = z
  .object({
    employeeId: z.string().min(1).nullable(),
    startAt: isoDate,
    endAt: isoDate,
    reason: z.string().min(1).max(200),
  })
  .partial()
  .refine((b) => !b.startAt || !b.endAt || new Date(b.startAt) < new Date(b.endAt), {
    message: 'startAt debe ser anterior a endAt',
    path: ['endAt'],
  })

export const listBlocksQuerySchema = z.object({
  employeeId: z.string().min(1).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
})

export type CreateBlockInput = z.infer<typeof createBlockSchema>
export type UpdateBlockInput = z.infer<typeof updateBlockSchema>
