import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/dexie'
import { runOrQueue, upsertLocalRecord } from '../lib/offline'
import { useAuthStore } from '../stores/auth.store'
import type { Block } from '@reservaya/shared'

export interface BlockInput {
  employeeId?: string | null
  startAt: string
  endAt: string
  reason: string
}

export function useBlocks(query: { from?: string; to?: string; employeeId?: string }) {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const online = typeof navigator !== 'undefined' && navigator.onLine

  const apiQuery = useQuery<Block[]>({
    queryKey: ['blocks', businessId, query],
    queryFn: async () => {
      const response = await api.get<{ items: Block[] }>('/api/v1/blocks', { params: query })
      return response.data.items
    },
    enabled: online && Boolean(businessId),
  })

  const localData = useLiveQuery(
    async () => {
      if (!businessId) return undefined
      const all = await db.blocks.where('businessId').equals(businessId).toArray()
      return all
        .filter((block) => (!query.employeeId ? true : block.employeeId === query.employeeId))
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
    },
    [businessId, query.employeeId],
  )

  return {
    data: online ? apiQuery.data : (localData ?? undefined),
    isLoading: online ? apiQuery.isLoading : localData === undefined,
  }
}

export function useBlockMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['blocks'] })
    void queryClient.invalidateQueries({ queryKey: ['availability'] })
  }

  const create = useMutation({
    mutationFn: async (input: BlockInput) => {
      const payload = { ...input, clientMutationId: `blk-${Date.now()}` }
      return runOrQueue({
        entity: 'block',
        operation: 'create',
        payload,
        apiCall: async () => {
          const response = await api.post<Block>('/api/v1/blocks', payload)
          return response.data
        },
        localWrite: () => upsertLocalRecord('blocks', { ...payload, id: `local-${payload.clientMutationId}` }),
      })
    },
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) =>
      runOrQueue({
        entity: 'block',
        operation: 'delete',
        payload: { id },
        apiCall: async () => {
          await api.delete(`/api/v1/blocks/${id}`)
          return undefined
        },
        localWrite: async () => {
          await db.blocks.delete(id)
        },
      }),
    onSuccess: invalidate,
  })

  return { create, remove }
}
