import { ZodError } from 'zod'

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_INVALID'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SLOT_OCCUPIED'
  | 'OUTSIDE_SCHEDULE'
  | 'BLOCKED_TIME'
  | 'PLAN_LIMIT_REACHED'
  | 'RATE_LIMITED'
  | 'INTERNAL'

export class AppError extends Error {
  readonly code: ErrorCode
  readonly statusCode: number
  readonly details?: unknown

  constructor(code: ErrorCode, message: string, statusCode: number, details?: unknown) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }

  static validation(message = 'Datos inválidos', details?: unknown) {
    return new AppError('VALIDATION_ERROR', message, 400, details)
  }

  static unauthorized(
    message = 'No autenticado',
    code: 'UNAUTHORIZED' | 'TOKEN_EXPIRED' | 'TOKEN_INVALID' = 'UNAUTHORIZED',
  ) {
    return new AppError(code, message, 401)
  }

  static forbidden(message = 'No tienes permisos para esta operación') {
    return new AppError('FORBIDDEN', message, 403)
  }

  static notFound(message = 'Recurso no encontrado') {
    return new AppError('NOT_FOUND', message, 404)
  }

  static conflict(message = 'Conflicto con el estado actual') {
    return new AppError('CONFLICT', message, 409)
  }

  static slotOccupied(message = 'El horario ya est\u00e1 ocupado') {
    return new AppError('SLOT_OCCUPIED', message, 409)
  }

  static outsideSchedule(message = 'Fuera del horario de atenci\u00f3n') {
    return new AppError('OUTSIDE_SCHEDULE', message, 400)
  }

  static rateLimited(message = 'Demasiadas peticiones') {
    return new AppError('RATE_LIMITED', message, 429)
  }

  static blockedTime(message = 'El horario est\u00e1 bloqueado') {
    return new AppError('BLOCKED_TIME', message, 400)
  }

  static planLimitReached(message = 'Has alcanzado el l\u00edmite de tu plan') {
    return new AppError('PLAN_LIMIT_REACHED', message, 403)
  }

  static internal(message = 'Error interno del servidor') {
    return new AppError('INTERNAL', message, 500)
  }
}

export function isZodError(error: unknown): error is ZodError {
  return (
    error instanceof ZodError ||
    (error instanceof Error &&
      error.name === 'ZodError' &&
      Array.isArray((error as unknown as { issues?: unknown[] }).issues))
  )
}

export function zodToDetails(error: ZodError) {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }))
}
