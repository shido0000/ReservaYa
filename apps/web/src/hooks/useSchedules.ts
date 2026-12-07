import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/dexie'
import { runOrQueue, upsertLocalRecord } from '../lib/offline'
import { useAuthStore } from '../stores/auth.store'
import type { Schedule } from '@reservaya/shared'

export interface ScheduleInput {
  employeeId?: string | null
  dayOfWeek: number
  openTime: string
  closeTime: string
  isActive: boolean
}

export function useSchedules(employeeId?: string | null) {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const online = typeof navigator !== 'undefined' && navigator.onLine

  const apiQuery = useQuery<Schedule[]>({
    queryKey: ['schedules', businessId, employeeId ?? 'business'],
    queryFn: async () => {
      const response = await api.get<{ items: Schedule[] }>('/api/v1/schedules', {
        params: employeeId ? { employeeId } : {},
      })
      return response.data.items
    },
    enabled: online && Boolean(businessId),
  })

  const localData = useLiveQuery(
    async () => {
      if (!businessId) return undefined
      const all = await db.schedules.where('businessId').equals(businessId).toArray()
      return employeeId
        ? all.filter((schedule) => schedule.employeeId === employeeId)
        : all.filter((schedule) => schedule.employeeId === null)
    },
    [businessId, employeeId],
  )

  return {
    data: online ? apiQuery.data : (localData ?? undefined),
    isLoading: online ? apiQuery.isLoading : localData === undefined,
  }
}

export function useScheduleMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['schedules'] })
    void queryClient.invalidateQueries({ queryKey: ['availability'] })
  }

  const save = useMutation({
    mutationFn: async (input: ScheduleInput & { id?: string }) => {
      const { id, ...body } = input
      const payload = { ...body, clientMutationId: `sch-${Date.now()}` }
      return runOrQueue({
        entity: 'schedule',
        operation: id ? 'update' : 'create',
        payload: { id, ...payload },
        apiCall: async () => {
          if (id) {
            const response = await api.patch<Schedule>(`/api/v1/schedules/${id}`, body)
            return response.data
          }
          const response = await api.post<Schedule>('/api/v1/schedules', payload)
          return response.data
        },
        localWrite: () => upsertLocalRecord('schedules', { ...payload, id: id ?? `local-${payload.clientMutationId}` }),
      })
    },
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) =>
      runOrQueue({
        entity: 'schedule',
        operation: 'delete',
        payload: { id },
        apiCall: async () => {
          await api.delete(`/api/v1/schedules/${id}`)
          return undefined
        },
        localWrite: async () => {
          await db.schedules.delete(id)
        },
      }),
    onSuccess: invalidate,
  })

  return { save, remove }
}
