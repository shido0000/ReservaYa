import type {
  Appointment,
  Block,
  Client,
  Employee,
  Plan,
  Schedule,
  Service,
} from '@reservaya/shared'

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export type AppointmentWithRefs = Appointment & {
  client: Client
  employee: Employee
  service: Service
}

export interface SubscriptionState {
  plan: Plan
  planExpiresAt: string | null
  limits: Record<string, number | null>
  usage: Record<string, number>
}

export interface ClientDetailResponse {
  client: Client
  lastAppointments: (Appointment & { employee: Employee; service: Service })[]
  stats: {
    totalAppointments: number
    completed: number
    noShows: number
    totalRevenueCUP: number
  }
}

export interface AvailabilitySlot {
  startAt: string
  available: boolean
}

export interface AvailabilityResponse {
  date: string
  employeeId: string | null
  serviceId: string
  slots: AvailabilitySlot[]
}

export type { Appointment, Block, Client, Employee, Schedule, Service }
