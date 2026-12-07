import type { FastifyInstance } from 'fastify'
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  switchBusinessSchema,
} from './auth.schemas'
import {
  getMe,
  login,
  logout,
  register,
  rotateRefreshToken,
  switchBusiness,
} from './auth.service'

export default async function authRoutes(app: FastifyInstance) {
  app.post(
    '/register',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
        audit: 'skip',
      },
    },
    async (request, reply) => {
      const input = registerSchema.parse(request.body)
      const result = await register(app, input, request.ip)
      return reply.status(201).send(result)
    },
  )

  app.post(
    '/login',
    {
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute' },
        audit: 'skip',
      },
    },
    async (request) => {
      const input = loginSchema.parse(request.body)
      return login(app, input, request.ip)
    },
  )

  app.post(
    '/refresh',
    { config: { audit: 'skip' } },
    async (request) => {
    const input = refreshSchema.parse(request.body)
      return rotateRefreshToken(app, input.refreshToken)
    },
  )

  app.post(
    '/logout',
    { preHandler: app.authenticate, config: { audit: 'skip' } },
    async (request, reply) => {
    const input = logoutSchema.parse(request.body ?? {})
      await logout(request.user.id, input.refreshToken)
      return reply.status(204).send()
    },
  )

  app.get(
    '/me',
    { preHandler: app.authenticate },
    async (request) => {
      return getMe(request.user.id)
    },
  )

  app.post(
    '/switch-business',
    { preHandler: app.authenticate, config: { audit: 'skip' } },
    async (request) => {
      const input = switchBusinessSchema.parse(request.body)
      return switchBusiness(app, request.user.id, input.businessId)
    },
  )
}
