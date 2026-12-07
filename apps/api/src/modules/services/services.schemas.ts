import { z } from 'zod'

export const createServiceSchema = z.object({
  name: z.string().min(1).max(80),
  durationMin: z
    .number()
    .int()
    .min(5, 'La duraci\u00f3n m\u00ednima es 5 minutos')
    .max(480, 'La duraci\u00f3n m\u00e1xima es 480 minutos'),
  priceCUP: z.number().min(0).default(0),
  priceUSD: z.number().min(0).default(0),
  isActive: z.boolean().default(true),
})

export const updateServiceSchema = createServiceSchema.partial()

export type CreateServiceInput = z.infer<typeof createServiceSchema>
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>
