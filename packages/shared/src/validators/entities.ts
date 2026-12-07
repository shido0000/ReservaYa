import { z } from 'zod'

export const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color hex inválido')

export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato de hora HH:MM')

export const syncIdSchema = z.string().min(1).max(64)

export const employeePayloadSchema = z.object({
  id: syncIdSchema,
  name: z.string().min(1).max(80),
  color: hexColorSchema.default('#3B82F6'),
  isActive: z.boolean().default(true),
})

export const employeeUpdateSchema = z
  .object({
    name: z.string().min(1).max(80),
    color: hexColorSchema,
    isActive: z.boolean(),
  })
  .partial()
  .extend({ id: syncIdSchema })

export const servicePayloadSchema = z.object({
  id: syncIdSchema,
  name: z.string().min(1).max(80),
  durationMin: z.number().int().positive().max(1440),
  priceCUP: z.number().min(0).default(0),
  priceUSD: z.number().min(0).default(0),
  isActive: z.boolean().default(true),
})

export const serviceUpdateSchema = z
  .object({
    name: z.string().min(1).max(80),
    durationMin: z.number().int().positive().max(1440),
    priceCUP: z.number().min(0),
    priceUSD: z.number().min(0),
    isActive: z.boolean(),
  })
  .partial()
  .extend({ id: syncIdSchema })

export const clientPayloadSchema = z.object({
  id: syncIdSchema,
  name: z.string().min(1).max(80),
  phone: z.string().min(6).max(24),
  email: z.string().email().optional(),
  notes: z.string().max(2000).optional(),
  tags: z.array(z.string().max(30)).max(20).default([]),
})

export const clientUpdateSchema = z
  .object({
    name: z.string().min(1).max(80),
    phone: z.string().min(6).max(24),
    email: z.string().email(),
    notes: z.string().max(2000),
    tags: z.array(z.string().max(30)).max(20),
  })
  .partial()
  .extend({ id: syncIdSchema })

export const appointmentPayloadSchema = z.object({
  id: syncIdSchema,
  clientId: syncIdSchema,
  employeeId: syncIdSchema,
  serviceId: syncIdSchema,
  startAt: z.string().datetime(),
  durationMin: z.number().int().positive().max(1440),
  status: z
    .enum(['PENDING', 'CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CANCELLED', 'CONFLICTED'])
    .default('PENDING'),
  notes: z.string().max(2000).optional(),
  priceCUP: z.number().min(0).default(0),
  priceUSD: z.number().min(0).default(0),
  paymentMethod: z.string().max(30).optional(),
})

export const appointmentUpdateSchema = z
  .object({
    clientId: syncIdSchema,
    employeeId: syncIdSchema,
    serviceId: syncIdSchema,
    startAt: z.string().datetime(),
    durationMin: z.number().int().positive().max(1440),
    status: z.enum(['PENDING', 'CONFIRMED', 'ATTENDED', 'NO_SHOW', 'CANCELLED', 'CONFLICTED']),
    notes: z.string().max(2000),
    priceCUP: z.number().min(0),
    priceUSD: z.number().min(0),
    paymentMethod: z.string().max(30),
  })
  .partial()
  .extend({ id: syncIdSchema })

export const schedulePayloadSchema = z.object({
  id: syncIdSchema,
  employeeId: syncIdSchema.nullable().default(null),
  dayOfWeek: z.number().int().min(0).max(6),
  openTime: timeSchema,
  closeTime: timeSchema,
  isActive: z.boolean().default(true),
})

export const scheduleUpdateSchema = z
  .object({
    employeeId: syncIdSchema.nullable(),
    dayOfWeek: z.number().int().min(0).max(6),
    openTime: timeSchema,
    closeTime: timeSchema,
    isActive: z.boolean(),
  })
  .partial()
  .extend({ id: syncIdSchema })

export const blockPayloadSchema = z.object({
  id: syncIdSchema,
  employeeId: syncIdSchema.nullable().default(null),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().min(1).max(200),
})

export const blockUpdateSchema = z
  .object({
    employeeId: syncIdSchema.nullable(),
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),
    reason: z.string().min(1).max(200),
  })
  .partial()
  .extend({ id: syncIdSchema })
