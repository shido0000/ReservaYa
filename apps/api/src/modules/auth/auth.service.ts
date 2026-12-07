import crypto from 'node:crypto'
import { Prisma, type Role } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { env } from '../../config/env'
import { AppError } from '../../lib/errors'
import { hashPassword, hashToken, verifyPassword, verifyTokenHash } from '../../lib/hash'
import {
  parseDurationMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../lib/jwt'
import { prisma } from '../../lib/prisma'
import type { LoginInput, RegisterInput } from './auth.schemas'

export interface TokenPair {
  accessToken: string
  refreshToken: string
}

interface PublicUser {
  id: string
  email: string
  name: string
}

interface RefreshTokenRecord {
  id: string
  tokenHash: string
  revokedAt: Date | null
  expiresAt: Date
}

function toPublicUser(user: { id: string; email: string; name: string }): PublicUser {
  return { id: user.id, email: user.email, name: user.name }
}

async function issueTokens(
  app: FastifyInstance,
  userId: string,
  businessId: string | null,
  role: Role | null,
): Promise<TokenPair> {
  const jti = crypto.randomUUID()
  const accessToken = signAccessToken(app, { sub: userId, bid: businessId, role })
  const refreshToken = signRefreshToken(app, { sub: userId, jti })
  const tokenHash = await hashToken(tokenKey(refreshToken))

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt: new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES)),
    },
  })

  return { accessToken, refreshToken }
}

function tokenKey(token: string): string {
  const parts = token.split('.')
  return parts.length === 3 ? parts[2]! : token
}

async function findTokenByHash(
  refreshToken: string,
  candidates: RefreshTokenRecord[],
): Promise<RefreshTokenRecord | null> {
  const key = tokenKey(refreshToken)
  for (const candidate of candidates) {
    if (await verifyTokenHash(key, candidate.tokenHash)) {
      return candidate
    }
  }
  return null
}

export async function register(
  app: FastifyInstance,
  input: RegisterInput,
  ip: string | undefined,
) {
  const existingEmail = await prisma.user.findUnique({ where: { email: input.email } })
  if (existingEmail) {
    throw AppError.conflict('El email ya está registrado')
  }

  const existingSlug = await prisma.business.findUnique({ where: { slug: input.businessSlug } })
  if (existingSlug) {
    throw AppError.conflict('El slug del negocio ya está en uso')
  }

  const passwordHash = await hashPassword(input.password)

  try {
    const { user, business } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          name: input.name,
          phone: input.phone,
        },
      })

      const createdBusiness = await tx.business.create({
        data: {
          name: input.businessName,
          slug: input.businessSlug,
          plan: 'FREE',
          ownerId: createdUser.id,
        },
      })

      await tx.membership.create({
        data: {
          userId: createdUser.id,
          businessId: createdBusiness.id,
          role: 'OWNER',
        },
      })

      await tx.publicBookingToken.create({
        data: {
          businessId: createdBusiness.id,
          slug: createdBusiness.slug,
        },
      })

      await tx.auditLog.create({
        data: {
          businessId: createdBusiness.id,
          userId: createdUser.id,
          action: 'REGISTER',
          entity: 'User',
          entityId: createdUser.id,
          ip,
          payload: { email: input.email, businessSlug: input.businessSlug },
        },
      })

      return { user: createdUser, business: createdBusiness }
    })

    const tokens = await issueTokens(app, user.id, business.id, 'OWNER')

    // Mismo contrato que login: `businesses` es la lista de negocios del usuario.
    return {
      user: toPublicUser(user),
      businesses: [
        {
          id: business.id,
          name: business.name,
          slug: business.slug,
          plan: business.plan,
          onboardedAt: null, // un negocio recién creado aún no hizo onboarding
        },
      ],
      ...tokens,
    }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw AppError.conflict('El email o el slug ya están registrados')
    }
    throw error
  }
}

export async function login(app: FastifyInstance, input: LoginInput, ip: string | undefined) {
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  if (!user) {
    throw AppError.unauthorized('Credenciales inválidas')
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash)
  if (!passwordValid) {
    throw AppError.unauthorized('Credenciales inválidas')
  }

  const memberships = await prisma.membership.findMany({
    where: { userId: user.id },
    include: { business: true },
    orderBy: { createdAt: 'asc' },
  })

  const activeMembership = memberships[0]
  const tokens = await issueTokens(
    app,
    user.id,
    activeMembership?.businessId ?? null,
    activeMembership?.role ?? null,
  )

  await prisma.auditLog.create({
    data: {
      userId: user.id,
      businessId: activeMembership?.businessId ?? null,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      ip,
    },
  })

  return {
    user: toPublicUser(user),
    businesses: memberships.map((membership) => ({
      id: membership.business.id,
      name: membership.business.name,
      slug: membership.business.slug,
      plan: membership.business.plan,
      role: membership.role,
      onboardedAt: membership.business.onboardedAt?.toISOString() ?? null,
    })),
    ...tokens,
  }
}

export async function rotateRefreshToken(app: FastifyInstance, refreshToken: string) {
  const payload = verifyRefreshToken(app, refreshToken)
  const userId = payload.sub

  const userTokens = await prisma.refreshToken.findMany({ where: { userId } })
  const matched = await findTokenByHash(refreshToken, userTokens)

  if (!matched) {
    throw AppError.unauthorized('Refresh token inválido', 'TOKEN_INVALID')
  }

  if (matched.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    throw AppError.unauthorized('Refresh token reutilizado', 'TOKEN_INVALID')
  }

  if (matched.expiresAt.getTime() < Date.now()) {
    throw AppError.unauthorized('Refresh token expirado', 'TOKEN_EXPIRED')
  }

  await prisma.refreshToken.update({
    where: { id: matched.id },
    data: { revokedAt: new Date() },
  })

  const membership = await prisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  })

  return issueTokens(app, userId, membership?.businessId ?? null, membership?.role ?? null)
}

export async function logout(userId: string, refreshToken?: string): Promise<void> {
  if (refreshToken) {
    const activeTokens = await prisma.refreshToken.findMany({
      where: { userId, revokedAt: null },
    })
    const matched = await findTokenByHash(refreshToken, activeTokens)

    if (matched) {
      await prisma.refreshToken.update({
        where: { id: matched.id },
        data: { revokedAt: new Date() },
      })
    }
    return
  }

  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    throw AppError.notFound('Usuario no encontrado')
  }

  const memberships = await prisma.membership.findMany({
    where: { userId },
    include: { business: true },
    orderBy: { createdAt: 'asc' },
  })

  return {
    user: toPublicUser(user),
    businesses: memberships.map((membership) => ({
      id: membership.business.id,
      name: membership.business.name,
      slug: membership.business.slug,
      plan: membership.business.plan,
      role: membership.role,
      planExpiresAt: membership.business.planExpiresAt,
      onboardedAt: membership.business.onboardedAt?.toISOString() ?? null,
    })),
  }
}

export async function switchBusiness(app: FastifyInstance, userId: string, businessId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_businessId: { userId, businessId } },
    include: { business: true },
  })

  if (!membership) {
    throw AppError.forbidden('No tienes membresía en ese negocio')
  }

  const tokens = await issueTokens(app, userId, businessId, membership.role)

  return {
    ...tokens,
    business: {
      id: membership.business.id,
      name: membership.business.name,
      slug: membership.business.slug,
      plan: membership.business.plan,
      role: membership.role,
      onboardedAt: membership.business.onboardedAt?.toISOString() ?? null,
    },
  }
}
