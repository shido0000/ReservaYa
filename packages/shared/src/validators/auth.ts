import { z } from 'zod'

export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .regex(/[A-Za-z]/, 'La contraseña debe contener al menos una letra')
  .regex(/[0-9]/, 'La contraseña debe contener al menos un número')

export const slugSchema = z
  .string()
  .min(3, 'El slug debe tener al menos 3 caracteres')
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'El slug solo admite minúsculas, números y guiones')

export const phoneSchema = z.string().min(6).max(24)

export const registerSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: passwordSchema,
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(80),
  phone: phoneSchema.optional(),
  businessName: z.string().min(2).max(80),
  businessSlug: slugSchema,
})

export const loginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1, 'La contraseña es obligatoria'),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
