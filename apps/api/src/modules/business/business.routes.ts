import type { FastifyInstance } from 'fastify'
import { prisma } from '../../lib/prisma'
import { AppError } from '../../lib/errors'

/**
 * Ajustes del propio negocio (del JWT).
 */
export default async function businessRoutes(app: FastifyInstance) {
  // Marca el onboarding como completado (idempotente: conserva el primer valor).
  app.patch(
    '/onboarded',
    { preHandler: [app.authenticate, app.requireRole('OWNER', 'ADMIN')] },
    async (request) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('Sin negocio activo')

      const existing = await prisma.business.findUnique({
        where: { id: businessId },
        select: { onboardedAt: true },
      })
      if (!existing) throw AppError.notFound('Negocio no encontrado')

      if (existing.onboardedAt) {
        return { onboardedAt: existing.onboardedAt.toISOString() }
      }

      const updated = await prisma.business.update({
        where: { id: businessId },
        data: { onboardedAt: new Date() },
        select: { onboardedAt: true },
      })
      return { onboardedAt: updated.onboardedAt!.toISOString() }
    },
  )

  // Consulta del estado de onboarding (para relanzar el wizard desde Ajustes).
  app.get(
    '/onboarded',
    { preHandler: app.authenticate },
    async (request) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('Sin negocio activo')
      const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: { onboardedAt: true },
      })
      if (!business) throw AppError.notFound('Negocio no encontrado')
      return { onboardedAt: business.onboardedAt?.toISOString() ?? null }
    },
  )
}
