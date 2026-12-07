export type Currency = 'CUP' | 'USD'

const FORMATTERS: Record<Currency, Intl.NumberFormat> = {
  CUP: new Intl.NumberFormat('es-CU', { style: 'currency', currency: 'CUP', maximumFractionDigits: 0 }),
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }),
}

export function formatMoney(amount: number, currency: Currency = 'CUP'): string {
  return FORMATTERS[currency].format(amount)
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

export function formatPhone(phone: string): string {
  if (phone.length < 8) return phone
  return `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`
}

export function maskPhone(phone: string): string {
  if (phone.length <= 6) return '*'.repeat(phone.length)
  return `${phone.slice(0, 4)}${'*'.repeat(Math.max(phone.length - 6, 1))}${phone.slice(-2)}`
}
