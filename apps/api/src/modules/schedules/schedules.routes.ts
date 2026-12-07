import type { FastifyInstance } from 'fastify'
import { requireBusiness } from '../../plugins/tenant.plugin'
import {
  createScheduleSchema,
  updateScheduleSchema,
  listSchedulesQuerySchema,
} from './schedules.schemas'
import * as schedulesService from './schedules.service'

export default async function schedulesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = listSchedulesQuerySchema.parse(request.query ?? {})
    return schedulesService.list(businessId, query.employeeId)
  })

  app.get('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    return schedulesService.get(businessId, id)
  })

  app.post(
    '/',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request, reply) => {
      const businessId = requireBusiness(request)
      const input = createScheduleSchema.parse(request.body)
      const schedule = await schedulesService.create(businessId, input)
      request.auditContext = { entity: 'schedule', entityId: schedule.id }
      return reply.status(201).send(schedule)
    },
  )

  app.patch(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const input = updateScheduleSchema.parse(request.body)
      const schedule = await schedulesService.update(businessId, id, input)
      request.auditContext = { entity: 'schedule', entityId: id }
      return schedule
    },
  )

  app.delete(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const result = await schedulesService.remove(businessId, id)
      request.auditContext = { entity: 'schedule', entityId: id }
      return result
    },
  )
}
