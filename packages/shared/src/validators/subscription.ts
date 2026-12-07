import { z } from 'zod'

export const activationSchema = z.object({
  code: z.string().min(4).max(40),
})

export type ActivationInput = z.infer<typeof activationSchema>
