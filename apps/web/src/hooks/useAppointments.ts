import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { api } from '../lib/api'
import { db } from '../lib/dexie'
import { newMutationId, runOrQueue, upsertLocalAppointment } from '../lib/offline'
import { useAuthStore } from '../stores/auth.store'
import type { Paginated, AppointmentWithRefs } from '../types/api'
import type { Appointment, Client, Employee, Service } from '@reservaya/shared'

export interface AppointmentRangeQuery {
  from: string
  to: string
  employeeId?: string
  status?: string
}

export interface CreateAppointmentInput {
  clientId?: string
  client?: { name: string; phone: string }
  employeeId: string
  serviceId: string
  startAt: string
  durationMin?: number
  notes?: string
}

interface LocalRefSources {
  clients: Client[]
  employees: Employee[]
  services: Service[]
  businessId: string | null
  /** Si true, relee las tablas de Dexie para completar las referencias faltantes. */
  lookups?: boolean
}

/**
 * Une citas locales (Dexie) con sus referencias cliente/empleado/servicio.
 * Usa placeholders neutros cuando falta una referencia para que la agenda
 * nunca se rompa por datos incompletos del caché offline.
 */
function joinLocalRefs(
  appointments: Appointment[],
  { clients, employees, services, businessId }: LocalRefSources,
): AppointmentWithRefs[] {
  const clientById = new Map(clients.map((c) => [c.id, c]))
  const employeeById = new Map(employees.map((e) => [e.id, e]))
  const serviceById = new Map(services.map((s) => [s.id, s]))
  const now = new Date().toISOString()
  return appointments
    .map((appointment) => {
      const client = clientById.get(appointment.clientId) ?? {
        id: appointment.clientId,
        name: 'Cliente',
        phone: '',
        email: null,
        notes: null,
        tags: [],
        businessId: businessId ?? appointment.businessId,
        createdAt: now,
        updatedAt: now,
      }
      const employee = employeeById.get(appointment.employeeId) ?? {
        id: appointment.employeeId,
        name: 'Empleado',
        color: '#3B82F6',
        isActive: true,
        businessId: businessId ?? appointment.businessId,
        createdAt: now,
        updatedAt: now,
      }
      const service = serviceById.get(appointment.serviceId) ?? {
        id: appointment.serviceId,
        name: 'Servicio',
        durationMin: appointment.durationMin,
        priceCUP: appointment.priceCUP,
        priceUSD: appointment.priceUSD,
        isActive: true,
        businessId: businessId ?? appointment.businessId,
        createdAt: now,
        updatedAt: now,
      }
      return { ...appointment, client, employee, service }
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
}

export function useAppointments(query: AppointmentRangeQuery) {
  const businessId = useAuthStore((state) => state.activeBusinessId)
  const online = typeof navigator !== 'undefined' && navigator.onLine
  const params = {
    from: query.from,
    to: query.to,
    ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    ...(query.status ? { status: query.status } : {}),
    pageSize: 100, // máximo permitido por la API
  }

  const apiQuery = useQuery<Paginated<AppointmentWithRefs>>({
    queryKey: ['appointments', businessId, params],
    queryFn: async () => {
      const response = await api.get<Paginated<AppointmentWithRefs>>('/api/v1/appointments', {
        params,
      })
      return response.data
    },
    enabled: online && Boolean(businessId),
    placeholderData: (previous) => previous,
  })

  // Citas creadas localmente y aún no sincronizadas (id local-*), con sus
  // referencias ya resueltas desde Dexie. Se muestran siempre: navigator.onLine
  // puede no reflejar la red real (p. ej. emulación de tests) y el usuario debe
  // ver de inmediato lo que acaba de crear.
  const localPending = useLiveQuery(
    async () => {
      if (!businessId) return []
      const [all, clients, employees, services] = await Promise.all([
        db.appointments.where('businessId').equals(businessId).toArray(),
        db.clients.where('businessId').equals(businessId).toArray(),
        db.employees.where('businessId').equals(businessId).toArray(),
        db.services.where('businessId').equals(businessId).toArray(),
      ])
      return joinLocalRefs(
        all.filter((appointment) => String(appointment.id).startsWith('local-')),
        { clients, employees, services, businessId },
      )
    },
    [businessId],
  )

  const localData = useLiveQuery(
    async () => {
      if (!businessId) return undefined
      const all = await db.appointments
        .where('businessId')
        .equals(businessId)
        .toArray()
      const [clients, employees, services] = await Promise.all([
        db.clients.where('businessId').equals(businessId).toArray(),
        db.employees.where('businessId').equals(businessId).toArray(),
        db.services.where('businessId').equals(businessId).toArray(),
      ])
      const fromMs = new Date(query.from).getTime()
      const toMs = new Date(query.to).getTime()
      const filtered = all.filter((appointment) => {
        const t = new Date(appointment.startAt).getTime()
        return (
          t >= fromMs &&
          t < toMs &&
          (!query.employeeId || appointment.employeeId === query.employeeId) &&
          (!query.status || appointment.status === query.status)
        )
      })
      const items = joinLocalRefs(filtered, { clients, employees, services, businessId })
      return { items, total: items.length, page: 1, pageSize: items.length } as Paginated<AppointmentWithRefs>
    },
    [businessId, query.from, query.to, query.employeeId, query.status],
  )

  const data = useMemo(() => {
    const base = online ? apiQuery.data : localData
    if (!base) return base
    const pending = localPending ?? []
    if (pending.length === 0) return base
    const known = new Set(base.items.map((item) => item.clientMutationId ?? item.id))
    const extras = pending.filter(
      (appointment) => !known.has(appointment.clientMutationId ?? appointment.id),
    )
    if (extras.length === 0) return base
    const fromMs = new Date(query.from).getTime()
    const toMs = new Date(query.to).getTime()
    const inRange = extras.filter((appointment) => {
      const t = new Date(appointment.startAt).getTime()
      return (
        t >= fromMs &&
        t < toMs &&
        (!query.employeeId || appointment.employeeId === query.employeeId) &&
        (!query.status || appointment.status === query.status)
      )
    })
    if (inRange.length === 0) return base
    const items = [...base.items, ...inRange].sort((a, b) =>
      a.startAt.localeCompare(b.startAt),
    )
    return { ...base, items, total: Math.max(base.total, items.length) } as Paginated<AppointmentWithRefs>
  }, [online, apiQuery.data, localData, localPending, businessId, query.from, query.to, query.employeeId, query.status])

  return {
    data,
    isLoading: online ? apiQuery.isLoading : localData === undefined,
  }
}

export function useAppointmentMutations() {
  const queryClient = useQueryClient()
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['appointments'] })
    void queryClient.invalidateQueries({ queryKey: ['availability'] })
    void queryClient.invalidateQueries({ queryKey: ['subscription'] })
  }

  const create = useMutation({
    mutationFn: async (input: CreateAppointmentInput) => {
      const payload = { ...input, clientMutationId: newMutationId() }
      return runOrQueue({
        entity: 'appointment',
        operation: 'create',
        payload,
        apiCall: async () => {
          const response = await api.post<AppointmentWithRefs>('/api/v1/appointments', payload)
          return response.data
        },
        localWrite: () => upsertLocalAppointment(payload as Record<string, unknown>),
      })
    },
    onSuccess: invalidate,
  })

  const updateStatus = useMutation({
    mutationFn: async ({ id, status, notes }: { id: string; status: string; notes?: string }) => {
      const result = runOrQueue({
        entity: 'appointment',
        operation: 'update',
        payload: { id, status, notes },
        apiCall: async () => {
          const response = await api.patch<AppointmentWithRefs>(`/api/v1/appointments/${id}/status`, {
            status,
            notes,
          })
          return response.data
        },
        localWrite: () => upsertLocalAppointment({ id, status }),
      })
      return result
    },
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: ['appointments'] })
      const snapshots = queryClient.getQueriesData<Paginated<AppointmentWithRefs>>({
        queryKey: ['appointments'],
      })
      for (const [key, value] of snapshots) {
        if (!value) continue
        queryClient.setQueryData<Paginated<AppointmentWithRefs>>(key, {
          ...value,
          items: value.items.map((appointment) =>
            appointment.id === id ? { ...appointment, status: status as never } : appointment,
          ),
        })
      }
      void upsertLocalAppointment({ id, status })
      return { snapshots }
    },
    onError: (_error, _vars, context) => {
      context?.snapshots.forEach(([key, value]) => queryClient.setQueryData(key, value))
    },
    onSuccess: invalidate,
  })

  const reschedule = useMutation({
    mutationFn: async ({
      id,
      startAt,
      employeeId,
      durationMin,
    }: {
      id: string
      startAt: string
      employeeId?: string
      durationMin?: number
    }) => {
      const result = await runOrQueue({
        entity: 'appointment',
        operation: 'update',
        payload: { id, startAt, employeeId, durationMin },
        apiCall: async () => {
          const response = await api.post<AppointmentWithRefs>(`/api/v1/appointments/${id}/reschedule`, {
            startAt,
            employeeId,
            durationMin,
          })
          return response.data
        },
        localWrite: () => upsertLocalAppointment({ id, startAt, employeeId, durationMin }),
      })
      return result
    },
    onMutate: async ({ id, startAt, employeeId }) => {
      const snapshots = queryClient.getQueriesData<Paginated<AppointmentWithRefs>>({
        queryKey: ['appointments'],
      })
      for (const [key, value] of snapshots) {
        if (!value) continue
        queryClient.setQueryData<Paginated<AppointmentWithRefs>>(key, {
          ...value,
          items: value.items.map((appointment) =>
            appointment.id === id
              ? { ...appointment, startAt, employeeId: employeeId ?? appointment.employeeId }
              : appointment,
          ),
        })
      }
      void upsertLocalAppointment({ id, startAt, employeeId })
      return { snapshots }
    },
    onError: (_error, _vars, context) => {
      context?.snapshots.forEach(([key, value]) => queryClient.setQueryData(key, value))
    },
    onSuccess: invalidate,
  })

  const pay = useMutation({
    mutationFn: async ({ id, amountCUP, method }: { id: string; amountCUP: number; method: 'CASH' | 'TRANSFER' }) =>
      runOrQueue({
        entity: 'appointment',
        operation: 'update',
        payload: { id, amountCUP, method },
        apiCall: async () => {
          const response = await api.post<AppointmentWithRefs>(`/api/v1/appointments/${id}/payment`, {
            amountCUP,
            method,
          })
          return response.data
        },
        localWrite: () => upsertLocalAppointment({ id, paidCUP: amountCUP, paymentMethod: method }),
      }),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) =>
      runOrQueue({
        entity: 'appointment',
        operation: 'delete',
        payload: { id },
        apiCall: async () => {
          await api.delete(`/api/v1/appointments/${id}`)
          return undefined
        },
        localWrite: async () => {
          await db.appointments.delete(id)
        },
      }),
    onSuccess: invalidate,
  })

  return { create, updateStatus, reschedule, pay, remove }
}
