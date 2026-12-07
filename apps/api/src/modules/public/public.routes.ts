import type { FastifyInstance } from 'fastify'
import { bookSchema, publicAvailabilityQuerySchema, reschedulePublicSchema } from './public.schemas'
import {
  book,
  getByCode,
  getPublicAvailability,
  getPublicBusiness,
  checkPhoneRateLimit,
  rescheduleByCode,
  cancelByCode,
} from './public.service'

export default async function publicRoutes(app: FastifyInstance) {
  app.get(
    '/:slug',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request) => {
      const { slug } = (request.params as { slug: string })
      return getPublicBusiness(slug)
    },
  )

  app.get(
    '/:slug/availability',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request) => {
      const { slug } = request.params as { slug: string }
      const query = publicAvailabilityQuerySchema.parse(request.query ?? {})
      return getPublicAvailability(slug, query)
    },
  )

  app.post(
    '/:slug/book',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { slug } = request.params as { slug: string }
      const input = bookSchema.parse(request.body)

      if (input.honeypot) {
        return reply.status(200).send({ ok: true })
      }

      checkPhoneRateLimit(input.clientPhone)

      const result = await book(slug, input)
      return reply.status(201).send(result)
    },
  )

  app.get(
    '/:slug/appointment/:code',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const { slug, code } = request.params as { slug: string; code: string }
      return getByCode(slug, code.toUpperCase())
    },
  )

  app.post(
    '/:slug/appointment/:code/reschedule',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request) => {
      const { slug, code } = request.params as { slug: string; code: string }
      const input = reschedulePublicSchema.parse(request.body)
      return rescheduleByCode(slug, code.toUpperCase(), input)
    },
  )

  app.post(
    '/:slug/appointment/:code/cancel',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request) => {
      const { slug, code } = request.params as { slug: string; code: string }
      return cancelByCode(slug, code.toUpperCase())
    },
  )
}