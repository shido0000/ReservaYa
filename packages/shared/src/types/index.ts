export type Plan = 'FREE' | 'PRO' | 'ENTERPRISE'

export type Role = 'OWNER' | 'ADMIN' | 'STAFF'

export type AppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'ATTENDED'
  | 'NO_SHOW'
  | 'CANCELLED'
  | 'CONFLICTED'

export interface User {
  id: string
  email: string
  phone: string | null
  name: string
  createdAt: string
  updatedAt: string
}

export interface Business {
  id: string
  name: string
  slug: string
  plan: Plan
  planExpiresAt: string | null
  ownerId: string
  currency: string
  timezone: string
  createdAt: string
  updatedAt: string
}

export interface Membership {
  id: string
  userId: string
  businessId: string
  role: Role
  employeeId: string | null
  createdAt: string
}

export interface Employee {
  id: string
  businessId: string
  name: string
  color: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface Service {
  id: string
  businessId: string
  name: string
  durationMin: number
  priceCUP: number
  priceUSD: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface Client {
  id: string
  businessId: string
  name: string
  phone: string
  email: string | null
  notes: string | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface Appointment {
  id: string
  businessId: string
  clientId: string
  employeeId: string
  serviceId: string
  startAt: string
  durationMin: number
  status: AppointmentStatus
  notes: string | null
  priceCUP: number
  priceUSD: number
  paymentMethod: string | null
  paidCUP: number | null
  code: string | null
  clientMutationId: string
  createdAt: string
  updatedAt: string
}

export interface Schedule {
  id: string
  businessId: string
  employeeId: string | null
  dayOfWeek: number
  openTime: string
  closeTime: string
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface Block {
  id: string
  businessId: string
  employeeId: string | null
  startAt: string
  endAt: string
  reason: string
  createdAt: string
}

export interface Subscription {
  id: string
  businessId: string
  plan: Plan
  status: string
  startedAt: string
  expiresAt: string | null
  activationCodeId: string | null
}

export interface ActivationCode {
  id: string
  code: string
  plan: Plan
  durationDays: number
  usedAt: string | null
  usedByBusinessId: string | null
  createdAt: string
}
