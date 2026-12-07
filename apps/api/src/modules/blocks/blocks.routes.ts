import type { FastifyInstance } from 'fastify'
import { requireBusiness } from '../../plugins/tenant.plugin'
import {
  createBlockSchema,
  updateBlockSchema,
  listBlocksQuerySchema,
} from './blocks.schemas'
import * as blocksService from './blocks.service'

export default async function blocksRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = listBlocksQuerySchema.parse(request.query ?? {})
    const from = query.from ? new Date(query.from) : undefined
    const to = query.to ? new Date(query.to) : undefined
    return blocksService.list(businessId, { employeeId: query.employeeId, from, to })
  })

  app.get('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    return blocksService.get(businessId, id)
  })

  app.post(
    '/',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request, reply) => {
      const businessId = requireBusiness(request)
      const input = createBlockSchema.parse(request.body)
      const block = await blocksService.create(businessId, input)
      request.auditContext = { entity: 'block', entityId: block.id }
      return reply.status(201).send(block)
    },
  )

  app.patch(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const input = updateBlockSchema.parse(request.body)
      const block = await blocksService.update(businessId, id, input)
      request.auditContext = { entity: 'block', entityId: id }
      return block
    },
  )

  app.delete(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const result = await blocksService.remove(businessId, id)
      request.auditContext = { entity: 'block', entityId: id }
      return result
    },
  )
}
