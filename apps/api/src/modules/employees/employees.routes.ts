import type { FastifyInstance } from 'fastify'
import { parsePagination } from '../../lib/pagination'
import { requireBusiness } from '../../plugins/tenant.plugin'
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  listEmployeesQuerySchema,
} from './employees.schemas'
import * as employeesService from './employees.service'

export default async function employeesRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = listEmployeesQuerySchema.parse(request.query ?? {})
    const pagination = parsePagination(request.query ?? {})
    return employeesService.list(businessId, { ...query, ...pagination })
  })

  app.get('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    return employeesService.get(businessId, id)
  })

  app.post(
    '/',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request, reply) => {
      const businessId = requireBusiness(request)
      const input = createEmployeeSchema.parse(request.body)
      await app.enforceLimit(businessId, 'employees')
      const employee = await employeesService.create(businessId, input)
      request.auditContext = { entity: 'employee', entityId: employee.id }
      return reply.status(201).send(employee)
    },
  )

  app.patch(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const input = updateEmployeeSchema.parse(request.body)
      const employee = await employeesService.update(businessId, id, input)
      request.auditContext = { entity: 'employee', entityId: id }
      return employee
    },
  )

  app.delete(
    '/:id',
    { preHandler: app.requireRole('OWNER', 'ADMIN') },
    async (request) => {
      const businessId = requireBusiness(request)
      const { id } = request.params as { id: string }
      const result = await employeesService.remove(businessId, id)
      request.auditContext = { entity: 'employee', entityId: id }
      return result
    },
  )
}
