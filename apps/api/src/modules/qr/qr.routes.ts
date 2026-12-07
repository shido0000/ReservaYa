import type { FastifyInstance } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'
import { env } from '../../config/env'
import { AppError } from '../../lib/errors'
import { prisma } from '../../lib/prisma'

const qrQuerySchema = z.object({
  slug: z.string().min(1).max(60),
})

export default async function qrRoutes(app: FastifyInstance) {
  app.addHook('preHandler', app.authenticate)

  app.get('/', async (request, reply) => {
    const { slug } = qrQuerySchema.parse(request.query ?? {})

    const business = await prisma.business.findUnique({ where: { slug } })
    if (!business) throw AppError.notFound('Negocio no encontrado')

    // Aislamiento: solo miembros del negocio pueden generar su QR
    const membership = await prisma.membership.findFirst({
      where: { userId: request.user.id, businessId: business.id },
    })
    if (!membership) throw AppError.forbidden('No perteneces a este negocio')

    const url = `${env.PUBLIC_WEB_URL}/r/${business.slug}`
    const png = await QRCode.toBuffer(url, { type: 'png', width: 512, margin: 2 })

    return reply.type('image/png').send(png)
  })
}
