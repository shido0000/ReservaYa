export {
  registerSchema,
  loginSchema,
  type RegisterInput,
  type LoginInput,
} from '@reservaya/shared'

import { z } from 'zod'

export const refreshSchema = z.object({
  refreshToken: z.string().min(10),
})

export const logoutSchema = z.object({
  refreshToken: z.string().min(10).optional(),
})

export const switchBusinessSchema = z.object({
  businessId: z.string().min(1),
})

export type RefreshInput = z.infer<typeof refreshSchema>
export type LogoutInput = z.infer<typeof logoutSchema>
export type SwitchBusinessInput = z.infer<typeof switchBusinessSchema>
