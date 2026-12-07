import type { FastifyInstance } from 'fastify'
import { AppError } from '../../lib/errors'
import { push, pull, parseMutationPayload } from './sync.service'
import { syncPullQuerySchema, syncPushSchema } from './sync.schemas'

export default async function syncRoutes(app: FastifyInstance) {
  app.post(
    '/push',
    { preHandler: app.authenticate, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')

      const input = syncPushSchema.parse(request.body)
      for (const mutation of input.mutations) {
        parseMutationPayload(mutation.entity, mutation.operation, mutation.payload)
      }

      request.auditContext = { entity: 'sync' }
      const result = await push(businessId, input.mutations)
      return reply.send(result)
    },
  )

  app.get(
    '/pull',
    { preHandler: app.authenticate, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request) => {
      const businessId = request.user.businessId
      if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')

      const query = syncPullQuerySchema.parse(request.query)
      return pull(businessId, query.since)
    },
  )
}
