import { Prisma } from '@prisma/client'

/**
 * Ejecuta `fn` (que debe abrir su propia transacción SERIALIZABLE) reintentando
 * ante errores de serialización de Postgres (Prisma P2034 / SQLSTATE 40001).
 *
 * Bajo contención (p.ej. 10 clientes reservando el mismo slot a la vez), un
 * porcentaje de transacciones SERIALIZABLE será abortado por Postgres; sin
 * reintento esos clientes verían un 500 en vez de reintentar y recibir el 409
 * correcto cuando el slot ya esté ocupado.
 */
export async function withSerializableRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 5,
): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      const isSerializationError =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034'
      if (isSerializationError && attempt < maxAttempts) {
        const backoffMs = 20 * attempt + Math.random() * 30
        await new Promise((resolve) => setTimeout(resolve, backoffMs))
        continue
      }
      throw error
    }
  }
  throw lastError
}
