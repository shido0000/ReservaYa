import { format, parseISO } from 'date-fns'

export function parseDateOnly(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d))
}

export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

export function dayOfWeekUtc(date: string): number {
  return parseDateOnly(date).getUTCDay()
}

export function formatDay(date: string | Date): string {
  const parsed = typeof date === 'string' ? parseISO(date) : date
  return format(parsed, 'dd/MM/yyyy')
}

export function formatDayLong(date: string | Date): string {
  const parsed = typeof date === 'string' ? parseISO(date) : date
  return format(parsed, "EEEE d 'de' MMMM", {})
}

export function formatIsoTime(iso: string): string {
  return format(parseISO(iso), 'HH:mm')
}

export function formatIsoDateTime(iso: string): string {
  return format(parseISO(iso), 'dd/MM/yyyy HH:mm')
}
