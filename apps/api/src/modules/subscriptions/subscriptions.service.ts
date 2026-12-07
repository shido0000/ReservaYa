import type { Plan } from '@prisma/client'
import type { SerializedLimits } from '../../config/limits'
import { getEffectivePlan, PLAN_LIMITS, serializeLimits } from '../../config/limits'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'

export interface SubscriptionUsage {
  employees: number
  services: number
  appointmentsThisMonth: number
  clients: number
}

export interface SubscriptionState {
  plan: Plan
  planExpiresAt: string | null
  limits: SerializedLimits
  usage: SubscriptionUsage
}

async function countUsage(businessId: string): Promise<SubscriptionUsage> {
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1)

  const [employees, services, clients, appointmentsThisMonth] = await Promise.all([
    prisma.employee.count({ where: { businessId } }),
    prisma.service.count({ where: { businessId } }),
    prisma.client.count({ where: { businessId } }),
    prisma.appointment.count({
      where: { businessId, startAt: { gte: monthStart, lt: monthEnd } },
    }),
  ])

  return { employees, services, clients, appointmentsThisMonth }
}

export async function getState(businessId: string): Promise<SubscriptionState> {
  const business = await prisma.business.findUnique({ where: { id: businessId } })
  if (!business) throw AppError.notFound('Negocio no encontrado')

  const plan = getEffectivePlan(business.plan, business.planExpiresAt)
  const usage = await countUsage(businessId)

  return {
    plan,
    planExpiresAt: business.planExpiresAt?.toISOString() ?? null,
    limits: serializeLimits(PLAN_LIMITS[plan]),
    usage,
  }
}

export interface ActivationResult {
  plan: Plan
  planExpiresAt: string
}

export async function activate(
  userId: string,
  businessId: string,
  code: string,
): Promise<ActivationResult> {
  const membership = await prisma.membership.findUnique({
    where: { userId_businessId: { userId, businessId } },
  })
  if (!membership || membership.role === 'STAFF') {
    throw AppError.forbidden('Solo OWNER o ADMIN pueden activar un plan')
  }

  const now = new Date()

  return prisma.$transaction(async (tx) => {
    const activationCode = await tx.activationCode.findUnique({ where: { code } })
    if (!activationCode) throw AppError.notFound('C\u00f3digo de activaci\u00f3n no encontrado')

    const claim = await tx.activationCode.updateMany({
      where: { id: activationCode.id, usedAt: null },
      data: { usedAt: now, usedByBusinessId: businessId },
    })
    if (claim.count === 0) {
      throw AppError.conflict('El c\u00f3digo de activaci\u00f3n ya fue utilizado')
    }

    const planExpiresAt = new Date(now)
    planExpiresAt.setDate(planExpiresAt.getDate() + activationCode.durationDays)

    const subscription = await tx.subscription.create({
      data: {
        businessId,
        plan: activationCode.plan,
        status: 'ACTIVE',
        startedAt: now,
        expiresAt: planExpiresAt,
        activationCodeId: activationCode.id,
      },
    })

    await tx.business.update({
      where: { id: businessId },
      data: { plan: activationCode.plan, planExpiresAt },
    })

    await tx.auditLog.create({
      data: {
        businessId,
        userId,
        action: 'ACTIVATE_PLAN',
        entity: 'subscription',
        entityId: subscription.id,
        payload: { code: activationCode.code, plan: activationCode.plan } as never,
      },
    })

    return { plan: activationCode.plan, planExpiresAt: planExpiresAt.toISOString() }
  })
}
