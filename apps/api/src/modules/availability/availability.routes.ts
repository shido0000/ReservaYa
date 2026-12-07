import type { FastifyInstance } from 'fastify'
import { requireBusiness } from '../../plugins/tenant.plugin'
import { availabilityQuerySchema } from './availability.schemas'
import { getSlots } from './availability.service'

export default async function availabilityRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = availabilityQuerySchema.parse(request.query ?? {})
    return getSlots({
      businessId,
      employeeId: query.employeeId,
      serviceId: query.serviceId,
      date: query.date,
    })
  })
}
