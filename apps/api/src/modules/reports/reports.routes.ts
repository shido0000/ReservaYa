import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { AppError } from '../../lib/errors'
import { appointmentsCsv } from './reports.service'

const reportQuerySchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  employeeId: z.string().min(1).optional(),
})

const MAX_RANGE_DAYS = 90

export default async function reportsRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/appointments.csv', async (request, reply) => {
    const businessId = request.user.businessId
    if (!businessId) throw AppError.forbidden('No hay un negocio activo en el token')

    const query = reportQuerySchema.parse(request.query ?? {})
    const from = new Date(query.from)
    const to = new Date(query.to)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      throw AppError.validation('Rango de fechas inválido')
    }
    if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) {
      throw AppError.validation('El rango máximo es de 90 días')
    }

    const csv = await appointmentsCsv(businessId, {
      from,
      to,
      employeeId: query.employeeId,
    })

    const fromDay = query.from.slice(0, 10)
    const toDay = query.to.slice(0, 10)
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="appointments-${fromDay}_${toDay}.csv"`)
      .send(csv)
  })
}
