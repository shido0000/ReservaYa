import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { parsePagination } from '../../lib/pagination'
import { requireBusiness } from '../../plugins/tenant.plugin'
import { createServiceSchema, updateServiceSchema } from './services.schemas'
import * as servicesService from './services.service'

const listServicesQuerySchema = z.object({
  q: z.string().max(80).optional(),
})

export default async function servicesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = listServicesQuerySchema.parse(request.query ?? {})
    const pagination = parsePagination(request.query ?? {})
    return servicesService.list(businessId, { ...query, ...pagination })
  })

  app.get('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    return servicesService.get(businessId, id)
  })

  app.post(
    '/',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request, reply) => {
      const businessId = requireBusiness(request)
      const input = createServiceSchema.parse(request.body)
      await app.enforceLimit(businessId, 'services')
      const service = await servicesService.create(businessId, input)
      request.auditContext = { entity: 'service', entityId: service.id }
      return reply.status(201).send(service)
    },
  )

  app.patch(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const input = updateServiceSchema.parse(request.body)
      const service = await servicesService.update(businessId, id, input)
      request.auditContext = { entity: 'service', entityId: id }
      return service
    },
  )

  app.delete(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const result = await servicesService.remove(businessId, id)
      request.auditContext = { entity: 'service', entityId: id }
      return result
    },
  )
}
