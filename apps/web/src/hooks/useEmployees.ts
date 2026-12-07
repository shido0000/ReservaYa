import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/dexie'
import { newMutationId, runOrQueue, upsertLocalRecord } from '../lib/offline'
import { useAuthStore } from '../stores/auth.store'
import type { Employee } from '@reservaya/shared'

export interface EmployeeInput {
  name: string
  color: string
  isActive: boolean
}

export function useEmployees() {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const online = typeof navigator !== 'undefined' && navigator.onLine

  const apiQuery = useQuery<Employee[]>({
    queryKey: ['employees', businessId],
    queryFn: async () => {
      const response = await api.get<{ items: Employee[] }>('/api/v1/employees?pageSize=100')
      return response.data.items
    },
    enabled: online && Boolean(businessId),
  })

  const localData = useLiveQuery(
    async () => (businessId ? await db.employees.where('businessId').equals(businessId).toArray() : []),
    [businessId],
  )

  return {
    data: online ? apiQuery.data : (localData ?? undefined),
    isLoading: online ? apiQuery.isLoading : localData === undefined,
  }
}

export function useEmployeeMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['employees'] })
    void queryClient.invalidateQueries({ queryKey: ['subscription'] })
  }

  const create = useMutation({
    mutationFn: async (input: EmployeeInput) => {
      const payload = { ...input, clientMutationId: newMutationId() }
      return runOrQueue({
        entity: 'employee',
        operation: 'create',
        payload,
        apiCall: async () => {
          // POST /employees devuelve el empleado directamente
          const response = await api.post<Employee>('/api/v1/employees', payload)
          // write-through: deja el registro en Dexie para lecturas offline
          await upsertLocalRecord('employees', response.data)
          return response.data
        },
        localWrite: () => upsertLocalRecord('employees', { ...payload, id: `local-${payload.clientMutationId}` }),
      })
    },
    onSuccess: invalidate,
  })

  const update = useMutation({
    mutationFn: async ({ id, ...input }: EmployeeInput & { id: string }) =>
      runOrQueue({
        entity: 'employee',
        operation: 'update',
        payload: { id, ...input },
        apiCall: async () => {
          const response = await api.patch<Employee>(`/api/v1/employees/${id}`, input)
          await upsertLocalRecord('employees', response.data)
          return response.data
        },
        localWrite: () => upsertLocalRecord('employees', { id, ...input }),
      }),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) =>
      runOrQueue({
        entity: 'employee',
        operation: 'delete',
        payload: { id },
        apiCall: async () => {
          await api.delete(`/api/v1/employees/${id}`)
          return undefined
        },
        localWrite: async () => {
          await db.employees.delete(id)
        },
      }),
    onSuccess: invalidate,
  })

  return { create, update, remove }
}
