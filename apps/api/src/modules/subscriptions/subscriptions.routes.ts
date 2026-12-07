import type { FastifyInstance } from 'fastify'
import { AppError } from '../../lib/errors'
import { getState, activate } from './subscriptions.service'
import { activationSchema } from './subscriptions.schemas'

export default async function subscriptionsRoutes(app: FastifyInstance) {
  app.get(
    '/me',
    {
      preHandler: [app.authenticate, app.requireRole('OWNER', 'ADMIN', 'STAFF')],
    },
    async (request) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')
      return getState(businessId)
    },
  )

  app.post(
    '/activate',
    {
      preHandler: [app.authenticate, app.requireRole('OWNER', 'ADMIN')],
    },
    async (request, reply) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')
      const input = activationSchema.parse(request.body)
      const result = await activate(request.user.id, businessId, input.code)
      return reply.status(201).send(result)
    },
  )
}
