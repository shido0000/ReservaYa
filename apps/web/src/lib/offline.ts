import { api, ApiError } from './api'
import { queueMutation } from './sync'
import { db } from './dexie'
import { useAuthStore } from '../stores/auth.store'

function isOfflineCause(error: unknown): boolean {
  return (
    typeof navigator !== 'undefined' && !navigator.onLine
  ) || (
    error instanceof ApiError && (error.code === 'NETWORK' || error.statusCode === 0)
  )
}

export interface OfflineMutationOptions {
  entity: string
  operation: string
  payload: Record<string, unknown>
  apiCall: () => Promise<unknown>
  localWrite?: () => Promise<void>
}

export async function runOrQueue(options: OfflineMutationOptions): Promise<unknown> {
  const online = typeof navigator !== 'undefined' && navigator.onLine
  if (online) {
    try {
      return await options.apiCall()
    } catch (error) {
      if (isOfflineCause(error)) {
        await queueMutation(options.entity, options.operation, options.payload)
        await options.localWrite?.()
        return undefined
      }
      throw error
    }
  }
  await queueMutation(options.entity, options.operation, options.payload)
  await options.localWrite?.()
  return undefined
}

export function newMutationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `mut-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export async function upsertLocalAppointment(appointment: Record<string, unknown>): Promise<void> {
  const businessId = useAuthStore.getState().activeBusinessId
  if (!businessId) return
  const existing = appointment.id
    ? await db.appointments.get(appointment.id as string)
    : undefined
  const now = new Date().toISOString()
  await db.appointments.put({
    businessId,
    clientId: (appointment.clientId as string) ?? existing?.clientId ?? '',
    employeeId: (appointment.employeeId as string) ?? existing?.employeeId ?? '',
    serviceId: (appointment.serviceId as string) ?? existing?.serviceId ?? '',
    startAt: (appointment.startAt as string) ?? existing?.startAt ?? '',
    durationMin: (appointment.durationMin as number) ?? existing?.durationMin ?? 30,
    status: (appointment.status as never) ?? existing?.status ?? 'PENDING',
    notes: (appointment.notes as string | null) ?? existing?.notes ?? null,
    priceCUP: existing?.priceCUP ?? 0,
    priceUSD: existing?.priceUSD ?? 0,
    paymentMethod: existing?.paymentMethod ?? null,
    paidCUP: (appointment.paidCUP as number | null | undefined) ?? existing?.paidCUP ?? null,
    code: existing?.code ?? null,
    clientMutationId:
      (appointment.clientMutationId as string) ?? existing?.clientMutationId ?? newMutationId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    id: (appointment.id as string) ?? existing?.id ?? `local-${newMutationId()}`,
  })
}

export async function upsertLocalRecord(
  table: 'employees' | 'services' | 'clients' | 'blocks' | 'schedules',
  record: object & { id?: string },
): Promise<void> {
  const businessId = useAuthStore.getState().activeBusinessId
  // Sin id no hay clave primaria que upsertar (respuesta incompleta del servidor):
  // el registro llegará con el próximo pull.
  if (!businessId || !record.id) return
  const now = new Date().toISOString()
  const existing = record.id ? ((await db[table].get(record.id)) as unknown as Record<string, unknown> | undefined) : undefined
  await db[table].put({
    ...(existing as Record<string, unknown>),
    businessId,
    ...record,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  } as never)
}

export async function removeLocalRecord(
  table: 'employees' | 'services' | 'clients',
  id: string,
): Promise<void> {
  await db[table].delete(id)
}

export { api }
