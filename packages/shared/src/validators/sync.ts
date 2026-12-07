import { z } from 'zod'

export const syncEntitySchema = z.enum([
  'employee',
  'service',
  'client',
  'appointment',
  'block',
  'schedule',
])

export const syncOperationSchema = z.enum(['create', 'update', 'delete'])

export const syncMutationSchema = z.object({
  clientMutationId: z.string().min(6).max(64),
  entity: syncEntitySchema,
  operation: syncOperationSchema,
  payload: z.record(z.unknown()),
  updatedAt: z.string().datetime(),
})

export const syncPushSchema = z.object({
  mutations: z.array(syncMutationSchema).min(1).max(100),
})

export const syncPullQuerySchema = z.object({
  since: z.string().datetime().optional(),
})

export type SyncMutationInput = z.infer<typeof syncMutationSchema>
export type SyncPushInput = z.infer<typeof syncPushSchema>
export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>
