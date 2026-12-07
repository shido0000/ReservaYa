import type { SyncMutation, SyncPullResponse, SyncPushResponse } from '@reservaya/shared'
import { api } from './api'
import { db, replaceBusinessRecords, type QueuedMutation } from './dexie'
import { useAuthStore, selectIsAuthenticated } from '../stores/auth.store'

const FLUSH_BATCH_SIZE = 50
const BASE_BACKOFF_MS = 1_000
const FLUSH_INTERVAL_MS = 30_000
const SYNC_STATE_KEY = 'sync-state'

function newMutationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `mut-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export async function queueMutation(
  entity: string,
  operation: string,
  payload: Record<string, unknown>,
  clientMutationId: string = newMutationId(),
): Promise<string> {
  const mutation: QueuedMutation = {
    clientMutationId,
    entity,
    operation,
    payload,
    updatedAt: new Date().toISOString(),
    createdAt: Date.now(),
    status: 'pending',
    attempts: 0,
  }
  await db.syncQueue.put(mutation)
  return clientMutationId
}

function backoffMs(attempts: number): number {
  return Math.min(BASE_BACKOFF_MS * 2 ** attempts, 5 * 60_000)
}

export async function flush(): Promise<void> {
  if (!selectIsAuthenticated(useAuthStore.getState())) return

  const pending = await db.syncQueue.where('status').equals('pending').sortBy('createdAt')
  for (let i = 0; i < pending.length; i += FLUSH_BATCH_SIZE) {
    const batch = pending.slice(i, i + FLUSH_BATCH_SIZE)
    const mutations: SyncMutation[] = batch.map((m) => ({
      clientMutationId: m.clientMutationId,
      entity: m.entity as SyncMutation['entity'],
      operation: m.operation as SyncMutation['operation'],
      payload: m.payload,
      updatedAt: m.updatedAt,
    }))

    try {
      const response = await api.post<SyncPushResponse>('/api/v1/sync/push', { mutations })
      const appliedIds = new Set(response.data.applied.map((a) => a.clientMutationId))
      const applied = batch.filter((m) => appliedIds.has(m.clientMutationId))
      const remaining = batch.filter((m) => !appliedIds.has(m.clientMutationId))
      await db.syncQueue.bulkDelete(applied.map((m) => m.id!).filter(Boolean))
      await Promise.all(
        remaining.map((m) =>
          db.syncQueue.update(m.id!, { status: 'pending', attempts: m.attempts + 1 }),
        ),
      )
    } catch {
      await Promise.all(
        batch.map((m) =>
          db.syncQueue.update(m.id!, {
            status: 'pending',
            attempts: m.attempts + 1,
          }),
        ),
      )
      return
    }
  }
}

export async function pull(since?: string): Promise<SyncPullResponse | null> {
  const { activeBusinessId } = useAuthStore.getState()
  if (!activeBusinessId) return null

  const effectiveSince =
    since ?? (await db.syncState.get(SYNC_STATE_KEY))?.lastPulledAt ?? undefined

  const response = await api.get<SyncPullResponse>('/api/v1/sync/pull', {
    params: effectiveSince ? { since: effectiveSince } : {},
  })
  const { changes, serverTime } = response.data

  // Pull completo (sin `since`): reemplaza todo el caché del negocio.
  // Pull incremental: solo aplica los cambios recibidos (ver replaceBusinessRecords).
  const full = !effectiveSince
  await replaceBusinessRecords(db.employees, activeBusinessId, changes.employees, { full })
  await replaceBusinessRecords(db.services, activeBusinessId, changes.services, { full })
  await replaceBusinessRecords(db.clients, activeBusinessId, changes.clients, { full })
  await replaceBusinessRecords(db.appointments, activeBusinessId, changes.appointments, { full })
  await replaceBusinessRecords(db.blocks, activeBusinessId, changes.blocks, { full })
  await replaceBusinessRecords(db.schedules, activeBusinessId, changes.schedules, { full })
  await db.syncState.put({ key: SYNC_STATE_KEY, lastPulledAt: serverTime })

  return response.data
}

let flushTimer: ReturnType<typeof setInterval> | null = null
let flushTimeout: ReturnType<typeof setTimeout> | null = null

export function scheduleRetry(attempts: number) {
  if (flushTimeout) clearTimeout(flushTimeout)
  flushTimeout = setTimeout(() => {
    void flush().then(() => {
      void pendingCount().then((count) => {
        if (count > 0) scheduleRetry(attempts + 1)
      })
    })
  }, backoffMs(attempts))
}

export async function pendingCount(): Promise<number> {
  return db.syncQueue.where('status').equals('pending').count()
}

export function startSyncLoop(): () => void {
  const onOnline = () => {
    void flush()
    void pull().catch(() => undefined)
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', () => undefined)

  flushTimer = setInterval(() => {
    if (navigator.onLine) {
      void pendingCount().then((count) => {
        if (count > 0) void flush()
      })
    }
  }, FLUSH_INTERVAL_MS)

  return () => {
    window.removeEventListener('online', onOnline)
    if (flushTimer) clearInterval(flushTimer)
    if (flushTimeout) clearTimeout(flushTimeout)
  }
}
