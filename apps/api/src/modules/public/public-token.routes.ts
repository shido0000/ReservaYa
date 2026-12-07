import type { FastifyInstance } from 'fastify'
import { AppError } from '../../lib/errors'
import { publicTokenUpdateSchema } from './public.schemas'
import { getBusinessToken, setPublicTokenActive } from './public.service'

export default async function publicTokenRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get(
    '/',
    { preHandler: app.requireRole('OWNER', 'ADMIN', 'STAFF') },
    async (request) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')
      return getBusinessToken(businessId)
    },
  )

  app.patch(
    '/',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')
      const input = publicTokenUpdateSchema.parse(request.body)
      return setPublicTokenActive(businessId, input.isActive)
    },
  )
}
