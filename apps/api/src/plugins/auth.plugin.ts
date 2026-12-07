import fp from 'fastify-plugin'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { AppError } from '../lib/errors'
import { verifyAccessToken } from '../lib/jwt'
import { prisma } from '../lib/prisma'
import type { AuthenticatedUser } from '../types/fastify'

export default fp(
  async function authPlugin(app: FastifyInstance) {
    app.decorate('authenticate', async (request: FastifyRequest) => {
      const header = request.headers.authorization
      if (!header || !header.startsWith('Bearer ')) {
        throw AppError.unauthorized('Falta el token de acceso')
      }

      const token = header.slice('Bearer '.length)
      const payload = verifyAccessToken(app, token)

      let membershipId: string | null = null
      if (payload.bid) {
        const membership = await prisma.membership.findUnique({
          where: {
            userId_businessId: {
              userId: payload.sub,
              businessId: payload.bid,
            },
          },
        })

        if (!membership) {
          throw AppError.unauthorized(
            'El token no corresponde a una membresía válida',
            'TOKEN_INVALID',
          )
        }

        membershipId = membership.id
      }

      request.user = {
        id: payload.sub,
        businessId: payload.bid ?? null,
        role: (payload.role as AuthenticatedUser['role']) ?? null,
        membershipId,
      }
    })
  },
  { name: 'auth-plugin' },
)
