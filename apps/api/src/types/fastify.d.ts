import type { Plan, Role } from '@prisma/client'
import type { preHandlerHookHandler } from 'fastify'
import type { LimitResource, PlanLimits } from '../config/limits'

export interface AuthenticatedUser {
  id: string
  businessId: string | null
  role: Role | null
  membershipId: string | null
}

export interface AccessTokenClaims {
  sub: string
  bid: string | null
  role: string | null
}

export interface AuditContext {
  entity: string
  entityId?: string
}

export interface TenantContext {
  businessId: string
  plan: Plan
  limits: PlanLimits
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AccessTokenClaims
    user: AuthenticatedUser
  }
}

declare module 'fastify' {
  interface FastifyContextConfig {
    audit?: string
  }

  interface FastifyRequest {
    auditContext?: AuditContext
    tenant?: TenantContext
  }

  interface FastifyInstance {
    authenticate: preHandlerHookHandler
    requireRole: (...roles: Role[]) => preHandlerHookHandler
    requirePlan: (...plans: Plan[]) => preHandlerHookHandler
    enforceLimit: (businessId: string, resource: LimitResource, max?: number) => Promise<void>
  }
}
