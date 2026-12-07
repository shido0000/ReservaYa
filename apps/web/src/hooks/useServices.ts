import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/dexie'
import { runOrQueue, upsertLocalRecord } from '../lib/offline'
import { useAuthStore } from '../stores/auth.store'
import type { Service } from '@reservaya/shared'

export interface ServiceInput {
  name: string
  durationMin: number
  priceCUP: number
  priceUSD: number
  isActive: boolean
}

export function useServices() {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const online = typeof navigator !== 'undefined' && navigator.onLine

  const apiQuery = useQuery<Service[]>({
    queryKey: ['services', businessId],
    queryFn: async () => {
      const response = await api.get<{ items: Service[] }>('/api/v1/services?pageSize=100')
      return response.data.items
    },
    enabled: online && Boolean(businessId),
  })

  const localData = useLiveQuery(
    async () => (businessId ? await db.services.where('businessId').equals(businessId).toArray() : []),
    [businessId],
  )

  return {
    data: online ? apiQuery.data : (localData ?? undefined),
    isLoading: online ? apiQuery.isLoading : localData === undefined,
  }
}

export function useServiceMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['services'] })
    void queryClient.invalidateQueries({ queryKey: ['subscription'] })
  }

  const create = useMutation({
    mutationFn: async (input: ServiceInput) => {
      const payload = { ...input, clientMutationId: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
      return runOrQueue({
        entity: 'service',
        operation: 'create',
        payload,
        apiCall: async () => {
          // POST /services devuelve el servicio directamente
          const response = await api.post<Service>('/api/v1/services', payload)
          // write-through: deja el registro en Dexie para lecturas offline
          await upsertLocalRecord('services', response.data)
          return response.data
        },
        localWrite: () => upsertLocalRecord('services', { ...payload, id: `local-${payload.clientMutationId}` }),
      })
    },
    onSuccess: invalidate,
  })

  const update = useMutation({
    mutationFn: async ({ id, ...input }: ServiceInput & { id: string }) =>
      runOrQueue({
        entity: 'service',
        operation: 'update',
        payload: { id, ...input },
        apiCall: async () => {
          const response = await api.patch<Service>(`/api/v1/services/${id}`, input)
          await upsertLocalRecord('services', response.data)
          return response.data
        },
        localWrite: () => upsertLocalRecord('services', { id, ...input }),
      }),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) =>
      runOrQueue({
        entity: 'service',
        operation: 'delete',
        payload: { id },
        apiCall: async () => {
          await api.delete(`/api/v1/services/${id}`)
          return undefined
        },
        localWrite: async () => {
          await db.services.delete(id)
        },
      }),
    onSuccess: invalidate,
  })

  return { create, update, remove }
}
