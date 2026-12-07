import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/dexie'
import { runOrQueue, upsertLocalRecord } from '../lib/offline'
import { useAuthStore } from '../stores/auth.store'
import type { Client } from '@reservaya/shared'
import type { ClientDetailResponse, Paginated } from '../types/api'

export interface ClientInput {
  name: string
  phone: string
  email?: string
  notes?: string
  tags?: string[]
}

export function useClients(query: { q?: string; page?: number; pageSize?: number }) {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const online = typeof navigator !== 'undefined' && navigator.onLine
  const params = {
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 20,
    ...(query.q ? { q: query.q } : {}),
  }

  const apiQuery = useQuery<Paginated<Client>>({
    queryKey: ['clients', businessId, params],
    queryFn: async () => {
      const response = await api.get<Paginated<Client>>('/api/v1/clients', { params })
      return response.data
    },
    enabled: online && Boolean(businessId),
    placeholderData: (previous) => previous,
  })

  const localData = useLiveQuery(
    async () => {
      if (!businessId) return undefined
      const all = await db.clients.where('businessId').equals(businessId).toArray()
      const filtered = query.q
        ? all.filter(
            (client) =>
              client.name.toLowerCase().includes(query.q!.toLowerCase()) ||
              client.phone.includes(query.q!),
          )
        : all
      const page = query.page ?? 1
      const pageSize = query.pageSize ?? 20
      return {
        items: filtered.slice((page - 1) * pageSize, page * pageSize),
        total: filtered.length,
        page,
        pageSize,
      }
    },
    [businessId, query.q, query.page, query.pageSize],
  )

  return {
    data: online ? apiQuery.data : localData,
    isLoading: online ? apiQuery.isLoading : localData === undefined,
  }
}

export function useClient(id: string | undefined) {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  return useQuery<ClientDetailResponse>({
    queryKey: ['client', businessId, id],
    queryFn: async () => {
      const response = await api.get<ClientDetailResponse>(`/api/v1/clients/${id}`)
      return response.data
    },
    enabled: Boolean(businessId && id),
  })
}

export function useClientMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['clients'] })
    void queryClient.invalidateQueries({ queryKey: ['client'] })
    void queryClient.invalidateQueries({ queryKey: ['subscription'] })
  }

  const create = useMutation({
    mutationFn: async (input: ClientInput) => {
      const payload = { ...input, clientMutationId: `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` }
      return runOrQueue({
        entity: 'client',
        operation: 'create',
        payload,
        apiCall: async () => {
          // POST /clients devuelve el cliente directamente (upsert por teléfono)
          const response = await api.post<Client>('/api/v1/clients', payload)
          // write-through: deja el registro en Dexie para lecturas offline
          await upsertLocalRecord('clients', response.data as unknown as Record<string, unknown>)
          return response.data
        },
        localWrite: () => upsertLocalRecord('clients', { ...payload, id: `local-${payload.clientMutationId}` }),
      })
    },
    onSuccess: invalidate,
  })

  const update = useMutation({
    mutationFn: async ({ id, ...input }: ClientInput & { id: string }) =>
      runOrQueue({
        entity: 'client',
        operation: 'update',
        payload: { id, ...input },
        apiCall: async () => {
          const response = await api.patch<Client>(`/api/v1/clients/${id}`, input)
          await upsertLocalRecord('clients', response.data as unknown as Record<string, unknown>)
          return response.data
        },
        localWrite: () => upsertLocalRecord('clients', { id, ...input }),
      }),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) =>
      runOrQueue({
        entity: 'client',
        operation: 'delete',
        payload: { id },
        apiCall: async () => {
          await api.delete(`/api/v1/clients/${id}`)
          return undefined
        },
        localWrite: async () => {
          await db.clients.delete(id)
        },
      }),
    onSuccess: invalidate,
  })

  return { create, update, remove }
}
