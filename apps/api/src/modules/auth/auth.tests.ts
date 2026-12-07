import crypto from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { hashPassword, verifyTokenHash } from '../../lib/hash'
import { prisma } from '../../lib/prisma'

const AUTH_PREFIX = '/api/v1/auth'

const state = {
  userId: '' as string,
  businessId: '' as string,
  email: '' as string,
  password: 'Password1' as string,
  accessToken: '' as string,
  refreshToken: '' as string,
}

function uniqueEmail() {
  return `user-${crypto.randomUUID()}@test.cu`
}

function uniqueSlug() {
  return `biz-${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`
}

function registerPayload(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    email: uniqueEmail(),
    password: 'Password1',
    name: 'Dueño Test',
    businessName: 'Negocio Test',
    businessSlug: uniqueSlug(),
    ...overrides,
  }
}

async function loginAndGetTokens(app: FastifyInstance, email: string, password: string) {
  const response = await app.inject({
    method: 'POST',
    url: `${AUTH_PREFIX}/login`,
    payload: { email, password },
  })
  expect(response.statusCode).toBe(200)
  return response.json() as {
    user: { id: string; email: string; name: string }
    businesses: { id: string; name: string; slug: string; plan: string; role: string }[]
    accessToken: string
    refreshToken: string
  }
}

async function findRecordByToken(
  refreshToken: string,
  records: { id: string; tokenHash: string; revokedAt: Date | null }[],
) {
  const key = tokenKey(refreshToken)
  for (const record of records) {
    if (await verifyTokenHash(key, record.tokenHash)) {
      return record
    }
  }
  return null
}

function tokenKey(token: string): string {
  const parts = token.split('.')
  return parts.length === 3 ? parts[2]! : token
}

function refreshJwt(app: FastifyInstance) {
  return (app.jwt as unknown as { refresh: { verify(token: string): Record<string, unknown> } })
    .refresh
}

