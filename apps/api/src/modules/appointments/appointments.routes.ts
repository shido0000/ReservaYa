import type { FastifyInstance } from 'fastify'
import { AppError } from '../../lib/errors'
import { requireBusiness } from '../../plugins/tenant.plugin'
import {
  createAppointmentSchema,
  updateStatusSchema,
  rescheduleSchema,
  paymentSchema,
  listAppointmentsQuerySchema,
} from './appointments.schemas'
import * as appointmentsService from './appointments.service'

const MAX_RANGE_DAYS = 90

function assertRange(from: Date, to: Date) {
  if (from >= to) {
    throw AppError.validation('from debe ser anterior a to')
  }
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000) {
    throw AppError.validation(`El rango m\u00e1ximo es de ${MAX_RANGE_DAYS} d\u00edas`)
  }
}

export default async function appointmentsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request) => {
    const businessId = requireBusiness(request)
    const query = listAppointmentsQuerySchema.parse(request.query ?? {})
    const from = new Date(query.from)
    const to = new Date(query.to)
    assertRange(from, to)

    return appointmentsService.list(businessId, {
      from,
      to,
      employeeId: query.employeeId,
      clientId: query.clientId,
      status: query.status,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      page: query.page,
      pageSize: query.pageSize,
    })
  })

  app.get('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    return appointmentsService.get(businessId, id)
  })

  app.post('/', async (request, reply) => {
    const businessId = requireBusiness(request)
    const input = createAppointmentSchema.parse(request.body)
    await app.enforceLimit(businessId, 'appointmentsPerMonth')
    const appointment = await appointmentsService.create(businessId, input)
    request.auditContext = { entity: 'appointment', entityId: appointment?.id }
    return reply.status(201).send(appointment)
  })

  app.patch('/:id/status', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    const input = updateStatusSchema.parse(request.body)
    const appointment = await appointmentsService.updateStatus(businessId, id, input)
    request.auditContext = { entity: 'appointment', entityId: id }
    return appointment
  })

  app.post('/:id/reschedule', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    const input = rescheduleSchema.parse(request.body)
    const appointment = await appointmentsService.reschedule(businessId, id, input)
    request.auditContext = { entity: 'appointment', entityId: id }
    return appointment
  })

  app.post('/:id/payment', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    const input = paymentSchema.parse(request.body)
    const appointment = await appointmentsService.payment(businessId, id, input)
    request.auditContext = { entity: 'appointment', entityId: id }
    return appointment
  })

  app.delete('/:id', async (request) => {
    const businessId = requireBusiness(request)
    const { id } = request.params as { id: string }
    const result = await appointmentsService.remove(businessId, id)
    request.auditContext = { entity: 'appointment', entityId: id }
    return result
  })
}
