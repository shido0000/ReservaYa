import Dexie, { type Table } from 'dexie'
import type {
  Appointment,
  Block,
  Client,
  Employee,
  Schedule,
  Service,
} from '@reservaya/shared'

export interface QueuedMutation {
  id?: number
  clientMutationId: string
  entity: string
  operation: string
  payload: Record<string, unknown>
  updatedAt: string
  createdAt: number
  status: 'pending' | 'failed'
  attempts: number
}

export interface SyncState {
  key: string
  lastPulledAt: string | null
}

export class ReservayaDatabase extends Dexie {
  employees!: Table<Employee, string>
  services!: Table<Service, string>
  clients!: Table<Client, string>
  appointments!: Table<Appointment, string>
  blocks!: Table<Block, string>
  schedules!: Table<Schedule, string>
  syncQueue!: Table<QueuedMutation, number>
  syncState!: Table<SyncState, string>

  constructor() {
    super('reservaya')
    this.version(1).stores({
      employees: 'id, businessId, updatedAt',
      services: 'id, businessId, updatedAt',
      clients: 'id, businessId, updatedAt, phone',
      appointments: 'id, businessId, updatedAt, employeeId, clientId, status, startAt, clientMutationId',
      blocks: 'id, businessId, updatedAt, employeeId, startAt',
      schedules: 'id, businessId, updatedAt, employeeId, dayOfWeek',
      syncQueue: '++id, &clientMutationId, status, createdAt',
      syncState: 'key',
    })
  }
}

export const db = new ReservayaDatabase()

/**
 * Sincroniza registros del negocio en Dexie.
 * - full: borra los registros del negocio y reinserta todo (pull inicial).
 * - incremental: solo inserta/actualiza los cambios recibidos; borrar aquí
 *   destruiría los registros que no cambiaron (data loss del caché local).
 */
export async function replaceBusinessRecords<T extends { id: string }>(
  table: Table<T, string>,
  businessId: string,
  records: T[],
  { full }: { full: boolean } = { full: true },
): Promise<void> {
  await db.transaction('rw', table, async () => {
    if (full) {
      await table.where('businessId').equals(businessId).delete()
    }
    await table.bulkPut(records)
  })
}
