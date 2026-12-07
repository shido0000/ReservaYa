import type { FastifyInstance } from 'fastify'
import { AppError } from './errors'
import { env } from '../config/env'

export interface AccessTokenPayload {
  sub: string
  bid: string | null
  role: string | null
}

export interface RefreshTokenPayload {
  sub: string
  jti: string
}

interface JwtSigner {
  sign(payload: object, options?: { expiresIn?: string }): string
  verify(token: string): object
}

function refreshJwt(app: FastifyInstance): JwtSigner {
  return (app.jwt as unknown as { refresh: JwtSigner }).refresh
}

function mapJwtError(error: unknown): AppError {
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  if (message.includes('expired')) {
    return AppError.unauthorized('Token expirado', 'TOKEN_EXPIRED')
  }
  return AppError.unauthorized('Token inválido', 'TOKEN_INVALID')
}

export function signAccessToken(app: FastifyInstance, payload: AccessTokenPayload): string {
  return app.jwt.sign(payload, { expiresIn: env.JWT_ACCESS_EXPIRES })
}

export function signRefreshToken(app: FastifyInstance, payload: RefreshTokenPayload): string {
  return refreshJwt(app).sign(payload, { expiresIn: env.JWT_REFRESH_EXPIRES })
}

export function verifyAccessToken(
  app: FastifyInstance,
  token: string,
): AccessTokenPayload & { iat: number; exp: number } {
  try {
    return app.jwt.verify(token) as unknown as AccessTokenPayload & { iat: number; exp: number }
  } catch (error) {
    throw mapJwtError(error)
  }
}

export function verifyRefreshToken(
  app: FastifyInstance,
  token: string,
): RefreshTokenPayload & { iat: number; exp: number } {
  try {
    return refreshJwt(app).verify(token) as unknown as RefreshTokenPayload & {
      iat: number
      exp: number
    }
  } catch (error) {
    throw mapJwtError(error)
  }
}

export function parseDurationMs(value: string): number {
  const match = value.match(/^(\d+)([smhd])$/)
  if (!match) {
    throw new Error(`Formato de expiración inválido: ${value}`)
  }

  const amount = Number(match[1])
  const unit = match[2] as 's' | 'm' | 'h' | 'd'
  const unitSeconds = { s: 1, m: 60, h: 3600, d: 86400 }[unit]
  return amount * unitSeconds * 1000
}
