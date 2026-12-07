import { z } from 'zod'
import { AppError } from './errors'

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export function parsePagination(query: unknown): {
  page: number
  pageSize: number
  skip: number
  take: number
} {
  const { page, pageSize } = paginationQuerySchema.parse(query ?? {})
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize }
}

export function paginated<T>(
  items: T[],
  total: number,
  page: number,
  pageSize: number,
): Paginated<T> {
  return { items, total, page, pageSize }
}

const isoDateSchema = z.string().datetime({ offset: true })

export function parseDateRange(
  query: { from?: unknown; to?: unknown },
  maxDays?: number,
): { from: Date; to: Date } {
  const fromResult = isoDateSchema.safeParse(query.from)
  const toResult = isoDateSchema.safeParse(query.to)
  if (!fromResult.success || !toResult.success) {
    throw AppError.validation('from y to deben ser fechas ISO 8601')
  }

  const from = new Date(fromResult.data)
  const to = new Date(toResult.data)
  if (from >= to) {
    throw AppError.validation('from debe ser anterior a to')
  }

  if (maxDays && to.getTime() - from.getTime() > maxDays * 86_400_000) {
    throw AppError.validation(`El rango máximo es de ${maxDays} días`)
  }

  return { from, to }
}
