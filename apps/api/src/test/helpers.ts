import crypto from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Plan, Role } from '@prisma/client'
import { signAccessToken } from '../lib/jwt'
import { prisma } from '../lib/prisma'

export interface BusinessContext {
  userId: string
  businessId: string
  role: Role
}

function rand() {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 10)
}

export function uniqueEmail() {
  return `user-${rand()}@test.cu`
}

export function uniqueSlug() {
  return `biz-${rand()}`
}

export function tokenFor(
  app: FastifyInstance,
  ctx: { userId: string; businessId: string; role: Role },
) {
  return signAccessToken(app, { sub: ctx.userId, bid: ctx.businessId, role: ctx.role })
}

export function authHeader(token: string) {
  return { authorization: `Bearer ${token}` }
}

export async function createBusinessContext(options?: {
  role?: Role
  plan?: Plan
  planExpiresAt?: Date | null
}): Promise<BusinessContext> {
  const role = options?.role ?? 'OWNER'
  const plan = options?.plan ?? 'FREE'

  const user = await prisma.user.create({
    data: {
      email: uniqueEmail(),
      passwordHash: 'test-hash',
      name: 'Usuario Test',
    },
  })

  const business = await prisma.business.create({
    data: {
      name: 'Negocio Test',
      slug: uniqueSlug(),
      plan,
      planExpiresAt: options?.planExpiresAt ?? null,
      ownerId: user.id,
      publicBookingToken: {
        create: { slug: `booking-${rand()}` },
      },
    },
  })

  await prisma.membership.create({
    data: { userId: user.id, businessId: business.id, role },
  })

  return { userId: user.id, businessId: business.id, role }
}

export async function createActivationCode(plan: Plan, durationDays: number) {
  const code = `${plan}-TEST-${rand()}`
  return prisma.activationCode.create({ data: { code, plan, durationDays } })
}

export async function createEmployee(businessId: string, name = 'Empleado Test') {
  return prisma.employee.create({ data: { businessId, name, color: '#3B82F6' } })
}

export async function createService(
  businessId: string,
  overrides: { name?: string; durationMin?: number; priceCUP?: number; priceUSD?: number } = {},
) {
  return prisma.service.create({
    data: {
      businessId,
      name: overrides.name ?? 'Servicio Test',
      durationMin: overrides.durationMin ?? 30,
      priceCUP: overrides.priceCUP ?? 500,
      priceUSD: overrides.priceUSD ?? 2,
    },
  })
}

export async function createClient(
  businessId: string,
  overrides: { name?: string; phone?: string } = {},
) {
  return prisma.client.create({
    data: {
      businessId,
      name: overrides.name ?? 'Cliente Test',
      phone: overrides.phone ?? '+5350000099',
      tags: [],
    },
  })
}

export async function createBusinessSchedules(businessId: string, openTime = '09:00', closeTime = '18:00') {
  const data = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    businessId,
    dayOfWeek,
    openTime,
    closeTime,
  }))
  await prisma.schedule.createMany({ data })
}

export function nextWeekdayUtc(weekday: number): string {
  const now = new Date()
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const delta = (weekday - date.getUTCDay() + 7) % 7 || 7
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function slotIso(date: string, time: string): string {
  return `${date}T${time}:00.000Z`
}

export function rangeForDate(date: string) {
  const from = `${date}T00:00:00.000Z`
  const to = `${date}T23:59:59.000Z`
  return { from, to }
}

export async function upgradeToPro(businessId: string) {
  return prisma.business.update({
    where: { id: businessId },
    data: { plan: 'PRO', planExpiresAt: new Date(Date.now() + 30 * 86_400_000) },
  })
}
