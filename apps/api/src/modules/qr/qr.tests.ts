import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../../app'
import { prisma } from '../../lib/prisma'
import {
  authHeader,
  createBusinessContext,
  tokenFor,
  type BusinessContext,
} from '../../test/helpers'

const PREFIX = '/api/v1/qr'

describe('QR', () => {
  let app: FastifyInstance
  let ctx: BusinessContext
  let headers: Record<string, string>
  let slug: string

  beforeAll(async () => {
    app = await buildApp()
    ctx = await createBusinessContext()
    headers = authHeader(tokenFor(app, ctx))
    const business = await prisma.business.findUnique({ where: { id: ctx.businessId } })
    slug = business!.slug
  })

  afterAll(async () => {
    await app.close()
  })

  it('GET devuelve un PNG válido', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}?slug=${slug}`,
      headers,
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('image/png')
    const payload = response.rawPayload as Buffer
    expect(payload.slice(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    expect(payload.length).toBeGreaterThan(500)
  })

  it('GET con slug desconocido → 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `${PREFIX}?slug=no-existe`,
      headers,
    })
    expect(response.statusCode).toBe(404)
  })

  it('GET sin auth → 401', async () => {
    const response = await app.inject({ method: 'GET', url: `${PREFIX}?slug=${slug}` })
    expect(response.statusCode).toBe(401)
  })
})
