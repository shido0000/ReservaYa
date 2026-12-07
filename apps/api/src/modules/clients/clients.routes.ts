import type { FastifyInstance } from 'fastify'
import { parsePagination } from '../../lib/pagination'
import { requireBusiness } from '../../plugins/tenant.plugin'
import {
  createClientSchema,
  updateClientSchema,
  listClientsQuerySchema,
} from './clients.schemas'
import * as clientsService from './clients.service'

export default async function clientsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = listClientsQuerySchema.parse(request.query ?? {})
    const pagination = parsePagination(request.query ?? {})
    return clientsService.list(businessId, { ...query, ...pagination })
  })

  app.get('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    return clientsService.getWithHistory(businessId, id)
  })

  app.post('/', async (request, reply) => {
    const businessId = requireBusiness(request)
    const input = createClientSchema.parse(request.body)

    const existing = await clientsService.findByPhone(businessId, input.phone)
    if (!existing) {
      await app.enforceLimit(businessId, 'clients')
    }

    const { client, created } = await clientsService.upsertByPhone(businessId, input)
    const clientId = (client as { id: string }).id
    request.auditContext = { entity: 'client', entityId: clientId }

    return reply.status(created ? 201 : 200).send(client)
  })

  app.patch('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    const input = updateClientSchema.parse(request.body)
    const client = await clientsService.update(businessId, id, input)
    request.auditContext = { entity: 'client', entityId: id }
    return client
  })

  app.delete('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    const result = await clientsService.remove(businessId, id)
    request.auditContext = { entity: 'client', entityId: id }
    return result
  })
}
