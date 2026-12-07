import type {
  Appointment,
  Block,
  Client,
  Employee,
  Schedule,
  Service,
} from './index.js'

export type SyncEntity = 'employee' | 'service' | 'client' | 'appointment' | 'block' | 'schedule'

export type SyncOperation = 'create' | 'update' | 'delete'

export interface SyncMutation {
  clientMutationId: string
  entity: SyncEntity
  operation: SyncOperation
  payload: Record<string, unknown>
  updatedAt: string
}

export type SyncApplyStatus = 'applied' | 'already_applied'

export interface SyncAppliedMutation {
  clientMutationId: string
  serverId: string | null
  status: SyncApplyStatus
}

export type SyncConflictReason =
  | 'stale_update'
  | 'not_found'
  | 'id_exists_in_other_business'
  | 'duplicate'
  | 'invalid_reference'

export interface SyncConflict {
  clientMutationId: string
  reason: SyncConflictReason
  serverState: Record<string, unknown> | null
}

export interface SyncPushResponse {
  applied: SyncAppliedMutation[]
  conflicts: SyncConflict[]
}

export interface SyncPullChanges {
  employees: Employee[]
  services: Service[]
  clients: Client[]
  appointments: Appointment[]
  blocks: Block[]
  schedules: Schedule[]
}

export interface SyncPullResponse {
  changes: SyncPullChanges
  serverTime: string
}
