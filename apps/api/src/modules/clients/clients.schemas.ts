import { z } from 'zod'

export const createClientSchema = z.object({
  name: z.string().min(1).max(80),
  phone: z.string().min(6).max(24),
  email: z.string().email().optional(),
  notes: z.string().max(2000).optional(),
  tags: z.array(z.string().max(30)).max(20).default([]),
})

export const updateClientSchema = createClientSchema.partial().omit({ phone: true })

export const listClientsQuerySchema = z.object({
  q: z.string().max(80).optional(),
})

export type CreateClientInput = z.infer<typeof createClientSchema>
export type UpdateClientInput = z.infer<typeof updateClientSchema>
