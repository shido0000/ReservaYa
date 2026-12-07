import type {
  FastifyInstance,
  FastifyRequest,
  preHandlerHookHandler,
} from 'fastify'
import type { Plan, Role } from '@prisma/client'
import fp from 'fastify-plugin'
import type { LimitResource } from '../config/limits'
import { getEffectivePlan, getLimits } from '../config/limits'
import { AppError } from '../lib/errors'
import { prisma } from '../lib/prisma'

function requireBusinessId(request: FastifyRequest): string {
  if (!request.user) throw AppError.unauthorized()
  if (!request.user.businessId) {
    throw AppError.forbidden('No hay un negocio activo en el token')
  }
  return request.user.businessId
}

async function loadTenant(
  request: FastifyRequest,
): Promise<NonNullable<FastifyRequest['tenant']>> {
  const businessId = requireBusinessId(request)
  const business = await prisma.business.findUnique({ where: { id: businessId } })
  if (!business) throw AppError.notFound('Negocio no encontrado')

  const plan = getEffectivePlan(business.plan, business.planExpiresAt)
  const limits = getLimits(plan, business.planExpiresAt)
  request.tenant = { businessId, plan, limits }
  return request.tenant
}

async function countUsage(businessId: string, resource: LimitResource): Promise<number> {
  switch (resource) {
    case 'employees':
      return prisma.employee.count({ where: { businessId } })
    case 'services':
      return prisma.service.count({ where: { businessId } })
    case 'clients':
      return prisma.client.count({ where: { businessId } })
    case 'appointmentsPerMonth': {
      const now = new Date()
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
      return prisma.appointment.count({
        where: { businessId, startAt: { gte: start, lt: end } },
      })
    }
  }
}

const RESOURCE_LABELS: Record<LimitResource, string> = {
  employees: 'empleados',
  services: 'servicios',
  appointmentsPerMonth: 'citas del mes',
  clients: 'clientes',
}

export default fp(
  async function tenantPlugin(app: FastifyInstance) {
    app.decorate(
      'requireRole',
      (...roles: Role[]): preHandlerHookHandler =>
        async (request: FastifyRequest) => {
          if (!request.user) throw AppError.unauthorized()
          if (!request.user.role || !roles.includes(request.user.role)) {
            throw AppError.forbidden('No tienes permisos para esta operaci\u00f3n')
          }
        },
    )

    app.decorate(
      'requirePlan',
      (...plans: Plan[]): preHandlerHookHandler =>
        async (request: FastifyRequest) => {
          const tenant = await loadTenant(request)
          if (!plans.includes(tenant.plan)) {
            throw AppError.forbidden(
              `Tu plan ${tenant.plan} no incluye esta funci\u00f3n. Planes permitidos: ${plans.join(', ')}`,
            )
          }
        },
    )

    app.decorate(
      'enforceLimit',
      async (businessId: string, resource: LimitResource, max?: number) => {
        const business = await prisma.business.findUnique({ where: { id: businessId } })
        if (!business) throw AppError.notFound('Negocio no encontrado')

        const plan = getEffectivePlan(business.plan, business.planExpiresAt)
        const limit = max ?? getLimits(plan, business.planExpiresAt)[resource]
        if (limit === Number.POSITIVE_INFINITY) return

        const usage = await countUsage(businessId, resource)
        if (usage >= limit) {
          throw AppError.planLimitReached(
            `Has alcanzado el l\u00edmite de ${RESOURCE_LABELS[resource]} de tu plan ${plan} (${limit}). ` +
              'Activa un c\u00f3digo de upgrade para ampliarlo.',
          )
        }
      },
    )
  },
  { name: 'tenant-plugin', dependencies: ['auth-plugin'] },
)

function requireBusiness(request: FastifyRequest): string {
  if (!request.user) throw AppError.unauthorized()
  if (!request.user.businessId) {
    throw AppError.forbidden('No hay un negocio activo en el token')
  }
  return request.user.businessId
}

export { loadTenant, countUsage, requireBusiness }
