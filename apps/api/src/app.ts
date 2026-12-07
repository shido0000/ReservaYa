import Fastify from 'fastify'
import helmet from '@fastify/helmet'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import { env } from './config/env'
import { AppError, isZodError, zodToDetails, type ErrorCode } from './lib/errors'
import authPlugin from './plugins/auth.plugin'
import auditPlugin from './plugins/audit.plugin'
import tenantPlugin from './plugins/tenant.plugin'
import authRoutes from './modules/auth/auth.routes'
import subscriptionsRoutes from './modules/subscriptions/subscriptions.routes'
import syncRoutes from './modules/sync/sync.routes'
import employeesRoutes from './modules/employees/employees.routes'
import servicesRoutes from './modules/services/services.routes'
import schedulesRoutes from './modules/schedules/schedules.routes'
import blocksRoutes from './modules/blocks/blocks.routes'
import clientsRoutes from './modules/clients/clients.routes'
import appointmentsRoutes from './modules/appointments/appointments.routes'
import availabilityRoutes from './modules/availability/availability.routes'
import publicRoutes from './modules/public/public.routes'
import publicTokenRoutes from './modules/public/public-token.routes'
import qrRoutes from './modules/qr/qr.routes'
import reportsRoutes from './modules/reports/reports.routes'
import businessRoutes from './modules/business/business.routes'
import { prisma } from './lib/prisma'

const STATUS_TO_CODE: Record<number, ErrorCode> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'RATE_LIMITED',
}

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      transport:
        env.NODE_ENV === 'development'
          ? { target: 'pino-pretty', options: { colorize: true } }
          : undefined,
    },
  })

  // Health checks sin auth ni rate limit (balanceadores, Playwright webServer).
  // /health responde siempre que el proceso viva; incluye versión y uptime.
  app.get('/health', async () => {
    let db = 'ok'
    try {
      await prisma.$queryRaw`SELECT 1`
    } catch {
      db = 'error'
    }
    return {
      status: db === 'ok' ? 'ok' : 'degraded',
      db,
      version: process.env.npm_package_version ?? '0.0.0',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    }
  })

  // Readiness: solo 200 si la base de datos responde (para orchestrators).
  app.get('/health/ready', async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`
    } catch {
      return reply.status(503).send({
        error: { code: 'NOT_READY', message: 'Base de datos no disponible' },
      })
    }
    return { status: 'ready' }
  })

  app.setNotFoundHandler((request, reply) => {
    void reply.status(404).send({
      error: {
        code: 'NOT_FOUND',
        message: `Ruta no encontrada: ${request.method} ${request.url}`,
      },
    })
  })

  app.setErrorHandler((error, request, reply) => {
    if (isZodError(error)) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Datos inválidos',
          details: zodToDetails(error),
        },
      })
    }

    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      })
    }

    const statusCode = error.statusCode ?? 500
    request.log.error(error)

    if (statusCode < 500) {
      const code = STATUS_TO_CODE[statusCode] ?? 'INTERNAL'
      return reply.status(statusCode).send({
        error: { code, message: code === 'INTERNAL' ? 'Error del servidor' : error.message },
      })
    }

    return reply.status(500).send({
      error: { code: 'INTERNAL', message: 'Error interno del servidor' },
    })
  })

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
  await app.register(cors, { origin: env.CORS_ORIGIN, credentials: true })
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_request, context) =>
      new AppError(
        'RATE_LIMITED',
        `Demasiadas peticiones. Reintenta en ${context.after}`,
        429,
      ),
  })
  await app.register(cookie)
  await app.register(jwt, {
    secret: env.JWT_ACCESS_SECRET,
    sign: { expiresIn: env.JWT_ACCESS_EXPIRES },
  })
  await app.register(jwt, {
    secret: env.JWT_REFRESH_SECRET,
    namespace: 'refresh',
    sign: { expiresIn: env.JWT_REFRESH_EXPIRES },
  })

  await app.register(authPlugin)
  await app.register(auditPlugin)
  await app.register(tenantPlugin)

  await app.register(authRoutes, { prefix: '/api/v1/auth' })
  await app.register(subscriptionsRoutes, { prefix: '/api/v1/subscriptions' })
  await app.register(syncRoutes, { prefix: '/api/v1/sync' })
  await app.register(employeesRoutes, { prefix: '/api/v1/employees' })
  await app.register(servicesRoutes, { prefix: '/api/v1/services' })
  await app.register(schedulesRoutes, { prefix: '/api/v1/schedules' })
  await app.register(blocksRoutes, { prefix: '/api/v1/blocks' })
  await app.register(clientsRoutes, { prefix: '/api/v1/clients' })
  await app.register(appointmentsRoutes, { prefix: '/api/v1/appointments' })
  await app.register(availabilityRoutes, { prefix: '/api/v1/availability' })
  await app.register(publicRoutes, { prefix: '/api/v1/public' })
  await app.register(qrRoutes, { prefix: '/api/v1/qr' })
  await app.register(publicTokenRoutes, { prefix: '/api/v1/public-token' })
  await app.register(reportsRoutes, { prefix: '/api/v1/reports' })
  await app.register(businessRoutes, { prefix: '/api/v1/business' })

  return app
}