describe('Auth', () => {
  let app: FastifyInstance

  beforeAll(async () => {
    app = await buildApp()
    await app.ready()
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('register: crea user + business + membership OWNER + token público y devuelve tokens', async () => {
    const payload = registerPayload()
    state.email = payload.email as string

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/register`,
      payload,
    })

    expect(response.statusCode).toBe(201)
    const body = response.json()

    expect(body.user.email).toBe(payload.email)
    expect(body.user.name).toBe('Dueño Test')
    expect(body.businesses[0].name).toBe('Negocio Test')
    expect(body.businesses[0].plan).toBe('FREE')
    expect(typeof body.accessToken).toBe('string')
    expect(typeof body.refreshToken).toBe('string')

    const user = await prisma.user.findUnique({ where: { email: payload.email } })
    expect(user).not.toBeNull()

    const membership = await prisma.membership.findUnique({
      where: { userId_businessId: { userId: user!.id, businessId: body.businesses[0].id } },
    })
    expect(membership?.role).toBe('OWNER')

    const publicToken = await prisma.publicBookingToken.findUnique({
      where: { businessId: body.businesses[0].id },
    })
    expect(publicToken?.slug).toBe(payload.businessSlug)

    const claims = app.jwt.verify(body.accessToken) as { sub: string; bid: string; role: string }
    expect(claims.sub).toBe(user!.id)
    expect(claims.bid).toBe(body.businesses[0].id)
    expect(claims.role).toBe('OWNER')

    const refreshClaims = refreshJwt(app).verify(body.refreshToken) as {
      sub: string
      jti: string
    }
    expect(refreshClaims.sub).toBe(user!.id)
    expect(typeof refreshClaims.jti).toBe('string')

    const stored = await prisma.refreshToken.findFirst({ where: { userId: user!.id } })
    expect(stored).not.toBeNull()
    expect(stored!.tokenHash).not.toBe(body.refreshToken)
    expect(await verifyTokenHash(tokenKey(body.refreshToken), stored!.tokenHash)).toBe(true)

    const auditLog = await prisma.auditLog.findFirst({
      where: { userId: user!.id, action: 'REGISTER' },
    })
    expect(auditLog).not.toBeNull()

    state.userId = user!.id
    state.businessId = body.businesses[0].id
    state.accessToken = body.accessToken
    state.refreshToken = body.refreshToken
  })

  it('register: email duplicado → 409', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/register`,
      payload: registerPayload({ email: state.email }),
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('CONFLICT')
  })

  it('register: slug duplicado → 409', async () => {
    const first = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/register`,
      payload: registerPayload(),
    })
    expect(first.statusCode).toBe(201)
    const firstSlug = first.json().businesses[0].slug

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/register`,
      payload: registerPayload({ businessSlug: firstSlug }),
    })

    expect(response.statusCode).toBe(409)
    expect(response.json().error.code).toBe('CONFLICT')
  })

  it('register: password débil → 400 VALIDATION_ERROR', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/register`,
      payload: registerPayload({ password: 'abcdefgh' }),
    })

    expect(response.statusCode).toBe(400)
    const body = response.json()
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(Array.isArray(body.error.details)).toBe(true)
  })

  it('login: correcto → tokens válidos y lista de businesses', async () => {
    const body = await loginAndGetTokens(app, state.email, state.password)

    expect(body.user.email).toBe(state.email)
    expect(body.businesses).toHaveLength(1)
    expect(body.businesses[0].id).toBe(state.businessId)
    expect(body.businesses[0].role).toBe('OWNER')

    const claims = app.jwt.verify(body.accessToken) as { sub: string; bid: string }
    expect(claims.sub).toBe(state.userId)
    expect(claims.bid).toBe(state.businessId)
  })

  it('login: password incorrecto → 401', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/login`,
      payload: { email: state.email, password: 'WrongPass1' },
    })

    expect(response.statusCode).toBe(401)
    expect(response.json().error.code).toBe('UNAUTHORIZED')
  })

  it('refresh: rota el token correctamente y revoca el anterior', async () => {
    const login = await loginAndGetTokens(app, state.email, state.password)

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/refresh`,
      payload: { refreshToken: login.refreshToken },
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.refreshToken).not.toBe(login.refreshToken)
    expect(typeof body.accessToken).toBe('string')

    const userTokens = await prisma.refreshToken.findMany({
      where: { userId: login.user.id },
    })
    const oldRecord = await findRecordByToken(login.refreshToken, userTokens)
    expect(oldRecord?.revokedAt).not.toBeNull()
  })

  it('refresh: token revocado → 401', async () => {
    const login = await loginAndGetTokens(app, state.email, state.password)

    const logoutResponse = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/logout`,
      headers: { authorization: `Bearer ${login.accessToken}` },
      payload: { refreshToken: login.refreshToken },
    })
    expect(logoutResponse.statusCode).toBe(204)

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/refresh`,
      payload: { refreshToken: login.refreshToken },
    })

    expect(response.statusCode).toBe(401)
    expect(response.json().error.code).toBe('TOKEN_INVALID')
  })

  it('refresh: token reusado → 401 y revoca toda la familia', async () => {
    const login = await loginAndGetTokens(app, state.email, state.password)

    const firstRotation = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/refresh`,
      payload: { refreshToken: login.refreshToken },
    })
    expect(firstRotation.statusCode).toBe(200)
    const rotatedRefreshToken = firstRotation.json().refreshToken

    const reuseResponse = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/refresh`,
      payload: { refreshToken: login.refreshToken },
    })
    expect(reuseResponse.statusCode).toBe(401)

    const activeCount = await prisma.refreshToken.count({
      where: { userId: login.user.id, revokedAt: null },
    })
    expect(activeCount).toBe(0)

    const familyResponse = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/refresh`,
      payload: { refreshToken: rotatedRefreshToken },
    })
    expect(familyResponse.statusCode).toBe(401)
  })

  it('logout: revoca el token', async () => {
    const login = await loginAndGetTokens(app, state.email, state.password)

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/logout`,
      headers: { authorization: `Bearer ${login.accessToken}` },
      payload: { refreshToken: login.refreshToken },
    })

    expect(response.statusCode).toBe(204)

    const refreshResponse = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/refresh`,
      payload: { refreshToken: login.refreshToken },
    })
    expect(refreshResponse.statusCode).toBe(401)
  })

  it('me: devuelve user + businesses con token válido', async () => {
    const login = await loginAndGetTokens(app, state.email, state.password)

    const response = await app.inject({
      method: 'GET',
      url: `${AUTH_PREFIX}/me`,
      headers: { authorization: `Bearer ${login.accessToken}` },
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.user.email).toBe(state.email)
    expect(body.businesses).toHaveLength(1)
    expect(body.businesses[0].id).toBe(state.businessId)
    expect(body.businesses[0].plan).toBe('FREE')
    expect(body.businesses[0].planExpiresAt).toBeNull()
  })

  it('me: sin token → 401 UNAUTHORIZED', async () => {
    const response = await app.inject({ method: 'GET', url: `${AUTH_PREFIX}/me` })

    expect(response.statusCode).toBe(401)
    expect(response.json().error.code).toBe('UNAUTHORIZED')
  })

  it('switch-business: cambia el bid del nuevo token', async () => {
    const secondBusiness = await prisma.business.create({
      data: {
        name: 'Negocio Secundario',
        slug: uniqueSlug(),
        plan: 'FREE',
        ownerId: state.userId,
      },
    })
    await prisma.membership.create({
      data: {
        userId: state.userId,
        businessId: secondBusiness.id,
        role: 'ADMIN',
      },
    })

    const login = await loginAndGetTokens(app, state.email, state.password)
    expect((app.jwt.verify(login.accessToken) as { bid: string }).bid).toBe(state.businessId)

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/switch-business`,
      headers: { authorization: `Bearer ${login.accessToken}` },
      payload: { businessId: secondBusiness.id },
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()

    const claims = app.jwt.verify(body.accessToken) as { sub: string; bid: string; role: string }
    expect(claims.sub).toBe(state.userId)
    expect(claims.bid).toBe(secondBusiness.id)
    expect(claims.role).toBe('ADMIN')

    const refreshClaims = refreshJwt(app).verify(body.refreshToken) as { sub: string }
    expect(refreshClaims.sub).toBe(state.userId)
  })

  it('switch-business: business sin membership → 403 FORBIDDEN', async () => {
    const otherEmail = uniqueEmail()
    await prisma.user.create({
      data: {
        email: otherEmail,
        passwordHash: await hashPassword(state.password),
        name: 'Otro Usuario',
      },
    })

    const login = await loginAndGetTokens(app, otherEmail, state.password)

    const response = await app.inject({
      method: 'POST',
      url: `${AUTH_PREFIX}/switch-business`,
      headers: { authorization: `Bearer ${login.accessToken}` },
      payload: { businessId: state.businessId },
    })

    expect(response.statusCode).toBe(403)
    expect(response.json().error.code).toBe('FORBIDDEN')
  })
})
