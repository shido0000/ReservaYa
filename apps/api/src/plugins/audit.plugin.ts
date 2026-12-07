import type { FastifyInstance, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { prisma } from '../lib/prisma'

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])
const SENSITIVE_KEYS = new Set(['password', 'refreshToken', 'token', 'passwordHash'])
const MAX_PAYLOAD_DEPTH = 4

function sanitizePayload(body: unknown, depth = 0): unknown {
  if (body === null || typeof body !== 'object') return body
  if (depth >= MAX_PAYLOAD_DEPTH) return undefined

  if (Array.isArray(body)) {
    return body.slice(0, 20).map((item) => sanitizePayload(item, depth + 1))
  }

  const source = body as Record<string, unknown>
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(source)) {
    if (SENSITIVE_KEYS.has(key)) continue
    const sanitized = sanitizePayload(value, depth + 1)
    if (sanitized !== undefined) result[key] = sanitized
  }
  return result
}

function resolveEntity(request: FastifyRequest): string {
  if (request.auditContext?.entity) return request.auditContext.entity
  const segments = request.url.split('?')[0]?.split('/').filter(Boolean) ?? []
  const last = segments[segments.length - 1]
  if (last && !/^[0-9a-f-]{20,}$/i.test(last)) return last
  return segments[segments.length - 2] ?? 'unknown'
}

export default fp(
  async function auditPlugin(app: FastifyInstance) {
    app.addHook('onResponse', async (request, reply) => {
      if (!MUTATING_METHODS.has(request.method)) return
      if (reply.statusCode < 200 || reply.statusCode >= 300) return
      const routeConfig = request.routeOptions?.config as { audit?: string } | undefined
      if (routeConfig?.audit === 'skip') return

      const entityId = request.auditContext?.entityId ?? null

      try {
        await prisma.auditLog.create({
          data: {
            businessId: request.user?.businessId ?? null,
            userId: request.user?.id ?? null,
            action: `${request.method} ${request.url.split('?')[0]}`,
            entity: resolveEntity(request),
            entityId,
            payload: (sanitizePayload(request.body) as never) ?? null,
            ip: request.ip,
          },
        })
      } catch (error) {
        request.log.warn({ err: error }, 'audit-log-write-failed')
      }
    })
  },
  { name: 'audit-plugin' },
)
