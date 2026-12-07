import type { Plan } from '@prisma/client'

export type LimitResource = 'employees' | 'services' | 'appointmentsPerMonth' | 'clients'

export interface PlanLimits {
  employees: number
  services: number
  appointmentsPerMonth: number
  clients: number
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  FREE: {
    employees: 1,
    services: 3,
    appointmentsPerMonth: 30,
    clients: 30,
  },
  PRO: {
    employees: 20,
    services: 50,
    appointmentsPerMonth: 10000,
    clients: 10000,
  },
  ENTERPRISE: {
    employees: Number.POSITIVE_INFINITY,
    services: Number.POSITIVE_INFINITY,
    appointmentsPerMonth: Number.POSITIVE_INFINITY,
    clients: Number.POSITIVE_INFINITY,
  },
}

export function getEffectivePlan(plan: Plan, planExpiresAt: Date | null): Plan {
  if (plan !== 'FREE' && planExpiresAt && planExpiresAt.getTime() <= Date.now()) {
    return 'FREE'
  }
  return plan
}

export function getLimits(plan: Plan, planExpiresAt: Date | null): PlanLimits {
  return PLAN_LIMITS[getEffectivePlan(plan, planExpiresAt)]
}

export type SerializedLimits = Record<LimitResource, number | null>

export function serializeLimits(limits: PlanLimits): SerializedLimits {
  return {
    employees: Number.isFinite(limits.employees) ? limits.employees : null,
    services: Number.isFinite(limits.services) ? limits.services : null,
    appointmentsPerMonth: Number.isFinite(limits.appointmentsPerMonth)
      ? limits.appointmentsPerMonth
      : null,
    clients: Number.isFinite(limits.clients) ? limits.clients : null,
  }
}
